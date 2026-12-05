import hashlib, json, pathlib, subprocess, io, zipfile
BASE='afae364e53aaf1a5f3121f0afc603cbc1af24b71'
approved={'Source/ManagerServer/Core/MandiImageValidation.cs':'06a5c42453436a57a515d7e483f65848cbc2518b','Source/MandiTests/ItemGallery/Program.cs':'f6514dd36df29929d27d75413f533fff59702cd3'}
allowed=["Source/ManagerDesktop/package.json","Source/ManagerDesktop/package-lock.json","Source/ManagerDesktop/backend-manager.js","Source/ManagerDesktop/main.js","Source/ManagerDesktop/menu-builder.js","Source/ManagerDesktop/window-utils.js","Source/ManagerServer/HttpServer.cs","Source/ManagerServer/Program.cs","Source/MandiTests/InventoryPersistence/Program.cs"]
def sha(b): return hashlib.sha256(b).hexdigest()
def blob(b): return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
with zipfile.ZipFile(io.BytesIO(subprocess.check_output(['git','archive','--format=zip',BASE]))) as z:
    m=json.loads(z.read('SOURCE-IMPORT.json'))
    assert len(m['files'])==4006
    assert pathlib.Path('SOURCE-IMPORT.json').read_bytes()==z.read('SOURCE-IMPORT.json')
    for p,h in m['files'].items():
        old=z.read(p)
        assert blob(old)==approved[p] if p in approved else sha(old)==h, p
        current=pathlib.Path(p)
        assert current.is_file(),f'Missing {p}'
        if p not in allowed: assert current.read_bytes()==old,f'Unauthorized change {p}'
    print('All 4006 imported entries verified against immutable baseline; only reviewed P0 paths may differ.')
print(subprocess.check_output(['git','diff','--stat',BASE,'HEAD'],text=True))
