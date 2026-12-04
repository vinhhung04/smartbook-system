const { pushToRooms } = require('../lib/socket-emitter');

const { vnDateStamp } = require('../utils/date-stamp');
const {
  requireAssignableUser,
  requireWarehouseReadAccess,
  requireWarehouseWriteAccess,
  scopedWarehouseWhere,
  scopeErrorStatus,
} = require('../utils/warehouse-scope.utils');

const { prisma } = require('../lib/prisma');

// Phase 5 warehouse scope: managers list, read, assign and resolve only
// reports of warehouses in their scope (the warehouse is the stored report's),
// resolving re-reads the scope without cache, and every record a report links
// to must belong to the report's warehouse.

const EXC_STAFF_ROOMS = ['admin', 'warehouse_manager'];

function generateReportNumber() {
  const now = new Date();
  const prefix = 'EXC';
  const date = vnDateStamp(now);
  const ms = String(now.getTime()).slice(-6);
  return `${prefix}-${date}-${ms}`;
}

const VALID_TASK_TYPES = ['RECEIVING', 'PUTAWAY', 'PICKING', 'OUTBOUND'];
const VALID_EXCEPTION_TYPES = ['SHORT', 'OVERAGE', 'DAMAGED', 'WRONG_ITEM', 'WRONG_QTY', 'OTHER'];

async function createExceptionReport(req, res) {
  const userId = req.user?.id || req.user?.sub;
  if (!userId) {
    return res.status(401).json({ message: 'Invalid current user context' });
  }

  const {
    warehouse_id,
    task_type,
    task_id,
    goods_receipt_id,
    exception_type,
    book_variant_id,
    expected_qty,
    actual_qty,
    note,
    evidence_notes,
    evidence_photo_url,
  } = req.body;

  if (!warehouse_id) return res.status(400).json({ message: 'Thiếu warehouse_id' });
  if (!task_type || !VALID_TASK_TYPES.includes(task_type)) {
    return res.status(400).json({ message: `task_type phải là một trong: ${VALID_TASK_TYPES.join(', ')}` });
  }
  if (!task_id) return res.status(400).json({ message: 'Thiếu task_id' });
  if (!exception_type || !VALID_EXCEPTION_TYPES.includes(exception_type)) {
    return res.status(400).json({ message: `exception_type phải là một trong: ${VALID_EXCEPTION_TYPES.join(', ')}` });
  }
  if (!note || !note.trim()) return res.status(400).json({ message: 'Thiếu ghi chú (note)' });

  let photoUrl = null;
  if (evidence_photo_url !== undefined && evidence_photo_url !== null && evidence_photo_url !== '') {
    const ref = String(evidence_photo_url).trim();
    // Only allow raster image types as base64 data URLs — reject data:image/svg+xml (and any
    // non-base64 data URL), since an inline SVG can carry executable script and would run when
    // later rendered via <img src>. http(s) URLs are still allowed as-is.
    const isValidDataUrl = /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(ref);
    const isValidHttpUrl = ref.startsWith('http://') || ref.startsWith('https://');
    if (!isValidDataUrl && !isValidHttpUrl) {
      return res.status(400).json({ message: 'evidence_photo_url phải là URL base64 data:image/{png,jpeg,webp,gif} hoặc URL http(s)' });
    }
    photoUrl = ref;
  }

  const userRoles = (req.user?.roles || []).map((r) => String(r).toUpperCase());
  const isManager = req.user?.is_superuser || userRoles.some((r) => ['MANAGER', 'ADMIN'].includes(r));

  try {
    const warehouse = await prisma.warehouses.findUnique({ where: { id: warehouse_id } });
    if (!warehouse) return res.status(404).json({ message: 'Không tìm thấy kho' });

    // Validate that task_id belongs to a real task assigned to this user
    if (task_type === 'RECEIVING' || task_type === 'PUTAWAY') {
      const gr = await prisma.goods_receipts.findUnique({
        where: { id: task_id },
        select: { id: true, warehouse_id: true, received_by_user_id: true },
      });
      if (!gr) return res.status(404).json({ message: 'Không tìm thấy công việc: phiếu nhập kho không tồn tại' });
      if (gr.warehouse_id !== warehouse_id) return res.status(400).json({ message: 'Kho không khớp với công việc' });
      if (!isManager && gr.received_by_user_id !== userId) {
        return res.status(403).json({ message: 'Công việc không được giao cho bạn' });
      }
    } else if (task_type === 'PICKING' || task_type === 'OUTBOUND') {
      const oo = await prisma.outbound_orders.findUnique({
        where: { id: task_id },
        select: { id: true, warehouse_id: true, processed_by_user_id: true },
      });
      if (oo) {
        if (oo.warehouse_id !== warehouse_id) return res.status(400).json({ message: 'Kho không khớp với công việc' });
        if (!isManager && oo.processed_by_user_id !== userId) {
          return res.status(403).json({ message: 'Công việc không được giao cho bạn' });
        }
      } else {
        const to = await prisma.transfer_orders.findUnique({
          where: { id: task_id },
          select: { id: true, from_warehouse_id: true, shipped_by_user_id: true },
        });
        if (!to) return res.status(404).json({ message: 'Không tìm thấy công việc: không có phiếu xuất kho hoặc chuyển kho với ID này' });
        if (to.from_warehouse_id !== warehouse_id) return res.status(400).json({ message: 'Kho không khớp với công việc' });
        if (!isManager && to.shipped_by_user_id !== userId) {
          return res.status(403).json({ message: 'Công việc không được giao cho bạn' });
        }
      }
    }

    if (book_variant_id) {
      const variant = await prisma.book_variants.findUnique({ where: { id: book_variant_id } });
      if (!variant) return res.status(404).json({ message: 'Không tìm thấy ấn bản sách' });
    }

    if (goods_receipt_id) {
      const receipt = await prisma.goods_receipts.findUnique({ where: { id: goods_receipt_id } });
      if (!receipt) return res.status(404).json({ message: 'Không tìm thấy phiếu nhập kho' });
      if (receipt.warehouse_id !== warehouse_id) return res.status(400).json({ message: 'Kho không khớp với phiếu nhập kho' });
    }

    const report = await prisma.warehouse_exception_reports.create({
      data: {
        report_number: generateReportNumber(),
        created_by_user_id: userId,
        warehouse_id,
        task_type,
        task_id,
        goods_receipt_id: goods_receipt_id || null,
        exception_type,
        book_variant_id: book_variant_id || null,
        expected_qty: expected_qty !== undefined ? Number(expected_qty) : null,
        actual_qty: actual_qty !== undefined ? Number(actual_qty) : null,
        note: note.trim(),
        evidence_notes: evidence_notes || null,
        evidence_photo_url: photoUrl,
        status: 'OPEN',
      },
    });

    try {
      await prisma.inventory_audit_logs.create({
        data: {
          action_name: 'WAREHOUSE_EXCEPTION_REPORTED',
          actor_user_id: userId,
          entity_type: 'WAREHOUSE_EXCEPTION_REPORT',
          entity_id: report.id,
          after_data: { report_number: report.report_number, task_type, exception_type, warehouse_id },
        },
      });
    } catch (_) { /* audit log is non-critical */ }

    setImmediate(() => void pushToRooms(EXC_STAFF_ROOMS, 'exception_report:created', {
      id: report.id,
      report_number: report.report_number,
      warehouse_id: report.warehouse_id,
      exception_type: report.exception_type,
      task_type: report.task_type,
      status: report.status,
    }));

    return res.status(201).json({ data: report });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getMyExceptionReports(req, res) {
  const userId = req.user?.id || req.user?.sub;
  if (!userId) {
    return res.status(401).json({ message: 'Invalid current user context' });
  }

  try {
    const reports = await prisma.warehouse_exception_reports.findMany({
      where: { created_by_user_id: userId },
      include: {
        warehouses: { select: { id: true, code: true, name: true } },
        book_variants: {
          select: {
            id: true, sku: true, isbn13: true,
            books: { select: { id: true, title: true } },
          },
        },
      },
      orderBy: { created_at: 'desc' },
      take: 50,
    });

    return res.json({ data: reports });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getAllExceptionReports(req, res) {
  const { status, warehouse_id, task_type, exception_type, page = 1, limit = 50 } = req.query;
  const where = {};
  if (status) where.status = status;
  if (task_type) where.task_type = task_type;
  if (exception_type) where.exception_type = exception_type;

  try {
    Object.assign(where, await scopedWarehouseWhere(req.user, 'warehouse_id', warehouse_id || null));
    const [reports, total] = await Promise.all([
      prisma.warehouse_exception_reports.findMany({
        where,
        include: {
          warehouses: { select: { id: true, code: true, name: true } },
          book_variants: {
            select: {
              id: true, sku: true, isbn13: true,
              books: { select: { id: true, title: true } },
            },
          },
        },
        orderBy: { created_at: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.warehouse_exception_reports.count({ where }),
    ]);

    return res.json({ data: reports, total, page: Number(page), limit: Number(limit) });
  } catch (error) {
    if (scopeErrorStatus(error) === 503) return res.status(503).json({ message: error.message });
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getExceptionReportById(req, res) {
  const userId = req.user?.id || req.user?.sub;
  const userRoles = Array.isArray(req.user?.roles) ? req.user.roles.map((r) => String(r).toUpperCase()) : [];
  const isManager = userRoles.includes('MANAGER') || userRoles.includes('ADMIN') || req.user?.is_superuser;

  try {
    const report = await prisma.warehouse_exception_reports.findUnique({
      where: { id: req.params.id },
      include: {
        warehouses: { select: { id: true, code: true, name: true } },
        book_variants: {
          select: {
            id: true, sku: true, isbn13: true,
            books: { select: { id: true, title: true } },
          },
        },
      },
    });

    if (!report) return res.status(404).json({ message: 'Không tìm thấy báo cáo sự cố' });

    if (!isManager && report.created_by_user_id !== userId) {
      return res.status(403).json({ message: 'Bạn không có quyền thực hiện thao tác này' });
    }
    if (report.created_by_user_id !== userId && !(await requireWarehouseReadAccess(req, res, report.warehouse_id))) return undefined;

    return res.json({ data: report });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function resolveExceptionReport(req, res) {
  const userId = req.user?.id || req.user?.sub;
  const { resolution_notes } = req.body;

  try {
    const report = await prisma.warehouse_exception_reports.findUnique({ where: { id: req.params.id } });
    if (!report) return res.status(404).json({ message: 'Không tìm thấy báo cáo sự cố' });
    if (!(await requireWarehouseWriteAccess(req, res, report.warehouse_id, { fresh: true }))) return undefined;
    if (report.status === 'RESOLVED') {
      return res.status(400).json({ message: 'Báo cáo đã được xử lý' });
    }

    const updated = await prisma.warehouse_exception_reports.update({
      where: { id: req.params.id },
      data: {
        status: 'RESOLVED',
        resolved_by_user_id: userId,
        resolved_at: new Date(),
        resolution_notes: resolution_notes || null,
        updated_at: new Date(),
      },
    });

    setImmediate(() => void pushToRooms(EXC_STAFF_ROOMS, 'exception_report:resolved', {
      id: updated.id,
      report_number: updated.report_number,
      warehouse_id: updated.warehouse_id,
      status: updated.status,
      resolved_by_user_id: updated.resolved_by_user_id,
    }));

    return res.json({ data: updated });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function assignExceptionReport(req, res) {
  const userId = req.user?.id || req.user?.sub;
  const { id } = req.params;
  const { assignee_user_id } = req.body;

  if (!userId) {
    return res.status(401).json({ message: 'Invalid current user context' });
  }

  if (!id) {
    return res.status(400).json({ message: 'Thiếu id' });
  }

  if (!assignee_user_id || typeof assignee_user_id !== 'string' || !assignee_user_id.trim()) {
    return res.status(400).json({ message: 'Thiếu assignee_user_id' });
  }

  try {
    const report = await prisma.warehouse_exception_reports.findUnique({ where: { id } });
    if (!report) {
      return res.status(404).json({ message: 'Không tìm thấy báo cáo sự cố' });
    }
    if (!(await requireWarehouseWriteAccess(req, res, report.warehouse_id))) return undefined;
    if (report.status === 'RESOLVED' || report.status === 'DISMISSED') {
      return res.status(400).json({ message: 'Báo cáo đã đóng, không giao lại được' });
    }
    if (!(await requireAssignableUser(res, assignee_user_id.trim(), report.warehouse_id))) return undefined;

    const updated = await prisma.warehouse_exception_reports.update({
      where: { id },
      data: {
        assigned_to_user_id: assignee_user_id.trim(),
        assigned_at: new Date(),
        assigned_by_user_id: userId,
        // A manager handing the report to someone has taken it in: OPEN -> ACKNOWLEDGED.
        ...(report.status === 'OPEN' ? { status: 'ACKNOWLEDGED' } : {}),
        updated_at: new Date(),
      },
    });

    try {
      await prisma.inventory_audit_logs.create({
        data: {
          action_name: 'EXCEPTION_REPORT_ASSIGNED',
          actor_user_id: userId,
          entity_type: 'WAREHOUSE_EXCEPTION_REPORT',
          entity_id: id,
          before_data: { assigned_to_user_id: report.assigned_to_user_id },
          after_data: { assigned_to_user_id: assignee_user_id.trim() },
        },
      });
    } catch (_) { /* audit log is non-critical */ }

    return res.json({ message: 'Đã giao báo cáo sự cố cho nhân viên xử lý', data: updated });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  createExceptionReport,
  getMyExceptionReports,
  getAllExceptionReports,
  getExceptionReportById,
  resolveExceptionReport,
  assignExceptionReport,
};
