const assert = require('node:assert/strict');
const test = require('node:test');

const rows = [{ id: 'warehouse-a', code: 'A', name: 'Kho A' }];
const queries = [];
const dbPath = require.resolve('../src/lib/db');
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    inventoryPool: 'inventory',
    async query(pool, sql, params) {
      queries.push({ pool, sql, params });
      return rows;
    },
  },
};

const { getWarehouseOptions } = require('../src/controllers/analytics.controller');

test('warehouse options pass the read scope to the database, including an empty scope', async () => {
  for (const [scope, expected] of [
    [new Set(['warehouse-a']), ['warehouse-a']],
    [new Set(), []],
    [null, null],
  ]) {
    const data = await new Promise((resolve, reject) => {
      getWarehouseOptions({ warehouseScope: scope }, { json: resolve }, reject);
    });
    assert.deepEqual(data, { data: rows });
    const query = queries.at(-1);
    assert.equal(query.pool, 'inventory');
    assert.match(query.sql, /SELECT id::text AS id, code, name/);
    assert.match(query.sql, /WHERE \(\$1::uuid\[\] IS NULL OR id = ANY\(\$1::uuid\[\]\)\)/);
    assert.deepEqual(query.params, [expected]);
  }
});
