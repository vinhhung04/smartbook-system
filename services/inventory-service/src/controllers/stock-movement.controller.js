const { parseDateRange } = require('../utils/validation');
const { scopedWarehouseWhere, scopeErrorStatus } = require('../utils/warehouse-scope.utils');

const { prisma } = require('../lib/prisma');

function mapMovementType(rawType, fromLocationId, toLocationId) {
  const normalized = String(rawType || '').toUpperCase();

  if (normalized === 'BORROW') return 'borrow';
  if (normalized === 'RETURN') return 'return';
  if (normalized === 'ADJUSTMENT') return 'adjustment';
  if (normalized === 'RESERVE' || normalized === 'RELEASE') return 'transfer';

  if (normalized.includes('TRANSFER') || (fromLocationId && toLocationId)) {
    return 'transfer';
  }

  if (normalized.includes('OUT') || normalized === 'OUTBOUND') {
    return 'outbound';
  }

  return 'inbound';
}

async function getStockMovements(req, res) {
  try {
    // Only movements of warehouses the caller may read: the 500-row window is
    // taken AFTER the filter, so another warehouse's rows never fill it.
    const where = await scopedWarehouseWhere(req.user, 'warehouse_id', req.query?.warehouse_id || null);
    const range = parseDateRange(req.query);
    if (!range) return res.status(400).json({ message: 'Bộ lọc ngày không hợp lệ' });
    if (range.date) where.created_at = range.date;
    if (['1', 'true'].includes(String(req.query?.summary || ''))) {
      // The reports' in/out chart covers whole periods: the latest 500 rows reached back only a
      // few days once the warehouse had a year of history (2026-11-30). Only the fields it reads.
      const rows = await prisma.stock_movements.findMany({
        where,
        orderBy: { created_at: 'desc' },
        select: { movement_type: true, quantity: true, created_at: true, warehouse_id: true, from_location_id: true },
        take: 50000,
      });
      return res.json(rows);
    }
    // ?full=1 is the CSV export. shortcut: one response capped at 50,000 rows; page it by cursor past that.
    const take = ['1', 'true'].includes(String(req.query?.full || '')) ? 50000 : 500;
    const movements = await prisma.stock_movements.findMany({
      where,
      orderBy: { created_at: 'desc' },
      include: {
        book_variants: {
          select: {
            id: true,
            sku: true,
            isbn13: true,
            isbn10: true,
            internal_barcode: true,
            books: {
              select: {
                id: true,
                title: true,
              },
            },
          },
        },
        warehouses: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        locations_stock_movements_from_location_idTolocations: {
          select: {
            id: true,
            location_code: true,
          },
        },
        locations_stock_movements_to_location_idTolocations: {
          select: {
            id: true,
            location_code: true,
          },
        },
      },
      take,
    });

    const data = movements.map((movement) => {
      const fromLocation = movement.locations_stock_movements_from_location_idTolocations;
      const toLocation = movement.locations_stock_movements_to_location_idTolocations;
      const type = mapMovementType(movement.movement_type, movement.from_location_id, movement.to_location_id);

      const transferNote = fromLocation && toLocation
        ? `${fromLocation.location_code} -> ${toLocation.location_code}`
        : null;

      const reasonCode = String(movement.reason_code || '').toUpperCase();
      const isNegativeDelta =
        ['outbound', 'borrow'].includes(type) ||
        (type === 'adjustment' && ['LOST', 'DAMAGED_RETURN'].includes(reasonCode));

      return {
        id: movement.id,
        movement_number: movement.movement_number,
        created_at: movement.created_at,
        movement_type: movement.movement_type,
        reason_code: movement.reason_code || null,
        type,
        quantity: movement.quantity,
        delta: isNegativeDelta ? -movement.quantity : movement.quantity,
        unit_cost: Number(movement.unit_cost || 0),
        warehouse_id: movement.warehouse_id,
        warehouse_name: movement.warehouses?.name || null,
        warehouse_code: movement.warehouses?.code || null,
        from_location_id: movement.from_location_id,
        to_location_id: movement.to_location_id,
        from_location_code: fromLocation?.location_code || null,
        to_location_code: toLocation?.location_code || null,
        transfer_note: transferNote,
        variant_id: movement.variant_id,
        sku: movement.book_variants?.sku || null,
        barcode:
          movement.book_variants?.internal_barcode
          || movement.book_variants?.isbn13
          || movement.book_variants?.isbn10
          || null,
        book_id: movement.book_variants?.books?.id || null,
        book_title: movement.book_variants?.books?.title || 'Chưa có tên sách',
        created_by_user_id: movement.created_by_user_id,
        reference_type: movement.reference_type,
        reference_id: movement.reference_id,
      };
    });

    return res.json(data);
  } catch (error) {
    const status = scopeErrorStatus(error);
    if (status === 503) return res.status(503).json({ message: error.message, code: error.code });
    console.error('Error while fetching stock movements:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

module.exports = {
  getStockMovements,
};
