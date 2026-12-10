from __future__ import annotations

from datetime import datetime, timedelta, timezone
import re
import unicodedata


DASHBOARD_SUMMARY_QUERY = "DASHBOARD_SUMMARY_QUERY"
LOW_STOCK_QUERY = "LOW_STOCK_QUERY"
TOP_BORROWED_BOOKS_QUERY = "TOP_BORROWED_BOOKS_QUERY"
OVERDUE_LOAN_QUERY = "OVERDUE_LOAN_QUERY"
FINE_SUMMARY_QUERY = "FINE_SUMMARY_QUERY"
BORROW_TREND_QUERY = "BORROW_TREND_QUERY"
RESERVATION_QUERY = "RESERVATION_QUERY"
BOOK_SEARCH_QUERY = "BOOK_SEARCH_QUERY"
REORDER_SUGGESTION_QUERY = "REORDER_SUGGESTION_QUERY"
AGING_INVENTORY_QUERY = "AGING_INVENTORY_QUERY"
GENERAL_QUERY = "GENERAL_QUERY"

# Intents that should still reach retrieve_context() even for roles blocked
# from system-wide analytics (CUSTOMER, SUPPLIER - see
# user_personal_context.ANALYTICS_BLOCKED_ROLES): book search was always exempt
# so customers can look up the catalog; GENERAL_QUERY is exempt too so FAQ
# semantic search (faq_retrieval.find_relevant) answers policy questions for
# every role, not just staff.
ANALYTICS_BLOCK_EXEMPT_INTENTS: frozenset[str] = frozenset({BOOK_SEARCH_QUERY, GENERAL_QUERY})


def normalize_text(value: str) -> str:
    text = unicodedata.normalize("NFD", value or "")
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    # "đ"/"Đ" has no accent to strip via NFD — it's an atomic base letter in
    # Unicode, not a composed base+combining-mark sequence — so it survives
    # the loop above unchanged and must be folded to plain "d"/"D" explicitly.
    text = text.replace("đ", "d").replace("Đ", "D")
    return text.lower().strip()


def _contains_any(text: str, keywords: list[str]) -> bool:
    return any(keyword in text for keyword in keywords)


# Vietnamese interrogative markers, for messages that ask a real question
# without a "?" (common in casual chat input). Used by is_information_seeking()
# to tell "chào bạn" (small talk) apart from "phí phạt tính thế nào" (a question
# that deserves an abstention reply rather than silence, when NO_EVIDENCE - see
# main.py's /chat handler).
_QUESTION_MARKERS = [
    "la gi", "nhu the nao", "the nao", "lam sao", "lam the nao", "khi nao",
    "o dau", "tai sao", "vi sao", "bao nhieu", "bao lau", "duoc khong",
    "co khong", "ra sao", "bang bao nhieu",
]


def is_information_seeking(message: str) -> bool:
    """True for a message that is asking something (and so deserves an explicit
    "chưa đủ dữ liệu" reply when retrieval finds NO_EVIDENCE), False for small
    talk/greetings that should still reach the LLM even with an empty RAG
    context."""
    text = (message or "").strip()
    if not text:
        return False
    if "?" in text:
        return True
    return _contains_any(normalize_text(text), _QUESTION_MARKERS)


# A POLICY question asks how the library works ("phí phạt tính thế nào", "có
# được ... không", "bao lâu", "đúng không"); a DATA question asks about the
# current state ("có bao nhiêu phiếu quá hạn", "tôi có khoản phạt nào", "kho
# nào thiếu sách"). The keyword intents below match the topic word ("phạt",
# "quá hạn", "đặt sách") and cannot tell the two apart, so a policy question
# was answered with fine/loan statistics instead of the library's documents.
_POLICY_CUES = [
    "nhu the nao", "the nao", "lam sao", "lam the nao", "lam gi", "bang cach nao", "quy dinh", "chinh sach",
    "toi da", "duoc phep", "co duoc", "duoc khong", "co the", "co bi", "bi phat", "bao lau", "dung khong",
    "phai khong", "co dung", "khac nhau", "la gi", "gom nhung", "nhung loai", "nhung ai", "ai duoc", "khi nao",
    "neu ", "den bao nhieu", "phai den", "muc phat", "muc phi", "phi den", "hang the", "the doc",
    "bac si", "vang hoang", "thuong de", "chua cap nhat", "co nhung", "ra sao", "kieu gi", "bi sao",
    "nhung gi", "nhung buoc", "mot luc", "ngay nao", "may gio", "dia chi", "may lop", "nghia vu", "ai duyet",
    "cho ai", "hang thanh vien", "thanh vien moi", "menh gia", "goi thanh vien", "dang ky", "co can",
    # a fee amount is a rule: "Phí phạt trả sách muộn là bao nhiêu?", "Trả muộn 1 ngày mất bao nhiêu?"
    "phi phat", "phi tre han", "phi lam the", "phi thanh vien", "moi ngay", "mot ngay", " 1 ngay",
]
# "có ... không" (yes/no about a rule or a service), kept short so it stays one clause
_YES_NO = re.compile(r"\bco\b[^?.!]{1,60}\bkhong\b")
# Any of these makes it a question about current data, whatever else it says.
_DATA_CUES = [
    "hien co", "hien tai co", "hien dang", "bao nhieu phieu", "bao nhieu dau sach", "bao nhieu cuon dang",
    "danh sach", "thong ke", "tong ", "tinh hinh", "hom nay", "hom qua", "tuan nay", "tuan truoc", "thang nay",
    "thang truoc", "nam nay", "gan day", "cua toi", "toi dang", "toi co sach", "toi co khoan", "toi co phieu",
    "toi con ", "dang cho", "nao dang", "nao qua han", "nao ton", "nao sap", "sach nao", "kho nao", "dau sach nao",
    "loan nao", "phieu nao", "reservation nao", "khach nao", "cuon nao", "top ", "xep hang", "so sanh", "xu huong",
    "bieu do", "du bao", "ngan sach", "trieu", "tim sach", "co sach", "isbn 97", "tac gia", "tac pham", "rui ro",
    "ton kho thap", "het hang nhat", "kpi", "dashboard", "chi nhanh district", "kho ha noi", "kho hcm",
    "tieu thuyet", "truyen nao", "tap tho", "pheu", "dang the nao", "so voi", "luot muon", "giam so", "so phieu",
    "can nhap", "cho hang",
    # "có <sách X> không" is a catalog lookup; "có nên ..." asks for advice on the data
    "co cuon", "co bo ", "co truyen", "truyen tranh", "co giao trinh", "co nen", "nen nhap", "thanh ly",
    "dang thieu", "ton lau", "ton kho lau", "liet ke", "khach hang qua han",
    # "Tôi có những việc gì cần làm?" asks for the user's own work, not a procedure
    "viec can lam", "viec gi can lam", "nhung viec gi", "viec can xu ly", "nhiem vu cua toi",
    # money owed or collected is current data, not the fee rule
    "chua thu", "da thu", "phai thu", "chua thanh toan",
]


def is_policy_question(message: str) -> bool:
    """True for a question about the library's rules or procedures (answered
    from the documents), False for one about current data or anything else."""
    normalized = normalize_text(message)
    asks_policy = _contains_any(normalized, _POLICY_CUES) or bool(_YES_NO.search(normalized))
    return asks_policy and not _contains_any(normalized, _DATA_CUES)


_SELF_REFERENCE = re.compile(r"\btoi\b|\bcua minh\b|\bminh (?:dang|co|da|con)\b")


def refers_to_self(message: str) -> bool:
    """The question is about the asker ('tôi', 'của mình', 'mình đang...')."""
    return bool(_SELF_REFERENCE.search(normalize_text(message)))


def asks_about_own_data(message: str) -> bool:
    """'Tôi đang mượn những sách nào?' - answered from the user's own records,
    not from the documents. A rule question about oneself ('Tôi được mượn tối
    đa bao nhiêu cuốn?') is still a policy question."""
    return refers_to_self(message) and not is_policy_question(message)


_RECORD_CODE = re.compile(r"\b[a-z]{2,6}-[a-z0-9]+(?:-[a-z0-9]+)+\b")


def names_loaded_record(message: str, personal_summary: str) -> bool:
    """'Đơn PO-20261125-JWN7BH đang ở trạng thái nào?' names one of the asker's own
    records by its number; when that number is in the data loaded for them, the
    question is answered from it rather than abstained on for want of a document."""
    summary = (personal_summary or "").lower()
    return any(code in summary for code in _RECORD_CODE.findall((message or "").lower()))


def _iso_date(value: datetime) -> str:
    return value.date().isoformat()


def _iso_datetime(value: datetime) -> str:
    return value.isoformat().replace("+00:00", "Z")


def _detect_time_range(normalized: str) -> dict | None:
    now = datetime.now(timezone.utc)

    if _contains_any(normalized, ["hom nay", "today"]):
        return {"from": _iso_date(now), "to": _iso_datetime(now)}

    if _contains_any(normalized, ["thang nay", "this month"]):
        start = now.replace(day=1)
        return {"from": _iso_date(start), "to": _iso_datetime(now)}

    if _contains_any(normalized, ["7 ngay", "7 day", "tuan qua", "1 tuan"]):
        return {"from": _iso_date(now - timedelta(days=7)), "to": _iso_datetime(now)}

    if _contains_any(normalized, ["30 ngay", "30 day", "gan day", "vua qua"]):
        return {"from": _iso_date(now - timedelta(days=30)), "to": _iso_datetime(now)}

    day_match = re.search(r"(\d{1,3})\s*(ngay|day|days)", normalized)
    if day_match:
        days = max(1, min(int(day_match.group(1)), 365))
        return {"from": _iso_date(now - timedelta(days=days)), "to": _iso_datetime(now)}

    month_match = re.search(r"(\d{1,2})\s*(thang|month|months)", normalized)
    if month_match:
        months = max(1, min(int(month_match.group(1)), 24))
        return {"from": _iso_date(now - timedelta(days=months * 30)), "to": _iso_datetime(now)}

    return None


def _extract_book_query(message: str, normalized: str) -> str:
    patterns = [
        r"co sach\s+(.+?)\s+(khong|ko|khong\?)",
        r"tim sach\s+(?:ve|cua tac gia|tac gia)?\s*(.+)",
        r"sach cua tac gia\s+(.+)",
        r"sach ve chu de\s+(.+)",
    ]

    for pattern in patterns:
        match = re.search(pattern, normalized)
        if match:
            value = match.group(1).strip(" ?.!")
            return value or message.strip()

    cleaned = re.sub(
        r"\b(co sach|tim sach|sach ve|sach cua|khong|ko|khong\?)\b",
        " ",
        normalized,
    )
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ?.!")
    return cleaned or message.strip()


def detect_intent(message: str) -> dict:
    normalized = normalize_text(message)
    time_range = _detect_time_range(normalized)
    granularity = "month" if _contains_any(normalized, ["theo thang", "hang thang", "6 thang", "month"]) else "day"

    # More specific intents must be checked before broader stock/search rules.
    if _contains_any(normalized, [
        "nhap them",
        "bo sung",
        "can bo sung",
        "mua them",
        "reorder",
        "suggest reorder",
        "reorder suggestion",
        "goi y nhap",
        "nen nhap them",
        "du bao nhu cau",
        "demand forecasting",
        "de xuat nhap",
        "tao de xuat",
        "purchase request",
        "don nhap",
        # Phrases for "create purchase request" in Vietnamese
        "phieu nhap",
        "tao phieu nhap",
        "phieu yeu cau nhap",
        "nhap sach",
        "yeu cau nhap",
    ]):
        return {
            "intent": REORDER_SUGGESTION_QUERY,
            "confidence": 0.9,
            "time_range": time_range or _detect_time_range("30 ngay"),
            "query": message.strip(),
        }

    if _contains_any(normalized, ["qua han", "chua tra", "tre han", "overdue"]):
        return {
            "intent": OVERDUE_LOAN_QUERY,
            "confidence": 0.92,
            "time_range": time_range,
            "query": message.strip(),
        }

    if _contains_any(normalized, ["tien phat", "phi phat", "phat chua thu", "tong phat", "khoan phat", "fine"]):
        return {
            "intent": FINE_SUMMARY_QUERY,
            "confidence": 0.9,
            "time_range": time_range,
            "query": message.strip(),
        }

    if _contains_any(normalized, ["top sach", "hot", "pho bien", "muon nhieu", "borrowed book", "popular"]):
        return {
            "intent": TOP_BORROWED_BOOKS_QUERY,
            "confidence": 0.9,
            "time_range": time_range or _detect_time_range("30 ngay"),
            "query": message.strip(),
        }

    if _contains_any(normalized, ["xu huong", "bieu do", "trend", "muon tra", "thang nay muon"]):
        return {
            "intent": BORROW_TREND_QUERY,
            "confidence": 0.86,
            "time_range": time_range or _detect_time_range("30 ngay"),
            "query": message.strip(),
            "granularity": granularity,
        }

    if _contains_any(normalized, ["dat cho", "reservation", "giu sach", "dat sach", "muon sach", "dang ky muon"]):
        return {
            "intent": RESERVATION_QUERY,
            "confidence": 0.86,
            "time_range": time_range,
            "query": message.strip(),
        }

    if _contains_any(normalized, [
        "sap het hang", "ton kho thap", "het hang", "rui ro ton kho",
        "low stock", "out of stock", "canh bao ton kho", "stock alert",
        # Additional patterns for low-stock queries
        "ton thap",        # tồn thấp (without kho)
        "duoi nguong",     # dưới ngưỡng
        "nguong ton",      # ngưỡng tồn
        "thieu sach",      # thiếu sách (natural Vietnamese word order)
        "sach thieu",      # sách thiếu (reversed)
        "dang thieu",      # đang thiếu
        "con it sach",     # còn ít sách
        "sach sap het",    # sách sắp hết
    ]):
        return {
            "intent": LOW_STOCK_QUERY,
            "confidence": 0.9,
            "time_range": time_range,
            "query": message.strip(),
        }

    if _contains_any(normalized, [
        "ton kho lau",       # tồn kho lâu
        "khong hoat dong",   # không hoạt động
        "khong ban duoc",    # không bán được
        "khong ai muon",     # không ai mượn
        "e ton",              # ế tồn
        "hang chet",          # hàng chết / tồn kho chết
        "dead stock",
        "sach cu khong ai",
        "lau khong ai muon",
    ]):
        return {
            "intent": AGING_INVENTORY_QUERY,
            "confidence": 0.88,
            "time_range": time_range or _detect_time_range("90 ngay"),
            "query": message.strip(),
        }

    if _contains_any(normalized, ["ton kho", "inventory", "stock"]):
        return {
            "intent": LOW_STOCK_QUERY,
            "confidence": 0.78,
            "time_range": time_range,
            "query": message.strip(),
        }

    if _contains_any(normalized, ["dashboard", "kpi", "tong quan", "tinh hinh thu vien", "tinh hinh he thong", "system summary", "bao cao", "tao bao cao", "lap bao cao"]):
        return {
            "intent": DASHBOARD_SUMMARY_QUERY,
            "confidence": 0.84,
            "time_range": time_range,
            "query": message.strip(),
        }

    if _contains_any(normalized, ["co sach", "tim sach", "sach ve", "tac gia", "isbn", "book"]):
        return {
            "intent": BOOK_SEARCH_QUERY,
            "confidence": 0.82,
            "time_range": time_range,
            "query": _extract_book_query(message, normalized),
        }

    return {
        "intent": GENERAL_QUERY,
        "confidence": 0.35,
        "time_range": time_range,
        "query": message.strip(),
    }
