const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  ready: () => ipcRenderer.send('pet:ready'),
  getInfo: () => ipcRenderer.invoke('pet:get-info'),
  getWindows: () => ipcRenderer.invoke('pet:get-windows'),
  onInfo: (cb) => ipcRenderer.on('pet:info', (_e, info) => cb(info)),
  onSettings: (cb) => ipcRenderer.on('pet:settings', (_e, s) => cb(s)),
  onWindows: (cb) => ipcRenderer.on('pet:windows', (_e, w) => cb(w)),
  explore:()=>ipcRenderer.send('pet:explore'),
  bond: () => ipcRenderer.send('pet:bond'),
  onTap: (cb) => ipcRenderer.on('pet:tap', () => cb()),
  setTyping: mode => ipcRenderer.send('pet:typing', mode),
  onUserIdle: (cb) => ipcRenderer.on('pet:user-idle', (_e, secs) => cb(secs)),
  onCommand: (cb) => ipcRenderer.on('pet:command', (_e, name, arg) => cb(name, arg)),
  onClouds: (cb) => ipcRenderer.on('pet:clouds', (_e, c) => cb(c)),
  openPanel: (name) => ipcRenderer.send('panel:open', name),
  setCapture: (on) => ipcRenderer.send('pet:capture', on),
  saveX: (x) => ipcRenderer.send('pet:save-x', x),
  openMenu: (ctx) => ipcRenderer.send('pet:menu', ctx),
  switchPet: (name) => ipcRenderer.send('pet:switch', name),
  crossTo: (x, y) => ipcRenderer.send('pet:cross', x, y),
  setQuiet: (on) => ipcRenderer.send('pet:quiet', on),
  setScale: (s) => ipcRenderer.send('pet:set-scale', s),
});

window.addEventListener('dragover',event=>event.preventDefault());
window.addEventListener('drop',event=>{
  event.preventDefault();
  const paths=Array.from(event.dataTransfer.files).slice(0,12).map(file=>require('electron').webUtils.getPathForFile(file)).filter(Boolean);
  if(paths.length)ipcRenderer.send('pocket:drop',paths);
});
