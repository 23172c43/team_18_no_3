"""All TASK09/Core cases plus targeted post-merge checks, production unmodified."""
import hashlib
import html
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import unittest
import urllib.request

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('task09', HERE/'run_task09.py')
t09 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t09)
core = t09.core


class Acceptance(t09.Acceptance):
    def test_customer_boolean_filters(self):
        self.login()
        for value in ['true','false','0','1']:
            self.api('customers/index.php?need_contact='+value)
        self.api('customers/index.php?page=0', status=422)

    def customer(self, **changes):
        return dict(phase='commit',name='TASK10 Customer',customer_type=1,
                    email='task10-customer@example.test',phone='',facebook='',note='') | changes

    def test_customer_crud_transaction_and_owner(self):
        self.login()
        before = core.ENV.mysql('SELECT COUNT(*) FROM customers')
        self.api('customers/save.php',self.customer(phase='validate'))
        self.assertEqual(core.ENV.mysql('SELECT COUNT(*) FROM customers'),before)
        cid = self.api('customers/save.php',self.customer())['data']['customer']['id']
        self.assertRegex(core.ENV.mysql(f'SELECT code FROM customers WHERE id={cid}'),r'^KH\d{5}$')
        self.api('customers/save.php',self.customer(id=cid,name='Updated'))
        self.assertEqual(core.ENV.mysql(f'SELECT name FROM customers WHERE id={cid}'),'Updated')
        self.api('customers/save.php',self.customer(email='seller.two.customer@example.test'))
        self.api('customers/save.php',self.customer(id=5),status=422)
        self.api('customers/delete.php',dict(id=cid))
        self.assertEqual(core.ENV.mysql(f'SELECT COUNT(*) FROM customers WHERE id={cid}'),'0')

    def test_customer_vietnamese_validation(self):
        self.login()
        data = self.api('customers/save.php', self.customer(name=''), status=422)
        self.assertEqual(data['errors']['name'],'Hãy nhập tên khách hàng.')

    def activity(self, **changes):
        return dict(customer_id=4,activity_type=1,activity_at='2026-01-01 10:00:00',
                    next_contact_at='2026-01-02 10:00:00',content='TASK10') | changes

    def test_activity_valid_seconds_and_minutes(self):
        self.login()
        for value in ['2026-01-01 10:00:00','2026-01-01 10:00']:
            self.api('customers/activity.php',self.activity(activity_at=value))

    def test_activity_invalid_dates_and_vietnamese_validation(self):
        self.login()
        self.api('customers/activity.php',self.activity(activity_at='2026-02-30 10:00:00'),status=422)
        result = self.api('customers/activity.php', self.activity(activity_type=99), status=422)
        self.assertEqual(result['errors']['activity_type'],'Hình thức chăm sóc không hợp lệ.')

    def admin(self):
        self.login('admin001','DemoAdmin2026')

    def test_admin_list_filters_and_pagination(self):
        self.admin()
        for query in ['', '?status=1','?reset_requested=1','?page_size=20','?page=2']:
            data = self.api('admin/users.php'+query)['data']
            self.assertLessEqual(len(data['items']),20)
            for row in data['items']:
                self.assertNotIn('password',row)
                if query=='?status=1': self.assertEqual(row['status'],1)
                if query=='?reset_requested=1': self.assertEqual(row['reset_requested'],1)

    def test_admin_search_native_prepares(self):
        self.admin()
        data = self.api('admin/users.php?q=seller.one')['data']
        self.assertEqual([row['id'] for row in data['items']],[1])

    def test_admin_vietnamese_validation(self):
        self.admin()
        response = self.api('admin/users.php?page_size=11',status=422)
        # Approved by Thao in TASK10 review follow-up; No2 specifies 10/20 rows
        # but does not prescribe this message verbatim.
        self.assertEqual(response['errors']['page_size'],'Số dòng mỗi trang phải là 10 hoặc 20.')

    def test_admin_role_permissions(self):
        self.api('admin/users.php',status=401)
        self.login()
        self.api('admin/users.php',status=403)

    def test_admin_lock_unlock_and_delete(self):
        self.login()
        user_client=self.client
        self.client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(core.http.cookiejar.CookieJar()))
        self.admin()
        admin_client=self.client
        self.api('admin/user_action.php',dict(id=1,action='lock'))
        self.client=user_client
        self.api('auth/me.php',status=401)
        self.client=admin_client
        self.api('admin/user_action.php',dict(id=1,action='unlock'))
        self.api('admin/user_action.php',dict(id=1,action='delete'),status=409)
        self.api('admin/user_action.php',dict(id=999999,action='lock'),status=404)

    def test_admin_reset_mail_log(self):
        self.admin()
        before=core.ENV.mysql('SELECT password FROM users WHERE id=1')
        core.ENV.mysql('UPDATE users SET reset_requested=1 WHERE id=1')
        self.api('admin/user_action.php',dict(id=1,action='reset'))
        self.assertNotEqual(core.ENV.mysql('SELECT password FROM users WHERE id=1'),before)
        self.assertEqual(core.ENV.mysql('SELECT reset_requested,reset_requested_at IS NULL FROM users WHERE id=1'),'0\t1')
        content=(core.ENV.web/'batch/log/mail.log').read_text(encoding='utf-8')
        temporary=re.search(r'Temporary password: <strong>(.*?)</strong>',content)
        self.assertIsNotNone(temporary)
        self.assertEqual(len(temporary[1]),10)
        self.assertRegex(temporary[1],r'\d')
        self.assertTrue(core.ENV.verify(html.unescape(temporary[1])))

    def test_real_login_at_preserved_and_role_switch(self):
        self.login()
        jar=next(h.cookiejar for h in self.client.handlers if hasattr(h,'cookiejar'))
        sid=next(c.value for c in jar if c.name=='PHPSESSID')
        subprocess.run([core.ENV.php,'-d','session.save_path='+str(core.ENV.sessions),'-r',
          'session_id($argv[1]); session_start(); $_SESSION["user"]["login_at"]="2026-01-01 01:23"; session_write_close();',sid],check=True)
        self.assertEqual(self.api('auth/me.php')['data']['login_at'],'2026-01-01 01:23')
        self.api('user/profile.php',dict(name='TASK10 timestamp'),
                 upload=('avatar','valid.png',(core.ENV.images/'valid.png').read_bytes(),'image/png'))
        self.assertEqual(self.api('auth/me.php')['data']['login_at'],'2026-01-01 01:23')
        self.api('user/change_password.php',dict(current_password='DemoCrm2026',new_password='Task10Changed2026',confirm_password='Task10Changed2026'))
        self.assertEqual(self.api('auth/me.php')['data']['login_at'],'2026-01-01 01:23')
        self.admin()
        data=self.api('auth/me.php')['data']
        self.assertEqual(data['role'],'admin')
        self.assertNotEqual(data['login_at'],'2026-01-01 01:23')
        self.api('user/profile.php',status=403)

    def test_admin_reset_replay_requires_pending_flag(self):
        self.admin()
        core.ENV.mysql('UPDATE users SET reset_requested=0 WHERE id=1')
        before=core.ENV.mysql('SELECT password FROM users WHERE id=1')
        # Spec No2 requires conditional UPDATE reset_requested=1 and no second reset.
        self.api('admin/user_action.php',dict(id=1,action='reset'))
        self.assertEqual(core.ENV.mysql('SELECT password FROM users WHERE id=1'),before,
                         'Reset without pending request must not replace password')

    def test_admin_reset_mail_failure_rolls_back(self):
        self.admin()
        env=core.ENV
        env.mysql('UPDATE users SET reset_requested=1 WHERE id=1')
        before=env.mysql('SELECT password,reset_requested FROM users WHERE id=1')
        log=env.web/'batch/log/mail.log'
        saved=env.root/'mail-before-failure.private'
        if log.exists(): log.rename(saved)
        log.mkdir()
        try:
            self.api('admin/user_action.php',dict(id=1,action='reset'),status=500)
            self.assertEqual(env.mysql('SELECT password,reset_requested FROM users WHERE id=1'),before)
        finally:
            log.rmdir()
            if saved.exists(): saved.rename(log)

    def test_customer_save_failure_rolls_back(self):
        self.login()
        env=core.ENV
        before=env.mysql('SELECT COUNT(*) FROM customers')
        env.mysql("CREATE TRIGGER task10_customer_failure BEFORE INSERT ON customers FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='TASK10 injected failure'")
        try:
            self.api('customers/save.php',self.customer(),status=500)
            self.assertEqual(env.mysql('SELECT COUNT(*) FROM customers'),before)
        finally:
            env.mysql('DROP TRIGGER task10_customer_failure')

    def test_registration_stored_bytes_retain_inert_marker(self):
        original=(core.ENV.images/'valid.gif').read_bytes()+b'TASK10_INERT_TRAILER'
        self.api('user/register.php',self.registration(),upload=('avatar','safe.gif',original,'image/gif'))
        name=core.ENV.mysql("SELECT avatar FROM users WHERE email='task08@example.test'")
        stored=(core.ENV.avatars/name).read_bytes()
        observation=dict(input_sha256=hashlib.sha256(original).hexdigest(),
                         stored_sha256=hashlib.sha256(stored).hexdigest(),
                         original_preserved=stored==original,marker_preserved=b'TASK10_INERT_TRAILER' in stored)
        (core.ENV.root/'registration-storage.json').write_text(json.dumps(observation,indent=2))
        self.assertNotIn(b'TASK10_INERT_TRAILER',stored,'Registration must sanitize image trailers under security acceptance')

    def test_shared_helper_vietnamese_message(self):
        script="require $argv[1]; try { generateRandomPassword(7); } catch (Throwable $e) { echo $e->getMessage(); }"
        result=subprocess.check_output([core.ENV.php,'-r',script,str(core.ENV.web/'app/common/helpers.php')],text=True)
        self.assertEqual(result,'Mật khẩu ngẫu nhiên phải dài ít nhất 8 ký tự.')

    def test_batch_cli_and_http_guard(self):
        env=core.ENV
        env.mysql("DELETE FROM customer_activities WHERE user_id=3; DELETE FROM orders WHERE user_id=3; DELETE FROM customers WHERE user_id=3")
        env.mysql("UPDATE users SET status=0,created=NOW()-INTERVAL 2 DAY,avatar='task10-stale.gif' WHERE id=3")
        (env.avatars/'task10-stale.gif').write_bytes((env.images/'valid.gif').read_bytes())
        result=subprocess.run([env.php,str(env.web/'batch/delete_inactive_users.php')],capture_output=True,text=True)
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertEqual(env.mysql('SELECT COUNT(*) FROM users WHERE id=3'),'0')
        self.assertEqual(env.mysql('SELECT COUNT(*) FROM users WHERE id IN (1,2,4)'),'3')
        self.assertFalse((env.avatars/'task10-stale.gif').exists())
        try: response=urllib.request.urlopen(f'http://127.0.0.1:{env.http_ports[0]}/batch/delete_inactive_users.php')
        except urllib.error.HTTPError as error: response=error
        self.assertEqual(response.status,403)


class Result(unittest.TextTestResult):
    records=[]
    def addSuccess(self,test):
        super().addSuccess(test)
        self.records.append(dict(id=test.id(),status='PASS'))
    def addFailure(self,test,error):
        super().addFailure(test,error)
        self.records.append(dict(id=test.id(),status='FAIL',detail=self._exc_info_to_string(error,test)))
    def addError(self,test,error):
        super().addError(test,error)
        self.records.append(dict(id=test.id(),status='FAIL',detail=self._exc_info_to_string(error,test)))


if __name__=='__main__':
    env=core.profile.start_environment()
    core.ENV=env
    try:
        for directory in ['auth','customers','dashboard','report','admin']:
            shutil.copytree(core.ROOT/'final-api/api'/directory,env.web/'api'/directory)
        for name in ['register.php','activate.php']:
            shutil.copy2(core.ROOT/'final-api/api/user'/name,env.web/'api/user'/name)
        shutil.copytree(core.ROOT/'final-api/batch',env.web/'batch',ignore=shutil.ignore_patterns('*.log'))
        shutil.copy2(core.ROOT/'final-api/web/import_template.csv',env.web/'web/import_template.csv')
        hashes={}
        for p in env.web.rglob('*.php'):
            relative=p.relative_to(env.web)
            source=core.ROOT/'final-api'/relative
            assert source.is_file() and source.read_bytes()==p.read_bytes(),relative
            hashes[str(relative)]=hashlib.sha256(p.read_bytes()).hexdigest()
        (env.root/'tested-source.json').write_text(json.dumps(hashes,indent=2))
        with (env.root/'http-tests.log').open('w',encoding='utf-8') as log:
            result=unittest.TextTestRunner(stream=log,verbosity=2,resultclass=Result).run(unittest.defaultTestLoader.loadTestsFromTestCase(Acceptance))
        print((env.root/'http-tests.log').read_text(encoding='utf-8'),flush=True)
        (env.root/'http-results.json').write_text(json.dumps(Result.records,indent=2),encoding='utf-8')
        env.reset()
        with (env.web/'.env').open('a') as f: f.write('MAIL_DRIVER=log\nFRONTEND_URL=http://localhost:5173\n')
        port=core.profile.orders.free_port()
        child=os.environ|{'CRM_REAL_PHP':f'http://127.0.0.1:{env.http_ports[0]}','CRM_VITE_PORT':str(port)}
        env.spawn(['node',str(HERE.parent/'profile/vite_real.mjs')],'vite',cwd=core.ROOT/'frontend',env=child)
        base=f'http://127.0.0.1:{port}'
        for _ in range(100):
            try: urllib.request.urlopen(base,timeout=1).close(); break
            except OSError: time.sleep(.1)
        else: raise RuntimeError('BLOCKED Vite startup')
        child|={'CRM_TEST_URL':base,'CRM_REAL_ARTIFACTS':str(env.root),'CRM_PROFILE_PNG':str(env.images/'valid.png'),
                'CRM_TEST_PHP':env.php,'CRM_MYSQL_BIN':str(env.bin),'CRM_DB_PORT':str(env.port),'CRM_DB_NAME':env.database}
        with (env.root/'browser.log').open('wb') as log:
            browser=subprocess.run(['node','--test',str(HERE/'task10.browser.mjs')],cwd=core.ROOT/'frontend',env=child,stdout=log,stderr=subprocess.STDOUT)
        print((env.root/'browser.log').read_text(encoding='utf-8'),flush=True)
        env.reset()
        with (env.web/'.env').open('a') as f: f.write('MAIL_DRIVER=log\n')
        with (env.root/'admin-browser.log').open('wb') as log:
            admin_browser=subprocess.run(['node','--test',str(HERE/'task10.admin.browser.mjs')],cwd=core.ROOT/'frontend',env=child,stdout=log,stderr=subprocess.STDOUT)
        print((env.root/'admin-browser.log').read_text(encoding='utf-8'),flush=True)
        print('TASK10 acceptance artifacts:',env.root,flush=True)
        raise SystemExit(int(not result.wasSuccessful() or browser.returncode!=0 or admin_browser.returncode!=0))
    finally:
        env.close()
