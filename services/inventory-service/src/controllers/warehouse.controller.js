
const {
  grantCreatorWarehouseScope,
  readableWarehouseFilter,
  requireWarehouseReadAccess,
  scopeErrorStatus,
} = require('../utils/warehouse-scope.utils');

const { prisma } = require('../lib/prisma');

function parseId(value) {
  return String(value || '').trim() || null;
}

async function getAllWarehouses(req, res) {
  try {
    // Only the warehouses in the caller's scope (all of them for a superuser).
    const readable = await readableWarehouseFilter(req.user);
    const warehouses = await prisma.warehouses.findMany({
      where: readable ? { id: { in: readable } } : undefined,
      orderBy: { id: 'desc' },
      include: {
        _count: {
          select: {
            locations: true,
          },
        },
      },
    });

    return res.json(warehouses);
  } catch (error) {
    console.error('Error while fetching warehouses:', error);
    return res.status(scopeErrorStatus(error)).json({ message: error.expose ? error.message : 'Internal server error' });
  }
}

async function getWarehouseById(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({ message: 'Mã kho không hợp lệ' });
  }

  try {
    if (!(await requireWarehouseReadAccess(req, res, id))) return undefined;
    const warehouse = await prisma.warehouses.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            locations: true,
          },
        },
      },
    });

    if (!warehouse) {
      return res.status(404).json({ message: 'Không tìm thấy kho' });
    }

    return res.json(warehouse);
  } catch (error) {
    console.error('Error while fetching warehouse by id:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

// Optional reader-facing contact fields. Returns { data } with only the keys
// present in the body, or { error } for an invalid value. Empty string clears.
const BRANCH_CONTACT_LIMITS = { phone: 30, email: 255, opening_hours: 255, description: 2000 };

function parseBranchContact(body = {}) {
  const data = {};
  for (const [key, max] of Object.entries(BRANCH_CONTACT_LIMITS)) {
    if (body[key] === undefined) continue;
    const value = body[key] === null ? '' : String(body[key]).trim();
    if (value.length > max) return { error: `${key} must be at most ${max} characters` };
    if (key === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return { error: 'email is invalid' };
    if (key === 'phone' && value && !/^[0-9+().\s-]{6,30}$/.test(value)) return { error: 'phone is invalid' };
    data[key] = value || null;
  }
  return { data };
}

async function createWarehouse(req, res) {
  const { name, code, warehouse_type, address_line1 } = req.body;

  if (!name || !code) {
    return res.status(400).json({ message: 'Cần có đủ name và code' });
  }
  const contact = parseBranchContact(req.body);
  if (contact.error) {
    return res.status(400).json({ message: contact.error });
  }

  try {
    const warehouse = await prisma.$transaction(async (tx) => {
      const createdWarehouse = await tx.warehouses.create({
        data: {
          name,
          code,
          warehouse_type: warehouse_type || 'WAREHOUSE',
          address_line1: address_line1 || null,
          ...contact.data,
        },
      });

      await tx.locations.create({
        data: {
          warehouse_id: createdWarehouse.id,
          location_code: 'RECEIVING-01',
          location_type: 'RECEIVING',
          zone: 'RECEIVING',
          is_pickable: false,
          is_active: true,
        },
      });

      const defaultZone = await tx.locations.create({
        data: {
          warehouse_id: createdWarehouse.id,
          location_code: 'A',
          location_type: 'ZONE',
          zone: 'A',
          is_pickable: true,
          is_active: true,
        },
      });

      const defaultShelf = await tx.locations.create({
        data: {
          warehouse_id: createdWarehouse.id,
          parent_location_id: defaultZone.id,
          location_code: 'A-01',
          location_type: 'SHELF',
          zone: 'A',
          shelf: '01',
          is_pickable: true,
          is_active: true,
        },
      });

      await tx.locations.create({
        data: {
          warehouse_id: createdWarehouse.id,
          parent_location_id: defaultShelf.id,
          location_code: 'A-01-01',
          location_type: 'SHELF_COMPARTMENT',
          zone: 'A',
          shelf: '01',
          bin: '01',
          capacity_qty: 100,
          is_pickable: true,
          is_active: true,
        },
      });

      return createdWarehouse;
    });

    const scopeGranted = await grantCreatorWarehouseScope(req.user, warehouse.id);
    if (!scopeGranted) {
      console.error(`Warehouse ${warehouse.id} created but WRITE scope for creator ${req.user?.id} could not be granted`);
    }
    return res.status(201).json({ ...warehouse, scope_granted: scopeGranted });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ message: `Mã kho "${code}" đã tồn tại`, code: 'WAREHOUSE_CODE_EXISTS' });
    console.error('Error while creating warehouse:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateWarehouse(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({ message: 'Mã kho không hợp lệ' });
  }

  const { name, code, warehouse_type, address_line1 } = req.body;
  const contact = parseBranchContact(req.body);
  if (contact.error) {
    return res.status(400).json({ message: contact.error });
  }

  try {
    const exists = await prisma.warehouses.findUnique({ where: { id } });
    if (!exists) {
      return res.status(404).json({ message: 'Không tìm thấy kho' });
    }

    const warehouse = await prisma.warehouses.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(code !== undefined ? { code } : {}),
        ...(warehouse_type !== undefined ? { warehouse_type } : {}),
        ...(address_line1 !== undefined ? { address_line1 } : {}),
        ...contact.data,
      },
    });

    return res.json(warehouse);
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ message: `Mã kho "${code}" đã tồn tại`, code: 'WAREHOUSE_CODE_EXISTS' });
    console.error('Error while updating warehouse:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function deleteWarehouse(req, res) {
  const id = parseId(req.params.id);

  if (!id) {
    return res.status(400).json({ message: 'Mã kho không hợp lệ' });
  }

  try {
    const exists = await prisma.warehouses.findUnique({ where: { id } });
    if (!exists) {
      return res.status(404).json({ message: 'Không tìm thấy kho' });
    }

    const [
      locationsCount,
      stockBalanceCount,
      stockMovementCount,
      inventoryUnitCount,
      stockAuditCount,
      goodsReceiptCount,
      purchaseOrderCount,
      outboundOrderCount,
      stockReservationCount,
      transferFromCount,
      transferToCount,
    ] = await Promise.all([
      prisma.locations.count({ where: { warehouse_id: id } }),
      prisma.stock_balances.count({ where: { warehouse_id: id } }),
      prisma.stock_movements.count({ where: { warehouse_id: id } }),
      prisma.inventory_units.count({ where: { warehouse_id: id } }),
      prisma.stock_audits.count({ where: { warehouse_id: id } }),
      prisma.goods_receipts.count({ where: { warehouse_id: id } }),
      prisma.purchase_orders.count({ where: { warehouse_id: id } }),
      prisma.outbound_orders.count({ where: { warehouse_id: id } }),
      prisma.stock_reservations.count({ where: { warehouse_id: id } }),
      prisma.transfer_orders.count({ where: { from_warehouse_id: id } }),
      prisma.transfer_orders.count({ where: { to_warehouse_id: id } }),
    ]);

    const conflicts = [];
    if (locationsCount > 0) conflicts.push(`Warehouse has ${locationsCount} location(s)`);
    if (stockBalanceCount > 0) conflicts.push(`Warehouse has ${stockBalanceCount} stock balance record(s)`);
    if (stockMovementCount > 0) conflicts.push(`Warehouse has ${stockMovementCount} stock movement record(s)`);
    if (inventoryUnitCount > 0) conflicts.push(`Warehouse has ${inventoryUnitCount} inventory unit(s)`);
    if (stockAuditCount > 0) conflicts.push(`Warehouse has ${stockAuditCount} stock audit(s)`);
    if (goodsReceiptCount > 0) conflicts.push(`Warehouse has ${goodsReceiptCount} goods receipt(s)`);
    if (purchaseOrderCount > 0) conflicts.push(`Warehouse has ${purchaseOrderCount} purchase order(s)`);
    if (outboundOrderCount > 0) conflicts.push(`Warehouse has ${outboundOrderCount} outbound order(s)`);
    if (stockReservationCount > 0) conflicts.push(`Warehouse has ${stockReservationCount} stock reservation(s)`);
    if (transferFromCount > 0 || transferToCount > 0) {
      conflicts.push(`Warehouse has ${transferFromCount + transferToCount} transfer order relation(s)`);
    }

    if (conflicts.length > 0) {
      return res.status(409).json({
        message: 'Không thể xóa kho vì đang được dữ liệu khác tham chiếu',
        conflicts,
      });
    }

    await prisma.warehouses.delete({ where: { id } });
    return res.status(204).send();
  } catch (error) {
    console.error('Error while deleting warehouse:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

module.exports = {
  parseBranchContact,
  getAllWarehouses,
  getWarehouseById,
  createWarehouse,
  updateWarehouse,
  deleteWarehouse,
};