// main-new.js - Main process entry point with multi-window tab support
const { app, BrowserWindow, Menu, ipcMain, dialog } = require('electron');
const preview=require('./mandi-preview');
if(preview.enabled){app.setName('MANDI ERP');app.setPath('userData',preview.profile());}
const state = require('./window-state');
const WindowManager = require('./window-manager');
const { createApplicationMenu, createContextMenu, updateNavigationMenu } = require('./menu-builder');
const { requirePort, startBackend, waitForPort, stopBackend, dataPath } = require('./backend-manager');
const fs = require('fs');
const updater = require('./mandi-updater');
const online=require('./mandi-online-updates');
const buildIdentity=require('./mandi-build-identity');
const bootstrap=require('./mandi-bootstrap-startup');
const compatibility=require('./mandi-compatibility');
const accounting=require('./mandi-accounting-probe');
const {resolvePath} = require('./backend-manager');
const path = require('path');
app.setName('MANDI ERP');
const profile=preview.enabled?preview.profile():path.join(app.getPath('appData'),'MANDI ERP');
fs.mkdirSync(profile,{recursive:true});
app.setPath('userData',profile);
app.setAppUserModelId(preview.enabled?'com.mandiyemen.erp.preview':'com.mandiyemen.erp');
const PrintPreview = require('./print-preview');
const updateRoot=path.join(profile,'Updates');
const initialVersion=app.getVersion();
 // CI-only observation of lifecycle; never changes startup, authorization or activation.
 const lifecycleFile=process.env.GITHUB_ACTIONS==='true'&&process.env.MANDI_CI_LIFECYCLE_FILE;
 function lifecycle(event,details={}){
   if(!lifecycleFile)return;
   try{fs.appendFileSync(lifecycleFile,JSON.stringify({event,pid:process.pid,at:new Date().toISOString(),...details})+'\n');}catch(e){console.error('CI lifecycle observation failed:',e.message);}
 }
 lifecycle('process-start',{exe:process.execPath,shell:initialVersion});
const bundled=resolvePath('ManagerServer');
let updating=false,onlineBusy=false;
const downloadCache=path.join(profile,'UpdateDownloads');
let selectedChannel='stable';
async function currentIdentity(){return buildIdentity.inspect({shell:initialVersion,bundled,state:updater.readState(updateRoot,initialVersion)});}
async function checkOnline(channel,automatic=false){
 if(onlineBusy||updating)return;
 onlineBusy=true;
 try{
  const cfg=online.config();
  if(!cfg){if(!automatic)await dialog.showMessageBox({title:'مركز التحديثات',message:'قناة التوزيع الإلكترونية غير مهيأة. الاستيراد المحلي متاح عند وجود مفتاح موثوق.'});return;}
  buildIdentity.assertCanUpdate(await currentIdentity());
  const s=updater.readState(updateRoot,initialVersion);if(s.pending)throw Error('توجد عملية تحديث معلقة');
  const release=await online.check({root:cfg.root,channel,current:s.version});
  if(!release){if(!automatic)await dialog.showMessageBox({title:'مركز التحديثات',message:'لا يوجد تحديث متوافق مع الإصدار الحالي.'});return;}
  const answer=await dialog.showMessageBox({title:'تحديث متوفر',message:s.version+' ← '+release.version,detail:'القناة: '+channel+'\nالبناء: '+release.build+'\nCommit: '+release.commit+'\nالحجم: '+(release.bytes/1048576).toFixed(1)+' MB\nنوع التحديث: المحرك الخلفي فقط\n'+release.notes,buttons:['تحميل التحديث','لاحقاً'],cancelId:1});
  if(answer.response!==0)return;
  const file=await online.download({root:cfg.root,channel,release,current:s.version,cacheDir:downloadCache,progress:(done,total)=>{for(const w of BrowserWindow.getAllWindows())w.setProgressBar(done/total);}});
  // Reuse the existing signed-package confirmation and activation path.
  await installMandiUpdate(file);
 }catch(e){if(!automatic)dialog.showErrorBox('مركز التحديثات',e.message);else console.error('Optional online update check:',e.message);}
 finally{onlineBusy=false;for(const w of BrowserWindow.getAllWindows())w.setProgressBar(-1);}
}
global.openMandiUpdates=async()=>{
 if(preview.enabled){await dialog.showMessageBox({title:'مركز التحديثات — نسخة تجريبية',message:'نسخة معاينة مستقلة 0.6.11. نزّل الإصدار التجريبي التالي من المستودع الخاص. لا يوجد مفتاح تحديث دائم في هذه النسخة.'});return;}
 if(updating||onlineBusy)return;
 const s=updater.readState(updateRoot,initialVersion);
 const identity=await currentIdentity();
 const result=await dialog.showMessageBox({title:'مركز التحديثات',message:'الواجهة: '+identity.shell+' | المحرك: '+identity.activeBackend,detail:'Build: '+identity.build+'\nCommit: '+identity.commit+'\nSHA256 (bundled): '+identity.backendSha256+'\nسجل الإصدار: '+identity.journalVersion+'\n'+(identity.updateBlocked?'يلزم ترحيل موثوق لحالة الإصدار قبل التحديث.\n':'')+'القناة: '+selectedChannel+'\nحالة التحديث: '+(s.pending?s.pending.phase:'لا توجد عملية معلقة')+'\n'+s.history.map(h=>h.version+' — '+h.status+' — '+h.date).join('\n'),buttons:['التحقق من تحديث','استيراد حزمة محلية','اختيار القناة','إغلاق'],cancelId:3});
 if(result.response===0)return checkOnline(selectedChannel);
 if(result.response===2){
  const pick=await dialog.showMessageBox({title:'قناة التحديث',message:'اختر قناة لهذه الجلسة. القنوات التجريبية ليست للاستخدام الإنتاجي.',buttons:['مستقرة','اختبار','تطوير','إلغاء'],cancelId:3});
  if(pick.response<3)selectedChannel=online.CHANNELS[pick.response];
  return;
 }
 if(result.response!==1)return;
 const selected=await dialog.showOpenDialog({properties:['openFile'],filters:[{name:'MANDI Update',extensions:['mandiupdate']}]});
 if(!selected.canceled)await installMandiUpdate(selected.filePaths[0]);
};
async function installMandiUpdate(file){
 if(updating)return;
 updating=true;
 let stopped=false,liveAttempt=false;
 try{
 buildIdentity.assertCanUpdate(await currentIdentity());
 const info=updater.inspect(file,updater.readState(updateRoot,initialVersion).version);
 const confirm=await dialog.showMessageBox({type:'question',title:'تثبيت تحديث',message:'تحديث إلى '+info.m.version,detail:'احفظ جميع أعمالك أولاً. سيتم إغلاق المحرك واختبار نسخة معزولة من البيانات.',buttons:['تثبيت','إلغاء'],cancelId:1});
 if(confirm.response!==0)return;
 await updater.apply({file,root:updateRoot,initial:initialVersion,data:dataPath(),
 stop:async()=>{windowManager.cleanup();await stopBackend(backend);stopped=true;},
 preflight:async(dir)=>{
  const temp=await fs.promises.mkdtemp(path.join(updateRoot,'preflight-'));
  const started=Date.now();
  let child;
  try{
   const baseline=await updater.fingerprint(dataPath());
   const previous=updater.active(updateRoot,initialVersion,bundled);
   await accounting.copy(previous,dataPath(),path.join(temp,'data'));
   if(JSON.stringify(baseline)!==JSON.stringify(await updater.fingerprint(path.join(temp,'data'))))throw Error('Isolated copy integrity failed');
   await accounting.copy(previous,path.join(temp,'data'),path.join(temp,'before-data'));
   const before=await accounting.snapshot(previous,path.join(temp,'before-data'),path.join(temp,'before.json'));
   child=startBackend(await requirePort(15986),{application:dir,data:path.join(temp,'data')});
   await waitForPort(15986,child);
   await stopBackend(child);child=null;
   const semanticAfter=await accounting.snapshot(dir,path.join(temp,'data'),path.join(temp,'after.json'));
   compatibility.compare(before,semanticAfter);
   const after=await updater.fingerprint(path.join(temp,'data'));
   if(JSON.stringify(baseline)!==JSON.stringify(after))throw Error('Candidate changed isolated data; schema compatibility not proven');
   return {elapsedMs:Date.now()-started,unchangedCopy:true,baseline,accounting:before};
  }finally{if(child)await stopBackend(child);await fs.promises.rm(temp,{recursive:true,force:true});}
 },
 restart:async()=>{liveAttempt=true;lifecycle('relaunch-requested');app.relaunch();app.quit();}
 });
 }catch(err){
  dialog.showErrorBox('مركز التحديثات',err.message);
  if(stopped&&!liveAttempt){app.relaunch();app.quit();}
 }finally{updating=false;}
}

// Global variables
let backend, port = 0;
const windowManager = new WindowManager();

// Export windowManager globally for menu-builder
global.windowManager = windowManager;

// Export functions for menu-builder to use
global.getActiveWebContents = () => {
  const focusedWindow = BrowserWindow.getFocusedWindow();
  if (!focusedWindow) return null;
  
  const windowData = windowManager.windows.get(focusedWindow.id);
  if (!windowData || !windowData.activeTabId) return null;
  
  const activeTab = windowData.tabs.find(t => t.id === windowData.activeTabId);
  return activeTab ? activeTab.webContents : null;
};

global.getActiveTabId = () => {
  const focusedWindow = BrowserWindow.getFocusedWindow();
  if (!focusedWindow) return null;
  
  const windowData = windowManager.windows.get(focusedWindow.id);
  return windowData ? windowData.activeTabId : null;
};

global.createTab = (url) => {
  const focusedWindow = BrowserWindow.getFocusedWindow();
  if (!focusedWindow) return null;
  
  return windowManager.createTab(focusedWindow.id, url);
};

global.switchToTab = (tabId) => {
  const focusedWindow = BrowserWindow.getFocusedWindow();
  if (!focusedWindow) return;
  
  windowManager.switchToTab(focusedWindow.id, tabId);
};

// Helper function to execute window manager operations on focused window
const withFocusedWindow = (operation) => {
  const focusedWindow = BrowserWindow.getFocusedWindow();
  if (focusedWindow) {
    operation(focusedWindow.id);
  }
};

global.switchToNextTab = () => {
  withFocusedWindow(id => windowManager.switchToNextTab(id));
};

global.switchToPreviousTab = () => {
  withFocusedWindow(id => windowManager.switchToPreviousTab(id));
};

global.switchToTabByIndex = (index) => {
  withFocusedWindow(id => windowManager.switchToTabByIndex(id, index));
};

global.reopenLastClosedTab = () => {
  withFocusedWindow(id => windowManager.reopenLastClosedTab(id));
};

// Ensure only one instance of the app runs at a time
if (!app.requestSingleInstanceLock()) {
  lifecycle('singleton-rejected');
  app.quit();
} else {
  // Handle when user tries to open a second instance
  let bootReady=false;
  lifecycle('singleton-acquired');
  app.on('second-instance', () => {
    if(!bootReady||updating)return;
    const windows = BrowserWindow.getAllWindows();
    if (windows.length > 0) {
      // Focus the first window and add a new tab
      const firstWindow = windows[0];
      firstWindow.focus();
      const newTab = windowManager.createTab(firstWindow.id, `http://127.0.0.1:${port}`);
      if (newTab) {
        windowManager.switchToTab(firstWindow.id, newTab.id);
      }
    } else {
      // Create a new window
      const winState = state.load();
      windowManager.createWindow({
        url: `http://127.0.0.1:${port}`,
        state: winState
      });
    }
  });

  // Main app initialization
  app.whenReady().then(async () => {
    // Recover transaction only after obtaining the Electron single-instance lock.
    compatibility.validateRuntime(initialVersion,process.versions.electron);
    const recovered=await updater.recover(updateRoot,initialVersion,{exclusive:true});
    await online.recoverDownloads(downloadCache);
    const identity=await currentIdentity();
    const bootstrapResult=await bootstrap.prepare({root:updateRoot,data:dataPath(),bundled,initial:initialVersion,identity,resource:resolvePath('MandiBootstrap'),exclusive:true,
      approve:async m=>{
        const answer=await dialog.showMessageBox({type:'warning',title:'ترقية MANDI ERP التأسيسية',message:'ترحيل الإصدار '+m.from.version+' إلى '+m.to.version,detail:'سيتم التحقق من التوقيع والبصمات وفحص نسخ معزولة من البيانات. لن تستبدل البيانات المحاسبية أو تستعد بيانات قديمة. يجب أن تكون جميع عمليات المحاسبة مغلقة.',buttons:['التحقق والترحيل','إغلاق'],cancelId:1,defaultId:1});
        return answer.response===0;
      }});
    if(bootstrapResult.status==='declined'){app.quit();return;}
    if(bootstrapResult.status==='migrated')console.log('Bootstrap accounting proof committed; normal startup still required.');
    if(recovered.pending?.phase===updater.PHASE.RecoveryRequired){
      const choice=await dialog.showMessageBox({type:'warning',title:'استرداد MANDI ERP',message:'التحقق من إمكانية تشغيل الإصدار السابق دون استعادة البيانات القديمة',buttons:['فحص الاسترداد الآمن','إغلاق'],cancelId:1});
      if(choice.response!==0){app.quit();return;}
      await updater.recoverPrevious({root:updateRoot,initial:initialVersion,bundled,checkCurrent:async(dir)=>{
        const temp=await fs.promises.mkdtemp(path.join(updateRoot,'recovery-'));
        try{
          await accounting.copy(dir,dataPath(),path.join(temp,'data'));
          return await accounting.snapshot(dir,path.join(temp,'data'),path.join(temp,'recovery.json'));
        }finally{await fs.promises.rm(temp,{recursive:true,force:true});}
      }});
    }
    port = await requirePort(15986);
    windowManager.setPort(port);
    global.backendPort = port;
    
    // Load persisted UI settings and pass to window manager
    const winState = state.load();
    windowManager.setPersistedUISettings({
      isRTL: winState.isRTL,
      isDark: winState.isDark
    });
    
    // Set up the application menu
    const appMenu = createApplicationMenu(null, port);
    Menu.setApplicationMenu(appMenu);
    
    // Set up IPC handlers for print requests
    ipcMain.on('window-print-requested', async (event) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      if (!windowId) return;
      
      const windowData = windowManager.windows.get(windowId);
      if (!windowData) return;
      
      const requestingTab = windowData.tabs.find(tab => tab.webContents === event.sender);
      
      if (requestingTab && windowData.window) {
        try {
          const tabWrapper = {
            webContents: requestingTab.webContents,
            parent: windowData.window
          };
          const printPreview = new PrintPreview(tabWrapper);
          await printPreview.show();
        } catch (error) {
          console.error('Failed to open print preview:', error);
        }
      }
    });
    
    // Handle iframe print requests
    ipcMain.on('iframe-print-requested', async (event, iframeContent) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      if (!windowId) return;
      
      const windowData = windowManager.windows.get(windowId);
      if (!windowData) return;
      
      const requestingTab = windowData.tabs.find(tab => tab.webContents === event.sender);
      
      if (requestingTab && windowData.window) {
        try {
          const tabWrapper = {
            webContents: requestingTab.webContents,
            parent: windowData.window,
            iframeContent: iframeContent  // Pass iframe content
          };
          const printPreview = new PrintPreview(tabWrapper);
          await printPreview.show();
        } catch (error) {
          console.error('Failed to open print preview for iframe:', error);
        }
      }
    });
    
    // Set up IPC handler for printToPDF with HTML content
    ipcMain.handle('print-html-to-pdf', async (event, { html, options }) => {
      try {
        if (!html) {
          throw new Error('No HTML content provided');
        }
        
        // Create a hidden window to render the HTML content.
        // javascript:false prevents any <script> / inline handlers in the supplied HTML from executing.
        const hiddenWindow = new BrowserWindow({
          show: false,
          webPreferences: {
            offscreen: true,
            javascript: false
          }
        });
        
        // Load the HTML content
        await hiddenWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
        
        // Wait for content to be ready
        await new Promise(resolve => setTimeout(resolve, 100));
        
        // Default print options merged with provided options
        const printOptions = {
          marginsType: 0,
          pageSize: 'A4',
          printBackground: true,
          printSelectionOnly: false,
          landscape: false,
          preferCSSPageSize: true,
          ...options // Allow custom options to override defaults
        };
        
        // Generate PDF data
        const pdfData = await hiddenWindow.webContents.printToPDF(printOptions);
        
        // Clean up the hidden window
        hiddenWindow.destroy();
        
        return pdfData;
      } catch (error) {
        console.error('Failed to generate PDF from HTML:', error);
        throw error;
      }
    });

    // Set up IPC handler for opening links in new tabs
    ipcMain.on('open-link-in-new-window', (event, url) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      
      if (windowId) {
        // Create new tab in the same window (background tab)
        windowManager.createTab(windowId, url);
        windowManager.updateTabBar(windowId);
      } else {
        // Create a new window if we can't find the source
        const winState = state.load();
        windowManager.createWindow({
          url,
          state: winState
        });
      }
    });

    // Set up IPC handler for printToPDF
    ipcMain.handle('print-to-pdf', async (event, options) => {
      try {
        const windowId = windowManager.getWindowIdFromEvent(event);
        if (!windowId) {
          throw new Error('Could not find window for print request');
        }
        
        const windowData = windowManager.windows.get(windowId);
        if (!windowData) {
          throw new Error('Could not find window data');
        }
        
        const requestingTab = windowData.tabs.find(tab => tab.webContents === event.sender);
        if (!requestingTab || !requestingTab.webContents) {
          throw new Error('Could not find requesting tab');
        }
        
        // Default print options
        const printOptions = {
          marginsType: 0,
          pageSize: 'A4',
          printBackground: true,
          printSelectionOnly: false,
          landscape: false,
          preferCSSPageSize: true,
          ...options // Allow custom options to override defaults
        };
        
        // Generate PDF data
        const pdfData = await requestingTab.webContents.printToPDF(printOptions);
        return pdfData;
      } catch (error) {
        console.error('Failed to generate PDF:', error);
        throw error;
      }
    });
    
    // IPC handler for RTL status from pages
    ipcMain.on('page-rtl-status', (event, isRTL) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      if (windowId) {
        windowManager.updateTabRTLStatus(windowId, event.sender, isRTL);
        // Persist the RTL setting
        state.saveUISettings({ isRTL });
      }
    });
    
    // IPC handler for dark mode status from pages
    ipcMain.on('page-dark-mode-status', (event, isDark) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      if (windowId) {
        windowManager.updateTabDarkModeStatus(windowId, event.sender, isDark);
        // Persist the dark mode setting
        state.saveUISettings({ isDark });
      }
    });
    
    // IPC handlers for tab management
    ipcMain.on('tab-switch', (event, tabId) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      if (windowId) {
        windowManager.switchToTab(windowId, tabId);
      }
    });
    
    ipcMain.on('tab-close', (event, tabId) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      if (windowId) {
        windowManager.closeTab(windowId, tabId);
      }
    });
    
    ipcMain.on('tab-new', (event) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      if (windowId) {
        const newTab = windowManager.createTab(windowId, `http://127.0.0.1:${port}`);
        if (newTab) {
          windowManager.switchToTab(windowId, newTab.id);
        }
      }
    });
    
    // IPC handlers for navigation
    ipcMain.on('navigation-back', (event) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      if (windowId) {
        const windowData = windowManager.windows.get(windowId);
        if (windowData && windowData.activeTabId) {
          const activeTab = windowData.tabs.find(t => t.id === windowData.activeTabId);
          if (activeTab && activeTab.webContents.navigationHistory.canGoBack()) {
            activeTab.webContents.navigationHistory.goBack();
          }
        }
      }
    });
    
    ipcMain.on('navigation-forward', (event) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      if (windowId) {
        const windowData = windowManager.windows.get(windowId);
        if (windowData && windowData.activeTabId) {
          const activeTab = windowData.tabs.find(t => t.id === windowData.activeTabId);
          if (activeTab && activeTab.webContents.navigationHistory.canGoForward()) {
            activeTab.webContents.navigationHistory.goForward();
          }
        }
      }
    });
    
    ipcMain.on('navigation-refresh', (event) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      if (windowId) {
        const windowData = windowManager.windows.get(windowId);
        if (windowData && windowData.activeTabId) {
          const activeTab = windowData.tabs.find(t => t.id === windowData.activeTabId);
          if (activeTab) {
            activeTab.webContents.reload();
          }
        }
      }
    });
    
    // IPC handler for tab context menu
    ipcMain.on('tab-context-menu', (event, tabId) => {
      const windowId = windowManager.getWindowIdFromEvent(event);
      if (!windowId) return;
      
      const windowData = windowManager.windows.get(windowId);
      if (!windowData) return;
      
      const { Menu } = require('electron');
      
      // Check if we're in RTL mode by looking at the active tab
      const activeTab = windowData.tabs.find(t => t.id === windowData.activeTabId);
      const isRTL = activeTab ? (activeTab.isRTL || false) : false;
      
      // Build context menu items
      const menuItems = [];
      
      menuItems.push({
        label: 'Duplicate Tab',
          click: () => {
            windowManager.duplicateTab(windowId, tabId);
          }
        });
        
        menuItems.push({ type: 'separator' });
      
      // Close tab
      menuItems.push({
        label: 'Close Tab',
        click: () => {
          windowManager.closeTab(windowId, tabId);
        }
      });
      
      menuItems.push({
        label: 'Close Other Tabs',
          click: () => {
            const { tabs } = windowData;
            const tabsToClose = tabs.filter(t => t.id !== tabId);
            tabsToClose.forEach(t => {
              windowManager.closeTab(windowId, t.id);
            });
          }
        });
        
        menuItems.push({
          label: isRTL ? 'Close Tabs to the Left' : 'Close Tabs to the Right',
          click: () => {
            const { tabs } = windowData;
            const tabIndex = tabs.findIndex(t => t.id === tabId);
            if (tabIndex !== -1) {
              const tabsToClose = tabs.slice(tabIndex + 1);
              tabsToClose.forEach(t => {
                windowManager.closeTab(windowId, t.id);
              });
            }
          }
        });
      
      // Create and show the context menu
      if (menuItems.length > 0) {
        const contextMenu = Menu.buildFromTemplate(menuItems);
        contextMenu.popup();
      }
    });

    // Start the backend server
    const boot=await updater.beginActivation(updateRoot,initialVersion,bundled);
    // Pending activation must not expose an interactive accounting window until health gates pass.
    if(boot.pending){const pending=updater.readState(updateRoot,initialVersion).pending;
      if(!pending.preflight?.unchangedCopy||JSON.stringify(pending.preflight.baseline)!==JSON.stringify(await updater.fingerprint(dataPath())))throw Error('Live data changed since preflight; recovery required');}
    backend = startBackend(port,{application:boot.dir});
    lifecycle('backend-spawned',{backendPid:backend.pid,pending:boot.pending});

    // Monitor backend process for crashes/exits
    backend.on('exit', (code, signal) => {
      lifecycle('backend-exited',{code,signal});
      console.error('ManagerServer process exited unexpectedly');
      console.error(`Exit code: ${code}, Signal: ${signal}`);
    });

    backend.on('error', (err) => {
      console.error('ManagerServer process error:', err);
    });

    try {
      // Wait for backend server to be ready
      await waitForPort(port, backend);
      lifecycle('backend-http-ready',{backendPid:backend.pid});
      
      if(boot.pending){
        const hidden=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
        try{
          await Promise.race([hidden.loadURL('http://127.0.0.1:'+port+'/'),new Promise((_,reject)=>setTimeout(()=>reject(Error('Renderer startup timeout')),30000))]);
          const rendered=await hidden.webContents.executeJavaScript('document.readyState === "complete" && document.body && document.body.innerText.trim().length > 0');
          if(!rendered||backend.exitCode!==null)throw Error('Renderer or backend health check failed');
          const pending=updater.readState(updateRoot,initialVersion).pending;
          const unchanged=JSON.stringify(pending.preflight.baseline)===JSON.stringify(await updater.fingerprint(dataPath()));
          if(!unchanged)throw Error('Live data bytes changed; automatic downgrade blocked');
          await updater.commitActivation(updateRoot,initialVersion,{backend:true,renderer:true,database:true,method:'conservative-byte-equality; not a full accounting audit'});
          lifecycle('activation-committed',{version:updater.readState(updateRoot,initialVersion).version});
        }finally{lifecycle('health-window-destroy-start');hidden.destroy();lifecycle('health-window-destroy-end');}
      }
      // Create the first window (winState already loaded above)
      const firstWindow = windowManager.createWindow({
        url: `http://127.0.0.1:${port}`,
        state: winState
      });
      
      // Update menu with actual window reference
      const updatedMenu = createApplicationMenu(firstWindow, port);
      Menu.setApplicationMenu(updatedMenu);
      bootReady=true;
      lifecycle('user-window-created',{windowId:firstWindow.id});
      if(lifecycleFile){
        const wd=windowManager.windows.get(firstWindow.id);
        const wc=wd?.tabs.find(t=>t.id===wd.activeTabId)?.webContents;
        if(wc){
          const observe=async()=>{
            try{
              const ready=await wc.executeJavaScript('document.readyState === "complete" && !!document.body && document.body.innerText.trim().length > 0');
              if(ready&&firstWindow.isVisible()&&!firstWindow.isDestroyed()&&wc.getURL().startsWith('http://127.0.0.1:'+port+'/'))lifecycle('user-window-rendered',{windowId:firstWindow.id,backendPid:backend.pid});
            }catch(e){lifecycle('user-window-observation-error');}
          };
          wc.on('did-finish-load',observe);
          if(!wc.isLoadingMainFrame())void observe();
        }
      }
      if(!preview.enabled&&!process.argv.includes('--mandi-ci-probe'))setTimeout(()=>checkOnline('stable',true),15000).unref();
      if (process.argv.includes('--mandi-ci-probe') && process.env.MANDI_CI_PROBE_FILE) {
        fs.writeFileSync(process.env.MANDI_CI_PROBE_FILE,JSON.stringify({version:updater.readState(updateRoot,initialVersion).version,buildIdentity:await currentIdentity(),shellVersion:app.getVersion(),electronVersion:process.versions.electron,backendDir:boot.dir,dataPath:dataPath(),profile,port,windowCreated:!!firstWindow}));
        app.quit();
      }
      
    } catch (err) {
      if(boot.pending){updater.failActivation(updateRoot,initialVersion,err.message);await stopBackend(backend);dialog.showErrorBox('Recovery Required',err.message);app.quit();return;}
      // Show error if backend fails to start
      const winState = state.load();
      const errorWindow = windowManager.createWindow({
        url: `file://error.html?msg=${encodeURIComponent(err.message || 'Unknown error')}`,
        state: winState
      });
    }
  }).catch(async err=>{
    try{updater.failActivation(updateRoot,initialVersion,err.message);await stopBackend(backend);}catch(stopError){console.error(stopError);}
    dialog.showErrorBox('MANDI ERP — Recovery',err.message);app.quit();
  });

  // Preserve accounting data: request a graceful host shutdown and never kill a live writer.
  let quitting=false, stopped=false;
  app.on('before-quit',event=>{
    lifecycle('before-quit',{bootReady,updating,stopped});
    if(stopped)return;
    event.preventDefault();
    if(quitting)return;
    quitting=true;
    (async()=>{
      try {
        windowManager.cleanup();
        await stopBackend(backend);
        stopped=true;
        app.quit();
      } catch(err) {
        quitting=false;
        dialog.showErrorBox('MANDI ERP',err.message);
      }
    })();
  });
  
  // Quit app when all windows are closed (except on macOS)
  app.on('window-all-closed', () => {
    // The hidden activation-health window is destroyed before the first user window.
    // Do not quit during startup; explicit error/decline paths still quit normally.
    lifecycle('window-all-closed',{bootReady,updating,quitSuppressed:!bootReady});
    if (!bootReady) return;
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  // macOS: Re-create window when dock icon is clicked and no windows exist
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const winState = state.load();
      windowManager.createWindow({
        url: `http://127.0.0.1:${port}`,
        state: winState
      });
    }
  });
}