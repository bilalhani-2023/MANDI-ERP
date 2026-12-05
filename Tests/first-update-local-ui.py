import sys,time,json,subprocess,os
from pathlib import Path
from pywinauto import Desktop
from PIL import ImageGrab
from pywinauto.keyboard import send_keys
target=sys.argv[1];profile=Path(sys.argv[2]);evidence=Path(sys.argv[3])
package=Path(sys.argv[4]).resolve()
lifecycle=Path(os.environ['MANDI_CI_LIFECYCLE_FILE'])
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
    # Select the real existing Electron menu, then the native local package dialog.
    end=time.monotonic()+90;pid=None;last=''
    while time.monotonic()<end:
        try:
            events=[json.loads(x) for x in lifecycle.read_text(encoding='utf8').splitlines()]
            ready=[x for x in events if x['event']=='user-window-rendered']
            if ready:
                pid=ready[-1]['pid']
                for w in Desktop(backend='win32').windows(process=pid,visible_only=True):
                    if w.class_name()!='Chrome_WidgetWin_1':continue
                    try:
                        w.menu_select('الإعدادات->مركز التحديثات')
                        actions.append({'menu':'الإعدادات->مركز التحديثات','pid':pid})
                        break
                    except Exception as exc:last=str(exc)
                else:
                    time.sleep(0.5);continue
                break
        except (OSError,ValueError) as exc:last=str(exc)
        time.sleep(0.5)
    else:raise RuntimeError('Actual update center menu unavailable: '+last)
    click('مركز التحديثات','استيراد حزمة محلية',45)
    end=time.monotonic()+45
    while time.monotonic()<end:
        dialogs=[w for w in Desktop(backend='win32').windows(process=pid,visible_only=True) if w.class_name()=='#32770' and w.window_text()=='Open']
        if dialogs:
            dialogs[0].set_focus()
            send_keys('%n')
            send_keys(str(package),with_spaces=True,pause=0.01)
            send_keys('{ENTER}')
            actions.append({'fileDialog':'Open','package':package.name})
            break
        time.sleep(0.5)
    else:raise RuntimeError('Native local package picker not found')
    click('تثبيت تحديث','تثبيت',240)
    s=committed('0.6.11',300)
    assert s['slot']=='0.6.11'
    assert any(x['status']=='Bootstrap committed' for x in s['history'])
    assert any(x['version']=='0.6.11' and x['status']=='Committed' for x in s['history'])
    capture('committed-journal-desktop.png') # Final interactive-window evidence is captured by the PowerShell readiness gate.
finally:
    (evidence/'dialog-actions.json').write_text(json.dumps(actions,ensure_ascii=False,indent=2),encoding='utf8')
