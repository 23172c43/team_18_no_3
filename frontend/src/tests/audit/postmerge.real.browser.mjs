// Production login/me/logout and all business HTTP are real, with a private DB.
// Each case owns its browser context. A failing regression cannot cancel siblings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core');
const base = process.env.CRM_TEST_URL;
if (!base || !process.env.CRM_REAL_PHP) throw new Error('Use run_postmerge.py with a private database');

async function withPage(run) {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await run(page, context);
    assert.deepEqual(errors, [], 'no uncaught browser errors');
  } finally { await context.close(); await browser.close(); }
}
async function login(page, password = 'DemoCrm2026') {
  await page.goto(base + '/login');
  await page.locator('#login_id').fill('seller.one@example.test');
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

test('Customers API accepts boolean and numeric need_contact after PR 8', () => withPage(async (page) => {
  await login(page);
  await page.waitForURL('**/home');
  const compatible = await page.request.get(base + '/api/customers/index.php?need_contact=true');
  assert.equal(compatible.status(), 200);
  assert.ok((await compatible.json()).data.items.length > 0);
  const valid = await page.request.get(base + '/api/customers/index.php?need_contact=1');
  assert.equal(valid.status(), 200);
  assert.ok((await valid.json()).data.items.length > 0);
}));

test('REGRESSION: Dashboard to Customers must load filtered records without 422', () => withPage(async (page) => {
  await login(page);
  await page.waitForURL('**/home');
  const loaded = page.waitForResponse((response) => response.url().includes('/api/customers/index.php'));
  await page.locator('a[href="/customers?need_contact=1"]').click();
  const response = await loaded;
  assert.equal(response.status(), 200, `Customers request: ${response.url()}`);
  await page.locator('table tbody tr').first().waitFor();
  assert.equal(await page.getByLabel('Cần chăm sóc', { exact: true }).isChecked(), true);
}));

test('REGRESSION: login return preserves customer_id and selects the owned customer', () => withPage(async (page) => {
  await page.goto(base + '/orders/new?customer_id=1');
  await page.locator('#login_id').fill('seller.one@example.test');
  await page.locator('#password').fill('DemoCrm2026');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.waitForURL('**/orders/new*');
  assert.equal(new URL(page.url()).search, '?customer_id=1');
  await page.waitForFunction(() => document.querySelector('#order-customer_id')?.value === '1');
}));

test('REGRESSION: password rotation preserves real me, profile and header after reload', () => withPage(async (page, context) => {
  await login(page);
  await page.waitForURL('**/home');
  await page.goto(base + '/profile');
  await page.locator('#profile-name').fill('Postmerge Profile');
  await page.locator('#profile-avatar').setInputFiles(process.env.CRM_PROFILE_PNG);
  const saved = page.waitForResponse((response) => response.url().endsWith('/api/user/profile.php') && response.request().method() === 'POST');
  await page.getByRole('form', { name: 'Cập nhật hồ sơ', exact: true }).getByRole('button', { name: 'Cập nhật', exact: true }).click();
  assert.equal((await saved).status(), 200);
  await page.waitForFunction(() => document.querySelector('.crm-account-name')?.textContent === 'Postmerge Profile');
  await page.waitForFunction(() => document.querySelector('.crm-avatar img')?.naturalWidth > 0);
  const original = (await context.cookies()).find((cookie) => cookie.name === 'PHPSESSID').value;
  await page.locator('#current_password').fill('DemoCrm2026');
  await page.locator('#new_password').fill('PostmergeChanged2026');
  await page.locator('#confirm_password').fill('PostmergeChanged2026');
  await page.getByRole('form', { name: 'Đổi mật khẩu', exact: true }).getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
  await page.getByText('Đã đổi mật khẩu.', { exact: true }).waitFor();
  assert.notEqual((await context.cookies()).find((cookie) => cookie.name === 'PHPSESSID').value, original);
  const stale = await context.browser().newContext();
  try {
    await stale.addCookies([{ name: 'PHPSESSID', value: original, url: base }]);
    assert.equal((await stale.request.get(base + '/api/auth/me.php')).status(), 401);
  } finally { await stale.close(); }
  await page.reload();
  await page.locator('#profile-email').waitFor();
  assert.equal(await page.locator('#profile-name').inputValue(), 'Postmerge Profile');
  assert.equal(await page.locator('.crm-account-name').innerText(), 'Postmerge Profile');
  const me = await (await page.request.get(base + '/api/auth/me.php')).json();
  assert.equal(me.data.name, 'Postmerge Profile');
  assert.ok(me.data.avatar);
  assert.equal(Object.hasOwn(me.data, 'password'), false);
  await page.locator('.crm-account summary').click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.waitForURL('**/login');
  assert.equal((await page.request.get(base + '/api/auth/me.php')).status(), 401);
  const oldLogin = await page.request.post(base + '/api/auth/login.php', { data: { login_id: 'seller.one@example.test', password: 'DemoCrm2026' } });
  assert.equal(oldLogin.status(), 401);
  await login(page, 'PostmergeChanged2026');
  await page.waitForURL('**/home');
  assert.equal(await page.locator('.crm-account-name').innerText(), 'Postmerge Profile');
}));
