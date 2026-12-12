// Actual Profile/Password PHP and static avatars. Auth/me alone is an adapter fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core');
const base = process.env.CRM_TEST_URL, php = process.env.CRM_REAL_PHP;
if (!base || !php || !process.env.CRM_REAL_COOKIE) throw new Error('Use run_real.py for a private DB and real CLI session.');

test('Profile UI with real PHP/MariaDB, uploads and rotated session', async (t) => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies([{ name: 'PHPSESSID', value: process.env.CRM_REAL_COOKIE.split('=')[1], url: base }]);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/^Failed to load resource:/.test(message.text())) errors.push(message.text());
  });
  // No interception of multipart/Password/static assets: use the private Vite proxy.
  // Chromium's intercepted postData omits file bytes, so route.fetch is unsuitable
  // for forwarding real file uploads. Auth/me alone uses this test adapter.
  await page.route(`${base}/api/auth/me.php`, async (route) => {
    const response = await route.fetch({ url: php + '/api/user/profile.php' });
    return route.fulfill({ response });
  });
  const profileForm = page.getByRole('form', { name: 'Cập nhật hồ sơ', exact: true });
  const passwordForm = page.getByRole('form', { name: 'Đổi mật khẩu', exact: true });
  try {
    await t.test('real profile, multipart PNG upload and header synchronized through me fixture', async () => {
      await page.goto(base + '/profile');
      await page.getByLabel('Email', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Email', { exact: true }).inputValue(), 'seller.one@example.test');
      await page.getByLabel('Tên hiển thị').fill('Nguyễn Browser Profile');
      await page.getByLabel('Avatar', { exact: true }).setInputFiles(process.env.CRM_PROFILE_PNG);
      await page.getByRole('img', { name: 'Xem trước avatar' }).waitFor();
      const saved = page.waitForResponse((response) => response.url().endsWith('/api/user/profile.php') && response.request().method() === 'POST');
      await profileForm.getByRole('button', { name: 'Cập nhật', exact: true }).click();
      const savedResponse = await saved;
      assert.equal(savedResponse.status(), 200, await savedResponse.text());
      await page.getByText('Đã cập nhật hồ sơ.', { exact: true }).waitFor();
      await page.locator('.crm-account-name').filter({ hasText: 'Nguyễn Browser Profile' }).waitFor();
      await page.waitForFunction(() => document.querySelector('.crm-avatar img')?.naturalWidth > 0);
      const data = await page.evaluate(async () => (await fetch('/api/user/profile.php?user_id=2')).json());
      assert.equal(data.data.name, 'Nguyễn Browser Profile');
      assert.match(data.data.avatar, /^u1_[a-f0-9]{32}\.png$/);
      assert.equal(Object.hasOwn(data.data, 'password'), false);
      await page.screenshot({ path: process.env.CRM_REAL_ARTIFACTS + '/profile-real-upload.png', fullPage: true });
    });
    await t.test('wrong password returns real 422 and keeps inputs/session', async () => {
      await page.getByLabel('Mật khẩu hiện tại', { exact: true }).fill('WrongDemo2026');
      await page.getByLabel('Mật khẩu mới', { exact: true }).fill('BrowserChanged2026');
      await page.getByLabel('Nhập lại mật khẩu mới', { exact: true }).fill('BrowserChanged2026');
      await passwordForm.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
      await page.getByText('Mật khẩu hiện tại không đúng.', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Mật khẩu hiện tại', { exact: true }).inputValue(), 'WrongDemo2026');
      assert.equal((await context.cookies()).find((cookie) => cookie.name === 'PHPSESSID').value, process.env.CRM_REAL_COOKIE.split('=')[1]);
    });
    await t.test('successful real password change rotates browser cookie and keeps profile access', async () => {
      await page.getByLabel('Mật khẩu hiện tại', { exact: true }).fill('DemoCrm2026');
      await passwordForm.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
      await page.getByText('Đã đổi mật khẩu.', { exact: true }).waitFor();
      assert.notEqual((await context.cookies()).find((cookie) => cookie.name === 'PHPSESSID').value, process.env.CRM_REAL_COOKIE.split('=')[1]);
      for (const field of ['Mật khẩu hiện tại', 'Mật khẩu mới', 'Nhập lại mật khẩu mới']) {
        assert.equal(await page.getByLabel(field, { exact: true }).inputValue(), '');
      }
      await page.reload();
      await page.getByLabel('Email', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Tên hiển thị').inputValue(), 'Nguyễn Browser Profile');
      assert.equal(new URL(page.url()).pathname, '/profile');
    });
    assert.deepEqual(errors, []);
  } finally { await context.close(); await browser.close(); }
});
