"""Read-only environment/static checks; does not load application .env."""
import ast
import json
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[4]
mode = sys.argv[1]
failed = False
if mode == 'environment':
    for args in [['php','-v'],['php','-m'],['node','--version'],['python','--version'],
                 ['C:/xampp/mysql/bin/mysqld.exe','--version']]:
        result = subprocess.run(args, capture_output=True, text=True)
        print(result.stdout, result.stderr)
        failed |= result.returncode != 0
    print((ROOT/'frontend/package.json').read_text())
    print('Resolved dependencies:', subprocess.check_output(['node','--input-type=module','-e',
          "for (const n of ['vite','react','axios','chart.js']) console.log(n,import.meta.resolve(n));"],
          cwd=ROOT/'frontend', text=True))
elif mode == 'php':
    for path in (ROOT/'final-api').rglob('*.php'):
        if 'vendor' in path.parts:
            continue
        result = subprocess.run(['php','-l',str(path)],capture_output=True,text=True)
        print(result.stdout, result.stderr, end='')
        failed |= result.returncode != 0
elif mode == 'syntax':
    for base in [ROOT/'frontend/src/tests',ROOT/'final-api']:
        for path in base.rglob('*'):
            if path.suffix == '.py':
                ast.parse(path.read_text(encoding='utf-8'),filename=str(path))
                print('Python syntax OK:',path.relative_to(ROOT))
            elif path.suffix == '.mjs':
                result = subprocess.run(['node','--check',str(path)],capture_output=True,text=True)
                print('Node syntax:',path.relative_to(ROOT),result.returncode,result.stderr)
                failed |= result.returncode != 0
raise SystemExit(int(failed))
