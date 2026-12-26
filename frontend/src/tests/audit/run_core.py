"""TASK08: production Core HTTP contracts in an owned TEMP DB/document root.

MAIL_DRIVER=log; no SMTP, application .env or application DB is used.
Reuses the Member3 private MariaDB/PHP/GD environment and real Auth endpoints.
"""
import http.cookiejar
import importlib.util
import json
from pathlib import Path
import shutil
import sys
import unittest
import urllib.error
import urllib.request
import uuid

sys.dont_write_bytecode = True
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
ROOT = Path(__file__).resolve().parents[4]
spec = importlib.util.spec_from_file_location('profile_environment', ROOT / 'final-api/api/user/tests/run_profile.py')
profile = importlib.util.module_from_spec(spec)
spec.loader.exec_module(profile)
ENV = None


class CoreHTTP(unittest.TestCase):
    def setUp(self):
        ENV.reset()
        with (ENV.web / '.env').open('a', encoding='utf-8') as config:
            config.write('MAIL_DRIVER=log\nFRONTEND_URL=http://localhost:5173\n')
        self.client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def api(self, path, payload=None, status=200, upload=None):
        headers = {}
        data = None if payload is None else json.dumps(payload).encode()
        if data is not None:
            headers['Content-Type'] = 'application/json'
        if upload:
            key, filename, content, mime = upload
            boundary = 'core-' + uuid.uuid4().hex
            parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
                     for k, v in (payload or {}).items()]
            parts += [f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"; filename="{filename}"\r\nContent-Type: {mime}\r\n\r\n'.encode(),
                      content, f'\r\n--{boundary}--\r\n'.encode()]
            data = b''.join(parts)
            headers['Content-Type'] = 'multipart/form-data; boundary=' + boundary
        request = urllib.request.Request(f'http://127.0.0.1:{ENV.http_ports[0]}/api/{path}', data=data, headers=headers)
        try:
            response = self.client.open(request, timeout=20)
        except urllib.error.HTTPError as error:
            response = error
        body = json.loads(response.read())
        # TASK10 evidence: synthetic accounts only; omit secrets and token URLs.
        def clean(value):
            if isinstance(value, dict):
                return {k: ('[REDACTED]' if any(x in k.lower() for x in ['password', 'token']) else clean(v)) for k, v in value.items()}
            if isinstance(value, list): return [clean(v) for v in value]
            return value
        with (ENV.root / 'core-http.jsonl').open('a', encoding='utf-8') as log:
            log.write(json.dumps(dict(test=self.id(), path=path, method=request.get_method(),
                fields=clean(payload or {}), expected=status, actual=response.status,
                response=clean(body)), ensure_ascii=False)+'\n')
        self.assertEqual(response.status, status, body)
        self.assertEqual(body['success'], status == 200)
        return body

    def login(self, email='seller.one@example.test', password='DemoCrm2026'):
        return self.api('auth/login.php', dict(login_id=email, password=password))['data']

    def registration(self, phase='commit', **changes):
        return dict(email='task08@example.test', name='Task08 account', password='Task08Password2026',
                    password_confirm='Task08Password2026', phase=phase) | changes

    def csv(self, content, **fields):
        return self.api('customers/import_preview.php', fields,
                        upload=('file', 'task08.csv', content.encode('utf-8'), 'text/csv'))['data']

    def test_registration_activation_profile_avatar_session(self):
        values = self.registration('validate')
        self.api('user/register.php', values)
        self.assertEqual(ENV.mysql("SELECT COUNT(*) FROM users WHERE email='task08@example.test'"), '0')
        values['phase'] = 'commit'
        self.api('user/register.php', values, upload=('avatar', 'avatar.png', (ENV.images / 'valid.png').read_bytes(), 'image/png'))
        self.assertEqual(ENV.mysql("SELECT status FROM users WHERE email='task08@example.test'"), '0')
        self.api('auth/login.php', dict(login_id=values['email'], password=values['password']), status=403)
        token = ENV.mysql("SELECT activation_token FROM users WHERE email='task08@example.test'")
        self.assertIn('/activate?token=' + token, (ENV.web / 'batch/log/mail.log').read_text(encoding='utf-8'))
        self.api('user/activate.php', dict(token=token))
        self.api('user/activate.php', dict(token=token), status=400)
        self.assertEqual(ENV.mysql("SELECT status,activation_token IS NULL,token_expired IS NULL FROM users WHERE email='task08@example.test'"), '1\t1\t1')
        identity = self.login(values['email'], values['password'])
        self.assertNotIn('password', identity)
        self.assertEqual(self.api('auth/me.php')['data']['avatar'], identity['avatar'])
        self.assertEqual(self.api('user/profile.php')['data']['avatar'], identity['avatar'])
        self.assertEqual(Path(identity['avatar']).name, identity['avatar'])
        with self.client.open(f'http://127.0.0.1:{ENV.http_ports[0]}/web/avatar/' + identity['avatar']) as image:
            self.assertTrue(image.headers['Content-Type'].startswith('image/'))
            self.assertGreater(len(image.read()), 0)
        self.api('auth/logout.php', {})
        self.api('auth/me.php', status=401)

    def test_registration_duplicate_and_expired_activation(self):
        self.api('user/register.php', self.registration())
        self.api('user/register.php', self.registration(), status=422)
        ENV.mysql("UPDATE users SET token_expired=NOW()-INTERVAL 1 HOUR WHERE email='task08@example.test'")
        token = ENV.mysql("SELECT activation_token FROM users WHERE email='task08@example.test'")
        self.api('user/activate.php', dict(token=token), status=410)
        self.api('user/activate.php', dict(token='invalid'), status=400)

    def test_forgot_password_non_enumeration_flag_and_throttle(self):
        self.api('auth/forgot_password.php', dict(email='bad'), status=422)
        known = self.api('auth/forgot_password.php', dict(email='seller.one@example.test'))
        self.assertEqual(ENV.mysql('SELECT reset_requested,reset_requested_at IS NOT NULL FROM users WHERE id=1'), '1\t1')
        unknown = self.api('auth/forgot_password.php', dict(email='missing@example.test'))
        self.assertEqual(known, unknown)
        for _ in range(3):
            self.api('auth/forgot_password.php', dict(email='missing@example.test'))
        self.api('auth/forgot_password.php', dict(email='seller.one@example.test'), status=429)
        self.login()  # Request alone must not change the password.

    def test_import_preview_commit_orders_customer_report(self):
        self.login()
        before = ENV.mysql('SELECT COUNT(*) FROM customers')
        preview = self.csv('code,name,type,email,phone,facebook,note\n,Task08 CSV,lead,task08-customer@example.test,,,\n')
        self.assertEqual(preview['summary']['will_insert'], 1)
        self.assertEqual(ENV.mysql('SELECT COUNT(*) FROM customers'), before)
        self.api('customers/import_confirm.php', {})
        self.api('customers/import_confirm.php', {}, status=400)
        cid = int(ENV.mysql("SELECT id FROM customers WHERE email='task08-customer@example.test' AND user_id=1"))
        picker = self.api('orders/index.php?mode=customers')['data']['items']
        self.assertIn(cid, [row['id'] for row in picker])
        order = self.api('orders/save.php', dict(phase='commit', customer_id=cid, order_date=profile.orders.TODAY,
                        product_name='Task08 CSV order', quantity=3, unit_price='12345', payment_status=2, paid_amount='10000'))['data']['order']
        self.assertEqual(order['total_amount'], '37035')
        self.assertEqual(ENV.mysql(f'SELECT customer_type,converted_at IS NOT NULL FROM customers WHERE id={cid}'), '2\t1')
        detail = self.api(f'customers/detail.php?id={cid}')['data']
        self.assertIn(order['id'], [row['id'] for row in detail['orders']])
        self.assertEqual(str(detail['stats']['revenue']), '37035')
        month = profile.orders.TODAY[:7]
        report = self.api(f'report/index.php?from={month}&to={month}')['data']
        expected = ENV.mysql(f"SELECT SUM(total_amount) FROM orders WHERE user_id=1 AND payment_status<>4 AND DATE_FORMAT(order_date,'%Y-%m')='{month}'")
        self.assertEqual(str(report['kpi']['revenue']), expected)
        self.assertEqual(str(report['revenue'][0]), expected)
        self.assertEqual(str(report['kpi']['receivable']), ENV.mysql('SELECT SUM(total_amount-paid_amount) FROM orders WHERE user_id=1 AND payment_status IN (1,2)'))

    def test_import_preview_is_session_scoped_and_clearable(self):
        self.login()
        self.csv('code,name,type,email,phone,facebook,note\n,Session CSV,lead,session@example.test,,,\n')
        self.api('auth/logout.php', {})
        self.login('seller.two@example.test')
        self.api('customers/import_confirm.php', {}, status=400)
        self.csv('code,name,type,email,phone,facebook,note\n,Other CSV,lead,other-import@example.test,,,\n')
        self.api('customers/import_preview.php', dict(action='clear'))
        self.api('customers/import_confirm.php', {}, status=400)
        self.assertEqual(ENV.mysql("SELECT COUNT(*) FROM customers WHERE email IN ('session@example.test','other-import@example.test')"), '0')

    def test_report_permissions_ranges_and_tenant_totals(self):
        self.api('report/index.php', status=401)
        self.login()
        for query in ['from=bad', 'from=2026-02&to=2026-01', 'from=2020-01&to=2026-01', 'to=2099-01']:
            self.api('report/index.php?' + query, status=422)
        self.api('auth/logout.php', {})
        self.login('seller.two@example.test')
        data = self.api('report/index.php?user_id=1')['data']
        self.assertEqual(str(data['kpi']['receivable']), ENV.mysql('SELECT SUM(total_amount-paid_amount) FROM orders WHERE user_id=2 AND payment_status IN (1,2)'))
        self.assertTrue(all(row['id'] == 5 for row in data['top_customers']))
        self.api('auth/logout.php', {})
        self.login('admin001', 'DemoAdmin2026')
        self.api('report/index.php', status=403)

    def test_report_preserves_odd_aggregate_beyond_js_safe_integer(self):
        self.login()
        ENV.mysql('DELETE FROM orders WHERE user_id=1')
        digits = '(' + ' UNION ALL '.join(f'SELECT {i} AS n' for i in range(10)) + ')'
        ENV.mysql('INSERT INTO orders(user_id,customer_id,order_code,order_date,product_name,quantity,unit_price,total_amount,payment_status,paid_amount) '
                  f"SELECT 1,1,CONCAT('DH',LPAD(10000+a.n+10*b.n+100*c.n+1000*d.n,6,'0')),'{profile.orders.TODAY}',"
                  f"'Report precision',1000,999999999,999999999000,1,0 FROM {digits} a CROSS JOIN {digits} b CROSS JOIN {digits} c CROSS JOIN {digits} d")
        ENV.mysql('UPDATE orders SET quantity=1,unit_price=999999001,total_amount=999999001 WHERE user_id=1 ORDER BY id LIMIT 1')
        month = profile.orders.TODAY[:7]
        data = self.api(f'report/index.php?from={month}&to={month}')['data']
        exact = ENV.mysql('SELECT SUM(total_amount) FROM orders WHERE user_id=1')
        self.assertGreater(int(exact), 2**53)
        self.assertEqual(int(exact) % 2, 1)
        self.assertEqual(data['kpi']['revenue'], exact)
        self.assertEqual(data['kpi']['receivable'], exact)
        self.assertEqual(data['revenue'], [exact])
        self.assertEqual(data['top_customers'][0]['revenue'], exact)
        print('Report exact large integer strings: PASS; small money values use JSON numbers.', flush=True)


if __name__ == '__main__':
    ENV = profile.start_environment()
    try:
        for directory in ['auth', 'customers', 'dashboard', 'report']:
            shutil.copytree(ROOT / 'final-api/api' / directory, ENV.web / 'api' / directory)
        for name in ['register.php', 'activate.php']:
            shutil.copy2(ROOT / 'final-api/api/user' / name, ENV.web / 'api/user' / name)
        result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(CoreHTTP))
        print('Core HTTP artifacts:', ENV.root, flush=True)
        raise SystemExit(0 if result.wasSuccessful() else 1)
    finally:
        ENV.close()
