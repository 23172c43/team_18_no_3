"""TASK 06: repeat DB assertions/metadata/failed import checks on a private server.

No existing database or .env is used. The reused Environment owns its temp datadir.
"""
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys
import unittest
import urllib.error
import urllib.request
import uuid

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
SQL = ROOT / 'final-api/sql'
spec = importlib.util.spec_from_file_location('orders_environment', ROOT / 'final-api/api/orders/tests/run_orders.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
ENV = None


class DatabaseAudit(unittest.TestCase):
    def fresh(self, seed=True):
        ENV.database = 'crm_no3_task01a_test_audit_' + uuid.uuid4().hex[:10]
        ENV.mysql(f'CREATE DATABASE {ENV.database} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', database=False)
        ENV.mysql((SQL / 'schema.sql').read_text(encoding='utf-8'))
        if seed: ENV.mysql((SQL / 'seed.sql').read_text(encoding='utf-8'))

    def counts(self):
        return [int(ENV.mysql(f'SELECT COUNT(*) FROM {table}')) for table in
                ['admins', 'users', 'customers', 'customer_activities', 'orders']]

    def test_01_import_and_78_real_verify_assertions(self):
        self.fresh()
        self.assertEqual(self.counts(), [1, 4, 7, 5, 8])
        output = ENV.mysql((SQL / 'verify.sql').read_text(encoding='utf-8'))
        (ENV.root / 'schema-verify.log').write_text(output, encoding='utf-8')
        count = sum(line.startswith('PASS: ') for line in output.splitlines())
        self.assertEqual(count, 78)
        print(f'DB: {count} SQL assertions; counts 1/4/7/5/8', flush=True)

    def test_02_all_55_spec_fields_types_and_declared_defaults(self):
        self.fresh()
        doc = (ROOT / 'docs/No3_quan_ly_khach_hang_crm.md').read_text(encoding='utf-8')
        expected = []
        for table in ['admins', 'users', 'customers', 'customer_activities', 'orders']:
            section = re.search(r'^#### '+table+r'\s*\n(.*?)(?=^#### |^### |\Z)', doc, re.M | re.S).group(1)
            for line in section.splitlines():
                cells = [cell.strip() for cell in line.split('|')]
                if len(cells) < 7 or not cells[1].isdigit(): continue
                name, datatype, default = cells[2:5]
                actual = ENV.mysql(f"SELECT column_type,COALESCE(column_default,'<NULL>'),is_nullable,extra FROM information_schema.columns "
                                   f"WHERE table_schema=DATABASE() AND table_name='{table}' AND column_name='{name}'").split('\t')
                self.assertEqual(actual[0].lower().replace(' ', ''), datatype.lower().replace(' ', ''), (table, name))
                if name == 'id': self.assertIn('auto_increment', actual[3])
                elif default: self.assertEqual(actual[1].strip("'"), default, (table, name))
                expected.append((table, name))
        self.assertEqual(len(expected), 55)
        self.assertEqual(int(ENV.mysql('SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()')), 55)
        metadata = [json.loads(line) for line in ENV.mysql("SELECT JSON_OBJECT('table',table_name,'column',column_name,"
            "'type',column_type,'nullable',is_nullable,'default',column_default,'extra',extra) "
            "FROM information_schema.columns WHERE table_schema=DATABASE() ORDER BY table_name,ordinal_position").splitlines()]
        (ENV.root / 'columns-55.json').write_text(json.dumps(metadata, indent=2), encoding='utf-8')
        print('DB: 55/55 specified fields/types/defaults match live metadata', flush=True)

    def test_03_verify_rejects_incorrect_expectation(self):
        self.fresh()
        source = (SQL / 'verify.sql').read_text(encoding='utf-8')
        self.assertIn('13100000', source)
        with self.assertRaises(AssertionError): ENV.mysql(source.replace('13100000', '13100001'))
        self.assertEqual(self.counts(), [1, 4, 7, 5, 8])

    def test_04_seed_is_atomic_when_orders_insert_fails(self):
        self.fresh(seed=False)
        ENV.mysql("CREATE TRIGGER fail_seed BEFORE INSERT ON orders FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='audit injected failure'")
        seed = (SQL / 'seed.sql').read_text(encoding='utf-8')
        with self.assertRaises(AssertionError): ENV.mysql(seed)
        self.assertEqual(self.counts(), [0, 0, 0, 0, 0])
        # Exercise the client that continues after errors as well as fail-fast.
        self.fresh(seed=False)
        ENV.mysql("CREATE TRIGGER fail_seed BEFORE INSERT ON orders FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='audit injected failure'")
        args = [str(ENV.bin / 'mysql.exe'), '--no-defaults', '--protocol=tcp', '--host=127.0.0.1',
                f'--port={ENV.port}', '--user=root', '--force', f'--database={ENV.database}', '--default-character-set=utf8mb4']
        continued = subprocess.run(args, input=seed.encode('utf-8'), capture_output=True)
        self.assertIn(b'audit injected failure', continued.stderr)
        self.assertEqual(self.counts(), [0, 0, 0, 0, 0])

    def test_05_cli_fixtures_return_http_404(self):
        for relative in ['api/orders/tests/fixture.php', 'api/user/tests/fixture.php', 'sql/tests/main_helpers_probe.php']:
            target = ENV.web / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes((ROOT / 'final-api' / relative).read_bytes())
            with self.assertRaises(urllib.error.HTTPError) as rejected:
                urllib.request.urlopen(f'http://127.0.0.1:{ENV.http_ports[0]}/{relative}', timeout=5)
            self.assertEqual(rejected.exception.code, 404)
            self.assertEqual(rejected.exception.read(), b'')

    def test_06_main_helper_basic_contract_and_seed_hashes(self):
        # Reset also points the private .env/CLI fixture at a fresh schema+seed.
        ENV.reset()
        helper = ENV.web / 'app/common/helpers.php'
        helper.write_bytes(subprocess.check_output(['git', '-C', str(ROOT), 'show', 'origin/main:final-api/app/common/helpers.php']))
        output = subprocess.check_output([ENV.php, str(SQL / 'tests/main_helpers_probe.php'),
                                         str(ENV.web / 'app/common/auth.php'), str(helper)], text=True)
        report = json.loads(output)
        (ENV.root / 'main-helper-observations.json').write_text(output, encoding='utf-8')
        self.assertTrue(report['requires_transaction'])
        self.assertEqual(report['user1_next'], 'DH000007')
        self.assertEqual(report['user2_next'], 'DH000003')
        self.assertEqual(report['max_suffix_not_last_id'], 'DH000101')
        self.assertTrue(report['overflow_rejected'])
        self.assertTrue(report['customer_overflow_rejected'])
        self.assertEqual(report['samples_without_digit'], 0)
        self.assertTrue(report['seed_user_hashes_verify'])
        self.assertTrue(report['seed_admin_hash_verifies'])
        # Record findings owned by Member2; do not change their helpers to pass.
        print('MAIN HELPER OBSERVATIONS:', json.dumps(report), flush=True)
        print('EXTERNAL FINDING:', 'FAIL: code exceeds six digits' if not report['overflow_valid_six_digits'] else 'PASS', flush=True)

    def test_07_default_php_upload_fails_closed_when_gd_is_disabled(self):
        # Unlike the Profile runner, these servers use the unmodified php.ini.
        gd = subprocess.check_output([ENV.php, '-r', "echo extension_loaded('gd') ? '1' : '0';"], text=True)
        if gd != '0': self.skipTest('Default PHP now enables GD; deployment setting has changed')
        ENV.reset()
        target = ENV.web / 'api/user/profile.php'
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((ROOT / 'final-api/api/user/profile.php').read_bytes())
        images = ENV.root / 'gd-probe-images'
        images.mkdir()
        subprocess.run([ENV.php, '-d', 'extension=gd', str(ROOT / 'final-api/api/user/tests/fixture.php'), 'images', str(images)], check=True)
        user_spec = importlib.util.spec_from_file_location('profile_requests', ROOT / 'final-api/api/user/tests/run_profile.py')
        user_module = importlib.util.module_from_spec(user_spec)
        user_spec.loader.exec_module(user_module)
        code, body, _ = user_module.request(ENV, fields={'name': 'Must not persist'},
            files=[('valid.png', (images / 'valid.png').read_bytes(), 'image/png')])
        self.assertEqual(code, 500)
        self.assertEqual(body['message'], 'Máy chủ chưa hỗ trợ xử lý ảnh. Vui lòng liên hệ quản trị viên.')
        self.assertEqual(ENV.mysql('SELECT name FROM users WHERE id=1'), 'Demo Seller One')
        print('DEFAULT PHP CONFIG: GD disabled; valid PNG fails closed with HTTP 500, DB unchanged', flush=True)


if __name__ == '__main__':
    ENV = module.Environment('C:/xampp/php/php.exe', 'C:/xampp/mysql/bin')
    try:
        ENV.start()
        result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(DatabaseAudit))
        print('Database audit artifacts:', ENV.root, flush=True)
        raise SystemExit(0 if result.wasSuccessful() else 1)
    finally: ENV.close()
