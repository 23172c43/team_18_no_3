"""Allowlisted TASK10 evidence collection; never copies DB, env, sessions or mail.

Usage: python collect_task10.py TEMP/crm_task10_RUN [--destination PATH]
An existing destination is rejected to preserve previous evidence.
"""
import argparse
import collections
import datetime as dt
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess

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


def tap_cases(text):
    """Count leaf tests; Node parent wrappers are not independent test cases."""
    stack=[]
    cases=[]
    for line in text.splitlines():
        start=re.match(r'^(\s*)# Subtest: (.*)',line)
        if start:
            level=len(start[1])
            if stack and level>stack[-1]['level']: stack[-1]['parent']=True
            stack.append(dict(level=level,name=start[2],parent=False))
        result=re.match(r'^(\s*)(not ok|ok) \d+ - (.*)',line)
        if result:
            level=len(result[1])
            if stack and stack[-1]['level']==level:
                frame=stack.pop()
                if not frame['parent']:
                    cases.append(dict(id=frame['name'],status='PASS' if result[2]=='ok' else 'FAIL'))
    return cases


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('artifacts',type=Path)
    parser.add_argument('--destination',type=Path,default=HERE/'evidence/task10')
    args=parser.parse_args()
    source=args.artifacts.resolve()
    destination=args.destination.resolve()
    if destination.exists(): raise SystemExit('Destination exists; choose a new directory. Historical evidence is immutable.')
    destination.mkdir(parents=True)
    # Match TASK09's scoped convention: preserve captured bytes under autocrlf.
    (destination/'.gitattributes').write_text('# Preserve captured bytes; raw logs and patches contain intentional whitespace.\n* -text -whitespace\n',encoding='utf-8')

    def copy_text(path,target):
        text=path.read_text(encoding='utf-8',errors='replace')
        if path.suffix in ['.json','.jsonl']:
            if path.suffix=='.json': text=json.dumps(sanitize(json.loads(text)),ensure_ascii=False,indent=2)
            else: text='\n'.join(json.dumps(sanitize(json.loads(line)),ensure_ascii=False) for line in text.splitlines() if line)+'\n'
        else: text=sanitize(text)
        (destination/target).parent.mkdir(parents=True,exist_ok=True)
        (destination/target).write_text(text,encoding='utf-8')

    summary=[]
    inventory=[]
    raw=json.loads((source/'summary.json').read_text())
    children={}
    for suite in raw:
        label=suite['suite']
        path=source/(label+'.log')
        copy_text(path,'logs/'+path.name)
        text=path.read_text(encoding='utf-8',errors='replace')
        for match in re.findall(r'(?:ARTIFACTS:|[Aa]rtifacts:)\s*([^\r\n]+)',text):
            candidate=Path(match.strip())
            if candidate.is_dir(): children[label]=candidate
        if label=='core-acceptance': continue
        records=tap_cases(text)
        if records:
            # These three repeated scenarios are already counted by Core acceptance.
            duplicates={'Customers API accepts boolean and numeric need_contact after PR 8',
              'REGRESSION: Dashboard to Customers must load filtered records without 422',
              'REGRESSION: login return preserves customer_id and selects the owned customer'}
            for record in records:
                record['suite']=label
                record['counted']=not (label=='postmerge-real' and record['id'] in duplicates)
                inventory.append(record)
            counts=collections.Counter(r['status'] for r in records if not(label=='postmerge-real' and r['id'] in duplicates))
            suite|={k:counts[k] for k in ['PASS','FAIL','BLOCKED','NOT_TESTED']}
        elif re.search(r'Ran \d+ tests?',text):
            names=re.findall(r'^(test_\S+) \(([^)]+)\) \.\.\.',text,re.M)
            failed=set(re.findall(r'^(?:FAIL|ERROR): (test_\S+)',text,re.M))
            for method,identity in names:
                inventory.append(dict(id=identity,suite=label,status='FAIL' if method in failed else 'PASS',counted=True))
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
    if acceptance:
        for label,name in [('core-http-sql','http-results.json'),('core-browser-real','browser-results.json'),
                           ('admin-browser-real','admin-browser-results.json')]:
            records=json.loads((acceptance/name).read_text(encoding='utf-8'))
            counts=collections.Counter(r['status'] for r in records)
            summary.append(dict(suite=label,**{k:counts[k] for k in ['PASS','FAIL','BLOCKED','NOT_TESTED']}))
            inventory.extend(dict(id=r.get('id',r.get('name')),suite=label,status=r['status'],counted=True) for r in records)
    for name in ['baseline.json','production-manifest.json']:
        copy_text(source/name,name)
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
    metadata=dict(collected_at=dt.datetime.now(dt.timezone.utc).isoformat(),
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
    for name,value in [('summary.json',summary),('test-inventory.json',inventory),('collection.json',metadata),
                       ('php-runtime.json',diagnostics),('maintainability.json',style)]:
        (destination/name).write_text(json.dumps(value,ensure_ascii=False,indent=2),encoding='utf-8')
    diff=subprocess.check_output(['git','-C',str(ROOT),'diff','--binary','origin/main','--',
       'frontend/src/tests','final-api/api/orders/tests','final-api/api/user/tests','final-api/sql/tests',
       ':(exclude)frontend/src/tests/audit/evidence/**', ':(exclude)**/*.md'])
    (destination/'harness.diff').write_bytes(diff)
    manifest={str(p.relative_to(destination)).replace('\\','/'):hashlib.sha256(p.read_bytes()).hexdigest()
              for p in destination.rglob('*') if p.is_file()}
    (destination/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
    print(json.dumps(summary,indent=2))
    print('Evidence:',destination)


if __name__=='__main__': main()
