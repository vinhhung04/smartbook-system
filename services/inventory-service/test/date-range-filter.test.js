const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDateRange } = require('../src/utils/validation');

test('list date filter: from inclusive, to exclusive, absent means no filter', () => {
  assert.deepEqual(parseDateRange({}), { date: undefined });
  assert.deepEqual(parseDateRange({ from: '', to: '' }), { date: undefined });
  const { date } = parseDateRange({ from: '2026-12-01T00:00:00.000Z', to: '2026-12-02T00:00:00.000Z' });
  assert.equal(date.gte.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(date.lt.toISOString(), '2026-12-02T00:00:00.000Z');
});

test('list date filter: a non-date or reversed range is refused', () => {
  assert.equal(parseDateRange({ from: 'yesterday' }), null);
  assert.equal(parseDateRange({ from: '2026-12-02', to: '2026-12-01' }), null);
  assert.equal(parseDateRange({ from: '2026-12-01', to: '2026-12-01' }), null);
});
