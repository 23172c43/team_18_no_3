"""Exit 0: complete/integrity PASS; 1: invalid; 2: incomplete. Product verdict is separate."""
import argparse
import hashlib
import json
from pathlib import Path
import re

from task10_evidence import CHECKS, EvidenceError, IncompleteEvidence, read_json, verify_coverage

ROOT = Path(__file__).resolve().parents[4]


def verify(evidence, source_root=ROOT):
    evidence, source_root = Path(evidence).resolve(), Path(source_root).resolve()
    manifest = read_json(evidence/'manifest.json')
    if not isinstance(manifest, dict):
        raise EvidenceError('Invalid artifact manifest')
    actual = {str(p.relative_to(evidence)).replace('\\', '/') for p in evidence.rglob('*') if p.is_file()}
    if actual != set(manifest) | {'manifest.json'}:
        raise IncompleteEvidence('Unlisted or missing artifacts')
    for name, digest in manifest.items():
        path = (evidence/name).resolve()
        if not path.is_relative_to(evidence):
            raise EvidenceError('Artifact path outside evidence')
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise EvidenceError(f'Artifact hash mismatch: {name}')
    source = read_json(evidence/'production-manifest.json')
    if not isinstance(source, dict) or not source:
        raise EvidenceError('Missing production source manifest entries')
    for name, digest in source.items():
        path = (source_root/name).resolve()
        if not path.is_relative_to(source_root) or not path.is_file():
            raise EvidenceError(f'Invalid production path: {name}')
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise EvidenceError(f'Production source hash mismatch: {name}')
    baseline = read_json(evidence/'baseline.json')
    if not isinstance(baseline, dict) or not isinstance(baseline.get('main'), str) or not re.fullmatch(r'[a-f0-9]{40}', baseline['main']):
        raise EvidenceError('Invalid captured baseline SHA')
    coverage = verify_coverage(evidence)
    if any(read_json(evidence/'php-runtime.json').values()):
        raise EvidenceError('Unresolved PHP diagnostics')
    patterns = [r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----', r'\bAKIA[0-9A-Z]{16}\b',
                r'\bgh[pousr]_[A-Za-z0-9]{30,}\b', r'github_pat_[A-Za-z0-9_]{30,}',
                r'PHPSESSID=[a-f0-9]{20,}', r'\$2[ayb]\$\d{2}\$[./A-Za-z0-9]{53}',
                r'\$argon2id\$v=\d+\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+']
    for path in evidence.rglob('*'):
        if not path.is_file():
            continue
        if path.name == '.env' or path.suffix in {'.php', '.ibd', '.frm', '.MYD'}:
            raise EvidenceError(f'Forbidden evidence file: {path.name}')
        if path.suffix in {'.json', '.jsonl', '.log', '.md', '.diff'}:
            text = path.read_text(encoding='utf-8', errors='replace')
            if any(re.search(pattern, text) for pattern in patterns):
                raise EvidenceError(f'Known secret pattern in {path.relative_to(evidence)}')
    return dict(coverage, artifacts=len(manifest), production_files=len(source),
                technical_checks=sum(s['PASS'] for s in read_json(evidence/'summary.json') if s['suite'] in CHECKS),
                screenshots=len(list((evidence/'screenshots').rglob('*.png'))),
                artifact_integrity='PASS', known_secret_pattern_scan='PASS', php_runtime='PASS')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('evidence', type=Path)
    args = parser.parse_args()
    try:
        result = verify(args.evidence)
    except IncompleteEvidence as error:
        print(json.dumps(dict(completeness='INCOMPLETE', error=str(error))))
        return 2
    except (EvidenceError, OSError) as error:
        print(json.dumps(dict(artifact_integrity='FAIL', error=str(error))))
        return 1
    print(json.dumps(result, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
