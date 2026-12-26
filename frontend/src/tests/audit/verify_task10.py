"""Verify TASK10 artifact/source hashes, accounting and known secret patterns."""
import collections
import hashlib
import json
from pathlib import Path
import re
import sys

sys.dont_write_bytecode=True
ROOT=Path(__file__).resolve().parents[4]
evidence=Path(sys.argv[1]).resolve()
read=lambda name:json.loads((evidence/name).read_text(encoding='utf-8'))
manifest=read('manifest.json')
actual={str(p.relative_to(evidence)).replace('\\','/') for p in evidence.rglob('*') if p.is_file()}
assert actual==set(manifest)|{'manifest.json'},'Unlisted or missing artifacts'
for name,digest in manifest.items():
    assert hashlib.sha256((evidence/name).read_bytes()).hexdigest()==digest,name
source=read('production-manifest.json')
for name,digest in source.items():
    assert hashlib.sha256((ROOT/name).read_bytes()).hexdigest()==digest,name
inventory=read('test-inventory.json')
counts=collections.Counter(r['status'] for r in inventory if r['counted'])
checks={'environment','php-lint','runner-syntax','build','git-diff-check'}
summary=read('summary.json')
for status in ['PASS','FAIL']:
    assert counts[status]==sum(s[status] for s in summary if s['suite'] not in checks and s.get('unit')!='coverage group')
assert all(not lines for lines in read('php-runtime.json').values()),'Unresolved PHP diagnostics'
patterns=[r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',r'\bAKIA[0-9A-Z]{16}\b',
          r'\bgh[pousr]_[A-Za-z0-9]{30,}\b',r'github_pat_[A-Za-z0-9_]{30,}',
          r'PHPSESSID=[a-f0-9]{20,}',r'\$2[ayb]\$\d{2}\$[./A-Za-z0-9]{53}',
          r'\$argon2id\$v=\d+\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+']
for path in evidence.rglob('*'):
    if not path.is_file():continue
    assert path.name!='.env' and path.suffix not in {'.php','.ibd','.frm','.MYD'},str(path)
    if path.suffix in {'.json','.jsonl','.log','.md','.diff'}:
        text=path.read_text(encoding='utf-8',errors='replace')
        for pattern in patterns:
            assert not re.search(pattern,text),f'Known secret pattern in {path.relative_to(evidence)}'
print(json.dumps(dict(artifacts=len(manifest),production_files=len(source),test_cases=dict(counts),
    duplicates_excluded=sum(not r['counted'] for r in inventory),
    technical_checks=sum(s['PASS'] for s in summary if s['suite'] in checks),
    screenshots=len(list((evidence/'screenshots').rglob('*.png'))),
    integrity='PASS',known_secret_pattern_scan='PASS',php_runtime='PASS'),indent=2))
