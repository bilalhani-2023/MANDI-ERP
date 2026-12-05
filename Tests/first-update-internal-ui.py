import sys,time,json,subprocess,os
from pathlib import Path
from pywinauto import Desktop
from PIL import ImageGrab
target=sys.argv[1];profile=Path(sys.argv[2]);evidence=Path(sys.argv[3]);package=Path(sys.argv[4]).resolve()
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
    proc=subprocess.Popen([target],env=os.environ.copy())
    click('ترقية MANDI ERP التأسيسية','التحقق والترحيل',120)
    committed('0.6.10',240)
    end=time.monotonic()+120
    selected=False
    while time.monotonic()<end and not selected:
        for win in Desktop(backend='win32').windows():
            if win.process_id()!=proc.pid or not win.is_visible():continue
            try:
                win.menu_select('الإعدادات->مركز التحديثات')
                selected=True;break
            except Exception:pass
        if not selected:
            for win in Desktop(backend='uia').windows():
                if win.process_id()!=proc.pid or not win.is_visible():continue
                try:
                    items=[x for x in win.descendants(control_type='MenuItem') if x.window_text().strip()=='الإعدادات']
                    if not items:continue
                    items[0].click_input();time.sleep(.3)
                    for popup in Desktop(backend='uia').windows():
                        if popup.process_id()!=proc.pid:continue
                        matches=[x for x in popup.descendants(control_type='MenuItem') if x.window_text().strip()=='مركز التحديثات']
                        if matches:matches[0].click_input();selected=True;break
                    if selected:break
                except Exception:pass
        time.sleep(.5)
    if not selected:raise RuntimeError('Actual Update Center menu unavailable')
    actions.append({'menu':'الإعدادات / مركز التحديثات'})
    click('مركز التحديثات','استيراد حزمة محلية',60)
    end=time.monotonic()+60
    opened=False
    while time.monotonic()<end and not opened:
        for win in Desktop(backend='uia').windows():
            if win.process_id()!=proc.pid or win.element_info.class_name!='#32770':continue
            try:
                edits=[x for x in win.descendants(control_type='Edit') if x.element_info.automation_id in ('1148','1001')]
                buttons=[x for x in win.descendants(control_type='Button') if x.element_info.automation_id=='1']
                if not edits or not buttons:continue
                edits[-1].set_edit_text(str(package));capture('local-file-dialog.png')
                buttons[0].invoke();actions.append({'file':package.name});opened=True;break
            except Exception:pass
        time.sleep(.5)
    if not opened:raise RuntimeError('Native local package file dialog unavailable')
    click('تثبيت تحديث','تثبيت',240)
    s=committed('0.6.11',300)
    assert s['slot']=='0.6.11'
    assert any(x['status']=='Bootstrap committed' for x in s['history'])
    assert any(x['version']=='0.6.11' and x['status']=='Committed' for x in s['history'])
    capture('committed-journal-desktop.png') # Final interactive-window evidence is captured by the PowerShell readiness gate.
finally:
    (evidence/'dialog-actions.json').write_text(json.dumps(actions,ensure_ascii=False,indent=2),encoding='utf8')
