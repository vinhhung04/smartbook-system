const { prisma } = require("../lib/prisma");
const { sendMail } = require("../lib/email-sender");
const { findAuthenticatedSupplier } = require("./supplier-portal.controller");
const { requireWarehouseReadAccess, requireWarehouseWriteAccess, scopedWarehouseWhere, scopeErrorStatus } = require("../utils/warehouse-scope.utils");
const rfq = require("../services/rfq.service");

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const userIdOf = (req) => req.user?.id || req.user?.sub;

function handle(label, fn) {
  return async (req, res) => {
    try {
      return await fn(req, res);
    } catch (error) {
      if (error?.statusCode) return res.status(error.statusCode).json({ message: error.message });
      if (scopeErrorStatus(error) === 503) return res.status(503).json({ message: error.message, code: error.code });
      console.error(`${label} error:`, error?.message || error);
      return res.status(500).json({ message: "Internal server error" });
    }
  };
}

/** Loads the RFQ's warehouse and checks the caller's scope on it; false when a response was sent. */
async function requireRfqAccess(req, res, write) {
  const row = await prisma.rfqs.findUnique({ where: { id: req.params.id }, select: { warehouse_id: true } });
  if (!row) {
    res.status(404).json({ message: "Không tìm thấy yêu cầu báo giá" });
    return false;
  }
  return write ? requireWarehouseWriteAccess(req, res, row.warehouse_id) : requireWarehouseReadAccess(req, res, row.warehouse_id);
}

// ─── SmartBook managers ─────────────────────────────────────────────────────

const list = handle("listRfqs", async (req, res) => {
  const where = { ...(await scopedWarehouseWhere(req.user, "warehouse_id", null)) };
  if (req.query.status) where.status = String(req.query.status);
  return res.json({ data: await rfq.listRfqs(prisma, where) });
});

const create = handle("createRfq", async (req, res) => {
  const input = rfq.normalizeCreateInput(req.body);
  const plan = await rfq.loadRequestsForCreate(prisma, input);
  if (!(await requireWarehouseWriteAccess(req, res, plan.warehouse_id))) return undefined;
  const created = await rfq.createRfq(prisma, input, plan, userIdOf(req));
  // after commit, so a slow SMTP relay never holds the transaction
  await rfq.emailRfqInvites(prisma, created, {
    sendMail,
    escapeHtml,
    webBaseUrl: String(process.env.PUBLIC_WEB_URL || process.env.ALLOWED_ORIGINS || "http://localhost:5173").split(",")[0].trim(),
  });
  return res.status(201).json({ data: { id: created.id, rfq_number: created.rfq_number } });
});

const get = handle("getRfq", async (req, res) => {
  if (!(await requireRfqAccess(req, res, false))) return undefined;
  return res.json({ data: await rfq.getRfqForManager(prisma, req.params.id) });
});

const award = handle("awardRfq", async (req, res) => {
  if (!(await requireRfqAccess(req, res, true))) return undefined;
  return res.json({ data: await rfq.awardRfq(prisma, req.params.id, req.body?.awards, userIdOf(req)) });
});

const cancel = handle("cancelRfq", async (req, res) => {
  if (!(await requireRfqAccess(req, res, true))) return undefined;
  await rfq.cancelRfq(prisma, req.params.id, userIdOf(req));
  return res.json({ message: "Đã hủy yêu cầu báo giá" });
});

const extend = handle("extendRfqDeadline", async (req, res) => {
  if (!(await requireRfqAccess(req, res, true))) return undefined;
  return res.json({ data: { response_deadline: await rfq.extendDeadline(prisma, req.params.id, req.body?.response_deadline) } });
});

// ─── supplier account ───────────────────────────────────────────────────────

const supplierList = handle("listSupplierRfqs", async (req, res) => {
  const supplier = await findAuthenticatedSupplier(req);
  return res.json({ data: await rfq.listRfqsForSupplier(prisma, supplier.id) });
});

const supplierGet = handle("getSupplierRfq", async (req, res) => {
  const supplier = await findAuthenticatedSupplier(req);
  return res.json({ data: await rfq.getRfqForSupplier(prisma, req.params.rfqId, supplier.id) });
});

const supplierAnswer = handle("answerSupplierRfq", async (req, res) => {
  const supplier = await findAuthenticatedSupplier(req);
  return res.json({ data: await rfq.submitAnswer(prisma, req.params.rfqId, supplier.id, req.body) });
});

const supplierDecline = handle("declineSupplierRfq", async (req, res) => {
  const supplier = await findAuthenticatedSupplier(req);
  await rfq.declineRfq(prisma, req.params.rfqId, supplier.id, req.body?.reason);
  return res.json({ message: "Đã từ chối báo giá" });
});

module.exports = { list, create, get, award, cancel, extend, supplierList, supplierGet, supplierAnswer, supplierDecline };
