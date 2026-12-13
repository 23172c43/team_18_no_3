import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core');
const base = process.env.CRM_TEST_URL;
const php = process.env.CRM_REAL_PHP;
if (!base || !php || !process.env.CRM_REAL_COOKIE) throw new Error('Run with run_real.py to create an isolated test environment.');

test('Orders UI with real PHP/MariaDB and CLI session fixture', async (t) => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies([{ name: 'PHPSESSID', value: process.env.CRM_REAL_COOKIE.split('=')[1], url: base }]);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [], writes = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => { if (msg.type() === 'error' && !/^Failed to load resource:/.test(msg.text())) errors.push(msg.text()); });
  await page.route(`${base}/api/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me.php') return route.fulfill({ json: { success: true, data: { id: 1, name: 'Demo Seller One', role: 'user' } } });
    assert.match(url.pathname, /^\/api\/orders\/(index|save|delete)\.php$/);
    if (route.request().method() === 'POST') writes.push({ path: url.pathname, payload: route.request().postDataJSON() });
    const response = await route.fetch({ url: php + url.pathname + url.search });
    await route.fulfill({ response });
  });
  const backend = (query = '') => page.evaluate(async (query) => (await fetch('/api/orders/index.php' + query)).json(), query);
  let orderId, orderCode;
  try {
    await t.test('seed list and full-filter totals come from real Orders SQL', async () => {
      await page.goto(base + '/orders?payment_status=1,2');
      await page.getByRole('table').waitFor();
      assert.match(await page.locator('.kpis').innerText(), /4\.500\.000/);
      assert.match(await page.locator('.kpis').innerText(), /3\.500\.000/);
      assert.equal((await backend()).data.pagination.total, 6);
    });
    await t.test('preselect and validate perform no writes; commit creates real order and converts Lead', async () => {
      await page.goto(base + '/orders/new?customer_id=4');
      await page.getByRole('heading', { name: 'Nhập thông tin', exact: true }).waitFor();
      assert.equal(await page.getByLabel('Khách hàng', { exact: true }).inputValue(), '4');
      await page.getByLabel('Tên sản phẩm', { exact: true }).fill('  Browser E2E hỗ trợ  ');
      await page.getByLabel('Số lượng', { exact: true }).fill('2');
      await page.getByLabel('Đơn giá (đ)', { exact: true }).fill('1000');
      await page.getByLabel('Trạng thái thanh toán', { exact: true }).selectOption('2');
      await page.getByLabel('Số tiền đã thanh toán (đ)', { exact: true }).fill('500');
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByRole('heading', { name: 'Xác nhận thông tin', exact: true }).waitFor();
      await page.getByText('Browser E2E hỗ trợ', { exact: true }).waitFor();
      assert.equal((await backend()).data.pagination.total, 6);
      assert.equal((await backend('?mode=customers&customer=KH00004')).data.items[0].customer_type, 1);
      await page.getByRole('button', { name: 'Lưu đơn hàng', exact: true }).click();
      await page.getByRole('heading', { name: 'Hoàn tất', exact: true }).waitFor();
      const created = (await backend('?product_name=Browser%20E2E')).data.items[0];
      orderId = created.id; orderCode = created.order_code;
      assert.equal(created.total_amount, '2000'); assert.equal(created.paid_amount, '500');
      assert.equal(created.product_name, 'Browser E2E hỗ trợ');
      assert.equal((await backend()).data.pagination.total, 7);
      assert.equal((await backend('?mode=customers&customer=KH00004')).data.items[0].customer_type, 2);
    });
    await t.test('edit loads and commits actual data, preserving generated code', async () => {
      assert.ok(orderId);
      await page.goto(`${base}/orders/${orderId}/edit`);
      await page.getByRole('heading', { name: 'Nhập thông tin', exact: true }).waitFor();
      assert.equal(await page.getByLabel('Tên sản phẩm', { exact: true }).inputValue(), 'Browser E2E hỗ trợ');
      await page.getByLabel('Số lượng', { exact: true }).fill('3');
      await page.getByLabel('Trạng thái thanh toán', { exact: true }).selectOption('3');
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByRole('button', { name: 'Cập nhật đơn hàng', exact: true }).click();
      await page.getByRole('heading', { name: 'Hoàn tất', exact: true }).waitFor();
      const saved = (await backend(`?id=${orderId}`)).data.order;
      assert.equal(saved.total_amount, '3000'); assert.equal(saved.paid_amount, '3000'); assert.equal(saved.order_code, orderCode);
    });
    await t.test('foreign customer and missing order are rejected using real data', async () => {
      await page.goto(base + '/orders/new?customer_id=5');
      await page.getByText('Khách hàng không hợp lệ hoặc không còn khả dụng. Hãy chọn lại.', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Khách hàng', { exact: true }).inputValue(), '');
      await page.goto(base + '/orders/999999/edit');
      await page.getByRole('alert').filter({ hasText: 'Không tìm thấy đơn hàng' }).waitFor();
    });
    await t.test('delete Cancel is read-only; confirm removes real row and refreshes totals', async () => {
      await page.goto(base + '/orders?product_name=Browser%20E2E');
      await page.getByRole('table').waitFor();
      const before = writes.filter((write) => write.path.endsWith('delete.php')).length;
      await page.getByRole('button', { name: 'Xóa', exact: true }).click();
      await page.getByRole('button', { name: 'Hủy', exact: true }).click();
      assert.equal(writes.filter((write) => write.path.endsWith('delete.php')).length, before);
      assert.equal((await backend()).data.pagination.total, 7);
      await page.getByRole('button', { name: 'Xóa', exact: true }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Xóa', exact: true }).click();
      await page.getByText('Không có đơn hàng phù hợp.', { exact: true }).waitFor();
      assert.equal((await backend()).data.pagination.total, 6);
      assert.equal((await backend('?mode=customers&customer=KH00004')).data.items[0].customer_type, 2);
      assert.equal(writes.filter((write) => write.payload.phase === 'commit').length, 2);
      assert.equal(writes.filter((write) => write.path.endsWith('delete.php')).length, before + 1);
    });
    assert.deepEqual(errors, []);
    if (process.env.CRM_REAL_ARTIFACTS) await page.screenshot({ path: process.env.CRM_REAL_ARTIFACTS + '/orders-real-final.png', fullPage: true });
  } finally { await context.close(); await browser.close(); }
});
