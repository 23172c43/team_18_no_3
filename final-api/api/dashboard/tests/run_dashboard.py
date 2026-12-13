"""Dashboard HTTP regression tests on a private MariaDB datadir and CLI sessions.

Reuses TASK 02's environment without changing it. No production DB/.env is used.
"""
import datetime as dt
import importlib.util
import json
from pathlib import Path
import shutil
import sys
import unittest
import urllib.error
import urllib.request

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('orders_environment', HERE.parents[1] / 'orders/tests/run_orders.py')
orders = importlib.util.module_from_spec(spec)
spec.loader.exec_module(orders)
VIETNAM = dt.timezone(dt.timedelta(hours=7))


def start_environment():
    env = orders.Environment('C:/xampp/php/php.exe', 'C:/xampp/mysql/bin')
    try:
        env.start()
        target = env.web / 'api/dashboard'
        target.mkdir()
        shutil.copy2(HERE.parent / 'reminders.php', target / 'reminders.php')
        return env
    except BaseException:
        env.close()
        raise


def request(env, cookie='default', query='', method='GET'):
    if cookie == 'default':
        cookie = env.user1
    headers = {'Cookie': cookie} if cookie else {}
    req = urllib.request.Request(f'http://127.0.0.1:{env.http_ports[0]}/api/dashboard/reminders.php{query}',
                                 headers=headers, method=method)
    try:
        response = urllib.request.urlopen(req, timeout=15)
    except urllib.error.HTTPError as error:
        response = error
    body = json.loads(response.read().decode('utf-8'))
    assert isinstance(body.get('success'), bool) and isinstance(body.get('message'), str), body
    return response.status, body


ENV = None


class DashboardHTTP(unittest.TestCase):
    def setUp(self):
        ENV.reset()
        # A long runner can import this module before Vietnam midnight and run
        # cases after it. Build each case's dates at setup, never at import time.
        self.today = dt.datetime.now(VIETNAM).date()
        # Deliberately disagree with Vietnam. MySQL also starts in UTC.
        with (ENV.web / '.env').open('a', encoding='utf-8') as file:
            file.write('APP_TIMEZONE=Pacific/Honolulu\n')

    def api(self, status=200, **kwargs):
        code, body = request(ENV, **kwargs)
        self.assertEqual(code, status, body)
        self.assertEqual(body['success'], status == 200)
        return body['data'] if status == 200 else body

    def contacts(self, times):
        ENV.mysql('UPDATE customers SET next_contact_at=NULL WHERE user_id=1')
        for index, time in enumerate(times, 100):
            value = 'NULL' if time is None else f"'{time}'"
            ENV.mysql(f"INSERT INTO customers(id,user_id,code,name,email,next_contact_at) "
                      f"VALUES({index},1,'TEST{index}','Contact {index}','test{index}@example.test',{value})")

    def test_01_access_and_method(self):
        self.api(401, cookie=None)
        self.api(403, cookie=ENV.admin)
        self.api(401, cookie=ENV.session('user', 3))
        self.api(401, cookie=ENV.session('user', 4))
        self.api(405, method='POST')
        self.api()
        ENV.mysql('UPDATE users SET status=2 WHERE id=1')
        self.api(401)  # Lock takes effect on the next request of an existing session.

    def test_02_seed_and_owner_isolation(self):
        one = self.api(query='?user_id=2')
        (ENV.root / 'dashboard-seed-user1.json').write_text(json.dumps(one, ensure_ascii=False, indent=2), encoding='utf-8')
        self.assertEqual(one['summary'], dict(need_contact_count=2, overdue_count=2,
                                             unpaid_order_count=2, unpaid_amount='3500000'))
        self.assertEqual([row['id'] for row in one['customers']], [1, 2])
        self.assertEqual([row['last_activity_type'] for row in one['customers']], [2, 3])
        self.assertEqual([row['id'] for row in one['orders']], [2, 5])
        two = self.api(cookie=ENV.user2, query='?user_id=1')
        self.assertEqual(two['summary'], dict(need_contact_count=1, overdue_count=1,
                                             unpaid_order_count=1, unpaid_amount='1500000'))
        self.assertEqual([row['id'] for row in two['customers']], [5])
        self.assertEqual([row['id'] for row in two['orders']], [8])
        self.assertEqual(two['customers'][0]['last_activity_type'], 5)

    def test_03_vietnam_whole_day_and_null(self):
        yesterday, tomorrow = self.today - dt.timedelta(days=1), self.today + dt.timedelta(days=1)
        self.contacts([f'{self.today} 00:00:00', f'{self.today} 23:59:59', f'{tomorrow} 00:00:00',
                       None, f'{yesterday} 23:59:59'])
        data = self.api()
        self.assertEqual(data['summary']['need_contact_count'], 3)
        self.assertEqual(data['summary']['overdue_count'], 1)
        self.assertEqual([row['id'] for row in data['customers']], [104, 100, 101])
        self.assertEqual([row['overdue_days'] for row in data['customers']], [1, 0, 0])
        self.assertTrue(all(row['last_activity_type'] is None for row in data['customers']))

    def test_04_month_and_year_calendar_days(self):
        month_end = self.today.replace(day=1) - dt.timedelta(days=1)
        year_end = dt.date(self.today.year - 1, 12, 31)
        self.contacts([f'{month_end} 23:59:59', f'{year_end} 23:59:59'])
        values = {row['id']: row['overdue_days'] for row in self.api()['customers']}
        self.assertEqual(values, {100: (self.today-month_end).days, 101: (self.today-year_end).days})

    def test_05_latest_activity_time_then_id_no_duplicates(self):
        self.contacts([f'{self.today} 12:00:00'])
        ENV.mysql("INSERT INTO customer_activities(id,user_id,customer_id,activity_type,activity_at,content) VALUES"
                  "(100,1,100,1,'2020-01-02 10:00:00','tie first'),"
                  "(101,1,100,4,'2020-01-02 10:00:00','tie last'),"
                  "(102,1,100,5,'2020-01-01 10:00:00','older larger id')")
        rows = self.api()['customers']
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['last_activity_type'], 4)

    def test_06_contact_limit_full_summary_and_stable_ties(self):
        self.contacts([f'{self.today} 12:00:00'] * 14)
        first = self.api()
        self.assertEqual(first['summary']['need_contact_count'], 14)
        self.assertEqual(first['summary']['overdue_count'], 0)
        self.assertEqual([row['id'] for row in first['customers']], list(range(100, 110)))
        self.assertEqual(first, self.api())

    def test_07_large_decimal_debt_limit_summary_stable_ties(self):
        ENV.mysql('DELETE FROM orders')
        digits = '(' + ' UNION ALL '.join(f'SELECT {i} AS n' for i in range(10)) + ')'
        ENV.mysql("INSERT INTO orders(user_id,customer_id,order_code,order_date,product_name,quantity,"
                  "unit_price,total_amount,payment_status,paid_amount) "
                  f"SELECT 1,1,CONCAT('BIG',a.n+10*b.n+100*c.n+1000*d.n),'{self.today}',"
                  f"'Exact decimal',1000,999999999,999999999000,2,1 FROM {digits} a CROSS JOIN "
                  f"{digits} b CROSS JOIN {digits} c CROSS JOIN {digits} d")
        ENV.mysql('UPDATE orders SET paid_amount=2 ORDER BY id DESC LIMIT 1')
        data = self.api()
        self.assertEqual(data['summary']['unpaid_order_count'], 10000)
        self.assertEqual(data['summary']['unpaid_amount'], '9999999989989999')
        self.assertEqual(len(data['orders']), 10)
        ids = [row['id'] for row in data['orders']]
        self.assertEqual(ids, sorted(ids))
        self.assertEqual(ids, [int(value) for value in ENV.mysql('SELECT id FROM orders ORDER BY id LIMIT 10').splitlines()])
        for row in data['orders']:
            self.assertEqual(row['total_amount'], '999999999000')
            self.assertEqual(row['paid_amount'], '1')
            self.assertEqual(row['remaining'], '999999998999')
        self.assertEqual(data, self.api())

    def test_08_empty_excludes_paid_cancelled_and_null(self):
        ENV.mysql('UPDATE customers SET next_contact_at=NULL WHERE user_id=1; '
                  'DELETE FROM orders WHERE user_id=1 AND payment_status IN (1,2)')
        self.assertEqual(self.api(), dict(summary=dict(need_contact_count=0, overdue_count=0,
                          unpaid_order_count=0, unpaid_amount='0'), customers=[], orders=[]))

    def test_09_error_is_generic_and_snapshot_is_configured(self):
        source = (HERE.parent / 'reminders.php').read_text(encoding='utf-8')
        self.assertIn('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ', source)
        self.assertLess(source.index('beginTransaction()'), source.index("$pdo->prepare("))
        ENV.mysql('RENAME TABLE customer_activities TO activities_unavailable')
        body = self.api(500)
        self.assertEqual(body['message'], 'Không thể tải nhắc việc. Vui lòng thử lại.')
        self.assertNotIn('SQL', json.dumps(body))


if __name__ == '__main__':
    ENV = start_environment()
    try:
        result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(DashboardHTTP))
        # Test 09 intentionally logs a handled SQL exception. Warnings/fatals are never expected.
        for log in ENV.root.glob('http-*.log'):
            content = log.read_text(errors='replace')
            assert 'PHP Warning' not in content and 'PHP Fatal' not in content, content
        raise SystemExit(0 if result.wasSuccessful() else 1)
    finally:
        print('Dashboard test artifacts:', ENV.root, flush=True)
        ENV.close()
