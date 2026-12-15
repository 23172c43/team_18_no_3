"""Publish only test evidence, never MariaDB data, sessions, uploads or .env.

Usage: python frontend/src/tests/audit/collect_task09.py <TEMP artifact directory>
"""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[4]
source = Path(sys.argv[1]).resolve()
target = Path(__file__).resolve().parent / 'evidence/task09'
target.mkdir(parents=True, exist_ok=True)
for name in ['http-tests.log','core-http.jsonl','browser.log','browser-results.json','summary.json']:
    shutil.copy2(source/name, target/name)
for path in source.glob('*.png'):
    shutil.copy2(path, target/path.name)
with (target/'build.log').open('wb') as log:
    build = subprocess.run(['npm.cmd','run','build'],cwd=ROOT/'frontend',stdout=log,stderr=subprocess.STDOUT)
with (target/'units.log').open('wb') as log:
    units = subprocess.run(['node','--test','src/utils/format.test.js','src/tests/orders/orderApi.test.mjs','src/tests/profile/userApi.test.mjs'],cwd=ROOT/'frontend',stdout=log,stderr=subprocess.STDOUT)
php_logs = {p.name:p.read_text(errors='replace') for p in source.glob('http-*.log')}
runtime_errors = [name for name,text in php_logs.items() if any(level in text for level in ['PHP Warning','PHP Fatal','PHP Notice'])]
(target/'php-runtime.json').write_text(json.dumps(dict(logs_checked=list(php_logs),runtime_errors=runtime_errors),indent=2),encoding='utf-8')
git = lambda *args: subprocess.check_output(['git',*args],cwd=ROOT,text=True).strip()
hashes={}
for name in git('ls-files','final-api','frontend/src').splitlines():
    if '/tests/' not in name and not name.endswith('.test.js'):
        hashes[name]=hashlib.sha256((ROOT/name).read_bytes()).hexdigest()
manifest=dict(base_sha=git('rev-parse','origin/main'),source_sha=git('rev-parse','HEAD'),
              protected_branch_sha=git('rev-parse','fix/member3-postmerge-tests'),
              artifact_origin=str(source),client_date='2026-12-15',timezone='Asia/Saigon',
              build_exit=build.returncode,units_exit=units.returncode,production_sha256=hashes,
              isolation='private MariaDB datadir/port/database, copied PHP, sessions/uploads, MAIL_DRIVER=log; process-local GD',
              artifacts_sha256={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in target.iterdir() if p.is_file() and p.name!='manifest.json'})
(target/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
print(json.dumps(dict(evidence=str(target),build_exit=build.returncode,units_exit=units.returncode,runtime_errors=runtime_errors)))
raise SystemExit(1 if build.returncode or units.returncode or runtime_errors else 0)
