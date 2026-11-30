const assert = require('node:assert/strict');
const test = require('node:test');

const dbPath = require.resolve('../src/lib/db');
const calls = [];
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    inventoryPool: 'inventory',
    borrowPool: 'borrow',
    async query(pool, sql, params) {
      calls.push({ pool, sql, params });
      if (sql.includes('FROM stock_movements')) return [{ day: '2026-11-30', count: '5', inbound: '4', outbound: null }];
      if (sql.includes('scoped_fines')) return [
        { current: true, status: 'PARTIALLY_PAID', count: '1', amount: '100', outstanding: '40', settled: '60' },
        { current: false, status: 'PAID', count: '1', amount: '50', outstanding: '0', settled: '50' },
      ];
      if (sql.includes('GROUP BY 1, 2')) return [
        { current: true, day: '2026-11-30', total: '3000', returned: '900', overdue: '75' },
        { current: false, day: '2026-11-29', total: '1500', returned: '600', overdue: '20' },
      ];
      return [];
    },
  },
};

const { getBorrowReport, getStockFlowReport } = require('../src/controllers/analytics.controller');
const from = '2026-11-29T17:00:00.000Z';
const to = '2026-11-30T17:00:00.000Z';
const previousFrom = '2026-11-28T17:00:00.000Z';

function call(handler, query, user = null, warehouseScope = new Set(['assigned'])) {
  return new Promise((resolve, reject) => handler({ query, user, warehouseScope }, { json: ({ data }) => resolve(data) }, reject));
}

test('borrow reports count full periods, scoped fines and partial settlement', async () => {
  const report = await call(getBorrowReport, { from, to, previousFrom, warehouseId: 'assigned' }, {
    roles: ['LIBRARIAN'], permissions: ['borrow.read'],
  });
  assert.deepEqual(report.current, { total: 3000, returned: 900, overdue: 75, fineAmount: 100, settledAmount: 60, outstanding: 40 });
  assert.equal(report.previous.total, 1500);
  assert.deepEqual(report.trend, [{ day: '2026-11-30', count: 3000 }]);
  assert.deepEqual(report.fines, [{ status: 'PARTIALLY_PAID', count: 1, amount: 100 }]);
  const loanQuery = calls.find((entry) => entry.sql.includes('GROUP BY 1, 2'));
  assert.deepEqual(loanQuery.params, [new Date(from), new Date(to), new Date(previousFrom), ['assigned']]);
  assert.match(loanQuery.sql, /lt.borrow_date < \$2/);
  assert.equal(calls.find((entry) => entry.sql.includes('scoped_fines')).params[4], false);
});

test('invalid report intervals are rejected and stock flow is returned as daily totals', async () => {
  await assert.rejects(call(getBorrowReport, { from, to: from }), { statusCode: 400 });
  assert.deepEqual(await call(getStockFlowReport, { from, to }), [{ day: '2026-11-30', count: 5, inbound: 4, outbound: 0 }]);
  const stockQuery = calls.find((entry) => entry.sql.includes('FROM stock_movements'));
  assert.deepEqual(stockQuery.params, [new Date(from), new Date(to), ['assigned']]);
  assert.match(stockQuery.sql, /from_location_id IS NULL/);
});
