"""Read-only offline screening. No values, file contents or secrets printed.
Heuristic findings require private human triage. No claim of complete secret detection.
"""
import io, re, subprocess, sys, zipfile
from collections import Counter

PATTERNS = {
 "private-key-block": re.compile(rb"-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----"),
 "github-token": re.compile(rb"(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{60,255})"),
 "cloud-access-key": re.compile(rb"(?:AKIA|ASIA)[A-Z0-9]{16}"),
 "openai-token": re.compile(rb"sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,255}"),
 "sqlite-content": re.compile(rb"^SQLite format 3\x00"),
}
DATA = re.compile(r"(?:^|/)(?:Data/(?:Development|LocalDevelopment)/|[^/]+\.(?:manager|sqlite|db|pfx|p12|key|snk|keystore)(?:-wal|-shm)?$)",re.I)
MAX_BLOB=32*1024*1024
MAX_ZIP_TOTAL=96*1024*1024
findings=Counter()
gaps=Counter()
archives=0
def screen(data,depth=0):
 global archives
 for kind,pattern in PATTERNS.items():
  if pattern.search(data): findings[kind]+=1
 if data.startswith(b"PK\x03\x04"):
  archives+=1
  if depth>=2:
   gaps["archive-depth"]+=1;return
  try:
   with zipfile.ZipFile(io.BytesIO(data)) as z:
    total=sum(x.file_size for x in z.infolist())
    if total>MAX_ZIP_TOTAL or len(z.infolist())>10000:
     gaps["archive-size"]+=1;return
    for member in z.infolist():
     if member.is_dir():continue
     if DATA.search(member.filename):findings["archive-sensitive-filename"]+=1
     if member.file_size>MAX_BLOB or member.flag_bits&1:
      gaps["archive-member-unread"]+=1;continue
     screen(z.read(member),depth+1)
  except (ValueError,RuntimeError,NotImplementedError,zipfile.BadZipFile,OSError):gaps["archive-unread"]+=1
def run():
 refs=subprocess.check_output(["git","for-each-ref","--format=%(refname)","refs/heads","refs/remotes","refs/tags"],text=True).splitlines()
 if not refs:raise RuntimeError("no refs")
 rows=subprocess.check_output(["git","rev-list","--objects","--all"],text=True).splitlines()
 keys={}
 for row in rows:
  oid,_,path=row.partition(" ")
  if re.fullmatch("[0-9a-f]{40}",oid):keys.setdefault(oid,path)
 proc=subprocess.Popen(["git","cat-file","--batch"],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
 assert proc.stdin and proc.stdout
 count=0
 try:
  for oid,path in keys.items():
   proc.stdin.write((oid+"\n").encode());proc.stdin.flush()
   header=proc.stdout.readline().split()
   if len(header)!=3:raise RuntimeError("git object unavailable")
   _,kind,size=header;size=int(size)
   if size>MAX_BLOB:
    remaining=size
    while remaining:
     chunk=proc.stdout.read(min(remaining,65536))
     if not chunk:raise RuntimeError("truncated oversized object")
     remaining-=len(chunk)
    gaps["oversized-object"]+=1
   else:
    data=proc.stdout.read(size)
    if len(data)!=size:raise RuntimeError("truncated object")
    if kind==b"blob":
     count+=1
     if DATA.search(path):findings["sensitive-filename"]+=1
     screen(data)
    elif kind in (b"commit",b"tag"):screen(data)
   if proc.stdout.read(1)!=b"\n":raise RuntimeError("invalid object framing")
 finally:
  proc.stdin.close()
  if proc.wait()!=0:raise RuntimeError("git scan failed")
 print(f"PM-009 heuristic Git screening: refs={len(refs)} blobs={count} zip_archives={archives}")
 print("Candidate categories/counts:",dict(findings))
 print("Coverage gaps:",dict(gaps))
 # A detected candidate is not a validated credential, but promotion must fail closed.
 return int(bool(findings or gaps))
if __name__=="__main__":
 if "--self-test" in sys.argv:
  assert DATA.search("Data/LocalDevelopment/a.manager")
  screen(b"-----BEGIN "+b"PRIVATE KEY-----")
  assert findings["private-key-block"]==1
  findings.clear()
  payload=io.BytesIO()
  with zipfile.ZipFile(payload,"w") as z:z.writestr("test.manager",b"SQLite format 3"+b"\x00")
  screen(payload.getvalue())
  assert findings["archive-sensitive-filename"]==1 and findings["sqlite-content"]==1
  print("PASS offline scanner detects synthetic key marker and nested database without printing values")
 else:
  try:sys.exit(run())
  except Exception:
   print("PM-009 screening incomplete; private inspection required")
   sys.exit(2)
