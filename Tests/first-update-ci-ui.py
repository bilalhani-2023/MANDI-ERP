import sys,time,json,subprocess,os
from pathlib import Path
from pywinauto import Desktop
from PIL import ImageGrab
target=sys.argv[1];profile=Path(sys.argv[2]);evidence=Path(sys.argv[3])
actions=[]
def capture(name):
    ImageGrab.grab().save(evidence/name)
def click(title,label,timeout):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        for window in Desktop(backend='uia').windows():
            if title not in window.window_text():continue
            for button in window.descendants(control_type='Button'):
                if button.window_text().strip()==label:
                    capture(str(len(actions))+'-dialog.png')
                    button.invoke();actions.append({'title':title,'button':label});return
        time.sleep(1)
    raise RuntimeError('Native dialog not found: '+title+' / '+label)
def committed(version,timeout):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        try:
            s=json.loads((profile/'Updates'/'state.json').read_text())
            if s['version']==version and not s.get('pending'):return s
        except (OSError,ValueError,KeyError):pass
        time.sleep(1)
    raise RuntimeError('Committed state not reached: '+version)
try:
    subprocess.Popen([target],env=os.environ.copy())
    click('ترقية MANDI ERP التأسيسية','التحقق والترحيل',120)
    committed('0.6.10',240)
    click('تحديث متوفر','تحميل التحديث',180)
    click('تثبيت تحديث','تثبيت',240)
    s=committed('0.6.11',300)
    assert s['slot']=='0.6.11'
    assert any(x['status']=='Bootstrap committed' for x in s['history'])
    assert any(x['version']=='0.6.11' and x['status']=='Committed' for x in s['history'])
    capture('committed-journal-desktop.png') # Final interactive-window evidence is captured by the PowerShell readiness gate.
finally:
    (evidence/'dialog-actions.json').write_text(json.dumps(actions,ensure_ascii=False,indent=2),encoding='utf8')
