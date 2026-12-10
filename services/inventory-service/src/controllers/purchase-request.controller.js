const { snapshotFromVariant } = require('../services/purchase-order-line.service');
const { vnDateStamp } = require('../utils/date-stamp');
const {
  requireWarehouseReadAccess,
  requireWarehouseWriteAccess,
  scopedWarehouseWhere,
  scopeErrorStatus,
} = require('../utils/warehouse-scope.utils');
const { pushToRooms } = require('../lib/socket-emitter');
const { purchasingStopError } = require('../services/purchasing-stop.service');

const { prisma } = require('../lib/prisma');

const PR_STAFF_ROOMS = ['admin', 'warehouse_manager'];

function generateRequestNumber() {
  const now = new Date();
  const prefix = 'PR';
  const date = vnDateStamp(now);
  const ms = String(now.getTime()).slice(-6);
  return `${prefix}-${date}-${ms}`;
}

async function createPurchaseRequest(req, res) {
  const userId = req.user?.id || req.user?.sub;
  if (!userId) {
    return res.status(401).json({ message: 'Invalid current user context' });
  }

  const { warehouse_id, book_variant_id, book_title_hint, quantity_requested, reason, note } = req.body;

  if (!warehouse_id) {
    return res.status(400).json({ message: 'Thiếu warehouse_id' });
  }
  if (!quantity_requested || quantity_requested < 1) {
    return res.status(400).json({ message: 'quantity_requested phải ít nhất là 1' });
  }

  const validReasons = ['LOW_STOCK', 'CUSTOMER_REQUEST', 'DAMAGED', 'LOST', 'OTHER'];
  const resolvedReason = reason && validReasons.includes(reason) ? reason : 'OTHER';

  try {
    const warehouse = await prisma.warehouses.findUnique({ where: { id: warehouse_id } });
    if (!warehouse) {
      return res.status(404).json({ message: 'Không tìm thấy kho' });
    }

    // Enforce warehouse write scope. Note: if user_warehouse_scopes table has no entries
    // for this user, the utility grants access to all active warehouses as fallback.
    const canWrite = await requireWarehouseWriteAccess(req, res, warehouse_id);
    if (!canWrite) return;

    if (book_variant_id) {
      const variant = await prisma.book_variants.findUnique({ where: { id: book_variant_id } });
      if (!variant) {
        return res.status(404).json({ message: 'Không tìm thấy ấn bản sách' });
      }
      const stopped = await purchasingStopError(prisma, [book_variant_id]);
      if (stopped) return res.status(409).json({ message: stopped, code: 'PURCHASING_STOPPED' });
    }

    const request = await prisma.purchase_requests.create({
      data: {
        request_number: generateRequestNumber(),
        created_by_user_id: userId,
        warehouse_id,
        book_variant_id: book_variant_id || null,
        book_title_hint: book_title_hint || null,
        quantity_requested: Number(quantity_requested),
        reason: resolvedReason,
        note: note || null,
        status: 'PENDING',
      },
    });

    setImmediate(() => void pushToRooms(PR_STAFF_ROOMS, 'purchase_request:created', {
      id: request.id,
      request_number: request.request_number,
      warehouse_id: request.warehouse_id,
      status: request.status,
      created_by_user_id: userId,
    }));

    return res.status(201).json({ data: request });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getMyPurchaseRequests(req, res) {
  const userId = req.user?.id || req.user?.sub;
  if (!userId) {
    return res.status(401).json({ message: 'Invalid current user context' });
  }

  try {
    const requests = await prisma.purchase_requests.findMany({
      where: { created_by_user_id: userId },
      include: {
        purchase_orders: { select: { id: true, po_number: true } },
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

    return res.json({ data: requests });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getAllPurchaseRequests(req, res) {
  const { status, warehouse_id, page = 1, limit = 50 } = req.query;

  try {
    // Rows, total and pagination are all computed on the caller's warehouses.
    const where = { ...(await scopedWarehouseWhere(req.user, 'warehouse_id', warehouse_id || null)) };
    if (status) where.status = status;
    const [requests, total] = await Promise.all([
      prisma.purchase_requests.findMany({
        where,
        include: {
          purchase_orders: { select: { id: true, po_number: true } },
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
      prisma.purchase_requests.count({ where }),
    ]);

    return res.json({ data: requests, total, page: Number(page), limit: Number(limit) });
  } catch (error) {
    if (scopeErrorStatus(error) === 503) return res.status(503).json({ message: error.message, code: error.code });
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getPurchaseRequestById(req, res) {
  const userId = req.user?.id || req.user?.sub;
  const userRoles = Array.isArray(req.user?.roles) ? req.user.roles.map((r) => String(r).toUpperCase()) : [];
  const isManager = userRoles.includes('MANAGER') || userRoles.includes('ADMIN') || req.user?.is_superuser;

  try {
    const request = await prisma.purchase_requests.findUnique({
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

    if (!request) {
      return res.status(404).json({ message: 'Không tìm thấy yêu cầu mua hàng' });
    }

    if (!isManager && request.created_by_user_id !== userId) {
      return res.status(403).json({ message: 'Bạn không có quyền thực hiện thao tác này' });
    }
    // A manager reads other people's requests only in warehouses they may read.
    if (request.created_by_user_id !== userId && !(await requireWarehouseReadAccess(req, res, request.warehouse_id))) {
      return undefined;
    }

    return res.json({ data: request });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function approvePurchaseRequest(req, res) {
  const userId = req.user?.id || req.user?.sub;

  try {
    const request = await prisma.purchase_requests.findUnique({ where: { id: req.params.id } });
    if (!request) {
      return res.status(404).json({ message: 'Không tìm thấy yêu cầu mua hàng' });
    }
    // Deciding on a request writes in its warehouse: write scope required there.
    if (!(await requireWarehouseWriteAccess(req, res, request.warehouse_id))) return undefined;
    if (request.status !== 'PENDING') {
      return res.status(400).json({ message: `Không thể duyệt yêu cầu ở trạng thái ${request.status}` });
    }
    const stopped = await purchasingStopError(prisma, [request.book_variant_id]);
    if (stopped) return res.status(409).json({ message: stopped, code: 'PURCHASING_STOPPED' });

    const updated = await prisma.purchase_requests.update({
      where: { id: req.params.id },
      data: {
        status: 'APPROVED',
        approved_by_user_id: userId,
        approved_at: new Date(),
        updated_at: new Date(),
      },
    });

    setImmediate(() => void pushToRooms(PR_STAFF_ROOMS, 'purchase_request:status_changed', {
      id: updated.id,
      request_number: updated.request_number,
      status: updated.status,
      warehouse_id: updated.warehouse_id,
    }));

    return res.json({ data: updated });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function rejectPurchaseRequest(req, res) {
  const userId = req.user?.id || req.user?.sub;
  const { rejection_reason } = req.body;

  try {
    const request = await prisma.purchase_requests.findUnique({ where: { id: req.params.id } });
    if (!request) {
      return res.status(404).json({ message: 'Không tìm thấy yêu cầu mua hàng' });
    }
    if (!(await requireWarehouseWriteAccess(req, res, request.warehouse_id))) return undefined;
    if (request.status !== 'PENDING') {
      return res.status(400).json({ message: `Không thể từ chối yêu cầu ở trạng thái ${request.status}` });
    }

    const updated = await prisma.purchase_requests.update({
      where: { id: req.params.id },
      data: {
        status: 'REJECTED',
        rejected_by_user_id: userId,
        rejected_at: new Date(),
        rejection_reason: rejection_reason || null,
        updated_at: new Date(),
      },
    });

    setImmediate(() => void pushToRooms(PR_STAFF_ROOMS, 'purchase_request:status_changed', {
      id: updated.id,
      request_number: updated.request_number,
      status: updated.status,
      warehouse_id: updated.warehouse_id,
    }));

    return res.json({ data: updated });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function withdrawPurchaseRequest(req, res) {
  const userId = req.user?.id || req.user?.sub;
  if (!userId) {
    return res.status(401).json({ message: 'Invalid current user context' });
  }

  try {
    const request = await prisma.purchase_requests.findUnique({ where: { id: req.params.id } });
    if (!request) {
      return res.status(404).json({ message: 'Không tìm thấy yêu cầu mua hàng' });
    }
    if (request.created_by_user_id !== userId) {
      return res.status(403).json({ message: 'Bạn chỉ có thể rút yêu cầu mua hàng của chính mình' });
    }
    if (request.status !== 'PENDING') {
      return res.status(400).json({ message: `Không thể rút yêu cầu ở trạng thái ${request.status}` });
    }

    const updated = await prisma.purchase_requests.update({
      where: { id: req.params.id },
      data: {
        status: 'WITHDRAWN',
        updated_at: new Date(),
      },
    });

    setImmediate(() => void pushToRooms(PR_STAFF_ROOMS, 'purchase_request:status_changed', {
      id: updated.id,
      request_number: updated.request_number,
      status: updated.status,
      warehouse_id: updated.warehouse_id,
    }));

    return res.json({ data: updated });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function convertPurchaseRequestToPO(req, res) {
  const userId = req.user?.id || req.user?.sub;
  if (!userId) {
    return res.status(401).json({ message: 'Invalid current user context' });
  }

  try {
    const request = await prisma.purchase_requests.findUnique({
      where: { id: req.params.id },
    });
    if (!request) {
      return res.status(404).json({ message: 'Không tìm thấy yêu cầu mua hàng' });
    }
    if (!(await requireWarehouseWriteAccess(req, res, request.warehouse_id))) return undefined;
    if (request.status !== 'APPROVED') {
      return res.status(400).json({ message: `Yêu cầu phải ở trạng thái APPROVED trước khi chuyển (hiện tại: ${request.status})` });
    }
    if (request.purchase_order_id || request.status === 'CONVERTED') {
      return res.status(400).json({ message: 'Yêu cầu đã được chuyển thành đơn đặt hàng' });
    }
    const openRfq = await prisma.rfq_items.findFirst({
      where: { purchase_request_id: request.id, rfqs: { status: 'OPEN' } },
      select: { rfqs: { select: { rfq_number: true } } },
    });
    if (openRfq) {
      return res.status(409).json({ message: `Yêu cầu đang chờ báo giá ở ${openRfq.rfqs.rfq_number}. Chốt hoặc hủy yêu cầu báo giá trước.` });
    }
    const { supplier_id, book_variant_id: overrideVariantId } = req.body;

    // Manager có thể cung cấp book_variant_id khi convert nếu request chưa có
    const resolvedVariantId = overrideVariantId || request.book_variant_id;
    if (!resolvedVariantId) {
      return res.status(400).json({ message: 'Vui lòng chọn biến thể sách cụ thể để tạo đơn đặt hàng' });
    }
    if (!supplier_id) {
      return res.status(400).json({ message: 'Thiếu supplier_id' });
    }

    const supplier = await prisma.suppliers.findUnique({ where: { id: supplier_id } });
    if (!supplier) {
      return res.status(404).json({ message: 'Không tìm thấy nhà cung cấp' });
    }
    if (supplier.status && supplier.status !== 'ACTIVE') {
      return res.status(400).json({ message: 'Nhà cung cấp đang ngừng hoạt động' });
    }

    const variant = await prisma.book_variants.findUnique({ where: { id: resolvedVariantId } });
    if (!variant) {
      return res.status(400).json({ message: 'Ấn bản sách không còn tồn tại' });
    }
    const stopped = await purchasingStopError(prisma, [resolvedVariantId]);
    if (stopped) return res.status(409).json({ message: stopped, code: 'PURCHASING_STOPPED' });

    const dateStr = vnDateStamp();
    const suffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    const poNumber = `PO-${dateStr}-${suffix}`;

    // The manager converting an approved request has already decided on it: with the PO approval
    // permission the PO starts APPROVED (ready to send) instead of going through draft/approval again.
    const permissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const canApprove = Boolean(req.user?.is_superuser) || permissions.includes('inventory.purchase.approve');

    const result = await prisma.$transaction(async (tx) => {
      const po = await tx.purchase_orders.create({
        data: {
          po_number: poNumber,
          supplier_id,
          warehouse_id: request.warehouse_id,
          status: canApprove ? 'APPROVED' : 'DRAFT',
          procurement_flow: 'INVOICE_FIRST',
          ordered_by_user_id: userId,
          ...(canApprove ? { approved_by_user_id: userId } : {}),
          note: request.note || null,
        },
      });

      await tx.purchase_order_items.create({
        data: {
          purchase_order_id: po.id,
          variant_id: resolvedVariantId,
          ...(await snapshotFromVariant(tx, resolvedVariantId)),
          requested_qty: request.quantity_requested,
          ordered_qty: request.quantity_requested,
          unit_cost: 0,
        },
      });

      const updated = await tx.purchase_requests.update({
        where: { id: request.id },
        data: {
          status: 'CONVERTED',
          purchase_order_id: po.id,
          updated_at: new Date(),
        },
      });

      await tx.inventory_audit_logs.create({
        data: {
          actor_user_id: userId,
          action_name: 'PURCHASE_ORDER_CREATED',
          entity_type: 'PURCHASE_ORDER',
          entity_id: po.id,
          after_data: { po_number: po.po_number, status: po.status, source_purchase_request_id: request.id, total_ordered_qty: request.quantity_requested },
        },
      });
      if (canApprove) {
        // same trail as the manual "Duyệt đơn" step (audit + outbox event)
        await tx.inventory_audit_logs.create({
          data: {
            actor_user_id: userId,
            action_name: 'PURCHASE_ORDER_APPROVED',
            entity_type: 'PURCHASE_ORDER',
            entity_id: po.id,
            after_data: { po_number: po.po_number, status_before: 'DRAFT', status_after: 'APPROVED', total_ordered_qty: request.quantity_requested, approved_via: 'PURCHASE_REQUEST_CONVERSION' },
          },
        });
        await tx.integration_outbox.create({
          data: {
            aggregate_type: 'PURCHASE_ORDER',
            aggregate_id: po.id,
            event_type: 'purchase_order.approved',
            payload: { purchase_order_id: po.id, po_number: po.po_number, approved_by_user_id: userId, total_ordered_qty: request.quantity_requested },
            headers: { correlation_id: req.requestId || null },
          },
        });
      }

      return { po, updated };
    });

    try {
      await prisma.inventory_audit_logs.create({
        data: {
          action_name: 'PURCHASE_REQUEST_CONVERTED_TO_PO',
          actor_user_id: userId,
          entity_type: 'PURCHASE_REQUEST',
          entity_id: request.id,
          after_data: { purchase_order_id: result.po.id, po_number: result.po.po_number },
        },
      });
    } catch (_) { /* audit log is non-critical */ }

    return res.status(201).json({
      data: {
        purchase_order_id: result.po.id,
        po_number: result.po.po_number,
        status: result.po.status,
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  createPurchaseRequest,
  getMyPurchaseRequests,
  getAllPurchaseRequests,
  getPurchaseRequestById,
  approvePurchaseRequest,
  rejectPurchaseRequest,
  withdrawPurchaseRequest,
  convertPurchaseRequestToPO,
};
