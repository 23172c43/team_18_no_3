"""Independent TASK10 suite contract and result parsers (no database required)."""
import collections
import json
from pathlib import Path
import re

COUNTS = ('PASS', 'FAIL', 'ERROR', 'BLOCKED', 'NOT_TESTED')
CASE_STATES = set(COUNTS)
EXECUTION_STATES = {'COMPLETE', 'ERROR', 'BLOCKED'}
CHECKS = {'environment', 'php-lint', 'runner-syntax', 'build', 'git-diff-check'}
RAW_SUITES = (
    'environment', 'php-lint', 'runner-syntax', 'build', 'units', 'orders-http',
    'dashboard-http', 'profile-http', 'sql', 'browser-fixtures',
    'orders-browser-adapter', 'dashboard-browser-adapter', 'profile-browser-adapter',
    'postmerge-real', 'core-acceptance', 'git-diff-check',
)
CORE_RESULTS = {
    'core-http-sql': 'http-results.json',
    'core-browser-real': 'browser-results.json',
    'admin-browser-real': 'admin-browser-results.json',
}
COVERAGE_GROUPS = {
    'smtp-delivery', 'apache-upload-deployment', 'concurrent-core-writers',
    'activity-delete-concurrency', 'admin-reset-concurrency-avatar-safety',
    'report-chart-precision-snapshot', 'batch-races-avatar-safety',
}
REQUIRED_SUMMARIES = set(RAW_SUITES) - {'core-acceptance'} | set(CORE_RESULTS)
DUPLICATES = {
    'Customers API accepts boolean and numeric need_contact after PR 8',
    'REGRESSION: Dashboard to Customers must load filtered records without 422',
    'REGRESSION: login return preserves customer_id and selects the owned customer',
}


class EvidenceError(ValueError):
    """Invalid content/accounting, verifier exit 1."""


class IncompleteEvidence(EvidenceError):
    """Missing required execution/evidence, collector/verifier exit 2."""


def read_json(path):
    try:
        return json.loads(Path(path).read_text(encoding='utf-8'))
    except FileNotFoundError as exc:
        raise IncompleteEvidence(f'Missing required artifact: {path}') from exc
    except (ValueError, UnicodeError) as exc:
        raise EvidenceError(f'Invalid result JSON: {path}: {exc}') from exc


def tap_cases(text):
    stack, cases = [], []
    for line in text.splitlines():
        start = re.match(r'^(\s*)# Subtest: (.*)', line)
        if start:
            level = len(start[1])
            if stack and level > stack[-1]['level']:
                stack[-1]['parent'] = True
            stack.append(dict(level=level, name=start[2], parent=False))
        result = re.match(r'^(\s*)(not ok|ok) \d+ - (.*)', line)
        if result and stack and stack[-1]['level'] == len(result[1]):
            frame = stack.pop()
            if not frame['parent']:
                cases.append(dict(id=frame['name'], status='PASS' if result[2] == 'ok' else 'FAIL'))
    if stack:
        raise IncompleteEvidence('Unfinished TAP subtests')
    return cases


def log_cases(text):
    if '# Subtest:' in text:
        footer = re.search(r'^# tests (\d+)\s*$', text, re.M)
        if not footer:
            raise IncompleteEvidence('Missing TAP completion footer')
        if len(re.findall(r'^\s*(?:not ok|ok) \d+ - ', text, re.M)) != int(footer[1]):
            raise IncompleteEvidence('TAP results differ from completion footer')
        if re.search(r'^# (?:cancelled|skipped|todo) [1-9]', text, re.M):
            raise IncompleteEvidence('TAP contains cancelled/skipped/todo cases')
        records = tap_cases(text)
    else:
        total = re.search(r'^Ran (\d+) tests?', text, re.M)
        if not total:
            raise IncompleteEvidence('No completed test run in log')
        if not re.search(r'^(?:OK\s*$|FAILED \()', text, re.M):
            raise IncompleteEvidence('Missing unittest completion outcome')
        names = re.findall(r'^(test_\S+) \(([^)]+)\) \.\.\.', text, re.M)
        if len(names) != int(total[1]):
            raise IncompleteEvidence('unittest case listing differs from completion footer')
        failed = set(re.findall(r'^(?:FAIL|ERROR): (test_\S+)', text, re.M))
        records = [dict(id=identity, status='FAIL' if method in failed else 'PASS')
                   for method, identity in names]
    if not records:
        raise IncompleteEvidence('Required suite has no executed cases')
    return records


def result_cases(path):
    records = read_json(path)
    if not isinstance(records, list) or not records:
        raise EvidenceError(f'Required result must be a nonempty list: {path}')
    output = []
    for record in records:
        if not isinstance(record, dict):
            raise EvidenceError(f'Invalid result record: {path}')
        identity, status = record.get('id', record.get('name')), record.get('status')
        if not isinstance(identity, str) or not identity or not isinstance(status, str) or status not in CASE_STATES:
            raise EvidenceError(f'Invalid result identity/status: {path}')
        output.append(dict(id=identity, status=status))
    if len({r['id'] for r in output}) != len(output):
        raise EvidenceError(f'Duplicate case identities: {path}')
    return output


def inventory_rows(label, records):
    return [dict(record, suite=label,
                 counted=not (label == 'postmerge-real' and record['id'] in DUPLICATES))
            for record in records]


def case_counts(records):
    counts = collections.Counter(r['status'] for r in records if r.get('counted', True))
    return {key: counts[key] for key in COUNTS}


def failure_status(raw, text=''):
    if raw.get('exit_code') == 127 or raw.get('execution_status') == 'BLOCKED' or 'BLOCKED:' in text:
        return 'BLOCKED'
    return 'ERROR'


def product_verdict(counts, summary, incomplete=False):
    if counts['FAIL'] or counts['ERROR']:
        return 'FAIL'
    if (incomplete or counts['BLOCKED'] or counts['NOT_TESTED']
            or any(row.get('FAIL', 0) or row.get('ERROR', 0) or row.get('BLOCKED', 0)
                   or row.get('NOT_TESTED', 0) for row in summary)):
        return 'BLOCKED'
    return 'PASS'


def verify_coverage(evidence):
    """Reconstruct mandatory cases from logs/result files, independently of collector outputs.

    Legacy evidence has no raw-suite-results.json or parent core summary; its
    original files are checked without migration or rewriting historical results.
    """
    evidence = Path(evidence)
    summary, inventory = read_json(evidence / 'summary.json'), read_json(evidence / 'test-inventory.json')
    if not isinstance(summary, list) or not isinstance(inventory, list):
        raise EvidenceError('Summary and inventory must be lists')
    by_suite = {}
    for row in summary:
        if not isinstance(row, dict) or not isinstance(row.get('suite'), str):
            raise EvidenceError('Invalid summary row')
        label = row['suite']
        if label in by_suite:
            raise EvidenceError(f'Duplicate summary suite: {label}')
        by_suite[label] = row
        for key in COUNTS:
            number = row.get(key, 0)
            if type(number) is not int or number < 0:
                raise EvidenceError(f'Invalid count {label}/{key}')
        if 'execution_status' in row and (not isinstance(row['execution_status'], str) or row['execution_status'] not in EXECUTION_STATES):
            raise EvidenceError(f'Invalid execution status: {label}')
    missing = (REQUIRED_SUMMARIES | COVERAGE_GROUPS) - set(by_suite)
    if missing:
        raise IncompleteEvidence(f'Missing mandatory summary suites: {sorted(missing)}')
    unexpected = set(by_suite) - REQUIRED_SUMMARIES - COVERAGE_GROUPS - {'core-acceptance'}
    if unexpected:
        raise EvidenceError(f'Unexpected summary suites: {sorted(unexpected)}')
    version = read_json(evidence / 'collection.json').get('schema_version', 1)
    if version not in (1, 2):
        raise EvidenceError(f'Unsupported evidence schema: {version}')
    raw = None
    if version == 2:
        raw = read_json(evidence / 'raw-suite-results.json')
        if not isinstance(raw, list) or any(not isinstance(r, dict) for r in raw):
            raise EvidenceError('Invalid raw suite results')
        names = [r.get('suite') for r in raw]
        if any(not isinstance(name, str) for name in names):
            raise EvidenceError('Invalid raw suite identity')
        if len(set(names)) != len(names) or set(names) != set(RAW_SUITES):
            raise IncompleteEvidence('Raw suite set differs from mandatory execution plan')
        if 'core-acceptance' not in by_suite:
            raise IncompleteEvidence('Missing parent core-acceptance execution result')
        parent = by_suite['core-acceptance']
        if parent.get('unit') != 'suite execution' or any(parent.get(key, 0) for key in COUNTS):
            raise EvidenceError('Parent execution failure must not fabricate case counts')
        for row in raw:
            if type(row.get('exit_code')) is not int:
                raise EvidenceError(f'Invalid raw exit code: {row.get("suite")}')
            if by_suite[row['suite']].get('exit_code') != row['exit_code']:
                raise EvidenceError(f'Raw exit code changed: {row["suite"]}')
            if by_suite[row['suite']].get('raw_result') != row:
                raise EvidenceError(f'Raw suite result was not preserved: {row["suite"]}')
    expected = []
    for label in RAW_SUITES:
        path = evidence / 'logs' / (label + '.log')
        if not path.is_file():
            raise IncompleteEvidence(f'Missing mandatory suite log: {label}')
        if label in CHECKS or label == 'core-acceptance':
            continue
        expected.extend(inventory_rows(label, log_cases(path.read_text(encoding='utf-8'))))
    for label, filename in CORE_RESULTS.items():
        expected.extend(inventory_rows(label, result_cases(evidence / 'suites/core-acceptance' / filename)))
    for row in inventory:
        if (not isinstance(row, dict) or not isinstance(row.get('status'), str) or row.get('status') not in CASE_STATES
                or type(row.get('counted')) is not bool or not isinstance(row.get('id'), str)
                or not isinstance(row.get('suite'), str)):
            raise EvidenceError('Invalid inventory status/counting flag')
    canonical = lambda rows: sorted((r.get('suite'), r.get('id'), r.get('status'), r.get('counted')) for r in rows)
    if canonical(inventory) != canonical(expected):
        raise EvidenceError('Inventory differs from independent mandatory logs/results')
    for label in REQUIRED_SUMMARIES - CHECKS:
        counts = case_counts([r for r in expected if r['suite'] == label])
        if any(by_suite[label].get(key, 0) != value for key, value in counts.items()):
            raise EvidenceError(f'Case accounting mismatch: {label}')
    for label in CHECKS:
        row = by_suite[label]
        code = row.get('exit_code')
        if type(code) is not int or row.get('PASS') != int(code == 0) or row.get('FAIL') != int(code != 0):
            raise EvidenceError(f'Technical-check accounting mismatch: {label}')
        if any(row.get(key, 0) for key in ('ERROR', 'BLOCKED', 'NOT_TESTED')):
            raise EvidenceError(f'Invalid technical-check counts: {label}')
    incomplete = [label for label, row in by_suite.items()
                  if row.get('execution_status', 'COMPLETE') != 'COMPLETE']
    if incomplete:
        raise IncompleteEvidence(f'Incomplete mandatory execution: {incomplete}')
    counts = case_counts(expected)
    if counts['BLOCKED'] or counts['NOT_TESTED']:
        raise IncompleteEvidence('Mandatory results contain unexecuted cases')
    if version == 2:
        for label in set(RAW_SUITES) - CHECKS - {'core-acceptance'}:
            failed = any(r['status'] in {'FAIL', 'ERROR'} for r in expected if r['suite'] == label)
            if (by_suite[label]['exit_code'] != 0) != failed:
                raise EvidenceError(f'Process exit disagrees with independently parsed cases: {label}')
        core_failed = any(r['status'] in {'FAIL', 'ERROR'} for r in expected if r['suite'] in CORE_RESULTS)
        if (by_suite['core-acceptance']['exit_code'] != 0) != core_failed:
            raise EvidenceError('Core exit code disagrees with independently loaded results')
    verdict = product_verdict(counts, summary)
    if version == 2:
        metadata = read_json(evidence / 'collection.json')
        if metadata.get('collection_status') != 'COMPLETE' or metadata.get('execution_issues'):
            raise IncompleteEvidence('Collector recorded incomplete execution')
        if metadata.get('product_verdict') != verdict:
            raise EvidenceError('Recorded product verdict differs from underlying results')
    return dict(schema_version=version, test_cases=counts, product_verdict=verdict,
                duplicates_excluded=sum(not r['counted'] for r in expected),
                required_suites='PASS', completeness='PASS')
