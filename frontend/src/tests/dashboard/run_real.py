"""Private MariaDB/PHP + Vite browser runner. Does not use production .env/datadir.

The browser mocks only auth/me. Dashboard/Orders requests are forwarded to the
isolated PHP server with CLI-created cookies. No new dependency is installed.
"""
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
FRONTEND = REPO / 'frontend'
spec = importlib.util.spec_from_file_location('dashboard_environment', REPO / 'final-api/api/dashboard/tests/run_dashboard.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

if __name__ == '__main__':
    node = shutil.which('node')
    if not node:
        raise SystemExit('BLOCKED: Node is not installed')
    env = module.start_environment()
    try:
        shutil.copytree(REPO / 'final-api/api/customers', env.web / 'api/customers')
        port = module.orders.free_port()
        env.spawn([node, str(FRONTEND / 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1',
                   '--port', str(port), '--strictPort'], 'vite', cwd=FRONTEND)
        base = f'http://127.0.0.1:{port}'
        for _ in range(100):
            try:
                urllib.request.urlopen(base, timeout=1).close()
                break
            except OSError:
                time.sleep(0.1)
        else:
            raise RuntimeError('BLOCKED: Vite did not start')
        child_env = os.environ | {'CRM_TEST_URL': base, 'CRM_REAL_PHP': f'http://127.0.0.1:{env.http_ports[0]}',
                                  'CRM_REAL_COOKIE': env.user1, 'CRM_REAL_COOKIE_TWO': env.user2,
                                  'CRM_REAL_ARTIFACTS': str(env.root)}
        result = subprocess.run([node, '--test', str(Path(__file__).with_name('dashboard.real.browser.mjs'))],
                                env=child_env, cwd=FRONTEND)
        for log in env.root.glob('http-*.log'):
            content = log.read_text(errors='replace')
            assert 'PHP Warning' not in content and 'PHP Fatal' not in content, content
        print('Dashboard real-browser artifacts:', env.root, flush=True)
        raise SystemExit(result.returncode)
    finally:
        env.close()
