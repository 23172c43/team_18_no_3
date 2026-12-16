"""TASK 06: copy current tracked sources, overlay main-only changes, test in TEMP.

No checkout/worktree/merge/rebase or Git mutation. A retained NTFS junction reads
existing node_modules; Vite cache/output paths stay in the temporary copy.
"""
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

sys.dont_write_bytecode = True
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
ROOT = Path(__file__).resolve().parents[4]
ARTIFACTS = Path(tempfile.mkdtemp(prefix='crm_member3_integration_'))
COPY = ARTIFACTS / 'repo'
FRONTEND = COPY / 'frontend'


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args])


def copy_source():
    files = set(git('ls-files', '-z').decode('utf-8').split('\0')) - {''}
    for directory in ['frontend/src/tests/audit', 'final-api/sql/tests']:
        files.update(str(path.relative_to(ROOT)).replace('\\', '/') for path in (ROOT / directory).rglob('*') if path.is_file())
    for name in sorted(files):
        path = ROOT / name
        if not path.is_file(): continue
        target = COPY / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)
    member_changes = set(git('diff', '--name-only', 'origin/main...HEAD').decode().splitlines())
    main_changes = git('diff', '--name-only', 'HEAD...origin/main').decode().splitlines()
    overlap = member_changes.intersection(main_changes)
    if overlap: raise RuntimeError(f'Requires review before temporary overlay: {sorted(overlap)}')
    for name in main_changes:
        target = COPY / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(git('show', 'origin/main:' + name))
    # Creating a junction requires no admin rights. Never recursively remove this
    # retained directory: it contains a junction to the original node_modules.
    link = str(FRONTEND / 'node_modules').replace("'", "''")
    source = str(ROOT / 'frontend/node_modules').replace("'", "''")
    subprocess.run(['powershell', '-NoProfile', '-Command',
                    f"New-Item -ItemType Junction -Path '{link}' -Target '{source}' | Out-Null"], check=True)
    config = FRONTEND / 'vite.config.js'
    text = config.read_text(encoding='utf-8')
    config.write_text(text.replace('plugins: [react()],', 'plugins: [react()],\n  cacheDir: '+json.dumps(str(ARTIFACTS / 'vite-cache'))+','), encoding='utf-8')
    (ARTIFACTS / 'sources.json').write_text(json.dumps({
        'member_head': git('rev-parse', 'HEAD').decode().strip(),
        'main_head': git('rev-parse', 'origin/main').decode().strip(),
        'working_tree_changes': git('status', '--short').decode('utf-8'),
        'overlay_files': main_changes, 'overlap': sorted(overlap),
    }, indent=2), encoding='utf-8')
    print('Private integration copy:', ARTIFACTS, flush=True)
    print('Exact main files overlaid:', ', '.join(main_changes), flush=True)


if __name__ == '__main__':
    copy_source()
    node = shutil.which('node')
    if not node: raise SystemExit('BLOCKED: Node not installed')
    # Git is used only for read-only `show` inside browser tests, not a checkout.
    child_env = os.environ | {'GIT_DIR': str(ROOT / '.git'), 'GIT_WORK_TREE': str(COPY),
        'CRM_AUDIT_CACHE': str(ARTIFACTS / 'vite-cache')}
    results = []
    def run(label, args, cwd=COPY):
        with (ARTIFACTS / (label + '.log')).open('wb') as log:
            result = subprocess.run(args, cwd=cwd, env=child_env, stdout=log, stderr=subprocess.STDOUT)
        results.append({'name': label, 'exit': result.returncode})
        print(label + ': ' + ('PASS' if result.returncode == 0 else 'FAIL'), flush=True)
        if result.returncode: print((ARTIFACTS / (label + '.log')).read_text(encoding='utf-8', errors='replace')[-5000:], flush=True)
    run('build', [node, str(FRONTEND / 'node_modules/vite/bin/vite.js'), 'build'], FRONTEND)
    run('units', [node, '--test', 'src/utils/format.test.js', 'src/tests/orders/orderApi.test.mjs', 'src/tests/profile/userApi.test.mjs'], FRONTEND)
    for module in ['orders', 'dashboard', 'user']:
        run(module+'-http', [sys.executable, f'final-api/api/{module}/tests/'+('run_profile.py' if module == 'user' else 'run_'+module+'.py')])
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    child_env |= {'CRM_AUDIT_PORT': str(port), 'CRM_TEST_URL': f'http://127.0.0.1:{port}'}
    vite_log = (ARTIFACTS / 'vite.log').open('wb')
    proc = subprocess.Popen([node, 'src/tests/audit/vite_isolated.mjs'], cwd=FRONTEND, env=child_env,
        stdout=vite_log, stderr=vite_log, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(child_env['CRM_TEST_URL'], timeout=1).close()
                break
            except OSError: time.sleep(0.1)
        else: raise RuntimeError('BLOCKED: private Vite did not start')
        run('browser-mock', [node, '--test', 'src/tests/member3-foundation.browser.mjs', 'src/tests/orders/orders.browser.mjs',
                            'src/tests/dashboard/dashboard.browser.mjs', 'src/tests/profile/profile.browser.mjs'], FRONTEND)
    finally:
        proc.terminate()
        proc.wait(timeout=10)
        vite_log.close()
    child_env.pop('CRM_TEST_URL', None)
    for module in ['orders', 'dashboard', 'profile']:
        run(module+'-browser-real', [sys.executable, f'src/tests/{module}/run_real.py'], FRONTEND)
    # Separate real application regressions from fixture compatibility. Preserve
    # nonzero status for known bugs; never mark them skip/todo/expected-failure.
    run('postmerge-regressions', [sys.executable, 'src/tests/audit/run_postmerge.py'], FRONTEND)
    run('core-http', [sys.executable, 'src/tests/audit/run_core.py'], FRONTEND)
    (ARTIFACTS / 'results.json').write_text(json.dumps(results, indent=2), encoding='utf-8')
    print('Integration artifacts:', ARTIFACTS, flush=True)
    raise SystemExit(1 if any(item['exit'] for item in results) else 0)
