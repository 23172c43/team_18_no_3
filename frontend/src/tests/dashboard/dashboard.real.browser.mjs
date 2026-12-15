// Real Dashboard/Orders HTTP + SQL. Only auth/me is a fixture; CLI sessions are real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core');
const base = process.env.CRM_TEST_URL, php = process.env.CRM_REAL_PHP;
if (!base || !php || !process.env.CRM_REAL_COOKIE) throw new Error('Use run_real.py for an isolated DB and CLI sessions.');

test('Dashboard with real PHP/MariaDB and CLI session fixtures', async (t) => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
  const errors = [];
  async function pageFor(id, cookie) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    if (cookie) await context.addCookies([{ name: 'PHPSESSID', value: cookie.split('=')[1], url: base }]);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !/^Failed to load resource:/.test(message.text())) errors.push(message.text());
    });
    await page.route(`${base}/api/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/auth/me.php') return route.fulfill({ json: {
        success: true, message: '', data: { id, name: `Fixture User ${id}`, role: 'user', avatar: '' },
      } });
      assert.equal(route.request().method(), 'GET');
      assert.ok(['/api/dashboard/reminders.php', '/api/orders/index.php', '/api/customers/index.php'].includes(url.pathname), url.pathname);
      const response = await route.fetch({ url: php + url.pathname + url.search });
      return route.fulfill({ response });
    });
    return page;
  }
  try {
    await t.test('user1 renders actual reminders/debt; destination filters retain query', async () => {
      const page = await pageFor(1, process.env.CRM_REAL_COOKIE);
      try {
        await page.goto(base + '/home');
        await page.getByRole('table').first().waitFor();
        assert.deepEqual(await page.locator('.kpi .v').allTextContents(), ['2', '2', '2', '3.500.000 ₫']);
        assert.equal(await page.getByRole('table').nth(0).locator('tbody tr').count(), 2);
        await page.getByText('Gặp mặt', { exact: true }).waitFor();
        await page.getByText('Nhắn tin', { exact: true }).waitFor();
        const response = await page.evaluate(async () => (await fetch('/api/dashboard/reminders.php?user_id=2')).json());
        assert.deepEqual(response.data.orders.map((row) => row.id), [2, 5]);
        assert.equal(response.data.summary.unpaid_amount, '3500000');
        await page.screenshot({ path: process.env.CRM_REAL_ARTIFACTS + '/dashboard-real-user1.png', fullPage: true });
        await page.locator('a[href="/customers?need_contact=1"]').click();
        await page.getByRole('heading', { name: 'Khách hàng', exact: true }).waitFor();
        assert.equal(new URL(page.url()).searchParams.get('need_contact'), '1');
        // This case checks Dashboard navigation only. The independent postmerge
        // regression requires Customers to render successfully and stays red on
        // the real boolean serialization bug; no 422 is replaced with fake data.
        await page.locator('.crm-nav a[href="/home"]').click();
        await page.locator('a[href="/orders?payment_status=1,2"]').click();
        await page.getByRole('table').waitFor();
        assert.equal(new URL(page.url()).searchParams.get('payment_status'), '1,2');
        assert.equal(await page.locator('tbody tr').count(), 2);
      } finally { await page.context().close(); }
    });
    await t.test('user2 receives its own real customer and debt despite user_id query', async () => {
      const page = await pageFor(2, process.env.CRM_REAL_COOKIE_TWO);
      try {
        await page.goto(base + '/home');
        await page.getByRole('table').first().waitFor();
        assert.deepEqual(await page.locator('.kpi .v').allTextContents(), ['1', '1', '1', '1.500.000 ₫']);
        const response = await page.evaluate(async () => (await fetch('/api/dashboard/reminders.php?user_id=1')).json());
        assert.deepEqual(response.data.customers.map((row) => row.id), [5]);
        assert.deepEqual(response.data.orders.map((row) => row.id), [8]);
        assert.equal(response.data.customers[0].last_activity_type, 5);
      } finally { await page.context().close(); }
    });
    await t.test('missing real session returns HTTP 401 and shared auth redirects to login', async () => {
      const page = await pageFor(1, null); // UI fixture is intentionally stale.
      try {
        const denied = page.waitForResponse((response) => response.url().includes('/api/dashboard/reminders.php') && response.status() === 401);
        await page.goto(base + '/home');
        await denied;
        await page.waitForURL('**/login');
        await page.getByRole('heading', { name: 'Đăng nhập', exact: true }).waitFor();
      } finally { await page.context().close(); }
    });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
