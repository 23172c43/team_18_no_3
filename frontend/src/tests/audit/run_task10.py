"""TASK10 orchestration: exact worktree sources, no integration source overlay.

Retains private artifacts, never recursively removes dependencies or datadirs.
Set PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE to existing installations.
"""
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

sys.dont_write_bytecode = True
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
ROOT = Path(__file__).resolve().parents[4]
FRONT = ROOT / 'frontend'
HERE = Path(__file__).resolve().parent


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args]).decode('utf-8').strip()


def main():
    # Resolve the moving ref exactly once for all checks and provenance.
    baseline = git('rev-parse', 'origin/main')
    out = Path(tempfile.mkdtemp(prefix='crm_task10_'))
    print('TASK10 artifacts:', out, flush=True)
    child = os.environ | {'PYTHONDONTWRITEBYTECODE': '1', 'PYTHONIOENCODING': 'utf-8',
                              'NODE_OPTIONS': '--test-reporter=tap',
                              'CRM_AUDIT_CACHE': str(out / 'vite-cache')}
    summary = []

    def run(label, args, cwd=ROOT):
        start = time.monotonic()
        execution_error = None
        with (out / (label + '.log')).open('wb') as log:
            try:
                result = subprocess.run(args, cwd=cwd, env=child, stdout=log, stderr=subprocess.STDOUT)
                code = result.returncode
            except OSError as exc:
                log.write(('BLOCKED: ' + str(exc)).encode())
                execution_error = str(exc)
                code = 127
        text = (out / (label + '.log')).read_text(encoding='utf-8', errors='replace')
        node_counts = re.search(r'# tests (\d+).*?# pass (\d+).*?# fail (\d+)', text, re.S)
        py_count = re.search(r'Ran (\d+) tests?', text)
        passes = fails = blocked = 0
        if node_counts:
            passes, fails = int(node_counts[2]), int(node_counts[3])
            blocked = int(node_counts[1]) - passes - fails
        elif py_count:
            failures = re.search(r'FAILED \((.*?)\)', text)
            fails = sum(int(n) for n in re.findall(r'(?:failures|errors)=(\d+)', failures[1])) if failures else 0
            passes = int(py_count[1]) - fails
        elif label in {'environment','php-lint','runner-syntax','build','git-diff-check'}:
            passes, fails = int(code == 0), int(code != 0)
        if label == 'core-acceptance':
            # Multiple child suites emit separate results. Do not present the
            # first browser footer as the total Core case count.
            passes = fails = blocked = 0
        summary.append(dict(suite=label, exit_code=code, PASS=passes, FAIL=fails,
                            BLOCKED=blocked, NOT_TESTED=0, commands=args,
                            execution_error=execution_error or (None if code == 0 else f'Process exited {code}; inspect {label}.log'),
                            seconds=round(time.monotonic()-start, 2)))
        (out / 'summary.json').write_text(json.dumps(summary, indent=2), encoding='utf-8')
        print(f'{label}: exit {code}; PASS={passes} FAIL={fails} BLOCKED={blocked}', flush=True)
        return code

    tracked = git('ls-files').splitlines()
    production = [p for p in tracked if (p.startswith('final-api/') or p.startswith('frontend/'))
                  and '/tests/' not in p and not p.endswith('.md')]
    changed = git('diff', '--name-only', baseline, '--', *production)
    if changed:
        raise RuntimeError('Production differs from the verified origin/main baseline: ' + changed)
    manifest = {p: hashlib.sha256((ROOT/p).read_bytes()).hexdigest() for p in production}
    (out/'production-manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    (out/'baseline.json').write_text(json.dumps(dict(date=dt.datetime.now(dt.timezone.utc).isoformat(),
        main=baseline, initial=git('rev-parse', 'HEAD'),
        task09=git('rev-parse', 'origin/test/member3-core-e2e'), branch=git('branch', '--show-current'),
        overlay=[], dependency_junction=str(FRONT/'node_modules'),
        commands='See run_task10.py; child runners use owned TEMP servers only.'), indent=2), encoding='utf-8')
    run('environment', [sys.executable, str(HERE/'task10_checks.py'), 'environment'])
    run('php-lint', [sys.executable, str(HERE/'task10_checks.py'), 'php'])
    run('runner-syntax', [sys.executable, str(HERE/'task10_checks.py'), 'syntax'])
    run('build', [shutil.which('node'), str(FRONT/'node_modules/vite/bin/vite.js'), 'build', '--outDir', str(out/'dist')], FRONT)
    run('units', ['node', '--test', 'src/utils/format.test.js', 'src/tests/orders/orderApi.test.mjs',
                  'src/tests/profile/userApi.test.mjs'], FRONT)
    for label, path in [('orders-http','final-api/api/orders/tests/run_orders.py'),
                        ('dashboard-http','final-api/api/dashboard/tests/run_dashboard.py'),
                        ('profile-http','final-api/api/user/tests/run_profile.py'),
                        ('sql','final-api/sql/tests/run_audit.py')]:
        run(label, [sys.executable, path])
    # Fixture UI is separately labelled; it does not count as production Auth.
    import socket
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port = sock.getsockname()[1]
    child |= {'CRM_AUDIT_PORT':str(port), 'CRM_TEST_URL':f'http://127.0.0.1:{port}'}
    with (out/'vite-fixtures.log').open('wb') as log:
        proc = subprocess.Popen(['node', 'src/tests/audit/vite_isolated.mjs'], cwd=FRONT, env=child,
                  stdout=log, stderr=log, creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        try:
            for _ in range(100):
                try:
                    urllib.request.urlopen(child['CRM_TEST_URL'],timeout=1).close()
                    break
                except OSError:
                    time.sleep(.1)
            run('browser-fixtures', ['node','--test','src/tests/member3-foundation.browser.mjs',
                  'src/tests/orders/orders.browser.mjs','src/tests/dashboard/dashboard.browser.mjs',
                  'src/tests/profile/profile.browser.mjs'], FRONT)
        finally:
            proc.terminate()
            proc.wait(timeout=15)
    child.pop('CRM_TEST_URL')
    for module in ['orders','dashboard','profile']:
        run(module+'-browser-adapter', [sys.executable,f'src/tests/{module}/run_real.py'], FRONT)
    run('postmerge-real', [sys.executable, str(HERE/'run_postmerge.py')])
    # Acceptance inherits all run_core cases, so run_core is not counted twice.
    run('core-acceptance', [sys.executable, str(HERE/'task10_acceptance.py')])
    run('git-diff-check', [sys.executable,str(HERE/'task10_whitespace.py'),
                           '--repository',str(ROOT),'--baseline',baseline])
    assert all(hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==h for p,h in manifest.items())
    print('Production manifest unchanged; TASK10 artifacts:', out, flush=True)
    return int(any(s['exit_code'] for s in summary))


if __name__ == '__main__':
    raise SystemExit(main())
