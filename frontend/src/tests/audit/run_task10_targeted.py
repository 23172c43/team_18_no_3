"""Retest the approved Admin localization message on owned PHP/MariaDB only.

Exit 1 preserves a product assertion failure; output stays in a fresh TEMP folder.
No browser, SMTP, production .env or application database is used.
"""
import hashlib
import json
from pathlib import Path
import shutil
import sys
import unittest

sys.dont_write_bytecode = True
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
import task10_acceptance as acceptance


def main():
    core = acceptance.core
    env = core.profile.start_environment()
    core.ENV = env
    try:
        for directory in ['auth', 'admin']:
            shutil.copytree(core.ROOT/'final-api/api'/directory, env.web/'api'/directory)
        hashes = {}
        for path in env.web.rglob('*.php'):
            relative = path.relative_to(env.web)
            original = core.ROOT/'final-api'/relative
            if original.read_bytes() != path.read_bytes():
                raise RuntimeError(f'Targeted source mismatch: {relative}')
            hashes[str(relative).replace('\\','/')] = hashlib.sha256(path.read_bytes()).hexdigest()
        suite = unittest.TestSuite([acceptance.Acceptance('test_admin_vietnamese_validation')])
        acceptance.Result.records = []
        with (env.root/'targeted-tests.log').open('w', encoding='utf-8') as log:
            result = unittest.TextTestRunner(stream=log, verbosity=2, resultclass=acceptance.Result).run(suite)
        (env.root/'targeted-results.json').write_text(json.dumps(acceptance.Result.records,ensure_ascii=False,indent=2),encoding='utf-8')
        (env.root/'tested-source.json').write_text(json.dumps(hashes,indent=2),encoding='utf-8')
        print((env.root/'targeted-tests.log').read_text(encoding='utf-8'),flush=True)
        print('TASK10 review targeted artifacts:',env.root,flush=True)
        return int(not result.wasSuccessful())
    finally:
        env.close()


if __name__ == '__main__':
    raise SystemExit(main())
