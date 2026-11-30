// Shared query helpers for the staff list endpoints (loans, reservations, fines, customers).

// `status` accepts one value or a comma-separated list ("BORROWED,OVERDUE") so a page tab can
// cover several statuses in one request. Returns undefined when no filter was given.
function parseStatusFilter(value) {
  const statuses = String(value || '')
    .split(',')
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean);
  if (statuses.length === 0) return undefined;
  return statuses.length === 1 ? statuses[0] : { in: statuses };
}

function searchTerm(query) {
  return String(query?.q || '').trim();
}

// Count rows per status for the given filter. Callers pass the filter WITHOUT the status
// condition, so every tab of a page can show its own total for the current search.
async function countByStatus(delegate, where) {
  const rows = await delegate.groupBy({ by: ['status'], where, _count: { _all: true } });
  return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseReportFilters(query) {
  const { from, to, warehouseId, cursor } = query;
  const start = from === undefined ? null : new Date(String(from));
  const end = to === undefined ? null : new Date(String(to));
  if ((start && !Number.isFinite(start.getTime())) || (end && !Number.isFinite(end.getTime()))
    || (start && end && start >= end)
    || (warehouseId !== undefined && (typeof warehouseId !== 'string' || !UUID.test(warehouseId)))
    || (cursor !== undefined && (typeof cursor !== 'string' || (cursor !== 'start' && !UUID.test(cursor))))) {
    return null;
  }
  return {
    warehouseId: warehouseId?.toLowerCase(),
    date: start || end ? { ...(start && { gte: start }), ...(end && { lt: end }) } : undefined,
    cursor,
  };
}

function listWindow(pagination, cursor) {
  return cursor === undefined
    ? { skip: pagination.skip, take: pagination.take }
    : { ...(cursor !== 'start' && { cursor: { id: cursor }, skip: 1 }), take: pagination.take + 1 };
}

function cursorResponse(items, pageSize) {
  const data = items.slice(0, pageSize);
  return { data, meta: { nextCursor: items.length > pageSize ? data.at(-1).id : null } };
}

module.exports = { parseStatusFilter, searchTerm, countByStatus, parseReportFilters, listWindow, cursorResponse };
