// Request for quotation (RFQ): SmartBook invites several suppliers to price the books of some
// approved purchase requests, compares the sealed answers per book and turns the chosen quotes into
// one DRAFT purchase order per winning supplier. Decisions live in pure functions (validate*, plan*)
// so they can be tested without a database; the db* functions only load and write.

const { snapshotFromVariant } = require("./purchase-order-line.service");
const { vnDateStamp } = require("../utils/date-stamp");
const { purchasingStopError } = require("./purchasing-stop.service");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_COST = 9999999999.99; // Decimal(12, 2)

class RfqError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function uuidList(value, label, max) {
  const ids = [...new Set((Array.isArray(value) ? value : []).map((id) => String(id || "").trim()))];
  if (ids.length === 0) throw new RfqError(`Chọn ít nhất một ${label}`);
  if (ids.length > max) throw new RfqError(`Tối đa ${max} ${label}`);
  if (ids.some((id) => !UUID_RE.test(id))) throw new RfqError(`Danh sách ${label} không hợp lệ`);
  return ids;
}

function parseDeadline(value, now) {
  const deadline = new Date(String(value || ""));
  if (!value || Number.isNaN(deadline.getTime())) throw new RfqError("Hạn trả lời không hợp lệ");
  if (deadline <= now) throw new RfqError("Hạn trả lời phải ở tương lai");
  if (deadline - now > 60 * 24 * 3600 * 1000) throw new RfqError("Hạn trả lời tối đa 60 ngày");
  return deadline;
}

function optionalInt(value, label, min) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > 100000) throw new RfqError(`${label} phải là số nguyên từ ${min}`);
  return n;
}

function optionalDate(value, label) {
  if (!value) return null;
  const raw = String(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) throw new RfqError(`${label} không hợp lệ (YYYY-MM-DD)`);
  return new Date(`${raw}T00:00:00Z`);
}

const text = (value, max = 500) => (value == null ? null : String(value).trim().slice(0, max) || null);

/** Create input: which approved requests, which suppliers, until when. */
function normalizeCreateInput(body = {}, now = new Date()) {
  return {
    purchase_request_ids: uuidList(body.purchase_request_ids, "đề xuất nhập", 50),
    supplier_ids: uuidList(body.supplier_ids, "nhà cung cấp", 20),
    response_deadline: parseDeadline(body.response_deadline, now),
    note: text(body.note, 1000),
  };
}

/**
 * The requests must all be approved, not yet ordered, linked to a catalog book, in one warehouse,
 * not already in an open RFQ and for different books. Returns the RFQ lines and the warehouse.
 */
function validateRequestsForRfq(requests, requestedIds, openRfqRequestIds = new Set()) {
  if (requests.length !== requestedIds.length) throw new RfqError("Không tìm thấy một số đề xuất nhập", 404);
  const warehouses = new Set(requests.map((r) => r.warehouse_id));
  if (warehouses.size !== 1) throw new RfqError("Các đề xuất trong một yêu cầu báo giá phải cùng kho");
  const seenVariants = new Set();
  for (const r of requests) {
    const label = r.request_number || r.id;
    if (r.status !== "APPROVED" || r.purchase_order_id) throw new RfqError(`Đề xuất ${label} phải đã duyệt và chưa vào đơn mua`);
    if (!r.book_variant_id) throw new RfqError(`Đề xuất ${label} chưa gắn đầu sách trong danh mục`);
    if (openRfqRequestIds.has(r.id)) throw new RfqError(`Đề xuất ${label} đang nằm trong một yêu cầu báo giá khác`, 409);
    if (seenVariants.has(r.book_variant_id)) throw new RfqError(`Đề xuất ${label} trùng đầu sách với đề xuất khác`);
    seenVariants.add(r.book_variant_id);
  }
  return {
    warehouse_id: requests[0].warehouse_id,
    items: requests.map((r) => ({ variant_id: r.book_variant_id, quantity: r.quantity_requested, purchase_request_id: r.id })),
  };
}

function assertSupplierMayAnswer(rfq, invite, now = new Date()) {
  if (!invite) throw new RfqError("Không tìm thấy yêu cầu báo giá", 404);
  if (rfq.status !== "OPEN") throw new RfqError("Yêu cầu báo giá đã đóng", 409);
  if (new Date(rfq.response_deadline) < now) throw new RfqError("Đã quá hạn trả lời", 409);
}

/** A supplier's answer replaces its previous one: lines it leaves out are books it does not quote. */
function validateAnswer(rfq, invite, rfqItems, body = {}, now = new Date()) {
  assertSupplierMayAnswer(rfq, invite, now);
  const itemIds = new Set(rfqItems.map((item) => item.id));
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (lines.length === 0) throw new RfqError("Báo giá ít nhất một đầu sách, hoặc chọn từ chối");
  const seen = new Set();
  return lines.map((line) => {
    const itemId = String(line?.rfq_item_id || "");
    if (!itemIds.has(itemId)) throw new RfqError("Dòng báo giá không thuộc yêu cầu này");
    if (seen.has(itemId)) throw new RfqError("Một đầu sách bị báo giá hai lần");
    seen.add(itemId);
    const cost = Number(line.unit_cost);
    if (line.unit_cost === "" || line.unit_cost == null || !Number.isFinite(cost) || cost <= 0 || cost > MAX_COST) throw new RfqError("Giá báo phải lớn hơn 0");
    const available = optionalInt(line.available_qty, "Số lượng cung cấp được", 1);
    if (available === null) throw new RfqError("Nhập số lượng cung cấp được");
    return {
      rfq_item_id: itemId,
      unit_cost: Math.round(cost * 100) / 100,
      available_qty: available,
      lead_time_days: optionalInt(line.lead_time_days, "Số ngày giao", 0),
      valid_until: optionalDate(line.valid_until, "Hạn hiệu lực"),
      note: text(line.note),
    };
  });
}

/**
 * awards: [{ rfq_item_id, supplier_id }], at most one per line. Lines left out are not ordered and
 * their purchase requests go back to "approved". Returns the purchase orders to create, grouped
 * by supplier, each line carrying the quote it was awarded on.
 */
function planAward(rfq, rfqItems, quotes, awards, activeSupplierIds) {
  if (rfq.status !== "OPEN") throw new RfqError("Yêu cầu báo giá đã đóng", 409);
  const list = Array.isArray(awards) ? awards : [];
  if (list.length === 0) throw new RfqError("Chọn báo giá cho ít nhất một đầu sách");
  const itemsById = new Map(rfqItems.map((item) => [item.id, item]));
  const seen = new Set();
  const bySupplier = new Map();
  for (const award of list) {
    const item = itemsById.get(String(award?.rfq_item_id || ""));
    if (!item) throw new RfqError("Dòng được chọn không thuộc yêu cầu này");
    if (seen.has(item.id)) throw new RfqError("Mỗi đầu sách chỉ chọn một nhà cung cấp");
    seen.add(item.id);
    const quote = quotes.find((q) => q.rfq_item_id === item.id && q.supplier_id === String(award.supplier_id || ""));
    if (!quote) throw new RfqError("Nhà cung cấp được chọn chưa báo giá đầu sách này");
    if (!activeSupplierIds.has(quote.supplier_id)) throw new RfqError("Nhà cung cấp được chọn đang ngừng hợp tác");
    if (!bySupplier.has(quote.supplier_id)) bySupplier.set(quote.supplier_id, []);
    bySupplier.get(quote.supplier_id).push({ item, quote });
  }
  return [...bySupplier.entries()].map(([supplier_id, lines]) => ({ supplier_id, lines }));
}

const vnd = (value) => `${Number(value).toLocaleString("vi-VN")} đ`;

function quoteNote(rfqNumber, quote) {
  return [`Giá báo ${rfqNumber}: ${vnd(quote.unit_cost)}`,
    quote.lead_time_days != null ? `giao ${quote.lead_time_days} ngày` : null,
    quote.available_qty != null ? `cung cấp được ${quote.available_qty} cuốn` : null].filter(Boolean).join(", ");
}

// ─── database ───────────────────────────────────────────────────────────────

const ITEM_INCLUDE = {
  book_variants: { select: { id: true, isbn13: true, books: { select: { title: true } } } },
  purchase_requests: { select: { id: true, request_number: true } },
  purchase_orders: { select: { id: true, po_number: true, supplier_id: true } },
};

function rfqNumber() {
  return `RFQ-${vnDateStamp()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
}

async function loadRequestsForCreate(db, input) {
  const requests = await db.purchase_requests.findMany({ where: { id: { in: input.purchase_request_ids } } });
  const open = await db.rfq_items.findMany({
    where: { purchase_request_id: { in: input.purchase_request_ids }, rfqs: { status: "OPEN" } },
    select: { purchase_request_id: true },
  });
  const plan = validateRequestsForRfq(requests, input.purchase_request_ids, new Set(open.map((row) => row.purchase_request_id)));
  const stopped = await purchasingStopError(db, plan.items.map((item) => item.variant_id));
  if (stopped) throw new RfqError(stopped, 409);
  return plan;
}

async function createRfq(db, input, plan, userId) {
  const suppliers = await db.suppliers.findMany({ where: { id: { in: input.supplier_ids }, status: "ACTIVE" }, select: { id: true } });
  if (suppliers.length !== input.supplier_ids.length) throw new RfqError("Có nhà cung cấp không tồn tại hoặc đang ngừng hợp tác");
  return db.$transaction(async (tx) => {
    // re-check inside the transaction: another manager may have used a request meanwhile
    await loadRequestsForCreate(tx, input);
    const rfq = await tx.rfqs.create({
      data: {
        rfq_number: rfqNumber(),
        warehouse_id: plan.warehouse_id,
        response_deadline: input.response_deadline,
        note: input.note,
        created_by_user_id: userId,
        rfq_items: { create: plan.items },
        rfq_suppliers: { create: input.supplier_ids.map((supplier_id) => ({ supplier_id })) },
      },
      include: { rfq_items: true, rfq_suppliers: { include: { suppliers: { select: { id: true, name: true, email: true } } } } },
    });
    await tx.inventory_audit_logs.create({
      data: { actor_user_id: userId, action_name: "RFQ_CREATED", entity_type: "RFQ", entity_id: rfq.id,
        after_data: { rfq_number: rfq.rfq_number, purchase_request_ids: input.purchase_request_ids, supplier_ids: input.supplier_ids } },
    });
    return rfq;
  });
}

/**
 * Emails every invited supplier after the RFQ is committed and records the outcome per invite.
 * shortcut: one attempt, no retry queue; the invite shows the error and the RFQ is on the portal anyway.
 */
async function emailRfqInvites(db, rfq, { sendMail, webBaseUrl, escapeHtml }) {
  const link = `${String(webBaseUrl || "").replace(/\/+$/, "")}/supplier`;
  const deadline = new Date(rfq.response_deadline).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  for (const invite of rfq.rfq_suppliers) {
    const supplier = invite.suppliers || {};
    const result = supplier.email
      ? await sendMail({
        to: supplier.email,
        subject: `[SmartBook] Yêu cầu báo giá ${rfq.rfq_number}`,
        text: [`Kính gửi ${supplier.name || "Quý nhà cung cấp"},`, `SmartBook mời báo giá ${rfq.rfq_items.length} đầu sách (${rfq.rfq_number}).`, `Hạn trả lời: ${deadline}.`, `Đăng nhập tài khoản nhà cung cấp để báo giá: ${link}`].join("\n"),
        html: `<p>Kính gửi ${escapeHtml(supplier.name || "Quý nhà cung cấp")},</p>`
          + `<p>SmartBook mời báo giá ${rfq.rfq_items.length} đầu sách (<strong>${escapeHtml(rfq.rfq_number)}</strong>).</p>`
          + `<p>Hạn trả lời: ${escapeHtml(deadline)}.</p>`
          + `<p>Đăng nhập tài khoản nhà cung cấp để báo giá: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`,
      }).catch((error) => ({ ok: false, error: error?.message || "Gửi email thất bại" }))
      : { ok: false, error: "Nhà cung cấp chưa có email" };
    await db.rfq_suppliers.update({
      where: { id: invite.id },
      data: result.ok ? { email_sent_at: new Date(), email_error: null } : { email_error: String(result.error || "").slice(0, 500) },
    });
  }
}

async function listRfqs(db, where) {
  const rows = await db.rfqs.findMany({
    where,
    include: {
      warehouses: { select: { id: true, code: true, name: true } },
      rfq_suppliers: { select: { status: true } },
      _count: { select: { rfq_items: true } },
    },
    orderBy: { created_at: "desc" },
    take: 100,
  });
  return rows.map(({ rfq_suppliers: invites, _count, ...rfq }) => ({
    ...rfq,
    item_count: _count.rfq_items,
    invited_count: invites.length,
    responded_count: invites.filter((i) => i.status === "RESPONDED").length,
  }));
}

async function getRfqForManager(db, id) {
  const rfq = await db.rfqs.findUnique({
    where: { id },
    include: {
      warehouses: { select: { id: true, code: true, name: true } },
      rfq_items: { include: { ...ITEM_INCLUDE, rfq_quotes: true }, orderBy: { id: "asc" } },
      rfq_suppliers: { include: { suppliers: { select: { id: true, name: true, code: true, email: true, status: true } } }, orderBy: { created_at: "asc" } },
    },
  });
  if (!rfq) throw new RfqError("Không tìm thấy yêu cầu báo giá", 404);
  // standing price list of the same books, as a reference next to the answers
  const standing = await db.supplier_variants.findMany({
    where: { variant_id: { in: rfq.rfq_items.map((item) => item.variant_id) } },
    select: { supplier_id: true, variant_id: true, default_cost: true },
  });
  return { ...rfq, standing_prices: standing.map((row) => ({ ...row, default_cost: Number(row.default_cost) })) };
}

async function findInvite(db, rfqId, supplierId) {
  return db.rfq_suppliers.findUnique({ where: { rfq_id_supplier_id: { rfq_id: rfqId, supplier_id: supplierId } } });
}

/** Supplier view: own invite and own quotes only - never another supplier's price. */
async function getRfqForSupplier(db, rfqId, supplierId) {
  const invite = await findInvite(db, rfqId, supplierId);
  if (!invite) throw new RfqError("Không tìm thấy yêu cầu báo giá", 404);
  const rfq = await db.rfqs.findUnique({
    where: { id: rfqId },
    select: {
      id: true, rfq_number: true, status: true, response_deadline: true, note: true, created_at: true,
      warehouses: { select: { code: true, name: true } },
      rfq_items: {
        select: {
          id: true, quantity: true,
          book_variants: { select: { isbn13: true, books: { select: { title: true } } } },
          rfq_quotes: { where: { supplier_id: supplierId } },
        },
        orderBy: { id: "asc" },
      },
    },
  });
  return { ...rfq, invite: { status: invite.status, responded_at: invite.responded_at, decline_reason: invite.decline_reason } };
}

async function listRfqsForSupplier(db, supplierId) {
  const invites = await db.rfq_suppliers.findMany({
    where: { supplier_id: supplierId },
    include: {
      rfqs: {
        select: {
          id: true, rfq_number: true, status: true, response_deadline: true, created_at: true,
          _count: { select: { rfq_items: true } },
        },
      },
    },
    orderBy: { created_at: "desc" },
    take: 100,
  });
  const awardedRfqIds = new Set((await db.rfq_quotes.findMany({
    where: { supplier_id: supplierId, awarded: true, rfq_items: { rfq_id: { in: invites.map((i) => i.rfq_id) } } },
    select: { rfq_items: { select: { rfq_id: true } } },
  })).map((q) => q.rfq_items.rfq_id));
  return invites.map((invite) => ({
    id: invite.rfqs.id,
    rfq_number: invite.rfqs.rfq_number,
    status: invite.rfqs.status,
    response_deadline: invite.rfqs.response_deadline,
    created_at: invite.rfqs.created_at,
    item_count: invite.rfqs._count.rfq_items,
    invite_status: invite.status,
    awarded_to_me: awardedRfqIds.has(invite.rfqs.id),
  }));
}

async function submitAnswer(db, rfqId, supplierId, body, now = new Date()) {
  return db.$transaction(async (tx) => {
    const [rfq, invite, items] = await Promise.all([
      tx.rfqs.findUnique({ where: { id: rfqId } }),
      findInvite(tx, rfqId, supplierId),
      tx.rfq_items.findMany({ where: { rfq_id: rfqId }, select: { id: true } }),
    ]);
    if (!rfq) throw new RfqError("Không tìm thấy yêu cầu báo giá", 404);
    const lines = validateAnswer(rfq, invite, items, body, now);
    await tx.rfq_quotes.deleteMany({
      where: { supplier_id: supplierId, rfq_item_id: { in: items.map((i) => i.id), notIn: lines.map((l) => l.rfq_item_id) } },
    });
    for (const { rfq_item_id: itemId, ...fields } of lines) {
      await tx.rfq_quotes.upsert({
        where: { rfq_item_id_supplier_id: { rfq_item_id: itemId, supplier_id: supplierId } },
        create: { rfq_item_id: itemId, supplier_id: supplierId, ...fields },
        update: { ...fields, updated_at: now },
      });
    }
    await tx.rfq_suppliers.update({ where: { id: invite.id }, data: { status: "RESPONDED", responded_at: now, decline_reason: null } });
    return { quoted: lines.length };
  });
}

async function declineRfq(db, rfqId, supplierId, reason, now = new Date()) {
  return db.$transaction(async (tx) => {
    const [rfq, invite] = await Promise.all([tx.rfqs.findUnique({ where: { id: rfqId } }), findInvite(tx, rfqId, supplierId)]);
    if (!rfq) throw new RfqError("Không tìm thấy yêu cầu báo giá", 404);
    assertSupplierMayAnswer(rfq, invite, now);
    await tx.rfq_quotes.deleteMany({ where: { supplier_id: supplierId, rfq_items: { rfq_id: rfqId } } });
    await tx.rfq_suppliers.update({ where: { id: invite.id }, data: { status: "DECLINED", responded_at: now, decline_reason: text(reason) } });
  });
}

async function awardRfq(db, rfqId, awards, userId) {
  return db.$transaction(async (tx) => {
    const rfq = await tx.rfqs.findUnique({ where: { id: rfqId } });
    if (!rfq) throw new RfqError("Không tìm thấy yêu cầu báo giá", 404);
    const items = await tx.rfq_items.findMany({ where: { rfq_id: rfqId } });
    const quotes = await tx.rfq_quotes.findMany({ where: { rfq_item_id: { in: items.map((i) => i.id) } } });
    const active = await tx.suppliers.findMany({ where: { id: { in: [...new Set(quotes.map((q) => q.supplier_id))] }, status: "ACTIVE" }, select: { id: true } });
    const plan = planAward(rfq, items, quotes, awards, new Set(active.map((s) => s.id)));
    const stopped = await purchasingStopError(tx, plan.flatMap((group) => group.lines.map((line) => line.item.variant_id)));
    if (stopped) throw new RfqError(stopped, 409);
    // claim the RFQ first, so a double click cannot create the orders twice
    const claimed = await tx.rfqs.updateMany({ where: { id: rfqId, status: "OPEN" }, data: { status: "AWARDED", awarded_at: new Date(), updated_at: new Date() } });
    if (claimed.count !== 1) throw new RfqError("Yêu cầu báo giá đã đóng", 409);

    const orders = [];
    for (const group of plan) {
      const po = await tx.purchase_orders.create({
        data: {
          po_number: `PO-${vnDateStamp()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
          supplier_id: group.supplier_id,
          warehouse_id: rfq.warehouse_id,
          status: "DRAFT",
          procurement_flow: "INVOICE_FIRST",
          ordered_by_user_id: userId,
          note: `Tạo từ yêu cầu báo giá ${rfq.rfq_number}`,
        },
      });
      for (const { item, quote } of group.lines) {
        // invoice-first: the price stays 0 until the supplier's invoice; the quote is kept in the line note
        await tx.purchase_order_items.create({
          data: {
            purchase_order_id: po.id,
            variant_id: item.variant_id,
            ...(await snapshotFromVariant(tx, item.variant_id)),
            requested_qty: item.quantity,
            ordered_qty: item.quantity,
            unit_cost: 0,
            note: quoteNote(rfq.rfq_number, quote),
          },
        });
        await tx.rfq_quotes.update({ where: { id: quote.id }, data: { awarded: true } });
        await tx.rfq_items.update({ where: { id: item.id }, data: { purchase_order_id: po.id } });
        if (item.purchase_request_id) {
          await tx.purchase_requests.update({
            where: { id: item.purchase_request_id },
            data: { status: "CONVERTED", purchase_order_id: po.id, updated_at: new Date() },
          });
        }
      }
      await tx.inventory_audit_logs.create({
        data: { actor_user_id: userId, action_name: "PURCHASE_ORDER_CREATED", entity_type: "PURCHASE_ORDER", entity_id: po.id,
          after_data: { po_number: po.po_number, status: po.status, source_rfq_id: rfq.id, source_rfq_number: rfq.rfq_number } },
      });
      orders.push({ id: po.id, po_number: po.po_number, supplier_id: group.supplier_id, lines: group.lines.length });
    }
    await tx.inventory_audit_logs.create({
      data: { actor_user_id: userId, action_name: "RFQ_AWARDED", entity_type: "RFQ", entity_id: rfq.id,
        after_data: { rfq_number: rfq.rfq_number, purchase_orders: orders.map((o) => o.po_number) } },
    });
    return { orders };
  });
}

async function cancelRfq(db, rfqId, userId) {
  const claimed = await db.rfqs.updateMany({ where: { id: rfqId, status: "OPEN" }, data: { status: "CANCELLED", updated_at: new Date() } });
  if (claimed.count !== 1) throw new RfqError("Chỉ hủy được yêu cầu báo giá đang mở", 409);
  await db.inventory_audit_logs.create({ data: { actor_user_id: userId, action_name: "RFQ_CANCELLED", entity_type: "RFQ", entity_id: rfqId, after_data: {} } });
}

async function extendDeadline(db, rfqId, value, now = new Date()) {
  const deadline = parseDeadline(value, now);
  const updated = await db.rfqs.updateMany({ where: { id: rfqId, status: "OPEN" }, data: { response_deadline: deadline, updated_at: now } });
  if (updated.count !== 1) throw new RfqError("Chỉ gia hạn được yêu cầu báo giá đang mở", 409);
  return deadline;
}

module.exports = {
  RfqError,
  normalizeCreateInput,
  validateRequestsForRfq,
  validateAnswer,
  planAward,
  quoteNote,
  loadRequestsForCreate,
  createRfq,
  emailRfqInvites,
  listRfqs,
  getRfqForManager,
  getRfqForSupplier,
  listRfqsForSupplier,
  submitAnswer,
  declineRfq,
  awardRfq,
  cancelRfq,
  extendDeadline,
};
