// Vite must be running. This suite mocks HTTP Orders responses, not components.
// PLAYWRIGHT_MODULE=index.mjs path, CHROMIUM_EXECUTABLE optional executable path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { transformSync } from 'esbuild';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core');
const base = process.env.CRM_TEST_URL ?? 'http://127.0.0.1:5173';
const customer = (id) => ({ id, code: `KH${String(id).padStart(5, '0')}`, name: `Khách demo ${id}`, customer_type: 1 });
const item = (id, extra = {}) => ({ id, user_id: 1, customer_id: 4, customer_code: 'KH00004', customer_name: 'Khách demo 4',
  order_code: `DH${String(id).padStart(6, '0')}`, order_date: '2026-01-01', product_name: 'Gói demo', quantity: 2,
  unit_price: '1000', total_amount: '2000', payment_status: 1, paid_amount: '0', note: null, ...extra });
const list = (items = [item(1)], page = 1, total = items.length, totalPages = 1, pageSize = 10) => ({ items,
  pagination: { page, page_size: pageSize, total, total_pages: totalPages }, totals: { total_amount: '2000', paid_amount: '0', remaining_amount: '2000' } });

test('Orders frontend with mocked HTTP', async (t) => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
  const errors = [];
  async function setup(custom = async () => undefined) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const calls = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error' && !/^Failed to load resource:/.test(message.text())) errors.push(message.text()); });
    await page.route(`${base}/api/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/auth/me.php') return route.fulfill({ json: { success: true, data: { id: 1, name: 'Demo User', role: 'user' } } });
      const payload = route.request().method() === 'POST' ? route.request().postDataJSON() : null;
      calls.push({ url, payload });
      const response = await custom({ url, payload, calls });
      let data = response?.data;
      const status = response?.status ?? 200;
      if (!response) {
        if (url.searchParams.get('mode') === 'customers') data = { items: [customer(4), customer(5)], pagination: { page: 1, page_size: 10, total: 2, total_pages: 1 } };
        else if (url.searchParams.has('id')) data = { order: item(Number(url.searchParams.get('id'))) };
        else if (url.pathname.endsWith('index.php')) data = list();
        else if (url.pathname.endsWith('delete.php')) data = { id: payload.id };
        else {
          const total = (BigInt(payload.quantity) * BigInt(payload.unit_price)).toString();
          data = { phase: payload.phase, order: { ...payload, id: payload.phase === 'commit' ? 9 : payload.id ?? null,
            order_code: payload.phase === 'commit' ? 'DH000009' : payload.id ? 'DH000002' : null,
            product_name: payload.product_name.trim(), customer_code: 'KH00004', customer_name: 'Khách demo 4', total_amount: total,
            paid_amount: String(payload.payment_status) === '3' ? total : String(payload.payment_status) === '2' ? payload.paid_amount : '0' } };
        }
      }
      try { await route.fulfill({ status, json: status === 200 ? { success: true, message: 'Đã xử lý.', data } : {
        success: false, message: response?.message ?? 'Lỗi thử nghiệm.', errors: response?.errors ?? {},
      } }); } catch { /* A deliberately delayed request may have been aborted. */ }
    });
    return { page, context, calls };
  }
  async function openForm(page, path = '/orders/new?customer_id=4') {
    await page.goto(base + path);
    await page.getByRole('heading', { name: 'Nhập thông tin', exact: true }).waitFor();
  }
  async function fill(page) {
    await page.getByLabel('Tên sản phẩm', { exact: true }).fill('  Gói demo chuẩn hóa  ');
    await page.getByLabel('Số lượng', { exact: true }).fill('2');
    await page.getByLabel('Đơn giá (đ)', { exact: true }).fill('1000');
  }
  try {
    await t.test('list filters, exact totals, pagination and escaped text', async () => {
      const { page, context, calls } = await setup(async ({ url }) => {
        if (url.searchParams.get('mode') === 'customers') return;
        if (url.pathname.endsWith('index.php')) return { data: { ...list([item(1, { customer_name: '<img src=x onerror=alert(1)>' })], Number(url.searchParams.get('page') ?? 1), 21, 3,
          Number(url.searchParams.get('page_size') ?? 10)), totals: { total_amount: '99999999999999999999', paid_amount: '1000', remaining_amount: '99999999999999998999' } } };
      });
      await page.goto(base + '/orders?payment_status=1,2');
      await page.getByRole('table').waitFor();
      assert.equal(await page.getByRole('checkbox', { name: 'Chưa thanh toán', exact: true }).isChecked(), true);
      assert.equal(await page.locator('tbody img').count(), 0);
      assert.match(await page.locator('.kpis').innerText(), /99\.999\.999\.999\.999\.999\.999/);
      const before = calls.length;
      await page.getByLabel('Khách hàng (mã hoặc tên)', { exact: true }).fill('Alpha');
      await page.waitForTimeout(150); assert.equal(calls.length, before);
      await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
      await page.waitForFunction(() => new URL(location.href).searchParams.get('customer') === 'Alpha');
      await page.getByRole('table').waitFor();
      assert.equal(calls.at(-1).url.searchParams.get('customer'), 'Alpha');
      await page.getByLabel(/Số dòng mỗi trang|Hiển thị/).selectOption('20');
      await page.getByRole('table').waitFor();
      assert.equal(calls.at(-1).url.searchParams.get('page_size'), '20');
      await page.getByRole('button', { name: 'Sau ›', exact: true }).click();
      await page.getByRole('table').waitFor(); assert.equal(calls.at(-1).url.searchParams.get('page'), '2');
      await page.getByRole('button', { name: 'Xóa điều kiện lọc' }).click();
      await page.getByRole('table').waitFor();
      await page.waitForFunction(() => !new URL(location.href).searchParams.has('customer'));
      assert.equal(await page.getByLabel('Khách hàng (mã hoặc tên)', { exact: true }).inputValue(), '');
      await context.close();
    });

    await t.test('delete Cancel/ESC never writes; confirm refreshes empty last page', async () => {
      let removed = false;
      const { page, context, calls } = await setup(async ({ url, payload }) => {
        if (url.pathname.endsWith('delete.php')) { removed = true; return { data: { id: payload.id } }; }
        if (url.pathname.endsWith('index.php')) return { data: list(removed ? [] : [item(1)]) };
      });
      await page.goto(base + '/orders?page=2'); await page.getByRole('table').waitFor();
      await page.getByRole('button', { name: 'Xóa', exact: true }).click();
      await page.getByRole('alertdialog').waitFor(); await page.getByRole('button', { name: 'Hủy', exact: true }).click();
      assert.equal(calls.filter((call) => call.payload).length, 0);
      await page.getByRole('button', { name: 'Xóa', exact: true }).click(); await page.keyboard.press('Escape');
      assert.equal(calls.filter((call) => call.payload).length, 0);
      await page.getByRole('button', { name: 'Xóa', exact: true }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Xóa', exact: true }).click();
      await page.getByText('Không có đơn hàng phù hợp.', { exact: true }).waitFor();
      assert.equal(calls.filter((call) => call.url.pathname.endsWith('delete.php')).length, 1);
      await context.close();
    });

    await t.test('stale filter responses cannot overwrite newer search', async () => {
      const { page, context } = await setup(async ({ url }) => {
        const word = url.searchParams.get('product_name');
        if (word === 'old') await new Promise((resolve) => setTimeout(resolve, 400));
        return { data: list([item(1, { product_name: word || 'Initial' })]) };
      });
      await page.goto(base + '/orders'); await page.getByRole('table').waitFor();
      await page.getByLabel('Tên sản phẩm', { exact: true }).fill('old'); await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
      await page.getByLabel('Tên sản phẩm', { exact: true }).fill('new'); await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
      await page.locator('tbody').getByText('new', { exact: true }).waitFor(); await page.waitForTimeout(500);
      assert.equal(await page.locator('tbody').getByText('old', { exact: true }).count(), 0);
      await context.close();
    });

    await t.test('create three steps, normalized confirmation, BigInt amounts and one in-flight commit', async () => {
      const { page, context, calls } = await setup(async ({ payload }) => { if (payload?.phase === 'commit') await new Promise((resolve) => setTimeout(resolve, 200)); });
      await openForm(page); await fill(page);
      assert.equal(await page.getByLabel('Khách hàng', { exact: true }).inputValue(), '4');
      assert.match(await page.locator('#order-total_amount').innerText(), /2\.000/);
      for (const status of ['1', '3', '4', '2']) {
        await page.getByLabel('Trạng thái thanh toán', { exact: true }).selectOption(status);
        assert.equal(await page.getByLabel('Số tiền đã thanh toán (đ)', { exact: true }).count(), status === '2' ? 1 : 0);
      }
      await page.getByLabel('Số tiền đã thanh toán (đ)', { exact: true }).fill('500');
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByRole('heading', { name: 'Xác nhận thông tin', exact: true }).waitFor();
      assert.equal(calls.filter((call) => call.payload?.phase === 'commit').length, 0);
      await page.getByText('Gói demo chuẩn hóa', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Lưu đơn hàng', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Đang lưu…' }).isDisabled(), true);
      await page.getByRole('heading', { name: 'Hoàn tất', exact: true }).waitFor();
      assert.equal(calls.filter((call) => call.payload?.phase === 'commit').length, 1);
      assert.equal(calls.find((call) => call.payload?.phase === 'commit').payload.paid_amount, '500');
      await page.getByText('DH000009', { exact: true }).waitFor();
      await context.close();
    });

    await t.test('frontend bounds and backend 422 preserve entered data; commit error permits editing', async () => {
      let commits = 0;
      const { page, context, calls } = await setup(async ({ payload }) => {
        if (payload?.phase === 'commit' && ++commits === 1) return { status: 422, errors: { product_name: 'Tên sản phẩm đã thay đổi, kiểm tra lại.' } };
      });
      await openForm(page); await fill(page);
      await page.getByLabel('Số lượng', { exact: true }).fill('1e2');
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByText('Số lượng phải là số nguyên từ 1 đến 100000.', { exact: true }).waitFor();
      assert.equal(calls.filter((call) => call.payload).length, 0);
      await page.getByLabel('Số lượng', { exact: true }).fill('100000');
      await page.getByLabel('Đơn giá (đ)', { exact: true }).fill('1000000000');
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByText('Thành tiền vượt quá giới hạn cho phép.', { exact: true }).waitFor();
      await fill(page); await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByRole('button', { name: 'Lưu đơn hàng', exact: true }).click();
      await page.getByText('Tên sản phẩm đã thay đổi, kiểm tra lại.', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Tên sản phẩm', { exact: true }).inputValue(), '  Gói demo chuẩn hóa  ');
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByRole('button', { name: 'Lưu đơn hàng', exact: true }).click();
      await page.getByRole('heading', { name: 'Hoàn tất', exact: true }).waitFor();
      await context.close();
    });

    await t.test('edit loads existing data, keeps code and handles missing ID and server errors', async () => {
      const { page, context } = await setup(async ({ url, payload }) => {
        if (url.searchParams.get('id') === '999') return { status: 404 };
        if (payload?.phase === 'commit') return { status: 500, message: 'SQL private internals' };
      });
      await openForm(page, '/orders/2/edit');
      await page.getByText('DH000002', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Tên sản phẩm', { exact: true }).inputValue(), 'Gói demo');
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByRole('button', { name: 'Cập nhật đơn hàng', exact: true }).click();
      await page.getByText('Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại.', { exact: true }).waitFor();
      assert.equal(await page.getByText('SQL private internals').count(), 0);
      await page.getByRole('button', { name: 'Sửa lại' }).click();
      assert.equal(await page.getByLabel('Số lượng', { exact: true }).inputValue(), '2');
      await page.goto(base + '/orders/999/edit');
      await page.getByRole('alert').filter({ hasText: 'Không tìm thấy đơn hàng hoặc đơn hàng không còn khả dụng.' }).waitFor();
      await context.close();
    });

    await t.test('customer preselect beyond first page, owned-only invalid ID, search and paging', async () => {
      const { page, context, calls } = await setup(async ({ url }) => {
        if (url.searchParams.get('mode') !== 'customers') return;
        const second = url.searchParams.get('page') === '2' || url.searchParams.get('customer') === 'Target';
        return { data: { items: [customer(second ? 123 : 4)], pagination: { page: second ? 2 : 1, page_size: 10, total: 11, total_pages: 2 } } };
      });
      await openForm(page, '/orders/new?customer_id=123');
      assert.equal(await page.getByLabel('Khách hàng', { exact: true }).inputValue(), '123');
      const count = calls.length; await page.getByLabel('Tìm khách hàng (mã hoặc tên)', { exact: true }).fill('Target');
      await page.waitForTimeout(100); assert.equal(calls.length, count);
      await page.getByRole('button', { name: 'Tìm khách hàng', exact: true }).click();
      await page.getByRole('option', { name: 'KH00123 — Khách demo 123', exact: true }).waitFor({ state: 'attached' });
      await page.goto(base + '/orders/new?customer_id=999');
      await page.getByText('Khách hàng không hợp lệ hoặc không còn khả dụng. Hãy chọn lại.', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Khách hàng', { exact: true }).inputValue(), '');
      assert.equal(await page.locator('option[value="999"]').count(), 0);
      await context.close();
    });

    await t.test('validate 422, list failures, empty results and business 401', async () => {
      const form = await setup(async ({ payload }) => payload?.phase === 'validate' ? { status: 422, errors: { note: 'Ghi chú cần kiểm tra lại.' } } : undefined);
      await openForm(form.page); await fill(form.page);
      await form.page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await form.page.getByText('Ghi chú cần kiểm tra lại.', { exact: true }).waitFor();
      assert.equal(await form.page.getByLabel('Tên sản phẩm', { exact: true }).inputValue(), '  Gói demo chuẩn hóa  ');
      await form.context.close();
      for (const status of [401, 403, 500, 200]) {
        const { page, context } = await setup(async () => status === 200 ? { data: list([]) } : { status, message: 'SQL private' });
        await page.goto(base + '/orders');
        if (status === 401) await page.waitForURL('**/login');
        else if (status === 200) await page.getByText('Không có đơn hàng phù hợp.', { exact: true }).waitFor();
        else await page.getByRole('alert').waitFor();
        assert.equal(await page.getByText('SQL private').count(), 0);
        await context.close();
      }
    });

    await t.test('changing edit IDs ignores a stale detail response; integer previews stay exact', async () => {
      const { page, context } = await setup(async ({ url }) => {
        if (url.searchParams.get('id') === '1') await new Promise((resolve) => setTimeout(resolve, 350));
      });
      await page.goto(base + '/orders/1/edit');
      await page.evaluate(() => { history.pushState({}, '', '/orders/2/edit'); dispatchEvent(new PopStateEvent('popstate')); });
      await page.getByRole('heading', { name: 'Nhập thông tin', exact: true }).waitFor();
      await page.waitForTimeout(450);
      await page.getByText('DH000002', { exact: true }).waitFor();
      assert.equal(await page.getByText('DH000001', { exact: true }).count(), 0);
      const results = await page.evaluate(async () => {
        const { calculateOrderAmounts, validateOrderInput } = await import('/src/pages/orders/OrderFormPage.jsx');
        const input = { customer_id: '4', order_date: '2024-02-29', product_name: 'Demo', quantity: '1000', unit_price: '999999999', payment_status: '3', paid_amount: '', note: '' };
        const amounts = calculateOrderAmounts(input);
        return { total: amounts.total.toString(), paid: amounts.paid.toString(), errors: validateOrderInput(input, '2024-03-01'),
          invalid: validateOrderInput({ ...input, order_date: '2025-02-29', quantity: '1e2' }, '2026-12-12') };
      });
      assert.equal(results.total, '999999999000'); assert.equal(results.paid, results.total);
      assert.deepEqual(results.errors, {}); assert.ok(results.invalid.order_date && results.invalid.quantity);
      await context.close();
    });

    await t.test('real shared ConfirmDialog and Pagination default exports replace fallbacks', async () => {
      const { page, context, calls } = await setup();
      for (const name of ['ConfirmDialog', 'Pagination']) {
        const source = execFileSync('git', ['show', `origin/main:frontend/src/components/common/${name}.jsx`], { encoding: 'utf8' });
        const { code } = transformSync(source, { loader: 'jsx', format: 'esm', jsxFactory: 'React.createElement', banner: 'import React from "/node_modules/.vite/deps/react.js";' });
        await page.route(`${base}/src/components/common/${name}.jsx*`, (route) => route.fulfill({ contentType: 'application/javascript', body: code }));
      }
      await page.goto(base + '/orders'); await page.getByRole('table').waitFor();
      await page.getByRole('button', { name: 'Xóa', exact: true }).click();
      await page.locator('.dialog-backdrop').waitFor();
      await page.getByRole('button', { name: 'Hủy', exact: true }).click();
      assert.equal(calls.filter((call) => call.payload).length, 0);
      assert.equal(await page.getByRole('button', { name: 'Xóa', exact: true }).evaluate((element) => element === document.activeElement), true);
      await context.close();
    });

    await t.test('shared StepBar integration readiness', async (stepTest) => {
      const source = execFileSync('git', ['show', 'origin/main:frontend/src/components/common/StepBar.jsx'], { encoding: 'utf8' });
      let code;
      try {
        ({ code } = transformSync(source, { loader: 'jsx', format: 'esm', jsxFactory: 'React.createElement', banner: 'import React from "/node_modules/.vite/deps/react.js";' }));
      } catch (error) {
        stepTest.skip(`BLOCKED: origin/main StepBar is invalid: ${error.errors?.[0]?.text ?? error.message}`);
        return;
      }
      const { page, context } = await setup();
      await page.route(`${base}/src/components/common/StepBar.jsx*`, (route) => route.fulfill({ contentType: 'application/javascript', body: code }));
      await openForm(page);
      assert.equal(await page.locator('.step-bar__item--active').count(), 1);
      await context.close();
    });

    await t.test('desktop/tablet/mobile remain within viewport with scrolling table', async () => {
      const { page, context } = await setup();
      for (const path of ['/orders', '/orders/new?customer_id=4']) {
        await page.goto(base + path);
        await (path === '/orders' ? page.getByRole('table') : page.getByLabel('Tên sản phẩm', { exact: true })).waitFor();
        for (const width of [1440, 768, 375, 320]) {
          await page.setViewportSize({ width, height: 1000 });
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} overflows at ${width}`);
        }
        if (process.env.CRM_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.CRM_SCREENSHOT_DIR}/${path === '/orders' ? 'orders-list' : 'orders-form'}-mobile.png`, fullPage: true });
      }
      await context.close();
    });
    assert.deepEqual(errors, [], 'no runtime or unexpected console errors');
  } finally { await browser.close(); }
});
