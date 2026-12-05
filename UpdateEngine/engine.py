"""Offline, source-release updater. No accounting database migration or executable activation."""
import argparse, hashlib, json, os, shutil, tempfile, zipfile, re
from pathlib import Path, PurePosixPath

def digest(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def tree(p):
    out={}
    for f in p.rglob('*'):
        if f.is_symlink(): raise ValueError('Symlink refused')
        if f.is_file(): out[f.relative_to(p).as_posix()]=digest(f)
    return out

def safe(n):
    p=PurePosixPath(n)
    if not n or '\\' in n or ':' in n or p.is_absolute() or any(x in ('','.','..') or x.endswith((' ','.')) or re.match(r'(?i)^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)',x) for x in n.split('/')): raise ValueError('Unsafe path')
    return p

def version(v):
    if not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+',v): raise ValueError('Invalid version')
    return tuple(map(int,v.split('.')))

def state(root): return json.loads((root/'Configuration/state.json').read_text())
def write(root,s):
    p=root/'Configuration/state.json'; p.parent.mkdir(parents=True,exist_ok=True)
    fd,n=tempfile.mkstemp(dir=p.parent); 
    with os.fdopen(fd,'w') as f: json.dump(s,f,indent=2); f.flush(); os.fsync(f.fileno())
    os.replace(n,p)
def init(root,source,v):
    version(v)
    if (root/'Configuration/state.json').exists(): raise ValueError('Already initialized')
    dest=root/'Releases'/v; dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copytree(source,dest); write(root,{'current':v,'previous':None,'history':[v],'files':tree(dest)})
def apply(root,pkg,expected):
    if digest(pkg)!=expected.lower(): raise ValueError('Package digest mismatch')
    s=state(root); old=root/'Releases'/s['current']
    if tree(old)!=s['files']: raise ValueError('Current release modified')
    with zipfile.ZipFile(pkg) as z:
        names=z.namelist()
        if len({n.casefold() for n in names})!=len(names) or sum(i.file_size for i in z.infolist())>512*1024*1024: raise ValueError('Invalid archive')
        for n in names: safe(n)
        m=json.loads(z.read('manifest.json')); v=m['version']; version(v)
        if m['product']!='MANDI ERP SOURCE' or m['base']!=s['current'] or version(v)<=version(s['current']) or m['base_files']!=s['files']: raise ValueError('Incompatible update')
        files=m['files']; removed=m['remove']; target=m['target_files']
        for n in list(files)+removed+list(target): safe(n)
        if set(names)!={'manifest.json'}|{'payload/'+n for n in files}: raise ValueError('Unexpected payload')
        dest=root/'Releases'/v
        if dest.exists(): raise ValueError('Release exists')
        stage=Path(tempfile.mkdtemp(dir=dest.parent))
        try:
            shutil.copytree(old,stage,dirs_exist_ok=True)
            for n in removed: (stage/n).unlink()
            for n,h in files.items():
                b=z.read('payload/'+n)
                if hashlib.sha256(b).hexdigest()!=h: raise ValueError('Payload mismatch')
                f=stage/n; f.parent.mkdir(parents=True,exist_ok=True); f.write_bytes(b)
            if tree(stage)!=target: raise ValueError('Target verification failed')
            stage.rename(dest)
            write(root,{'current':v,'previous':s['current'],'history':s['history']+[v],'files':target})
        finally:
            if stage.exists(): shutil.rmtree(stage)
def rollback(root):
    s=state(root); v=s['previous']
    if not v: raise ValueError('No previous release')
    # Verify against separately retained manifest before switching.
    p=root/'Configuration'/('verified-'+v+'.json')
    expected=json.loads(p.read_text()); actual=tree(root/'Releases'/v)
    if actual!=expected: raise ValueError('Previous release modified')
    write(root,{'current':v,'previous':s['current'],'history':s['history']+[v],'files':actual})
def remember(root):
    s=state(root); (root/'Configuration'/('verified-'+s['current']+'.json')).write_text(json.dumps(s['files']))
def main():
    p=argparse.ArgumentParser(); p.add_argument('root',type=Path); sub=p.add_subparsers(dest='action',required=True)
    i=sub.add_parser('init'); i.add_argument('source',type=Path); i.add_argument('version'); a=sub.add_parser('apply'); a.add_argument('package',type=Path); a.add_argument('sha256'); sub.add_parser('rollback'); sub.add_parser('status'); args=p.parse_args(); root=args.root.resolve(); root.mkdir(parents=True,exist_ok=True)
    lock=root/'update.lock'
    fd=os.open(lock,os.O_CREAT|os.O_EXCL|os.O_WRONLY)
    try:
        if args.action=='init': init(root,args.source,args.version); remember(root)
        elif args.action=='apply': remember(root); apply(root,args.package,args.sha256); remember(root)
        elif args.action=='rollback': remember(root); rollback(root)
        print(json.dumps({k:v for k,v in state(root).items() if k!='files'},indent=2))
    finally: os.close(fd); lock.unlink()
if __name__=='__main__': main()
