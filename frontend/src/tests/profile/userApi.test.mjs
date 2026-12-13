// Mock Axios adapter, no network or production credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AxiosError } from 'axios';
import client from '../../api/axiosClient.js';
import * as api from '../../api/userApi.js';

test('Profile API uses shared Axios contract', async (t) => {
  const original = client.defaults.adapter;
  const originalWindow = globalThis.window;
  globalThis.window = new EventTarget();
  let unauthorized = 0;
  window.addEventListener('auth:unauthorized', () => unauthorized++);
  const calls = [];
  const envelope = { success: true, message: '', data: { id: 1, name: 'Test', avatar: '' } };
  client.defaults.adapter = async (config) => {
    calls.push(config);
    return { status: 200, statusText: 'OK', data: envelope, headers: {}, config };
  };
  try {
    await t.test('GET keeps credentials/signal and unwraps one envelope', async () => {
      const signal = new AbortController().signal;
      assert.deepEqual(await api.getProfile({ signal }), envelope);
      const config = calls.at(-1);
      assert.equal(config.method, 'get');
      assert.equal(config.url, '/api/user/profile.php');
      assert.equal(config.signal, signal);
      assert.equal(config.withCredentials, true);
    });
    await t.test('object becomes FormData with optional avatar and no caller identity/email', async () => {
      const avatar = new File(['test fixture'], 'demo.png', { type: 'image/png' });
      await api.updateProfile({ name: 'Nguyễn Văn A', avatar, email: 'ignored@example.test', user_id: 2 });
      const config = calls.at(-1);
      assert.equal(config.method, 'post');
      assert.equal(config.url, '/api/user/profile.php');
      assert.ok(config.data instanceof FormData);
      assert.deepEqual([...config.data.keys()], ['name', 'avatar']);
      assert.equal(config.data.get('avatar').name, 'demo.png');
      // Browser/XHR supplies the boundary. The wrapper never sets multipart manually.
      assert.ok(!String(config.headers.get('Content-Type')).includes('multipart/form-data'));
      await api.updateProfile({ name: 'No photo' });
      assert.deepEqual([...calls.at(-1).data.entries()], [['name', 'No photo']]);
    });
    await t.test('an existing FormData remains intact', async () => {
      const form = new FormData(); form.append('name', 'Same form');
      await api.updateProfile(form);
      assert.equal(calls.at(-1).data, form);
    });
    await t.test('password request includes only three editable fields', async () => {
      await api.changePassword({ current_password: 'DemoCrm2026', new_password: 'NewCrm2026', confirm_password: 'NewCrm2026', user_id: 2 });
      assert.equal(calls.at(-1).url, '/api/user/change_password.php');
      assert.deepEqual(JSON.parse(calls.at(-1).data), { current_password: 'DemoCrm2026', new_password: 'NewCrm2026', confirm_password: 'NewCrm2026' });
    });
    await t.test('422/401/403/500 preserve status/field errors; only 401 signals expired session', async () => {
      for (const status of [422, 401, 403, 500]) {
        client.defaults.adapter = async (config) => {
          throw new AxiosError('Fixture error', 'ERR_BAD_REQUEST', config, {}, { status, config,
            data: { success: false, message: 'Fixture error', errors: { current_password: 'Fixture field error' } } });
        };
        await assert.rejects(api.changePassword({}), (error) => error.status === status && error.errors.current_password === 'Fixture field error');
      }
      assert.equal(unauthorized, 1);
    });
  } finally {
    client.defaults.adapter = original;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});
