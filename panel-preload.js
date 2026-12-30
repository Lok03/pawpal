// Bridge for the settings / notes / find-files windows.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('panel', {
  get: () => ipcRenderer.invoke('panel:get'),
  set: (key, value) => ipcRenderer.invoke('panel:set', key, value),
  onState: (cb) => ipcRenderer.on('panel:state', (_e, s) => cb(s)),
  testSound: () => ipcRenderer.invoke('panel:test-sound'),
  addAlarm: (text) => ipcRenderer.invoke('notes:add-alarm', text),
  addAlarmIn: (minutes, text) => ipcRenderer.invoke('notes:add-alarm-in', minutes, text),
  removeAlarm: (id) => ipcRenderer.invoke('notes:remove-alarm', id),
  addTodo: (text) => ipcRenderer.invoke('notes:add-todo', text),
  toggleTodo: (id, field) => ipcRenderer.invoke('notes:toggle-todo', id, field),
  removeTodo: (id) => ipcRenderer.invoke('notes:remove-todo', id),
  focus: (minutes, label) => ipcRenderer.invoke('notes:focus', minutes, label),
  search: (q) => ipcRenderer.invoke('finder:search', q),
  recent: () => ipcRenderer.invoke('finder:recent'),
  open: (p) => ipcRenderer.invoke('finder:open', p),
  reveal: (p) => ipcRenderer.invoke('finder:reveal', p),
  copy: (p) => ipcRenderer.invoke('finder:copy', p),
});
