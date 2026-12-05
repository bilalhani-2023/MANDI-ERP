// backend-manager.js - Backend server management utilities
const { spawn } = require('child_process');
const net = require('net');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { app } = require('electron');
const { loadConfig } = require('./config-manager');
const preview=require('./mandi-preview');

/**
 * Helper function to resolve paths differently for development vs packaged app
 * In development: uses app directory, In production: uses resources directory
 * @param {...string} p - Path segments to join
 * @returns {string} Resolved path
 */
function resolvePath(...p) {
  return app.isPackaged 
    ? path.join(process.resourcesPath, ...p) 
    : path.join(app.getAppPath(), ...p);
}

/**
 * Waits for a TCP port to become available (backend server to start)
 * @param {number} port - Port number to check
 * @returns {Promise} Resolves when port is available
 */
async function waitForPort(port, child) {
  for (let i=0; i<120; i++) {
    if (child && (child.exitCode !== null || child.signalCode !== null || child.mandiSpawnError)) throw new Error('MANDI backend exited before readiness');
    const ok = await new Promise(resolve => {
      const req = http.get({hostname:'127.0.0.1',port,path:'/',timeout:1500}, response => {
        response.resume();
        resolve(response.statusCode >= 200 && response.statusCode < 400);
      });
      req.on('error',()=>resolve(false)); req.on('timeout',()=>{req.destroy();resolve(false);});
    });
    if(ok && (!child || child.exitCode === null)) return;
    await new Promise(r=>setTimeout(r,500));
  }
  throw new Error('MANDI backend startup timeout');
}

/**
 * Finds a free port in the dynamic range (49152-65535)
 * @returns {Promise<number>} Resolves with a free port number
 */
function findFreePort() {
  return new Promise((resolve) => {
    const checkPort = () => {
      const port = Math.floor(Math.random() * (65535 - 49152 + 1)) + 49152;
      const server = net.createServer();
      
      server.once('error', () => {
        checkPort();
      });
      
      server.once('listening', () => {
        server.close(() => {
          resolve(port);
        });
      });
      
      server.listen(port, '127.0.0.1');
    };
    
    checkPort();
  });
}

/**
 * Tries to use the preferred port, falls back to random port if unavailable
 * @param {number} preferredPort - The preferred port number to try first
 * @returns {Promise<number>} Resolves with the selected port number
 */
function findPortWithPreference(preferredPort) {
  return new Promise((resolve) => {
    const server = net.createServer();
    
    server.once('error', async () => {
      const fallbackPort = await findFreePort();
      resolve(fallbackPort);
    });
    
    server.once('listening', () => {
      server.close(() => {
        resolve(preferredPort);
      });
    });
    
    server.listen(preferredPort, '127.0.0.1');
  });
}

/**
 * Starts the backend server process
 * @param {number} port - Port number for the server
 * @returns {ChildProcess} The spawned backend process
 */
function defaultDataPath() {
  return path.join(process.env.LOCALAPPDATA || app.getPath('appData'),'MANDI ERP Data','Data');
}
function dataPath() {
  if(preview.enabled)return preview.data();
  const configured=loadConfig().dataPath;
  const data=path.resolve(configured || defaultDataPath());
  const forbidden=[path.join(app.getPath('documents'),'Manager.io'),path.join(process.env.LOCALAPPDATA || app.getPath('appData'),'Manager'),path.dirname(process.execPath)];
  const folded=data.toLowerCase();
  for(const root of forbidden) {
    const r=path.resolve(root).toLowerCase();
    if(folded===r||folded.startsWith(r+path.sep)) throw new Error('Refusing Manager.io or application installation data folder. Choose a separate MANDI data folder.');
  }
  return data;
}
async function requirePort(port) {
  await new Promise((resolve,reject)=>{
    const server=net.createServer();
    server.once('error',()=>reject(new Error('MANDI port 15986 is occupied. No data was opened.')));
    server.listen(port,'127.0.0.1',()=>server.close(resolve));
  });
  return port;
}
function startBackend(port, options={}) {
  const exe=process.platform==='win32'?'ManagerServer.exe':'ManagerServer';
  const dir=options.application || resolvePath('ManagerServer');
  const data=options.data || dataPath();
  fs.mkdirSync(data,{recursive:true});
  const child=spawn(path.join(dir,exe),[`--urls=http://127.0.0.1:${port}`,'--edition=desktop',`--path=${data}`],{
    cwd:dir,stdio:['pipe','ignore','ignore'],windowsHide:true,
    env:{...process.env,MANDI_MANAGED_BACKEND:'1',MANDI_DEV_MODE:'0'}
  });
  child.once('error',err=>{child.mandiSpawnError=err;});
  child.stdin.on('error',()=>{});
  return child;
}
async function stopBackend(child) {
  if(!child || child.exitCode!==null || child.signalCode!==null || child.mandiSpawnError) return;
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{child.off('exit',onExit);reject(new Error('Backend did not stop safely; no files may be replaced'));},45000);
    function onExit(){clearTimeout(timer);resolve();}
    child.once('exit',onExit);
    child.stdin.end('shutdown\n');
  });
}

module.exports = {
  resolvePath,
  waitForPort,
  findFreePort,
  findPortWithPreference,
  startBackend, stopBackend, requirePort, dataPath, defaultDataPath
};