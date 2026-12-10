const test = require('node:test');
const assert = require('node:assert/strict');

const { purchasingStopError } = require('../src/services/purchasing-stop.service');
const { loadRequestsForCreate, RfqError } = require('../src/services/rfq.service');

// v1 belongs to a book marked "Ngừng nhập", v2 to an orderable one.
const STOPPED = new Map([['v1', 'Sách đã tuyệt bản']]);
const fakeDb = (extra = {}) => ({
  book_variants: {
    async findMany({ where }) {
      assert.deepEqual(where.books, { purchasing_stopped_at: { not: null } });
      return where.id.in.filter((id) => STOPPED.has(id)).map((id) => ({ books: { title: STOPPED.get(id) } }));
    },
  },
  ...extra,
});

test('purchasingStopError names the stopped titles and lets orderable ones through', async () => {
  assert.equal(await purchasingStopError(fakeDb(), ['v2']), null);
  assert.equal(await purchasingStopError(fakeDb(), [null, undefined]), null);
  assert.equal(await purchasingStopError(fakeDb(), ['v1', 'v2', 'v1']), 'Sách đã ngừng nhập: Sách đã tuyệt bản');
});

test('an RFQ cannot be opened for a stopped book', async () => {
  const request = (id, variant) => ({ id, request_number: id, status: 'APPROVED', purchase_order_id: null, book_variant_id: variant, warehouse_id: 'w1', quantity_requested: 2 });
  const db = (requests) => fakeDb({
    purchase_requests: { findMany: async () => requests },
    rfq_items: { findMany: async () => [] },
  });
  const plan = await loadRequestsForCreate(db([request('pr-2', 'v2')]), { purchase_request_ids: ['pr-2'] });
  assert.equal(plan.items[0].variant_id, 'v2');
  await assert.rejects(
    loadRequestsForCreate(db([request('pr-1', 'v1'), request('pr-2', 'v2')]), { purchase_request_ids: ['pr-1', 'pr-2'] }),
    (e) => e instanceof RfqError && e.statusCode === 409 && /ngừng nhập/.test(e.message),
  );
});
