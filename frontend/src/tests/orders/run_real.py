"""Run browser UI against isolated real Orders PHP/MariaDB, no production changes.

Uses the existing TASK 02 Environment/CLI session fixture. Only auth/me is mocked
in the browser because that endpoint is still TODO; all Orders requests use HTTP
to the unmodified production PHP copies with the real session cookie.
"""
import argparse
import importlib.util
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import urllib.request

sys.dont_write_bytecode = True
REPO = Path(__file__).resolve().parents[4]
FRONTEND = REPO / "frontend"
spec = importlib.util.spec_from_file_location("orders_test_env", REPO / "final-api/api/orders/tests/run_orders.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--php", default="C:/xampp/php/php.exe")
    parser.add_argument("--mysql-bin", default="C:/xampp/mysql/bin")
    args = parser.parse_args()
    node = shutil.which("node")
    if not node:
        raise SystemExit("BLOCKED: Node is not installed")
    env = module.Environment(args.php, args.mysql_bin)
    try:
        env.start()
        port = module.free_port()
        env.spawn([node, str(FRONTEND / "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
                  "vite", cwd=FRONTEND)
        base = f"http://127.0.0.1:{port}"
        for _ in range(100):
            try:
                urllib.request.urlopen(base, timeout=1).close()
                break
            except OSError:
                time.sleep(0.1)
        else:
            raise RuntimeError("BLOCKED: Vite did not start")
        child_env = os.environ | {"CRM_TEST_URL": base, "CRM_REAL_PHP": f"http://127.0.0.1:{env.http_ports[0]}",
                                  "CRM_REAL_COOKIE": env.user1, "CRM_REAL_ARTIFACTS": str(env.root)}
        result = subprocess.run([node, "--test", str(Path(__file__).with_name("orders.real.browser.mjs"))], env=child_env, cwd=FRONTEND)
        print("Final user1 order count:", env.mysql("SELECT COUNT(*) FROM orders WHERE user_id=1"), flush=True)
        print("Real-test artifacts:", env.root, flush=True)
        raise SystemExit(result.returncode)
    finally:
        env.close()
