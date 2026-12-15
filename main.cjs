const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const { installBluetoothPairing } = require('./bluetooth-pairing.cjs');

let picker;
ipcMain.on('choose-sign', (event, id) => {
  if (!picker || event.sender !== picker.sender || (id && !picker.ids.has(id))) return;
  const { callback } = picker;
  picker = null;
  callback(id || '');
});

function createWindow() {
  const window = new BrowserWindow({
    width: 1160, height: 750, minWidth: 480, minHeight: 540,
    backgroundColor: '#f9f6f2',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), backgroundThrottling: false }
  });
  const contents = window.webContents;
  if (process.platform !== 'darwin') installBluetoothPairing(contents, ipcMain);
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    picker = { callback, sender: contents, ids: new Set(devices.map(item => item.deviceId)) };
    contents.send('sign-devices', devices);
  });
  window.on('closed', () => { picker = null; });
  window.loadFile(path.join(__dirname, 'dist/index.html'));
}
app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
