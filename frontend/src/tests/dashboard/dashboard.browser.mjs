// Uses the real React page/shared Axios interceptors with a mocked Axios adapter.
// Auth/me is a UI fixture. This suite does not claim backend authentication.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core');
const base = process.env.CRM_TEST_URL ?? 'http://127.0.0.1:5173';
const empty = { summary: { need_contact_count: 0, overdue_count: 0, unpaid_order_count: 0, unpaid_amount: '0' }, customers: [], orders: [] };
const sample = {
  summary: { need_contact_count: 14, overdue_count: 3, unpaid_order_count: 20, unpaid_amount: '9999999989990001' },
  customers: [
    { id: 12, code: 'KH00012', name: '<script>alert(1)</script>', next_contact_at: '2020-12-31 23:59:59', last_activity_type: 2, overdue_days: 7 },
    { id: 13, code: 'KH00013', name: 'Khách hôm nay', next_contact_at: '2020-01-01 00:00:00', last_activity_type: null, overdue_days: 0 },
  ],
  orders: [{ id: 30, order_code: 'DH000030', customer_id: 12, customer_name: 'Khách đơn hàng',
    order_date: '2024-02-29', total_amount: '999999999000', paid_amount: '1', remaining: '999999998999' }],
};

test('Dashboard with mocked Axios adapter in Chromium', async (t) => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/^Failed to load resource:/.test(message.text())) errors.push(message.text());
  });
  await page.route(`${base}/api/auth/me.php`, (route) => route.fulfill({ json: {
    success: true, message: '', data: { id: 1, email: 'dashboard@example.test', name: 'Dashboard test', role: 'user', avatar: '' },
  } }));
  try {
    const restored = page.waitForResponse(`${base}/api/auth/me.php`);
    // Login now redirects an authenticated identity immediately. Bootstrap on a
    // public page that remains mounted, then install the Axios adapter before Home.
    await page.goto(base + '/register');
    await page.getByRole('heading', { name: 'Đăng ký tài khoản', exact: true }).waitFor();
    await restored;
    await page.evaluate(async (data) => {
      const client = (await import('/src/api/axiosClient.js')).default;
      window.dashboardMock = { data, status: 200, hold: false, pending: [], calls: [] };
      client.defaults.adapter = async (config) => {
        const mock = window.dashboardMock;
        mock.calls.push({ url: config.url, method: config.method, credentials: config.withCredentials, signal: Boolean(config.signal) });
        if (config.url === '/api/customers/index.php') {
          const invalid = !['', '0', '1'].includes(String(config.params?.need_contact ?? ''));
          const response = { config, status: invalid ? 422 : 200, statusText: '', headers: {}, data: invalid
            ? { success: false, message: 'Dữ liệu không hợp lệ.', errors: { need_contact: 'Bộ lọc không hợp lệ.' } }
            : { success: true, message: '', data: { items: [], pagination: { page: 1, page_size: 10, total: 0, total_pages: 1 } } } };
          if (invalid) throw Object.assign(new Error('Fixture validation'), { config, response });
          return response;
        }
        if (config.url !== '/api/dashboard/reminders.php') throw new Error(`Unexpected adapter URL ${config.url}`);
        const status = mock.status;
        const data = mock.hold ? await new Promise((resolve) => mock.pending.push(resolve)) : structuredClone(mock.data);
        const response = { config, status, statusText: '', headers: {}, data: { success: status === 200, message: '', data } };
        if (status !== 200) throw Object.assign(new Error('Fixture failure'), { config, response });
        return response;
      };
      window.history.pushState({}, '', '/home');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, sample);

    await t.test('unwrapped envelope, exact large VND, server calendar labels and escaped names', async () => {
      await page.getByRole('table').first().waitFor();
      assert.equal(await page.locator('.kpi .v').nth(0).innerText(), '14');
      assert.equal(await page.locator('.kpi .v').nth(2).innerText(), '20');
      assert.match(await page.locator('.kpi .v').nth(3).innerText(), /9\.999\.999\.989\.990\.001/);
      await page.getByText('Quá hạn 7 ngày', { exact: true }).waitFor();
      await page.getByText('Hôm nay', { exact: true }).waitFor();
      await page.getByText('Gặp mặt', { exact: true }).waitFor();
      await page.getByText('Chưa chăm sóc', { exact: true }).waitFor();
      await page.getByText('2020-12-31 23:59', { exact: true }).waitFor();
      await page.getByText('2024-02-29', { exact: true }).waitFor();
      await page.getByText('<script>alert(1)</script>', { exact: true }).waitFor();
      assert.equal(await page.locator('main script').count(), 0);
      const calls = await page.evaluate(() => window.dashboardMock.calls);
      assert.ok(calls.length > 0);
      assert.ok(calls.every((call) => call.method === 'get' && call.credentials && call.signal));
    });
    await t.test('customer/order links and exact filter query parameters', async () => {
      for (const href of ['/customers/12', '/customers/13', '/orders/30/edit', '/customers?need_contact=1',
        '/orders?payment_status=1,2', '/customers/new', '/customers/import', '/orders/new', '/report', '/profile']) {
        assert.ok(await page.locator(`a[href="${href}"]`).count(), href);
      }
      assert.equal(await page.locator('header').count(), 1);
      assert.equal(await page.locator('.crm-nav').count(), 1);
    });
    await t.test('1440/768/375/320px fit page; tables scroll inside their regions', async () => {
      for (const width of [1440, 768, 375, 320]) {
        await page.setViewportSize({ width, height: 1000 });
        const dimensions = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: innerWidth }));
        assert.ok(dimensions.page <= dimensions.width, JSON.stringify(dimensions));
        const regions = page.getByRole('region', { name: 'Khách cần chăm sóc', exact: true });
        await regions.focus();
        assert.equal(await regions.evaluate((element) => document.activeElement === element), true);
        await page.screenshot({ path: join(tmpdir(), `crm-dashboard-${width}.png`), fullPage: true });
      }
    });
    await t.test('loading and newer refresh wins even if older adapter resolves last', async () => {
      await page.evaluate(() => { window.dashboardMock.hold = true; });
      await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Đang tải nhắc việc' }).waitFor();
      await page.waitForFunction(() => window.dashboardMock.pending.length === 1);
      await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
      await page.waitForFunction(() => window.dashboardMock.pending.length === 2);
      await page.evaluate((data) => window.dashboardMock.pending[1](data), empty);
      await page.getByText('Không có đơn hàng còn nợ.', { exact: true }).waitFor();
      await page.evaluate((data) => window.dashboardMock.pending[0](data), sample);
      // Await both adapter resolutions and React commits, without a timing-only sleep.
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.getByText('Không có đơn hàng còn nợ.', { exact: true }).count(), 1);
      assert.equal(await page.getByText('Không có khách hàng cần chăm sóc hôm nay.', { exact: true }).count(), 1);
      assert.equal(await page.getByRole('table').count(), 0);
    });
    await t.test('generic error, retry, and empty zero totals', async () => {
      await page.evaluate(() => Object.assign(window.dashboardMock, { hold: false, status: 500 }));
      await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: 'Không thể tải nhắc việc' }).waitFor();
      await page.evaluate((data) => Object.assign(window.dashboardMock, { status: 200, data }), empty);
      await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await page.getByText('Không có đơn hàng còn nợ.', { exact: true }).waitFor();
      assert.deepEqual(await page.locator('.kpi .v').allTextContents(), ['0', '0', '0', '0 ₫']);
    });
    await t.test('defensive ten-row limit and safe unmount while request is pending', async () => {
      const many = structuredClone(sample);
      many.customers = Array.from({ length: 14 }, (_, id) => ({ ...sample.customers[0], id: id + 100 }));
      many.orders = Array.from({ length: 14 }, (_, id) => ({ ...sample.orders[0], id: id + 100 }));
      await page.evaluate((data) => { window.dashboardMock.data = data; }, many);
      await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
      await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 20);
      assert.equal(await page.getByRole('table').nth(0).locator('tbody tr').count(), 10);
      assert.equal(await page.getByRole('table').nth(1).locator('tbody tr').count(), 10);
      await page.evaluate(() => { window.dashboardMock.hold = true; window.dashboardMock.pending = []; });
      await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
      await page.waitForFunction(() => window.dashboardMock.pending.length === 1);
      await page.getByRole('region', { name: 'Truy cập nhanh' }).locator('a[href="/customers"]').click();
      await page.getByRole('heading', { name: 'Khách hàng', exact: true }).waitFor();
      await page.evaluate((data) => window.dashboardMock.pending[0](data), sample);
      assert.equal(new URL(page.url()).pathname, '/customers');
      assert.equal(await page.locator('.kpis').count(), 0);
    });
    await t.test('business 401 uses the shared Axios/AuthContext session redirect', async () => {
      await page.evaluate(() => Object.assign(window.dashboardMock, { hold: false, status: 401 }));
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.locator('.crm-nav a[href="/home"]').click();
      await page.waitForURL('**/login');
      await page.getByRole('heading', { name: 'Đăng nhập', exact: true }).waitFor();
    });
    assert.deepEqual(errors, []);
  } finally { await context.close(); await browser.close(); }
});
