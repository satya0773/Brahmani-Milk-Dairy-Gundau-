const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dairyDesktop', {
  isElectron: true,
  minimize: () => ipcRenderer.send('dairy:minimize'),
  toggleMaximize: () => ipcRenderer.send('dairy:toggle-maximize'),
  closeApp: () => ipcRenderer.send('dairy:close'),
  printPage: () => ipcRenderer.send('dairy:print'),
  platform: process.platform,
});
