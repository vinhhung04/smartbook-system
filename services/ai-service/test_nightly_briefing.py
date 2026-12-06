"""nightly_briefing tests — the scheduling math and prompt-building are pure and
tested directly. run_nightly_briefing's DB/LLM calls (agent_store, main) are faked
here rather than hit for real, but the function itself IS exercised end-to-end
against those fakes (see test_run_nightly_briefing_* below) — a real run against
this exact code once crashed on a `.action_id` vs `.id` typo that no pure-function
test would have caught."""
from __future__ import annotations

import asyncio
import sys
import types
from datetime import datetime, timedelta

import nightly_briefing
from nightly_briefing import VN_TZ, _compose_report, _next_run_at, _report_facts


def test_next_run_at_rolls_to_today_when_target_hour_still_ahead():
    now = datetime(2026, 9, 12, 0, 30, tzinfo=VN_TZ)  # 00:30, target 02:00
    result = _next_run_at(now, hour=2)
    assert result == datetime(2026, 9, 12, 2, 0, tzinfo=VN_TZ)


def test_next_run_at_rolls_to_tomorrow_when_target_hour_already_passed():
    now = datetime(2026, 9, 12, 14, 0, tzinfo=VN_TZ)  # 14:00, target 02:00 already gone today
    result = _next_run_at(now, hour=2)
    assert result == datetime(2026, 9, 13, 2, 0, tzinfo=VN_TZ)


def test_next_run_at_rolls_to_tomorrow_at_the_exact_target_hour():
    # Exactly at the target hour counts as "already passed" — otherwise a loop
    # iteration landing precisely on the hour would sleep(0) and spin.
    now = datetime(2026, 9, 12, 2, 0, tzinfo=VN_TZ)
    result = _next_run_at(now, hour=2)
    assert result == datetime(2026, 9, 13, 2, 0, tzinfo=VN_TZ)


def test_next_run_at_always_returns_a_time_in_the_future():
    for hour in range(24):
        now = datetime(2026, 9, 12, 12, 0, tzinfo=VN_TZ)
        assert _next_run_at(now, hour) > now


_SECTIONS = {
    "overdue_summary": {"total_overdue_loans": 6, "total_overdue_items": 7, "average_overdue_days": 2.5,
                        "oldest_overdue_days": 4, "items": [{"customer_name": "Lê Thanh Lan", "overdue_days": 4},
                                                           {"customer_name": "Hồ Tuấn Trung", "overdue_days": 0}]},
    "fine_summary": {"total_unpaid": 11672000, "unpaid_count": 434},
    "warehouse_stock_risk": [{"warehouse_name": "Kho Hà Nội", "out_of_stock_variants": 40,
                              "low_stock_variants": 74, "total_available_qty": 804, "total_borrowed_qty": 74}],
    "reorder_suggestions": {
        "range": {"days": 30},
        "summary": {"total_candidates": 277, "high_priority": 74, "medium_priority": 14, "low_priority": 189,
                    "estimated_total_cost": 56807050, "estimated_total_reorder_qty": 458},
        "items": [{"title": "Lão Hạc", "priority": "HIGH", "available_qty": 0, "borrow_count": 1,
                   "previous_borrow_count": 0, "reservation_count": 0, "wishlist_count": 91,
                   "suggested_reorder_qty": 5, "demand_trend_pct": 100},
                  {"_truncated": "... va 8 dong khac"}],
    },
    "reservation_funnel": {},
    "weeding_suggestions": {
        "threshold_days": 180,
        "summary": {"total_items": 59, "redistribute_count": 47, "liquidate_count": 12,
                    "total_tied_up_value": 19517630},
        "items": [{"title": "Ta Là Mèo", "warehouse_name": "Kho Hà Nội", "suggested_action": "LIQUIDATE"}],
    },
}


def test_report_figures_are_written_by_code_with_unambiguous_labels():
    text = _report_facts(_SECTIONS, whole_system=False)
    assert "**6 phiếu mượn**, **7 cuốn**" in text and "trung bình 2,5 ngày, lâu nhất 4 ngày" in text
    assert "11.672.000 đ" in text and "434 khoản" in text
    # the cost is for every suggestion, not just the urgent ones listed under it
    assert "**tất cả** 277 đề xuất (458 bản, gồm mọi mức ưu tiên): 56.807.050 đ" in text
    assert "91 lượt yêu thích (toàn hệ thống)" in text and "0 lượt đặt trước" in text
    assert "người chờ" not in text and "100%" not in text and "_truncated" not in text
    assert "“Lão Hạc”" in text  # the report renderer and PDF have no italics: no stray asterisks
    # both recommended actions, always
    assert "điều chuyển 47, thanh lý 12" in text
    assert "cộng gộp" not in text


def test_whole_system_report_lists_each_warehouse_and_warns_that_totals_hide_shortages():
    text = _report_facts(_SECTIONS, whole_system=True)
    assert "Kho Hà Nội: 40 đầu sách hết hàng" in text
    assert "cộng gộp tồn kho mọi kho" in text and "không gắn với kho nào" in text


def test_a_section_that_could_not_be_read_says_so_instead_of_showing_zero():
    text = _report_facts({**_SECTIONS, "fine_summary": {"error": "x that bai"}}, whole_system=False)
    assert "Tiền phạt: không lấy được dữ liệu" in text and "Tiền phạt chưa thu" not in text


def test_ai_comment_is_dropped_when_it_states_figures():
    ok = _compose_report("FACTS", "Ưu tiên nhắc trả sách tại chi nhánh Quận 1.", "chi nhánh Quận 1")
    assert "Nhận định của AI" in ok and "nhắc trả sách" in ok
    assert _compose_report("FACTS", "Có 12 sách cần nhập.", "chi nhánh Quận 1") == "FACTS"
    assert "AI không phản hồi" in _compose_report("FACTS", None, "chi nhánh Quận 1")


def test_analytics_sections_map_matches_the_endpoints_authenticate_internal_or_user_was_widened_for():
    # Guards against silently dropping/renaming a section without also updating
    # analytics.routes.js's authenticateInternalOrUser allowlist.
    assert set(nightly_briefing._ANALYTICS_SECTIONS.values()) == {
        "/analytics/overdue-summary",
        "/analytics/fine-summary",
        "/analytics/warehouse-stock-risk",
        "/analytics/reorder-suggestions",
        "/analytics/reservation-funnel",
        "/analytics/weeding-suggestions",
    }


class _FakeAction:
    """Mirrors agent_schemas.PendingAction's field names — deliberately NOT named
    action_id, since accessing that (instead of .id) is the exact bug this test
    exists to catch."""

    id = "act_test123"
    type = "CREATE_REPORT_DRAFT"
    summary = "Bao cao thu thu AI - 12/09/2026"
    risk = "LOW"


def test_run_nightly_briefing_reads_the_created_action_id_correctly(monkeypatch):
    async def fake_get_internal(_endpoint, truncate=True):
        return {"ok": True}

    created_kwargs = {}

    async def fake_create_pending_action(**kwargs):
        created_kwargs.update(kwargs)
        return _FakeAction()

    pushed = {}

    async def fake_push_ai_action_event(event, action_id, action_type, user_id, extra):
        pushed.update(event=event, action_id=action_id, action_type=action_type, user_id=user_id, extra=extra)

    fake_main = types.ModuleType("main")
    # No _call_text_llm on this fake module — _generate_with_text_llm's
    # `from main import _call_text_llm` fails, exercising the "LLM unreachable"
    # fallback-text path without needing a real LLM provider.

    monkeypatch.setattr(nightly_briefing, "_get_internal", fake_get_internal)
    monkeypatch.setattr(nightly_briefing, "create_pending_action", fake_create_pending_action)
    monkeypatch.setattr(nightly_briefing, "push_ai_action_event", fake_push_ai_action_event)
    monkeypatch.setitem(sys.modules, "main", fake_main)

    asyncio.run(nightly_briefing.run_nightly_briefing())

    assert created_kwargs["user_context"] is None
    assert created_kwargs["conversation_id"] is None
    assert created_kwargs["action_type"] == "CREATE_REPORT_DRAFT"
    assert "AI không phản hồi" in created_kwargs["payload"]["report_markdown"]
    assert pushed["action_id"] == "act_test123"
    assert pushed["action_type"] == "CREATE_REPORT_DRAFT"


def test_run_nightly_briefing_falls_back_to_tier2_with_its_own_longer_timeout(monkeypatch):
    # Regression guard for the real bug hit in manual verification: _chat_with_text_llm's
    # own CHAT_LLM_TIMEOUT_SECONDS (12s, tuned for live chat) was too short for this
    # job's larger prompt, silently always falling through to the plain-text fallback.
    # _generate_with_text_llm must use NIGHTLY_BRIEFING_LLM_TIMEOUT_SECONDS instead.
    async def fake_get_internal(_endpoint):
        return {"ok": True}

    async def fake_create_pending_action(**kwargs):
        return _FakeAction()

    async def fake_push_ai_action_event(*_args, **_kwargs):
        pass

    call_kwargs = {}

    async def fake_call_text_llm(
        system_prompt, user_prompt, *, max_tokens=900, temperature=0.3, timeout=None, feature="text",
    ):
        call_kwargs.update(
            system_prompt=system_prompt, user_prompt=user_prompt,
            max_tokens=max_tokens, temperature=temperature, timeout=timeout, feature=feature,
        )
        return "Bao cao gia lap tu tier 2", True

    fake_main = types.ModuleType("main")
    fake_main._call_text_llm = fake_call_text_llm

    monkeypatch.setattr(nightly_briefing, "_get_internal", fake_get_internal)
    monkeypatch.setattr(nightly_briefing, "create_pending_action", fake_create_pending_action)
    monkeypatch.setattr(nightly_briefing, "push_ai_action_event", fake_push_ai_action_event)
    monkeypatch.setitem(sys.modules, "main", fake_main)

    reply = asyncio.run(nightly_briefing._generate_with_text_llm("bat ky prompt nao"))
    assert reply == "Bao cao gia lap tu tier 2"
    assert call_kwargs["timeout"] == nightly_briefing.NIGHTLY_BRIEFING_LLM_TIMEOUT_SECONDS
    assert "bat ky prompt nao" in call_kwargs["user_prompt"]
    assert call_kwargs["feature"] == "nightly_briefing"


def test_run_nightly_briefing_writes_one_system_report_and_one_per_warehouse(monkeypatch):
    calls, created = [], []
    warehouses = [{"warehouse_id": "w-hcm", "warehouse_name": "Kho HCM Chính"},
                  {"warehouse_id": "w-dn", "warehouse_name": "Kho Đà Nẵng"}]

    async def fake_get_internal(endpoint, truncate=True):
        calls.append(endpoint)
        return warehouses if endpoint == "/analytics/warehouse-stock-risk" and not truncate else {"ok": True}

    async def fake_create_pending_action(**kwargs):
        created.append(kwargs)
        return _FakeAction()

    async def fake_push(*_args, **_kwargs):
        pass

    async def fake_generate(prompt):
        return "Nhận định " + ("HCM" if "Kho HCM Chính" in prompt else "khác")

    monkeypatch.setattr(nightly_briefing, "_get_internal", fake_get_internal)
    monkeypatch.setattr(nightly_briefing, "create_pending_action", fake_create_pending_action)
    monkeypatch.setattr(nightly_briefing, "push_ai_action_event", fake_push)
    monkeypatch.setattr(nightly_briefing, "_generate_with_text_llm", fake_generate)

    asyncio.run(nightly_briefing.run_nightly_briefing())

    assert [c["warehouse_id"] for c in created] == [None, "w-hcm", "w-dn"]
    assert all(c["user_context"] is None and c["conversation_id"] is None for c in created)
    assert "Kho HCM Chính" in created[1]["summary"] and "Kho Đà Nẵng" in created[2]["summary"]
    assert created[1]["payload"]["report_markdown"].endswith("Nhận định HCM")
    # each warehouse's six sections are read for that warehouse only
    assert sum(c.endswith("?warehouseId=w-dn") for c in calls) == 6
