"""Real Auth/Customers regressions on a private DB; never reads the app .env.

GD is enabled only in child PHP processes by the existing Profile environment.
Known application failures return nonzero, never skip/todo/expected-failure.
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
ROOT = Path(__file__).resolve().parents[4]
FRONTEND = ROOT / 'frontend'
spec = importlib.util.spec_from_file_location('profile_environment', ROOT / 'final-api/api/user/tests/run_profile.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

if __name__ == '__main__':
    node = shutil.which('node')
    if not node:
        raise SystemExit('BLOCKED: Node is not installed')
    env = module.start_environment()
    try:
        for directory in ['auth', 'customers', 'dashboard']:
            shutil.copytree(ROOT / 'final-api/api' / directory, env.web / 'api' / directory)
        port = module.orders.free_port()
        base = f'http://127.0.0.1:{port}'
        child_env = os.environ | {
            'CRM_TEST_URL': base, 'CRM_VITE_PORT': str(port),
            'CRM_REAL_PHP': f'http://127.0.0.1:{env.http_ports[0]}',
            'CRM_REAL_ARTIFACTS': str(env.root), 'CRM_PROFILE_PNG': str(env.images / 'valid.png'),
        }
        env.spawn([node, str(FRONTEND / 'src/tests/profile/vite_real.mjs')],
                  'vite-postmerge', cwd=FRONTEND, env=child_env)
        for _ in range(100):
            try:
                urllib.request.urlopen(base, timeout=1).close()
                break
            except OSError:
                time.sleep(0.1)
        else:
            raise RuntimeError('BLOCKED: private Vite did not start')
        result = subprocess.run([node, '--test', str(Path(__file__).with_name('postmerge.real.browser.mjs'))],
                                cwd=FRONTEND, env=child_env)
        for log in env.root.glob('http-*.log'):
            content = log.read_text(errors='replace')
            assert not any(level in content for level in ['PHP Warning', 'PHP Fatal', 'PHP Notice']), content
        print('Postmerge real Auth artifacts:', env.root, flush=True)
        raise SystemExit(result.returncode)
    finally:
        env.close()
