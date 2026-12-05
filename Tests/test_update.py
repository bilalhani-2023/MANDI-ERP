import sys,tempfile,unittest,json,zipfile,hashlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'UpdateEngine'))
import engine as e
class Test(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(); self.r=Path(self.tmp.name); self.src=self.r/'source'; self.src.mkdir(); (self.src/'a').write_text('base'); self.root=self.r/'app'; e.init(self.root,self.src,'0.6.8'); e.remember(self.root); (self.root/'Data').mkdir(); (self.root/'Data/db').write_bytes(b'accounting fixture')
 def tearDown(self): self.tmp.cleanup()
 def package(self,v,base=None,bad=False):
  s=e.state(self.root); b=v.encode(); h=hashlib.sha256(b).hexdigest(); p=self.r/(v+'.mandiupdate'); m={'product':'MANDI ERP SOURCE','base':base or s['current'],'version':v,'base_files':s['files'],'files':{'a':h},'remove':[],'target_files':{'a':h}}
  with zipfile.ZipFile(p,'w') as z: z.writestr('manifest.json',json.dumps(m)); z.writestr('payload/a',b'bad' if bad else b)
  return p
 def test_two_updates_and_rollback(self):
  for v in ['0.6.9','0.6.10']:
   p=self.package(v); e.apply(self.root,p,e.digest(p)); e.remember(self.root)
  self.assertEqual(e.state(self.root)['current'],'0.6.10'); e.rollback(self.root); self.assertEqual(e.state(self.root)['current'],'0.6.9'); self.assertEqual((self.root/'Data/db').read_bytes(),b'accounting fixture')
 def test_bad_digest(self):
  p=self.package('0.6.9'); self.assertRaises(ValueError,e.apply,self.root,p,'0'*64)
 def test_wrong_base(self):
  p=self.package('0.6.9','0.1.0'); self.assertRaises(ValueError,e.apply,self.root,p,e.digest(p))
 def test_failed_payload(self):
  p=self.package('0.6.9',bad=True); self.assertRaises(ValueError,e.apply,self.root,p,e.digest(p)); self.assertEqual(e.state(self.root)['current'],'0.6.8')
 def test_modified_base(self):
  p=self.package('0.6.9'); (self.root/'Releases/0.6.8/a').write_text('modified'); self.assertRaises(ValueError,e.apply,self.root,p,e.digest(p))
 def test_paths(self):
  for n in ['../x','C:/x','a\\b','/x','NUL.txt','a.']: self.assertRaises(ValueError,e.safe,n)
if __name__=='__main__': unittest.main(verbosity=2)
