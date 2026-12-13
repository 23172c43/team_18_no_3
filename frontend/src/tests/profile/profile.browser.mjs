// Browser/UI fixtures only. Real shared Axios/AuthContext run unmodified.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core');
const base = process.env.CRM_TEST_URL ?? 'http://127.0.0.1:5173';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=', 'base64');

test('Profile UI in Chromium with API fixtures', async (t) => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/^Failed to load resource:/.test(message.text())) errors.push(message.text());
  });
  let identity = { id: 1, name: 'Profile fixture', email: 'profile@example.test', avatar: '', role: 'user' };
  let loadStatus = 500, profileStatus = 200, passwordStatus = 422, profileCalls = 0;
  let releaseLoad, releaseSave;
  const loadGate = new Promise((resolve) => { releaseLoad = resolve; });
  let saveGate = Promise.resolve();
  const envelope = (status, data, errors = {}) => ({ success: status === 200, message: '', data, errors });
  await page.route(`${base}/web/avatar/**`, (route) => route.fulfill({ contentType: 'image/png', body: png }));
  await page.route(`${base}/api/**`, async (route) => {
    const req = route.request(), url = new URL(req.url());
    if (url.pathname === '/api/auth/me.php') return route.fulfill({ json: envelope(200, identity) });
    if (url.pathname === '/api/user/profile.php') {
      if (req.method() === 'GET') {
        await loadGate;
        return route.fulfill({ status: loadStatus, json: envelope(loadStatus, identity) });
      }
      profileCalls++;
      assert.match(req.headers()['content-type'], /^multipart\/form-data; boundary=/);
      const text = req.postDataBuffer().toString('utf8');
      assert.ok(!text.includes('name="user_id"'));
      const name = /name="name"\r\n\r\n([^\r]*)/.exec(text)?.[1];
      await saveGate;
      if (profileStatus === 200) identity = { ...identity, name, avatar: text.includes('filename=') ? 'u1_'+'a'.repeat(32)+'.png' : identity.avatar };
      return route.fulfill({ status: profileStatus, json: envelope(profileStatus, identity, { name: 'Tên không hợp lệ từ máy chủ.' }) });
    }
    assert.equal(url.pathname, '/api/user/change_password.php');
    assert.equal(req.method(), 'POST');
    assert.deepEqual(Object.keys(req.postDataJSON()).sort(), ['confirm_password', 'current_password', 'new_password']);
    return route.fulfill({ status: passwordStatus, json: envelope(passwordStatus, null, {
      current_password: 'Mật khẩu hiện tại không đúng.', confirm_password: 'Mật khẩu nhập lại không khớp.',
    }) });
  });
  const profileForm = page.getByRole('form', { name: 'Cập nhật hồ sơ', exact: true });
  const passwordForm = page.getByRole('form', { name: 'Đổi mật khẩu', exact: true });
  const choose = (file) => page.getByLabel('Avatar', { exact: true }).setInputFiles(file);
  try {
    await t.test('loading, initial error and retry', async () => {
      await page.goto(base + '/profile');
      await page.getByRole('status').filter({ hasText: 'Đang tải hồ sơ' }).waitFor();
      releaseLoad();
      await page.getByRole('alert').filter({ hasText: 'Không thể tải hồ sơ' }).waitFor();
      loadStatus = 200;
      await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await page.getByLabel('Email', { exact: true }).waitFor();
    });
    await t.test('readonly email, default avatar, masked fields and single header', async () => {
      assert.equal(await page.getByLabel('Email', { exact: true }).inputValue(), identity.email);
      assert.equal(await page.getByLabel('Email', { exact: true }).evaluate((el) => el.readOnly), true);
      await page.getByRole('img', { name: 'Avatar mặc định' }).waitFor();
      for (const field of ['Mật khẩu hiện tại', 'Mật khẩu mới', 'Nhập lại mật khẩu mới']) {
        assert.equal(await page.getByLabel(field, { exact: true }).getAttribute('type'), 'password');
      }
      assert.equal(await page.locator('header').count(), 1);
    });
    await t.test('client validates blank/long name, invalid type and size', async () => {
      await page.getByLabel('Tên hiển thị').fill('   ');
      await profileForm.getByRole('button', { name: 'Cập nhật', exact: true }).click();
      await page.getByText('Hãy nhập tên hiển thị.', { exact: true }).waitFor();
      await page.getByLabel('Tên hiển thị').fill('Á'.repeat(51));
      await profileForm.getByRole('button', { name: 'Cập nhật', exact: true }).click();
      await page.getByText('Không nhập quá 50 ký tự.', { exact: true }).waitFor();
      await choose({ name: 'bad.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
      await page.getByText('Avatar phải là ảnh jpg, jpeg, png hoặc gif.', { exact: true }).waitFor();
      await choose({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(2*1024*1024+1) });
      await page.getByText('Avatar không vượt quá 2MB.', { exact: true }).waitFor();
      assert.equal(profileCalls, 0);
    });
    await t.test('preview, multipart save, double-submit guard, independent password form and header refresh', async () => {
      await page.getByLabel('Tên hiển thị').fill('Nguyễn Văn Mới');
      await choose({ name: 'new.png', mimeType: 'image/png', buffer: png });
      await page.getByRole('img', { name: 'Xem trước avatar' }).waitFor();
      saveGate = new Promise((resolve) => { releaseSave = resolve; });
      await profileForm.getByRole('button', { name: 'Cập nhật', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('form[aria-label="Cập nhật hồ sơ"]').getAttribute('aria-busy') === 'true');
      await profileForm.evaluate((form) => { form.requestSubmit(); form.requestSubmit(); });
      assert.equal(await passwordForm.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).isEnabled(), true);
      releaseSave();
      await page.getByText('Đã cập nhật hồ sơ.', { exact: true }).waitFor();
      await page.locator('.crm-account-name').filter({ hasText: 'Nguyễn Văn Mới' }).waitFor();
      assert.equal(profileCalls, 1);
      assert.match(await page.locator('.crm-avatar img').getAttribute('src'), /^\/web\/avatar\/u1_/);
      assert.equal(await page.getByLabel('Avatar', { exact: true }).inputValue(), '');
    });
    await t.test('server 422 field error, 403 and 500 retain editable profile', async () => {
      profileStatus = 422;
      await profileForm.getByRole('button', { name: 'Cập nhật', exact: true }).click();
      await page.getByText('Tên không hợp lệ từ máy chủ.', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Tên hiển thị').getAttribute('aria-invalid'), 'true');
      for (const [status, message] of [[403, 'Bạn không có quyền truy cập hồ sơ.'], [500, 'Không thể cập nhật hồ sơ. Vui lòng thử lại.']]) {
        profileStatus = status;
        await profileForm.getByRole('button', { name: 'Cập nhật', exact: true }).click();
        await page.getByText(message, { exact: true }).waitFor();
        assert.equal(await page.getByLabel('Tên hiển thị').inputValue(), 'Nguyễn Văn Mới');
      }
    });
    await t.test('password 422 maps fields, preserves values and never writes browser storage', async () => {
      await page.getByLabel('Mật khẩu hiện tại', { exact: true }).fill('WrongDemo123');
      await page.getByLabel('Mật khẩu mới', { exact: true }).fill('NewDemo123');
      await page.getByLabel('Nhập lại mật khẩu mới', { exact: true }).fill('Mismatch123');
      await passwordForm.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
      await page.getByText('Mật khẩu hiện tại không đúng.', { exact: true }).waitFor();
      await page.getByText('Mật khẩu nhập lại không khớp.', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Mật khẩu hiện tại', { exact: true }).inputValue(), 'WrongDemo123');
      assert.equal(await page.getByLabel('Nhập lại mật khẩu mới', { exact: true }).inputValue(), 'Mismatch123');
      const storage = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
      assert.ok(!/WrongDemo|NewDemo|Mismatch/.test(storage));
    });
    await t.test('password success clears only its own fields', async () => {
      passwordStatus = 200;
      await page.getByLabel('Nhập lại mật khẩu mới', { exact: true }).fill('NewDemo123');
      await passwordForm.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
      await page.getByText('Đã đổi mật khẩu.', { exact: true }).waitFor();
      for (const field of ['Mật khẩu hiện tại', 'Mật khẩu mới', 'Nhập lại mật khẩu mới']) {
        assert.equal(await page.getByLabel(field, { exact: true }).inputValue(), '');
      }
      assert.equal(await page.getByLabel('Tên hiển thị').inputValue(), 'Nguyễn Văn Mới');
    });
    await t.test('1440/768/375/320px fit without horizontal page overflow and keyboard labels work', async () => {
      for (const width of [1440, 768, 375, 320]) {
        await page.setViewportSize({ width, height: 1000 });
        const size = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
        assert.ok(size[0] <= size[1], `${width}: ${size}`);
        await page.getByLabel('Tên hiển thị').focus();
        assert.equal(await page.getByLabel('Tên hiển thị').evaluate((el) => el === document.activeElement), true);
        await page.screenshot({ path: join(tmpdir(), `crm-profile-${width}.png`), fullPage: true });
      }
    });
    await t.test('business 401 reuses the shared session-expiration redirect', async () => {
      passwordStatus = 401;
      await passwordForm.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
      await page.waitForURL('**/login');
      await page.getByRole('heading', { name: 'Đăng nhập', exact: true }).waitFor();
    });
    assert.deepEqual(errors, []);
  } finally { await context.close(); await browser.close(); }
});
