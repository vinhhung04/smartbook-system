const assert = require('node:assert/strict');
const test = require('node:test');
const { parseReportFilters, listWindow, cursorResponse } = require('../src/lib/list-query');

const ID = '12345678-1234-1234-1234-123456789abc';

test('report dates use an exclusive upper bound and invalid inputs fail closed', () => {
  assert.deepEqual(parseReportFilters({ warehouseId: ID.toUpperCase(), from: '2026-11-01', to: '2026-12-01' }), {
    warehouseId: ID,
    date: { gte: new Date('2026-11-01'), lt: new Date('2026-12-01') },
    cursor: undefined,
  });
  assert.equal(parseReportFilters({ from: '2026-11-01', to: '2026-11-01' }), null);
  assert.equal(parseReportFilters({ warehouseId: 'invalid' }), null);
  assert.equal(parseReportFilters({ cursor: 'invalid' }), null);
  assert.equal(parseReportFilters({ from: 'invalid' }), null);
});

test('list pages keep their offset and exports use a one-row lookahead', () => {
  const pagination = { skip: 40, take: 2 };
  assert.deepEqual(listWindow(pagination), { skip: 40, take: 2 });
  assert.deepEqual(listWindow(pagination, 'start'), { take: 3 });
  assert.deepEqual(listWindow(pagination, ID), { cursor: { id: ID }, skip: 1, take: 3 });
  const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(cursorResponse(rows, 2), { data: rows.slice(0, 2), meta: { nextCursor: 'b' } });
  assert.deepEqual(cursorResponse(rows.slice(0, 2), 2), { data: rows.slice(0, 2), meta: { nextCursor: null } });
});
