"""TASK09: real Core HTTP/SQL and Chromium against private MariaDB/PHP.

No production patches, Auth mocks, SMTP, app .env or global XAMPP edits.
Artifacts remain under TEMP; only the runner's child processes are stopped.
"""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import unittest
import urllib.request

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('core', HERE / 'run_core.py')
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)


class Acceptance(core.CoreHTTP):
    def test_forgot_window_expiry_and_separate_session(self):
        for _ in range(5): self.api('auth/forgot_password.php', dict(email='unknown09@example.test'))
        self.api('auth/forgot_password.php', dict(email='unknown09@example.test'), status=429)
        jar = next(handler.cookiejar for handler in self.client.handlers if hasattr(handler, 'cookiejar'))
        sid = next(c.value for c in jar if c.name == 'PHPSESSID')
        # Advance only this private session's request timestamps, never host clock.
        subprocess.run([core.ENV.php, '-d', 'session.save_path='+str(core.ENV.sessions), '-r',
                        'session_id($argv[1]); session_start(); $_SESSION["forgot_attempts"]=array_fill(0,5,time()-601); session_write_close();', sid], check=True)
        self.api('auth/forgot_password.php', dict(email='unknown09@example.test'))
        self.client = core.urllib.request.build_opener(core.urllib.request.HTTPCookieProcessor(core.http.cookiejar.CookieJar()))
        self.api('auth/forgot_password.php', dict(email='seller.one@example.test'))
        self.assertEqual(core.ENV.mysql('SELECT reset_requested FROM users WHERE id=1'), '1')

    def test_report_top_five_matches_sql(self):
        self.login()
        month = core.profile.orders.TODAY[:7]
        for i in range(6):
            self.csv(f'code,name,type,email,phone,facebook,note\nT09-{i},Top {i},lead,top{i}@example.test,,,\n')
            self.api('customers/import_confirm.php', {})
            cid = int(core.ENV.mysql(f"SELECT id FROM customers WHERE code='T09-{i}'"))
            self.api('orders/save.php', dict(phase='commit',customer_id=cid,order_date=core.profile.orders.TODAY,product_name='Top',quantity=1,unit_price=str(90000000+i),payment_status=1,paid_amount='0'))
        data = self.api(f'report/index.php?from={month}&to={month}')['data']
        rows = core.ENV.mysql(f"SELECT customer_id,SUM(total_amount) FROM orders WHERE user_id=1 AND payment_status<>4 AND DATE_FORMAT(order_date,'%Y-%m')='{month}' GROUP BY customer_id ORDER BY SUM(total_amount) DESC,COUNT(*) DESC,customer_id ASC LIMIT 5")
        self.assertEqual([(str(c['id']),str(c['revenue'])) for c in data['top_customers']], [tuple(r.split('\t')) for r in rows.splitlines()])

    def test_registration_password_matrix_no_writes(self):
        before = core.ENV.mysql('SELECT COUNT(*) FROM users')
        for value in ['', 'short1', 'abcdefgh', '12345678', 'a'*33+'1']:
            result = self.api('user/register.php', self.registration(password=value), status=422)
            self.assertIn('password', result['errors'])
        self.api('user/register.php', self.registration(password_confirm='Wrong123'), status=422)
        self.api('user/register.php', self.registration(email='seller.one@example.test'), status=422)
        self.assertEqual(core.ENV.mysql('SELECT COUNT(*) FROM users'), before)

    def test_registration_avatar_invalid_and_validate_no_files(self):
        before = set(core.ENV.avatars.iterdir())
        for content, filename in [(b'not image', 'fake.png'), (b'<svg/>', 'evil.svg'), (b'x'*(2*1024*1024+1), 'large.png')]:
            result = self.api('user/register.php', self.registration(), status=422,
                              upload=('avatar', filename, content, 'image/png'))
            self.assertIn('avatar', result['errors'])
        self.api('user/register.php', self.registration('validate'),
                 upload=('avatar', 'valid.png', (core.ENV.images/'valid.png').read_bytes(), 'image/png'))
        self.assertEqual(set(core.ENV.avatars.iterdir()), before)

    def test_registration_rejects_executable_trailer(self):
        # Same rejection contract as Profile; never execute uploaded bytes.
        image = (core.ENV.images/'valid.gif').read_bytes() + b'<?php echo "TASK09"; ?>'
        self.api('user/register.php', self.registration(), status=422,
                 upload=('avatar', 'poly.gif', image, 'image/gif'))

    def test_import_template_bom_duplicates_update_skip(self):
        self.login()
        env = core.ENV
        before = env.mysql('SELECT COUNT(*) FROM customers')
        template = (core.ROOT/'final-api/web/import_template.csv').read_text(encoding='utf-8-sig')
        preview = self.csv('\ufeff'+template)
        self.assertEqual(preview['summary']['total'], 2)
        self.assertEqual(env.mysql('SELECT COUNT(*) FROM customers'), before)
        text = 'code,name,type,email,phone,facebook,note\nTASK09,Nguyễn Test,lead,task09@example.test,,,\n'
        self.csv(text)
        self.assertEqual(self.api('customers/import_confirm.php', {})['data']['inserted'], 1)
        preview = self.csv(text)
        self.assertEqual(preview['summary']['will_skip'], 1)
        preview = self.csv(text.replace('Nguyễn Test', 'Updated'), on_duplicate='update')
        self.assertEqual(preview['summary']['will_update'], 1)
        self.assertEqual(env.mysql("SELECT name FROM customers WHERE code='TASK09'"), 'Nguyễn Test')
        self.assertEqual(self.api('customers/import_confirm.php', {})['data']['updated'], 1)
        self.assertEqual(env.mysql("SELECT name FROM customers WHERE code='TASK09'"), 'Updated')
        duplicate = self.csv(text+text.split('\n')[1]+'\n')
        self.assertEqual(duplicate['summary']['error'], 1)

    def test_import_format_encoding_limits(self):
        self.login()
        header = 'code,name,type,email,phone,facebook,note\n'
        for raw in [b'bad,header\nx,y\n', header.encode(), b'\xff\xfeinvalid', b'\x00invalid',
                    (header+''.join(f',Row{i},lead,row{i}@example.test,,,\n' for i in range(1001))).encode(), b'x'*(2*1024*1024+1)]:
            self.api('customers/import_preview.php', {}, status=422, upload=('file', 'invalid.csv', raw, 'text/csv'))

    def test_import_transaction_second_row_failure_and_retry(self):
        self.login()
        env = core.ENV
        before = env.mysql('SELECT COUNT(*) FROM customers')
        self.csv('code,name,type,email,phone,facebook,note\nT09A,First,lead,first09@example.test,,,\nT09B,Second,lead,second09@example.test,,,\n')
        env.mysql("DELIMITER //\nCREATE TRIGGER task09_fail BEFORE INSERT ON customers FOR EACH ROW BEGIN IF NEW.code='T09B' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='TASK09 injected failure'; END IF; END//\nDELIMITER ;")
        response = self.api('customers/import_confirm.php', {}, status=400)
        self.assertNotIn('SQL', json.dumps(response))
        self.assertEqual(env.mysql('SELECT COUNT(*) FROM customers'), before)
        self.assertEqual(env.mysql("SELECT COUNT(*) FROM customers WHERE code='T09A'"), '0')
        env.mysql('DROP TRIGGER task09_fail')
        self.assertEqual(self.api('customers/import_confirm.php', {})['data']['inserted'], 2)

    def test_report_seven_kpi_sql_empty_previous_zero(self):
        self.login()
        env = core.ENV
        month = core.profile.orders.TODAY[:7]
        env.mysql('DELETE FROM orders; DELETE FROM customer_activities; DELETE FROM customers')
        data = self.api(f'report/index.php?from={month}&to={month}')['data']
        self.assertFalse(data['has_data'])
        for key in ['total_customers', 'new_customers', 'revenue', 'orders', 'receivable']:
            self.assertEqual(int(data['kpi'][key]), 0)
        self.assertIsNone(data['kpi']['conversion_rate'])
        self.assertIsNone(data['kpi']['aov'])
        self.assertEqual(data['top_customers'], [])
        self.csv('code,name,type,email,phone,facebook,note\nT09,Report,lead,report09@example.test,,,\n')
        self.api('customers/import_confirm.php', {})
        cid = int(env.mysql("SELECT id FROM customers WHERE code='T09'"))
        self.api('orders/save.php', dict(phase='commit',customer_id=cid,order_date=core.profile.orders.TODAY,
                 product_name='Report',quantity=3,unit_price='12345',payment_status=2,paid_amount='10000'))
        data = self.api(f'report/index.php?from={month}&to={month}')['data']
        expected = dict(total_customers=1,new_customers=1,conversion_rate=100,revenue=37035,orders=1,aov=37035,receivable=27035)
        for key, value in expected.items(): self.assertEqual(int(data['kpi'][key]), value, key)
        for key in ['revenue_change_pct','orders_change_pct','new_customers_change_pct']:
            self.assertIsNone(data['kpi'][key])
        self.assertEqual(data['revenue'], [37035])
        self.assertEqual(data['paid'], [10000])
        self.assertEqual(data['top_customers'][0]['id'], cid)
        self.assertEqual(str(data['kpi']['revenue']), env.mysql('SELECT SUM(total_amount) FROM orders WHERE user_id=1'))
        orders = self.api('orders/index.php')['data']['totals']
        self.assertEqual(int(orders['remaining_amount']), 27035)


if __name__ == '__main__':
    env = core.profile.start_environment()
    core.ENV = env
    results = []
    try:
        for directory in ['auth','customers','dashboard','report']:
            shutil.copytree(core.ROOT/'final-api/api'/directory, env.web/'api'/directory)
        for name in ['register.php','activate.php']:
            shutil.copy2(core.ROOT/'final-api/api/user'/name, env.web/'api/user'/name)
        shutil.copy2(core.ROOT/'final-api/web/import_template.csv', env.web/'web/import_template.csv')
        with (env.root/'http-tests.log').open('w',encoding='utf-8') as log:
            result = unittest.TextTestRunner(stream=log,verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Acceptance))
        print((env.root/'http-tests.log').read_text(encoding='utf-8'), flush=True)
        results.append(dict(suite='HTTP_SQL',pass_count=result.testsRun-len(result.failures)-len(result.errors),fail_count=len(result.failures),error_count=len(result.errors)))
        # Reset before browser: production Auth throughout, no interception.
        env.reset()
        with (env.web/'.env').open('a',encoding='utf-8') as config: config.write('MAIL_DRIVER=log\nFRONTEND_URL=http://localhost:5173\n')
        port = core.profile.orders.free_port()
        node = shutil.which('node')
        child = os.environ | {'CRM_REAL_PHP':f'http://127.0.0.1:{env.http_ports[0]}','CRM_VITE_PORT':str(port)}
        env.spawn([node,str(HERE.parent/'profile/vite_real.mjs')], 'vite', cwd=core.ROOT/'frontend',env=child)
        base = f'http://127.0.0.1:{port}'
        for _ in range(100):
            try: urllib.request.urlopen(base,timeout=1).close(); break
            except OSError: time.sleep(.1)
        else: raise RuntimeError('BLOCKED Vite startup')
        child |= {'CRM_TEST_URL':base,'CRM_REAL_ARTIFACTS':str(env.root),'CRM_PROFILE_PNG':str(env.images/'valid.png'),
                  'CRM_TEST_PHP':env.php,'CRM_MYSQL_BIN':str(env.bin),'CRM_DB_PORT':str(env.port),'CRM_DB_NAME':env.database}
        with (env.root/'browser.log').open('w',encoding='utf-8') as log:
            browser = subprocess.run([node,'--test',str(HERE/'task09.browser.mjs')],cwd=core.ROOT/'frontend',env=child,stdout=log,stderr=subprocess.STDOUT)
        print((env.root/'browser.log').read_text(encoding='utf-8'),flush=True)
        records = json.loads((env.root/'browser-results.json').read_text(encoding='utf-8'))
        results.append(dict(suite='Chromium',exit_code=browser.returncode,
                            pass_count=sum(r['status']=='PASS' for r in records),fail_count=sum(r['status']=='FAIL' for r in records)))
        (env.root/'summary.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
        raise SystemExit(0 if result.wasSuccessful() and browser.returncode==0 else 1)
    finally:
        print('TASK09 artifacts:',env.root,flush=True)
        env.close()
