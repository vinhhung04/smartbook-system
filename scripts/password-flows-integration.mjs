// Password change and password reset against a running stack: real gateway, auth-service,
// Postgres and Mailpit (the mail catcher that receives the codes).
//
//   node scripts/password-flows-integration.mjs
//
// Creates one reader account named pw_it_<time>; nothing else is touched. Scheduled by
// scripts/testing/integration-flows.json (the CI job "Integration flows (Docker)").
import assert from 'node:assert/strict';

const GATEWAY = (process.env.GATEWAY_URL || 'http://localhost:3000').replace(/\/$/, '');
const MAILPIT = (process.env.MAILPIT_URL || 'http://localhost:8025').replace(/\/$/, '');
const RUN = `pw_it_${Date.now().toString(36)}`;
const START = 'Start-Pass-1';
const CHANGED = 'Changed-Pass-2';
const RESET = 'Reset-Pass-3';
const username = RUN;
const email = `${RUN}@example.com`;
const results = [];

async function api(path, { token, body, method = body ? 'POST' : 'GET' } = {}) {
  const res = await fetch(`${GATEWAY}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}

/** The newest six-digit code mailed to `to` since `after` (polls Mailpit briefly). */
async function codeFor(to, after) {
  for (let i = 0; i < 40; i += 1) {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`).then((r) => r.json());
    const latest = (search.messages || []).find((m) => Date.parse(m.Created) >= after);
    if (latest) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${latest.ID}`).then((r) => r.json());
      const match = /(\d{6})/.exec(message.Text || '');
      assert.ok(match, 'six-digit code in the plain-text part');
      return match[1];
    }
    await new Promise((r) => { setTimeout(r, 250); });
  }
  throw new Error(`no email for ${to} in Mailpit`);
}

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ok   ${name}`);
  } catch (error) {
    results.push({ name, ok: false });
    console.log(`  FAIL ${name}\n       ${error.message}`);
  }
}

const login = (password) => api('/auth/login', { body: { identifier: username, password } });
let token;

async function setup() {
  const since = Date.now() - 1000;
  const r = await api('/auth/register', { body: { username, email, password: START, full_name: 'Password Flow Reader' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const code = await codeFor(email, since);
  const v = await api('/auth/email-otp/verify', { body: { challenge_id: r.body.challenge.id, code } });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  const l = await login(START);
  assert.equal(l.status, 200, JSON.stringify(l.body));
  token = l.body.token;
}

async function changePassword() {
  await check('change: no token is refused', async () => {
    const r = await api('/auth/change-password', { body: { current_password: START, new_password: CHANGED } });
    assert.equal(r.status, 401);
  });
  await check('change: missing fields and a too-short new password are refused', async () => {
    assert.equal((await api('/auth/change-password', { token, body: { new_password: CHANGED } })).status, 400);
    assert.equal((await api('/auth/change-password', { token, body: { current_password: START, new_password: '12345' } })).status, 400);
  });
  await check('change: a wrong current password is refused and nothing changes', async () => {
    const r = await api('/auth/change-password', { token, body: { current_password: 'not-it', new_password: CHANGED } });
    assert.equal(r.status, 400);
    assert.equal((await login(START)).status, 200);
  });
  await check('change: the right current password succeeds', async () => {
    await new Promise((r) => { setTimeout(r, 1100); }); // token revocation cutoff is per second
    const r = await api('/auth/change-password', { token, body: { current_password: START, new_password: CHANGED } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  });
  await check('change: the old password and the session opened with it stop working', async () => {
    assert.equal((await login(START)).status, 401);
    assert.equal((await api('/auth/me', { token })).status, 401);
  });
  await check('change: the new password logs in', async () => {
    const r = await login(CHANGED);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    token = r.body.token;
    assert.equal((await api('/auth/me', { token })).status, 200);
  });
}

async function resetPassword() {
  let code;
  let since;
  await check('reset: an unknown account gets the same answer as a known one', async () => {
    const unknown = await api('/auth/password-reset/request', { body: { identifier: `${RUN}_nobody` } });
    since = Date.now() - 1000;
    const known = await api('/auth/password-reset/request', { body: { identifier: username } });
    assert.equal(unknown.status, 200);
    assert.equal(known.status, 200);
    assert.deepEqual(unknown.body, known.body);
  });
  await check('reset: the code arrives by email', async () => {
    code = await codeFor(email, since);
  });
  await check('reset: a wrong code, an unknown account and a short password are refused', async () => {
    const wrong = await api('/auth/password-reset/confirm', { body: { identifier: username, code: code === '000000' ? '000001' : '000000', new_password: RESET } });
    assert.equal(wrong.status, 400, JSON.stringify(wrong.body));
    const unknown = await api('/auth/password-reset/confirm', { body: { identifier: `${RUN}_nobody`, code, new_password: RESET } });
    assert.equal(unknown.status, 400);
    assert.equal(unknown.body.code, 'OTP_INVALID');
    const short = await api('/auth/password-reset/confirm', { body: { identifier: username, code, new_password: '12345' } });
    assert.equal(short.status, 400);
    assert.equal((await login(CHANGED)).status, 200, 'password unchanged so far');
  });
  await check('reset: the right code sets the new password and ends old sessions', async () => {
    await new Promise((r) => { setTimeout(r, 1100); });
    const r = await api('/auth/password-reset/confirm', { body: { identifier: username, code, new_password: RESET } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await api('/auth/me', { token })).status, 401);
    assert.equal((await login(CHANGED)).status, 401);
    assert.equal((await login(RESET)).status, 200);
  });
  await check('reset: the same code cannot be used again', async () => {
    const r = await api('/auth/password-reset/confirm', { body: { identifier: username, code, new_password: 'Another-Pass-4' } });
    assert.ok([400, 410].includes(r.status), `status ${r.status}`);
    assert.equal((await login(RESET)).status, 200);
  });
}

console.log(`Password flows integration (${GATEWAY}, mail via ${MAILPIT})`);
try {
  await setup();
  await changePassword();
  await resetPassword();
} catch (error) {
  results.push({ name: 'setup', ok: false });
  console.log(`  FAIL setup\n       ${error.message}`);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
