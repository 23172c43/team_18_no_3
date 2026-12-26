"""Allowlisted TASK10 evidence collection; never copies DB, env, sessions or mail.

Usage: python collect_task10.py TEMP/crm_task10_RUN [--destination PATH]
An existing destination is rejected to preserve previous evidence.
"""
import argparse
import datetime as dt
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
from task10_evidence import (CHECKS, CORE_RESULTS, RAW_SUITES, EvidenceError,
                             case_counts, failure_status, inventory_rows, log_cases,
                             read_json, result_cases)

ROOT=Path(__file__).resolve().parents[4]
HERE=Path(__file__).resolve().parent


def sanitize(value):
    if isinstance(value,dict):
        secrets={'password','password_confirm','new_password','confirm_password','current_password',
                 'activation_token','token','cookie','reset_password_token'}
        return {k:('[REDACTED]' if k.lower() in secrets else sanitize(v)) for k,v in value.items()}
    if isinstance(value,list): return [sanitize(v) for v in value]
    if isinstance(value,str):
        value=re.sub(r'([?&]token=)[^&\s\"\'<>]+',r'\1[REDACTED]',value)
        value=re.sub(r'PHPSESSID=[a-zA-Z0-9,-]+','PHPSESSID=[REDACTED]',value)
        value=re.sub(r'\$(?:2[ayb]\$|argon2id\$)[^\s\"\',}]+','[REDACTED_HASH]',value)
    return value


def collect(source, destination):
    """Return 0 for complete collection (including product FAIL), 2 if incomplete."""
    source, destination = Path(source).resolve(), Path(destination).resolve()
    if destination.exists(): raise SystemExit('Destination exists; choose a new directory. Historical evidence is immutable.')
    destination.mkdir(parents=True)
    # Match TASK09's scoped convention: preserve captured bytes under autocrlf.
    (destination/'.gitattributes').write_text('# Preserve captured bytes; raw logs and patches contain intentional whitespace.\n* -text -whitespace\n',encoding='utf-8')

    def copy_text(path,target):
        text=path.read_text(encoding='utf-8',errors='replace')
        try:
            if path.suffix == '.json': text=json.dumps(sanitize(json.loads(text)),ensure_ascii=False,indent=2)
            elif path.suffix == '.jsonl': text='\n'.join(json.dumps(sanitize(json.loads(line)),ensure_ascii=False) for line in text.splitlines() if line)+'\n'
            else: text=sanitize(text)
        except ValueError:
            # Preserve malformed evidence and report incomplete execution below.
            text=sanitize(text)
        (destination/target).parent.mkdir(parents=True,exist_ok=True)
        (destination/target).write_text(text,encoding='utf-8')

    summary=[]
    inventory=[]
    issues=[]
    try:
        raw=read_json(source/'summary.json')
        if not isinstance(raw,list) or any(not isinstance(r,dict) for r in raw):
            raise EvidenceError('Raw summary must be a list of suite records')
    except EvidenceError as error:
        raw=[]
        issues.append(str(error))
    raw_by_suite={}
    for row in raw:
        label=row.get('suite')
        if label in raw_by_suite or label not in RAW_SUITES:
            issues.append(f'Duplicate or unknown raw suite: {label}')
        else:
            raw_by_suite[label]=row
    children={}
    for label in RAW_SUITES:
        original=raw_by_suite.get(label)
        suite=dict(suite=label,unit='check' if label in CHECKS else 'test cases',
                   exit_code=None if original is None else original.get('exit_code'),
                   raw_result=sanitize(original),execution_status='COMPLETE',reason='',
                   **case_counts([]))
        text=''
        path=source/(label+'.log')
        if path.is_file():
            copy_text(path,'logs/'+path.name)
            text=path.read_text(encoding='utf-8',errors='replace')
        if original is None or type(suite['exit_code']) is not int or not path.is_file():
            suite['execution_status']=failure_status(original or {},text)
            suite['reason']=f'Missing raw execution result, exit code or mandatory log: {label}'
            issues.append(suite['reason'])
        for match in re.findall(r'(?:ARTIFACTS:|[Aa]rtifacts:)\s*([^\r\n]+)',text):
            candidate=Path(match.strip())
            if candidate.is_dir(): children[label]=candidate
        if label=='core-acceptance':
            suite['unit']='suite execution'
        elif label in CHECKS:
            if type(suite['exit_code']) is int:
                suite['PASS']=int(suite['exit_code']==0)
                suite['FAIL']=int(suite['exit_code']!=0)
        else:
            try:
                records=inventory_rows(label,log_cases(text))
                inventory.extend(records)
                suite.update(case_counts(records))
                if suite['exit_code'] not in (0,None) and not any(r['status'] in {'FAIL','ERROR'} for r in records):
                    raise EvidenceError(f'Nonzero process exit without failing cases: {label}')
                if suite['exit_code']==0 and any(r['status'] in {'FAIL','ERROR'} for r in records):
                    raise EvidenceError(f'Zero process exit with failing cases: {label}')
            except EvidenceError as error:
                suite['execution_status']=failure_status(original or {},text)
                suite['reason']=str(error)
                issues.append(f'{label}: {error}')
        summary.append(suite)
    # Read only named allowlisted files from each private environment.
    for label,private in children.items():
        for name in ['schema-verify.log','columns-55.json','main-helper-observations.json','tested-source.json',
                     'registration-storage.json','http-tests.log','http-results.json','core-http.jsonl','browser-results.json',
                     'admin-browser-results.json','admin-browser.log']:
            path=private/name
            if path.is_file(): copy_text(path,'suites/'+label+'/'+name)
        for path in private.glob('http-*.log'):
            copy_text(path,'runtime/'+label+'/'+path.name)
        for path in private.glob('*.png'):
            # Screenshots only; no uploaded image fixture is copied.
            target=destination/'screenshots'/label/path.name
            target.parent.mkdir(parents=True,exist_ok=True)
            shutil.copy2(path,target)
    acceptance=children.get('core-acceptance')
    parent=next(row for row in summary if row['suite']=='core-acceptance')
    for label,name in CORE_RESULTS.items():
        suite=dict(suite=label,unit='test cases',execution_status='COMPLETE',reason='',**case_counts([]))
        try:
            if acceptance is None:
                raise EvidenceError('Missing core-acceptance child artifact directory')
            records=inventory_rows(label,result_cases(acceptance/name))
            inventory.extend(records)
            suite.update(case_counts(records))
            if any(r['status'] in {'BLOCKED','NOT_TESTED'} for r in records):
                raise EvidenceError('Mandatory results contain unexecuted cases')
        except EvidenceError as error:
            suite['execution_status']=failure_status(raw_by_suite.get('core-acceptance',{}),
                (source/'core-acceptance.log').read_text(errors='replace') if (source/'core-acceptance.log').is_file() else '')
            suite['reason']=str(error)
            parent['execution_status']=suite['execution_status']
            parent['reason']+='; '+str(error)
            issues.append(f'{label}: {error}')
        summary.append(suite)
    core_records=[r for r in inventory if r['suite'] in CORE_RESULTS]
    if parent['execution_status']=='COMPLETE':
        core_failed=any(r['status'] in {'FAIL','ERROR'} for r in core_records)
        if (parent['exit_code']==0 and core_failed) or (parent['exit_code'] not in (0,None) and not core_failed):
            parent['execution_status']='ERROR'
            parent['reason']='Core process exit disagrees with completed case results'
            issues.append(parent['reason'])
    baseline=None
    for name in ['baseline.json','production-manifest.json']:
        if (source/name).is_file():
            copy_text(source/name,name)
            try:
                value=read_json(source/name)
                if not isinstance(value,dict) or not value:
                    raise EvidenceError('Expected nonempty provenance object: '+name)
                if name=='baseline.json':
                    if not isinstance(value.get('main'),str) or not re.fullmatch(r'[a-f0-9]{40}',value['main']):
                        raise EvidenceError('Invalid captured baseline SHA')
                    baseline=value['main']
            except EvidenceError as error:
                issues.append(str(error))
        else: issues.append('Missing mandatory provenance artifact: '+name)
    for name in ['dependency-versions.json']:
        if (source/name).is_file(): copy_text(source/name,name)
    for label,status,reason in [
        ('smtp-delivery','BLOCKED','No authorized isolated SMTP environment; only MAIL_DRIVER=log exercised.'),
        ('apache-upload-deployment','BLOCKED','Actual Apache GD configuration and upload handler security unavailable.'),
        ('concurrent-core-writers','NOT_TESTED','Concurrent registration/activation/import races.'),
        ('activity-delete-concurrency','NOT_TESTED','Concurrent activity deletion/reschedule interleavings.'),
        ('admin-reset-concurrency-avatar-safety','NOT_TESTED','Concurrent admin reset requests and admin shared-avatar deletion.'),
        ('report-chart-precision-snapshot','NOT_TESTED','Exact plotted tooltips above JS safe integer and concurrent report snapshots.'),
        ('batch-races-avatar-safety','NOT_TESTED','Batch concurrent activation and shared/path-manipulated avatars.')]:
        summary.append(dict(suite=label,**{k:int(k==status) for k in ['PASS','FAIL','BLOCKED','NOT_TESTED']},unit='coverage group',reason=reason))
    metadata=dict(schema_version=2,collection_status='INCOMPLETE' if issues else 'COMPLETE',
      execution_issues=issues,collected_at=dt.datetime.now(dt.timezone.utc).isoformat(),
      run_directory=str(source),child_directories={k:str(v) for k,v in children.items()},
      harness_head=subprocess.check_output(['git','-C',str(ROOT),'rev-parse','HEAD'],text=True).strip(),
      counts='Cases are leaf tests, SQL assertions are not added; 3 duplicate postmerge scenarios excluded.',
      exclusions=['datadir','.env','sessions','mail.log','uploaded fixtures','dependency directories'])
    diagnostics={}
    for path in (destination/'runtime').rglob('*.log'):
        lines=path.read_text(encoding='utf-8').splitlines()
        diagnostics[str(path.relative_to(destination))]=[line for line in lines if re.search(r'PHP (Warning|Notice|Fatal|Parse)|\[UNCAUGHT\]',line)]
    style={}
    for name in ['final-api/app/common/helpers.php','final-api/api/customers/save.php',
                 'final-api/api/customers/activity.php','final-api/api/admin/users.php']:
        lines=(ROOT/name).read_text(encoding='utf-8').splitlines()
        style[name]=dict(lines=len(lines),max_line_length=max(map(len,lines)),
                        lines_over_240=[i+1 for i,line in enumerate(lines) if len(line)>240])
    style['admin_repeated_select_count']=(ROOT/'final-api/api/admin/users.php').read_text().count('SELECT u.id,u.email,u.name')
    counts=case_counts(inventory)
    metadata['product_verdict']='FAIL' if counts['FAIL'] or counts['ERROR'] else (
        'BLOCKED' if issues or counts['BLOCKED'] or counts['NOT_TESTED'] or any(s['FAIL'] for s in summary if s['suite'] in CHECKS) else 'PASS')
    for name,value in [('summary.json',summary),('test-inventory.json',inventory),('collection.json',metadata),
                       ('raw-suite-results.json',sanitize(raw)),
                       ('php-runtime.json',diagnostics),('maintainability.json',style)]:
        (destination/name).write_text(json.dumps(value,ensure_ascii=False,indent=2),encoding='utf-8')
    diff=subprocess.check_output(['git','-C',str(ROOT),'diff','--binary',baseline,'--',
       'frontend/src/tests','final-api/api/orders/tests','final-api/api/user/tests','final-api/sql/tests',
       ':(exclude)frontend/src/tests/audit/evidence/**', ':(exclude)**/*.md'],stderr=subprocess.PIPE) if baseline else b''
    (destination/'harness.diff').write_bytes(diff)
    manifest={str(p.relative_to(destination)).replace('\\','/'):hashlib.sha256(p.read_bytes()).hexdigest()
              for p in destination.rglob('*') if p.is_file()}
    (destination/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
    print(json.dumps(summary,indent=2))
    print('Evidence:',destination)
    print('Collection:',metadata['collection_status'],'Product:',metadata['product_verdict'])
    return 2 if issues else 0


def main():
    parser=argparse.ArgumentParser(description='Exit 0: complete capture, 2: incomplete; product FAIL is preserved separately.')
    parser.add_argument('artifacts',type=Path)
    parser.add_argument('--destination',type=Path,default=HERE/'evidence/task10')
    args=parser.parse_args()
    return collect(args.artifacts,args.destination)


if __name__=='__main__': raise SystemExit(main())
