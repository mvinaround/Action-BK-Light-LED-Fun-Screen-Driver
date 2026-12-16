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

ipcMain.handle('dashboard-fuel', async (event, input) => {
  if (event.senderFrame !== event.sender.mainFrame) return {error:'Invalid request'};
  try {
    const url = new URL(input);
    if (url.origin !== 'https://techsane.co.uk' || url.pathname !== '/fuel/cheapest.php' ||
        !['fuel','north','south','east','west'].every(k => url.searchParams.get(k))) {
      return {error:'Use the generated cheapest.php URL'};
    }
    const res = await fetch(url, {redirect:'error',signal:AbortSignal.timeout(9000)});
    if (!res.ok) return {error:res.status === 404 ? 'No stations in this area' : 'Fuel HTTP '+res.status};
    return await res.json();
  } catch { return {error:'Check the TechSane feed URL and connection'}; }
});

ipcMain.on('open-fuel-maker', () => require('electron').shell.openExternal('https://techsane.co.uk/fuel/feed-maker.php'));
