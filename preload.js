const { contextBridge, ipcRenderer } = require('electron');
const names = ['settings', 'set', 'sonos', 'ready', 'look', 'size', 'minimize', 'close', 'menu', 'confirm', 'skins', 'skin', 'addSkin', 'skinsFolder', 'checkUpdate', 'installUpdate'];
contextBridge.exposeInMainWorld('host', {
  ...Object.fromEntries(names.map(n => [n, (...a) => ipcRenderer.invoke(n, ...a)])),
  onState: fn => { ipcRenderer.on('state', (e, s) => fn(s)); },
  onUpdate: fn => { ipcRenderer.on('update', (e, u) => fn(u)); },
  onQueue: fn => { ipcRenderer.on('queue', (e, q) => fn(q)); },
});
