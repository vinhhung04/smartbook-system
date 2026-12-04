const test = require('node:test');
const assert = require('node:assert/strict');

const {
  claimApprovedOrderForDispatch,
  emailPurchaseOrderDispatch,
} = require('../src/services/purchase-order-dispatch.service');

test('claims an approved purchase order with one conditional database update', async () => {
  const calls = [];
  const tx = {
    purchase_orders: {
      updateMany: async (args) => {
        calls.push(args);
        return { count: 1 };
      },
    },
  };

  const claimed = await claimApprovedOrderForDispatch(tx, 'po-1', new Date('2026-08-15T00:00:00Z'));

  assert.equal(claimed, true);
  assert.deepEqual(calls, [{
    where: { id: 'po-1', status: 'APPROVED' },
    data: {
      status: 'SENT_TO_SUPPLIER',
      updated_at: new Date('2026-08-15T00:00:00Z'),
    },
  }]);
});

test('reports a conflict when another transaction already claimed the purchase order', async () => {
  const tx = {
    purchase_orders: {
      updateMany: async () => ({ count: 0 }),
    },
  };

  const claimed = await claimApprovedOrderForDispatch(tx, 'po-1', new Date());

  assert.equal(claimed, false);
});

function fakeDb() {
  const updates = [];
  return { updates, supplier_order_dispatches: { update: async (args) => { updates.push(args); return { id: args.where.id, ...args.data }; } } };
}
const basePo = { po_number: 'PO-1', procurement_flow: 'LEGACY', expected_date: '2026-12-10', purchase_order_items: [{}, {}] };
const baseDispatch = { id: 'd-1', channel: 'EMAIL', sent_to_email: 'ncc@example.invalid', expires_at: '2026-12-31T00:00:00Z', payload: { portal_token: 'tok', supplier_name: 'NCC <A>' } };

test('emails the token portal link and keeps the dispatch SENT when SMTP accepts', async () => {
  const db = fakeDb();
  const mails = [];
  const row = await emailPurchaseOrderDispatch(db, { po: basePo, dispatch: baseDispatch, webBaseUrl: 'https://app.test/', sendMail: async (m) => { mails.push(m); return { ok: true, messageId: '<m1>' }; } });
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'ncc@example.invalid');
  assert.match(mails[0].subject, /PO-1/);
  assert.match(mails[0].text, /https:\/\/app\.test\/supplier\/portal\/tok/);
  assert.match(mails[0].html, /NCC &lt;A&gt;/);
  assert.equal(row.status, 'SENT');
  assert.equal(row.payload.email_message_id, '<m1>');
  assert.equal(row.payload.portal_token, 'tok');
});

test('invoice-first PO points at the supplier account, not the token link', async () => {
  const mails = [];
  await emailPurchaseOrderDispatch(fakeDb(), { po: { ...basePo, procurement_flow: 'INVOICE_FIRST' }, dispatch: baseDispatch, webBaseUrl: 'https://app.test', sendMail: async (m) => { mails.push(m); return { ok: true }; } });
  assert.match(mails[0].text, /https:\/\/app\.test\/supplier$/m);
  assert.doesNotMatch(mails[0].text, /portal\/tok/);
});

test('marks the dispatch FAILED with the reason when SMTP fails or there is no email', async () => {
  const db = fakeDb();
  const failed = await emailPurchaseOrderDispatch(db, { po: basePo, dispatch: baseDispatch, webBaseUrl: 'x', sendMail: async () => ({ ok: false, error: 'SMTP down' }) });
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.payload.email_error, 'SMTP down');
  let called = false;
  const noEmail = await emailPurchaseOrderDispatch(fakeDb(), { po: basePo, dispatch: { ...baseDispatch, sent_to_email: null }, webBaseUrl: 'x', sendMail: async () => { called = true; return { ok: true }; } });
  assert.equal(called, false);
  assert.equal(noEmail.status, 'FAILED');
});

test('leaves non-email dispatches untouched', async () => {
  const db = fakeDb();
  const d = { ...baseDispatch, channel: 'MOCK' };
  assert.equal(await emailPurchaseOrderDispatch(db, { po: basePo, dispatch: d, sendMail: async () => { throw new Error('no'); } }), d);
  assert.equal(db.updates.length, 0);
});
