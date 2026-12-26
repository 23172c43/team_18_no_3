"""Isolated Windows/XAMPP HTTP + MariaDB regression tests. Python stdlib only.

Run: python final-api/api/orders/tests/run_orders.py
No real .env, XAMPP datadir or auth endpoint is used/modified. Tests retain their
unique temp directory for inspection and stop only processes they started.
"""
import argparse
import concurrent.futures
import datetime as dt
import json
import os
import re
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
import uuid

API = Path(__file__).resolve().parents[3]
TESTS = Path(__file__).resolve().parent
TODAY = dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).date().isoformat()
BASE = dict(phase="commit", customer_id=4, order_date=TODAY, product_name="Orders test", quantity=2,
            unit_price=1000, payment_status=1, paid_amount=0, note=None)


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class Environment:
    def __init__(self, php, mysql_bin):
        self.php, self.bin = str(php), Path(mysql_bin)
        for file in [Path(self.php), self.bin / "mysql.exe", self.bin / "mysqld.exe", self.bin / "mysql_install_db.exe"]:
            if not file.is_file():
                raise RuntimeError(f"BLOCKED: missing {file}")
        self.root = Path(tempfile.mkdtemp(prefix="crm_orders_test_"))
        self.web = self.root / "final-api"
        self.sessions = self.root / "sessions"
        self.sessions.mkdir()
        self.procs, self.handles = [], []
        self.port = free_port()
        self.http_ports = [free_port(), free_port()]
        self.sequence = 0

    def spawn(self, args, label, **kwargs):
        if args[0] == self.php and '-S' in args:
            uploads = self.root / 'uploads'
            uploads.mkdir(exist_ok=True)
            args = args[:1] + ['-d', f'upload_tmp_dir={uploads}'] + args[1:]
        log = open(self.root / f"{label}.log", "wb")
        self.handles.append(log)
        proc = subprocess.Popen(args, stdout=log, stderr=log,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), **kwargs)
        self.procs.append(proc)
        return proc

    def mysql(self, sql, database=True):
        args = [str(self.bin / "mysql.exe"), "--no-defaults", "--protocol=tcp", "--host=127.0.0.1",
                f"--port={self.port}", "--user=root", "--batch", "--skip-column-names", "--default-character-set=utf8mb4"]
        if database:
            args.append(f"--database={self.database}")
        result = subprocess.run(args, input=sql.encode("utf-8"), capture_output=True, timeout=15)
        if result.returncode:
            raise AssertionError(result.stderr.decode("utf-8", errors="replace"))
        return result.stdout.decode("utf-8").strip()

    def start(self):
        data = self.root / "data"
        result = subprocess.run([str(self.bin / "mysql_install_db.exe"), f"--datadir={data}", f"--port={self.port}"],
                                capture_output=True, timeout=30, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        if result.returncode:
            raise RuntimeError(result.stderr.decode(errors="replace"))
        self.spawn([str(self.bin / "mysqld.exe"), "--no-defaults", f"--basedir={self.bin.parent}", f"--datadir={data}",
                    f"--port={self.port}", "--bind-address=127.0.0.1", "--default-time-zone=+00:00",
                    "--innodb-buffer-pool-size=32M", "--console"], "mariadb")
        for _ in range(100):
            try:
                self.mysql("SELECT 1", database=False)
                break
            except AssertionError:
                time.sleep(0.1)
        else:
            raise RuntimeError("BLOCKED: test MariaDB did not start")
        shutil.copytree(API / "app/common", self.web / "app/common")
        orders = self.web / "api/orders"
        orders.mkdir(parents=True)
        for path in (API / "api/orders").glob("*.php"):
            shutil.copy2(path, orders / path.name)
        self.reset()
        for i, port in enumerate(self.http_ports):
            self.spawn([self.php, "-d", f"session.save_path={self.sessions}", "-d", "display_errors=0",
                        "-S", f"127.0.0.1:{port}", "-t", str(self.web)], f"http-{i}")
            for _ in range(100):
                try:
                    if self.request("index.php", cookie=None, port=port)[0] == 401:
                        break
                except (OSError, urllib.error.URLError):
                    pass
                time.sleep(0.05)
            else:
                raise RuntimeError("BLOCKED: test PHP HTTP server did not start")
        print(f"ARTIFACTS: {self.root}", flush=True)
        print("MariaDB:", self.mysql("SELECT VERSION()"), "PHP:", subprocess.check_output([self.php, "-r", "echo PHP_VERSION;"], text=True), flush=True)

    def reset(self):
        self.sequence += 1
        self.database = f"crm_no3_orders_test_{uuid.uuid4().hex[:12]}"
        self.mysql(f"CREATE DATABASE {self.database} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci", database=False)
        self.mysql((API / "sql/schema.sql").read_text(encoding="utf-8"))
        self.mysql((API / "sql/seed.sql").read_text(encoding="utf-8"))
        (self.web / ".env").write_text(f"DB_HOST=127.0.0.1\nDB_PORT={self.port}\nDB_NAME={self.database}\nDB_USER=root\nDB_PASS=\nAPP_TIMEZONE=Asia/Ho_Chi_Minh\n", encoding="utf-8")
        self.user1 = self.session("user", 1)
        self.user2 = self.session("user", 2)
        self.admin = self.session("admin", 1)

    def session(self, role, account):
        return subprocess.check_output([self.php, str(TESTS / "fixture.php"), "session",
                                        str(self.web / "app/common/auth.php"), str(self.sessions), role, str(account)], text=True).strip()

    def request(self, endpoint, payload=None, cookie="default", port=None, method=None):
        data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
        if cookie == "default":
            cookie = self.user1
        headers = {"Content-Type": "application/json"}
        if cookie:
            headers["Cookie"] = cookie
        request = urllib.request.Request(f"http://127.0.0.1:{port or self.http_ports[0]}/api/orders/{endpoint}", data=data,
                                         headers=headers, method=method or ("POST" if payload is not None else "GET"))
        try:
            response = urllib.request.urlopen(request, timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        body = json.loads(response.read().decode("utf-8"))
        assert isinstance(body.get("success"), bool) and isinstance(body.get("message"), str), body
        return response.status, body

    def close(self):
        for proc in reversed(self.procs):
            if proc.poll() is None:
                proc.terminate()
                proc.wait(timeout=10)
        for handle in self.handles:
            handle.close()


ENV = None


class OrdersHTTP(unittest.TestCase):
    def setUp(self):
        ENV.reset()

    def api(self, endpoint, payload=None, status=200, **kwargs):
        code, body = ENV.request(endpoint, payload, **kwargs)
        self.assertEqual(code, status, body)
        self.assertEqual(body["success"], status == 200, body)
        return body.get("data") if status == 200 else body

    def save(self, **changes):
        return self.api("save.php", BASE | changes)["order"]

    def scalar(self, sql):
        return ENV.mysql(sql)

    def count(self):
        return self.scalar("SELECT COUNT(*) FROM orders")

    def test_01_seed_list_filters_and_totals(self):
        data = self.api("index.php")
        self.assertEqual(data["pagination"]["total"], 6)
        self.assertEqual(data["totals"], dict(total_amount="13100000", paid_amount="9600000", remaining_amount="3500000"))
        self.assertTrue(all(item["user_id"] == 1 for item in data["items"]))
        self.assertEqual([item["id"] for item in data["items"]], [6, 5, 4, 3, 2, 1])
        self.assertEqual(self.api("index.php?payment_status=1,2")["pagination"]["total"], 2)
        self.assertEqual(self.api("index.php?payment_status%5B%5D=1&payment_status%5B%5D=2")["pagination"]["total"], 2)
        cancelled = self.api("index.php?customer=KH00002")
        self.assertEqual(cancelled["pagination"]["total"], 1)
        self.assertEqual(cancelled["totals"], dict(total_amount="0", paid_amount="0", remaining_amount="0"))
        date = self.scalar("SELECT order_date FROM orders WHERE id=5")
        self.assertEqual(self.api(f"index.php?date_from={date}&date_to={date}")["pagination"]["total"], 1)
        self.assertEqual(self.api("index.php?product_name=missing")["items"], [])
        other = self.api("index.php?user_id=1", cookie=ENV.user2)
        self.assertEqual(other["pagination"]["total"], 2)
        self.assertEqual(other["totals"]["total_amount"], "9000000")

    def test_02_pagination_and_invalid_filters(self):
        rows = ",".join(f"(1,1,'DH{1000+i:06d}',CURDATE(),'Paging',1,100,100,1,0)" for i in range(25))
        ENV.mysql("INSERT INTO orders(user_id,customer_id,order_code,order_date,product_name,quantity,unit_price,total_amount,payment_status,paid_amount) VALUES " + rows)
        page = self.api("index.php?product_name=Paging&page=2")
        self.assertEqual(len(page["items"]), 10)
        self.assertEqual(page["totals"]["total_amount"], "2500")
        self.assertEqual(page["pagination"]["total"], 25)
        self.assertGreater(page["items"][0]["id"], page["items"][-1]["id"])
        self.assertEqual(len(self.api("index.php?product_name=Paging&page_size=20")["items"]), 20)
        final = self.api("index.php?product_name=Paging&page=999")
        self.assertEqual(final["pagination"]["page"], 3)
        self.assertEqual(len(final["items"]), 5)
        for query in ["page=0", "page=1.5", "page=9999999999999999999999", "page_size=11", "payment_status=0",
                      "payment_status=1,2,3,4,5", "payment_status[x][]=1", "date_from=2026-02-30", "date_from[]=x",
                      "date_from=2026-02-01&date_to=2026-01-01", "customer[]=x", "mode=bad", "id=1e2"]:
            with self.subTest(query=query):
                self.api("index.php?" + query, status=422)

    def test_03_detail_and_customer_picker(self):
        detail = self.api("index.php?id=1")["order"]
        self.assertEqual(detail["order_code"], "DH000001")
        self.assertIn("customer_name", detail)
        self.assertIn("note", detail)
        customers = self.api("index.php?mode=customers")
        self.assertEqual(customers["pagination"]["total"], 5)
        self.assertIn(4, [c["id"] for c in customers["items"]])
        self.assertNotIn(5, [c["id"] for c in customers["items"]])
        self.assertEqual(self.api("index.php?mode=customers&customer=KH00004")["pagination"]["total"], 1)

    def test_04_validate_never_writes(self):
        data = self.api("save.php", BASE | dict(phase="validate", total_amount=1, user_id=2, order_code="ATTACK"))
        self.assertEqual(data["phase"], "validate")
        self.assertIsNone(data["order"]["id"])
        self.assertIsNone(data["order"]["order_code"])
        self.assertEqual(data["order"]["total_amount"], "2000")
        self.assertEqual(self.count(), "8")
        self.assertEqual(self.scalar("SELECT customer_type FROM customers WHERE id=4"), "1")

    def test_05_all_payment_states_server_amount_and_conversion(self):
        cancelled = self.save(payment_status=4, paid_amount=900, total_amount=-99, user_id=2, order_code="ATTACK")
        self.assertEqual(cancelled["paid_amount"], "0")
        self.assertEqual(self.scalar("SELECT customer_type FROM customers WHERE id=4"), "1")
        for status, supplied, expected in [(1, 900, "0"), (2, 100, "100"), (3, 0, "2000")]:
            order = self.save(payment_status=status, paid_amount=supplied, total_amount="FAKE", user_id=2)
            self.assertEqual(order["paid_amount"], expected)
            self.assertEqual(order["total_amount"], "2000")
            self.assertEqual(self.scalar(f"SELECT user_id FROM orders WHERE id={order['id']}"), "1")
        self.assertEqual(self.scalar("SELECT customer_type FROM customers WHERE id=4"), "2")
        self.assertEqual(self.scalar("SELECT DATE(converted_at) FROM customers WHERE id=4"), TODAY)
        free = self.save(unit_price=0, payment_status=3)
        self.assertEqual(free["total_amount"], "0")
        self.assertEqual(free["paid_amount"], "0")

    def test_06_edit_code_and_conversion_history(self):
        updated = self.save(id=3, customer_id=2, payment_status=3, order_code="CHANGED")
        self.assertEqual(updated["order_code"], "DH000003")
        self.assertEqual(self.scalar("SELECT customer_type FROM customers WHERE id=2"), "2")
        converted = self.scalar("SELECT converted_at FROM customers WHERE id=2")
        self.save(id=3, customer_id=2, payment_status=4)
        self.assertEqual(self.scalar("SELECT customer_type FROM customers WHERE id=2"), "2")
        self.assertEqual(self.scalar("SELECT converted_at FROM customers WHERE id=2"), converted)
        self.save(id=3, customer_id=2, payment_status=4)  # unchanged UPDATE remains success

    def test_07_delete_preserves_customer(self):
        self.api("delete.php", {"id": 1, "user_id": 2})
        self.assertEqual(self.scalar("SELECT customer_type FROM customers WHERE id=1"), "2")
        self.api("delete.php", {"id": 1}, status=404)
        for value in [None, "", 0, -1, "1e2", [], True, 1.5, "9" * 100]:
            self.api("delete.php", {"id": value}, status=422)

    def test_08_idor(self):
        for bad in [7, 999999]:
            self.api(f"index.php?id={bad}", status=404)
            self.api("save.php", BASE | dict(id=bad), status=404)
            self.api("save.php", BASE | dict(id=bad, phase="validate"), status=404)
            self.api("delete.php", {"id": bad}, status=404)
        for bad in [5, 999999]:
            error = self.api("save.php", BASE | dict(customer_id=bad), status=422)
            self.assertEqual(error["errors"]["customer_id"], "Khách hàng không hợp lệ.")
        self.assertEqual(self.count(), "8")

    def test_09_permissions_and_methods(self):
        for endpoint, body in [("index.php", None), ("save.php", BASE), ("delete.php", {"id": 1})]:
            for cookie, status in [(None, 401), (ENV.admin, 403), (ENV.session("user", 3), 401), (ENV.session("user", 4), 401)]:
                self.api(endpoint, body, cookie=cookie, status=status)
        self.api("index.php", {}, status=405)
        self.api("save.php", status=405)
        self.api("delete.php", status=405)

    def test_10_invalid_numeric_dates_text_and_missing_fields(self):
        fields = {
            "quantity": [0, -1, 100001, 1.0, "1.1", "1e2", "+1", True, [], "9" * 100],
            "unit_price": [-1, 1000000001, 1.5, "1,000", False, {}, "9" * 100],
            "payment_status": [0, 5, "1 OR 1", 1.0, True, []],
            "paid_amount": [-1, 1.5, "1e3", "9" * 100],
            "order_date": ["2026-02-30", "2025-02-29", "2026-13-01", "tomorrow", "9999-12-31", [], None],
            "product_name": ["", " ", "x" * 201, []], "note": ["x" * 1001, {}],
        }
        for field, values in fields.items():
            for value in values:
                with self.subTest(field=field, value=value):
                    self.api("save.php", BASE | {field: value}, status=422)
        for extra in [dict(phase="bad"), dict(phase=None), dict(customer_id=None), dict(quantity=100000, unit_price=1000000000),
                      dict(payment_status=2, paid_amount=0), dict(payment_status=2, paid_amount=2000), dict(payment_status=2, paid_amount=None)]:
            self.api("save.php", BASE | extra, status=422)
        self.api("save.php", {}, status=422)
        self.api("save.php", {"phase": "commit"}, status=422)
        self.assertEqual(self.count(), "8")
        long_text = self.save(product_name="Đ" * 200, note="ế" * 1000, quantity=1000, unit_price=999999999)
        self.assertEqual(long_text["total_amount"], "999999999000")

    def test_11_injection_and_literal_like(self):
        attack = "x'); DROP TABLE orders; --"
        self.assertEqual(self.api("index.php?customer=" + urllib.parse.quote("' OR 1=1 --"))["pagination"]["total"], 0)
        self.api("index.php?id=" + urllib.parse.quote("1 OR 1=1"), status=422)
        self.api("index.php?payment_status=" + urllib.parse.quote("1) OR 1=1"), status=422)
        saved = self.save(product_name=attack)
        found = self.api("index.php?product_name=" + urllib.parse.quote(attack))
        self.assertEqual(found["items"][0]["id"], saved["id"])
        self.assertEqual(self.api("index.php?product_name=%25")["pagination"]["total"], 0)
        self.assertEqual(self.scalar("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()"), "5")

    def test_12_max_suffix_and_code_exhaustion(self):
        ENV.mysql("UPDATE orders SET order_code='DH000099' WHERE id=1")
        self.assertEqual(self.save()["order_code"], "DH000100")
        other = self.api("save.php", BASE | dict(customer_id=6), cookie=ENV.user2)["order"]
        self.assertEqual(other["order_code"], "DH000003")
        ENV.mysql("UPDATE orders SET order_code='DH999999' WHERE id=2")
        before = self.count()
        self.api("save.php", BASE, status=400)
        self.assertEqual(self.count(), before)

    def test_13_rollback_insert_and_update(self):
        ENV.mysql("CREATE TRIGGER fail_insert BEFORE INSERT ON orders FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='injected internal failure'")
        error = self.api("save.php", BASE, status=500)
        self.assertNotIn("injected", json.dumps(error))
        self.assertEqual(self.count(), "8")
        self.assertEqual(self.scalar("SELECT customer_type FROM customers WHERE id=4"), "1")
        self.assertEqual(self.scalar("SELECT converted_at IS NULL FROM customers WHERE id=4"), "1")
        ENV.mysql("CREATE TRIGGER fail_update BEFORE UPDATE ON orders FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='injected update failure'")
        self.api("save.php", BASE | dict(id=3, customer_id=2), status=500)
        self.assertEqual(self.scalar("SELECT payment_status FROM orders WHERE id=3"), "4")
        self.assertEqual(self.scalar("SELECT customer_type FROM customers WHERE id=2"), "1")

    def test_14_commit_rechecks_validate_ownership(self):
        self.save(phase="validate")
        ENV.mysql("UPDATE customers SET user_id=2 WHERE id=4")
        self.api("save.php", BASE, status=422)
        self.assertEqual(self.count(), "8")
        self.save(phase="validate", id=6, customer_id=3)
        ENV.mysql("DELETE FROM orders WHERE id=6")
        self.api("save.php", BASE | dict(id=6, customer_id=3), status=404)

    def test_15_actual_concurrency_empty_tenant_two_http_workers(self):
        ENV.mysql("INSERT INTO users(id,email,password,name,status) VALUES(5,'race@example.test','test','Race',1);"
                  "INSERT INTO customers(id,user_id,code,name,email) VALUES(8,5,'KH00001','Race','race@example.test')")
        a, b = ENV.session("user", 5), ENV.session("user", 5)
        self.assertNotEqual(a, b)
        holder = subprocess.Popen([ENV.php, str(TESTS / "fixture.php"), "hold", str(ENV.web / "app/common/auth.php"),
                                   str(ENV.sessions), "user", "5"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        try:
            self.assertEqual(holder.stdout.readline().strip(), "LOCKED")
            with concurrent.futures.ThreadPoolExecutor(2) as pool:
                jobs = [pool.submit(ENV.request, "save.php", BASE | dict(customer_id=8), cookie, port)
                        for cookie, port in zip([a, b], ENV.http_ports)]
                deadline = time.monotonic() + 6
                waiters = 0
                while time.monotonic() < deadline:
                    # Refresh the server thread snapshot before reading InnoDB's
                    # transaction cache; retain proof from transaction rows below.
                    ENV.mysql("SELECT ID,STATE FROM information_schema.PROCESSLIST WHERE DB=DATABASE()")
                    # Materialize all metadata fields: MariaDB 10.4 can produce
                    # an incomplete count when filtering/aggregating trx_query.
                    # Inspect actual thread IDs, states AND SQL in Python.
                    rows = [line.split("\t", 2) for line in ENV.mysql(
                        "SELECT trx_mysql_thread_id,trx_state,trx_query FROM information_schema.INNODB_TRX").splitlines() if line]
                    waiters = len({row[0] for row in rows if len(row) == 3 and row[1] == "LOCK WAIT"
                                   and "SELECT id, status FROM users" in row[2] and "FOR UPDATE" in row[2]})
                    if waiters < 2:
                        # MariaDB's information_schema transaction cache can omit
                        # a waiter. Cross-check the live engine monitor without
                        # relaxing the requirement for two distinct locked reads.
                        engine = ENV.mysql('SHOW ENGINE INNODB STATUS').replace('\\n', '\n')
                        thread_ids = {row[0] for row in rows if len(row) == 3 and row[1] == 'LOCK WAIT'
                                      and 'SELECT id, status FROM users' in row[2] and 'FOR UPDATE' in row[2]}
                        for block in engine.split('---TRANSACTION')[1:]:
                            thread = re.search(r'(?:MySQL|MariaDB) thread id (\d+)', block)
                            if thread and 'LOCK WAIT' in block and 'SELECT id, status FROM users' in block and 'FOR UPDATE' in block:
                                thread_ids.add(thread.group(1))
                        waiters = len(thread_ids)
                    if waiters >= 2:
                        break
                    time.sleep(0.05)
                if waiters < 2:
                    print("LAST MATERIALIZED ROWS:", repr(rows), flush=True)
                    print("LOCK DIAGNOSTICS:", ENV.mysql("SELECT ID,STATE,INFO FROM information_schema.PROCESSLIST WHERE DB=DATABASE()"), flush=True)
                    print("TRX DIAGNOSTICS:", ENV.mysql("SELECT trx_mysql_thread_id,trx_state,trx_query FROM information_schema.INNODB_TRX"), flush=True)
                holder.stdin.write("release\n")
                holder.stdin.flush()
                results = [job.result(timeout=10) for job in jobs]
                self.assertGreaterEqual(waiters, 2, "did not observe both concurrent DB lock waiters")
                self.assertEqual([r[0] for r in results], [200, 200], results)
                self.assertEqual({r[1]["data"]["order"]["order_code"] for r in results}, {"DH000001", "DH000002"})
                print(f"CONCURRENCY: observed {waiters} distinct LOCK WAIT transactions; two independent sessions/workers, codes DH000001/DH000002", flush=True)
            self.assertEqual(self.scalar("SELECT COUNT(*) FROM orders WHERE user_id=5"), "2")
            self.assertEqual(self.scalar("SELECT customer_type FROM customers WHERE id=8"), "2")
        finally:
            if holder.poll() is None:
                holder.communicate("release\n", timeout=5)
            else:
                holder.communicate()

    def test_16_unique_collision_rolls_back_conversion(self):
        # Simulate a conflicting legacy writer/trigger that ignores our allocator.
        ENV.mysql("CREATE TRIGGER duplicate_code BEFORE INSERT ON orders FOR EACH ROW SET NEW.order_code='DH000001'")
        error = self.api("save.php", BASE, status=500)
        self.assertNotIn("Duplicate", json.dumps(error))
        self.assertEqual(self.count(), "8")
        self.assertEqual(self.scalar("SELECT customer_type FROM customers WHERE id=4"), "1")
        self.assertEqual(self.scalar("SELECT converted_at IS NULL FROM customers WHERE id=4"), "1")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--php", default="C:/xampp/php/php.exe")
    parser.add_argument("--mysql-bin", default="C:/xampp/mysql/bin")
    parser.add_argument("--test", help="Run one OrdersHTTP test method while debugging")
    options = parser.parse_args()
    ENV = Environment(options.php, options.mysql_bin)
    try:
        ENV.start()
        suite = unittest.TestSuite([OrdersHTTP(options.test)]) if options.test else unittest.defaultTestLoader.loadTestsFromTestCase(OrdersHTTP)
        result = unittest.TextTestRunner(verbosity=2).run(suite)
        raise SystemExit(0 if result.wasSuccessful() else 1)
    finally:
        ENV.close()
