// Real Admin login/API/browser on the private TASK10 database, no interception.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const base = process.env.CRM_TEST_URL;
const out = process.env.CRM_REAL_ARTIFACTS;
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
const records = [];
async function run(name, work) {
  await test(name, async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let status = 'PASS', detail = '';
    try {
      await page.goto(base + '/login');
      await page.locator('#login_id').fill('admin001');
      await page.locator('#password').fill('DemoAdmin2026');
      await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await page.waitForURL('**/admin');
      await page.goto(base + '/admin/users');
      await page.locator('table tbody tr').first().waitFor();
      await work(page, context);
      assert.deepEqual(errors, []);
    } catch (error) { status = 'FAIL'; detail = error.stack; throw error; }
    finally {
      await page.screenshot({ path: out + '/' + name.replaceAll(/[^a-zA-Z0-9]/g, '_') + '.png', fullPage: true });
      records.push({ name, status, detail, errors });
      writeFileSync(out + '/admin-browser-results.json', JSON.stringify(records, null, 2));
      await context.close();
    }
  });
}
try {
  await run('admin list filter and lock unlock real API', async (page, context) => {
    await page.locator('#admin-user-status').selectOption('2');
    let loaded = page.waitForResponse(r => r.url().includes('/api/admin/users.php'));
    await page.getByRole('button', { name: 'Lọc', exact: true }).click();
    assert.equal((await loaded).status(), 200);
    const row = page.locator('tr').filter({ hasText: 'locked@example.test' });
    await row.getByRole('button', { name: 'Mở khóa', exact: true }).click();
    const changed = page.waitForResponse(r => r.url().includes('/api/admin/user_action.php'));
    await page.getByRole('alertdialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
    assert.equal((await changed).status(), 200);
    const users = await (await context.request.get(base + '/api/admin/users.php?status=1')).json();
    assert.ok(users.data.items.some(user => user.id === 4));
    assert.equal((await context.request.post(base + '/api/admin/user_action.php', { data: { id: 4, action: 'lock' } })).status(), 200);
  });
  await run('admin search real results', async page => {
    await page.locator('#admin-user-q').fill('seller.one');
    const loaded = page.waitForResponse(r => r.url().includes('/api/admin/users.php'));
    await page.getByRole('button', { name: 'Lọc', exact: true }).click();
    assert.equal((await loaded).status(), 200);
    await page.getByText('seller.one@example.test', { exact: true }).waitFor();
  });
} finally { await browser.close(); }
