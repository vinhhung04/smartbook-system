const test = require('node:test');
const assert = require('node:assert/strict');

const {
  QuoteError, normalizeQuoteInput, upsertSupplierQuote, deleteSupplierQuote, listQuotesForVariants,
} = require('../src/services/supplier-quote.service');

const V1 = '11111111-1111-4111-8111-111111111111';
const V2 = '22222222-2222-4222-8222-222222222222';

function fakeDb({ variantExists = true, deleted = 1 } = {}) {
  const calls = {};
  return {
    calls,
    book_variants: { findFirst: async (args) => { calls.variant = args; return variantExists ? { id: V1 } : null; } },
    supplier_variants: {
      upsert: async (args) => {
        calls.upsert = args;
        return { ...args.create, default_cost: args.create.default_cost, updated_at: new Date() };
      },
      deleteMany: async (args) => { calls.deleteMany = args; return { count: deleted }; },
      findMany: async (args) => { calls.findMany = args; return []; },
    },
  };
}

test('quote input: price must be positive, dates and integers validated', () => {
  assert.throws(() => normalizeQuoteInput({ variant_id: V1, unit_cost: 0 }), QuoteError);
  assert.throws(() => normalizeQuoteInput({ variant_id: V1, unit_cost: '' }), QuoteError);
  assert.throws(() => normalizeQuoteInput({ variant_id: 'nope', unit_cost: 1000 }), QuoteError);
  assert.throws(() => normalizeQuoteInput({ variant_id: V1, unit_cost: 1000, valid_from: '2026-13-40' }), QuoteError);
  assert.throws(() => normalizeQuoteInput({ variant_id: V1, unit_cost: 1000, min_order_qty: 0 }), QuoteError);
  const q = normalizeQuoteInput({ variant_id: V1, unit_cost: '42000.456', valid_from: '2026-12-15', lead_time_days: '7', note: '  ok ' });
  assert.equal(q.default_cost, 42000.46);
  assert.equal(q.min_order_qty, 1);
  assert.equal(q.lead_time_days, 7);
  assert.equal(q.valid_from.toISOString().slice(0, 10), '2026-12-15');
  assert.equal(q.note, 'ok');
});

test('supplier writes only its own row: supplier id from the account, never the body', async () => {
  const db = fakeDb();
  const quote = await upsertSupplierQuote(db, 'sup-own', { variant_id: V1, unit_cost: 50000, supplier_id: 'sup-other' });
  assert.deepEqual(db.calls.upsert.where, { supplier_id_variant_id: { supplier_id: 'sup-own', variant_id: V1 } });
  assert.equal(db.calls.upsert.create.supplier_id, 'sup-own');
  assert.equal('supplier_id' in db.calls.upsert.update, false);
  assert.equal(quote.unit_cost, 50000);
});

test('quoting an unknown or inactive book is a 404', async () => {
  await assert.rejects(upsertSupplierQuote(fakeDb({ variantExists: false }), 'sup', { variant_id: V1, unit_cost: 1000 }), (e) => e.statusCode === 404);
});

test('delete is scoped to the supplier, and a missing row (e.g. another supplier\'s) is a 404', async () => {
  const db = fakeDb();
  await deleteSupplierQuote(db, 'sup-own', V1);
  assert.deepEqual(db.calls.deleteMany.where, { supplier_id: 'sup-own', variant_id: V1 });
  await assert.rejects(deleteSupplierQuote(fakeDb({ deleted: 0 }), 'sup-own', V1), (e) => e.statusCode === 404);
});

test('manager comparison: active suppliers only, cheapest first, ids validated', async () => {
  const db = fakeDb();
  assert.deepEqual(await listQuotesForVariants(db, ['']), []);
  await listQuotesForVariants(db, [V1, V2, V1]);
  assert.deepEqual(db.calls.findMany.where, { variant_id: { in: [V1, V2] }, suppliers: { status: 'ACTIVE' } });
  assert.deepEqual(db.calls.findMany.orderBy, [{ variant_id: 'asc' }, { default_cost: 'asc' }]);
  await assert.rejects(listQuotesForVariants(db, ['x']), QuoteError);
});
