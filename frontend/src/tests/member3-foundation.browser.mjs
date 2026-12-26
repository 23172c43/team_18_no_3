// Run Vite on 127.0.0.1:5173, then node --test this file.
// Requires an existing playwright-core installation (PLAYWRIGHT_MODULE may point
// to its index.mjs) and Chromium (optional CHROMIUM_EXECUTABLE). No app deps added.
// Auth responses below are UI fixtures, never evidence of backend authorization.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { transformSync } from 'esbuild';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core');
const baseURL = process.env.CRM_TEST_URL ?? 'http://127.0.0.1:5173';
const user = { id: 1, name: 'Tài khoản kiểm thử', email: 'test@example.test', role: 'user', avatar: '', login_at: '2026-12-13 09:41' };
const admin = { id: 1, login_id: 'admin-test', role: 'admin', login_at: '2026-12-13 09:41' };

test('Member 3 React foundation in Chromium', async (t) => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
  const errors = [];
  const consoleErrors = [];
  async function pageFor(identity, options = {}) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      // 401/404/500 are deliberate HTTP fixtures below. React/import/runtime
      // errors must still fail the suite; expected HTTP resource logs are omitted.
      if (message.type() === 'error' && !/^Failed to load resource:/.test(message.text())) consoleErrors.push(message.text());
    });
    await page.route(`${baseURL}/api/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/auth/me.php') {
        await options.meGate;
        return route.fulfill({ status: identity ? 200 : 401, json: { success: Boolean(identity), message: identity ? '' : 'Vui lòng đăng nhập.', data: identity } });
      }
      if (url.pathname === '/api/auth/login.php') {
        assert.equal(route.request().method(), 'POST');
        const input = route.request().postDataJSON();
        assert.equal(input.login_id, options.loginIdentity?.email ?? options.loginIdentity?.login_id);
        assert.equal(input.password, 'FixturePassword2026');
        identity = options.loginIdentity;
        return route.fulfill({ json: { success: true, message: 'Đăng nhập thành công.', data: identity } });
      }
      if (url.pathname === '/api/auth/logout.php') {
        assert.equal(route.request().method(), 'POST');
        options.onLogout?.();
        if (!options.logoutFails) identity = null;
        return route.fulfill({ status: options.logoutFails ? 500 : 200, json: options.logoutFails
          ? { success: false, message: 'Fixture logout failure.' }
          : { success: true, message: 'Đã đăng xuất.', data: null } });
      }
      if (url.pathname === '/api/orders/index.php' && options.expireSession && url.searchParams.has('foundation_expire')) {
        identity = null;
        return route.fulfill({ status: 401, json: { success: false, message: 'Phiên đã hết hạn.' } });
      }
      // Routing/layout tests now mount real Orders/Dashboard/Profile pages.
      // Supply their read contracts, keeping business authorization in PHP suites.
      if (url.pathname === '/api/dashboard/reminders.php') return route.fulfill({ json: {
        success: true, message: '', data: { summary: { need_contact_count: 0, overdue_count: 0,
          unpaid_order_count: 0, unpaid_amount: '0' }, customers: [], orders: [] },
      } });
      if (url.pathname === '/api/user/profile.php') return route.fulfill({ json: { success: true, message: '', data: identity } });
      if (url.pathname === '/api/admin/users.php') return route.fulfill({ json: {
        success: true, message: '', data: { items: [],
          summary: { total: 0, active: 0, pending: 0, locked: 0, reset_requested: 0 },
          pagination: { page: 1, page_size: 10, total: 0, total_pages: 1 } },
      } });
      // Core pages now perform real reads on mount; route/layout fixtures model
      // those envelopes without claiming to exercise Core business behavior.
      if (url.pathname === '/api/user/activate.php') return route.fulfill({ json: {
        success: true, message: 'Kích hoạt tài khoản thành công.', data: { email: 'fixture@example.test', name: 'Fixture' },
      } });
      if (url.pathname === '/api/report/index.php') return route.fulfill({ json: {
        success: true, message: '', data: { from: '2026-01', to: '2026-01', months: ['2026-01'], has_data: false,
          kpi: { total_customers: 0, new_customers: 0, conversion_rate: null, revenue: '0', orders: 0,
            aov: null, receivable: '0' }, new_customers: [0], converted: [0], total_customers: [0],
          revenue: ['0'], paid: ['0'], orders: [0], top_customers: [] },
      } });
      const customer = { id: 123, code: 'KH00123', name: 'Routing fixture', customer_type: 1,
        email: 'customer@example.test', phone: null, facebook_url: null, note: null,
        next_contact_at: null, converted_at: null, created: '2026-01-01 10:00:00' };
      if (url.pathname === '/api/customers/index.php') {
        const needContact = url.searchParams.get('need_contact');
        if (needContact && !['0', '1'].includes(needContact)) return route.fulfill({ status: 422, json: {
          success: false, message: 'Dữ liệu không hợp lệ.', errors: { need_contact: 'Bộ lọc không hợp lệ.' },
        } });
        return route.fulfill({ json: { success: true, message: '', data: url.searchParams.has('id')
          ? { customer } : { items: [], pagination: { page: 1, page_size: 10, total: 0, total_pages: 1 } } } });
      }
      if (url.pathname === '/api/customers/detail.php') return route.fulfill({ json: { success: true, message: '',
        data: { customer, stats: { order_count: 0, revenue: '0', paid: '0', remaining: '0',
          last_activity_at: null, next_contact_at: null }, activities: [], orders: [] } } });
      if (url.pathname === '/api/orders/index.php') {
        const customer = { id: 123, code: 'KH00123', name: 'Routing fixture', customer_type: 1 };
        const data = url.searchParams.has('id') ? { order: { id: 123, order_code: 'DH000123', customer_id: 123,
          customer_code: customer.code, customer_name: customer.name, order_date: '2026-01-01', product_name: 'Routing fixture',
          quantity: 1, unit_price: '1000', total_amount: '1000', paid_amount: '0', payment_status: 1, note: null } }
          : { items: url.searchParams.get('mode') === 'customers' ? [customer] : [],
            pagination: { page: 1, page_size: 10, total: url.searchParams.get('mode') === 'customers' ? 1 : 0, total_pages: 1 },
            totals: { total_amount: '0', paid_amount: '0', remaining_amount: '0' } };
        return route.fulfill({ json: { success: true, message: '', data } });
      }
      errors.push(`Unexpected API call: ${url.pathname}`);
      return route.fulfill({ status: 501, json: { success: false, message: 'Missing test fixture.' } });
    });
    return page;
  }
  async function visit(page, path, heading) {
    await page.goto(`${baseURL}${path}`);
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
  }
  try {
    await t.test('login fixture returns identity directly and me restores User/Admin header', async () => {
      for (const identity of [user, admin]) {
        const page = await pageFor(null, { loginIdentity: identity });
        try {
          await visit(page, '/login', 'Đăng nhập');
          await page.locator('#login_id').fill(identity.email ?? identity.login_id);
          await page.locator('#password').fill('FixturePassword2026');
          await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
          await page.waitForURL(identity.role === 'admin' ? '**/admin' : '**/home');
          await page.reload();
          await page.locator('.crm-account-name').waitFor();
          assert.equal(await page.locator('.crm-account-name').innerText(), identity.name ?? identity.login_id);
        } finally { await page.context().close(); }
      }
    });
    await t.test('public routes render while session restoration is still pending', async () => {
      let release;
      const meGate = new Promise((resolve) => { release = resolve; });
      const page = await pageFor(null, { meGate });
      try {
        for (const [path, title] of [['/login', 'Đăng nhập'], ['/register', 'Đăng ký tài khoản'],
          ['/activate?token=demo', 'Kích hoạt tài khoản'], ['/forgot-password', 'Quên mật khẩu']]) {
          await visit(page, path, title);
          assert.equal(new URL(page.url()).pathname, path.split('?')[0]);
          assert.equal(new URL(page.url()).search, path.includes('?') ? `?${path.split('?')[1]}` : '');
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
        // CustomerDetail now titles the page with the loaded customer's name.
        const implementedTitle = { 'customers/CustomerDetailPage': 'Routing fixture',
          'customers/CustomerImportPage': 'Import khách hàng từ CSV' };
        await visit(page, route.path.replace(':id', '123'), implementedTitle[route.page] ?? route.title);
      }
      await visit(page, '/orders/new?customer_id=123', 'Thêm đơn hàng');
      assert.equal(new URL(page.url()).search, '?customer_id=123');
      await visit(page, '/customers?need_contact=1', 'Khách hàng');
      assert.equal(await page.locator('.crm-nav a[aria-current="page"]').textContent(), 'Khách hàng');
      assert.equal(await page.locator('.crm-nav a').count(), 5);
      await visit(page, '/orders?payment_status=1,2', 'Đơn hàng');
      assert.equal(new URL(page.url()).searchParams.get('payment_status'), '1,2');
      await visit(page, '/not-a-route', 'Không tìm thấy trang');
      await page.context().close();
    });

    await t.test('protected routes wait for session restoration; business 401 expires the UI session', async () => {
      let release;
      const meGate = new Promise((resolve) => { release = resolve; });
      const page = await pageFor(user, { meGate, expireSession: true });
      try {
        await page.goto(`${baseURL}/orders/new?customer_id=123`);
        await page.locator('.page-loading').waitFor();
        assert.equal(new URL(page.url()).pathname, '/orders/new');
        assert.equal(await page.getByRole('heading', { name: 'Thêm đơn hàng' }).count(), 0);
        release();
        await page.getByRole('heading', { name: 'Thêm đơn hàng' }).waitFor();
        assert.equal(new URL(page.url()).search, '?customer_id=123');
        const status = await page.evaluate(async () => {
          const { default: client } = await import('/src/api/axiosClient.js');
          try { await client.get('/api/orders/index.php?foundation_expire=1'); } catch (error) { return error.status; }
        });
        assert.equal(status, 401);
        await page.waitForURL('**/login');
        await page.getByRole('heading', { name: 'Đăng nhập', exact: true }).waitFor();
        // state.from must keep pathname AND search so post-login return restores
        // the original query string (e.g. ?customer_id=123).
        assert.equal(await page.evaluate(() => history.state?.usr?.from), '/orders/new?customer_id=123');
      } finally { release(); await page.context().close(); }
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
      await page.locator('.crm-nav').getByRole('link', { name: 'Quản lý user', exact: true }).click();
      await page.getByRole('heading', { name: 'Quản lý user', exact: true }).waitFor();
      assert.equal(await page.locator('.crm-nav a[aria-current="page"]').count(), 1);
      await page.locator('.crm-account summary').click();
      assert.equal(await page.locator('.crm-account-menu a[href="/profile"]').count(), 0);
      // Spec (No3 Header): first line of the account menu is the login time.
      assert.equal(await page.locator('.crm-account-menu .hint').first().textContent(), '2026-12-13 09:41');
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
      // Login time is the first line of the user account menu too (spec No3).
      assert.equal(await page.locator('.crm-account-menu .hint').first().textContent(), '2026-12-13 09:41');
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

    await t.test('styles integrate actual member2 components from origin/main without merging', async () => {
      const page = await pageFor(user);
      const ref = process.env.CRM_MEMBER2_REF ?? 'origin/main';
      // Resolve the app's React instance even with a temporary Vite cacheDir.
      const transformedAuth = await (await fetch(`${baseURL}/src/context/AuthContext.jsx`)).text();
      const reactURL = transformedAuth.match(/from\s+["']([^"']*\/react\.js(?:\?[^"']*)?)["']/)?.[1];
      assert.ok(reactURL, 'Vite exposes the actual optimized React module URL');
      for (const name of ['ConfirmDialog', 'ImageModal', 'Pagination']) {
        const source = execFileSync('git', ['show', `${ref}:frontend/src/components/common/${name}.jsx`], { encoding: 'utf8' });
        const { code } = transformSync(source, { loader: 'jsx', format: 'esm', jsxFactory: 'React.createElement',
          banner: `import React from ${JSON.stringify(reactURL)};` });
        await page.route(`${baseURL}/__member2/${name}.js`, (route) => route.fulfill({ contentType: 'application/javascript', body: code }));
      }
      const fixture = `import React from ${JSON.stringify(reactURL)};
        import ConfirmDialog from '/__member2/ConfirmDialog.js';
        import ImageModal from '/__member2/ImageModal.js';
        import Pagination from '/__member2/Pagination.js';
        export default function Fixture() {
          const [confirm,setConfirm]=React.useState(true), [image,setImage]=React.useState(false);
          return <section className="blk"><h1>Member2 integration</h1>
            <Pagination page={2} totalPages={8} pageSize={10} onPageSizeChange={()=>{}}/>
            <button className="button button--primary" onClick={()=>setImage(true)}>Open image</button>
            <ConfirmDialog open={confirm} onCancel={()=>setConfirm(false)} onConfirm={()=>setConfirm(false)}/>
            <ImageModal open={image} src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3C/svg%3E" onClose={()=>setImage(false)}/>
          </section>;
        }`;
      const { code } = transformSync(fixture, { loader: 'jsx', format: 'esm', jsxFactory: 'React.createElement' });
      await page.route(`${baseURL}/src/pages/user/UserHomePage.jsx*`, (route) => route.fulfill({ contentType: 'application/javascript', body: code }));
      await visit(page, '/home', 'Member2 integration');
      assert.equal(await page.locator('.dialog-backdrop').evaluate((node) => getComputedStyle(node).position), 'fixed');
      assert.equal(await page.locator('.button--primary').first().evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(43, 138, 219)');
      for (const width of [1440, 768, 375, 320]) {
        await page.setViewportSize({ width, height: 900 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `member2 overflow at ${width}`);
        const box = await page.locator('.dialog').boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width, `dialog outside viewport at ${width}`);
      }
      await page.getByRole('button', { name: 'Hủy', exact: true }).click();
      assert.equal(await page.locator('.dialog-backdrop').count(), 0);
      assert.equal(await page.locator('.pagination button[aria-current="page"]').textContent(), '2');
      await page.getByRole('button', { name: 'Open image' }).click();
      assert.equal(await page.locator('.image-modal').evaluate((node) => getComputedStyle(node).position), 'fixed');
      await page.getByRole('button', { name: 'Đóng', exact: true }).click();
      assert.equal(await page.locator('.image-modal').count(), 0);
      await page.context().close();
    });

    await t.test('member2 StepBar source can be compiled for integration', (stepTest) => {
      const ref = process.env.CRM_MEMBER2_REF ?? 'origin/main';
      const source = execFileSync('git', ['show', `${ref}:frontend/src/components/common/StepBar.jsx`], { encoding: 'utf8' });
      try {
        transformSync(source, { loader: 'jsx', format: 'esm' });
      } catch (error) {
        // Report the external blocker explicitly; never repair another owner's
        // source in memory and then claim that their real component passed.
        stepTest.skip(`BLOCKED by ${ref}:StepBar.jsx: ${error.errors?.[0]?.text ?? error.message}`);
      }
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
    assert.deepEqual(consoleErrors, [], 'no unexpected browser console errors');
  } finally { await browser.close(); }
});
