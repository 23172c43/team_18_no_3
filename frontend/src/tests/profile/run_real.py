"""Private MariaDB/PHP (existing GD enabled per process) + Vite browser runner.

auth/me is a test adapter backed by real GET profile; it is not production Auth.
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
spec = importlib.util.spec_from_file_location('profile_environment', REPO / 'final-api/api/user/tests/run_profile.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

if __name__ == '__main__':
    node = shutil.which('node')
    if not node: raise SystemExit('BLOCKED: Node is not installed')
    env = module.start_environment()
    try:
        port = module.orders.free_port()
        vite_env = os.environ | {'CRM_REAL_PHP': f'http://127.0.0.1:{env.http_ports[0]}', 'CRM_VITE_PORT': str(port)}
        env.spawn([node, str(Path(__file__).with_name('vite_real.mjs'))], 'vite', cwd=FRONTEND, env=vite_env)
        base = f'http://127.0.0.1:{port}'
        for _ in range(100):
            try:
                urllib.request.urlopen(base, timeout=1).close()
                break
            except OSError: time.sleep(0.1)
        else: raise RuntimeError('BLOCKED: Vite did not start')
        child_env = os.environ | {'CRM_TEST_URL': base, 'CRM_REAL_PHP': f'http://127.0.0.1:{env.http_ports[0]}',
            'CRM_REAL_COOKIE': env.user1, 'CRM_REAL_ARTIFACTS': str(env.root), 'CRM_PROFILE_PNG': str(env.images / 'valid.png')}
        result = subprocess.run([node, '--test', str(Path(__file__).with_name('profile.real.browser.mjs'))], env=child_env, cwd=FRONTEND)
        if result.returncode == 0:
            assert env.verify('BrowserChanged2026'), 'New password hash did not verify'
            assert not env.verify(module.DEMO), 'Old password still verifies'
            assert env.verify(module.DEMO, 2), 'Other user password changed'
            print('SQL verification: new password valid, old password rejected, user2 unchanged', flush=True)
        for log in env.root.glob('http-*.log'):
            content = log.read_text(errors='replace')
            assert not any(level in content for level in ['PHP Warning', 'PHP Fatal', 'PHP Notice']), content
            assert not any(secret in content for secret in [module.DEMO, 'BrowserChanged2026', '$argon2', '$2y$']), 'Sensitive HTTP log'
        print('Profile real-browser artifacts:', env.root, flush=True)
        raise SystemExit(result.returncode)
    finally: env.close()
