"""Isolated real PHP/MariaDB profile/upload/password/security regression tests.

Reuses the TASK 02 environment, enables existing XAMPP GD only in child processes,
and copies only production user endpoints into the private document root.
"""
import concurrent.futures
import importlib.util
from http.cookies import SimpleCookie
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
import threading
import time
import unittest
import urllib.error
import urllib.request
import uuid

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('orders_environment', HERE.parents[1] / 'orders/tests/run_orders.py')
orders = importlib.util.module_from_spec(spec)
spec.loader.exec_module(orders)
DEMO = 'DemoCrm2026'
NEW = 'ChangedCrm2026'


class Environment(orders.Environment):
    def spawn(self, args, label, **kwargs):
        if args[0] == self.php and '-S' in args:
            upload_temp = self.root / 'uploads'
            upload_temp.mkdir(exist_ok=True)
            args = args[:1] + ['-d', 'extension=gd', '-d', f'upload_tmp_dir={upload_temp}'] + args[1:]
        return super().spawn(args, label, **kwargs)

    def start(self):
        super().start()
        target = self.web / 'api/user'
        target.mkdir()
        for name in ['profile.php', 'change_password.php']:
            shutil.copy2(HERE.parent / name, target / name)
        self.avatars = self.web / 'web/avatar'
        self.avatars.mkdir(parents=True)
        self.images = self.root / 'images'
        self.images.mkdir()
        subprocess.run([self.php, '-d', 'extension=gd', str(HERE / 'fixture.php'), 'images', str(self.images)], check=True)

    def verify(self, password, uid=1):
        result = subprocess.run([self.php, str(HERE / 'fixture.php'), 'verify', str(self.web / 'app/common/auth.php')],
                                input=json.dumps({'password': password, 'id': uid}), capture_output=True, text=True, check=True)
        return json.loads(result.stdout)

    def session_data(self, cookie):
        return json.loads(subprocess.check_output([self.php, str(HERE / 'fixture.php'), 'session',
                          str(self.web / 'app/common/auth.php'), str(self.sessions), cookie.split('=')[1]], text=True, encoding='utf-8'))

    def hold_user(self):
        holder = subprocess.Popen([self.php, str(HERE / 'fixture.php'), 'hold', str(self.web / 'app/common/auth.php')],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                  creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        self.procs.append(holder)
        assert holder.stdout.readline().strip() == 'LOCKED'
        return holder

    def wait_for_locks(self, count):
        deadline = time.monotonic() + 12
        while time.monotonic() < deadline:
            self.mysql('SELECT ID,STATE FROM information_schema.PROCESSLIST WHERE DB=DATABASE()')
            rows = [row.split('\t', 2) for row in self.mysql(
                'SELECT trx_mysql_thread_id,trx_state,trx_query FROM information_schema.INNODB_TRX').splitlines()]
            waiters = {row[0] for row in rows if len(row) == 3 and row[1] == 'LOCK WAIT'
                       and 'FROM users WHERE id' in row[2] and 'FOR UPDATE' in row[2]}
            if len(waiters) >= count: return len(waiters)
            # Cross-check the engine's live transaction monitor, independent of
            # the information_schema transaction cache on MariaDB 10.4.
            engine = self.mysql('SHOW ENGINE INNODB STATUS').replace('\\n', '\n')
            for block in engine.split('---TRANSACTION')[1:]:
                thread = re.search(r'(?:MySQL|MariaDB) thread id (\d+)', block)
                if thread and 'LOCK WAIT' in block and 'FROM users WHERE id' in block and 'FOR UPDATE' in block:
                    waiters.add(thread.group(1))
            if len(waiters) >= count: return len(waiters)
            time.sleep(0.05)
        diagnostics = [(row[0], row[1], row[2][:190] if row[2].lstrip().startswith('SELECT') else '[redacted]')
                       for row in rows if len(row) == 3]
        diagnostics.extend(line for line in self.mysql('SHOW FULL PROCESSLIST').splitlines() if '\tSELECT id, email' in line)
        diagnostics.extend(line for line in engine.splitlines() if any(token in line for token in ['TRANSACTION', 'thread id', 'LOCK WAIT']))
        raise AssertionError(f'Expected {count} independent user row-lock waiters, got {len(waiters)}: {diagnostics!r}')


def start_environment():
    env = Environment('C:/xampp/php/php.exe', 'C:/xampp/mysql/bin')
    try:
        env.start()
        return env
    except BaseException:
        env.close()
        raise


def request(env, endpoint='profile.php', fields=None, files=None, cookie='default', method=None, port=None):
    headers, data = {}, None
    if cookie == 'default': cookie = env.user1
    if cookie: headers['Cookie'] = cookie
    if fields is not None or files is not None:
        if endpoint.startswith('change_password.php'):
            data = json.dumps(fields or {}).encode('utf-8')
            headers['Content-Type'] = 'application/json'
        else:
            boundary = 'profile-test-' + uuid.uuid4().hex
            pieces = []
            for key, value in (fields or {}).items():
                pieces.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode('utf-8'))
            for filename, content, mime in files or []:
                pieces.extend([f'--{boundary}\r\nContent-Disposition: form-data; name="avatar"; filename="{filename}"\r\nContent-Type: {mime}\r\n\r\n'.encode('utf-8'), content, b'\r\n'])
            pieces.append(f'--{boundary}--\r\n'.encode('ascii'))
            data = b''.join(pieces)
            headers['Content-Type'] = 'multipart/form-data; boundary=' + boundary
    req = urllib.request.Request(f'http://127.0.0.1:{port or env.http_ports[0]}/api/user/{endpoint}',
                                 data=data, headers=headers, method=method or ('POST' if data is not None else 'GET'))
    try:
        response = urllib.request.urlopen(req, timeout=20)
    except urllib.error.HTTPError as error:
        response = error
    body = json.loads(response.read().decode('utf-8'))
    cookies = SimpleCookie()
    for header in response.headers.get_all('Set-Cookie', []): cookies.load(header)
    rotated = 'PHPSESSID=' + cookies['PHPSESSID'].value if 'PHPSESSID' in cookies else None
    return response.status, body, rotated


ENV = None


class ProfileHTTP(unittest.TestCase):
    def setUp(self): ENV.reset()

    def api(self, endpoint='profile.php', status=200, **kwargs):
        code, body, self.rotated = request(ENV, endpoint, **kwargs)
        self.assertEqual(code, status, body)
        self.assertEqual(body['success'], status == 200)
        self.assertIsInstance(body['message'], str)
        return body

    def upload(self, extension='png', **kwargs):
        return self.api(fields={'name': 'Nguyễn Văn Ảnh'}, files=[('test.'+extension,
                        (ENV.images / ('valid.' + ('jpg' if extension == 'jpeg' else extension))).read_bytes(),
                        'image/jpeg' if extension in ['jpg', 'jpeg'] else 'image/'+extension)], **kwargs)

    def password(self, status=200, **changes):
        values = dict(current_password=DEMO, new_password=NEW, confirm_password=NEW)
        values.update(changes)
        return self.api('change_password.php', fields=values, status=status)

    def test_01_get_own_profile_no_secrets(self):
        one = self.api('profile.php?user_id=2')['data']
        self.assertEqual(
            {k: v for k, v in one.items() if k != 'login_at'},
            dict(id=1, email='seller.one@example.test', name='Demo Seller One', avatar='', role='user'))
        # login_at is the current session's login time, not a stored secret.
        self.assertEqual(set(one), {'id', 'email', 'name', 'avatar', 'role', 'login_at'})
        self.assertRegex(one['login_at'], r'^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$')
        self.assertEqual(self.api(cookie=ENV.user2)['data']['id'], 2)

    def test_02_access_and_methods(self):
        for endpoint in ['profile.php', 'change_password.php']:
            fields = {} if endpoint.startswith('change') else None
            self.api(endpoint, fields=fields, cookie=None, status=401)
            self.api(endpoint, fields=fields, cookie=ENV.admin, status=403)
            self.api(endpoint, fields=fields, cookie=ENV.session('user', 3), status=401)
            self.api(endpoint, fields=fields, cookie=ENV.session('user', 4), status=401)
        self.api(method='DELETE', status=405)
        self.api('change_password.php', status=405)

    def test_03_unicode_name_validation_and_identity_ignored(self):
        for value in ['', ' \t\r\n ', '\u00a0\u2003', 'Á'*51]:
            self.assertIn('name', self.api(fields={'name': value}, status=422)['errors'])
        value = 'ế' * 50
        body = self.api(fields={'name': ' '+value+' ', 'email': 'attacker@example.test', 'user_id': '2', 'avatar': '../evil.php'})
        self.assertEqual(body['data']['name'], value)
        self.assertEqual(body['data']['avatar'], '')
        self.assertEqual(body['data']['email'], 'seller.one@example.test')
        self.assertEqual(ENV.mysql('SELECT name FROM users WHERE id=2'), 'Demo Seller Two')
        self.assertEqual(body['message'], 'Đã cập nhật hồ sơ.')
        self.assertEqual(ENV.session_data(ENV.user1)['user'], body['data'])

    def test_04_jpg_jpeg_png_gif_random_filename(self):
        for extension in ['jpg', 'jpeg', 'png', 'gif']:
            with self.subTest(extension=extension):
                avatar = self.upload(extension)['data']['avatar']
                self.assertRegex(avatar, r'^u1_[a-f0-9]{32}\.(jpg|png|gif)$')
                self.assertTrue((ENV.avatars / avatar).is_file())

    def test_05_preserve_avatar_and_delete_managed_old_after_commit(self):
        old = self.upload()['data']['avatar']
        content = (ENV.avatars / old).read_bytes()
        kept = self.api(fields={'name': 'Keep image'})['data']['avatar']
        self.assertEqual(kept, old)
        self.assertEqual((ENV.avatars / old).read_bytes(), content)
        new = self.upload()['data']['avatar']
        self.assertNotEqual(new, old)
        self.assertFalse((ENV.avatars / old).exists())
        self.assertEqual(ENV.session_data(ENV.user1)['user']['avatar'], new)

    def test_06_reject_fake_svg_php_mismatched_mime_and_truncation(self):
        png = (ENV.images / 'valid.png').read_bytes()
        gif = (ENV.images / 'valid.gif').read_bytes()
        attacks = [('fake.png', b'not an image', 'image/png'), ('evil.php', png, 'image/png'),
                   ('evil.svg', b'<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml'),
                   ('wrong.jpg', png, 'image/jpeg'),
                   ('short.png', png[:33], 'image/png'),
                   ('oversized-dimensions.png', png[:16]+struct.pack('>II', 4001, 4000)+png[24:], 'image/png')]
        before = set(ENV.avatars.iterdir())
        for attack in attacks:
            with self.subTest(filename=attack[0]):
                self.assertIn('avatar', self.api(fields={'name': 'Image'}, files=[attack], status=422)['errors'])
        self.assertEqual(before, set(ENV.avatars.iterdir()))

    def test_06b_accept_valid_image_containing_php_tag_bytes(self):
        # Appended bytes are stripped by GD re-encoding, so a valid image that
        # happens to contain 0x3C 0x3F (including real JPEG entropy data) is accepted.
        gif = (ENV.images / 'valid.gif').read_bytes()
        payload = gif + b'<?php echo 1; ?>'
        avatar = self.api(fields={'name': 'Image'}, files=[('note.gif', payload, 'image/gif')])['data']['avatar']
        self.assertRegex(avatar, r'^u1_[a-f0-9]{32}\.gif$')
        stored = (ENV.avatars / avatar).read_bytes()
        self.assertNotIn(b'<?php', stored)

    def test_06c_accept_real_jpeg_with_tag_bytes_in_compressed_pixels(self):
        content = (ENV.images / 'noise.jpg').read_bytes()
        self.assertIn(b'<?', content)
        self.assertLess(len(content), 2 * 1024 * 1024)
        avatar = self.api(fields={'name': 'Noise JPEG'}, files=[('noise.jpg', content, 'image/jpeg')])['data']['avatar']
        self.assertRegex(avatar, r'^u1_[a-f0-9]{32}\.jpg$')
        self.assertTrue((ENV.avatars / avatar).read_bytes().startswith(b'\xff\xd8'))

    def test_07_upload_size_limit(self):
        self.assertEqual(self.api(fields={'name': 'Large'}, files=[('large.png', b'x'*(2*1024*1024+1),
                         'image/png')], status=422)['errors']['avatar'], 'Avatar không vượt quá 2MB.')

    def test_08_path_traversal_and_other_or_default_avatars_never_deleted(self):
        outside = ENV.web / 'web/protected.txt'
        outside.write_text('Do not delete', encoding='utf-8')
        for old in ['../protected.txt', 'default.png', 'u2_'+'a'*32+'.png']:
            if '/' not in old: (ENV.avatars / old).write_bytes(b'protected')
            ENV.mysql(f"UPDATE users SET avatar='{old}' WHERE id=1")
            self.upload()
            self.assertTrue(outside.exists())
            if '/' not in old: self.assertTrue((ENV.avatars / old).exists())
        image = (ENV.images / 'valid.png').read_bytes()
        name = self.api(fields={'name': 'Traversal'}, files=[('../../evil.php.png', image, 'image/png')])['data']['avatar']
        self.assertRegex(name, r'^u1_[a-f0-9]{32}\.png$')
        self.assertFalse((ENV.web / 'evil.php.png').exists())

    def test_09_shared_avatar_is_preserved(self):
        old = self.upload()['data']['avatar']
        ENV.mysql(f"UPDATE users SET avatar='{old}' WHERE id=2")
        self.upload('jpg')
        self.assertTrue((ENV.avatars / old).exists())

    def test_10_db_failure_rolls_back_and_cleans_new_upload(self):
        old = self.upload()['data']['avatar']
        before = set(ENV.avatars.iterdir())
        ENV.mysql("CREATE TRIGGER fail_profile BEFORE UPDATE ON users FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Injected DB failure'")
        self.assertEqual(self.upload('jpg', status=500)['message'], 'Không thể cập nhật hồ sơ. Vui lòng thử lại.')
        self.assertEqual(set(ENV.avatars.iterdir()), before)
        self.assertTrue((ENV.avatars / old).exists())
        self.assertEqual(self.api()['data']['avatar'], old)
        self.assertEqual(ENV.session_data(ENV.user1)['user']['avatar'], old)

    def test_11_required_and_wrong_current_password_keep_session(self):
        body = self.api('change_password.php', fields={}, status=422)
        self.assertEqual(set(body['errors']), {'current_password', 'new_password', 'confirm_password'})
        self.password(422, current_password='Wrong123')
        self.assertIsNone(self.rotated)
        self.assertTrue(ENV.verify(DEMO))
        self.api()

    def test_12_new_password_rules_and_confirmation(self):
        for value in ['short1', 'a'*33+'1', '12345678', 'abcdefgh', DEMO]:
            with self.subTest(rule=len(value)):
                self.assertIn('new_password', self.password(422, new_password=value, confirm_password=value)['errors'])
        self.assertIn('confirm_password', self.password(422, confirm_password='Different123')['errors'])

    def test_13_change_success_hash_rotation_new_session_old_invalid(self):
        body = self.password(user_id=2)
        self.assertEqual(body, dict(success=True, message='Đã đổi mật khẩu.', data=None))
        new_cookie = self.rotated
        self.assertTrue(new_cookie)
        self.assertNotEqual(new_cookie, ENV.user1)
        self.assertTrue(ENV.verify(NEW))
        self.assertFalse(ENV.verify(DEMO))
        self.assertTrue(ENV.verify(DEMO, 2))
        self.assertEqual(self.api(cookie=new_cookie)['data']['id'], 1)
        self.api(cookie=ENV.user1, status=401)
        self.assertEqual(ENV.session_data(new_cookie)['user']['role'], 'user')

    def test_14_unicode_32_characters_without_bcrypt_truncation(self):
        value = 'ắ'*30+'A1'
        self.password(new_password=value, confirm_password=value)
        self.assertTrue(ENV.verify(value))
        self.assertFalse(ENV.verify('ắ'*30+'A2'))

    def test_15_concurrent_old_password_requests_cannot_overwrite(self):
        cookies = [ENV.user1, ENV.session('user', 1)]
        barrier = threading.Barrier(2)
        def change(index):
            barrier.wait(timeout=5)
            return request(ENV, 'change_password.php', fields=dict(current_password=DEMO,
                           new_password=NEW+str(index), confirm_password=NEW+str(index)),
                           cookie=cookies[index], port=ENV.http_ports[index])
        holder = ENV.hold_user()
        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                jobs = [pool.submit(change, index) for index in [0, 1]]
                try:
                    waiters = ENV.wait_for_locks(2)
                finally:
                    holder.stdin.write('release\n')
                    holder.stdin.flush()
                results = [job.result(timeout=15) for job in jobs]
            print(f'CONCURRENCY: observed {waiters} independent LOCK WAIT transactions; winner 200, stale password 422', flush=True)
        finally:
            holder.communicate(timeout=5)
        self.assertEqual(sorted(result[0] for result in results), [200, 422])
        winner = next(index for index, result in enumerate(results) if result[0] == 200)
        self.assertTrue(ENV.verify(NEW+str(winner)))
        self.assertFalse(ENV.verify(NEW+str(1-winner)))
        self.api(cookie=results[winner][2])
        self.api(cookie=cookies[1-winner])  # Failed request keeps its session.

    def test_16_password_db_failure_leaks_no_secrets_and_keeps_session(self):
        ENV.mysql("CREATE TRIGGER fail_password BEFORE UPDATE ON users FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Injected DB failure'")
        body = self.password(500)
        self.assertEqual(body['message'], 'Không thể đổi mật khẩu. Vui lòng thử lại.')
        self.assertNotIn('SQL', json.dumps(body))
        self.assertIsNone(self.rotated)
        self.assertTrue(ENV.verify(DEMO))
        self.api()

    def test_17_recheck_active_status_after_waiting_for_update_lock(self):
        for endpoint in ['profile.php', 'change_password.php']:
            ENV.mysql('UPDATE users SET status=1 WHERE id=1')
            cookie = ENV.session('user', 1)
            fields = {'name': 'Blocked update'} if endpoint.startswith('profile') else dict(
                current_password=DEMO, new_password=NEW, confirm_password=NEW)
            holder = ENV.hold_user()
            try:
                with concurrent.futures.ThreadPoolExecutor(1) as pool:
                    job = pool.submit(request, ENV, endpoint, fields=fields, cookie=cookie)
                    try:
                        ENV.wait_for_locks(1)
                    finally:
                        holder.stdin.write('lock\n')
                        holder.stdin.flush()
                    self.assertEqual(job.result(timeout=15)[0], 401)
                self.assertTrue(ENV.verify(DEMO))
                self.assertEqual(ENV.mysql('SELECT name FROM users WHERE id=1'), 'Demo Seller One')
            finally:
                holder.communicate(timeout=5)


if __name__ == '__main__':
    ENV = start_environment()
    try:
        result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(ProfileHTTP))
        for log in ENV.root.glob('http-*.log'):
            content = log.read_text(errors='replace')
            assert not any(secret in content for secret in [DEMO, NEW, '$2y$', '$argon2']), 'Sensitive material in HTTP log'
            assert not any(level in content for level in ['PHP Warning', 'PHP Fatal', 'PHP Notice']), content
        raise SystemExit(0 if result.wasSuccessful() else 1)
    finally:
        print('Profile test artifacts:', ENV.root, flush=True)
        ENV.close()
