const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  getInfo: () => ipcRenderer.invoke('pet:get-info'),
  onInfo: (cb) => ipcRenderer.on('pet:info', (_e, info) => cb(info)),
});
