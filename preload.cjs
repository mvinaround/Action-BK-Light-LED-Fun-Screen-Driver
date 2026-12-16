const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('signPicker', {
  openMaker: () => ipcRenderer.send('open-fuel-maker'),
  fuel: url => ipcRenderer.invoke('dashboard-fuel', url),
  listen: callback => ipcRenderer.on('sign-devices', (_event, devices) => callback(devices)),
  choose: id => ipcRenderer.send('choose-sign', id),
  listenPairing: callback => ipcRenderer.on('sign-pairing', (_event, request) => callback(request)),
  respondPairing: response => ipcRenderer.send('sign-pairing-response', response),
  cancelPairing: () => ipcRenderer.send('sign-pairing-cancel')
});
