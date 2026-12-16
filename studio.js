import { streamFrames } from './live-stream.mjs';
import { dashboard } from './dashboard.js';
import { createColorControls, renderColors } from './color-rendering.js';
import './style.css';
import { WIDTH, HEIGHT, encodeMedia } from './media.js';
import { createSceneEditor } from './scene-editor.js';
import { debug, downloadFile } from './debug.js';
import { durationOf, gifFrameDelays } from './timeline.js';
import { connectSign, rankDiscoveredDevices, sendLiveFrame, playSlot, uploadMedia, uploadChunkSizes } from './bluetooth.js';

const byId = id => document.getElementById(id);
const preview = byId('preview').getContext('2d');
const picker = byId('picker');
const play = byId('play');
const send = byId('send');
const connect = byId('connect');
let animation;
let shaderScrubPreview;
let playing = false;
let start = 0;
let link;
let connecting = false;
let lastSign, setupController;
const reconnect = byId('reconnect');
let sending = false;
let streaming = false;
let exporting = false;
let preparedUpload;

const fpsChoice = () => Number(byId('fps').value) || undefined;
const compatibilityUpload = () => byId('upload-timing').value === 'compatibility';
const liveRate = () => Math.min(4, fpsChoice() || 4);
const averageRate = (count, duration) => (count * 1000 / duration).toFixed(1);
const colorControls = createColorControls(() => {
  if (animation) applyAnimation(animation.source, false);
});
const board = dashboard(updateControls);
const sceneEditor = createSceneEditor(
  refresh,
  () => {
    try {
      const first = sceneEditor.animation(Number(byId('speed').value), fpsChoice() || 12, true);
      shaderScrubPreview = renderColors({ ...first, thumbnail: first.frames[0].rgba }, colorControls.read()).thumbnail;
      playing = false;
      updateControls();
    } catch (error) {
      debug(error.message || 'Shader frame preview failed.', 'error');
    }
  },
  {
    read: () => ({ speed: Number(byId('speed').value), fps: byId('fps').value, color: colorControls.read() }),
    restore(output) {
      if (!output) return;
      byId('speed').value = Number.isFinite(output.speed) ? output.speed : 5;
      const available = [...byId('fps').options].some(option => option.value === output.fps);
      byId('fps').value = available ? output.fps : 'source';
      colorControls.restore(output.color);
    }
  }
);

function status(message, error = false) {
  byId('status').textContent = message;
  if (!message.startsWith('Uploading…')) debug(message, error ? 'error' : 'info');
  byId('indicator').className = error ? 'error' : link ? 'connected' : '';
}

const byteFormat = new Intl.NumberFormat();
function beginTransfer(countLabel, detailLabel, rate) {
  const started = performance.now();
  let lastRender = -Infinity;
  byId('transfer-count-label').textContent = countLabel;
  byId('transfer-detail-label').textContent = detailLabel;
  byId('transfer-count').textContent = '0';
  byId('transfer-detail').textContent = '—';
  byId('transfer-elapsed').textContent = '0.0 s';
  byId('transfer-rate-field').hidden = !rate;
  byId('transfer-rate').textContent = '—';
  byId('transfer-data').hidden = false;

  return (count, detail, immediate = false) => {
    const now = performance.now();
    const seconds = (now - started) / 1000;
    if (!immediate && now - lastRender < 100) return;
    lastRender = now;
    byId('transfer-count').textContent = count;
    byId('transfer-detail').textContent = typeof detail === 'function' ? detail(seconds) : detail;
    byId('transfer-elapsed').textContent = `${seconds.toFixed(1)} s`;
    if (rate) byId('transfer-rate').textContent = rate(seconds);
  };
}

function showUploadProgress(phase, written, total, failed = false) {
  const meter = byId('upload-meter');
  const label = byId('upload-phase');
  byId('upload-progress').hidden = false;
  if (label.textContent !== phase) label.textContent = phase;
  label.toggleAttribute('data-error', failed);
  if (!total) {
    meter.removeAttribute('value');
    byId('upload-percent').textContent = '';
    if (failed) meter.value = 0;
  } else {
    meter.value = written / total;
    byId('upload-percent').textContent = `${Math.floor(meter.value * 100)}% sent`;
  }
}

function updateControls() {
  connect.textContent = link ? 'Disconnect' : setupController ? 'Cancel connection' : connecting ? 'Connecting…' : 'Connect sign';
  connect.disabled = (connecting && !setupController) || sending;
  reconnect.hidden = !lastSign || !!link || connecting || sending || streaming;
  play.textContent = playing ? 'Ⅱ  Pause' : '▶  Play';
  play.disabled = Boolean(shaderScrubPreview) || !animation || animation.frames.length < 2;
  send.textContent = streaming ? '■  Stop streaming' : sending ? 'Sending…' : '↑  Send to sign';
  send.disabled = !link || sending || (!streaming && Boolean(shaderScrubPreview)) || (!streaming && !animation);
  byId('play-slot').disabled = !link || sending || streaming;
  byId('save-slot').disabled = byId('slot-number').disabled = sending || streaming;
  byId('switch-mode').disabled = sending || streaming || exporting;
  play.hidden = board.active;
  if (board.active) {
    byId('export').hidden = true;
    send.disabled = !link || sending;
    send.textContent = streaming ? 'Stop dashboard' : 'Start dashboard';
    byId('output-info').textContent = streaming ? 'Live on sign · keep this app open' : 'Live preview · connect and start to send';
    return;
  }
  const live = byId('delivery').value === 'live';
  byId('delivery').disabled = sending || streaming;
  byId('upload-timing').disabled = byId('upload-transport').disabled = sending;
  byId('upload-timing-field').hidden = live;
  const deliveryRate = byId('delivery-rate');
  deliveryRate.textContent = '';
  if (animation?.frames.length > 1) {
    if (live) {
      deliveryRate.textContent = `Live Bluetooth target: up to ${liveRate()} fps. The status bar shows the measured send rate.`;
    } else {
      const delays = gifFrameDelays(animation.frames, compatibilityUpload());
      const duration = delays.reduce((total, delay) => total + delay, 0);
      deliveryRate.textContent = `Upload GIF: ${averageRate(delays.length, duration)} fps · ${(duration / 1000).toFixed(2)} s. Panel playback may vary.`;
    }
  }
  byId('export').hidden = !animation;
  byId('export').textContent = animation?.frames.length === 1 ? 'Export PNG' : 'Export GIF';
  byId('export').disabled = exporting || Boolean(shaderScrubPreview);
  if (animation) {
    const { frames, duration } = animation;
    const rate = averageRate(frames.length, duration);
    byId('output-info').textContent = frames.length === 1 ? '64 × 16 still image' :
      `64 × 16 · ${frames.length} frames · ${(duration / 1000).toFixed(2)} s · ${rate} fps average`;
  } else {
    byId('output-info').textContent = '';
  }
}

function draw(rgba) {
  preview.fillStyle = '#141615';
  preview.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    const red = rgba?.[4 * i] || 0;
    const green = rgba?.[4 * i + 1] || 0;
    const blue = rgba?.[4 * i + 2] || 0;
    const x = (i % WIDTH) * 16 + 8;
    const y = Math.floor(i / WIDTH) * 16 + 8;
    preview.fillStyle = red || green || blue ? `rgb(${red},${green},${blue})` : '#353836';
    preview.beginPath();
    preview.arc(x, y, 5.4, 0, 2 * Math.PI);
    preview.fill();
  }
}

function frameAt(source, elapsed) {
  let remaining = elapsed % source.duration;
  for (const frame of source.frames) {
    if (remaining < frame.delay) return frame.rgba;
    remaining -= frame.delay;
  }
  return source.thumbnail;
}

let lastFrame;
function repaint(time) {
  const rgba = board.active ? board.frame() : shaderScrubPreview ?? (animation && (playing ? frameAt(animation, Math.max(0, time - start)) : animation.thumbnail));
  if (lastFrame !== rgba) {
    lastFrame = rgba;
    draw(rgba);
  }
  requestAnimationFrame(repaint);
}

function applyAnimation(next, restart = true) {
  next.thumbnail ??= next.frames[0].rgba;
  next.duration = durationOf(next.frames);
  animation = { ...renderColors(next, colorControls.read()), source: next };
  if (restart) start = performance.now();
}

function refresh() {
  shaderScrubPreview = undefined;
  const speed = Number(byId('speed').value);
  byId('speed-value').value = speed;
  try {
    applyAnimation(sceneEditor.animation(speed, fpsChoice() || 12));
  } catch (error) {
    animation = undefined;
    debug(error.message || 'Preparing preview failed.', 'error');
  }
  updateControls();
}

const transportPreference = 'pixel-sign-upload-transport';
const transportControl = byId('upload-transport');
try {
  const saved = localStorage.getItem(transportPreference);
  if (Object.hasOwn(uploadChunkSizes, saved)) transportControl.value = saved;
} catch {}
transportControl.onchange = () => {
  try { localStorage.setItem(transportPreference, transportControl.value); } catch {}
};

byId('delivery').onchange = byId('upload-timing').onchange = updateControls;
byId('fps').onchange = refresh;
byId('speed').oninput = () => { byId('speed-value').value = byId('speed').value; };
byId('speed').onchange = refresh;
play.onclick = () => {
  playing = !playing;
  start = performance.now();
  updateControls();
};

byId('export').onclick = async () => {
  if (!animation || exporting) return;
  exporting = true;
  const source = animation;
  updateControls();
  try {
    const { bytes, animated } = await encodeMedia(source.frames);
    const extension = animated ? 'gif' : 'png';
    downloadFile(bytes, `image/${extension}`, `pixel-sign.${extension}`);
    debug(`Exported ${extension.toUpperCase()} with ${source.frames.length} frame(s) (${bytes.length} bytes).`);
  } catch (error) {
    status(error.message || 'Export failed.', true);
  } finally {
    exporting = false;
    updateControls();
  }
};

let seenDevices = 0;
let pairingRequest;
const pairingDialog = byId('pairing');
window.signPicker?.listenPairing(request => {
  if (pairingDialog.open) pairingDialog.close();
  pairingRequest = request;
  if (!request) return;
  debug(`Bluetooth pairing requested (${request.kind}).`);
  const needsPin = request.kind === 'providePin';
  byId('pairing-pin-field').hidden = !needsPin;
  byId('pairing-pin').required = needsPin;
  byId('pairing-pin').value = '';
  byId('pairing-message').textContent = needsPin
    ? 'Enter the PIN supplied with your sign.'
    : request.kind === 'confirmPin'
      ? `Confirm that the sign displays the code ${request.pin}. Cancel if it does not match.`
      : 'Windows needs your confirmation to pair with the sign you selected.';
  pairingDialog.showModal();
  if (needsPin) byId('pairing-pin').focus();
});
function finishPairing(confirmed) {
  if (!pairingRequest) return;
  window.signPicker.respondPairing({ id: pairingRequest.id, confirmed, pin: byId('pairing-pin').value });
  pairingRequest = undefined;
  pairingDialog.close();
}
byId('pairing-form').onsubmit = event => { event.preventDefault(); finishPairing(true); };
byId('pairing-cancel').onclick = () => finishPairing(false);
pairingDialog.oncancel = event => { event.preventDefault(); finishPairing(false); };
let pickerOutcome;
window.signPicker?.listen(devices => {
  if (devices.length !== seenDevices) debug(`Bluetooth scan lists ${devices.length} device(s).`);
  seenDevices = devices.length;
  const list = byId('devices');
  const focusedId = document.activeElement?.dataset?.device;
  list.replaceChildren(...rankDiscoveredDevices(devices).map(device => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.dataset.device = device.deviceId;
    const name = document.createElement('span');
    name.textContent = device.label;
    button.append(name);
    if (device.led) {
      button.classList.add('led-device');
      const badge = document.createElement('span');
      badge.className = 'led-device-badge';
      badge.textContent = 'Likely LED';
      button.append(badge);
    }
    button.onclick = () => {
      pickerOutcome = 'selected';
      picker.close();
      window.signPicker.choose(device.deviceId);
    };
    item.append(button);
    if (focusedId === device.deviceId) queueMicrotask(() => button.focus());
    return item;
  }));
  byId('scanning').hidden = devices.length > 0;
});
function cancelPicker(reason = 'cancelled') {
  pickerOutcome = reason;
  picker.close();
  window.signPicker?.choose('');
}
picker.oncancel = event => { event.preventDefault(); cancelPicker(); };
byId('cancel').onclick = () => cancelPicker();

reconnect.onclick = () => startConnection(lastSign);
connect.onclick = () => {
  if (setupController) return setupController.abort();
  return startConnection();
};
async function startConnection(previous) {
  if (connecting || sending) return;
  if (link) {
    streaming = false;
    link.device.gatt.disconnect();
    return;
  }
  connecting = true;
  seenDevices = 0;
  pickerOutcome = undefined;
  updateControls();
  const scan = !previous && window.signPicker;
  const controller = new AbortController();
  status(previous ? 'Reconnecting…' : 'Looking for the sign…');
  const scanTimeout = scan && setTimeout(() => cancelPicker('timeout'), 40_000);
  if (scan) {
    byId('devices').replaceChildren();
    byId('scanning').textContent = 'Looking for nearby Bluetooth devices…';
    byId('scanning').hidden = false;
    picker.showModal();
  }
  const scanHint = scan && setTimeout(() => {
    if (picker.open && !seenDevices) {
      byId('scanning').textContent = 'No devices yet. Turn on the sign, close the phone app, and keep the sign close to this computer.';
    }
  }, 8000);
  try {
    link = await connectSign(() => {
      streaming = false;
      link = undefined;
      status(sending ? 'Sign disconnected during transfer. Reconnect before sending again.' : 'Disconnected', sending);
      updateControls();
    }, device => {
      lastSign = device;
      setupController = controller;
      clearTimeout(scanTimeout);
      updateControls();
    }, stage => status(stage + '…'), previous, controller.signal);
    status('Connected to sign');
    debug(`Panel service opened. Write with response: ${link.writer.properties.write}. Write without response: ${link.writer.properties.writeWithoutResponse}.`);
  } catch (error) {
    if (controller.signal.aborted) return status('Connection cancelled');
    debug(`Bluetooth request failed (${error.cause?.name || error.name}): ${error.cause?.message || error.message}`, 'error');
    if (pickerOutcome === 'cancelled') status('Connection cancelled');
    else if (pickerOutcome === 'timeout') {
      status(seenDevices ? 'Scan timed out before a device was selected.' :
        'No Bluetooth devices found. Check Bluetooth permissions and power-cycle the sign, then retry.', true);
    } else if (error.name === 'NotFoundError') {
      status('Bluetooth discovery stopped. Check that Bluetooth is on and Pixel Sign Studio has Bluetooth permission.', true);
    } else if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      status('Bluetooth access was blocked. Check the app’s Bluetooth permission in system settings.', true);
    } else status(error.message || 'Could not connect to the sign.', true);
  } finally {
    clearTimeout(scanTimeout);
    clearTimeout(scanHint);
    if (picker.open) picker.close();
    setupController = undefined;
    connecting = false;
    updateControls();
  }
};

function selectedSlot() {
  const input = byId('slot-number');
  if (!input.value || !input.reportValidity()) {
    status('Enter a whole slot number from 1 to 255.', true);
    return null;
  }
  return input.valueAsNumber;
}

byId('play-slot').onclick = async () => {
  if (!link || streaming || sending) return;
  const slot = selectedSlot();
  if (!slot) return;
  sending = true;
  byId('upload-progress').hidden = byId('transfer-data').hidden = true;
  updateControls();
  status('Requesting slot ' + slot + '…');
  try {
    await playSlot(link, slot);
    status('Playback request acknowledged for slot ' + slot + '. Check the sign.');
  } catch (error) {
    status(error.message, true);
  } finally {
    sending = false;
    updateControls();
  }
};

send.onclick = async () => {
  if (streaming) {
    streaming = false;
    sending = true;
    updateControls();
    return;
  }
  if (!link || (!board.active && !animation) || sending) return;
  const save = !board.active && byId('delivery').value === 'upload' && byId('save-slot').checked;
  const slot = save ? selectedSlot() : 0;
  if (save && (!slot || !window.confirm('Save to device slot ' + slot + '? This may overwrite its stored program.'))) return;
  const source = animation;
  const destination = link;
  let finishTransfer = () => {};
  let uploadFailed = false;

  try {
    if (board.active || byId('delivery').value === 'live') {
      byId('upload-progress').hidden = true;
      streaming = true;
      const began = performance.now();
      const updateTransfer = beginTransfer('Frames sent', 'Average');
      let framesSent = 0;
      const showFrames = (immediate = false) => updateTransfer(
        byteFormat.format(framesSent),
        seconds => `${(seconds ? framesSent / seconds : 0).toFixed(1)} fps`,
        immediate
      );
      finishTransfer = () => showFrames(true);
      const cadence = board.active ? 250 : 1000 / liveRate();
      debug(`Live stream rate limit: ${(1000 / cadence).toFixed(0)} fps.`);
      status('Streaming live at up to ' + (1000 / cadence).toFixed(0) + ' fps. Keep the app open.');
      updateControls();
      await streamFrames({
        cadence,
        active: () => streaming && link === destination,
        gap: ms => debug('Live frame gap: ' + ms + ' ms.'),
        async write(time) {
          const rgba = board.active ? board.frame() : frameAt(source, time - began);
          await sendLiveFrame(destination, rgba);
          framesSent++;
          showFrames();
        }
      });
      if (link === destination) status('Live stream stopped');
    } else {
      sending = true;
      updateControls();
      status('Preparing upload…');
      let written = 0, total = 0, confirmed = 0, windows = 0;
      let uploadConfirmed = false;
      let lastProgressUpdate = -Infinity;
      showUploadProgress('Preparing upload…', 0, 0);
      const updateTransfer = beginTransfer('BLE bytes', 'Windows acknowledged', seconds =>
        written ? `${(written / Math.max(.001, seconds) / 1024).toFixed(1)} KiB/s` : '—'
      );
      const showUpload = (immediate = false) => updateTransfer(
        total ? `${byteFormat.format(written)} / ${byteFormat.format(total)}` : '0',
        windows ? `${confirmed} / ${windows}` : '—',
        immediate
      );
      function renderUploadProgress(immediate = false) {
        const now = performance.now();
        if (!immediate && now - lastProgressUpdate < 100) return;
        lastProgressUpdate = now;
        const phase = uploadFailed ? 'Upload failed' : uploadConfirmed ? 'Upload confirmed'
          : !total ? 'Preparing upload…' : written === total ? 'Waiting for sign confirmation…' : 'Uploading to sign…';
        showUploadProgress(phase, written, total, uploadFailed);
      }
      finishTransfer = () => {
        showUpload(true);
        renderUploadProgress(true);
      };
      const compatibility = compatibilityUpload();
      if (preparedUpload?.frames === source.frames && preparedUpload.compatibility === compatibility) {
        debug('Reusing the encoded upload.');
      } else {
        const payload = await encodeMedia(source.frames, { forPanel: true, compatibility });
        preparedUpload = { frames: source.frames, compatibility, payload };
      }
      const { bytes, animated, duration } = preparedUpload.payload;
      const transport = transportControl.value;
      const timing = animated ? ` · ${source.frames.length} frames · ${averageRate(source.frames.length, duration)} fps encoded` : '';
      debug(`Sending ${animated ? 'GIF with shared palette' : 'PNG'} · 64 × 16 · ${bytes.length} bytes${timing} · up to ${uploadChunkSizes[transport]} bytes per write.`);
      await uploadMedia(destination, bytes, animated, {
        transport, slot,
        progress(done, count) {
          confirmed = done;
          windows = count;
          showUpload(true);
          status(done === count ? 'Waiting for the sign to confirm…' : 'Uploading…');
        },
        trace: message => debug(message),
        onWrite(sent, size) {
          written = sent;
          total = size;
          showUpload();
          renderUploadProgress(written === 0 || written === total);
        }
      });
      uploadConfirmed = true;
      status(`Upload confirmed by the sign${slot ? ' · slot ' + slot + ' requested' : ''}${timing}${animated && duration > source.duration + 10 ? ' · slowed for the panel' : ''}`);
    }
  } catch (error) {
    uploadFailed = true;
    const message = error.message || 'Bluetooth transfer failed.';
    if (!board.active && byId('delivery').value === 'upload' && transportControl.value !== 'compatible' && destination.failed) {
      transportControl.value = 'compatible';
      transportControl.onchange();
      status(`${message} Switched to Compatible upload speed. Reconnect and send again.`, true);
    } else status(message, true);
  } finally {
    finishTransfer();
    streaming = sending = false;
    updateControls();
  }
};

refresh();
requestAnimationFrame(repaint);
