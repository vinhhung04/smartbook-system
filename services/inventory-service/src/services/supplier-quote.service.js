// Supplier price quotes live in supplier_variants: one row per (supplier, book variant).
// Suppliers write only their own rows; the supplier id always comes from the signed-in
// account, never from the request body.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_COST = 9999999999.99; // Decimal(12, 2)

class QuoteError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function optionalInt(value, label, min) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > 100000) throw new QuoteError(`${label} phải là số nguyên từ ${min}`);
  return n;
}

function normalizeQuoteInput(body = {}) {
  const variantId = String(body.variant_id || "").trim();
  if (!UUID_RE.test(variantId)) throw new QuoteError("Thiếu hoặc sai mã đầu sách (variant_id)");
  const cost = Number(body.unit_cost);
  if (body.unit_cost === "" || body.unit_cost === null || !Number.isFinite(cost) || cost <= 0 || cost > MAX_COST) {
    throw new QuoteError("Giá báo phải lớn hơn 0");
  }
  let validFrom = null;
  if (body.valid_from) {
    const raw = String(body.valid_from);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) {
      throw new QuoteError("Ngày hiệu lực không hợp lệ (YYYY-MM-DD)");
    }
    validFrom = new Date(`${raw}T00:00:00Z`);
  }
  const note = body.note == null ? null : String(body.note).trim().slice(0, 500) || null;
  return {
    variant_id: variantId,
    default_cost: Math.round(cost * 100) / 100,
    min_order_qty: optionalInt(body.min_order_qty, "Số lượng tối thiểu", 1) ?? 1,
    lead_time_days: optionalInt(body.lead_time_days, "Số ngày giao", 0),
    valid_from: validFrom,
    note,
  };
}

const VARIANT_SELECT = { id: true, isbn13: true, books: { select: { title: true } } };

function mapQuote(row) {
  return {
    variant_id: row.variant_id,
    title: row.book_variants?.books?.title || null,
    isbn13: row.book_variants?.isbn13 || null,
    supplier_id: row.supplier_id,
    supplier_name: row.suppliers?.name || null,
    supplier_code: row.suppliers?.code || null,
    unit_cost: Number(row.default_cost),
    min_order_qty: row.min_order_qty,
    lead_time_days: row.lead_time_days,
    valid_from: row.valid_from ? row.valid_from.toISOString().slice(0, 10) : null,
    note: row.note || null,
    is_preferred: Boolean(row.is_preferred),
    updated_at: row.updated_at,
  };
}

async function listSupplierQuotes(db, supplierId) {
  const rows = await db.supplier_variants.findMany({
    where: { supplier_id: supplierId },
    include: { book_variants: { select: VARIANT_SELECT } },
    orderBy: { updated_at: "desc" },
  });
  return rows.map(mapQuote);
}

async function upsertSupplierQuote(db, supplierId, body) {
  const input = normalizeQuoteInput(body);
  const variant = await db.book_variants.findFirst({
    where: { id: input.variant_id, is_active: true, books: { is_active: true } },
    select: { id: true },
  });
  if (!variant) throw new QuoteError("Không tìm thấy đầu sách đang kinh doanh", 404);
  const { variant_id: variantId, ...fields } = input;
  const row = await db.supplier_variants.upsert({
    where: { supplier_id_variant_id: { supplier_id: supplierId, variant_id: variantId } },
    create: { supplier_id: supplierId, variant_id: variantId, ...fields },
    update: { ...fields, updated_at: new Date() },
    include: { book_variants: { select: VARIANT_SELECT } },
  });
  return mapQuote(row);
}

async function deleteSupplierQuote(db, supplierId, variantId) {
  if (!UUID_RE.test(String(variantId || ""))) throw new QuoteError("Sai mã đầu sách");
  const { count } = await db.supplier_variants.deleteMany({ where: { supplier_id: supplierId, variant_id: variantId } });
  if (count === 0) throw new QuoteError("Không tìm thấy báo giá", 404);
}

/** Catalog search for suppliers: title / ISBN only, no internal SKU or barcode. */
async function searchQuotableVariants(db, q) {
  const keyword = String(q || "").trim().slice(0, 100);
  if (keyword.length < 2) return [];
  const rows = await db.book_variants.findMany({
    where: {
      is_active: true,
      isbn13: { not: null },
      books: { is_active: true },
      OR: [
        { isbn13: { contains: keyword, mode: "insensitive" } },
        { books: { title: { contains: keyword, mode: "insensitive" } } },
      ],
    },
    select: VARIANT_SELECT,
    orderBy: { updated_at: "desc" },
    take: 10,
  });
  return rows.map((row) => ({ variant_id: row.id, isbn13: row.isbn13, title: row.books?.title || null }));
}

/** Quotes of every active supplier for the given variants, cheapest first. */
async function listQuotesForVariants(db, variantIds) {
  const ids = [...new Set(variantIds.map((id) => String(id).trim()).filter(Boolean))];
  if (ids.length === 0) return [];
  if (ids.length > 100 || ids.some((id) => !UUID_RE.test(id))) throw new QuoteError("Danh sách đầu sách không hợp lệ (tối đa 100)");
  const rows = await db.supplier_variants.findMany({
    where: { variant_id: { in: ids }, suppliers: { status: "ACTIVE" } },
    include: { suppliers: { select: { name: true, code: true } }, book_variants: { select: VARIANT_SELECT } },
    orderBy: [{ variant_id: "asc" }, { default_cost: "asc" }],
  });
  return rows.map(mapQuote);
}

module.exports = {
  QuoteError,
  normalizeQuoteInput,
  listSupplierQuotes,
  upsertSupplierQuote,
  deleteSupplierQuote,
  listQuotesForVariants,
  searchQuotableVariants,
};
