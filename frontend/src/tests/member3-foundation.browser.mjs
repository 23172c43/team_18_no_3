// Run Vite on 127.0.0.1:5173, then node --test this file.
// Requires an existing playwright-core installation (PLAYWRIGHT_MODULE may point
// to its index.mjs) and Chromium (optional CHROMIUM_EXECUTABLE). No app deps added.
// Auth responses below are UI fixtures, never evidence of backend authorization.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core');
const baseURL = process.env.CRM_TEST_URL ?? 'http://127.0.0.1:5173';
const user = { id: 1, name: 'Tài khoản kiểm thử', email: 'test@example.test', role: 'user', avatar: '' };
const admin = { id: 1, login_id: 'admin-test', role: 'admin' };

test('Member 3 React foundation in Chromium', async (t) => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
  const errors = [];
  async function pageFor(identity, options = {}) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route(`${baseURL}/api/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/auth/me.php') {
        await options.meGate;
        return route.fulfill({ status: identity ? 200 : 401, json: { success: Boolean(identity), data: identity } });
      }
      if (url.pathname === '/api/auth/logout.php') {
        assert.equal(route.request().method(), 'POST');
        options.onLogout?.();
        return route.fulfill({ status: options.logoutFails ? 500 : 200, json: { success: !options.logoutFails } });
      }
      throw new Error(`Unexpected API call: ${url.pathname}`);
    });
    return page;
  }
  async function visit(page, path, heading) {
    await page.goto(`${baseURL}${path}`);
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
  }
  try {
    await t.test('public routes render while session restoration is still pending', async () => {
      let release;
      const meGate = new Promise((resolve) => { release = resolve; });
      const page = await pageFor(null, { meGate });
      try {
        for (const [path, title] of [['/login', 'Đăng nhập'], ['/register', 'Đăng ký'],
          ['/activate?token=demo', 'Kích hoạt email'], ['/forgot-password', 'Quên mật khẩu']]) {
          await visit(page, path, title);
          assert.equal(new URL(page.url()).pathname, path.split('?')[0]);
        }
      } finally { release(); await page.context().close(); }
    });

    await t.test('all route declarations render and new/import paths beat customer IDs', async () => {
      const page = await pageFor(user);
      await visit(page, '/home', 'Trang chủ');
      const routes = await page.evaluate(async () => (await import('/src/App.jsx')).APP_ROUTES);
      assert.equal(routes.length, 17);
      assert.equal(new Set(routes.map((route) => route.path)).size, 17);
      for (const route of routes.filter((route) => route.group === 'user')) {
        await visit(page, route.path.replace(':id', '123'), route.title);
      }
      await visit(page, '/orders/new?customer_id=123', 'Thêm đơn hàng');
      assert.equal(new URL(page.url()).search, '?customer_id=123');
      await visit(page, '/customers?need_contact=1', 'Khách hàng');
      assert.equal(await page.locator('.crm-nav a[aria-current="page"]').textContent(), 'Khách hàng');
      assert.equal(await page.locator('.crm-nav a').count(), 5);
      await visit(page, '/not-a-route', 'Không tìm thấy trang');
      await page.context().close();
    });

    await t.test('a real default-export page replaces the pending notice automatically', async () => {
      const page = await pageFor(null);
      // Replace only the HTTP module response in this test, never a teammate's file.
      await page.route(`${baseURL}/src/pages/auth/LoginPage.jsx*`, (route) => route.fulfill({
        contentType: 'application/javascript',
        body: 'export default function LoginPage() { return "Default-export page loaded"; }',
      }));
      await page.goto(`${baseURL}/login`);
      await page.getByText('Default-export page loaded', { exact: true }).waitFor();
      assert.equal(await page.getByText('Chức năng này đang chờ triển khai.', { exact: true }).count(), 0);
      await page.context().close();
    });

    await t.test('existing ProtectedRoute redirects anonymous and wrong-role users', async () => {
      for (const [identity, path, destination, title] of [
        [null, '/orders/new', '/login', 'Đăng nhập'],
        [user, '/admin/users', '/home', 'Trang chủ'],
        [admin, '/customers/123', '/admin', 'Trang chủ Admin'],
        [null, '/', '/login', 'Đăng nhập'],
        [user, '/', '/home', 'Trang chủ'],
        [admin, '/', '/admin', 'Trang chủ Admin'],
      ]) {
        const page = await pageFor(identity);
        await visit(page, path, title);
        assert.equal(new URL(page.url()).pathname, destination);
        await page.context().close();
      }
    });

    await t.test('admin navigation excludes user modules and profile', async () => {
      const page = await pageFor(admin);
      await visit(page, '/admin', 'Trang chủ Admin');
      assert.equal(await page.locator('.crm-nav a').count(), 2);
      await page.getByRole('link', { name: 'Quản lý user', exact: true }).click();
      await page.getByRole('heading', { name: 'Quản lý user', exact: true }).waitFor();
      assert.equal(await page.locator('.crm-nav a[aria-current="page"]').count(), 1);
      await page.locator('.crm-account summary').click();
      assert.equal(await page.locator('.crm-account-menu a[href="/profile"]').count(), 0);
      await page.getByRole('button', { name: 'Đăng xuất', exact: true }).waitFor();
      await page.context().close();
    });

    await t.test('mobile menu, user dropdown, avatar fallback, focus and overflow', async () => {
      const page = await pageFor({ ...user, avatar: 'missing.png' });
      await page.route('**/web/avatar/*', (route) => route.fulfill({ status: 404, body: '' }));
      await visit(page, '/orders/new', 'Thêm đơn hàng');
      await page.locator('.crm-avatar svg').waitFor();
      const avatar = await page.locator('.crm-avatar').boundingBox();
      assert.equal(avatar.width, 32); assert.equal(avatar.height, 32);
      for (const width of [1440, 768, 375, 320]) {
        await page.setViewportSize({ width, height: 900 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow at ${width}`);
      }
      assert.equal(await page.locator('.crm-nav').isVisible(), false);
      await page.getByRole('button', { name: 'Mở menu', exact: true }).click();
      assert.equal(await page.locator('.crm-nav').isVisible(), true);
      await page.locator('.crm-nav a[href="/profile"]').click();
      await page.getByRole('heading', { name: 'Hồ sơ', exact: true }).waitFor();
      assert.equal(await page.locator('.crm-nav').isVisible(), false);
      await page.getByRole('button', { name: 'Mở menu', exact: true }).click();
      await page.locator('.crm-nav a[href="/orders"]').focus();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.crm-nav').isVisible(), false);
      assert.equal(await page.locator('.crm-nav-toggle').evaluate((node) => node === document.activeElement), true);
      await page.locator('.crm-account summary').focus();
      await page.keyboard.press('Enter');
      await page.locator('.crm-account-menu a[href="/profile"]').waitFor();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.crm-account-menu').isVisible(), false);
      assert.equal(await page.locator('.crm-account summary').evaluate((node) => node === document.activeElement), true);
      await page.locator('.crm-account summary').click();
      await page.locator('.crm-footer').click();
      assert.equal(await page.locator('.crm-account-menu').isVisible(), false);
      if (process.env.CRM_SCREENSHOT_DIR) {
        await page.screenshot({ path: `${process.env.CRM_SCREENSHOT_DIR}/crm-mobile.png`, fullPage: true });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: `${process.env.CRM_SCREENSHOT_DIR}/crm-desktop.png`, fullPage: true });
      }
      await page.context().close();
    });

    await t.test('logout calls the existing contract and failure is not reported as server success', async () => {
      for (const logoutFails of [false, true]) {
        let calls = 0;
        const page = await pageFor(user, { logoutFails, onLogout: () => { calls += 1; } });
        await visit(page, '/home', 'Trang chủ');
        await page.locator('.crm-account summary').click();
        await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
        await page.waitForURL('**/login');
        assert.equal(calls, 1);
        if (logoutFails) await page.getByRole('alert').filter({ hasText: 'Máy chủ chưa xác nhận đăng xuất' }).waitFor();
        await page.context().close();
      }
    });
    assert.deepEqual(errors, [], 'no unhandled React/browser errors');
  } finally { await browser.close(); }
});
