import json,hashlib,pathlib,subprocess,io,zipfile
base='afae364e53aaf1a5f3121f0afc603cbc1af24b71'
allowed=["Source/ManagerServer/HttpHandlers/Businesses/Business/InventoryItems/InventoryItems.cs","Source/ManagerServer/wwwroot/resources/custom/mandi-catalog-v068.css","Source/ManagerServer/wwwroot/resources/custom/mandi-catalog-v068.js"]
approved={'Source/ManagerServer/Core/MandiImageValidation.cs':'06a5c42453436a57a515d7e483f65848cbc2518b','Source/MandiTests/ItemGallery/Program.cs':'f6514dd36df29929d27d75413f533fff59702cd3'}
with zipfile.ZipFile(io.BytesIO(subprocess.check_output(['git','archive','--format=zip',base]))) as z:
 m=json.loads(z.read('SOURCE-IMPORT.json'));assert len(m['files'])==4006
 assert pathlib.Path('SOURCE-IMPORT.json').read_bytes()==z.read('SOURCE-IMPORT.json')
 for p,h in m['files'].items():
  old=z.read(p);blob=hashlib.sha1(b'blob '+str(len(old)).encode()+b'\0'+old).hexdigest()
  assert (blob==approved[p] if p in approved else hashlib.sha256(old).hexdigest()==h),p
  f=pathlib.Path(p);assert f.is_file(),p
  if p not in allowed:assert f.read_bytes()==old,p
print('4006 baseline entries checked; INV-01 scope limited to three listing files.')
