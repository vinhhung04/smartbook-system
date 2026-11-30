"""Rebalancing drafts and their execution (Phase 5), end to end inside
ai-service: plan_draft -> pending action (SQLite store) -> "Tôi xác nhận" ->
main.confirm_action (the card's route) -> executor -> gateway (mock).
Covers: only executable lines are drafted, collaborative ones stay proposals,
fresh permission re-check at confirm, duplicate tags, stock changed (409),
unknown outcome -> reconciliation, scope unavailable -> nothing written,
another user's draft is never confirmed."""
from __future__ import annotations

import json
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

import agent_store
import copilot_plan as cp
import copilot_rebalance_decision as rd
import main
import rebalance_actions
import warehouse_scope
from agent_schemas import UserContext
from db_models import Base

HCM, HN, DN = "w-hcm", "w-hn", "w-dn"
MANAGER = UserContext(user_id="u-m", username="m", roles=["MANAGER"],
                      permissions=["inventory.operation.decide", "inventory.purchase.request", "analytics.read"])
OTHER = UserContext(user_id="u-x", username="x", roles=["MANAGER"],
                    permissions=["inventory.operation.decide", "inventory.purchase.request"])


def _plan_data():
    """An analytics /rebalancing-plan body: HN (READ) and DN (WRITE) can supply HCM."""
    t_dn = {"variant_id": "v1", "title": "Sách A", "from_warehouse_id": DN, "to_warehouse_id": HCM, "quantity": 2,
            "source_available_after": 3, "permission": "EXECUTABLE", "permission_reason": None}
    t_hn = {"variant_id": "v1", "title": "Sách A", "from_warehouse_id": HN, "to_warehouse_id": HCM, "quantity": 6,
            "permission": "COLLABORATIVE", "permission_reason": "NO_WRITE_ON_SOURCE"}
    buy = {"variant_id": "v2", "title": "Sách B", "warehouse_id": HCM, "quantity": 4, "unit_cost": 80000, "cost": 320000,
           "permission": "EXECUTABLE"}
    return {
        "generated_at": "2026-11-20T02:00:00Z",
        "scope": {"warehouses": [{"warehouse_id": HCM, "name": "Kho HCM", "access": "WRITE"},
                                 {"warehouse_id": HN, "name": "Kho Ha Noi", "access": "READ"},
                                 {"warehouse_id": DN, "name": "Kho Da Nang", "access": "WRITE"}]},
        "options": {
            "HYBRID": {"code": "HYBRID", "transfers": [t_hn], "purchases": [buy], "transfer_lines": 1, "purchase_lines": 1},
            "HYBRID_EXECUTABLE": {"code": "HYBRID_EXECUTABLE", "transfers": [t_dn], "purchases": [buy],
                                  "transfer_lines": 1, "purchase_lines": 1, "shortage_covered_pct": 66.7},
        },
        "recommendation": {"best_business_option": "HYBRID", "executable_option": "HYBRID_EXECUTABLE"},
    }


class PayloadTests(unittest.TestCase):
    def test_exact_draft_refuses_substitutions_and_uses_the_requested_quantity(self):
        args = {"transfer_quantity": 1}
        data = _plan_data()
        option = data["options"]["HYBRID_EXECUTABLE"]
        self.assertIsNone(rebalance_actions.build_payload(data, args))
        option.update(purchases=[], purchase_lines=0)
        self.assertIsNone(rebalance_actions.build_payload(data, args))
        option["transfers"][0]["quantity"] = 1
        payload = rebalance_actions.build_payload(data, args)
        self.assertEqual(payload["transfers"][0]["lines"][0]["quantity"], 1)
        self.assertEqual(payload["purchases"], [])

    def test_only_executable_lines_are_drafted(self):
        payload = rebalance_actions.build_payload(_plan_data(), {"destination_warehouses": ["Kho HCM"]})
        self.assertEqual(payload["option"], "HYBRID_EXECUTABLE")
        self.assertEqual([(g["from_warehouse_id"], [ln["quantity"] for ln in g["lines"]]) for g in payload["transfers"]],
                         [(DN, [2])])
        self.assertEqual([p["quantity"] for p in payload["purchases"]], [4])
        self.assertEqual([(p["kind"], p["from_warehouse"]) for p in payload["proposals"]], [("TRANSFER", "Kho Ha Noi")])

    def test_nothing_executable_means_no_draft(self):
        data = _plan_data()
        data["recommendation"]["executable_option"] = None
        self.assertIsNone(rebalance_actions.build_payload(data, {}))


class ExecutionTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.engine = create_async_engine("sqlite+aiosqlite:///:memory:", connect_args={"check_same_thread": False},
                                          poolclass=StaticPool)
        async with self.engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        self.sent: list[httpx.Request] = []
        self.existing_transfers: list[dict] = []
        self.transfer_reply = httpx.Response(201, json={"data": {"task_id": "t-1", "order_number": "TO-1", "status": "REQUESTED"}})
        self.writable = frozenset({HCM, DN})
        self.user = MANAGER

        def handler(request: httpx.Request) -> httpx.Response:
            self.sent.append(request)
            path = request.url.path
            if request.method == "GET" and path == "/api/order-requests":
                return httpx.Response(200, json={"data": self.existing_transfers})
            if request.method == "GET" and path == "/api/purchase-requests/my":
                return httpx.Response(200, json={"data": []})
            if path == "/api/order-requests/transfer":
                if isinstance(self.transfer_reply, Exception):
                    raise self.transfer_reply
                return self.transfer_reply
            if path == "/api/purchase-requests":
                return httpx.Response(201, json={"data": {"request_number": "PR-1", "status": "PENDING"}})
            return httpx.Response(404)

        real_client = httpx.AsyncClient

        def client_factory(*args, **kwargs):
            kwargs.pop("transport", None)
            return real_client(*args, transport=httpx.MockTransport(handler), **kwargs)

        async def writable(_user, **kw):
            if isinstance(self.writable, Exception):
                raise self.writable
            return self.writable

        self._patches = [
            patch.object(agent_store, "get_session", lambda: sessions()),
            patch.object(rebalance_actions.httpx, "AsyncClient", client_factory),
            patch("warehouse_scope.writable_warehouses", new=writable),
            patch("main.get_user_context", new=AsyncMock(side_effect=lambda h: self.user)),
            patch("main.push_ai_action_event", new=AsyncMock()),
            patch.object(rebalance_actions.copilot_tools, "fetch_rebalancing_plan",
                         new=AsyncMock(return_value=(_plan_data(), []))),
            patch.object(main.conversation_store, "append_message", new=AsyncMock()),
        ]
        for p in self._patches:
            p.start()
        self.conversation_id = "11111111-2222-4333-8444-555555555555"

    async def asyncTearDown(self):
        for p in self._patches:
            p.stop()
        await self.engine.dispose()

    def _draft_plan(self):
        return cp.QueryPlan(intent="INVENTORY_REBALANCING_QUERY", normalized="tao ban nhap",
                            required_tools=[{"name": "analyze_inventory_rebalancing",
                                             "args": {"destination_warehouses": ["Kho HCM"], "budget_vnd": 15000000}}],
                            style={"rebalance_draft": True})

    async def _draft(self):
        action, note = await rebalance_actions.plan_draft(self._draft_plan(), MANAGER, "Bearer t", self.conversation_id)
        self.assertIsNone(note)
        return action

    async def _confirm(self, user=None):
        self.user = user or MANAGER
        plan = cp.QueryPlan(intent="INVENTORY_REBALANCING_QUERY", style={"confirm_request": True})
        turn = {"plan": plan, "conversation": SimpleNamespace(id=1), "user_ctx": self.user,
                "conversation_id_str": self.conversation_id, "state": {}}
        request = SimpleNamespace(headers={"authorization": "Bearer t"}, client=SimpleNamespace(host="test"))
        return await main._confirm_rebalance_turn(request, turn)

    def _posts(self, path):
        return [json.loads(r.content) for r in self.sent if r.method == "POST" and r.url.path == path]

    async def test_confirm_creates_requests_through_the_confirm_route(self):
        action = await self._draft()
        self.assertEqual(action["type"], "CREATE_REBALANCE_DRAFT")
        payload = await self._confirm()
        self.assertEqual(payload["execution"]["status"], "EXECUTED")
        transfers = self._posts("/api/order-requests/transfer")
        self.assertEqual(len(transfers), 1)
        self.assertEqual(transfers[0]["from_warehouse_id"], DN)
        self.assertIn(f"[AI-REB:{action['id']}#T1]", transfers[0]["note"])
        self.assertEqual(len(self._posts("/api/purchase-requests")), 1)
        self.assertIn("TO-1", payload["answer"])
        self.assertIn("Kho Ha Noi", payload["answer"])  # the collaborative part is named, not executed
        # executed once: a second confirmation creates nothing
        again = await self._confirm()
        self.assertIsNone(again["execution"]["action_id"])
        self.assertEqual(len(self._posts("/api/order-requests/transfer")), 1)

    async def test_write_scope_revoked_while_pending_skips_that_part(self):
        await self._draft()
        self.writable = frozenset({HCM})  # DN revoked after the draft
        payload = await self._confirm()
        self.assertEqual(self._posts("/api/order-requests/transfer"), [])
        self.assertEqual(len(self._posts("/api/purchase-requests")), 1)
        self.assertTrue(any("thu hồi" in s["reason"] for s in payload["execution"]["result"]["skipped"]))

    async def test_scope_unavailable_writes_nothing(self):
        await self._draft()
        self.writable = warehouse_scope.ScopeUnavailable("down")
        payload = await self._confirm()
        self.assertEqual(payload["execution"]["status"], "FAILED")
        self.assertEqual([r for r in self.sent if r.method == "POST"], [])

    async def test_duplicate_tag_is_not_created_again(self):
        action = await self._draft()
        self.existing_transfers = [{"order_number": "TO-OLD", "status": "REQUESTED",
                                    "note": f"[AI-REB:{action['id']}#T1] earlier attempt"}]
        payload = await self._confirm()
        self.assertEqual(self._posts("/api/order-requests/transfer"), [])
        self.assertEqual(payload["execution"]["result"]["already_created"][0]["number"], "TO-OLD")

    async def test_stock_changed_is_reported_not_forced(self):
        await self._draft()
        self.transfer_reply = httpx.Response(409, json={"message": "Không đủ tồn kho", "error_code": "INSUFFICIENT_STOCK"})
        payload = await self._confirm()
        self.assertTrue(any("tồn khả dụng" in s["reason"] for s in payload["execution"]["result"]["skipped"]))

    async def test_unknown_outcome_goes_to_reconciliation(self):
        await self._draft()
        self.transfer_reply = httpx.ReadTimeout("timeout")
        payload = await self._confirm()
        self.assertEqual(payload["execution"]["status"], "RECONCILE_REQUIRED")

    async def test_another_users_draft_is_never_confirmed(self):
        await self._draft()
        payload = await self._confirm(user=OTHER)
        self.assertIsNone(payload["execution"]["action_id"])
        self.assertEqual([r for r in self.sent if r.method == "POST"], [])


class HistoryMaskingTests(unittest.TestCase):
    def test_stored_rebalancing_result_names_every_warehouse_it_shows(self):
        """A reopened conversation is masked when any warehouse it shows is no
        longer readable (warehouse_scope.can_view): the tool result must name
        the source, the destination and every diagnosed warehouse."""
        stored = {"analyze_inventory_rebalancing": {
            "scope": [{"warehouse_id": HCM}, {"warehouse_id": HN}],
            "diagnosis": [{"warehouse_id": DN}],
            "options": {"HYBRID": {"transfers": [{"from_warehouse_id": HN, "to_warehouse_id": HCM}]}}}}
        self.assertEqual(warehouse_scope.warehouse_ids_in(stored), {HCM, HN, DN})
        self.assertFalse(warehouse_scope.covered(warehouse_scope.warehouse_ids_in(stored), frozenset({HCM, DN})))


class DecisionAndTimelineTests(unittest.TestCase):
    def test_budget_replies_keep_the_executable_plan_when_business_coverage_is_unchanged(self):
        from copilot_response import deterministic_answer

        def result(budget, copies):
            current = self._result(100, 0, budget)
            business = current["options"]["HYBRID"]
            business.update(total_shortage_qty=10, covered_qty=10, purchase_qty=0, transfer_qty=10,
                            transfers_by_source=[{"warehouse": "Kho Hà Nội", "quantity": 10}],
                            transfers=[{"from_warehouse": "Kho Hà Nội", "permission_reason": "NO_WRITE_ON_SOURCE"}])
            current["options"]["HYBRID_EXECUTABLE"] = {
                **business, "transfer_qty": 6, "purchase_qty": copies, "purchase_cost_vnd": copies * 236000,
                "transfers": [], "transfers_by_source": [{"warehouse": "Kho Đà Nẵng", "quantity": 6}],
                "covered_qty": 6 + copies, "remaining_shortage_qty": 4 - copies,
                "shortage_covered_pct": (6 + copies) * 10, "remaining_budget_vnd": budget - copies * 236000,
            }
            current["recommendation"]["executable_option"] = "HYBRID_EXECUTABLE"
            return current

        base = result(1000000, 4)
        current = result(800000, 3)
        budget = cp.QueryPlan(intent="INVENTORY_REBALANCING_QUERY",
                              entities={"rebalance": {"primary": "BUDGET_OPTIMIZATION"}})
        answer = deterministic_answer(budget, {rd.TOOL: base})
        self.assertIsNotNone(answer)
        self.assertLess(answer.index("Kho Đà Nẵng"), answer.index("Kho Hà Nội"))
        self.assertIn("944.000 ₫", answer)
        self.assertIn("56.000 ₫", answer)
        self.assertNotIn("duyệt", answer)
        restricted = result(0, 0)
        restricted["recommendation"]["executable_option"] = None
        answer = deterministic_answer(budget, {rd.TOOL: restricted})
        self.assertIn("ngân sách **0 ₫**", answer)
        self.assertIn("chưa có việc", answer)
        self.assertIn("Kho Hà Nội", answer)
        self.assertNotIn("Kho Đà Nẵng", answer)

        what_if = cp.QueryPlan(intent="INVENTORY_REBALANCING_QUERY",
                               entities={"rebalance": {"primary": "WHAT_IF", "focus": ["WHAT_IF", "BUDGET_OPTIMIZATION"]}})
        collected = {rd.TOOL: base, f"{rd.TOOL}#2": current}
        answer = deterministic_answer(what_if, collected)
        self.assertIsNotNone(answer)
        self.assertIn("800.000 ₫", answer)
        self.assertIn("708.000 ₫", answer)
        self.assertIn("100% xuống 90%", answer)
        self.assertIn("thiếu **1 bản**", answer)
        self.assertIn("vẫn bù đủ **10 bản**", answer)
        self.assertEqual(rd.build(what_if, collected)["comparison"]["executable"]["current"]["shortage_covered_pct"], 90)

        current["what_if"] = {"demand_change_pct": 20}
        self.assertIsNone(deterministic_answer(what_if, collected))
        budget.entities["rebalance"]["primary"] = "CREATE_DRAFT"
        self.assertIsNone(deterministic_answer(budget, {rd.TOOL: base}))

    def _result(self, covered, cost, budget):
        opt = {"label": "Kết hợp", "shortage_covered_pct": covered, "remaining_shortage_qty": 100 - covered,
               "remaining_high_priority_qty": 0, "purchase_cost_vnd": cost, "transfer_qty": 10, "purchase_qty": 5,
               "remaining_budget_vnd": budget - cost, "covered_qty": covered, "total_shortage_qty": 100, "risk_level": "LOW"}
        return {"source": "analytics/rebalancing-plan", "retrieved_at": "t", "budget_vnd": budget,
                "scope": [{"warehouse": "Kho HCM", "access": "WRITE"}], "diagnosis": [],
                "options": {"HYBRID": opt}, "recommendation": {"best_business_option": "HYBRID"}}

    def test_what_if_difference_is_computed_from_both_results(self):
        collected = {"analyze_inventory_rebalancing": self._result(90, 15e6, 15e6),
                     "analyze_inventory_rebalancing#2": self._result(70, 12e6, 12e6)}
        decision = rd.build(None, collected)
        self.assertEqual(decision["comparison"]["diff"]["shortage_covered_pct"], -20)
        self.assertEqual(decision["comparison"]["diff"]["purchase_cost_vnd"], -3e6)

    def test_what_if_also_compares_the_executable_plan(self):
        """Live demo 2026-11-26: budget 15 M -> 12 M kept the hybrid at 100 % (not budget-bound)
        while the plan the user can run alone fell to 88 %; the card and brief must show both."""
        def result(budget, ex_cov, ex_cost):
            r = self._result(100, 9.5e6, budget)
            r["options"]["HYBRID_EXECUTABLE"] = {**r["options"]["HYBRID"], "code": "HYBRID_EXECUTABLE", "label": "Tự thực hiện",
                                                 "shortage_covered_pct": ex_cov, "remaining_shortage_qty": 100 - ex_cov,
                                                 "purchase_cost_vnd": ex_cost}
            r["recommendation"]["executable_option"] = "HYBRID_EXECUTABLE"
            return r
        collected = {"analyze_inventory_rebalancing": result(15e6, 100, 14.4e6),
                     "analyze_inventory_rebalancing#2": result(12e6, 88, 11.98e6)}
        cmp = rd.build(None, collected)["comparison"]
        self.assertEqual(cmp["diff"]["shortage_covered_pct"], 0)
        self.assertEqual(cmp["executable"]["diff"]["shortage_covered_pct"], -12)
        brief = rd.comparison_brief(collected)
        self.assertIn("không bị ngân sách mới giới hạn", brief)
        self.assertIn("Tự thực hiện", brief)
        self.assertIn("100% → 88%", brief)
        self.assertIn(12, rd.numbers_in(collected))  # "giảm 12 điểm %" quoted from the brief is grounded
        # no executable entry when the best plan is also the one the user runs alone
        same = {"analyze_inventory_rebalancing": self._result(90, 15e6, 15e6),
                "analyze_inventory_rebalancing#2": self._result(70, 12e6, 12e6)}
        for r in same.values():
            r["recommendation"]["executable_option"] = "HYBRID"
        self.assertNotIn("executable", rd.build(None, same)["comparison"])

    def test_diagnosis_totals_call_a_warehouse_with_any_shortage_short(self):
        """TP.HCM is short 92 copies yet holds 203 surplus copies of other titles: it is short,
        and its surplus is not counted with the surplus warehouses (live demo 2026-11-26)."""
        import asyncio
        import copilot_tools
        data = {"scope": {"warehouses": [{"warehouse_id": HCM, "name": "HCM"}, {"warehouse_id": HN, "name": "HN"},
                                         {"warehouse_id": DN, "name": "DN"}]},
                "diagnosis": [{"warehouse_id": HCM, "name": "HCM", "shortage_qty": 92, "surplus_qty": 203},
                              {"warehouse_id": HN, "name": "HN", "shortage_qty": 0, "surplus_qty": 126},
                              {"warehouse_id": DN, "name": "DN", "shortage_qty": 0, "surplus_qty": 120}]}
        with patch.object(copilot_tools, "fetch_rebalancing_plan", AsyncMock(return_value=(data, []))):
            totals = asyncio.run(copilot_tools.analyze_inventory_rebalancing("Bearer x"))["diagnosis_totals"]
        self.assertEqual(totals["short_warehouses"], ["HCM"])
        self.assertEqual(totals["surplus_warehouses"], ["HN", "DN"])
        self.assertEqual(totals["surplus_qty_surplus_warehouses"], 246)

    def test_naming_the_engines_best_option_is_not_an_unsupported_recommendation(self):
        import copilot_faithfulness as cf
        collected = {"analyze_inventory_rebalancing": {"recommendation": {
            "best_business_option": "HYBRID", "best_business_label": "Kết hợp điều chuyển + mua mới",
            "executable_option": "HYBRID_EXECUTABLE"}}}
        ctx = cf.build_context(collected)
        kinds = lambda text: [i.type for i in cf.validate(text, ctx)]
        self.assertNotIn(cf.UNSUPPORTED_RECOMMENDATION, kinds("Phương án kết hợp là hiệu quả nhất: đáp ứng 100%."))
        self.assertIn(cf.UNSUPPORTED_RECOMMENDATION, kinds("Chỉ mua mới là lựa chọn tốt nhất."))
        # outside a ranked rebalancing turn the claim stays unsupported
        self.assertIn(cf.UNSUPPORTED_RECOMMENDATION, [i.type for i in cf.validate("Kết hợp là phương án tốt nhất.", cf.build_context({}))])

    def test_timeline_reports_only_what_ran(self):
        ok = rd.timeline(None, {"analyze_inventory_rebalancing": self._result(90, 1, 2)}, {"status": "PASSED"})
        self.assertEqual({s["key"]: s["status"] for s in ok}["scenario"], "skipped")
        self.assertTrue(all(s["status"] == "done" for s in ok if s["key"] not in ("scenario",)))
        denied = rd.timeline(None, {"analyze_inventory_rebalancing": {"error": "x", "permission_denied": True}})
        status = {s["key"]: s["status"] for s in denied}
        self.assertEqual(status["permission"], "failed")
        self.assertEqual(status["transfer"], "skipped")
        self.assertEqual(rd.timeline(None, {"get_top_books": []}), [])


if __name__ == "__main__":
    unittest.main()
