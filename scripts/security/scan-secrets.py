"""Local redacted secret-pattern triage; never prints matched secrets. Not a complete SEC-06 pass."""
import hashlib,json,os,pathlib,re,subprocess,sys
out=pathlib.Path(sys.argv[1]); roots=[pathlib.Path(p) for p in sys.argv[2:]]
rules={
'private-pem':re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----\r?\n[A-Za-z0-9+/=]{20,}'),
'github-token':re.compile(rb'\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})\b'),
'aws-access-id':re.compile(rb'\b(?:AKIA|ASIA)[A-Z0-9]{16}\b'),
'jwt':re.compile(rb'\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{20,}\b'),
'generic-assignment':re.compile(rb'(?i)(?:password|api[_-]?key|client[_-]?secret|access[_-]?token)\s*[:=]\s*["\x27][^\r\n"\x27]{12,}["\x27]')
}
findings=[]; scanned=0; skipped=[]
def scan(label,stream):
 global scanned
 scanned+=1; tail=b''
 while True:
  part=stream.read(1024*1024)
  if not part:break
  b=tail+part
  for k,r in rules.items():
   if r.search(b):findings.append({'object':label,'rule':k})
  tail=b[-4096:]
# All reachable tracked history, including tags and refs; object content never printed.
ids=subprocess.check_output(['git','rev-list','--objects','--all']).splitlines()
objects={line.split(b' ',1)[0] for line in ids}
p=subprocess.Popen(['git','cat-file','--batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
class Limited:
 def __init__(self,s,n):self.s=s;self.n=n
 def read(self,n):
  b=self.s.read(min(n,self.n));self.n-=len(b);return b
for oid in sorted(objects):
 p.stdin.write(oid+b'\n');p.stdin.flush()
 hdr=p.stdout.readline().split()
 if len(hdr)!=3:raise SystemExit('Missing Git object')
 n=int(hdr[2]);body=Limited(p.stdout,n)
 if hdr[1]==b'blob':scan('git:'+oid.decode(),body)
 else:
  while body.read(1024*1024):pass
 if p.stdout.read(1)!=b'\n':raise SystemExit('Git object stream corrupted')
p.stdin.close()
if p.wait():raise SystemExit('Git history scan error')
for root in roots:
 if not root.is_dir():raise SystemExit('Missing scan root')
 for f in sorted(root.rglob('*')):
  if f.is_symlink():raise SystemExit('Linked scan input')
  if f.is_file():
   with f.open('rb') as s:scan('file:'+hashlib.sha256(str(f.relative_to(root)).encode()).hexdigest(),s)
   if f.suffix.lower() in ('.zip','.asar','.exe','.dll','.mandiupdate','.pfx','.7z'):skipped.append({'fileHash':hashlib.sha256(str(f.relative_to(root)).encode()).hexdigest(),'reason':'compressed or binary internals require extracted-content review'})
out.write_text(json.dumps({'scannedObjects':scanned,'findings':list({(f['object'],f['rule']):f for f in findings}.values()),'nestedContentReview':skipped,'limitations':'Pattern triage only; completed CI logs, compressed internals, credential revocation and false positives need independent review.'},indent=2),encoding='utf8')
if findings:sys.exit(1)
