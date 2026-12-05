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
from nightly_briefing import VN_TZ, _build_prompt, _next_run_at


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


def test_build_prompt_embeds_the_date_and_valid_json_sections():
    sections = {"overdue_summary": {"total": 5}, "fine_summary": {"error": "x that bai: TimeoutException"}}
    prompt = _build_prompt("12/09/2026", sections)
    assert "12/09/2026" in prompt
    assert '"overdue_summary"' in prompt
    assert '"total": 5' in prompt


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
    assert "Khong the tao bao cao" in created_kwargs["payload"]["report_markdown"]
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
        return "bao cao " + ("HCM" if "Kho HCM Chính" in prompt else "khac")

    monkeypatch.setattr(nightly_briefing, "_get_internal", fake_get_internal)
    monkeypatch.setattr(nightly_briefing, "create_pending_action", fake_create_pending_action)
    monkeypatch.setattr(nightly_briefing, "push_ai_action_event", fake_push)
    monkeypatch.setattr(nightly_briefing, "_generate_with_text_llm", fake_generate)

    asyncio.run(nightly_briefing.run_nightly_briefing())

    assert [c["warehouse_id"] for c in created] == [None, "w-hcm", "w-dn"]
    assert all(c["user_context"] is None and c["conversation_id"] is None for c in created)
    assert "Kho HCM Chính" in created[1]["summary"] and "Kho Đà Nẵng" in created[2]["summary"]
    assert created[1]["payload"]["report_markdown"] == "bao cao HCM"
    # each warehouse's six sections are read for that warehouse only
    assert sum(c.endswith("?warehouseId=w-dn") for c in calls) == 6
