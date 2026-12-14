const dialog = document.getElementById('debug-dialog');
const log = document.getElementById('debug-log');
const entries = [];

export function downloadFile(bytes, type, filename) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

export function debug(message, level = 'info') {
  entries.push(`${new Date().toISOString()}  ${level.toUpperCase()}  ${message}`);
  if (entries.length > 300) entries.shift();
  if (dialog.open) render();
}

function render() {
  const following = log.scrollHeight - log.clientHeight - log.scrollTop < 24;
  log.textContent = entries.join('\n') || 'No messages recorded.';
  if (following) log.scrollTop = log.scrollHeight;
}

document.getElementById('show-debug').onclick = () => {
  dialog.showModal();
  render();
  log.scrollTop = log.scrollHeight;
};
document.getElementById('close-debug').onclick = () => dialog.close();
document.getElementById('clear-debug').onclick = () => { entries.length = 0; render(); };
document.getElementById('download-debug').onclick = () => downloadFile(entries.join('\n') + '\n', 'text/plain', 'pixel-sign-debug.txt');
window.addEventListener('error', event => debug(event.message || 'Unhandled application error', 'error'));
window.addEventListener('unhandledrejection', event => debug(event.reason?.message || String(event.reason), 'error'));
debug('Pixel Sign Studio started.');
