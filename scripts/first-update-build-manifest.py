"""Bind immutable CI build outputs to exact current workflow/commit and input version.
No keys, installed data, cache of executable outputs, or cross-run trust."""
import hashlib,json,os,sys
from pathlib import Path
mode,kind,folder=sys.argv[1:]
root=Path(folder)
if kind not in ('bootstrap','inv01'): raise SystemExit('Invalid output kind')
version={'bootstrap':'0.6.10','inv01':'0.6.11'}[kind]
inv='050f031660664f166320598606468c39f276990b'
def scan():
    files={}
    for p in sorted(root.rglob('*')):
        if p.is_symlink(): raise SystemExit('Symlink in build outputs')
        if p.is_file() and p!=root/'manifest.json':
            with p.open('rb') as f: files[p.relative_to(root).as_posix()]={'sha256':hashlib.file_digest(f,'sha256').hexdigest(),'bytes':p.stat().st_size}
    if 'backend/ManagerServer.exe' not in files: raise SystemExit('Missing backend')
    if kind=='bootstrap' and not any(k.startswith('fixture/Businesses/') for k in files): raise SystemExit('Missing native fixture')
    if any(k.endswith(('.pem','.pfx','.key','.mandiupdate')) for k in files): raise SystemExit('Unexpected key/package in unsigned outputs')
    return files
expected={'format':1,'kind':kind,'version':version,'commit':os.environ['GITHUB_SHA'],'run':os.environ['GITHUB_RUN_ID'],'invCommit':inv if kind=='inv01' else None,'files':scan()}
if mode=='write':
    (root/'manifest.json').write_text(json.dumps(expected,indent=2),encoding='utf8')
elif mode=='verify':
    if json.loads((root/'manifest.json').read_text(encoding='utf8'))!=expected: raise SystemExit('Build provenance or payload digest mismatch')
else: raise SystemExit('Invalid operation')
print(f'PASS {mode} {kind} {version}: {len(expected["files"])} files, exact run and commit')
