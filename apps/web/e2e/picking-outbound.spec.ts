import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect, type APIRequestContext } from '@playwright/test';
import { DEMO_PASSWORD, loginStaff } from './helpers';

/**
 * Warehouse staff picks an outbound order on /picking (stand, shelf, book, quantity) and
 * ships it on /outbound by typing the order number. Order creation, approval and packing
 * (its own page) go through the API; every step this spec is about goes through the UI.
 */
const repoRoot = resolve(import.meta.dirname, '../../..');
const dbUser = process.env.DB_USER || /^DB_USER=(.*)$/m.exec(readFileSync(resolve(repoRoot, '.env'), 'utf8'))?.[1]?.trim();
const sql = (query: string) => execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', dbUser!, '-d', 'inventory_db', '-v', 'ON_ERROR_STOP=1', '-At', '-c', query], { cwd: repoRoot, encoding: 'utf8' }).trim();
const GATEWAY = (process.env.GATEWAY_URL || 'http://localhost:3000').replace(/\/$/, '');

async function call(request: APIRequestContext, method: 'get' | 'post' | 'patch', path: string, token: string, data?: unknown) {
  const r = await request[method](`${GATEWAY}${path}`, { headers: { Authorization: `Bearer ${token}` }, data });
  expect(r.ok(), `${method} ${path}: ${r.status()} ${await r.text()}`).toBeTruthy();
  return r.json();
}
const tokenOf = async (request: APIRequestContext, identifier: string) =>
  (await (await request.post(`${GATEWAY}/auth/login`, { data: { identifier, password: DEMO_PASSWORD } })).json()).token as string;

test('staff picks an outbound order by scanning, then ships it by its order number', async ({ page, request }) => {
  const admin = await tokenOf(request, 'hung');
  const manager = await tokenOf(request, 'manager01');
  const staff = await tokenOf(request, 'staff01');
  const wh = sql(`SELECT id FROM warehouses WHERE code='WH-HCM-01'`);
  const fx = JSON.parse(sql(`SELECT row_to_json(s) FROM (SELECT sb.variant_id, sb.location_id, l.location_code, v.isbn13 FROM stock_balances sb JOIN locations l ON l.id=sb.location_id JOIN book_variants v ON v.id=sb.variant_id WHERE sb.warehouse_id='${wh}' AND sb.available_qty>=4 AND l.location_type='SHELF_COMPARTMENT' AND v.isbn13 IS NOT NULL ORDER BY sb.available_qty DESC LIMIT 1) s`));
  const otherIsbn = sql(`SELECT isbn13 FROM book_variants WHERE id<>'${fx.variant_id}' AND isbn13 IS NOT NULL AND isbn13<>'${fx.isbn13}' LIMIT 1`);
  const onHand = () => Number(sql(`SELECT COALESCE(SUM(on_hand_qty),0) FROM stock_balances WHERE variant_id='${fx.variant_id}' AND warehouse_id='${wh}'`));

  const order = (await call(request, 'post', '/api/order-requests/outbound', admin, {
    warehouse_id: wh, outbound_type: 'MANUAL', note: 'e2e picking-outbound',
    lines: [{ variant_id: fx.variant_id, source_location_id: fx.location_id, quantity: 2 }],
  })).data;
  await call(request, 'post', `/api/order-requests/outbound/${order.task_id}/approve`, admin, {});
  await call(request, 'post', `/api/picking/tasks/outbound/${order.task_id}/claim-self`, staff, {});
  const before = onHand();

  // Picking on the page: a shelf outside the warehouse is refused, then shelf, book, quantity
  await loginStaff(page, 'staff01');
  await page.goto('/picking');
  await page.getByPlaceholder('Mã đơn, kho hoặc loại đơn').fill(order.order_number);
  await page.getByRole('row').filter({ hasText: order.order_number }).getByRole('button', { name: /Bắt đầu|Tiếp tục/ }).click();
  const scan = page.locator('#picking-scan');
  const submit = page.getByRole('button', { name: 'Xác nhận', exact: true });
  await expect(page.getByText('Quét vị trí bạn đang đứng')).toBeVisible({ timeout: 15_000 });
  await scan.fill('KHONG-CO-KE-NAY');
  await submit.click();
  await expect(page.getByText(/không thuộc kho của công việc/)).toBeVisible();
  // standing at the shelf of the line also counts as being at the right shelf
  await scan.fill(fx.location_code);
  await submit.click();
  await expect(page.getByText('Quét mã vạch sách')).toBeVisible();
  await scan.fill(otherIsbn);
  await submit.click();
  await expect(page.getByText(/Sai sách\. Cần lấy/)).toBeVisible();
  await scan.fill(fx.isbn13);
  await submit.click();
  await page.getByLabel('Số cuốn đã lấy').fill('2');
  await page.getByRole('button', { name: 'Xác nhận đã lấy 2 cuốn' }).click();
  await expect.poll(() => sql(`SELECT status FROM picking_tasks WHERE root_order_id='${order.task_id}' ORDER BY created_at LIMIT 1`), { timeout: 15_000 }).toBe('COMPLETED');

  // Packing is its own page and test; done through the API here
  const pack = (await call(request, 'post', '/api/packing/scan-invoice', staff, { code: order.order_number })).task;
  await call(request, 'post', `/api/packing/tasks/${pack.id}/claim-self`, staff, {});
  for (let i = 0; i < 2; i += 1) await call(request, 'post', `/api/packing/tasks/${pack.id}/items/scan`, staff, { code: fx.isbn13 });
  await call(request, 'post', `/api/packing/tasks/${pack.id}/complete`, manager, { override_reason: 'e2e picking-outbound' });
  await call(request, 'patch', `/api/outbound/orders/outbound/${order.task_id}/claim-self`, staff, {});

  // Shipping on the page: a wrong order number is refused and moves nothing, the right one ships
  await page.goto('/outbound');
  await page.getByPlaceholder('Mã đơn, mã kho hoặc loại đơn').fill(order.order_number);
  await page.getByRole('row').filter({ hasText: order.order_number }).getByRole('button', { name: /Xuất kho/ }).click();
  const code = page.locator('#outbound-scan-code');
  const ship = page.getByRole('button', { name: 'Xác nhận xuất kho' });
  await code.fill('SAI-MA-PHIEU');
  await ship.click();
  await expect(page.getByText(/Mã quét không khớp số phiếu/)).toBeVisible({ timeout: 15_000 });
  expect(onHand()).toBe(before);
  await code.fill(order.order_number);
  await ship.click();
  await expect(page.getByText('Đã xác nhận xuất kho thành công')).toBeVisible({ timeout: 15_000 });
  expect(onHand()).toBe(before - 2);
});
