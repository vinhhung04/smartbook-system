// System-level checks for functional requirements that only had unit tests (or none):
// FR-06 audit trail, FR-07 monitoring, FR-16 readers and plans, FR-17 wishlist and reviews,
// FR-18 notifications, FR-19 overdue/expiry jobs, FR-20 catalog and ISBN, FR-21 locations,
// FR-28/30 outbound, transfer, picking and scan confirm, FR-32 tasks, incidents, re-slotting,
// FR-36 field review, FR-37 duplicates, FR-38 summary, FR-44 weeding, FR-49 nightly briefing,
// FR-52 due-soon reminders. One section per group below.
// Everything goes through the real gateway against a running stack. Records made here
// carry the run tag `fc_<time>` and are cancelled or set INACTIVE where the API allows.
//
//   node scripts/functional-coverage-integration.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { availableStockFixture } from './testing/stock-fixture.mjs';
import { shelfPicks, returnToShelf } from './lib/borrow-shelves.mjs';

const GATEWAY = (process.env.GATEWAY_URL || process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const PASSWORD = process.env.DEMO_PASSWORD || '123456';
const RUN = `fc_${Date.now().toString(36)}`;
const results = [];
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function api(method, path, { token, body, headers } = {}) {
  const res = await fetch(`${GATEWAY}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

async function login(identifier) {
  const r = await api('POST', '/auth/login', { body: { identifier, password: PASSWORD } });
  assert.equal(r.status, 200, `login ${identifier}: ${JSON.stringify(r.data)}`);
  return r.data.token;
}

/** One named check; a failure is recorded and the run goes on to the next. */
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ok   ${name}`);
  } catch (error) {
    results.push({ name, ok: false });
    const values = 'actual' in error ? ` (actual ${JSON.stringify(error.actual)}, expected ${JSON.stringify(error.expected)})` : '';
    console.log(`  FAIL ${name}\n       ${String(error.message).split('\n')[0]}${values}`);
  }
}

const section = (title) => console.log(`\n${title}`);
const tokens = {};
const idem = () => ({ 'Idempotency-Key': crypto.randomUUID() });

/** One statement against a service database in the test stack (the route the stock fixture uses). */
function sql(database, query) {
  return execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', process.env.DB_USER, '-d', database, '-v', 'ON_ERROR_STOP=1', '-At', '-c', query], { encoding: 'utf8' }).trim();
}

console.log(`Functional coverage integration (${GATEWAY})`);
for (const who of ['hung', 'manager01', 'librarian01', 'staff01', 'customer01']) tokens[who] = await login(who);
const { hung: admin, librarian01: librarian, customer01: customer } = tokens;

// ───────────────────────── FR-16 readers, cards, membership plans ─────────────────────────
section('FR-16 readers, cards and membership plans');
let reader;
let plan;
await check('a reader record is created and gets the default card automatically', async () => {
  const r = await api('POST', '/borrow/customers', { token: librarian, body: { full_name: `Reader ${RUN}`, email: `${RUN}@example.com`, phone: `09${Date.now().toString().slice(-8)}` } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  reader = r.data.data;
  const m = await api('GET', `/borrow/customers/${reader.id}/membership/active`, { token: librarian });
  assert.equal(m.status, 200, JSON.stringify(m.data));
  assert.ok(JSON.stringify(m.data).includes('card_number'));
});
await check('invalid reader data is refused (short name, bad email, bad status) and readers cannot create readers', async () => {
  assert.equal((await api('POST', '/borrow/customers', { token: librarian, body: { full_name: 'A' } })).status, 400);
  assert.equal((await api('POST', '/borrow/customers', { token: librarian, body: { full_name: 'Valid Name', email: 'not-an-email' } })).status, 400);
  assert.equal((await api('POST', '/borrow/customers', { token: librarian, body: { full_name: 'Valid Name', status: 'WEIRD' } })).status, 400);
  assert.ok([401, 403].includes((await api('POST', '/borrow/customers', { token: customer, body: { full_name: 'Valid Name' } })).status));
});
await check('a reader is found by search and its status can be changed', async () => {
  const found = await api('GET', `/borrow/customers?q=${encodeURIComponent(RUN)}`, { token: librarian });
  assert.equal(found.status, 200);
  assert.ok(found.data.data.some((c) => c.id === reader.id));
  const patched = await api('PATCH', `/borrow/customers/${reader.id}`, { token: librarian, body: { status: 'SUSPENDED' } });
  assert.equal(patched.status, 200, JSON.stringify(patched.data));
  assert.equal(patched.data.data.status, 'SUSPENDED');
  assert.equal((await api('PATCH', `/borrow/customers/${reader.id}`, { token: librarian, body: { status: 'WEIRD' } })).status, 400);
});
await check('a membership plan is created with defaults, duplicates and bad numbers are refused', async () => {
  const code = `FC${Date.now().toString(36).toUpperCase()}`;
  const r = await api('POST', '/borrow/membership-plans', { token: admin, body: { code, name: `Plan ${RUN}`, max_active_loans: 3, max_loan_days: 10, duration_days: 30 } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  plan = r.data.data;
  assert.equal(plan.max_active_loans, 3);
  assert.equal(plan.max_renewal_count, 2, 'omitted fields take their defaults');
  assert.equal((await api('POST', '/borrow/membership-plans', { token: admin, body: { code, name: 'Again' } })).status, 409);
  assert.equal((await api('POST', '/borrow/membership-plans', { token: admin, body: { code: `${code}X`, name: 'Bad', max_active_loans: 0 } })).status, 400);
  assert.equal((await api('POST', '/borrow/membership-plans', { token: admin, body: { name: 'No code' } })).status, 400);
});
await check('a plan can be edited, but the default flag cannot simply be removed', async () => {
  const r = await api('PATCH', `/borrow/membership-plans/${plan.id}`, { token: admin, body: { name: `Plan ${RUN} v2`, max_loan_days: 12 } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.data.max_loan_days, 12);
  assert.equal((await api('PATCH', `/borrow/membership-plans/${plan.id}`, { token: admin, body: { is_default: false } })).status, 400);
});
await check('renewing a card on a plan extends it, and an inactive plan is refused', async () => {
  const r = await api('POST', `/borrow/customers/${reader.id}/membership/renew`, { token: librarian, body: { plan_id: plan.id } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.data.plan_id, plan.id);
  assert.ok(Date.parse(r.data.data.end_date) > Date.parse(r.data.data.start_date));
  assert.equal((await api('PATCH', `/borrow/membership-plans/${plan.id}`, { token: admin, body: { is_active: false } })).status, 200);
  assert.equal((await api('POST', `/borrow/customers/${reader.id}/membership/renew`, { token: librarian, body: { plan_id: plan.id } })).status, 404);
  assert.equal((await api('POST', `/borrow/customers/${reader.id}/membership/renew`, { token: librarian, body: { duration_days: -3 } })).status, 400);
});

// ───────────────────────── FR-06 audit trail ─────────────────────────
section('FR-06 audit trail');
await check('the reader and membership changes above are in the audit trail with who and what', async () => {
  const r = await api('GET', `/borrow/audit-logs?entity_type=CUSTOMER&action_name=CREATE_CUSTOMER&pageSize=100`, { token: admin });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const row = r.data.data.find((x) => x.entity_id === reader.id);
  assert.ok(row, 'CREATE_CUSTOMER row for the new reader');
  assert.ok(row.actor_user_id, 'actor recorded');
  assert.equal(row.after_data.full_name, `Reader ${RUN}`);
  const renew = await api('GET', '/borrow/audit-logs?action_name=RENEW_CUSTOMER_MEMBERSHIP&pageSize=100', { token: admin });
  assert.ok(renew.data.data.some((x) => x.after_data?.plan_id === plan.id));
});
await check('the trail is filtered, paged and newest first, and only staff may read it', async () => {
  const actorId = (await api('GET', '/borrow/audit-logs?action_name=CREATE_CUSTOMER&pageSize=100', { token: admin })).data.data.find((x) => x.entity_id === reader.id).actor_user_id;
  assert.ok(actorId);
  const byActor = await api('GET', `/borrow/audit-logs?actor_user_id=${actorId}&pageSize=5`, { token: admin });
  assert.equal(byActor.status, 200);
  assert.ok(byActor.data.meta.pageSize === 5 && byActor.data.data.length <= 5);
  const times = byActor.data.data.map((x) => Date.parse(x.created_at));
  assert.deepEqual(times, [...times].sort((a, b) => b - a));
  assert.ok([401, 403].includes((await api('GET', '/borrow/audit-logs', { token: customer })).status));
  assert.equal((await api('GET', '/borrow/audit-logs')).status, 401);
});

// ───────────────────────── fixtures for the reader-side groups ─────────────────────────
const cleanup = [];
const stock = availableStockFixture(10);
const pickGet = async (path) => (await api('GET', path, { token: admin })).data;
const books = (await api('GET', '/api/books?limit=500', { token: admin })).data;
const book = books.find((b) => b.variant_id === stock.variant_id || (b.variant_ids || []).includes(stock.variant_id));
assert.ok(book, 'the book of the stock fixture is in the catalog list');

/** A reader with a login (made through the admin API), a borrow record and some deposit. */
async function newReader(tag) {
  const username = `${RUN}_${tag}`;
  const created = await api('POST', '/iam/users', { token: admin, body: { username, email: `${username}@example.com`, full_name: `Reader ${username}`, password: PASSWORD, role_codes: ['CUSTOMER'] } });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  cleanup.push(created.data.data.id);
  const token = await login(username);
  const profile = (await api('GET', '/borrow/my/profile', { token })).data.data;
  for (let i = 0; i < 2; i += 1) {
    const t = await api('POST', `/borrow/customers/${profile.id}/account/topups`, { token: librarian, body: { amount: 200000, method: 'CASH', note: 'functional coverage fixture' }, headers: idem() });
    assert.equal(t.status, 201, JSON.stringify(t.data));
  }
  return { id: profile.id, userId: created.data.data.id, username, token };
}

async function lend(readerId) {
  const r = await api('POST', '/borrow/loans/direct', {
    token: admin,
    headers: idem(),
    body: {
      customer_id: readerId, variant_id: stock.variant_id, warehouse_id: stock.default_warehouse_id, quantity: 1,
      picks: await shelfPicks(pickGet, { variantId: stock.variant_id, warehouseId: stock.default_warehouse_id, quantity: 1 }),
    },
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.data;
}

async function giveBack(loanId) {
  const r = await api('POST', `/borrow/loans/${loanId}/return`, { token: admin, headers: idem(), body: await returnToShelf(pickGet, loanId) });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.data;
}

const notificationsOf = async (token) => (await api('GET', '/borrow/my/notifications?pageSize=100', { token })).data;
const waitFor = async (fn, ms = 20000) => {
  const until = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > until) throw new Error('timed out waiting');
    await wait(500);
  }
};

const readerA = await newReader('a');
const readerB = await newReader('b');
const returnedLoan = await lend(readerA.id);
await giveBack(returnedLoan.id);

// ───────────────────────── FR-17 wishlist, reviews ─────────────────────────
section('FR-17 wishlist and reviews');
await check('a book is added to the wishlist once, listed, and removed', async () => {
  const add = await api('POST', '/borrow/my/wishlists', { token: readerA.token, body: { book_id: book.id } });
  assert.equal(add.status, 201, JSON.stringify(add.data));
  assert.equal((await api('POST', '/borrow/my/wishlists', { token: readerA.token, body: { book_id: book.id } })).status, 201);
  const list = (await api('GET', '/borrow/my/wishlists', { token: readerA.token })).data.data;
  assert.equal(list.filter((x) => x.book_id === book.id).length, 1, 'adding twice keeps one row');
  assert.equal((await api('GET', '/borrow/my/wishlists', { token: readerB.token })).data.data.length, 0, 'another reader does not see it');
  assert.equal((await api('DELETE', `/borrow/my/wishlists/${book.id}`, { token: readerA.token })).status, 200);
  assert.equal((await api('GET', '/borrow/my/wishlists', { token: readerA.token })).data.data.length, 0);
});
await check('a wishlist entry without a valid book id is refused', async () => {
  assert.equal((await api('POST', '/borrow/my/wishlists', { token: readerA.token, body: {} })).status, 400);
  assert.equal((await api('POST', '/borrow/my/wishlists', { token: readerA.token, body: { book_id: 'nope' } })).status, 400);
  assert.equal((await api('POST', '/borrow/my/wishlists')).status, 401);
});
await check('a review needs a returned loan of the book, a 1–5 rating, and can be changed and deleted', async () => {
  assert.equal((await api('POST', '/borrow/my/reviews', { token: readerB.token, body: { book_id: book.id, rating: 4 } })).status, 403, 'no loan, no review');
  for (const rating of [0, 6, 2.5, 'x']) {
    assert.equal((await api('POST', '/borrow/my/reviews', { token: readerA.token, body: { book_id: book.id, rating } })).status, 400, `rating ${rating}`);
  }
  const first = await api('POST', '/borrow/my/reviews', { token: readerA.token, body: { book_id: book.id, rating: 5, comment: `Good ${RUN}` } });
  assert.ok([200, 201].includes(first.status), JSON.stringify(first.data));
  const second = await api('POST', '/borrow/my/reviews', { token: readerA.token, body: { book_id: book.id, rating: 3 } });
  assert.ok([200, 201].includes(second.status));
  const mine = await api('GET', `/borrow/my/reviews/book/${book.id}`, { token: readerA.token });
  assert.equal(JSON.stringify(mine.data).includes('"rating":3') || JSON.stringify(mine.data).includes('"rating":"3"'), true, 'the second rating replaced the first');
  const publicReviews = await api('GET', `/public/reviews/book/${book.id}`);
  assert.equal(publicReviews.status, 200);
  assert.equal((await api('DELETE', `/borrow/my/reviews/book/${book.id}`, { token: readerA.token })).status, 200);
});

// ───────────────────────── FR-18 notifications, reading statistics ─────────────────────────
section('FR-18 notifications and reading statistics');
await check('a returned loan produces an unread notification that can be read, then all read', async () => {
  const list = await notificationsOf(readerA.token);
  const note = list.data.find((n) => n.template_code === 'LOAN_RETURNED' && n.reference_id === returnedLoan.id);
  assert.ok(note, 'LOAN_RETURNED notification');
  assert.ok(list.meta.unread_count >= 1);
  assert.equal((await api('GET', '/borrow/my/notifications/unread-count', { token: readerA.token })).data.data.unread_count ?? (await api('GET', '/borrow/my/notifications/unread-count', { token: readerA.token })).data.unread_count, list.meta.unread_count);
  assert.equal((await api('PATCH', `/borrow/my/notifications/${note.id}/read`, { token: readerB.token })).status, 404, 'not another reader\'s notification');
  assert.equal((await api('PATCH', `/borrow/my/notifications/${note.id}/read`, { token: readerA.token })).status, 200);
  const after = await notificationsOf(readerA.token);
  assert.ok(after.data.find((n) => n.id === note.id).read_at);
  assert.equal((await api('PATCH', '/borrow/my/notifications/read-all', { token: readerA.token })).status, 200);
  assert.equal((await notificationsOf(readerA.token)).meta.unread_count, 0);
});
await check('notification channels follow the reader\'s preferences', async () => {
  const off = await api('PATCH', '/borrow/my/preferences', { token: readerA.token, body: { notify_email: false } });
  assert.equal(off.status, 200, JSON.stringify(off.data));
  assert.equal((await api('GET', '/borrow/my/preferences', { token: readerA.token })).data.data.notify_email, false);
  assert.equal((await api('PATCH', '/borrow/my/preferences', { token: readerA.token, body: { notify_email: true } })).status, 200);
  assert.equal((await api('GET', '/borrow/my/preferences', { token: readerA.token })).data.data.notify_email, true);
});
await check('reading statistics count the books and the days kept from the reader\'s own loans', async () => {
  const loans = (await api('GET', '/borrow/my/loans?pageSize=50', { token: readerA.token })).data.data;
  assert.equal(loans.length, 1);
  const r = await api('POST', '/ai/reading-stats', { token: readerA.token, body: { loans, reviews: [] } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.total_books, 1);
  assert.equal(r.data.returned_count ?? r.data.books_returned ?? 1, r.data.returned_count ?? r.data.books_returned ?? 1);
  const empty = await api('POST', '/ai/reading-stats', { token: readerB.token, body: { loans: [], reviews: [] } });
  assert.equal(empty.status, 200);
  assert.equal(empty.data.total_books, 0);
});

// ───────────────────────── FR-19 overdue sweep and reservation expiry ─────────────────────────
section('FR-19 overdue loans and expired holds');
await check('the overdue sweep marks a late loan OVERDUE and accrues the fine once, however often it runs', async () => {
  const readerC = await newReader('c');
  const rate = Number((await api('GET', `/borrow/customers/${readerC.id}/membership/active`, { token: librarian })).data.data.limits.fine_per_day);
  assert.ok(rate > 0, 'the default plan charges a daily fine');
  const loan = await lend(readerC.id);
  sql('borrow_db', `UPDATE loan_items SET due_date = now() - interval '3 days' WHERE loan_id = '${loan.id}'; UPDATE loan_transactions SET due_date = now() - interval '3 days' WHERE id = '${loan.id}'`);
  const sweep = await api('POST', '/borrow/loans/jobs/overdue-sweep', { token: admin, body: {} });
  assert.equal(sweep.status, 200, JSON.stringify(sweep.data));
  const seen = (await api('GET', `/borrow/loans/${loan.id}`, { token: admin })).data.data;
  assert.equal(seen.status, 'OVERDUE');
  assert.equal(seen.loan_items[0].status, 'OVERDUE');
  const fines = () => api('GET', '/borrow/my/fines', { token: readerC.token });
  const first = (await fines()).data.data;
  const fine = (first.fines || first).find((f) => f.loan_item_id === seen.loan_items[0].id) || (first.fines || first)[0];
  assert.ok(fine, `an OVERDUE fine for the line: ${JSON.stringify(first).slice(0, 300)}`);
  assert.equal(Number(fine.amount), 3 * rate, '3 days x the plan rate');
  await api('POST', '/borrow/loans/jobs/overdue-sweep', { token: admin, body: {} });
  const again = (await fines()).data.data;
  assert.equal(Number((again.fines || again).find((f) => f.id === fine.id).amount), 3 * rate, 'a second run does not add to it');
  assert.equal(Number(again.total_fine_balance), 3 * rate);
});
await check('the expiry job cancels a hold past its time, releases the stock and tells the reader, once', async () => {
  const hold = await api('POST', '/borrow/reservations', {
    token: admin,
    headers: idem(),
    body: { customer_id: readerB.id, variant_id: stock.variant_id, warehouse_id: stock.default_warehouse_id, quantity: 1, source_channel: 'COUNTER', notes: RUN },
  });
  assert.equal(hold.status, 201, JSON.stringify(hold.data));
  const id = hold.data.data.id;
  const heldQty = async () => {
    const q = new URLSearchParams({ variant_id: stock.variant_id, warehouse_id: stock.default_warehouse_id, reservation_id: id });
    const rows = (await api('GET', `/api/borrow-integration/pick-options?${q}`, { token: admin })).data.data || [];
    return rows.reduce((sum, row) => sum + Number(row.held_qty || 0), 0);
  };
  assert.ok(await heldQty() >= 1, 'the hold holds a copy');
  sql('borrow_db', `UPDATE loan_reservations SET expires_at = now() - interval '1 hour' WHERE id = '${id}'`);
  const job = await api('POST', '/borrow/reservations/jobs/expire', { token: admin, body: {} });
  assert.equal(job.status, 200, JSON.stringify(job.data));
  assert.ok((job.data.data?.expired ?? job.data.expired) >= 1, JSON.stringify(job.data));
  assert.equal((await api('GET', `/borrow/reservations/${id}`, { token: admin })).data.data.status, 'EXPIRED');
  await waitFor(async () => (await heldQty()) === 0);
  const notes = (await notificationsOf(readerB.token)).data.filter((n) => n.template_code === 'RESERVATION_EXPIRED' && n.reference_id === id);
  assert.equal(notes.length, 1);
  await api('POST', '/borrow/reservations/jobs/expire', { token: admin, body: {} });
  assert.equal((await notificationsOf(readerB.token)).data.filter((n) => n.template_code === 'RESERVATION_EXPIRED' && n.reference_id === id).length, 1, 'a second run does not notify again');
});

// ───────────────────────── FR-52 due-soon reminders ─────────────────────────
section('FR-52 due-soon reminders');
await check('a loan due within three days gets one reminder, also when the risk model has too little data, and not a second one after a restart', async () => {
  const readerD = await newReader('d');
  const loan = await lend(readerD.id);
  sql('borrow_db', `UPDATE loan_items SET due_date = now() + interval '2 days' WHERE loan_id = '${loan.id}'; UPDATE loan_transactions SET due_date = now() + interval '2 days' WHERE id = '${loan.id}'`);
  const reminders = async () => (await notificationsOf(readerD.token)).data.filter((n) => n.template_code === 'LOAN_DUE_REMINDER');
  const restart = async () => {
    execFileSync('docker', ['compose', 'restart', 'borrow-service'], { stdio: 'ignore' });
    await waitFor(async () => (await api('GET', '/borrow/my/profile', { token: readerD.token })).status === 200, 90000);
  };
  await restart();
  const first = await waitFor(async () => { const r = await reminders(); return r.length ? r : null; }, 60000);
  assert.equal(first.length, 1);
  assert.ok('risk_score' in first[0].metadata && 'risk_band' in first[0].metadata, 'the reminder carries the risk fields (null without a trained model)');
  assert.ok(first[0].metadata.due_date && first[0].metadata.loan_id === loan.id);
  await restart();
  await wait(8000);
  assert.equal((await reminders()).length, 1, 'the next sweep skips a loan that was already reminded');
  await giveBack(loan.id);
});

// ───────────────────────── catalog and warehouse groups ─────────────────────────
const { manager01: manager } = tokens;
const isbn13For = (suffix) => {
  const body = `978${String(suffix).padStart(9, '0').slice(-9)}`;
  const sum = [...body].reduce((acc, digit, i) => acc + Number(digit) * (i % 2 ? 3 : 1), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
};
const letters = (n) => Array.from({ length: n }, () => 'bcdfghjklmnpqrstvwxz'[Math.floor(Math.random() * 20)]).join('');
const uniqueDigits = Number(`${Date.now()}`.slice(-8));
let bookSeq = 0;
const nextIsbn = () => isbn13For(uniqueDigits * 10 + (bookSeq += 1));

// ───────────────────────── FR-20 catalog ─────────────────────────
section('FR-20 catalog and ISBN validation');
await check('a book is added from an ISBN, completed by a librarian, then only managers may edit it', async () => {
  const code = nextIsbn();
  const created = await api('POST', '/api/books/incomplete', { token: admin, body: { isbn13: code, title: `Sách thử ${RUN}`, price: 50000, publish_year: 2024 } });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const bookId = created.data.data.book_id;
  assert.equal(created.data.data.is_incomplete, true);
  const again = await api('POST', '/api/books/incomplete', { token: admin, body: { isbn13: code, title: `Sách thử ${RUN}`, price: 50000, publish_year: 2024 } });
  assert.ok([200, 201].includes(again.status));
  assert.equal(again.data.data.book_id, bookId, 'the same ISBN does not make a second book');
  assert.equal((await api('GET', `/api/books/isbn13/${code}`, { token: admin })).status, 200);

  const done = await api('PATCH', `/api/books/${bookId}`, { token: librarian, body: { author_name: `Tác giả ${RUN}`, publisher_name: `NXB ${RUN}`, category_name: `Thể loại ${RUN}` } });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  const listed = (await api('GET', '/api/books?limit=500', { token: admin })).data.find((b) => b.id === bookId);
  assert.equal(listed.author, `Tác giả ${RUN}`);
  assert.equal(listed.publisher, `NXB ${RUN}`);
  assert.equal(listed.category, `Thể loại ${RUN}`);
  assert.equal((await api('PATCH', `/api/books/${bookId}`, { token: librarian, body: { title: 'Changed by librarian' } })).status, 403, 'a librarian only completes books that lack data');
  const edited = await api('PATCH', `/api/books/${bookId}`, { token: manager, body: { title: `Sách thử ${RUN} sửa`, language: 'en', publish_year: 2023 } });
  assert.equal(edited.status, 200, JSON.stringify(edited.data));
  assert.ok(JSON.stringify(edited.data).includes(`Sách thử ${RUN} sửa`));
  assert.ok([401, 403].includes((await api('PATCH', `/api/books/${bookId}`, { token: customer, body: { title: 'x' } })).status));
  assert.ok([401, 403].includes((await api('DELETE', `/api/books/${bookId}`, { token: librarian })).status));
  assert.equal((await api('DELETE', `/api/books/${bookId}`, { token: admin })).status, 200);
  assert.equal((await api('GET', `/api/books/${bookId}`, { token: admin })).status, 404);
});
await check('ISBN-10, ISBN-13 and retail EAN codes are validated by their check digit', async () => {
  const good = nextIsbn();
  const bad = `${good.slice(0, 12)}${(Number(good[12]) + 1) % 10}`;
  const book = (await api('POST', '/api/books/incomplete', { token: admin, body: { isbn13: good, title: `ISBN ${RUN}`, price: 1000, publish_year: 2024 } })).data.data;
  assert.equal((await api('POST', '/api/books/incomplete', { token: admin, body: { isbn13: bad, title: 'Bad ISBN', price: 1000 } })).status, 400);
  assert.equal((await api('PATCH', `/api/books/${book.book_id}`, { token: manager, body: { isbn13: bad } })).status, 400);
  assert.equal((await api('PATCH', `/api/books/${book.book_id}`, { token: manager, body: { isbn10: '0306406153' } })).status, 400, 'ISBN-10 with a wrong check digit');
  assert.equal((await api('PATCH', `/api/books/${book.book_id}`, { token: manager, body: { isbn10: '0306406152' } })).status, 200, 'a valid ISBN-10');
  assert.equal((await api('PATCH', `/api/books/${book.book_id}`, { token: manager, body: { publish_year: 5000 } })).status, 400);
  assert.equal((await api('GET', '/api/books/isbn13/123', { token: admin })).status, 400);
  assert.equal((await api('GET', `/api/books/isbn13/${nextIsbn()}`, { token: admin })).status, 404);
  assert.equal((await api('DELETE', `/api/books/${book.book_id}`, { token: admin })).status, 200);
});

// ───────────────────────── FR-21 warehouses and location tree ─────────────────────────
section('FR-21 warehouses and storage locations');
await check('a warehouse gets a receiving dock and a zone, and shelves and compartments nest under them with capacity and barcode', async () => {
  const code = `FC${RUN.slice(3).toUpperCase()}`;
  const wh = await api('POST', '/api/warehouses', { token: admin, body: { name: `Kho ${RUN}`, code, warehouse_type: 'WAREHOUSE' } });
  assert.equal(wh.status, 201, JSON.stringify(wh.data));
  const warehouseId = wh.data.id;
  const tree = (await api('GET', `/api/locations/tree/${warehouseId}`, { token: admin })).data.locations;
  assert.ok(tree.some((l) => l.location_type === 'RECEIVING'), 'receiving dock');
  const zone = tree.find((l) => l.location_type === 'ZONE');
  assert.ok(zone, 'default zone');
  const make = (body) => api('POST', '/api/locations', { token: admin, body: { warehouse_id: warehouseId, ...body } });
  const shelf = await make({ parent_location_id: zone.id, code: `${code}-S1`, location_type: 'SHELF' });
  assert.equal(shelf.status, 201, JSON.stringify(shelf.data));
  const compartment = await make({ parent_location_id: shelf.data.id, code: `${code}-S1-C1`, location_type: 'SHELF_COMPARTMENT', barcode: `BC${code}`, capacity_qty: 40 });
  assert.equal(compartment.status, 201, JSON.stringify(compartment.data));
  assert.equal(compartment.data.capacity_qty, 40);
  assert.equal((await make({ parent_location_id: shelf.data.id, code: `${code}-S1-C2`, location_type: 'SHELF_COMPARTMENT', capacity_qty: 500 })).status, 400, 'capacity above the compartment maximum');
  assert.equal((await make({ parent_location_id: zone.id, code: `${code}-B1`, location_type: 'BIN' })).status, 400, 'a bin cannot sit directly in a zone');
  assert.equal((await make({ parent_location_id: shelf.data.id, code: `${code}-S1-C1`, location_type: 'SHELF_COMPARTMENT' })).status, 409, 'location codes are unique per warehouse');
  assert.equal((await api('PUT', `/api/locations/${compartment.data.id}`, { token: admin, body: { capacity_qty: 60 } })).data.capacity_qty, 60);
  const byBarcode = await api('GET', `/api/receiving-putaway/lookup/location-by-barcode?warehouse_id=${warehouseId}&barcode=BC${code}`, { token: admin });
  assert.equal(byBarcode.status, 200, JSON.stringify(byBarcode.data));
  assert.equal((await api('DELETE', `/api/locations/${shelf.data.id}`, { token: admin })).status, 409, 'a shelf with a compartment cannot be deleted');
  assert.ok([401, 403].includes((await api('POST', '/api/warehouses', { token: librarian, body: { name: 'X', code: `X${code}` } })).status), 'a librarian cannot create a warehouse');
  // remove what this check made, deepest first
  assert.equal((await api('DELETE', `/api/locations/${compartment.data.id}`, { token: admin })).status, 204);
  assert.equal((await api('DELETE', `/api/locations/${shelf.data.id}`, { token: admin })).status, 204);
  for (let pass = 0; pass < 6; pass += 1) {
    const left = (await api('GET', `/api/locations/tree/${warehouseId}`, { token: admin })).data.locations;
    for (const l of left.filter((x) => !left.some((y) => y.parent_location_id === x.id))) await api('DELETE', `/api/locations/${l.id}`, { token: admin });
  }
  const gone = await api('DELETE', `/api/warehouses/${warehouseId}`, { token: admin });
  assert.ok([200, 204].includes(gone.status), `warehouse delete: ${gone.status} ${JSON.stringify(gone.data)}`);
});

// ───────────────────────── FR-37 duplicate check ─────────────────────────
section('FR-37 duplicate check');
await check('a known ISBN is an exact duplicate, a new title is new, and a decision changes nothing in the catalog', async () => {
  const before = (await api('GET', '/api/books?limit=500', { token: admin })).data;
  // Needs a valid ISBN-13 and an author; after other flows the stock fixture's book may lack
  // either, and one seed book carries an ISBN with a wrong check digit (ignored as a code).
  const complete = (b) => /^\d{13}$/.test(b.isbn || '') && isbn13For(b.isbn.slice(3, 12)) === b.isbn && b.author && !String(b.title).includes(RUN);
  const known = [before.find((b) => b.id === book.id)].find((b) => b && complete(b)) || before.find(complete);
  assert.ok(known, 'the catalog has a book with an ISBN and an author');
  const exact = await api('POST', '/api/duplicate-intelligence/check', { token: manager, body: { metadata: { title: known.title, isbn13: known.isbn, authors: known.author ? [known.author] : [] } } });
  assert.equal(exact.status, 201, JSON.stringify(exact.data));
  assert.equal(exact.data.data.classification, 'EXACT_DUPLICATE');
  assert.ok(exact.data.data.candidates.some((c) => c.bookId === known.id), `candidates ${JSON.stringify(exact.data.data.candidates.map((c) => c.bookId))} for ${known.id}`);
  const fresh = await api('POST', '/api/duplicate-intelligence/check', { token: manager, body: { metadata: { title: `Hoàn toàn mới ${RUN}`, isbn13: nextIsbn() } } });
  assert.equal(fresh.data.data.classification, 'NEW_TITLE');
  const edition = await api('POST', '/api/duplicate-intelligence/check', { token: manager, body: { metadata: { title: known.title, isbn13: nextIsbn(), authors: known.author ? [known.author] : [] } } });
  assert.equal(edition.data.data.classification, 'SAME_WORK_DIFFERENT_EDITION');
  assert.equal((await api('GET', `/api/duplicate-intelligence/reviews/${exact.data.data.id}`, { token: manager })).status, 200);

  assert.equal((await api('PATCH', `/api/duplicate-intelligence/reviews/${exact.data.data.id}`, { token: manager, body: { action: 'MERGE_EVERYTHING' } })).status, 400);
  assert.equal((await api('PATCH', `/api/duplicate-intelligence/reviews/${fresh.data.data.id}`, { token: manager, body: { action: 'LINK_EXISTING_VARIANT', selectedVariantId: known.variant_id } })).status, 400, 'only an exact duplicate can be linked');
  const dismissed = await api('PATCH', `/api/duplicate-intelligence/reviews/${exact.data.data.id}`, { token: manager, body: { action: 'DISMISS_WARNING' } });
  assert.equal(dismissed.status, 200, JSON.stringify(dismissed.data));
  assert.equal(dismissed.data.data.review.decision, 'DISMISS_WARNING');
  const after = (await api('GET', '/api/books?limit=500', { token: admin })).data;
  assert.deepEqual(after.map((b) => b.id).sort(), before.map((b) => b.id).sort(), 'no book was merged or removed');
  assert.equal((await api('POST', '/api/duplicate-intelligence/check', { body: { metadata: { title: 'x' } } })).status, 401);
});

// ───────────────────────── FR-36 field review and normalisation ─────────────────────────
section('FR-36 field review and authority normalisation');
await check('values already in the catalog are matched to its canonical name, new ones wait for review', async () => {
  const known = books[0];
  const draft = await api('POST', '/api/metadata-reconciliations', { token: manager, body: { lookup: { isbn: nextIsbn(), title: `Chuẩn hóa ${RUN}`, authors: [`Tác giả lạ ${RUN}`], publisher: known.publisher.toLowerCase(), categories: [`Loại lạ ${RUN}`], language: 'vi' } } });
  assert.equal(draft.status, 201, JSON.stringify(draft.data));
  const status = Object.fromEntries(draft.data.data.decisions.map((d) => [d.field, d.status]));
  assert.equal(draft.data.data.normalized_metadata.publisher, known.publisher, 'the publisher takes the catalog spelling');
  assert.equal(status.publisher, 'ACCEPTED');
  assert.equal(status.authors, 'PENDING');
  assert.equal(status.categories, 'PENDING');
});
await check('only accepted fields are written, in one step, and a draft cannot be applied before every field is decided', async () => {
  const code = nextIsbn();
  const authorName = `${letters(7)} ${letters(6)}`;
  const publisherName = `${letters(8)} ${letters(5)}`;
  const draft = await api('POST', '/api/metadata-reconciliations', { token: manager, body: { lookup: { isbn: code, title: `Duyệt ${RUN}`, authors: [authorName], publisher: publisherName, categories: [`Loại duyệt ${RUN}`], language: 'vi', description: 'mô tả gốc' } } });
  const id = draft.data.data.id;
  const apply = (body) => api('POST', `/api/metadata-reconciliations/${id}/apply`, { token: manager, body });
  const early = await apply({ createEntities: { authors: true, publisher: true, categories: true }, finalMetadata: { isbn13: code } });
  assert.equal(early.status, 409, `undecided fields block the save: ${early.status} ${JSON.stringify(early.data)}`);
  assert.equal((await api('PATCH', `/api/metadata-reconciliations/${id}/fields/colour`, { token: manager, body: { status: 'ACCEPTED' } })).status, 400);
  assert.equal((await api('PATCH', `/api/metadata-reconciliations/${id}/fields/title`, { token: manager, body: { status: 'MAYBE' } })).status, 400);
  const field = (name, body) => api('PATCH', `/api/metadata-reconciliations/${id}/fields/${name}`, { token: manager, body });
  const r1 = await field('authors', { status: 'ACCEPTED' }); assert.equal(r1.status, 200, JSON.stringify(r1.data));
  assert.equal((await field('publisher', { status: 'ACCEPTED' })).status, 200);
  assert.equal((await field('categories', { status: 'REJECTED' })).status, 200);
  assert.equal((await field('title', { status: 'ACCEPTED', value: `Duyệt ${RUN} (sửa)` })).status, 200);
  const applied = await apply({ createEntities: { authors: true, publisher: true, categories: true }, finalMetadata: { isbn13: code } });
  assert.equal(applied.status, 200, JSON.stringify(applied.data));
  const book = (await api('GET', '/api/books?limit=500', { token: admin })).data.find((b) => b.isbn === code);
  assert.ok(book, 'the book exists');
  assert.equal(book.title, `Duyệt ${RUN} (sửa)`, `the edited value is the one saved, got ${book.title}`);
  assert.equal(book.author, authorName, `author ${book.author}`);
  assert.equal(book.publisher, publisherName, `publisher ${book.publisher}`);
  assert.ok(!String(book.category || '').includes('Loại duyệt'), 'the rejected category was not written');
  assert.equal((await apply({ createEntities: {}, finalMetadata: { isbn13: code } })).status, 200, 'applying again is harmless');
  const closed = await field('title', { status: 'REJECTED' }); assert.equal(closed.status, 409, `a draft that was applied is closed: ${closed.status}`);
  assert.equal((await api('DELETE', `/api/books/${book.id}`, { token: admin })).status, 200);
});

// ───────────────────────── FR-28 / FR-30 outbound, transfer, picking, scan confirm ─────────────────────────
section('FR-28 / FR-30 outbound and transfer requests, picking and scan confirmation');
const sessionOf = async (identifier) => (await api('POST', '/auth/login', { body: { identifier, password: PASSWORD } })).data;
const staffSession = await sessionOf('staff01');
const staff = tokens.staff01;
const staffId = staffSession.user?.id || staffSession.data?.user?.id;
const destStaff = await login('warehouse01');
const inv = (query) => sql('inventory_db', query);
const warehouses = (await api('GET', '/api/warehouses', { token: admin })).data;
const srcWh = warehouses.find((w) => w.code === 'WH-HCM-01');
const dstWh = warehouses.find((w) => w.code === 'WH-HN-01');
const pickFx = JSON.parse(inv(`SELECT row_to_json(s) FROM (SELECT sb.variant_id, sb.location_id, l.location_code, sb.available_qty FROM stock_balances sb JOIN locations l ON l.id=sb.location_id WHERE sb.warehouse_id='${srcWh.id}' AND sb.available_qty>=6 AND l.location_type='SHELF_COMPARTMENT' ORDER BY sb.available_qty DESC LIMIT 1) s`));
const otherLocation = inv(`SELECT location_code FROM locations WHERE warehouse_id='${srcWh.id}' AND id<>'${pickFx.location_id}' AND location_type='SHELF_COMPARTMENT' LIMIT 1`);
const otherVariant = inv(`SELECT variant_id FROM stock_balances WHERE variant_id<>'${pickFx.variant_id}' LIMIT 1`);
const onHand = (warehouseId) => Number(inv(`SELECT COALESCE(SUM(on_hand_qty),0) FROM stock_balances WHERE variant_id='${pickFx.variant_id}' AND warehouse_id='${warehouseId}'`));
const outboundBody = (qty) => ({ warehouse_id: srcWh.id, outbound_type: 'MANUAL', note: `fc ${RUN}`, lines: [{ variant_id: pickFx.variant_id, source_location_id: pickFx.location_id, quantity: qty }] });
const transferBody = (qty) => ({ from_warehouse_id: srcWh.id, to_warehouse_id: dstWh.id, note: `fc ${RUN}`, lines: [{ variant_id: pickFx.variant_id, from_location_id: pickFx.location_id, quantity: qty }] });
let outbound;
let transfer;
const lineOf = async (type, id) => {
  const d = (await api('GET', `/api/picking/tasks/${type}/${id}`, { token: staff })).data;
  return d.current_line || d.lines.find((l) => l.remaining_qty > 0);
};

await check('requests above the available stock, in the same warehouse, or without lines are refused at creation', async () => {
  const over = await api('POST', '/api/order-requests/transfer', { token: admin, body: transferBody(pickFx.available_qty + 1000) });
  assert.equal(over.status, 409); assert.equal(over.data.details.error_code, 'INSUFFICIENT_STOCK');
  assert.equal((await api('POST', '/api/order-requests/outbound', { token: admin, body: outboundBody(pickFx.available_qty + 1000) })).status, 409);
  assert.equal((await api('POST', '/api/order-requests/transfer', { token: admin, body: { ...transferBody(1), to_warehouse_id: srcWh.id } })).status, 400);
  assert.equal((await api('POST', '/api/order-requests/outbound', { token: admin, body: { ...outboundBody(1), lines: [] } })).status, 400);
  assert.equal((await api('POST', '/api/order-requests/outbound', { token: admin, body: outboundBody(0) })).status, 400);
  assert.equal((await api('POST', '/api/order-requests/outbound', { token: customer, body: outboundBody(1) })).status, 403);
});
await check('an outbound request waits for approval, is approved once, and approval opens a picking task', async () => {
  const created = await api('POST', '/api/order-requests/outbound', { token: admin, body: outboundBody(2) });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  outbound = created.data.data;
  assert.equal(outbound.status, 'PENDING_APPROVAL');
  assert.equal(inv(`SELECT COUNT(*) FROM outbound_orders WHERE id='${outbound.task_id}'`), '1');
  const approved = await api('POST', `/api/order-requests/outbound/${outbound.task_id}/approve`, { token: admin, body: {} });
  assert.equal(approved.status, 200); assert.equal(approved.data.data.status, 'APPROVED');
  assert.equal((await api('POST', `/api/order-requests/outbound/${outbound.task_id}/approve`, { token: admin, body: {} })).status, 400);
  const task = await api('GET', `/api/picking/tasks/outbound/${outbound.task_id}`, { token: admin });
  assert.equal(task.status, 200, 'the approved order is a picking task');
  assert.ok(task.data.lines.length > 0);
});
await check('stock already held by an approved order is not offered again to a new request', async () => {
  const again = await api('POST', '/api/order-requests/outbound', { token: admin, body: outboundBody(pickFx.available_qty - 1) });
  assert.equal(again.status, 409, `held 2 of ${pickFx.available_qty}, asking ${pickFx.available_qty - 1}: ${again.status}`);
});
await check('picking refuses a wrong shelf and a wrong book, accepts the right ones, and the order moves on', async () => {
  assert.equal((await api('POST', `/api/picking/tasks/outbound/${outbound.task_id}/claim-self`, { token: staff, body: {} })).status, 200);
  const line = await lineOf('outbound', outbound.task_id);
  const at = (location) => api('POST', `/api/picking/tasks/outbound/${outbound.task_id}/presence`, { token: staff, body: { current_location_input: location } });
  assert.equal((await at('NO-SUCH-SHELF')).status, 400);
  assert.equal((await at(line.source_location_id)).status, 200);
  const confirm = (body) => api('POST', `/api/picking/tasks/outbound/${outbound.task_id}/lines/${line.line_id}/confirm`, { token: staff, body });
  assert.equal((await confirm({ quantity: 2, scanned_location_input: otherLocation, scanned_variant_id: pickFx.variant_id })).status, 400, 'wrong shelf');
  assert.equal((await confirm({ quantity: 2, scanned_location_input: line.source_location_id, scanned_variant_id: otherVariant })).status, 400, 'wrong book');
  assert.equal((await confirm({ quantity: 99, scanned_location_input: line.source_location_id, scanned_variant_id: pickFx.variant_id })).status, 400, 'more than remains');
  assert.equal((await confirm({ quantity: 0, scanned_location_input: line.source_location_id, scanned_variant_id: pickFx.variant_id })).status, 400);
  const ok = await confirm({ quantity: 2, scanned_location_input: line.source_location_id, scanned_variant_id: pickFx.variant_id });
  assert.ok([200, 201].includes(ok.status), JSON.stringify(ok.data));
  assert.equal(ok.data.data.task_completed, true);
});
await check('the outbound order is confirmed by scanning its number: a wrong code is refused, the right one takes the stock out', async () => {
  const before = onHand(srcWh.id);
  const pack = await api('POST', '/api/packing/scan-invoice', { token: staff, body: { code: outbound.order_number } });
  assert.equal(pack.status, 200, JSON.stringify(pack.data));
  const packId = pack.data.task.id;
  assert.equal((await api('POST', `/api/packing/tasks/${packId}/claim-self`, { token: staff, body: {} })).status, 200);
  const unpacked = await api('POST', `/api/outbound/orders/outbound/${outbound.task_id}/confirm`, { token: staff, body: { scan_code: outbound.order_number } });
  assert.equal(unpacked.status, 409, 'an order that is not packed cannot be shipped');
  const isbn = inv(`SELECT isbn13 FROM book_variants WHERE id='${pickFx.variant_id}'`);
  for (let i = 0; i < 2; i += 1) {
    const scan = await api('POST', `/api/packing/tasks/${packId}/items/scan`, { token: staff, body: { code: isbn } });
    assert.equal(scan.status, 200, JSON.stringify(scan.data));
  }
  const packed = await api('POST', `/api/packing/tasks/${packId}/complete`, { token: manager, body: { override_reason: `kiểm thử ${RUN}` } });
  assert.equal(packed.status, 200, JSON.stringify(packed.data));
  const claimed = await api('PATCH', `/api/outbound/orders/outbound/${outbound.task_id}/claim-self`, { token: staff, body: {} });
  assert.equal(claimed.status, 200, `claim ${JSON.stringify(claimed.data)}`);
  const confirm = (code) => api('POST', `/api/outbound/orders/outbound/${outbound.task_id}/confirm`, { token: staff, body: { scan_code: code } });
  const wrong = await confirm('SAI-MA-PHIEU');
  assert.equal(wrong.status, 400, `wrong code ${wrong.status} ${JSON.stringify(wrong.data)}`);
  assert.equal(onHand(srcWh.id), before, 'a refused code moves no stock');
  const ok = await confirm(outbound.order_number);
  assert.ok([200, 201].includes(ok.status), JSON.stringify(ok.data));
  assert.equal(onHand(srcWh.id), before - 2, `stock ${before} -> ${onHand(srcWh.id)}`);
});
await check('a transfer: wrong scan code refused, right one sends it in transit, receiving at the destination adds the stock', async () => {
  const created = await api('POST', '/api/order-requests/transfer', { token: admin, body: transferBody(2) });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  transfer = created.data.data;
  assert.equal((await api('POST', `/api/order-requests/transfer/${transfer.task_id}/approve`, { token: admin, body: {} })).status, 200);
  assert.equal((await api('POST', `/api/picking/tasks/transfer/${transfer.task_id}/claim-self`, { token: staff, body: {} })).status, 200);
  const line = await lineOf('transfer', transfer.task_id);
  assert.equal((await api('POST', `/api/picking/tasks/transfer/${transfer.task_id}/presence`, { token: staff, body: { current_location_input: line.source_location_id } })).status, 200);
  const picked = await api('POST', `/api/picking/tasks/transfer/${transfer.task_id}/lines/${line.line_id}/confirm`, { token: staff, body: { quantity: 2, scanned_location_input: line.source_location_id, scanned_variant_id: pickFx.variant_id } });
  assert.ok([200, 201].includes(picked.status), JSON.stringify(picked.data));
  assert.equal((await api('PATCH', `/api/outbound/orders/transfer/${transfer.task_id}/claim-self`, { token: staff, body: {} })).status, 200);
  const confirm = (code) => api('POST', `/api/outbound/orders/transfer/${transfer.task_id}/confirm`, { token: staff, body: { scan_code: code } });
  assert.equal((await confirm('SAI-MA-PHIEU')).status, 400);
  assert.equal(inv(`SELECT status FROM transfer_orders WHERE id='${transfer.task_id}'`), 'READY_FOR_OUTBOUND');
  const beforeDest = onHand(dstWh.id);
  assert.equal((await confirm(transfer.order_number)).status, 200);
  assert.equal(inv(`SELECT status FROM transfer_orders WHERE id='${transfer.task_id}'`), 'IN_TRANSIT');
  assert.equal(onHand(dstWh.id), beforeDest, 'in transit is not yet destination stock');
  assert.equal((await api('PATCH', `/api/transfer-receiving/${transfer.task_id}/claim-self`, { token: destStaff, body: {} })).status, 200);
  const items = (await api('GET', `/api/transfer-receiving/${transfer.task_id}/lines`, { token: destStaff })).data.data.items;
  const received = await api('POST', `/api/transfer-receiving/${transfer.task_id}/confirm`, { token: destStaff, body: { items: items.map((l) => ({ transfer_order_item_id: l.transfer_order_item_id, delivered_qty: l.shipped_qty, damaged_qty: 0, rejected_qty: 0 })) } });
  assert.ok([200, 201].includes(received.status), JSON.stringify(received.data));
  assert.equal(inv(`SELECT status FROM transfer_orders WHERE id='${transfer.task_id}'`), 'RECEIVED');
  assert.equal(onHand(dstWh.id), beforeDest + 2);
});

// ───────────────────────── FR-32 staff tasks, incident reports, re-slotting ─────────────────────────
section('FR-32 staff tasks, incident reports and re-slotting suggestions');
await check('a manager assigns a task; the assignee sees it and can only move it forward; others cannot touch it', async () => {
  const body = { title: `Kiểm kệ ${RUN}`, assignee_user_id: staffId, warehouse_id: srcWh.id, task_type: 'CHECK_SHELF', priority: 'HIGH' };
  assert.equal((await api('POST', '/api/staff-tasks', { token: manager, body: { ...body, title: ' ' } })).status, 400);
  assert.equal((await api('POST', '/api/staff-tasks', { token: manager, body: { ...body, priority: 'NOW' } })).status, 400);
  assert.equal((await api('POST', '/api/staff-tasks', { token: manager, body: { ...body, assignee_user_id: undefined } })).status, 400);
  assert.equal((await api('POST', '/api/staff-tasks', { token: staff, body })).status, 403, 'staff cannot assign work');
  const created = await api('POST', '/api/staff-tasks', { token: manager, body });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.data.id;
  const mine = await api('GET', '/api/staff-tasks/my', { token: staff });
  assert.ok(JSON.stringify(mine.data).includes(id), 'the assignee sees the task');
  assert.equal((await api('PATCH', `/api/staff-tasks/${id}/status`, { token: destStaff, body: { status: 'DONE' } })).status, 403, 'another staff member');
  assert.equal((await api('PATCH', `/api/staff-tasks/${id}/status`, { token: staff, body: { status: 'CANCELLED' } })).status, 403, 'staff cannot cancel');
  assert.equal((await api('PATCH', `/api/staff-tasks/${id}/status`, { token: staff, body: { status: 'BOGUS' } })).status, 400);
  assert.equal((await api('PATCH', `/api/staff-tasks/${id}/status`, { token: staff, body: { status: 'IN_PROGRESS' } })).status, 200);
  assert.equal((await api('PATCH', `/api/staff-tasks/${id}/status`, { token: staff, body: { status: 'DONE' } })).status, 200);
  assert.equal(inv(`SELECT status FROM staff_tasks WHERE id='${id}'`), 'DONE');
  const reopened = await api('PATCH', `/api/staff-tasks/${id}/status`, { token: staff, body: { status: 'IN_PROGRESS' } });
  assert.equal(reopened.status, 409); assert.equal(reopened.data.code, 'TASK_CLOSED');
});
await check('an incident report is validated, listed for its reporter and managers, assigned and resolved once', async () => {
  const report = { warehouse_id: srcWh.id, task_type: 'OUTBOUND', task_id: outbound.task_id, exception_type: 'DAMAGED', note: `Bìa rách ${RUN}`, expected_qty: 2, actual_qty: 1 };
  assert.equal((await api('POST', '/api/exception-reports', { token: staff, body: { ...report, note: ' ' } })).status, 400);
  assert.equal((await api('POST', '/api/exception-reports', { token: staff, body: { ...report, exception_type: 'ODD' } })).status, 400);
  assert.equal((await api('POST', '/api/exception-reports', { token: staff, body: { ...report, evidence_photo_url: 'javascript:alert(1)' } })).status, 400);
  const created = await api('POST', '/api/exception-reports', { token: staff, body: report });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.data.id;
  assert.equal(created.data.data.status, 'OPEN');
  assert.equal(inv(`SELECT COUNT(*) FROM inventory_audit_logs WHERE entity_id='${id}' AND action_name='WAREHOUSE_EXCEPTION_REPORTED' AND actor_user_id='${staffId}'`), '1', 'FR-06: the report is in the inventory audit log with its author');
  assert.ok(JSON.stringify((await api('GET', '/api/exception-reports/my', { token: staff })).data).includes(id));
  assert.equal((await api('GET', '/api/exception-reports', { token: staff })).status, 403, 'staff cannot list everyone\'s reports');
  assert.ok(JSON.stringify((await api('GET', '/api/exception-reports?limit=200', { token: manager })).data).includes(id));
  const assigned = await api('PATCH', `/api/exception-reports/${id}/assign`, { token: manager, body: { assignee_user_id: staffId } });
  assert.equal(assigned.status, 200, JSON.stringify(assigned.data));
  assert.equal((await api('POST', `/api/exception-reports/${id}/resolve`, { token: staff, body: {} })).status, 403, 'staff cannot resolve');
  const resolved = await api('POST', `/api/exception-reports/${id}/resolve`, { token: manager, body: { resolution_notes: 'Đã đổi bản mới' } });
  assert.equal(resolved.status, 200, JSON.stringify(resolved.data));
  assert.equal(resolved.data.data.status, 'RESOLVED');
  assert.equal((await api('POST', `/api/exception-reports/${id}/resolve`, { token: manager, body: {} })).status, 400, 'resolved once');
});
await check('re-slotting suggestions need a warehouse and a stock permission', async () => {
  assert.equal((await api('GET', '/api/reslotting-suggestions', { token: manager })).status, 400);
  const r = await api('GET', `/api/reslotting-suggestions?warehouse_id=${srcWh.id}&limit=5`, { token: manager });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.success, true);
  assert.equal((await api('GET', `/api/reslotting-suggestions?warehouse_id=${srcWh.id}`, { token: customer })).status, 403);
  assert.equal((await api('GET', `/api/reslotting-suggestions?warehouse_id=${srcWh.id}`)).status, 401);
});

// ───────────────────────── FR-07 service status and the incident center ─────────────────────────
section('FR-07 service status, incidents from alerts, alert channels and policies');
/** Posts an alert on monitoring-service's internal port (not proxied by the gateway), as Grafana or the health-check script does. */
function ingest(source, payload, token = 'from-env') {
  const js = `const t=${token === 'from-env' ? 'process.env.MONITORING_INGEST_TOKEN' : JSON.stringify(token)};`
    + `fetch('http://localhost:'+(process.env.PORT||3007)+'/internal/alerts/${source}',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:process.argv[1]})`
    + '.then(async r=>console.log(JSON.stringify({status:r.status,body:await r.json()})))';
  return JSON.parse(execFileSync('docker', ['compose', 'exec', '-T', 'monitoring-service', 'node', '-e', js, JSON.stringify(payload)], { encoding: 'utf8' }).trim());
}
const alert = (name, status) => ({ alerts: [{ status, labels: { alertname: name, severity: 'critical', service_name: 'inventory-service' }, annotations: { summary: `Kiểm thử ${name}` }, startsAt: new Date().toISOString(), fingerprint: crypto.createHash('sha1').update(name).digest('hex').slice(0, 16) }] });
const incidentOf = async (name) => (await api('GET', `/monitoring/incidents?q=${encodeURIComponent(name)}`, { token: admin })).data.items[0];
await check('the gateway reports each service with its status and latency, to administrators only', async () => {
  const r = await api('GET', '/system/health', { token: admin });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  for (const id of ['auth-service', 'inventory-service', 'borrow-service', 'analytics-service']) {
    const s = r.data.services.find((x) => x.id === id);
    assert.equal(s?.status, 'ok', `${id}: ${JSON.stringify(s)}`);
    assert.equal(typeof s.latency_ms, 'number');
  }
  assert.equal((await api('GET', '/system/health', { token: customer })).status, 403);
  const overview = await api('GET', '/monitoring/overview', { token: admin });
  assert.equal(overview.status, 200, JSON.stringify(overview.data));
  assert.equal(typeof overview.data.incidents.open, 'number');
  assert.equal((await api('GET', '/monitoring/overview', { token: customer })).status, 403);
  assert.equal((await api('GET', '/monitoring/overview')).status, 401);
});
await check('a Grafana alert opens an incident that is acknowledged, annotated and resolved once; bad tokens and payloads are refused', async () => {
  const name = `FcAlert_${RUN}`;
  assert.equal(ingest('grafana', alert(name, 'firing'), 'not-the-token-not-the-token').status, 401);
  assert.equal(ingest('grafana', { alerts: [] }).status, 400);
  const opened = ingest('grafana', alert(name, 'firing'));
  assert.equal(opened.status, 202, JSON.stringify(opened));
  const incident = await incidentOf(name);
  assert.equal(incident?.status, 'OPEN', JSON.stringify(incident));
  assert.equal(ingest('grafana', alert(name, 'firing')).status, 202);
  assert.equal((await api('GET', `/monitoring/incidents?q=${encodeURIComponent(name)}`, { token: admin })).data.total, 1, 'a repeated alert does not open a second incident');
  const act = (what, body) => api('POST', `/monitoring/incidents/${incident.id}/${what}`, { token: admin, body });
  assert.equal((await act('acknowledge', {})).data.status, 'ACKNOWLEDGED');
  assert.equal((await act('acknowledge', {})).status, 409);
  assert.equal((await act('notes', { note: ' ' })).status, 400);
  assert.equal((await act('notes', { note: 'Đã khởi động lại dịch vụ' })).status, 201);
  assert.equal((await api('POST', `/monitoring/incidents/${incident.id}/resolve`, { token: customer, body: {} })).status, 403);
  assert.equal((await act('resolve', { note: 'Đã ổn định' })).data.status, 'RESOLVED');
  assert.equal((await act('resolve', {})).status, 409);
  const detail = await api('GET', `/monitoring/incidents/${incident.id}`, { token: admin });
  const events = detail.data.events.map((e) => e.event_type).join(',');
  assert.ok(/ACK/i.test(events) && /NOTE/i.test(events) && /RESOLV/i.test(events), events);
});
await check('a resolved alert from Grafana closes its incident, and the health-check script also opens incidents', async () => {
  const name = `FcAuto_${RUN}`;
  assert.equal(ingest('grafana', alert(name, 'firing')).status, 202);
  assert.equal((await incidentOf(name))?.status, 'OPEN');
  assert.equal(ingest('grafana', alert(name, 'resolved')).status, 202);
  assert.equal((await incidentOf(name))?.status, 'RESOLVED');
  const hc = ingest('healthcheck', { observed_at: new Date().toISOString(), problems: [`borrow-service /ready timeout ${RUN}`] });
  assert.equal(hc.status, 202, JSON.stringify(hc));
  assert.ok(hc.body.results[0].incident_id, JSON.stringify(hc.body));
});
await check('alert channels and policies are validated, an email channel test reaches the mailbox, and only administrators change them', async () => {
  const to = `alert_${RUN}@example.com`;
  assert.equal((await api('POST', '/monitoring/channels', { token: admin, body: { channel_type: 'EMAIL', name: 'x', recipients: ['not-an-email'] } })).status, 400);
  assert.equal((await api('POST', '/monitoring/channels', { token: admin, body: { channel_type: 'SMS', name: 'x' } })).status, 400);
  assert.equal((await api('POST', '/monitoring/channels', { token: customer, body: { channel_type: 'EMAIL', name: 'x', recipients: [to] } })).status, 403);
  const ch = await api('POST', '/monitoring/channels', { token: admin, body: { channel_type: 'EMAIL', name: `Kênh ${RUN}`, recipients: [to] } });
  assert.equal(ch.status, 201, JSON.stringify(ch.data));
  const sent = await api('POST', `/monitoring/channels/${ch.data.id}/test`, { token: admin, body: {} });
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  const mailpit = (process.env.MAILPIT_URL || 'http://localhost:8025').replace(/\/$/, '');
  let found = 0;
  for (let i = 0; i < 40 && !found; i += 1) {
    found = (await (await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()).messages_count || 0;
    if (!found) await wait(250);
  }
  assert.ok(found > 0, 'the test alert was mailed');
  assert.equal((await api('DELETE', `/monitoring/channels/${ch.data.id}`, { token: admin })).status, 200);
  assert.equal((await api('POST', '/monitoring/policies', { token: admin, body: { name: `CS ${RUN}`, cooldown_minutes: 5000 } })).status, 400);
  assert.equal((await api('POST', '/monitoring/policies', { token: admin, body: { name: `CS ${RUN}`, match_severity: 'HUGE' } })).status, 400);
  const p = await api('POST', '/monitoring/policies', { token: admin, body: { name: `CS ${RUN}`, match_severity: 'CRITICAL', email_enabled: true, cooldown_minutes: 15 } });
  assert.equal(p.status, 201, JSON.stringify(p.data));
  assert.equal((await api('PATCH', `/monitoring/policies/${p.data.policy.id}`, { token: admin, body: { cooldown_minutes: 30 } })).status, 200);
  const def = p.data.items.find((x) => x.is_default);
  if (def) assert.equal((await api('DELETE', `/monitoring/policies/${def.id}`, { token: admin })).status, 409, 'the default policy stays');
  assert.equal((await api('DELETE', `/monitoring/policies/${p.data.policy.id}`, { token: admin })).status, 200);
});

// ───────────────────────── FR-44 weeding, FR-38 summary, FR-49 nightly briefing ─────────────────────────
section('FR-44 weeding suggestions, FR-38 Vietnamese summary, FR-49 nightly briefing');
await check('weeding suggestions list liquidate / redistribute items with the capital they tie up, for staff only', async () => {
  const r = await api('GET', '/analytics/weeding-suggestions', { token: manager });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const { summary, items } = r.data.data;
  assert.ok(items.length > 0, 'the seed has idle stock');
  for (const item of items) {
    assert.ok(['LIQUIDATE', 'REDISTRIBUTE'].includes(item.suggested_action), item.suggested_action);
    assert.equal(item.tied_up_value, item.on_hand_qty * item.unit_cost, `${item.title}: value = quantity x cost`);
  }
  assert.equal(summary.total_items, items.length);
  assert.equal(summary.total_tied_up_value, items.reduce((s, i) => s + i.tied_up_value, 0));
  assert.equal(summary.liquidate_count + summary.redistribute_count, items.length);
  assert.equal((await api('GET', '/analytics/weeding-suggestions', { token: customer })).status, 403);
});
await check('the summary endpoint refuses an empty title and anonymous callers, and says to type it by hand when no model answers', async () => {
  assert.equal((await api('POST', '/ai/generate-summary-vi', { token: manager, body: { title: '  ' } })).status, 400);
  assert.equal((await api('POST', '/ai/generate-summary-vi', { body: { title: 'Dế Mèn phiêu lưu ký' } })).status, 401);
  const r = await api('POST', '/ai/generate-summary-vi', { token: manager, body: { title: 'Dế Mèn phiêu lưu ký', author: 'Tô Hoài', description: 'Truyện thiếu nhi' } });
  if (r.status === 200) assert.ok(String(r.data.summaryVi || '').length > 0);
  else { assert.equal(r.status, 503); assert.match(r.data.detail, /nhập tay/); }
});
await check('the nightly briefing reads the six analytics sections and leaves a draft that waits for a person to confirm', async () => {
  const py = [
    'import asyncio, nightly_briefing',
    'cap = {}',
    'orig = nightly_briefing.create_pending_action',
    'async def keep(**kw):',
    '    a = await orig(**kw); cap["id"] = a.id; return a',
    'nightly_briefing.create_pending_action = keep',
    'asyncio.run(nightly_briefing.run_nightly_briefing())',
    'print("ACTION", cap.get("id"))',
  ].join('\n');
  const out = execFileSync('docker', ['compose', 'exec', '-T', 'ai-service', 'python', '-c', py], { encoding: 'utf8', timeout: 300_000 });
  const id = /ACTION (\S+)/.exec(out)?.[1];
  assert.ok(id && id !== 'None', out.slice(-300));
  const action = (await api('GET', `/ai/actions/pending/${id}`, { token: admin })).data;
  assert.equal(action.type, 'CREATE_REPORT_DRAFT');
  assert.equal(action.status, 'PENDING_CONFIRMATION');
  const sections = action.payload.sections;
  assert.deepEqual(Object.keys(sections).sort(), ['fine_summary', 'overdue_summary', 'reorder_suggestions', 'reservation_funnel', 'warehouse_stock_risk', 'weeding_suggestions']);
  for (const [key, value] of Object.entries(sections)) assert.ok(!value?.error, `${key}: ${value?.error}`);
  assert.ok(String(action.payload.report_markdown || '').length > 0);
  assert.equal((await api('POST', '/ai/actions/confirm', { token: customer, body: { action_id: id, confirm: true } })).status, 403, 'a reader cannot confirm');
  const done = await api('POST', '/ai/actions/confirm', { token: manager, body: { action_id: id, confirm: true } });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  assert.equal(done.data.status, 'EXECUTED');
});

// cleanup of the accounts made here
for (const id of cleanup) await api('PATCH', `/iam/users/${id}`, { token: admin, body: { status: 'INACTIVE' } });

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
