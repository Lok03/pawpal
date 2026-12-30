// Bridge for the settings / notes / find-files windows.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('panel', {
  pocket:(action,arg)=>ipcRenderer.invoke('pocket:action',action,arg),
  onFiles:cb=>ipcRenderer.on('pocket:files',(_e,files)=>cb(files)),
  get: () => ipcRenderer.invoke('panel:get'),
  set: (key, value) => ipcRenderer.invoke('panel:set', key, value),
  onState: (cb) => ipcRenderer.on('panel:state', (_e, s) => cb(s)),
  testSound: () => ipcRenderer.invoke('panel:test-sound'),
  calendar: (action, input) => ipcRenderer.invoke('calendar:change', action, input),
  openCalendar: () => ipcRenderer.send('panel:open','calendar'),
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

window.addEventListener('dragover',event=>event.preventDefault());
window.addEventListener('drop',event=>{
  event.preventDefault();
  const paths=Array.from(event.dataTransfer.files).slice(0,12).map(file=>require('electron').webUtils.getPathForFile(file)).filter(Boolean);
  if(paths.length)ipcRenderer.send('pocket:drop',paths);
});

let corrections=[];
window.addEventListener('keydown',event=>{
  if(event.key!=='Backspace' || !['INPUT','TEXTAREA'].includes(event.target.tagName) || event.target.type==='password')return;
  corrections=corrections.filter(t=>performance.now()-t<1000);
  corrections.push(performance.now());
  if(corrections.length>=4){ipcRenderer.send('pet:correction');corrections=[];}
});
