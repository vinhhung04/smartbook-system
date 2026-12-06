"""Autonomous nightly agent: reviews the system while nobody's asking and leaves a
morning briefing behind. It only ever creates a CREATE_REPORT_DRAFT pending action
(agent_actions.py) — the exact same human-confirm-before-anything-happens state
machine the reactive chat assistant already uses (agent_store.create_pending_action).
No new action type, no new DB table: this module is purely an unattended caller of
that existing machinery.
"""
from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, timedelta, timezone

import httpx

from agent_actions import CREATE_REPORT_DRAFT, RISK_LOW
from agent_store import create_pending_action
from assistant_tools import _truncate
from socket_emitter import push_ai_action_event

logger = logging.getLogger("uvicorn.error")

GATEWAY_URL = os.getenv("SMARTBOOK_GATEWAY_URL", "http://api-gateway:3000").rstrip("/")
INTERNAL_SERVICE_KEY = os.getenv("INTERNAL_SERVICE_KEY", "").strip()
NIGHTLY_BRIEFING_TIMEOUT_SECONDS = float(os.getenv("NIGHTLY_BRIEFING_TIMEOUT_SECONDS", "15"))
# Deliberately NOT reusing _chat_with_text_llm's own timeout (CHAT_LLM_TIMEOUT_SECONDS,
# 12s default) — that's tuned for a live chat UI where a person is waiting. Nobody is
# waiting on this background job, and its prompt (6 analytics sections of JSON, up to
# 800 output tokens) is larger than a normal chat turn — verified live: even a normally-fast
# cloud provider exceeded 12s on this prompt and silently fell through every time until
# this was split out into its own longer budget.
NIGHTLY_BRIEFING_LLM_TIMEOUT_SECONDS = float(os.getenv("NIGHTLY_BRIEFING_LLM_TIMEOUT_SECONDS", "180"))
# A staff member reads this "this morning", not within minutes like a chat action —
# the store's DEFAULT_TTL_SECONDS (600s) would expire it long before anyone looks.
NIGHTLY_BRIEFING_TTL_SECONDS = int(os.getenv("NIGHTLY_BRIEFING_TTL_SECONDS", str(24 * 3600)))
VN_TZ = timezone(timedelta(hours=7))

_ANALYTICS_SECTIONS: dict[str, str] = {
    "overdue_summary": "/analytics/overdue-summary",
    "fine_summary": "/analytics/fine-summary",
    "warehouse_stock_risk": "/analytics/warehouse-stock-risk",
    "reorder_suggestions": "/analytics/reorder-suggestions",
    "reservation_funnel": "/analytics/reservation-funnel",
    "weeding_suggestions": "/analytics/weeding-suggestions",
}


async def _get_internal(endpoint: str, truncate: bool = True) -> dict | list:
    """Same read-only analytics endpoints assistant_tools.py's tools call, but
    authenticated via the internal service key instead of a forwarded user JWT —
    there is no logged-in user behind a nightly cron. Mirrors
    analytics.routes.js's authenticateInternalOrUser convention."""
    headers = {"X-Internal-Service-Key": INTERNAL_SERVICE_KEY}
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(NIGHTLY_BRIEFING_TIMEOUT_SECONDS)) as client:
            response = await client.get(f"{GATEWAY_URL}{endpoint}", headers=headers)
        if response.status_code >= 400:
            return {"error": f"{endpoint} tra ve HTTP {response.status_code}"}
        payload = response.json()
        data = payload.get("data", payload) if isinstance(payload, dict) else payload
        return _truncate(data) if truncate else data
    except Exception as exc:
        return {"error": f"{endpoint} that bai: {type(exc).__name__}"}


_PRIORITY = {"HIGH": "cao", "MEDIUM": "vừa", "LOW": "thấp"}
_WEEDING_ACTION = {"REDISTRIBUTE": "điều chuyển", "LIQUIDATE": "thanh lý"}
_TOP = 5


def _num(value) -> str:
    """Vietnamese grouping: 11672000 -> 11.672.000, 2.5 -> 2,5."""
    return f"{float(value):,.1f}".removesuffix(".0").translate(str.maketrans(",.", ".,"))


def _rows(items) -> list[dict]:
    return [r for r in items if "_truncated" not in r]


def _overdue_lines(d, whole_system) -> list[str]:
    if not d["total_overdue_loans"]:
        return ["- Không có phiếu mượn quá hạn."]
    names = ", ".join(f"{r['customer_name']} ({r['overdue_days']} ngày)"
                      for r in _rows(d["items"])[:_TOP] if r["overdue_days"])
    return [f"- Quá hạn: **{_num(d['total_overdue_loans'])} phiếu mượn**, **{_num(d['total_overdue_items'])} cuốn**; "
            f"trễ trung bình {_num(d['average_overdue_days'])} ngày, lâu nhất {_num(d['oldest_overdue_days'])} ngày."]\
        + ([f"- Trễ lâu nhất: {names}."] if names else [])


def _fine_lines(d, whole_system) -> list[str]:
    note = " Gồm cả khoản không gắn với kho nào, nên có thể lớn hơn tổng các kho." if whole_system else ""
    return [f"- Tiền phạt chưa thu: **{_num(d['total_unpaid'])} đ** ({_num(d['unpaid_count'])} khoản).{note}"]


def _stock_lines(rows, whole_system) -> list[str]:
    return [f"- {r['warehouse_name'] + ': ' if whole_system else ''}{_num(r['out_of_stock_variants'])} đầu sách hết hàng, "
            f"{_num(r['low_stock_variants'])} dưới ngưỡng tối thiểu, {_num(r['total_available_qty'])} bản khả dụng, "
            f"{_num(r['total_borrowed_qty'])} bản đang cho mượn." for r in _rows(rows)]


def _reorder_lines(d, whole_system) -> list[str]:
    t, days = d["summary"], d["range"]["days"]
    lines = [f"- **{_num(t['total_candidates'])} đầu sách** được đề xuất xem xét: {_num(t['high_priority'])} ưu tiên cao, "
             f"{_num(t['medium_priority'])} vừa, {_num(t['low_priority'])} thấp.",
             f"- Chi phí ước tính cho **tất cả** {_num(t['total_candidates'])} đề xuất "
             f"({_num(t['estimated_total_reorder_qty'])} bản, gồm mọi mức ưu tiên): {_num(t['estimated_total_cost'])} đ."]
    for r in _rows(d["items"])[:_TOP]:
        wished = f", {_num(r['wishlist_count'])} lượt yêu thích (toàn hệ thống)" if r["wishlist_count"] else ""
        lines.append(f"- “{r['title']}” (ưu tiên {_PRIORITY.get(r['priority'], r['priority'])}): còn {_num(r['available_qty'])} bản, "
                     f"{days} ngày qua {_num(r['borrow_count'])} lượt mượn (kỳ trước {_num(r['previous_borrow_count'])}) và "
                     f"{_num(r['reservation_count'])} lượt đặt trước{wished}. Đề xuất nhập {_num(r['suggested_reorder_qty'])} bản.")
    if whole_system:
        lines.append("- Lưu ý: đề xuất ở đây cộng gộp tồn kho mọi kho, một sách còn ở nơi khác vẫn có thể đã hết "
                     "tại một chi nhánh. Xem bản tin từng kho trước khi quyết định nhập.")
    return lines


def _weeding_lines(d, whole_system) -> list[str]:
    t = d["summary"]
    if not t["total_items"]:
        return ["- Không có sách nào vượt ngưỡng không lưu thông."]
    unit = "mục (mỗi mục là một đầu sách ở một kho)" if whole_system else "đầu sách"
    lines = [f"- **{_num(t['total_items'])} {unit}** không có lượt mượn trên {d['threshold_days']} ngày, "
             f"giá trị tồn {_num(t['total_tied_up_value'])} đ. Đề xuất: điều chuyển {_num(t['redistribute_count'])}, "
             f"thanh lý {_num(t['liquidate_count'])}."]
    for r in _rows(d["items"])[:_TOP]:
        where = f", {r['warehouse_name']}" if whole_system else ""
        lines.append(f"- “{r['title']}”{where}: {_WEEDING_ACTION.get(r['suggested_action'], r['suggested_action'])}.")
    return lines


def _report_facts(sections: dict, whole_system: bool) -> str:
    """Every figure and list in the briefing, written by code: the model used to attach
    totals to the wrong list, miscount and rename fields when it wrote these itself."""
    blocks = (("Quá hạn", "overdue_summary", _overdue_lines), ("Tiền phạt", "fine_summary", _fine_lines),
              ("Tồn kho", "warehouse_stock_risk", _stock_lines), ("Đề xuất nhập", "reorder_suggestions", _reorder_lines),
              ("Sách lâu không lưu thông", "weeding_suggestions", _weeding_lines))
    out = []
    for title, key, render in blocks:
        try:
            lines = render(sections[key], whole_system)
        except (KeyError, TypeError, ValueError, AttributeError):
            lines = [f"- {title}: không lấy được dữ liệu."]
        out.append(f"## {title}\n" + "\n".join(lines))
    return "\n\n".join(out)


def _build_prompt(facts: str, scope: str) -> str:
    return (
        f"Bạn là trợ lý AI của thư viện SmartBook. Dưới đây là bản số liệu sáng nay của {scope}.\n"
        "Viết BẰNG TIẾNG VIỆT một đoạn tối đa 3 câu gợi ý việc nên ưu tiên hôm nay. Số liệu đã được "
        "trình bày riêng, nên TUYỆT ĐỐI KHÔNG viết chữ số nào, không nêu tên sách hay tên người, "
        "không suy đoán nguyên nhân hay xu hướng, không dùng tiêu đề hay danh sách.\n\n"
        f"{facts}"
    )


def _compose_report(facts: str, comment: str | None, scope: str) -> str:
    if not comment:
        return f"{facts}\n\nAI không phản hồi nên bản tin này không có phần nhận định."
    comment = comment.strip()
    # a figure in the comment is unchecked: drop the comment (the scope name may hold one, "Quận 1")
    if any(ch.isdigit() for ch in comment.replace(scope, "").replace(scope[:1].upper() + scope[1:], "")):
        return facts
    return f"{facts}\n\n## Nhận định của AI\n{comment}"


async def _generate_with_text_llm(prompt: str) -> str | None:
    """Calls the same text-generation path _chat_with_text_llm uses
    (OpenRouter/Qwen), but with NIGHTLY_BRIEFING_LLM_TIMEOUT_SECONDS instead
    of that function's own chat-tuned timeout — see the constant's comment."""
    try:
        # Lazy import: main.py imports this module to schedule the startup task, so a
        # top-of-file import here would be circular (main -> nightly_briefing -> main).
        from main import _call_text_llm

        # Wrapped as "User: ...\nAssistant:" for the same instruction-following
        # reason a plain single-turn prompt benefits from a role-labelled frame,
        # even though this goes through a proper chat-messages call.
        reply, ok = await _call_text_llm(
            "", f"User: {prompt}\nAssistant:",
            max_tokens=800, temperature=0.4, timeout=NIGHTLY_BRIEFING_LLM_TIMEOUT_SECONDS,
            feature="nightly_briefing",
        )
        return (reply or None) if ok else None
    except Exception as exc:
        logger.warning("[nightly-briefing] Generate failed: %s", exc)
        return None


class BriefingUnavailable(Exception):
    pass


async def list_warehouses() -> list[dict]:
    """Every active warehouse ({warehouse_id, name}); empty when analytics cannot answer."""
    # every active warehouse has a row here (LEFT JOIN in analytics), untruncated
    rows = await _get_internal("/analytics/warehouse-stock-risk", truncate=False)
    return [{"warehouse_id": str(r["warehouse_id"]), "name": r.get("warehouse_name") or str(r["warehouse_id"])}
            for r in (rows if isinstance(rows, list) else []) if isinstance(r, dict) and r.get("warehouse_id")]


async def write_briefing(scope: str, warehouse_id: str | None, requested_by: str | None = None):
    """One report: the six sections for one warehouse (warehouse_id) or for every
    warehouse (None - shown to admins only, routes_actions._unowned_visible_to).
    Either way nobody "owns" it, so the warehouse's readers see it. requested_by
    marks one a person asked for: it fails (BriefingUnavailable) instead of
    leaving a report that says the model did not answer."""
    today = datetime.now(VN_TZ).strftime("%d/%m/%Y")
    suffix = f"?warehouseId={warehouse_id}" if warehouse_id else ""
    sections = {key: await _get_internal(endpoint + suffix) for key, endpoint in _ANALYTICS_SECTIONS.items()}

    if requested_by and all(isinstance(v, dict) and "error" in v for v in sections.values()):
        raise BriefingUnavailable("analytics")

    facts = _report_facts(sections, whole_system=warehouse_id is None)
    comment = await _generate_with_text_llm(_build_prompt(facts, scope))
    if requested_by and not comment:
        raise BriefingUnavailable("llm")
    reply = _compose_report(facts, comment, scope)

    report_title = f"Báo cáo thủ thư AI – {scope[:1].upper() + scope[1:]} – {today}"
    action = await create_pending_action(
        action_type=CREATE_REPORT_DRAFT,
        summary=report_title,
        payload={"report_markdown": reply, "report_title": report_title, "sections": sections,
                 "warehouse_id": warehouse_id, "scope": scope,
                 **({"requested_by_user_id": requested_by} if requested_by else {})},
        risk=RISK_LOW,
        sources=[{"name": key, "endpoint": endpoint + suffix} for key, endpoint in _ANALYTICS_SECTIONS.items()],
        intent="nightly_briefing",
        created_from_message="",
        requires_review=False,
        user_context=None,
        conversation_id=None,
        ttl_seconds=NIGHTLY_BRIEFING_TTL_SECONDS,
        warehouse_id=warehouse_id,
    )
    await push_ai_action_event(
        "ai_action:created",
        action.id,
        action.type,
        None,
        {"summary": action.summary, "risk": action.risk},
    )
    logger.info("[nightly-briefing] created %s (%s)", action.id, report_title)
    return action


async def run_nightly_briefing() -> None:
    """A whole-system report for admins, then one per active warehouse for the people
    who may read that warehouse. One failing report does not stop the others."""
    warehouses = [(w["warehouse_id"], w["name"]) for w in await list_warehouses()]
    for warehouse_id, scope in [(None, "toàn hệ thống"), *warehouses]:
        try:
            await write_briefing(scope, warehouse_id)
        except Exception:
            logger.exception("[nightly-briefing] report for %s failed", scope)


def _next_run_at(now_vn: datetime, hour: int) -> datetime:
    """Pure scheduling math, split out from the loop below so it's unit-testable
    without waiting on real time. `now_vn` must already be in Vietnam time."""
    next_run = now_vn.replace(hour=hour, minute=0, second=0, microsecond=0)
    if next_run <= now_vn:
        next_run += timedelta(days=1)
    return next_run


async def nightly_briefing_loop(stop_event=None) -> None:
    """Sleeps until the next configured Vietnam-time hour, runs the briefing, repeats.
    Vietnam time is computed via an explicit UTC+7 offset rather than the server's own
    clock — containers default to UTC, and using local time directly would run this
    7 hours off from what NIGHTLY_BRIEFING_HOUR_VN actually means (same lesson learned
    building VNPay's formatVnpDate in services/borrow-service)."""
    hour = int(os.getenv("NIGHTLY_BRIEFING_HOUR_VN", "2"))
    while stop_event is None or not stop_event.is_set():
        now_vn = datetime.now(VN_TZ)
        next_run = _next_run_at(now_vn, hour)
        from ai_core.lifecycle import wait_for_next
        await wait_for_next(stop_event, (next_run - now_vn).total_seconds())
        if stop_event is not None and stop_event.is_set():
            return
        try:
            await run_nightly_briefing()
        except Exception:
            logger.exception("[nightly-briefing] run failed")
