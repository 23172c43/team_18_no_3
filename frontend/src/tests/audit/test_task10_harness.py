"""Synthetic failure controls; no PHP, database, browser or SMTP is started."""
import contextlib
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
import sys

import collect_task10 as collector
from task10_evidence import (CHECKS, CORE_RESULTS, RAW_SUITES, EvidenceError,
                             IncompleteEvidence)
from task10_whitespace import check_whitespace
from verify_task10 import verify

ROOT = Path(__file__).resolve().parents[4]


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value), encoding='utf-8')


def reseal(path):
    write_json(path/'manifest.json', {
        str(p.relative_to(path)).replace('\\', '/'): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in path.rglob('*') if p.is_file() and p.name != 'manifest.json'})


class EvidenceControls(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='task10_evidence_control_')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source, self.child, self.output = self.root/'source', self.root/'child', self.root/'output'
        self.source.mkdir()
        self.child.mkdir()
        self.raw = [dict(suite=s, exit_code=0, execution_error=None) for s in RAW_SUITES]
        write_json(self.source/'summary.json', self.raw)
        for label in RAW_SUITES:
            text = 'synthetic technical check completed\n' if label in CHECKS else (
                f'# Subtest: synthetic {label}\nok 1 - synthetic {label}\n# tests 1\n# pass 1\n# fail 0\n')
            if label == 'core-acceptance':
                text = f'ARTIFACTS: {self.child}\n'
            (self.source/(label+'.log')).write_text(text, encoding='utf-8')
        for label, name in CORE_RESULTS.items():
            write_json(self.child/name, [dict(id='synthetic '+label, status='PASS')])
        baseline = subprocess.check_output(['git','rev-parse','origin/main'], cwd=ROOT, text=True).strip()
        write_json(self.source/'baseline.json', dict(main=baseline, synthetic=True))
        write_json(self.source/'production-manifest.json', {'README.md': hashlib.sha256((ROOT/'README.md').read_bytes()).hexdigest()})

    def collect(self):
        with contextlib.redirect_stdout(io.StringIO()):
            return collector.collect(self.source, self.output)

    def read(self, name):
        return json.loads((self.output/name).read_text(encoding='utf-8'))

    def test_nonzero_core_without_child_preserves_execution_and_zero_case_counts(self):
        self.raw[-2].update(exit_code=1, execution_error='synthetic startup crash')
        write_json(self.source/'summary.json', self.raw)
        (self.source/'core-acceptance.log').write_text('synthetic startup crash\n')
        self.assertEqual(self.collect(), 2)
        parent = next(r for r in self.read('summary.json') if r['suite']=='core-acceptance')
        self.assertEqual(parent['exit_code'], 1)
        self.assertEqual(parent['raw_result']['execution_error'], 'synthetic startup crash')
        self.assertEqual(parent['execution_status'], 'ERROR')
        for label in CORE_RESULTS:
            row = next(r for r in self.read('summary.json') if r['suite']==label)
            self.assertEqual(row['PASS']+row['FAIL']+row['BLOCKED']+row['ERROR'], 0)
            self.assertEqual(row['execution_status'], 'ERROR')
        with self.assertRaises(IncompleteEvidence):
            verify(self.output)

    def test_environment_blocked_is_not_a_failed_or_invented_case(self):
        self.raw[-2].update(exit_code=127)
        write_json(self.source/'summary.json', self.raw)
        (self.source/'core-acceptance.log').write_text('BLOCKED: synthetic missing executable\n')
        self.assertEqual(self.collect(), 2)
        parent = next(r for r in self.read('summary.json') if r['suite']=='core-acceptance')
        self.assertEqual(parent['execution_status'], 'BLOCKED')
        self.assertEqual(parent['BLOCKED'], 0)

    def test_directory_missing_http_results(self):
        (self.child/'http-results.json').unlink()
        self.assertEqual(self.collect(), 2)
        with self.assertRaises(IncompleteEvidence):
            verify(self.output)

    def test_missing_each_browser_result_is_incomplete(self):
        for name in ['browser-results.json', 'admin-browser-results.json']:
            with self.subTest(name=name):
                saved = (self.child/name).read_bytes()
                (self.child/name).unlink()
                self.output = self.root/name
                self.assertEqual(self.collect(), 2)
                with self.assertRaises(IncompleteEvidence):
                    verify(self.output)
                (self.child/name).write_bytes(saved)

    def test_invalid_result_json_is_preserved_and_rejected(self):
        (self.child/'http-results.json').write_text('{broken JSON')
        self.assertEqual(self.collect(), 2)
        self.assertEqual((self.output/'suites/core-acceptance/http-results.json').read_text(), '{broken JSON')
        with self.assertRaisesRegex(EvidenceError, 'Invalid result JSON'):
            verify(self.output)

    def test_unknown_result_status_rejected(self):
        for index,status in enumerate(['GREEN', None, [], {}]):
            with self.subTest(status=status):
                self.output=self.root/('invalid-status-'+str(index))
                write_json(self.child/'http-results.json', [dict(id='synthetic',status=status)])
                self.assertEqual(self.collect(), 2)
                with self.assertRaisesRegex(EvidenceError, 'identity/status'):
                    verify(self.output)

    def test_missing_raw_suite_is_retained_as_incomplete(self):
        write_json(self.source/'summary.json', [r for r in self.raw if r['suite']!='units'])
        self.assertEqual(self.collect(), 2)
        with self.assertRaises(IncompleteEvidence):
            verify(self.output)

    def test_summary_and_inventory_both_omit_mandatory_suite(self):
        self.assertEqual(self.collect(), 0)
        write_json(self.output/'summary.json', [r for r in self.read('summary.json') if r['suite']!='units'])
        write_json(self.output/'test-inventory.json', [r for r in self.read('test-inventory.json') if r['suite']!='units'])
        reseal(self.output)
        with self.assertRaisesRegex(IncompleteEvidence, 'mandatory summary'):
            verify(self.output)

    def test_inventory_omission_detected_from_logs_even_if_summary_adjusted(self):
        self.assertEqual(self.collect(), 0)
        write_json(self.output/'test-inventory.json', [r for r in self.read('test-inventory.json') if r['suite']!='units'])
        summary = self.read('summary.json')
        next(r for r in summary if r['suite']=='units')['PASS'] = 0
        write_json(self.output/'summary.json', summary)
        reseal(self.output)
        with self.assertRaisesRegex(EvidenceError, 'independent mandatory logs'):
            verify(self.output)

    def test_complete_capture_with_product_failure_keeps_integrity_and_fail_verdict(self):
        self.raw[-2]['exit_code'] = 1
        write_json(self.source/'summary.json', self.raw)
        write_json(self.child/'http-results.json', [dict(id='synthetic product failure',status='FAIL')])
        self.assertEqual(self.collect(), 0)
        result = verify(self.output)
        self.assertEqual(result['artifact_integrity'], 'PASS')
        self.assertEqual(result['product_verdict'], 'FAIL')
        self.assertEqual(result['test_cases']['FAIL'], 1)

    def test_complete_valid_accounting(self):
        self.assertEqual(self.collect(), 0)
        result = verify(self.output)
        # Full artifact collection does not establish SMTP/deployment acceptance.
        self.assertEqual(result['product_verdict'], 'BLOCKED')
        self.assertEqual(result['required_suites'], 'PASS')
        self.assertEqual(result['test_cases']['PASS'], len(RAW_SUITES)-len(CHECKS)-1+len(CORE_RESULTS))

    def test_forged_product_pass_rejected(self):
        self.assertEqual(self.collect(), 0)
        metadata = self.read('collection.json')
        metadata['product_verdict'] = 'PASS'
        write_json(self.output/'collection.json', metadata)
        reseal(self.output)
        with self.assertRaisesRegex(EvidenceError, 'product verdict'):
            verify(self.output)

    def test_unfinished_test_log_is_incomplete(self):
        (self.source/'units.log').write_text('# Subtest: interrupted\n')
        self.assertEqual(self.collect(), 2)
        with self.assertRaises(IncompleteEvidence):
            verify(self.output)

    def test_collector_and_verifier_cli_incomplete_exit_codes(self):
        (self.child/'http-results.json').unlink()
        script = Path(collector.__file__)
        result = subprocess.run([sys.executable,str(script),str(self.source),'--destination',str(self.output)],capture_output=True,text=True)
        self.assertEqual(result.returncode,2,result.stdout+result.stderr)
        result = subprocess.run([sys.executable,str(script.with_name('verify_task10.py')),str(self.output)],capture_output=True,text=True)
        self.assertEqual(result.returncode,2,result.stdout+result.stderr)

    def test_cli_integrity_success_does_not_change_product_failure(self):
        self.raw[-2]['exit_code'] = 1
        write_json(self.source/'summary.json',self.raw)
        write_json(self.child/'http-results.json',[dict(id='synthetic failure',status='FAIL')])
        self.assertEqual(self.collect(),0)
        result = subprocess.run([sys.executable,str(Path(collector.__file__).with_name('verify_task10.py')),str(self.output)],capture_output=True,text=True)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertEqual(json.loads(result.stdout)['product_verdict'],'FAIL')

    def test_parent_suite_cannot_invent_blocked_case_count(self):
        self.assertEqual(self.collect(),0)
        summary = self.read('summary.json')
        next(r for r in summary if r['suite']=='core-acceptance')['BLOCKED'] = 1
        write_json(self.output/'summary.json',summary)
        reseal(self.output)
        with self.assertRaisesRegex(EvidenceError,'fabricate case counts'):
            verify(self.output)

    def test_legacy_capture_requires_no_migration(self):
        result = verify(ROOT/'frontend/src/tests/audit/evidence/task10')
        self.assertEqual(result['schema_version'], 1)
        self.assertEqual(result['test_cases']['PASS'], 176)
        self.assertEqual(result['test_cases']['FAIL'], 14)
        self.assertEqual(result['product_verdict'], 'FAIL')


class WhitespaceControls(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='task10_git_control_')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.git('init','--quiet')
        self.git('config','user.name','Synthetic TASK10')
        self.git('config','user.email','synthetic@example.test')
        self.git('config','core.autocrlf','false')
        (self.root/'source.py').write_text('baseline\n', newline='\n')
        self.git('add','source.py')
        self.git('commit','-qm','synthetic baseline')
        self.baseline = self.git('rev-parse','HEAD').strip()

    def git(self,*args):
        return subprocess.check_output(['git',*args],cwd=self.root,text=True,stderr=subprocess.STDOUT)

    def check(self):
        self.log = io.StringIO()
        return check_whitespace(self.root,self.baseline,self.log)

    def test_clean_commit_passes_and_logs_all_three_scopes(self):
        (self.root/'source.py').write_text('clean change\n', newline='\n')
        self.git('add','source.py'); self.git('commit','-qm','clean synthetic change')
        self.assertEqual(self.check(),0)
        for scope in ['committed branch diff','staged tracked changes','unstaged tracked changes',self.baseline]:
            self.assertIn(scope,self.log.getvalue())

    def test_committed_trailing_whitespace_fails_with_clean_worktree(self):
        (self.root/'source.py').write_text('trailing space \n', newline='\n')
        self.git('add','source.py'); self.git('commit','-qm','bad synthetic whitespace')
        self.assertEqual(self.git('status','--porcelain'),'')
        self.assertEqual(self.check(),1)
        self.assertIn('committed branch diff: exit 2',self.log.getvalue())

    def test_staged_whitespace_fails(self):
        (self.root/'source.py').write_text('staged space \n', newline='\n')
        self.git('add','source.py')
        self.assertEqual(self.check(),1)
        self.assertIn('staged tracked changes: exit 2',self.log.getvalue())

    def test_unstaged_whitespace_fails(self):
        (self.root/'source.py').write_text('unstaged space \n', newline='\n')
        self.assertEqual(self.check(),1)
        self.assertIn('unstaged tracked changes: exit 2',self.log.getvalue())

    def test_scoped_raw_evidence_does_not_exempt_source_or_docs(self):
        evidence = self.root/'evidence'
        evidence.mkdir()
        (evidence/'.gitattributes').write_text('* -text -whitespace\n', newline='\n')
        (evidence/'capture.log').write_text('raw trailing space \n', newline='\n')
        self.git('add','.'); self.git('commit','-qm','raw evidence scope')
        self.assertEqual(self.check(),0)
        (self.root/'README.md').write_text('bad docs \n', newline='\n')
        self.git('add','README.md'); self.git('commit','-qm','bad docs whitespace')
        self.assertEqual(self.check(),1)
        self.assertIn('README.md',self.log.getvalue())


if __name__ == '__main__':
    unittest.main(verbosity=2)
