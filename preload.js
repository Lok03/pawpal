const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  getInfo: () => ipcRenderer.invoke('pet:get-info'),
  onInfo: (cb) => ipcRenderer.on('pet:info', (_e, info) => cb(info)),
  setCapture: (on) => ipcRenderer.send('pet:capture', on),
});
