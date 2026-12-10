const test = require('node:test');
const assert = require('node:assert/strict');

const {
  RfqError, normalizeCreateInput, validateRequestsForRfq, validateAnswer, planAward, quoteNote, getRfqForSupplier,
} = require('../src/services/rfq.service');

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = new Date('2026-12-10T08:00:00Z');
const OPEN = { id: 'rfq-1', rfq_number: 'RFQ-1', status: 'OPEN', response_deadline: new Date('2026-12-13T08:00:00Z') };
const INVITE = { id: 'inv-1', status: 'INVITED' };
const ITEMS = [{ id: 'item-1', variant_id: 'v1', quantity: 5, purchase_request_id: 'pr-1' }, { id: 'item-2', variant_id: 'v2', quantity: 3 }];
const req = (over) => ({ id: 'pr-1', request_number: 'PR-1', status: 'APPROVED', purchase_order_id: null, book_variant_id: 'v1', warehouse_id: 'w1', quantity_requested: 5, ...over });

test('create input: ids, suppliers and a future deadline within 60 days', () => {
  const ok = normalizeCreateInput({ purchase_request_ids: [id(1), id(1)], supplier_ids: [id(2)], response_deadline: '2026-12-13T08:00:00Z' }, NOW);
  assert.deepEqual(ok.purchase_request_ids, [id(1)]);
  assert.throws(() => normalizeCreateInput({ purchase_request_ids: [], supplier_ids: [id(2)], response_deadline: '2026-12-13' }, NOW), RfqError);
  assert.throws(() => normalizeCreateInput({ purchase_request_ids: [id(1)], supplier_ids: ['x'], response_deadline: '2026-12-13' }, NOW), RfqError);
  assert.throws(() => normalizeCreateInput({ purchase_request_ids: [id(1)], supplier_ids: [id(2)], response_deadline: '2026-12-01' }, NOW), RfqError);
  assert.throws(() => normalizeCreateInput({ purchase_request_ids: [id(1)], supplier_ids: [id(2)], response_deadline: '2027-06-01' }, NOW), RfqError);
});

test('only approved, unordered, catalog-linked requests of one warehouse and distinct books', () => {
  const plan = validateRequestsForRfq([req(), req({ id: 'pr-2', book_variant_id: 'v2', quantity_requested: 3 })], ['pr-1', 'pr-2']);
  assert.equal(plan.warehouse_id, 'w1');
  assert.deepEqual(plan.items, [
    { variant_id: 'v1', quantity: 5, purchase_request_id: 'pr-1' },
    { variant_id: 'v2', quantity: 3, purchase_request_id: 'pr-2' },
  ]);
  assert.throws(() => validateRequestsForRfq([req()], ['pr-1', 'pr-x']), (e) => e.statusCode === 404);
  assert.throws(() => validateRequestsForRfq([req({ status: 'PENDING' })], ['pr-1']), RfqError);
  assert.throws(() => validateRequestsForRfq([req({ purchase_order_id: 'po' })], ['pr-1']), RfqError);
  assert.throws(() => validateRequestsForRfq([req({ book_variant_id: null })], ['pr-1']), RfqError);
  assert.throws(() => validateRequestsForRfq([req(), req({ id: 'pr-2', warehouse_id: 'w2', book_variant_id: 'v2' })], ['pr-1', 'pr-2']), RfqError);
  assert.throws(() => validateRequestsForRfq([req(), req({ id: 'pr-2' })], ['pr-1', 'pr-2']), RfqError);
  assert.throws(() => validateRequestsForRfq([req()], ['pr-1'], new Set(['pr-1'])), (e) => e.statusCode === 409);
});

test('supplier answer: invited, open, before the deadline, lines of this RFQ only', () => {
  const lines = validateAnswer(OPEN, INVITE, ITEMS, { lines: [{ rfq_item_id: 'item-1', unit_cost: '89000', available_qty: 5, lead_time_days: 7, valid_until: '2026-12-31' }] }, NOW);
  assert.equal(lines[0].unit_cost, 89000);
  assert.equal(lines[0].valid_until.toISOString().slice(0, 10), '2026-12-31');
  const good = { lines: [{ rfq_item_id: 'item-1', unit_cost: 1, available_qty: 1 }] };
  assert.throws(() => validateAnswer(OPEN, null, ITEMS, good, NOW), (e) => e.statusCode === 404, 'not invited');
  assert.throws(() => validateAnswer({ ...OPEN, status: 'AWARDED' }, INVITE, ITEMS, good, NOW), (e) => e.statusCode === 409);
  assert.throws(() => validateAnswer(OPEN, INVITE, ITEMS, good, new Date('2026-12-14T00:00:00Z')), (e) => e.statusCode === 409, 'late');
  assert.throws(() => validateAnswer(OPEN, INVITE, ITEMS, { lines: [] }, NOW), RfqError);
  assert.throws(() => validateAnswer(OPEN, INVITE, ITEMS, { lines: [{ rfq_item_id: 'other', unit_cost: 1, available_qty: 1 }] }, NOW), RfqError);
  assert.throws(() => validateAnswer(OPEN, INVITE, ITEMS, { lines: [{ rfq_item_id: 'item-1', unit_cost: 0, available_qty: 1 }] }, NOW), RfqError);
  assert.throws(() => validateAnswer(OPEN, INVITE, ITEMS, { lines: [{ rfq_item_id: 'item-1', unit_cost: 1 }] }, NOW), RfqError);
  assert.throws(() => validateAnswer(OPEN, INVITE, ITEMS, { lines: [good.lines[0], good.lines[0]] }, NOW), RfqError);
});

test('award per book: one purchase order per winning supplier, only quoted and active suppliers', () => {
  const quotes = [
    { id: 'q1', rfq_item_id: 'item-1', supplier_id: 'sA', unit_cost: 89000 },
    { id: 'q2', rfq_item_id: 'item-1', supplier_id: 'sB', unit_cost: 94000 },
    { id: 'q3', rfq_item_id: 'item-2', supplier_id: 'sB', unit_cost: 50000 },
  ];
  const active = new Set(['sA', 'sB']);
  const plan = planAward(OPEN, ITEMS, quotes, [{ rfq_item_id: 'item-1', supplier_id: 'sA' }, { rfq_item_id: 'item-2', supplier_id: 'sB' }], active);
  assert.deepEqual(plan.map((g) => [g.supplier_id, g.lines.map((l) => l.quote.id)]), [['sA', ['q1']], ['sB', ['q3']]]);
  const single = planAward(OPEN, ITEMS, quotes, [{ rfq_item_id: 'item-1', supplier_id: 'sB' }], active);
  assert.equal(single.length, 1, 'a line left out is simply not ordered');
  assert.throws(() => planAward(OPEN, ITEMS, quotes, [], active), RfqError);
  assert.throws(() => planAward(OPEN, ITEMS, quotes, [{ rfq_item_id: 'item-2', supplier_id: 'sA' }], active), RfqError, 'no quote');
  assert.throws(() => planAward(OPEN, ITEMS, quotes, [{ rfq_item_id: 'item-1', supplier_id: 'sA' }, { rfq_item_id: 'item-1', supplier_id: 'sB' }], active), RfqError);
  assert.throws(() => planAward(OPEN, ITEMS, quotes, [{ rfq_item_id: 'item-1', supplier_id: 'sA' }], new Set(['sB'])), RfqError, 'inactive');
  assert.throws(() => planAward({ ...OPEN, status: 'AWARDED' }, ITEMS, quotes, [{ rfq_item_id: 'item-1', supplier_id: 'sA' }], active), (e) => e.statusCode === 409);
});

test('the awarded quote is kept on the purchase order line', () => {
  assert.equal(quoteNote('RFQ-1', { unit_cost: 89000, lead_time_days: 7, available_qty: 5 }), 'Giá báo RFQ-1: 89.000 đ, giao 7 ngày, cung cấp được 5 cuốn');
});

test('supplier view is sealed: quotes are read with the supplier filter, uninvited is a 404', async () => {
  let quoteWhere;
  const db = {
    rfq_suppliers: { findUnique: async ({ where }) => (where.rfq_id_supplier_id.supplier_id === 'sA' ? { status: 'RESPONDED' } : null) },
    rfqs: { findUnique: async ({ select }) => { quoteWhere = select.rfq_items.select.rfq_quotes.where; return { id: 'rfq-1', rfq_items: [] }; } },
  };
  await getRfqForSupplier(db, 'rfq-1', 'sA');
  assert.deepEqual(quoteWhere, { supplier_id: 'sA' });
  await assert.rejects(getRfqForSupplier(db, 'rfq-1', 'sB'), (e) => e.statusCode === 404);
});
