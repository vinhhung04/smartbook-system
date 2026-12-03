import { test, expect, type Page } from '@playwright/test';
import { DEMO_PASSWORD } from './helpers';

/**
 * Forgot / reset / change password through the browser. Reset codes are read from
 * Mailpit (auth-service never logs them). Accounts are created per run and the staff
 * one is set INACTIVE at the end.
 */
const GATEWAY = (process.env.GATEWAY_URL || 'http://localhost:3000').replace(/\/$/, '');
const MAILPIT = (process.env.MAILPIT_URL || 'http://localhost:8025').replace(/\/$/, '');
const NEXT_PASSWORD = 'Next-Pass-7';

async function codeFor(to: string, after: number): Promise<string> {
  for (let i = 0; i < 40; i += 1) {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`).then((r) => r.json());
    const latest = (search.messages || []).find((m: { Created: string }) => Date.parse(m.Created) >= after);
    if (latest) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${latest.ID}`).then((r) => r.json());
      const match = /(\d{6})/.exec(message.Text || '');
      if (match) return match[1];
    }
    await new Promise((r) => { setTimeout(r, 250); });
  }
  throw new Error(`no code mailed to ${to}`);
}

const api = (path: string, body: unknown, token?: string, method = 'POST') => fetch(`${GATEWAY}${path}`, {
  method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

/** A staff account made through the admin API (no mailbox step needed to sign in). */
async function newStaff(tag: string) {
  const run = `e2e_pw_${Date.now().toString(36)}${tag}`;
  const admin = await api('/auth/login', { identifier: 'hung', password: DEMO_PASSWORD });
  const created = await api('/iam/users', { username: run, email: `${run}@example.com`, full_name: 'Nhân Viên Mật Khẩu', password: DEMO_PASSWORD, role_codes: ['WAREHOUSE_STAFF'] }, admin.body.token);
  expect(created.status).toBe(201);
  const retire = () => api(`/iam/users/${created.body.data.id}`, { status: 'INACTIVE' }, admin.body.token, 'PATCH');
  return { run, email: `${run}@example.com`, retire };
}

async function signInStaff(page: Page, run: string, password: string) {
  await page.goto('/login');
  await page.getByPlaceholder('Nhập email hoặc tên đăng nhập').fill(run);
  await page.getByPlaceholder('Nhập mật khẩu').fill(password);
  await page.getByTestId('login-submit').click();
}

test.describe('Password pages', () => {
  test('forgot password: the emailed code sets a new password and the old one stops working', async ({ page }) => {
    const staff = await newStaff('r');
    try {
      const since = Date.now() - 1000;
      await page.goto('/forgot-password');
      await page.getByLabel('Email hoặc tên đăng nhập').fill(staff.run);
      await page.getByRole('button', { name: 'Gửi mã đặt lại' }).click();
      await expect(page.getByRole('heading', { name: 'Đặt lại mật khẩu' })).toBeVisible({ timeout: 15_000 });

      const code = await codeFor(staff.email, since);
      await page.getByLabel('Mã xác thực').fill(code === '000000' ? '000001' : '000000');
      await page.getByLabel('Mật khẩu mới', { exact: true }).fill(NEXT_PASSWORD);
      await page.getByLabel('Xác nhận mật khẩu mới').fill(NEXT_PASSWORD);
      await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click();
      await expect(page.getByText(/Mã không đúng|Mã .*không/).first()).toBeVisible({ timeout: 15_000 });
      await expect(page).toHaveURL(/\/reset-password/);

      await page.getByLabel('Mã xác thực').fill(code);
      await page.getByLabel('Mật khẩu mới', { exact: true }).fill(NEXT_PASSWORD);
      await page.getByLabel('Xác nhận mật khẩu mới').fill(NEXT_PASSWORD);
      await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click();
      await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });

      await signInStaff(page, staff.run, DEMO_PASSWORD);
      await expect(page.getByText('Tên đăng nhập hoặc mật khẩu không đúng.')).toBeVisible({ timeout: 15_000 });
      await expect(page).toHaveURL(/\/login$/);

      await signInStaff(page, staff.run, NEXT_PASSWORD);
      await expect(page).not.toHaveURL(/\/login$/, { timeout: 15_000 });
    } finally {
      await staff.retire();
    }
  });

  test('forgot password: an empty identifier is refused and a reset page without a session asks to start again', async ({ page }) => {
    await page.goto('/forgot-password');
    await page.getByRole('button', { name: 'Gửi mã đặt lại' }).click();
    await expect(page.getByText('Nhập email hoặc tên đăng nhập.')).toBeVisible();

    await page.goto('/reset-password');
    await expect(page.getByText('Phiên đặt lại mật khẩu không còn')).toBeVisible();
  });

  test('change password on the staff account page ends the old password', async ({ page }) => {
    const staff = await newStaff('a');
    try {
      await signInStaff(page, staff.run, DEMO_PASSWORD);
      await expect(page).not.toHaveURL(/\/login$/, { timeout: 15_000 });
      await page.goto('/account');

      await page.getByLabel('Mật khẩu hiện tại').fill('not-it');
      await page.getByLabel('Mật khẩu mới', { exact: true }).fill(NEXT_PASSWORD);
      await page.getByLabel('Xác nhận mật khẩu mới').fill(NEXT_PASSWORD);
      await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();
      await expect(page.getByText('Đổi mật khẩu thất bại').or(page.getByText(/không đúng|sai/i)).first()).toBeVisible({ timeout: 10_000 });

      await page.getByLabel('Mật khẩu hiện tại').fill(DEMO_PASSWORD);
      await page.waitForTimeout(1100); // token revocation cutoff has 1 s resolution
      await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();
      await expect(page.getByText('Đã đổi mật khẩu thành công')).toBeVisible({ timeout: 10_000 });

      expect((await api('/auth/login', { identifier: staff.run, password: DEMO_PASSWORD })).status).toBe(401);
      expect((await api('/auth/login', { identifier: staff.run, password: NEXT_PASSWORD })).status).toBe(200);
    } finally {
      await staff.retire();
    }
  });

  test('change password on the reader profile page ends the old password', async ({ page }) => {
    const run = `e2e_pw_${Date.now().toString(36)}c`;
    const email = `${run}@example.com`;
    const since = Date.now() - 1000;
    const reg = await api('/auth/register', { username: run, email, password: DEMO_PASSWORD, full_name: 'Bạn Đọc Mật Khẩu' });
    expect(reg.status).toBe(201);
    expect((await api('/auth/email-otp/verify', { challenge_id: reg.body.challenge.id, code: await codeFor(email, since) })).status).toBe(200);

    await page.goto('/customer/login');
    await page.getByPlaceholder('Nhập email hoặc tên đăng nhập').fill(run);
    await page.getByPlaceholder('Nhập mật khẩu').fill(DEMO_PASSWORD);
    await page.getByTestId('customer-login-submit').click();
    await expect(page).toHaveURL('/customer', { timeout: 15_000 });
    await page.goto('/customer/profile');

    const fields = page.locator('input[type="password"]');
    await fields.nth(0).fill(DEMO_PASSWORD);
    await fields.nth(1).fill(NEXT_PASSWORD);
    await fields.nth(2).fill('Different-1');
    await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();
    await expect(page.getByText('Mật khẩu xác nhận không khớp')).toBeVisible();

    await fields.nth(2).fill(NEXT_PASSWORD);
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();
    await expect(page.getByText('Đã đổi mật khẩu thành công')).toBeVisible({ timeout: 10_000 });

    expect((await api('/auth/login', { identifier: run, password: DEMO_PASSWORD })).status).toBe(401);
    expect((await api('/auth/login', { identifier: run, password: NEXT_PASSWORD })).status).toBe(200);
  });
});
