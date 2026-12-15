// Windows/Linux pairing is application-owned; macOS supplies its own prompts.
function installBluetoothPairing(contents, ipcMain) {
  const session = contents.session;
  let pending;
  let nextId = 0;
  const finish = (response = { confirmed: false }) => {
    if (!pending) return;
    const { callback, timer } = pending;
    pending = undefined;
    clearTimeout(timer);
    callback(response);
    if (!contents.isDestroyed()) contents.send('sign-pairing', null);
  };
  const respond = (event, response) => {
    if (event.sender !== contents || !pending || response?.id !== pending.id) return;
    const pin = typeof response.pin === 'string' ? response.pin.trim() : '';
    const confirmed = response.confirmed === true && (pending.kind !== 'providePin' || pin.length > 0);
    finish({ confirmed, ...(confirmed && pending.kind === 'providePin' ? { pin } : {}) });
  };
  const cancel = event => { if (event.sender === contents) finish(); };
  session.setBluetoothPairingHandler((details, callback) => {
    if (contents.isDestroyed() || !details.frame || details.frame !== contents.mainFrame ||
        !['confirm', 'confirmPin', 'providePin'].includes(details.pairingKind)) {
      callback({ confirmed: false });
      return;
    }
    finish();
    const id = ++nextId;
    pending = { id, kind: details.pairingKind, callback, timer: setTimeout(() => finish(), 55_000) };
    contents.send('sign-pairing', { id, kind: details.pairingKind, pin: details.pin });
  });
  ipcMain.on('sign-pairing-response', respond);
  ipcMain.on('sign-pairing-cancel', cancel);
  contents.on('did-start-navigation', (_event, _url, _inPlace, isMainFrame) => {
    if (isMainFrame) finish();
  });
  contents.once('destroyed', () => {
    finish();
    ipcMain.removeListener('sign-pairing-response', respond);
    ipcMain.removeListener('sign-pairing-cancel', cancel);
    session.setBluetoothPairingHandler(null);
  });
}

module.exports = { installBluetoothPairing };
