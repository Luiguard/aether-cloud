const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getStatus: () => ipcRenderer.invoke('tunnel:status'),
  startLogin: () => ipcRenderer.invoke('tunnel:login'),
  startQuickTunnel: () => ipcRenderer.invoke('tunnel:quick'),
  startNamedTunnel: (domain) => ipcRenderer.invoke('tunnel:named', domain),
  stopTunnel: () => ipcRenderer.invoke('tunnel:stop'),
  getServerPort: () => ipcRenderer.invoke('server:port'),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
});
