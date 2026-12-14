const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('signPicker', {
  listen: callback => ipcRenderer.on('sign-devices', (_event, devices) => callback(devices)),
  choose: id => ipcRenderer.send('choose-sign', id)
});
