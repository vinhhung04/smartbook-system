"""Answer checks for rebalancing turns found in the live run of 2026-11-20:
answers cut by the token budget, and a sentence saying a fully-controlled
warehouse needs another manager's approval."""
from __future__ import annotations

import unittest

import copilot_plan as cp
import copilot_rebalance_decision as rd
import main

COLLECTED = {"analyze_inventory_rebalancing": {"scope": [
    {"warehouse": "Kho HCM Chinh", "access": "WRITE"}, {"warehouse": "Kho Ha Noi", "access": "READ"},
    {"warehouse": "Kho Đà Nẵng", "access": "WRITE"}]}}


class PermissionWordingTests(unittest.TestCase):
    def test_full_warehouse_said_to_need_another_manager_is_caught(self):
        for wrong in ("Các dòng khác cần Manager kho Hà Nội/Dà Nẵng phê duyệt.",
                      "Bạn cần liên hệ trực tiếp với Quản lý kho Hà Nội và Đà Nẵng để xin phép."):
            self.assertEqual(rd.permission_issues(wrong, COLLECTED), [wrong])

    def test_read_only_warehouse_and_destination_are_not_flagged(self):
        for right in ("Cần Manager kho Hà Nội phối hợp để chuyển về Kho HCM Chinh.",
                      "Gửi thông báo cho Quản lý kho Hà Nội để xin chuyển 12 bản về HCM.",
                      "Kho Đà Nẵng: bạn tự tạo được."):
            self.assertEqual(rd.permission_issues(right, COLLECTED), [])

    def test_retry_instruction_and_strip(self):
        wrong = "Các dòng khác cần Manager kho Hà Nội/Dà Nẵng phê duyệt."
        self.assertIn("Kho Đà Nẵng", rd.permission_instruction([wrong], COLLECTED))
        self.assertEqual(rd.strip_sentences(f"Câu đúng.\n{wrong}\nCâu khác.", [wrong]), "Câu đúng.\n\nCâu khác.")
        self.assertEqual(rd.permission_issues("x", {"get_top_books": []}), [])


class TokenBudgetTests(unittest.TestCase):
    def test_rebalancing_turns_get_a_larger_budget(self):
        reb = cp.QueryPlan(intent="INVENTORY_REBALANCING_QUERY", entities={"rebalance": {"focus": []}})
        self.assertEqual(main._num_predict(reb), main.ASSISTANT_REBALANCE_NUM_PREDICT)
        self.assertGreater(main.ASSISTANT_REBALANCE_NUM_PREDICT, main.ASSISTANT_NUM_PREDICT)
        self.assertEqual(main._num_predict(cp.QueryPlan(intent="X")), main.ASSISTANT_NUM_PREDICT)


if __name__ == "__main__":
    unittest.main()


def _options(collected_pct):
    opts = {code: {"code": code, "label": code, "shortage_covered_pct": pct, "purchase_cost_vnd": 1}
            for code, pct in collected_pct.items()}
    return {"analyze_inventory_rebalancing": {"scope": [], "options": opts, "recommendation": {
        "best_business_option": "HYBRID", "executable_option": "HYBRID_EXECUTABLE"}}}


class OptionRecommendationTests(unittest.TestCase):
    def test_recommending_a_dominated_option_is_caught(self):
        c = _options({"TRANSFER_ONLY": 57.1, "PROCUREMENT_ONLY": 84.1, "HYBRID": 100, "HYBRID_EXECUTABLE": 100})
        wrong = "Với ngân sách hiện có, bạn nên tiến hành đặt mua 53 bản theo phương án PROCUREMENT_ONLY."
        self.assertEqual(rd.option_issues(wrong, c), [wrong])
        self.assertIn("HYBRID_EXECUTABLE", rd.answer_instruction([wrong], c))
        self.assertEqual(rd.option_issues("PROCUREMENT_ONLY chỉ đáp ứng 84,1%.", c), [])
        self.assertEqual(rd.option_issues("* **Chỉ mua mới (PROCUREMENT_ONLY):** Đáp ứng 84.1% với chi phí 9.833.000 ₫. Bạn "
                                          "tự thực hiện được toàn bộ nhưng vẫn còn thiếu 10 bản quan trọng.", c), [])
        # live run 2026-11-20: both slipped through the first version of the check
        for wrong in ("Với ngân sách 10.000.000 ₫, phương án **PROCUREMENT_ONLY (Chỉ mua mới)** là phương án bạn có thể tự "
                      "thực hiện được ngay lập tức mà không cần chờ phê duyệt từ kho khác.",
                      "Nhưng nếu ưu tiên sự độc lập, phương án PROCUREMENT_ONLY là giải pháp khả thi nhất với ngân sách 10 triệu ₫."):
            self.assertEqual(rd.option_issues(wrong, c), [wrong])

    def test_an_equally_good_option_is_not_flagged(self):
        c = _options({"PROCUREMENT_ONLY": 100, "HYBRID": 100, "HYBRID_EXECUTABLE": 100})
        self.assertEqual(rd.option_issues("Bạn nên chọn chỉ mua mới để không phụ thuộc kho khác.", c), [])


class DestinationTests(unittest.TestCase):
    def test_the_place_said_to_be_short_is_the_destination(self):
        import test_rebalance_planner as t
        plan = t.converse(["TP.HCM đang thiếu sách, xem thử kho nào có thể hỗ trợ và nếu không đủ thì cần mua thêm bao nhiêu."])[0][-1]
        self.assertEqual(plan.required_tools[0]["args"].get("destination_warehouses"), ["Kho HCM Chinh"])
        plan = t.converse(["Kho nào thiếu, kho nào dư sách?"])[0][-1]
        self.assertNotIn("destination_warehouses", plan.required_tools[0]["args"])


class RecommendationSentenceTests(unittest.TestCase):
    def test_states_best_and_executable_options(self):
        c = _options({"PROCUREMENT_ONLY": 84.1, "HYBRID": 100, "HYBRID_EXECUTABLE": 100})
        text = rd.recommendation_sentence(c)
        self.assertIn("**HYBRID**", text)
        self.assertIn("**HYBRID_EXECUTABLE**", text)
        self.assertIsNone(rd.recommendation_sentence({}))


class PurchaseDraftRequestTests(unittest.TestCase):
    def test_quantity_the_user_named(self):
        import agent_planner
        self.assertEqual(agent_planner.requested_quantity("Tạo phiếu đề xuất nhập 10 cuốn Dune - Xứ Cát cho kho HCM"), 10)
        self.assertEqual(agent_planner.requested_quantity("nhập 5 quyển"), 5)
        self.assertIsNone(agent_planner.requested_quantity("tạo phiếu cho kho 01"))
        note = agent_planner.draft_note({"type": "CREATE_REORDER_DRAFT", "payload": {"items": [
            {"title": "Dune", "suggested_quantity": 10, "quantity_source": "USER", "warehouse_name": "Kho HCM"}]}})
        self.assertIn("10 bản theo số lượng bạn yêu cầu", note)

    def test_warehouse_draft_request_fetches_that_warehouse(self):
        import test_rebalance_planner as t
        p = cp.build_plan("Tạo đề xuất phiếu nhập sách cho kho Đà Nẵng", None, t.WAREHOUSES)
        self.assertEqual(p.required_tools, [{"name": "get_reorder_suggestions", "args": {"limit": 100, "warehouse": "Kho Da Nang"}}])


class DraftWriteScopeTests(unittest.IsolatedAsyncioTestCase):
    async def test_draft_for_a_read_only_warehouse_is_not_offered(self):
        from unittest.mock import AsyncMock, patch
        planned = {"payload": {"items": [{"title": "Dune", "warehouse_id": "w-hn", "warehouse_name": "Kho Ha Noi"}]}}
        with patch("warehouse_scope.writable_warehouses", new=AsyncMock(return_value=frozenset({"w-hcm"}))):
            self.assertEqual(await main._unwritable_draft_warehouses(planned, None), ["Kho Ha Noi"])
        with patch("warehouse_scope.writable_warehouses", new=AsyncMock(return_value=frozenset({"w-hn"}))):
            self.assertEqual(await main._unwritable_draft_warehouses(planned, None), [])
        import warehouse_scope
        with patch("warehouse_scope.writable_warehouses", new=AsyncMock(side_effect=warehouse_scope.ScopeUnavailable())):
            self.assertEqual(await main._unwritable_draft_warehouses(planned, None), ["Kho Ha Noi"])  # fail-closed


class AnswerCleanupTests(unittest.TestCase):
    def test_removed_label_leaves_no_empty_bold(self):
        import copilot_faithfulness
        cleaned, _ = copilot_faithfulness.strip_internal_labels("**Ý nghĩa:** Kho Hà Nội đã đáp ứng đủ nhu cầu.\n**Lý do:** a")
        self.assertNotIn("****", cleaned)
        self.assertTrue(cleaned.startswith("Kho Hà Nội"))
        self.assertIn("**Lý do:**", cleaned)


class DraftNoteQuantityTests(unittest.TestCase):
    def test_note_compares_requested_and_system_quantity(self):
        import agent_planner
        def note(system):
            return agent_planner.draft_note({"type": "CREATE_REORDER_DRAFT", "payload": {"items": [
                {"title": "Dune", "suggested_quantity": 10, "quantity_source": "USER", "system_quantity": system,
                 "warehouse_name": "Kho HCM"}]}})
        self.assertIn("cần 14 bản; với 10 bản vẫn còn thiếu 4 bản", note(14))
        self.assertIn("nhập dư 2 bản", note(8))
        self.assertNotIn("Hệ thống tính", note(None))

    def test_model_lines_the_note_repeats_or_contradicts(self):
        import re
        for s in ("Việc bạn yêu cầu 10 bản là phù hợp với nhu cầu thực tế.", "Bước tiếp theo: hệ thống sẽ chuẩn bị bản nháp.",
                  "Bạn vui lòng xác nhận để tạo phiếu chính thức."):
            self.assertTrue(re.search(main._DRAFT_CONTRADICTIONS, s, re.I), s)
        self.assertFalse(re.search(main._DRAFT_CONTRADICTIONS, "Hệ thống đề xuất tổng cộng 14 bản với mức ưu tiên cao.", re.I))


class RiskLabelTests(unittest.TestCase):
    """Live 2026-11-29: at 200.000 ₫ the hybrid was written "rủi ro vừa" (its unlimited-budget
    risk) while the plan said HIGH; the engine's own "tốt nhất về nghiệp vụ" was flagged as a claim."""
    COLLECTED = {"analyze_inventory_rebalancing": {"options": {
        "HYBRID": {"label": "Kết hợp điều chuyển + mua mới", "shortage_covered_pct": 91.7, "purchase_cost_vnd": 175000,
                   "remaining_budget_vnd": 25000, "risk_level": "HIGH", "covered_qty": 11, "total_shortage_qty": 12},
        "TRANSFER_ONLY": {"label": "Chỉ điều chuyển", "shortage_covered_pct": 83.3, "purchase_cost_vnd": 0,
                          "remaining_budget_vnd": 200000, "risk_level": "HIGH"}}, "budget_vnd": 200000}}

    def test_wrong_risk_of_an_option_is_caught_and_replaced(self):
        wrong = "Kết hợp điều chuyển + mua mới: đáp ứng 91,7% số thiếu; rủi ro vừa."
        self.assertEqual(rd.option_figure_issues(wrong, self.COLLECTED), [wrong])
        self.assertIn("91,7%", rd.option_figure_replacements(wrong, self.COLLECTED)[wrong])

    def test_right_risk_and_earlier_scenario_are_not_flagged(self):
        for right in ("Kết hợp điều chuyển + mua mới: đáp ứng 91,7% số thiếu; rủi ro cao.",
                      "Chỉ điều chuyển: đáp ứng 83,3% số thiếu, rủi ro cao.",
                      "So với kịch bản trước, kết hợp có rủi ro vừa."):
            self.assertEqual(rd.option_figure_issues(right, self.COLLECTED), [], right)

    def test_engine_ranked_label_is_not_an_optimality_claim(self):
        import copilot_explain as ce
        expl = {"mode": ce.DECISION, "flags": []}
        found = ce.overclaims("Phương án tốt nhất về nghiệp vụ: Kết hợp điều chuyển + mua mới.", expl)
        self.assertEqual([f["phrase"] for f in found if "tốt nhất" in f["phrase"]], [])


class DemoReadabilityTests(unittest.TestCase):
    """Demo review 2026-11-29: wrong "tự thực hiện được" label, off-topic follow-ups, English codes."""
    COLLECTED = {"analyze_inventory_rebalancing": {"options": {
        "HYBRID": {"label": "Kết hợp điều chuyển + mua mới", "shortage_covered_pct": 91.7},
        "TRANSFER_ONLY": {"label": "Chỉ điều chuyển", "shortage_covered_pct": 83.3}},
        "recommendation": {"best_business_option": "HYBRID", "executable_option": "HYBRID"}}}

    def test_recommendation_then_comparison_summarizes_only_the_differences(self):
        from copilot_response import deterministic_answer
        from test_rebalance_planner import NOW, WAREHOUSES

        advice = cp.build_plan('Kho TP.HCM đang thiếu cuốn "Dune". Nên chuyển từ kho khác sang hay mua thêm thì hợp lý hơn?',
                               None, WAREHOUSES, NOW)
        destination = advice.entities["rebalance"]["destinations"][0]
        base = {"total_shortage_qty": 10, "remaining_shortage_qty": 0, "covered_qty": 10,
                "shortage_covered_pct": 100, "transfer_cost_vnd": None}
        move = {**base, "label": "Chỉ điều chuyển", "transfer_qty": 10, "purchase_qty": 0, "purchase_cost_vnd": 0,
                "transfers": [{"from_warehouse": "Kho Hà Nội", "permission_reason": "NO_WRITE_ON_SOURCE"}],
                "transfers_by_source": [{"warehouse": "Kho Hà Nội", "quantity": 10}]}
        options = {
            "TRANSFER_ONLY": move,
            "HYBRID": {**move, "label": "Kết hợp"},
            "PROCUREMENT_ONLY": {**base, "label": "Chỉ mua mới", "transfer_qty": 0, "purchase_qty": 10,
                                 "purchase_cost_vnd": 2360000},
            "HYBRID_EXECUTABLE": {**base, "label": "Phần tự thực hiện được", "transfer_qty": 6, "purchase_qty": 4,
                                  "purchase_cost_vnd": 944000,
                                  "transfers_by_source": [{"warehouse": "Kho Đà Nẵng", "quantity": 6}]},
        }
        collected = {rd.TOOL: {"book": {"title": "Dune"}, "options": options,
                               "scope": [{"warehouse_id": destination["id"], "warehouse": destination["name"]}],
                               "destinations": [{"warehouse_name": destination["name"]}],
                               "recommendation": {"best_business_option": "TRANSFER_ONLY",
                                                  "executable_option": "HYBRID_EXECUTABLE"}}}
        answer = deterministic_answer(advice, collected)
        self.assertTrue(answer.startswith("Nên ưu tiên chuyển 10 bản từ **Kho Hà Nội**"))
        self.assertIn("chỉ có quyền xem", answer)
        self.assertIn("944.000", answer)

        state = cp.next_state(advice, collected)
        compare = "So sánh giúp mình ba cách cho riêng cuốn này: chỉ chuyển kho, chỉ mua mới, hoặc kết hợp cả hai."
        followup = cp.build_plan(compare, state, WAREHOUSES, NOW)
        answer = deterministic_answer(followup, collected)
        self.assertIn("trùng với chỉ điều chuyển", answer)
        self.assertIn("1.416.000", answer)
        self.assertNotIn("Kho Hà Nội", answer)
        self.assertEqual(len(rd.build(followup, collected)["options"]), 4)

        for prompt in (
            compare + " Trình bày chi tiết.",
            compare + " So sánh cho kho Đà Nẵng.",
            compare + " Với ngân sách 1 triệu.",
            'So sánh chỉ điều chuyển và chỉ mua mới cho cuốn "Foundation" tại TP.HCM.',
        ):
            with self.subTest(prompt=prompt):
                changed = cp.build_plan(prompt, state, WAREHOUSES, NOW)
                self.assertFalse((changed.entities.get("rebalance") or {}).get("answer_style"))

    def test_self_executable_label_on_the_wrong_option_is_caught(self):
        wrong = "**Phương án bạn tự thực hiện được:** Chỉ điều chuyển — đáp ứng 83,3% số thiếu."
        self.assertEqual(rd.option_issues(wrong, self.COLLECTED), [wrong])
        right = "Phương án bạn tự thực hiện được: Kết hợp điều chuyển + mua mới."
        self.assertEqual(rd.option_issues(right, self.COLLECTED), [])

    def test_rebalancing_follow_ups_stay_on_the_book(self):
        import copilot_response as cr
        plan = cp.QueryPlan(intent="INVENTORY_REBALANCING_QUERY", normalized="", capabilities=["rebalance", "reorder"])
        plan.entities = {"rebalance": {"focus": ["HYBRID_DECISION"], "book": "X", "budget_vnd": 200000}}
        out = cr._followups(plan, {}, None, [])
        self.assertEqual(out, ["Nếu ngân sách giảm 20% thì sao?", "Tạo bản nháp cho phương án này"])
        plan.entities["rebalance"] = {"focus": ["INVENTORY_DIAGNOSIS"], "book": "X", "budget_vnd": None}
        self.assertIn("So sánh ba phương án cho cuốn này", cr._followups(plan, {}, None, []))

    def test_draft_reply_names_the_option_in_vietnamese(self):
        import rebalance_actions as ra
        text = ra.draft_answer({"option": "HYBRID", "option_label": "Kết hợp điều chuyển + mua mới",
                                "option_metrics": {"shortage_covered_pct": 91.7, "purchase_cost_vnd": 175000}})
        self.assertIn("(Kết hợp điều chuyển + mua mới): đáp ứng 91,7% số thiếu", text)
        self.assertNotIn("HYBRID", text)

    def test_a_removed_heading_takes_its_bullets(self):
        answer = ("Mở đầu.\n**Phương án bạn tự thực hiện được:** Chỉ điều chuyển\n- Đáp ứng 83,3% số thiếu.\n"
                  "- Còn thiếu 2 bản.\n\nKết luận.")
        out = rd.strip_sentences(answer, ["**Phương án bạn tự thực hiện được:** Chỉ điều chuyển"])
        self.assertEqual(out, "Mở đầu.\n\nKết luận.")
        # a removed bullet leaves its sibling bullets alone
        self.assertEqual(rd.strip_sentences("- a sai.\n- b đúng.", ["- a sai."]), "- b đúng.")

    def test_reader_text_has_no_option_codes_and_uses_decimal_commas(self):
        text = rd.reader_text("Kết hợp điều chuyển + mua mới (HYBRID): đáp ứng 91.7% số thiếu; TRANSFER_ONLY đáp ứng 83.3 %.")
        self.assertEqual(text, "Kết hợp điều chuyển + mua mới: đáp ứng 91,7% số thiếu; Chỉ điều chuyển đáp ứng 83,3 %.")
        self.assertEqual(rd.reader_text("chi phí 175.000 ₫"), "chi phí 175.000 ₫")

    def test_reader_text_names_the_engine_ranking(self):
        self.assertEqual(rd.reader_text("Phương án tốt nhất thay đổi sang Chỉ điều chuyển."),
                         "Phương án tốt nhất về nghiệp vụ thay đổi sang Chỉ điều chuyển.")
        self.assertEqual(rd.reader_text("phương án tốt nhất về nghiệp vụ là X"), "phương án tốt nhất về nghiệp vụ là X")

    def test_overclaiming_words_are_said_the_way_the_ranking_supports(self):
        # sentences flagged in the live demo runs of 2026-11-29
        cases = {
            'phương án "Chỉ điều chuyển" trở thành lựa chọn tối ưu nhất về mặt nghiệp vụ.':
                'phương án "Chỉ điều chuyển" trở thành lựa chọn được xếp hạng cao nhất về mặt nghiệp vụ.',
            'Phương án "Chỉ điều chuyển" vẫn là phương án duy nhất bạn có thể tự tạo.':
                'Phương án "Chỉ điều chuyển" vẫn là phương án bạn có thể tự tạo.',
            "hệ thống đề xuất phương án kết hợp để tối ưu nguồn lực:":
                "hệ thống đề xuất phương án kết hợp để tận dụng nguồn lực:",
            "là giải pháp khả thi nhất để đáp ứng kịp thời": "là giải pháp được xếp hạng cao nhất để đáp ứng kịp thời",
        }
        for wrong, right in cases.items():
            self.assertEqual(rd.reader_text(wrong), right)
        for kept in ("Hệ thống không tối ưu hóa toàn cục.", "Nếu cần tối ưu hơn, hãy tăng ngân sách."):
            self.assertEqual(rd.reader_text(kept), kept)

    def test_rewritten_wording_passes_the_checks(self):
        import copilot_faithfulness as cf
        text = rd.reader_text("Chỉ điều chuyển trở thành lựa chọn tối ưu nhất về mặt nghiệp vụ.")
        self.assertEqual(cf._OPTIMAL.search(cf.without_engine_label(cf.normalize_text(text))), None)

    def test_names_best(self):
        c = {"analyze_inventory_rebalancing": {"options": {"HYBRID": {"label": "Kết hợp điều chuyển + mua mới"}},
                                               "recommendation": {"best_business_option": "HYBRID"}}}
        self.assertTrue(rd.names_best("Phương án tốt nhất về nghiệp vụ là Kết hợp điều chuyển + mua mới.", c))
        self.assertFalse(rd.names_best("Chỉ điều chuyển đáp ứng 83,3%.", c))

    def test_engine_label_is_not_doubled(self):
        self.assertEqual(rd.reader_text("là phương án tốt nhất về mặt nghiệp vụ hiện tại"),
                         "là phương án tốt nhất về nghiệp vụ hiện tại")


class DemoWordingTests(unittest.TestCase):
    """Demo run of 2026-11-30."""
    COLLECTED = {"analyze_inventory_rebalancing": {
        "diagnosis": [{"warehouse": "Kho HCM Chính", "forecast_demand_qty": 7, "shortage_qty": 12},
                      {"warehouse": "Kho Hà Nội", "forecast_demand_qty": 0, "shortage_qty": 2}],
        "options": {"HYBRID": {"label": "Kết hợp điều chuyển + mua mới", "remaining_budget_vnd": 25000}},
        "recommendation": {"best_business_option": "HYBRID"},
        "top_shortages": [{"unit_cost": 175000}], "budget_vnd": 200000}}

    def test_shortage_given_as_forecast_demand_is_caught(self):
        wrong = ("Kho Hà Nội đang thiếu: Tồn kho của cuốn này tại Kho Hà Nội là 0 bản, trong khi nhu cầu dự kiến "
                 "trong thời gian chờ hàng là 2 bản.")
        self.assertEqual(rd.demand_figure_issues(wrong, self.COLLECTED), [wrong])
        right = "Kho Hà Nội thiếu 2 bản, nhu cầu dự kiến trong thời gian chờ hàng 0 bản."
        self.assertEqual(rd.demand_figure_issues(right, self.COLLECTED), [])
        self.assertIn("Sai nhu cầu dự kiến", rd.answer_instruction([wrong], self.COLLECTED))

    def test_spending_a_leftover_that_buys_nothing_is_caught(self):
        wrong = "Để xử lý phần còn thiếu này, bạn có thể sử dụng 25.000 ₫ còn lại hoặc chờ thêm ngân sách bổ sung."
        self.assertEqual(rd.leftover_issues(wrong, self.COLLECTED), [wrong])
        self.assertEqual(rd.leftover_issues("Ngân sách còn lại 25.000 ₫.", self.COLLECTED), [])
        rich = {"analyze_inventory_rebalancing": {**self.COLLECTED["analyze_inventory_rebalancing"],
                "options": {"HYBRID": {"label": "x", "remaining_budget_vnd": 400000}}}}
        self.assertEqual(rd.leftover_issues(wrong, rich), [])

    def test_fact_sheet_says_the_leftover_buys_no_copy(self):
        import copilot_response as cr
        text = cr._render_rebalancing(self.COLLECTED["analyze_inventory_rebalancing"])
        self.assertIn("không đủ mua thêm 1 bản", text)

    def test_cover_photo_lookup_suggests_that_books_plan(self):
        import copilot_response as cr
        from types import SimpleNamespace
        plan = cp.QueryPlan(intent="BOOK_SEARCH_QUERY", normalized="", capabilities=["book_search"])
        plan.entities = {"book_title": "7 Thói Quen"}
        staff = SimpleNamespace(is_superuser=False, permissions=["analytics.dashboard.read"])
        self.assertEqual(cr._followups(plan, {}, staff, []),
                         ["Nên điều chuyển hay mua thêm cuốn này?", "So sánh ba phương án cho cuốn này"])
        reader = SimpleNamespace(is_superuser=False, permissions=["catalog.read"])
        self.assertNotIn("Nên điều chuyển hay mua thêm cuốn này?", cr._followups(plan, {}, reader, []))


class OneBookExplanationTests(unittest.TestCase):
    """Live LLM re-run of 2026-12-08 (cover photo, rebalance.manager): figures right, reasons missing."""
    T = "7 Thói Quen Hiệu Quả - Bìa Cứng (Tái Bản 2022)"
    SCOPE = [{"warehouse": "Kho HCM Chính", "access": "WRITE"}, {"warehouse": "Kho Đà Nẵng", "access": "WRITE"},
             {"warehouse": "Kho Hà Nội", "access": "READ"}]

    def _result(self, dn_surplus, transfer, remaining, what_if=None, budget=None):
        best = {"label": "Chỉ điều chuyển", "total_shortage_qty": 7, "covered_qty": 7 - remaining,
                "remaining_shortage_qty": remaining, "transfer_qty": transfer, "purchase_qty": 0,
                "purchase_cost_vnd": 0, "shortage_covered_pct": round(100 * (7 - remaining) / 7, 1),
                "remaining_budget_vnd": budget,
                "transfers": [{"title": self.T, "quantity": transfer, "from_warehouse": "Kho Đà Nẵng",
                               "to_warehouse": "Kho HCM Chính", "source_available_after": 12 - transfer,
                               "source_protected_qty": 2, "permission": "EXECUTABLE"}] if transfer else []}
        return {"book": {"title": self.T}, "scope": self.SCOPE, "what_if": what_if or {}, "budget_vnd": budget,
                "options": {"TRANSFER_ONLY": best}, "recommendation": {"best_business_option": "TRANSFER_ONLY"},
                "top_shortages": [{"title": self.T, "shortage_qty": 7, "unit_cost": 175000}],
                "diagnosis": [{"warehouse": "Kho HCM Chính", "access": "WRITE", "available_qty": 0, "shortage_variants": 1,
                               "shortage_qty": 7, "surplus_qty": 0},
                              {"warehouse": "Kho Đà Nẵng", "access": "WRITE", "available_qty": 12, "shortage_variants": 0,
                               "shortage_qty": 0, "surplus_qty": dn_surplus}]}

    def test_fact_sheet_says_why_only_that_many_copies_move(self):
        import copilot_response as cr
        text = cr._render_rebalancing(self._result(10, 7, 0))
        self.assertIn("Kho HCM Chính chỉ thiếu 7 bản", text)
        self.assertIn("Kho Đà Nẵng dư 10 bản", text)

    def test_fact_sheet_says_what_an_excluded_source_leaves(self):
        import copilot_response as cr
        text = cr._render_rebalancing(self._result(0, 0, 7, {"exclude_source_warehouses": ["Kho Đà Nẵng"]}, 100000))
        self.assertIn("không lấy từ Kho Đà Nẵng", text)
        self.assertIn("1.225.000 ₫", text)  # 7 copies x 175.000 ₫
        self.assertIn("không đủ mua 1 bản", text)

    def test_fact_sheet_does_not_say_requests_skip_approval(self):
        import copilot_response as cr
        text = cr._render_rebalancing(self._result(10, 7, 0))
        self.assertNotIn("phê duyệt ở các kho này", text)
        self.assertIn("chờ duyệt", text)

    def test_no_approval_needed_is_said_as_no_other_manager_needed(self):
        cases = {
            "Bạn có thể tự tạo yêu cầu điều chuyển ngay mà không cần chờ phê duyệt hay phối hợp với Manager kho khác.":
                "Bạn có thể tự tạo yêu cầu điều chuyển ngay mà không cần phối hợp với Manager kho khác.",
            "Bạn tự tạo được, không cần ai phối hợp hay phê duyệt ở các kho này.":
                "Bạn tự tạo được, không cần ai phối hợp ở các kho này.",
            "Bạn có thể tạo yêu cầu ngay mà không cần chờ phê duyệt.":
                "Bạn có thể tạo yêu cầu ngay mà không cần Manager kho khác phối hợp.",
        }
        for wrong, right in cases.items():
            self.assertEqual(rd.reader_text(wrong), right)
        kept = "Yêu cầu được tạo ở trạng thái chờ duyệt."
        self.assertEqual(rd.reader_text(kept), kept)

    def test_talking_to_an_excluded_source_is_not_a_permission_error(self):
        sentence = "1.  **Trao đổi lại với Quản lý Kho Đà Nẵng:** Đây là cách nhanh nhất để bù 7 bản."
        collected = {"analyze_inventory_rebalancing": {"scope": self.SCOPE,
                                                       "what_if": {"exclude_source_warehouses": ["Kho Đà Nẵng"]}}}
        self.assertEqual(rd.permission_issues(sentence, collected), [])
        self.assertTrue(rd.permission_issues(sentence, {"analyze_inventory_rebalancing": {"scope": self.SCOPE}}))

    def test_a_stripped_bullet_leaves_no_empty_marker(self):
        answer = "Bước tiếp theo:\n1.  Trao đổi sai.\n2.  Tăng ngân sách."
        self.assertEqual(rd.strip_sentences(answer, ["Trao đổi sai."]), "Bước tiếp theo:\n2.  Tăng ngân sách.")

    def test_the_excluded_source_purchase_cost_is_grounded(self):
        r = self._result(0, 0, 7, {"exclude_source_warehouses": ["Kho Đà Nẵng"]}, 100000)
        self.assertIn(1225000, rd.numbers_in({"analyze_inventory_rebalancing": r}))
        self.assertEqual(rd.numbers_in({"analyze_inventory_rebalancing": self._result(10, 7, 0)}), [])
