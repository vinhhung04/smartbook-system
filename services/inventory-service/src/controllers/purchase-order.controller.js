const crypto = require("node:crypto");
const { purchasingStopError } = require("../services/purchasing-stop.service");

const { prisma } = require("../lib/prisma");
const { snapshotFromVariant, poItemTitle, poItemCode, isInvoiceFirst } = require("../services/purchase-order-line.service");
const { FulfillmentError, loadInvoiceFulfillment, normalizeDeliveryAgainstInvoice } = require("../services/invoice-fulfillment.service");

const { parseId, toInt, normalizeText, normalizeIsbn13, parseDateRange } = require("../utils/validation");
const { claimApprovedOrderForDispatch, emailPurchaseOrderDispatch } = require("../services/purchase-order-dispatch.service");
const { sendMail } = require("../lib/email-sender");
const { registerDeliveryNote } = require("../services/procurement-document.service");
const { recordFullAcceptance, RESOLUTION_ACTIONS } = require("../services/purchase-order-response.service");
const { assertInvoiceQtyWithinRemaining } = require("../services/procurement-receipt.service");
const { calculateLineFulfillmentStatus } = require("../services/purchase-order-line-closure.service");
const {
  getReadableWarehouseIds,
  canWriteWarehouse,
  requireWarehouseReadAccess,
} = require("../utils/warehouse-scope.utils");

// Consistent with this file's {invalid, statusCode, message} shape used inside
// prisma.$transaction callbacks (can't call res.status() directly from in there).
async function checkWarehouseWriteOrFail(user, warehouseId) {
  const allowed = await canWriteWarehouse(user, warehouseId);
  if (!allowed) {
    return { invalid: true, statusCode: 403, message: "Bạn không có quyền thao tác trên kho này" };
  }
  return null;
}

const PO_STATUSES = {
  DRAFT: "DRAFT",
  PENDING_APPROVAL: "PENDING_APPROVAL",
  APPROVED: "APPROVED",
  SENT_TO_SUPPLIER: "SENT_TO_SUPPLIER",
  SUPPLIER_CONFIRMED: "SUPPLIER_CONFIRMED",
  REJECTED: "REJECTED",
  PARTIALLY_RECEIVED: "PARTIALLY_RECEIVED",
  RECEIVED: "RECEIVED",
  SHORTAGE_REPORTED: "SHORTAGE_REPORTED",
  CANCELLED: "CANCELLED",
};

function numberValue(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

const SUPPLIER_PORTAL_TOKEN_TTL_DAYS = 30;

function createPoNumber() {
  const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `PO-${Date.now()}-${suffix}`;
}

function createReceiptNumber() {
  const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `GR-${Date.now()}-${suffix}`;
}

function createDispatchNumber() {
  const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `POD-${Date.now()}-${suffix}`;
}

function makePortalToken() {
  return crypto.randomBytes(24).toString("hex");
}

function parseDateOrNull(value) {
  const text = normalizeText(value);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

function calculateReconciliationStatus(totalOrderedQty, totalReceivedQty) {
  if (totalReceivedQty <= 0) return "NOT_RECEIVED";
  if (totalReceivedQty > totalOrderedQty) return "OVER_RECEIVED";
  if (totalReceivedQty === totalOrderedQty) return "FULLY_RECEIVED";
  return "PARTIALLY_RECEIVED";
}

function calculateLineStatus(orderedQty, receivedQty) {
  if (receivedQty <= 0) return "NOT_RECEIVED";
  if (receivedQty === orderedQty) return "MATCHED";
  if (receivedQty > orderedQty) return "OVER_RECEIVED";
  return "UNDER_RECEIVED";
}

function summarizeItems(items = []) {
  return items.reduce(
    (acc, item) => {
      const ordered = Number(item.ordered_qty || 0);
      const received = Number(item.received_qty || 0);
      const unitCost = numberValue(item.unit_cost);
      acc.item_count += 1;
      acc.total_ordered_qty += ordered;
      acc.total_received_qty += received;
      acc.total_amount += ordered * unitCost;
      return acc;
    },
    {
      item_count: 0,
      total_ordered_qty: 0,
      total_received_qty: 0,
      total_amount: 0,
    },
  );
}

function mapPurchaseOrderSummary(po) {
  const totals = summarizeItems(po.purchase_order_items || []);
  return {
    id: po.id,
    po_number: po.po_number,
    supplier_id: po.supplier_id,
    supplier_name: po.suppliers?.name || null,
    warehouse_id: po.warehouse_id,
    warehouse_code: po.warehouses?.code || null,
    warehouse_name: po.warehouses?.name || null,
    status: po.status,
    procurement_flow: po.procurement_flow || "LEGACY",
    supplier_response_status: po.supplier_response_status || null,
    ordered_by_user_id: po.ordered_by_user_id,
    approved_by_user_id: po.approved_by_user_id,
    order_date: po.order_date,
    expected_date: po.expected_date,
    item_count: totals.item_count,
    total_ordered_qty: totals.total_ordered_qty,
    total_received_qty: totals.total_received_qty,
    total_amount: totals.total_amount,
    reconciliation_status: calculateReconciliationStatus(
      totals.total_ordered_qty,
      totals.total_received_qty,
    ),
    note: po.note,
    created_at: po.created_at,
    updated_at: po.updated_at,
  };
}

function mapPurchaseOrderItem(item, poStatus) {
  const orderedQty = Number(item.ordered_qty || 0);
  const receivedQty = Number(item.received_qty || 0);
  const unitCost = numberValue(item.unit_cost);
  return {
    id: item.id,
    variant_id: item.variant_id,
    book_id: item.book_variants?.books?.id || null,
    title: poItemTitle(item) || "Chưa có tên sách",
    sku: item.book_variants?.sku || null,
    isbn13: item.book_variants?.isbn13 || null,
    // ordered snapshot (invoice-first lines); null on legacy lines
    item_code: poItemCode(item),
    item_author: item.item_author || null,
    item_publish_year: item.item_publish_year ?? null,
    linked_to_catalog: Boolean(item.variant_id),
    // requested_qty = what SmartBook asked; ordered_qty = what the supplier accepted (after approval)
    requested_qty: item.requested_qty ?? orderedQty,
    not_accepted_qty: Math.max(0, Number(item.requested_qty ?? orderedQty) - orderedQty),
    ordered_qty: orderedQty,
    received_qty: receivedQty,
    remaining_qty: Math.max(0, orderedQty - receivedQty),
    unit_cost: unitCost,
    line_total: orderedQty * unitCost,
    reconciliation_status: calculateLineStatus(orderedQty, receivedQty),
    // P1.2 Close Remaining Quantity: distinguishes a manually-closed or cancelled line from an
    // ordinary open/partial/full receipt (reconciliation_status above never collapses this away).
    closure_status: item.closure_status,
    fulfillment_status: calculateLineFulfillmentStatus(poStatus, item),
    closed_reason: item.closed_reason,
    closed_evidence_reference: item.closed_evidence_reference,
    closed_by_user_id: item.closed_by_user_id,
    closed_at: item.closed_at,
    reopened_reason: item.reopened_reason,
    reopened_by_user_id: item.reopened_by_user_id,
    reopened_at: item.reopened_at,
    note: item.note,
  };
}

function mapGoodsReceiptSummary(receipt) {
  const items = receipt.goods_receipt_items || [];
  return {
    id: receipt.id,
    receipt_number: receipt.receipt_number,
    status: receipt.status,
    received_at: receipt.received_at,
    item_count: items.length,
    total_quantity: items.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
  };
}

function buildTimeline(po, totals) {
  return [
    { label: "Created", completed: true, time: po.created_at },
    {
      label: "Submitted",
      completed: ![PO_STATUSES.DRAFT, PO_STATUSES.REJECTED].includes(po.status),
      time: ![PO_STATUSES.DRAFT, PO_STATUSES.REJECTED].includes(po.status) ? po.updated_at : null,
    },
    {
      label: "Approved",
      completed: [
        PO_STATUSES.APPROVED,
        PO_STATUSES.SENT_TO_SUPPLIER,
        PO_STATUSES.SUPPLIER_CONFIRMED,
        PO_STATUSES.PARTIALLY_RECEIVED,
        PO_STATUSES.SHORTAGE_REPORTED,
        PO_STATUSES.RECEIVED,
      ].includes(po.status),
      time: po.approved_by_user_id ? po.updated_at : null,
    },
    {
      label: "Sent to Supplier",
      completed: [
        PO_STATUSES.SENT_TO_SUPPLIER,
        PO_STATUSES.SUPPLIER_CONFIRMED,
        PO_STATUSES.PARTIALLY_RECEIVED,
        PO_STATUSES.SHORTAGE_REPORTED,
        PO_STATUSES.RECEIVED,
      ].includes(po.status),
      time: po.status !== PO_STATUSES.APPROVED ? po.updated_at : null,
    },
    {
      label: "Supplier Confirmed",
      completed: [
        PO_STATUSES.SUPPLIER_CONFIRMED,
        PO_STATUSES.PARTIALLY_RECEIVED,
        PO_STATUSES.SHORTAGE_REPORTED,
        PO_STATUSES.RECEIVED,
      ].includes(po.status),
      time: po.status !== PO_STATUSES.SENT_TO_SUPPLIER ? po.updated_at : null,
    },
    {
      label: "Received",
      completed: totals.total_received_qty > 0,
      time: totals.total_received_qty > 0 ? po.updated_at : null,
    },
  ];
}

function mapPurchaseOrderDetail(po) {
  const items = (po.purchase_order_items || []).map((item) => mapPurchaseOrderItem(item, po.status));
  const totals = summarizeItems(po.purchase_order_items || []);
  return {
    id: po.id,
    po_number: po.po_number,
    supplier_id: po.supplier_id,
    warehouse_id: po.warehouse_id,
    supplier: po.suppliers || null,
    warehouse: po.warehouses || null,
    status: po.status,
    supplier_response_status: po.supplier_response_status || null,
    procurement_flow: po.procurement_flow || "LEGACY",
    ordered_by_user_id: po.ordered_by_user_id,
    approved_by_user_id: po.approved_by_user_id,
    order_date: po.order_date,
    expected_date: po.expected_date,
    note: po.note,
    item_count: totals.item_count,
    total_ordered_qty: totals.total_ordered_qty,
    total_received_qty: totals.total_received_qty,
    total_amount: totals.total_amount,
    reconciliation_status: calculateReconciliationStatus(
      totals.total_ordered_qty,
      totals.total_received_qty,
    ),
    created_at: po.created_at,
    updated_at: po.updated_at,
    items,
    goods_receipts: (po.goods_receipts || []).map(mapGoodsReceiptSummary),
    timeline: buildTimeline(po, totals),
    supplier_responses: (po.purchase_order_supplier_responses || []).map((response) => ({
      id: response.id,
      decision: response.decision,
      reason: response.reason,
      proposed_delivery_date: response.proposed_delivery_date,
      lines: response.lines,
      has_variance: response.has_variance,
      review_status: response.review_status,
      review_note: response.review_note,
      reviewed_by_user_id: response.reviewed_by_user_id,
      reviewed_at: response.reviewed_at,
      created_at: response.created_at,
    })),
  };
}

async function audit(tx, actorUserId, actionName, entityId, afterData, beforeData = null) {
  await tx.inventory_audit_logs.create({
    data: {
      actor_user_id: actorUserId || null,
      action_name: actionName,
      entity_type: "PURCHASE_ORDER",
      entity_id: entityId,
      before_data: beforeData,
      after_data: afterData,
    },
  });
}

async function resolveVariantIdByIdentifier(tx, line) {
  const directVariantId = parseId(line?.variant_id);
  if (directVariantId) return directVariantId;

  const isbn13 = normalizeIsbn13(line?.isbn13);
  if (!isbn13 || !/^\d{13}$/.test(isbn13)) return null;

  const variant = await tx.book_variants.findFirst({
    where: { isbn13, is_active: true },
    select: { id: true },
  });
  return variant?.id || null;
}

async function normalizePurchaseOrderPayload(tx, body) {
  const supplierId = parseId(body?.supplier_id);
  const warehouseId = parseId(body?.warehouse_id);
  const expectedDate = normalizeText(body?.expected_date);
  const note = normalizeText(body?.note);
  const lines = Array.isArray(body?.items) ? body.items : [];

  if (!supplierId) return { invalid: true, message: "Thiếu supplier_id" };
  if (!warehouseId) return { invalid: true, message: "Thiếu warehouse_id" };
  if (lines.length === 0) return { invalid: true, message: "Thiếu items" };
  if (expectedDate && Number.isNaN(new Date(expectedDate).getTime())) {
    return { invalid: true, message: "expected_date không hợp lệ" };
  }

  const [supplier, warehouse] = await Promise.all([
    tx.suppliers.findUnique({
      where: { id: supplierId },
      select: { id: true, status: true },
    }),
    tx.warehouses.findUnique({
      where: { id: warehouseId },
      select: { id: true, is_active: true },
    }),
  ]);

  if (!supplier || supplier.status !== "ACTIVE") {
    return { invalid: true, message: "Không tìm thấy nhà cung cấp hoặc nhà cung cấp đã ngừng hoạt động" };
  }
  if (!warehouse || !warehouse.is_active) {
    return { invalid: true, message: "Không tìm thấy kho hoặc kho đã ngừng hoạt động" };
  }

  // Invoice-first lines: a typed snapshot (title, market code, author, publish year, qty). The
  // book need not be in the catalog; variant_id is only an optional link picked from a suggestion.
  // No price here: the supplier proposes it and SmartBook approves it before invoicing.
  const normalizedItems = [];
  const seenVariants = new Set();
  const seenCodes = new Set();
  const linkedVariantIds = [];
  for (const rawLine of lines) {
    const orderedQty = toInt(rawLine?.ordered_qty ?? rawLine?.quantity);
    if (!orderedQty || orderedQty <= 0) {
      return { invalid: true, message: "Số lượng đặt của mỗi sách phải là số nguyên dương" };
    }
    const variantId = rawLine?.variant_id || rawLine?.isbn13 ? await resolveVariantIdByIdentifier(tx, rawLine) : null;
    if ((rawLine?.variant_id || rawLine?.isbn13) && !variantId) {
      return { invalid: true, message: "Sách được chọn từ gợi ý không còn trong danh mục" };
    }
    let snapshot = {
      item_title: normalizeText(rawLine?.title),
      item_code: normalizeText(rawLine?.book_code),
      item_author: normalizeText(rawLine?.author),
      // blank (undefined / null / "") stays null so a catalog-linked line can take the catalog's year
      item_publish_year: rawLine?.publish_year == null || rawLine?.publish_year === "" ? null : toInt(rawLine.publish_year),
    };
    if (variantId) {
      // a line picked from the catalog: what the user typed wins, blanks come from the catalog
      const catalog = await snapshotFromVariant(tx, variantId);
      snapshot = Object.fromEntries(Object.entries(snapshot).map(([key, value]) => [key, value ?? catalog[key]]));
    }
    if (!snapshot.item_title) return { invalid: true, message: "Nhập tên sách cho mỗi dòng" };
    if (!snapshot.item_code) return { invalid: true, message: `Nhập mã sách cho "${snapshot.item_title}"` };
    if (!snapshot.item_author) return { invalid: true, message: `Nhập tác giả cho "${snapshot.item_title}"` };
    const year = snapshot.item_publish_year;
    if (!Number.isInteger(year) || year < 1000 || year > new Date().getFullYear() + 1) {
      return { invalid: true, message: `Năm xuất bản/tái bản của "${snapshot.item_title}" không hợp lệ` };
    }
    if (snapshot.item_title.length > 300 || snapshot.item_code.length > 80 || snapshot.item_author.length > 200) {
      return { invalid: true, message: "Tên sách, mã sách hoặc tác giả quá dài" };
    }
    const codeKey = snapshot.item_code.toLowerCase();
    if (seenCodes.has(codeKey) || (variantId && seenVariants.has(variantId))) {
      return { invalid: true, message: `Sách "${snapshot.item_title}" bị lặp trong đơn` };
    }
    seenCodes.add(codeKey);
    if (variantId) {
      seenVariants.add(variantId);
      linkedVariantIds.push(variantId);
    }
    normalizedItems.push({
      variant_id: variantId,
      ...snapshot,
      requested_qty: orderedQty,
      ordered_qty: orderedQty,
      unit_cost: 0,
      note: normalizeText(rawLine?.note),
    });
  }

  if (linkedVariantIds.length > 0) {
    const variantCount = await tx.book_variants.count({
      where: { id: { in: linkedVariantIds }, is_active: true, books: { is_active: true } },
    });
    if (variantCount !== linkedVariantIds.length) {
      return { invalid: true, message: "Có ấn bản không hợp lệ hoặc đã ngừng hoạt động" };
    }
    const stopped = await purchasingStopError(tx, linkedVariantIds);
    if (stopped) return { invalid: true, statusCode: 409, message: stopped };
  }

  return {
    supplier_id: supplierId,
    warehouse_id: warehouseId,
    expected_date: expectedDate ? new Date(expectedDate) : null,
    note,
    items: normalizedItems,
  };
}

function getPurchaseOrderInclude() {
  return {
    suppliers: {
      select: { id: true, code: true, name: true, status: true, email: true },
    },
    warehouses: {
      select: { id: true, code: true, name: true, is_active: true },
    },
    purchase_order_items: {
      include: {
        book_variants: {
          select: {
            id: true,
            sku: true,
            isbn13: true,
            books: { select: { id: true, title: true } },
          },
        },
      },
      orderBy: { id: "asc" },
    },
    goods_receipts: {
      include: {
        goods_receipt_items: { select: { id: true, quantity: true } },
      },
      orderBy: { created_at: "desc" },
    },
  };
}

function mapDispatch(dispatch) {
  const payload = dispatch.payload && typeof dispatch.payload === "object" ? dispatch.payload : {};
  return {
    id: dispatch.id,
    dispatch_number: dispatch.dispatch_number,
    channel: dispatch.channel,
    status: dispatch.status,
    sent_to_email: dispatch.sent_to_email,
    sent_at: dispatch.sent_at,
    acknowledged_at: dispatch.acknowledged_at,
    portal_token: payload.portal_token || null,
    portal_url: payload.portal_token ? `/supplier/portal/${payload.portal_token}` : null,
    email_error: payload.email_error || null,
    created_at: dispatch.created_at,
  };
}

function mapSupplierInvoice(invoice) {
  return {
    id: invoice.id,
    purchase_order_id: invoice.purchase_order_id,
    supplier_id: invoice.supplier_id,
    invoice_number: invoice.invoice_number,
    delivery_number: invoice.delivery_number,
    invoice_date: invoice.invoice_date,
    expected_delivery_date: invoice.expected_delivery_date,
    carrier_name: invoice.carrier_name || null,
    deliverer_name: invoice.deliverer_name || null,
    status: invoice.status,
    supplier_note: invoice.supplier_note,
    created_at: invoice.created_at,
    updated_at: invoice.updated_at,
    items: (invoice.supplier_delivery_invoice_items || []).map((item) => ({
      id: item.id,
      purchase_order_item_id: item.purchase_order_item_id,
      variant_id: item.variant_id,
      title: item.purchase_order_items?.item_title || item.book_variants?.books?.title || null,
      sku: item.book_variants?.sku || null,
      isbn13: item.book_variants?.isbn13 || null,
      invoiced_qty: Number(item.invoiced_qty || 0),
      delivered_qty: item.delivered_qty == null ? null : Number(item.delivered_qty),
      accepted_qty: Number(item.accepted_qty || 0),
      unit_cost: numberValue(item.unit_cost),
      note: item.note,
    })),
  };
}

function mapShortageReport(report) {
  return {
    id: report.id,
    purchase_order_id: report.purchase_order_id,
    supplier_id: report.supplier_id,
    goods_receipt_id: report.goods_receipt_id,
    invoice_id: report.invoice_id,
    status: report.status,
    reason: report.reason,
    discrepancy_type: report.discrepancy_type || "SHORTAGE",
    supplier_proposed_action: report.supplier_proposed_action || null,
    supplier_response_note: report.supplier_response_note || null,
    resolution_action: report.resolution_action || null,
    resolution_note: report.resolution_note || null,
    sent_at: report.sent_at,
    resolved_at: report.resolved_at,
    created_at: report.created_at,
    updated_at: report.updated_at,
    items: (report.supplier_shortage_report_items || []).map((item) => ({
      id: item.id,
      purchase_order_item_id: item.purchase_order_item_id,
      variant_id: item.variant_id,
      title: item.book_variants?.books?.title || null,
      ordered_qty: Number(item.ordered_qty || 0),
      received_qty: Number(item.received_qty || 0),
      shortage_qty: Number(item.shortage_qty || 0),
      discrepancy_type: item.discrepancy_type || "SHORTAGE",
      note: item.note,
    })),
  };
}

async function createSupplierInvoice(tx, po, payload, userId) {
  const invoiceNumber = normalizeText(payload?.invoice_number);
  const lines = Array.isArray(payload?.items) ? payload.items : [];
  if (!invoiceNumber) return { invalid: true, message: "Thiếu invoice_number" };
  if (lines.length === 0) return { invalid: true, message: "Thiếu items" };

  const poItemsById = new Map();
  const poItemsByVariant = new Map();
  po.purchase_order_items.forEach((item) => {
    poItemsById.set(String(item.id), item);
    poItemsByVariant.set(String(item.variant_id), item);
  });

  const invoiceItems = [];
  const seen = new Set();
  for (const rawLine of lines) {
    const poItemId = parseId(rawLine?.purchase_order_item_id);
    const variantId = parseId(rawLine?.variant_id);
    const poItem = poItemId ? poItemsById.get(poItemId) : poItemsByVariant.get(String(variantId));
    const invoicedQty = toInt(rawLine?.invoiced_qty);
    const unitCost = Number(rawLine?.unit_cost);

    if (!poItem) return { invalid: true, message: "Ấn bản trong hóa đơn không thuộc đơn đặt hàng" };
    if (variantId && variantId !== poItem.variant_id) {
      return { invalid: true, message: "purchase_order_item_id và variant_id không khớp nhau" };
    }
    if (!invoicedQty || invoicedQty <= 0) {
      return { invalid: true, message: "Mỗi dòng hóa đơn phải có invoiced_qty > 0" };
    }
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      return { invalid: true, message: "Mỗi dòng hóa đơn phải có unit_cost >= 0" };
    }
    if (seen.has(poItem.variant_id)) return { invalid: true, message: "Hóa đơn có ấn bản bị lặp" };
    seen.add(poItem.variant_id);

    if (poItem.closure_status === "CLOSED_WITH_REMAINING") {
      return { invalid: true, message: "Dòng đơn đặt hàng đã được đóng phần còn lại, không thể lập hóa đơn thêm" };
    }
    const overBy = await assertInvoiceQtyWithinRemaining(tx, poItem, invoicedQty);
    if (overBy !== null) {
      return {
        invalid: true,
        message: `Số lượng hóa đơn không được vượt số lượng còn lại chưa lập hóa đơn của đơn đặt hàng (còn ${overBy})`,
      };
    }

    invoiceItems.push({
      purchase_order_item_id: poItem.id,
      variant_id: poItem.variant_id,
      invoiced_qty: invoicedQty,
      unit_cost: unitCost,
      note: normalizeText(rawLine?.note),
    });
  }

  const invoiceDate = parseDateOrNull(payload?.invoice_date);
  const expectedDeliveryDate = parseDateOrNull(payload?.expected_delivery_date);
  if (normalizeText(payload?.invoice_date) && !invoiceDate) return { invalid: true, message: "invoice_date không hợp lệ" };
  if (normalizeText(payload?.expected_delivery_date) && !expectedDeliveryDate) {
    return { invalid: true, message: "expected_delivery_date không hợp lệ" };
  }

  const invoice = await tx.supplier_delivery_invoices.create({
    data: {
      purchase_order_id: po.id,
      supplier_id: po.supplier_id,
      invoice_number: invoiceNumber,
      delivery_number: normalizeText(payload?.delivery_number),
      invoice_date: invoiceDate,
      expected_delivery_date: expectedDeliveryDate,
      status: "SUBMITTED",
      supplier_note: normalizeText(payload?.supplier_note),
      raw_payload: payload || {},
      created_by_user_id: userId || null,
    },
  });

  await tx.supplier_delivery_invoice_items.createMany({
    data: invoiceItems.map((item) => ({ ...item, invoice_id: invoice.id })),
  });
  await registerDeliveryNote(tx, { delivery: invoice, items: invoiceItems, actorUserId: userId, recordedBy: "SMARTBOOK" });

  await tx.inventory_audit_logs.create({
    data: {
      actor_user_id: userId || null,
      action_name: "SUPPLIER_INVOICE_CREATED",
      entity_type: "SUPPLIER_DELIVERY_INVOICE",
      entity_id: invoice.id,
      after_data: {
        purchase_order_id: po.id,
        po_number: po.po_number,
        invoice_number: invoice.invoice_number,
        line_count: invoiceItems.length,
      },
    },
  });

  return { data: invoice };
}

async function getPurchaseOrders(req, res) {
  const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(req.query.pageSize || "20"), 10) || 20));
  const status = normalizeText(req.query.status);
  const supplierId = parseId(req.query.supplier_id);
  const warehouseId = parseId(req.query.warehouse_id);
  const search = normalizeText(req.query.search);
  const view = String(req.query.view || "all").trim().toLowerCase();
  const userId = parseId(req.user?.id);
  const range = parseDateRange(req.query);
  if (!range) return res.status(400).json({ message: "Bộ lọc ngày không hợp lệ" });

  const where = {};
  if (range.date) where.created_at = range.date;
  if (status && status.toUpperCase() !== "ALL") where.status = status.toUpperCase();
  if (supplierId) where.supplier_id = supplierId;
  if (warehouseId) {
    const canRead = await requireWarehouseReadAccess(req, res, warehouseId);
    if (!canRead) return;
    where.warehouse_id = warehouseId;
  } else {
    const readableWarehouseIds = await getReadableWarehouseIds(req.user || {});
    where.warehouse_id = { in: readableWarehouseIds };
  }
  if (view === "my" && userId) where.ordered_by_user_id = userId;
  if (view === "approval") where.status = PO_STATUSES.PENDING_APPROVAL;
  if (search) {
    where.OR = [
      { po_number: { contains: search, mode: "insensitive" } },
      { suppliers: { name: { contains: search, mode: "insensitive" } } },
      { warehouses: { name: { contains: search, mode: "insensitive" } } },
      { warehouses: { code: { contains: search, mode: "insensitive" } } },
    ];
  }

  try {
    const [total, rows] = await Promise.all([
      prisma.purchase_orders.count({ where }),
      prisma.purchase_orders.findMany({
        where,
        include: getPurchaseOrderInclude(),
        orderBy: { created_at: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return res.json({
      data: rows.map(mapPurchaseOrderSummary),
      pagination: { page, pageSize, total },
    });
  } catch (error) {
    console.error("Error while listing purchase orders:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

async function getPurchaseOrderById(req, res) {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ message: "Mã đơn đặt hàng không hợp lệ" });

  try {
    const po = await prisma.purchase_orders.findUnique({
      where: { id },
      include: {
        ...getPurchaseOrderInclude(),
        purchase_order_supplier_responses: { orderBy: { created_at: "desc" } },
      },
    });
    if (!po) return res.status(404).json({ message: "Không tìm thấy đơn đặt hàng" });

    const canRead = await requireWarehouseReadAccess(req, res, po.warehouse_id);
    if (!canRead) return;

    return res.json(mapPurchaseOrderDetail(po));
  } catch (error) {
    console.error("Error while fetching purchase order:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

async function createPurchaseOrder(req, res) {
  const userId = parseId(req.user?.id);
  if (!userId) return res.status(401).json({ message: "Unauthorized" });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const payload = await normalizePurchaseOrderPayload(tx, req.body);
      if (payload.invalid) return payload;

      const scopeError = await checkWarehouseWriteOrFail(req.user, payload.warehouse_id);
      if (scopeError) return scopeError;

      const po = await tx.purchase_orders.create({
        data: {
          po_number: createPoNumber(),
          supplier_id: payload.supplier_id,
          warehouse_id: payload.warehouse_id,
          status: PO_STATUSES.DRAFT,
          procurement_flow: "INVOICE_FIRST",
          ordered_by_user_id: userId,
          expected_date: payload.expected_date,
          note: payload.note,
        },
      });

      await tx.purchase_order_items.createMany({
        data: payload.items.map((item) => ({
          purchase_order_id: po.id,
          ...item,
        })),
      });

      await audit(tx, userId, "PURCHASE_ORDER_CREATED", po.id, {
        po_number: po.po_number,
        status: po.status,
        line_count: payload.items.length,
        total_ordered_qty: payload.items.reduce((sum, item) => sum + item.ordered_qty, 0),
      });

      return { data: po };
    });

    if (result.invalid) return res.status(result.statusCode || 400).json({ message: result.message });
    return res.status(201).json({
      message: "Purchase order created successfully",
      data: {
        id: result.data.id,
        po_number: result.data.po_number,
        status: result.data.status,
      },
    });
  } catch (error) {
    console.error("Error while creating purchase order:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

async function updatePurchaseOrder(req, res) {
  const id = parseId(req.params.id);
  const userId = parseId(req.user?.id);
  if (!id) return res.status(400).json({ message: "Mã đơn đặt hàng không hợp lệ" });
  if (!userId) return res.status(401).json({ message: "Unauthorized" });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.purchase_orders.findUnique({
        where: { id },
        include: { purchase_order_items: true },
      });
      if (!existing) return { invalid: true, statusCode: 404, message: "Không tìm thấy đơn đặt hàng" };

      const existingScopeError = await checkWarehouseWriteOrFail(req.user, existing.warehouse_id);
      if (existingScopeError) return existingScopeError;

      if (![PO_STATUSES.DRAFT, PO_STATUSES.REJECTED].includes(existing.status)) {
        return { invalid: true, message: "Chỉ sửa được đơn đặt hàng ở trạng thái DRAFT hoặc REJECTED" };
      }
      const totalReceived = existing.purchase_order_items.reduce((sum, item) => sum + Number(item.received_qty || 0), 0);
      if (totalReceived > 0) {
        return { invalid: true, message: "Không thể sửa đơn đặt hàng khi đã bắt đầu nhận hàng" };
      }

      const payload = await normalizePurchaseOrderPayload(tx, req.body);
      if (payload.invalid) return payload;

      if (payload.warehouse_id !== existing.warehouse_id) {
        const newScopeError = await checkWarehouseWriteOrFail(req.user, payload.warehouse_id);
        if (newScopeError) return newScopeError;
      }

      const updated = await tx.purchase_orders.update({
        where: { id },
        data: {
          supplier_id: payload.supplier_id,
          warehouse_id: payload.warehouse_id,
          expected_date: payload.expected_date,
          note: payload.note,
          updated_at: new Date(),
        },
      });

      await tx.purchase_order_items.deleteMany({ where: { purchase_order_id: id } });
      await tx.purchase_order_items.createMany({
        data: payload.items.map((item) => ({
          purchase_order_id: id,
          ...item,
        })),
      });

      await audit(tx, userId, "PURCHASE_ORDER_UPDATED", id, {
        po_number: existing.po_number,
        status: updated.status,
        line_count: payload.items.length,
        total_ordered_qty: payload.items.reduce((sum, item) => sum + item.ordered_qty, 0),
      }, {
        status: existing.status,
        line_count: existing.purchase_order_items.length,
      });

      return { data: updated };
    });

    if (result.invalid) {
      return res.status(result.statusCode || 400).json({ message: result.message });
    }
    return res.json({
      message: "Purchase order updated successfully",
      data: { id: result.data.id, po_number: result.data.po_number, status: result.data.status },
    });
  } catch (error) {
    console.error("Error while updating purchase order:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

// A submitter who may approve purchase orders would only approve their own
// order next, so the order is approved on submit (still audited as an approval).
function canApprovePurchaseOrders(user) {
  if (user?.is_superuser) return true;
  return Array.isArray(user?.permissions) && user.permissions.includes("inventory.purchase.approve");
}

async function submitPurchaseOrder(req, res) {
  if (canApprovePurchaseOrders(req.user)) {
    return transitionPurchaseOrder(req, res, {
      allowedFrom: [PO_STATUSES.DRAFT, PO_STATUSES.REJECTED],
      nextStatus: PO_STATUSES.APPROVED,
      actionName: "PURCHASE_ORDER_APPROVED",
      message: "Purchase order submitted and auto-approved",
      approvedBy: true,
      notePrefix: "APPROVED_NOTE",
      auditExtra: { auto_approved_on_submit: true },
    });
  }
  return transitionPurchaseOrder(req, res, {
    allowedFrom: [PO_STATUSES.DRAFT, PO_STATUSES.REJECTED],
    nextStatus: PO_STATUSES.PENDING_APPROVAL,
    actionName: "PURCHASE_ORDER_SUBMITTED",
    message: "Purchase order submitted for approval",
  });
}

async function approvePurchaseOrder(req, res) {
  return transitionPurchaseOrder(req, res, {
    allowedFrom: [PO_STATUSES.PENDING_APPROVAL],
    nextStatus: PO_STATUSES.APPROVED,
    actionName: "PURCHASE_ORDER_APPROVED",
    message: "Purchase order approved",
    approvedBy: true,
    notePrefix: "APPROVED_NOTE",
  });
}

async function rejectPurchaseOrder(req, res) {
  const reason = normalizeText(req.body?.reason);
  return transitionPurchaseOrder(req, res, {
    allowedFrom: [PO_STATUSES.PENDING_APPROVAL],
    nextStatus: PO_STATUSES.REJECTED,
    actionName: "PURCHASE_ORDER_REJECTED",
    message: "Purchase order rejected",
    notePrefix: "REJECTED_REASON",
    noteValue: reason || "Rejected by approver",
  });
}

async function transitionPurchaseOrder(req, res, options) {
  const id = parseId(req.params.id);
  const userId = parseId(req.user?.id);
  if (!id) return res.status(400).json({ message: "Mã đơn đặt hàng không hợp lệ" });
  if (!userId) return res.status(401).json({ message: "Unauthorized" });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const po = await tx.purchase_orders.findUnique({
        where: { id },
        include: { purchase_order_items: true },
      });
      if (!po) return { invalid: true, statusCode: 404, message: "Không tìm thấy đơn đặt hàng" };

      const scopeError = await checkWarehouseWriteOrFail(req.user, po.warehouse_id);
      if (scopeError) return scopeError;

      if (!options.allowedFrom.includes(po.status)) {
        return {
          invalid: true,
          message: `Đơn đặt hàng không thể chuyển từ ${po.status} sang ${options.nextStatus}`,
        };
      }
      if (po.purchase_order_items.length === 0) {
        return { invalid: true, message: "Đơn đặt hàng phải có ít nhất một dòng hàng" };
      }

      const noteValue = options.noteValue || normalizeText(req.body?.note);
      const nextNote = noteValue
        ? [po.note, `[${options.notePrefix || options.actionName}] ${noteValue}`].filter(Boolean).join("\n")
        : po.note;

      const updated = await tx.purchase_orders.update({
        where: { id },
        data: {
          status: options.nextStatus,
          note: nextNote,
          updated_at: new Date(),
          ...(options.approvedBy ? { approved_by_user_id: userId } : {}),
        },
      });

      const totalOrderedQty = po.purchase_order_items.reduce((sum, item) => sum + Number(item.ordered_qty || 0), 0);

      await audit(tx, userId, options.actionName, id, {
        po_number: po.po_number,
        status_before: po.status,
        status_after: options.nextStatus,
        total_ordered_qty: totalOrderedQty,
        ...(options.auditExtra || {}),
      });

      if (options.actionName === "PURCHASE_ORDER_APPROVED") {
        await tx.integration_outbox.create({
          data: {
            aggregate_type: "PURCHASE_ORDER",
            aggregate_id: id,
            event_type: "purchase_order.approved",
            payload: {
              purchase_order_id: id,
              po_number: po.po_number,
              approved_by_user_id: userId,
              total_ordered_qty: totalOrderedQty,
            },
            headers: { correlation_id: req.requestId || null },
          },
        });
      }

      return { data: updated };
    });

    if (result.invalid) return res.status(result.statusCode || 400).json({ message: result.message });
    return res.json({
      message: options.message,
      data: { id: result.data.id, po_number: result.data.po_number, status: result.data.status },
    });
  } catch (error) {
    console.error(`Error while transitioning purchase order to ${options.nextStatus}:`, error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

async function cancelPurchaseOrder(req, res) {
  const id = parseId(req.params.id);
  const userId = parseId(req.user?.id);
  if (!id) return res.status(400).json({ message: "Mã đơn đặt hàng không hợp lệ" });
  if (!userId) return res.status(401).json({ message: "Unauthorized" });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const po = await tx.purchase_orders.findUnique({
        where: { id },
        include: { purchase_order_items: true },
      });
      if (!po) return { invalid: true, statusCode: 404, message: "Không tìm thấy đơn đặt hàng" };

      const scopeError = await checkWarehouseWriteOrFail(req.user, po.warehouse_id);
      if (scopeError) return scopeError;

      const supplierDeclined = po.status === PO_STATUSES.SENT_TO_SUPPLIER
        && ["REJECTED", "CHANGES_REJECTED"].includes(po.supplier_response_status);
      if (![PO_STATUSES.DRAFT, PO_STATUSES.REJECTED, PO_STATUSES.PENDING_APPROVAL, PO_STATUSES.APPROVED].includes(po.status) && !supplierDeclined) {
        return { invalid: true, message: "Không thể hủy đơn đặt hàng ở trạng thái hiện tại" };
      }
      const totalReceived = po.purchase_order_items.reduce((sum, item) => sum + Number(item.received_qty || 0), 0);
      if (totalReceived > 0) {
        return { invalid: true, message: "Không thể hủy đơn đặt hàng khi đã bắt đầu nhận hàng" };
      }

      const updated = await tx.purchase_orders.update({
        where: { id },
        data: { status: PO_STATUSES.CANCELLED, updated_at: new Date() },
      });

      await audit(tx, userId, "PURCHASE_ORDER_CANCELLED", id, {
        po_number: po.po_number,
        status_before: po.status,
        status_after: PO_STATUSES.CANCELLED,
      });

      return { data: updated };
    });

    if (result.invalid) return res.status(result.statusCode || 400).json({ message: result.message });
    return res.json({
      message: "Purchase order cancelled",
      data: { id: result.data.id, po_number: result.data.po_number, status: result.data.status },
    });
  } catch (error) {
    console.error("Error while cancelling purchase order:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

async function sendToSupplier(req, res) {
  const id = parseId(req.params.id);
  const userId = parseId(req.user?.id);
  const requestedChannel = normalizeText(req.body?.channel);
  if (!id) return res.status(400).json({ message: "Mã đơn đặt hàng không hợp lệ" });
  if (!userId) return res.status(401).json({ message: "Unauthorized" });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const po = await tx.purchase_orders.findUnique({
        where: { id },
        include: {
          suppliers: { select: { id: true, name: true, email: true } },
          purchase_order_items: true,
        },
      });
      if (!po) return { invalid: true, statusCode: 404, message: "Không tìm thấy đơn đặt hàng" };

      const scopeError = await checkWarehouseWriteOrFail(req.user, po.warehouse_id);
      if (scopeError) return scopeError;

      if (po.status === PO_STATUSES.SENT_TO_SUPPLIER) {
        return { invalid: true, message: "Đơn đặt hàng đã được gửi cho nhà cung cấp" };
      }
      if (po.status !== PO_STATUSES.APPROVED) {
        return { invalid: true, message: "Chỉ gửi được đơn đặt hàng đã duyệt (APPROVED) cho nhà cung cấp" };
      }
      if (po.purchase_order_items.length === 0) {
        return { invalid: true, message: "Đơn đặt hàng phải có ít nhất một dòng hàng" };
      }

      // Atomic claim closes the same TOCTOU window fixed for goods-receipt
      // posting / stock-audit approval: two concurrent sends could otherwise
      // both pass the status check above and both create a dispatch record.
      const dispatchedAt = new Date();
      const claimed = await claimApprovedOrderForDispatch(tx, id, dispatchedAt);
      if (!claimed) {
        const current = await tx.purchase_orders.findUnique({ where: { id } });
        if (current?.status === PO_STATUSES.SENT_TO_SUPPLIER) {
          return { invalid: true, message: "Đơn đặt hàng đã được gửi cho nhà cung cấp" };
        }
        return { invalid: true, message: "Trạng thái đơn đặt hàng đã thay đổi trong lúc gửi" };
      }

      await tx.purchase_orders.update({
        where: { id },
        data: { supplier_response_status: "PENDING_SUPPLIER" },
      });

      const portalToken = makePortalToken();
      const channel = requestedChannel || (po.suppliers?.email ? "EMAIL" : "MOCK");
      const sentAt = new Date();
      const expiresAt = new Date(sentAt.getTime() + SUPPLIER_PORTAL_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
      const dispatch = await tx.supplier_order_dispatches.create({
        data: {
          purchase_order_id: po.id,
          supplier_id: po.supplier_id,
          dispatch_number: createDispatchNumber(),
          channel,
          status: "SENT",
          sent_to_email: po.suppliers?.email || null,
          sent_at: sentAt,
          expires_at: expiresAt,
          payload: {
            portal_token: portalToken,
            supplier_name: po.suppliers?.name || null,
            has_supplier_email: Boolean(po.suppliers?.email),
          },
          created_by_user_id: userId,
        },
      });

      const updated = { ...po, status: PO_STATUSES.SENT_TO_SUPPLIER, updated_at: dispatchedAt };

      await audit(tx, userId, "PURCHASE_ORDER_SENT_TO_SUPPLIER", id, {
        po_number: po.po_number,
        status_before: po.status,
        status_after: updated.status,
        dispatch_id: dispatch.id,
        dispatch_number: dispatch.dispatch_number,
        channel,
        sent_to_email: dispatch.sent_to_email,
      });

      await tx.integration_outbox.create({
        data: {
          aggregate_type: "PURCHASE_ORDER",
          aggregate_id: po.id,
          event_type: "purchase_order.sent",
          payload: {
            purchase_order_id: po.id,
            po_number: po.po_number,
            supplier_id: po.supplier_id,
            channel,
            dispatch_number: dispatch.dispatch_number,
          },
          headers: { correlation_id: req.requestId || null },
        },
      });

      return { data: { po: updated, dispatch } };
    });

    if (result.invalid) return res.status(result.statusCode || 400).json({ message: result.message });
    const { po } = result.data;
    // After commit, so a slow SMTP relay never holds the PO row lock.
    const dispatch = await emailPurchaseOrderDispatch(prisma, {
      po,
      dispatch: result.data.dispatch,
      sendMail,
      webBaseUrl: String(process.env.PUBLIC_WEB_URL || process.env.ALLOWED_ORIGINS || "http://localhost:5173").split(",")[0].trim(),
    });
    return res.status(201).json({
      message: "Purchase order sent to supplier",
      data: {
        purchase_order_id: po.id,
        po_number: po.po_number,
        status: po.status,
        dispatch_id: dispatch.id,
        dispatch_number: dispatch.dispatch_number,
        portal_token: dispatch.payload?.portal_token || null,
        portal_url: dispatch.payload?.portal_token ? `/supplier/portal/${dispatch.payload.portal_token}` : null,
        channel: dispatch.channel,
        sent_to_email: dispatch.sent_to_email,
        dispatch_status: dispatch.status,
        email_error: dispatch.payload?.email_error || null,
      },
    });
  } catch (error) {
    console.error("Error while sending purchase order to supplier:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

async function supplierConfirm(req, res) {
  const id = parseId(req.params.id);
  const userId = parseId(req.user?.id);
  if (!id) return res.status(400).json({ message: "Mã đơn đặt hàng không hợp lệ" });
  if (!userId) return res.status(401).json({ message: "Unauthorized" });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const po = await tx.purchase_orders.findUnique({
        where: { id },
        include: { purchase_order_items: true },
      });
      if (!po) return { invalid: true, statusCode: 404, message: "Không tìm thấy đơn đặt hàng" };

      const scopeError = await checkWarehouseWriteOrFail(req.user, po.warehouse_id);
      if (scopeError) return scopeError;

      if (po.status !== PO_STATUSES.SENT_TO_SUPPLIER) {
        return { invalid: true, message: "Chỉ đơn đặt hàng ở trạng thái SENT_TO_SUPPLIER mới được nhà cung cấp xác nhận" };
      }
      if (isInvoiceFirst(po)) {
        return { invalid: true, statusCode: 409, message: "Đơn theo quy trình mới cần nhà cung cấp đề xuất số lượng và đơn giá trên cổng nhà cung cấp" };
      }

      await tx.supplier_order_dispatches.updateMany({
        where: { purchase_order_id: po.id, status: { in: ["SENT", "FAILED"] } },
        data: { status: "ACKNOWLEDGED", acknowledged_at: new Date(), updated_at: new Date() },
      });

      await recordFullAcceptance(tx, po, userId);
      const updated = await tx.purchase_orders.update({
        where: { id },
        data: { status: PO_STATUSES.SUPPLIER_CONFIRMED, supplier_response_status: "ACCEPTED", updated_at: new Date() },
      });

      await audit(tx, userId, "SUPPLIER_ORDER_ACKNOWLEDGED", id, {
        po_number: po.po_number,
        status_before: po.status,
        status_after: updated.status,
      });

      let invoice = null;
      if (normalizeText(req.body?.invoice_number) || Array.isArray(req.body?.items)) {
        const created = await createSupplierInvoice(tx, po, req.body, userId);
        if (created.invalid) return created;
        invoice = created.data;
      }

      return { data: { po: updated, invoice } };
    });

    if (result.invalid) return res.status(result.statusCode || 400).json({ message: result.message });
    return res.json({
      message: "Supplier confirmation recorded",
      data: {
        purchase_order_id: result.data.po.id,
        status: result.data.po.status,
        invoice_id: result.data.invoice?.id || null,
      },
    });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({ message: "Số hóa đơn này đã tồn tại với nhà cung cấp" });
    }
    console.error("Error while recording supplier confirmation:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

async function getSupplierDocuments(req, res) {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ message: "Mã đơn đặt hàng không hợp lệ" });

  try {
    const po = await prisma.purchase_orders.findUnique({ where: { id }, select: { id: true, warehouse_id: true } });
    if (!po) return res.status(404).json({ message: "Không tìm thấy đơn đặt hàng" });

    const canRead = await requireWarehouseReadAccess(req, res, po.warehouse_id);
    if (!canRead) return;

    const [dispatches, invoices, shortageReports] = await Promise.all([
      prisma.supplier_order_dispatches.findMany({
        where: { purchase_order_id: id },
        orderBy: { created_at: "desc" },
      }),
      prisma.supplier_delivery_invoices.findMany({
        where: { purchase_order_id: id },
        include: {
          supplier_delivery_invoice_items: {
            include: {
              book_variants: { select: { sku: true, isbn13: true, books: { select: { title: true } } } },
              purchase_order_items: { select: { item_title: true, item_code: true } },
            },
            orderBy: { id: "asc" },
          },
        },
        orderBy: { created_at: "desc" },
      }),
      prisma.supplier_shortage_reports.findMany({
        where: { purchase_order_id: id },
        include: {
          supplier_shortage_report_items: {
            include: { book_variants: { select: { books: { select: { title: true } } } } },
          },
        },
        orderBy: { created_at: "desc" },
      }),
    ]);

    return res.json({
      data: {
        dispatches: dispatches.map(mapDispatch),
        invoices: invoices.map(mapSupplierInvoice),
        shortage_reports: shortageReports.map(mapShortageReport),
      },
    });
  } catch (error) {
    console.error("Error while fetching supplier documents:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

/** Invoice-first: per approved invoice, how much was shipped, is in transit, received, still owed. */
async function getInvoiceFulfillment(req, res) {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ message: "Mã đơn đặt hàng không hợp lệ" });
  try {
    const po = await prisma.purchase_orders.findUnique({ where: { id }, select: { id: true, warehouse_id: true } });
    if (!po) return res.status(404).json({ message: "Không tìm thấy đơn đặt hàng" });
    const canRead = await requireWarehouseReadAccess(req, res, po.warehouse_id);
    if (!canRead) return;
    return res.json({ data: await loadInvoiceFulfillment(prisma, id) });
  } catch (error) {
    console.error("Error while loading invoice fulfillment:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

async function getShortageReports(req, res) {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ message: "Mã đơn đặt hàng không hợp lệ" });

  try {
    const po = await prisma.purchase_orders.findUnique({ where: { id }, select: { id: true, warehouse_id: true } });
    if (!po) return res.status(404).json({ message: "Không tìm thấy đơn đặt hàng" });

    const canRead = await requireWarehouseReadAccess(req, res, po.warehouse_id);
    if (!canRead) return;

    const reports = await prisma.supplier_shortage_reports.findMany({
      where: { purchase_order_id: id },
      include: {
        supplier_shortage_report_items: {
          include: { book_variants: { select: { books: { select: { title: true } } } } },
        },
      },
      orderBy: { created_at: "desc" },
    });
    return res.json({ data: reports.map(mapShortageReport) });
  } catch (error) {
    console.error("Error while listing shortage reports:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

async function updateShortageReportStatus(req, res, targetStatus) {
  const id = parseId(req.params.id);
  const reportId = parseId(req.params.reportId);
  const userId = parseId(req.user?.id);
  if (!id || !reportId) return res.status(400).json({ message: "Mã đơn đặt hàng hoặc báo cáo thiếu hàng không hợp lệ" });
  if (!userId) return res.status(401).json({ message: "Unauthorized" });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const report = await tx.supplier_shortage_reports.findFirst({
        where: { id: reportId, purchase_order_id: id },
      });
      if (!report) return { invalid: true, statusCode: 404, message: "Không tìm thấy báo cáo thiếu hàng" };

      const po = await tx.purchase_orders.findUnique({ where: { id }, select: { warehouse_id: true } });
      const scopeError = await checkWarehouseWriteOrFail(req.user, po?.warehouse_id);
      if (scopeError) return scopeError;

      if (targetStatus === "SENT_TO_SUPPLIER" && report.status !== "OPEN") {
        return { invalid: true, message: "Chỉ gửi được báo cáo thiếu hàng đang mở (OPEN)" };
      }
      if (targetStatus === "RESOLVED" && !["OPEN", "SENT_TO_SUPPLIER", "ACKNOWLEDGED"].includes(report.status)) {
        return { invalid: true, message: "Không thể xử lý báo cáo thiếu hàng ở trạng thái hiện tại" };
      }

      const resolutionAction = String(req.body?.resolution_action || "").trim().toUpperCase() || null;
      if (targetStatus === "RESOLVED" && resolutionAction && !RESOLUTION_ACTIONS.has(resolutionAction)) {
        return { invalid: true, message: "Kết quả xử lý không hợp lệ" };
      }
      const resolutionNote = normalizeText(req.body?.resolution_note);
      const updated = await tx.supplier_shortage_reports.update({
        where: { id: reportId },
        data: {
          status: targetStatus,
          ...(targetStatus === "RESOLVED" ? { resolution_action: resolutionAction || "OTHER", resolution_note: resolutionNote } : {}),
          updated_at: new Date(),
          ...(targetStatus === "SENT_TO_SUPPLIER" ? { sent_at: new Date() } : {}),
          ...(targetStatus === "RESOLVED" ? { resolved_at: new Date() } : {}),
        },
      });

      await tx.inventory_audit_logs.create({
        data: {
          actor_user_id: userId,
          action_name: targetStatus === "RESOLVED" ? "SUPPLIER_SHORTAGE_RESOLVED" : "SUPPLIER_SHORTAGE_REPORTED",
          entity_type: "SUPPLIER_SHORTAGE_REPORT",
          entity_id: reportId,
          before_data: { status: report.status },
          after_data: {
            status: updated.status,
            purchase_order_id: id,
            ...(targetStatus === "RESOLVED" ? { resolution_action: updated.resolution_action, resolution_note: updated.resolution_note } : {}),
          },
        },
      });

      if (targetStatus === "RESOLVED") {
        const totals = await tx.purchase_order_items.findMany({
          where: { purchase_order_id: id },
          select: { ordered_qty: true, received_qty: true },
        });
        const totalOrdered = totals.reduce((sum, item) => sum + Number(item.ordered_qty || 0), 0);
        const totalReceived = totals.reduce((sum, item) => sum + Number(item.received_qty || 0), 0);
        if (totalReceived > 0 && totalReceived < totalOrdered) {
          await tx.purchase_orders.update({
            where: { id },
            data: { status: PO_STATUSES.PARTIALLY_RECEIVED, updated_at: new Date() },
          });
        }
      }

      return { data: updated };
    });

    if (result.invalid) return res.status(result.statusCode || 400).json({ message: result.message });
    return res.json({ message: "Shortage report updated", data: result.data });
  } catch (error) {
    console.error("Error while updating shortage report:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

async function sendShortageReport(req, res) {
  return updateShortageReportStatus(req, res, "SENT_TO_SUPPLIER");
}

async function resolveShortageReport(req, res) {
  return updateShortageReportStatus(req, res, "RESOLVED");
}

async function getPurchaseOrderReconciliation(req, res) {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ message: "Mã đơn đặt hàng không hợp lệ" });

  try {
    const po = await prisma.purchase_orders.findUnique({
      where: { id },
      include: getPurchaseOrderInclude(),
    });
    if (!po) return res.status(404).json({ message: "Không tìm thấy đơn đặt hàng" });

    const canRead = await requireWarehouseReadAccess(req, res, po.warehouse_id);
    if (!canRead) return;

    const items = (po.purchase_order_items || []).map((item) => {
      const mapped = mapPurchaseOrderItem(item);
      const varianceQty = mapped.received_qty - mapped.ordered_qty;
      const status = calculateLineStatus(mapped.ordered_qty, mapped.received_qty);
      return {
        variant_id: mapped.variant_id,
        title: mapped.title,
        isbn13: mapped.isbn13,
        ordered_qty: mapped.ordered_qty,
        received_qty: mapped.received_qty,
        remaining_qty: mapped.remaining_qty,
        variance_qty: varianceQty,
        status,
      };
    });

    const totalOrderedQty = items.reduce((sum, item) => sum + item.ordered_qty, 0);
    const totalReceivedQty = items.reduce((sum, item) => sum + item.received_qty, 0);
    return res.json({
      po_id: po.id,
      po_number: po.po_number,
      status: po.status,
      summary: {
        total_ordered_qty: totalOrderedQty,
        total_received_qty: totalReceivedQty,
        total_remaining_qty: Math.max(0, totalOrderedQty - totalReceivedQty),
        over_received_lines: items.filter((item) => item.status === "OVER_RECEIVED").length,
        under_received_lines: items.filter((item) => item.status === "UNDER_RECEIVED").length,
        matched_lines: items.filter((item) => item.status === "MATCHED").length,
        reconciliation_status: calculateReconciliationStatus(totalOrderedQty, totalReceivedQty),
      },
      items,
      goods_receipts: (po.goods_receipts || []).map(mapGoodsReceiptSummary),
    });
  } catch (error) {
    console.error("Error while reconciling purchase order:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

async function createGoodsReceiptFromPurchaseOrder(req, res) {
  return res.status(400).json({
    message: "Hãy tạo phiếu nhập kho từ hóa đơn/phiếu giao hàng của nhà cung cấp, không tạo trực tiếp từ đơn đặt hàng",
  });
}

module.exports = {
  getInvoiceFulfillment,
  getPurchaseOrders,
  getPurchaseOrderById,
  createPurchaseOrder,
  updatePurchaseOrder,
  submitPurchaseOrder,
  approvePurchaseOrder,
  rejectPurchaseOrder,
  cancelPurchaseOrder,
  sendToSupplier,
  supplierConfirm,
  getSupplierDocuments,
  getShortageReports,
  sendShortageReport,
  resolveShortageReport,
  getPurchaseOrderReconciliation,
  createGoodsReceiptFromPurchaseOrder,
};
