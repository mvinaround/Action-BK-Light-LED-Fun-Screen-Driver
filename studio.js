import { createColorControls, renderColors } from './color-rendering.js';
import './style.css';
import { WIDTH, HEIGHT, textAnimation, presetAnimation, importMedia, encodeMedia } from './media.js';
import { createSceneEditor } from './scene-editor.js';
import { effects, effectAnimation } from './scene-render.js';
import { text3dAnimation } from './text3d.js';
import { debug, downloadFile } from './debug.js';
import { durationOf, gifFrameDelays, sampleFrames } from './timeline.js';
import { makeVideoLoop, withVideo } from './video.js';
import { connectSign, sendLiveFrame, uploadMedia, uploadChunkSizes } from './bluetooth.js';

const byId = id => document.getElementById(id);
const preview = byId('preview').getContext('2d');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const picker = byId('picker');
const play = byId('play');
const send = byId('send');
const connect = byId('connect');
let mode = 'compose';
let animation;
let shaderScrubPreview;
let playing = false;
let start = 0;
let link;
let connecting = false;
let sending = false;
let streaming = false;
let busyLoading = false;
let importVersion = 0;
let videoTask;
let videoFile;
let videoDuration;
let exporting = false;
let settingsTimer;
let preparedUpload;

const fpsChoice = () => Number(byId('fps').value) || undefined;
const compatibilityUpload = () => byId('upload-timing').value === 'compatibility';
const liveRate = () => Math.min(4, fpsChoice() || 4);
const averageRate = (count, duration) => (count * 1000 / duration).toFixed(1);
const colorControls = createColorControls(() => {
  if (animation) applyAnimation(animation.source, false);
});
const sceneEditor = createSceneEditor(
  () => { if (mode === 'compose') refresh(); },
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
byId('preset').append(...Object.keys(effects).map(name => new Option(name)));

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
  connect.textContent = link ? 'Disconnect' : connecting ? 'Connecting…' : 'Connect sign';
  connect.disabled = connecting || sending;
  play.textContent = playing ? 'Ⅱ  Pause' : '▶  Play';
  play.disabled = busyLoading || Boolean(shaderScrubPreview) || !animation || animation.frames.length < 2;
  send.textContent = streaming ? '■  Stop streaming' : sending ? 'Sending…' : '↑  Send to sign';
  send.disabled = !link || sending || (!streaming && Boolean(shaderScrubPreview)) || (!streaming && (!animation || busyLoading));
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
  byId('export').disabled = busyLoading || exporting || Boolean(shaderScrubPreview);
  byId('build-loop').disabled = !videoDuration || busyLoading;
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
  const rgba = shaderScrubPreview ?? (animation && (playing ? frameAt(animation, Math.max(0, time - start)) : animation.thumbnail));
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

async function refresh() {
  clearTimeout(settingsTimer);
  shaderScrubPreview = undefined;
  if (mode === 'video') return;
  const version = ++importVersion;
  const speed = Number(byId('speed').value);
  byId('speed-value').value = speed;
  animation = undefined;
  busyLoading = false;
  try {
    let next;
    if (mode === 'compose') {
      next = sceneEditor.animation(speed, fpsChoice() || 12);
    } else if (mode === 'text' && byId('message').value.trim()) {
      next = textAnimation(byId('message').value, byId('color').value, speed, fpsChoice());
    } else if (mode === 'text3d' && byId('message3d').value.trim()) {
      const depth = Math.max(1, Math.min(8, Number(byId('depth3d').value) || 4));
      next = text3dAnimation(byId('message3d').value, byId('color3d').value, depth, byId('motion3d').value, speed, fpsChoice() || 12);
    } else if (mode === 'preset') {
      const name = byId('preset').value;
      next = Object.hasOwn(effects, name) ? effectAnimation(name, speed, fpsChoice()) : presetAnimation(name, speed, fpsChoice());
    } else if (mode === 'file' && byId('file').files.length) {
      const file = byId('file').files[0];
      busyLoading = true;
      byId('file-info').textContent = 'Preparing preview…';
      updateControls();
      const frames = await importMedia(file, byId('fit').value);
      if (version !== importVersion) return;
      for (const frame of frames) frame.delay = Math.max(20, Math.round(frame.delay * 5 / speed / 10) * 10);
      byId('file-info').textContent = `${frames.length} ${frames.length === 1 ? 'frame' : 'frames'} · 64 × 16 output`;
      next = { frames, thumbnail: frames[0].rgba };
    }
    if (next) {
      if ((mode === 'file' || (mode === 'preset' && byId('preset').value === 'Panel test')) && fpsChoice() && next.frames.length > 1) {
        if (durationOf(next.frames) * fpsChoice() > 600_000) {
          throw new Error('Choose a lower frame rate to fit 600 output frames.');
        }
        next.frames = sampleFrames(next.frames, fpsChoice());
      }
      applyAnimation(next);
      debug(`Prepared ${mode} preview with ${next.frames.length} frame(s).`);
    }
  } catch (error) {
    if (version !== importVersion) return;
    if (mode === 'file') byId('file-info').textContent = error.message || 'This file could not be opened.';
    debug(error.message || 'Preparing preview failed.', 'error');
  }
  busyLoading = false;
  start = performance.now();
  updateControls();
}

for (const button of modeButtons) {
  button.onclick = () => {
    if (mode === button.dataset.mode) return;
    if (mode === 'video') {
      videoTask?.abort();
      busyLoading = false;
      if (!videoDuration) videoFile = undefined;
    }
    shaderScrubPreview = undefined;
    mode = button.dataset.mode;
    for (const item of modeButtons) {
      const selected = item === button;
      item.setAttribute('aria-pressed', selected);
      byId(`${item.dataset.mode}-panel`).hidden = !selected;
    }
    playing = false;
    byId('speed-controls').hidden = mode === 'video';
    if (mode === 'video') {
      importVersion++;
      animation = undefined;
      if (videoDuration) byId('video-info').textContent = 'Select Build loop to prepare the selected clip.';
      else {
        byId('video-file').value = '';
        byId('video-info').textContent = 'Choose an MP4 or WebM to start.';
      }
      updateControls();
    } else refresh();
  };
}

for (const id of ['message', 'color', 'preset', 'file', 'fit']) byId(id).addEventListener('input', refresh);
for (const id of ['message3d', 'color3d', 'depth3d', 'motion3d']) {
  byId(id).addEventListener('input', () => {
    clearTimeout(settingsTimer);
    settingsTimer = setTimeout(refresh, 150);
  });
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
byId('fps').onchange = () => mode === 'video' ? invalidateVideo() : refresh();
byId('speed').oninput = () => { byId('speed-value').value = byId('speed').value; };
byId('speed').onchange = refresh;
play.onclick = () => {
  playing = !playing;
  start = performance.now();
  updateControls();
};

const videoInfo = byId('video-info');
const timeIn = byId('video-in');
const timeOut = byId('video-out');

function invalidateVideo() {
  if (!videoDuration) return;
  videoTask?.abort();
  busyLoading = false;
  animation = undefined;
  playing = false;
  videoInfo.textContent = 'Settings changed. Select Build loop to update the preview.';
  updateControls();
}

for (const id of ['video-in', 'video-out', 'video-fit', 'video-loop']) {
  byId(id).addEventListener('input', invalidateVideo);
}

byId('video-file').onchange = async () => {
  videoTask?.abort();
  const task = videoTask = new AbortController();
  videoFile = byId('video-file').files[0];
  videoDuration = undefined;
  timeIn.disabled = timeOut.disabled = true;
  animation = undefined;
  playing = false;
  busyLoading = Boolean(videoFile);
  updateControls();
  videoInfo.textContent = videoFile ? 'Reading the clip…' : 'Choose an MP4 or WebM to start.';
  if (!videoFile) return;

  try {
    await withVideo(videoFile, task.signal, video => {
      videoDuration = video.duration;
      timeIn.value = 0;
      timeIn.max = timeOut.max = video.duration;
      timeOut.value = Math.min(video.duration, 5);
      timeIn.disabled = timeOut.disabled = false;
      videoInfo.textContent = `${video.videoWidth} × ${video.videoHeight} source · ${video.duration.toFixed(2)} s. Choose a trim and build the loop.`;
      debug(`Opened a ${video.videoWidth} × ${video.videoHeight} video (${video.duration.toFixed(2)} s).`);
    });
  } catch (error) {
    if (!task.signal.aborted) {
      videoInfo.textContent = error.message;
      debug(error.message, 'error');
    }
  } finally {
    if (videoTask === task && mode === 'video') {
      busyLoading = false;
      updateControls();
    }
  }
};

byId('build-loop').onclick = async () => {
  if (!videoFile || !videoDuration || busyLoading) return;
  videoTask?.abort();
  const task = videoTask = new AbortController();
  const options = {
    start: timeIn.valueAsNumber, end: timeOut.valueAsNumber, fps: fpsChoice() || 12,
    resize: byId('video-fit').value, direction: byId('video-loop').value
  };
  busyLoading = true;
  playing = false;
  animation = undefined;
  updateControls();
  videoInfo.textContent = 'Preparing the loop…';
  try {
    const frames = await withVideo(videoFile, task.signal, video => makeVideoLoop(video, options, task.signal, (done, total) => {
      videoInfo.textContent = `Decoding frame ${done} of ${total}…`;
    }));
    task.signal.throwIfAborted();
    applyAnimation({ frames });
    videoInfo.textContent = `Loop ready · ${frames.length} output frames.`;
    debug(`Built video loop with ${frames.length} frames at a target of ${options.fps} fps (${options.direction}, ${options.resize}).`);
  } catch (error) {
    if (!task.signal.aborted) {
      videoInfo.textContent = error.message;
      debug(error.message, 'error');
    }
  } finally {
    if (videoTask === task && mode === 'video') {
      busyLoading = false;
      updateControls();
    }
  }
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
let pickerOutcome;
window.signPicker?.listen(devices => {
  if (devices.length !== seenDevices) debug(`Bluetooth scan lists ${devices.length} device(s).`);
  seenDevices = devices.length;
  const list = byId('devices');
  const focusedId = document.activeElement?.dataset?.device;
  list.replaceChildren(...devices.map(device => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.dataset.device = device.deviceId;
    button.textContent = device.deviceName && device.deviceName !== device.deviceId
      ? device.deviceName : `Unnamed device · ${device.deviceId.slice(-8)}`;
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

connect.onclick = async () => {
  if (link) {
    streaming = false;
    link.device.gatt.disconnect();
    return;
  }
  connecting = true;
  seenDevices = 0;
  pickerOutcome = undefined;
  updateControls();
  status('Looking for the sign…');
  const scanTimeout = window.signPicker && setTimeout(() => cancelPicker('timeout'), 40_000);
  if (window.signPicker) {
    byId('devices').replaceChildren();
    byId('scanning').textContent = 'Looking for nearby Bluetooth devices…';
    byId('scanning').hidden = false;
    picker.showModal();
  }
  const scanHint = window.signPicker && setTimeout(() => {
    if (picker.open && !seenDevices) {
      byId('scanning').textContent = 'No devices yet. Turn on the sign, close the phone app, and keep the sign close to this computer.';
    }
  }, 8000);
  try {
    link = await connectSign(() => {
      streaming = false;
      link = undefined;
      status('Disconnected');
      updateControls();
    }, () => {
      clearTimeout(scanTimeout);
    }, stage => status(`${stage}…`));
    status(`Connected to ${link.device.name || 'your sign'}`);
    debug(`Panel service opened. Write with response: ${link.writer.properties.write}. Write without response: ${link.writer.properties.writeWithoutResponse}.`);
  } catch (error) {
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
    connecting = false;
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
  if (!link || !animation || sending) return;
  const source = animation;
  const destination = link;
  let finishTransfer = () => {};
  let uploadFailed = false;
  const fastUpload = byId('delivery').value === 'upload' && transportControl.value === 'fast';

  try {
    if (byId('delivery').value === 'live') {
      byId('upload-progress').hidden = true;
      streaming = source.frames.length > 1;
      sending = !streaming;
      const began = performance.now();
      const updateTransfer = beginTransfer('Frames sent', 'Average');
      let framesSent = 0;
      const showFrames = (immediate = false) => updateTransfer(
        byteFormat.format(framesSent),
        seconds => `${(seconds ? framesSent / seconds : 0).toFixed(1)} fps`,
        immediate
      );
      finishTransfer = () => showFrames(true);
      const cadence = 1000 / liveRate();
      debug(`Live stream rate limit: ${(1000 / cadence).toFixed(0)} fps.`);
      status(streaming ? `Streaming live at up to ${(1000 / cadence).toFixed(0)} fps. Keep the app open.` : 'Sending image…');
      updateControls();
      do {
        const beganFrame = performance.now();
        await sendLiveFrame(destination, frameAt(source, beganFrame - began));
        framesSent++;
        showFrames();
        if (streaming) await new Promise(resolve => setTimeout(resolve, Math.max(0, cadence - (performance.now() - beganFrame))));
      } while (streaming && link === destination);
      if (link === destination) status(source.frames.length > 1 ? 'Live stream stopped' : 'Image sent');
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
      const transport = fastUpload ? 'fast' : 'compatible';
      const timing = animated ? ` · ${source.frames.length} frames · ${averageRate(source.frames.length, duration)} fps encoded` : '';
      debug(`Sending ${animated ? 'GIF with shared palette' : 'PNG'} · 64 × 16 · ${bytes.length} bytes${timing} · up to ${uploadChunkSizes[transport]} bytes per write.`);
      await uploadMedia(destination, bytes, animated, {
        transport,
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
      status(`Upload confirmed by the sign${timing}${animated && duration > source.duration + 10 ? ' · slowed for the panel' : ''}`);
    }
  } catch (error) {
    uploadFailed = true;
    const message = error.message || 'Bluetooth transfer failed.';
    status(fastUpload && link === destination
      ? `${message} For another attempt, reconnect and select Compatible upload speed.`
      : message, true);
  } finally {
    finishTransfer();
    streaming = sending = false;
    updateControls();
  }
};

refresh();
requestAnimationFrame(repaint);
