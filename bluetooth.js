const serviceId = '000000fa-0000-1000-8000-00805f9b34fb';
const writeId = '0000fa02-0000-1000-8000-00805f9b34fb';
const notifyId = '0000fa03-0000-1000-8000-00805f9b34fb';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const WINDOW_SIZE = 12 * 1024;
export const uploadChunkSizes = { compatible: 20, balanced: 120, fast: 244 };
const connectionOwners = new WeakMap();

function invalidateLink(link) {
  link.failed = true;
  if (!link.owner || connectionOwners.get(link.device.gatt) === link.owner) link.device.gatt.disconnect();
}

// Disconnect a stalled native operation before allowing the next transfer.
async function gattOperation(link, label, operation) {
  if (link.failed || !link.device.gatt.connected || (link.owner && connectionOwners.get(link.device.gatt) !== link.owner)) {
    throw new Error(`${label}: the sign is disconnected. Reconnect before sending again.`);
  }
  let timer;
  let disconnected;
  try {
    const interrupted = new Promise((_, reject) => {
      disconnected = () => reject(new Error('The sign disconnected.'));
      link.device.addEventListener('gattserverdisconnected', disconnected, { once: true });
      timer = setTimeout(() => reject(new Error('Bluetooth stopped responding for 12 seconds. Reconnect before sending again.')), 12_000);
    });
    return await Promise.race([operation(), interrupted]);
  } catch (error) {
    throw new Error(`${label}: ${error.message}`, { cause: error });
  } finally {
    clearTimeout(timer);
    link.device.removeEventListener('gattserverdisconnected', disconnected);
  }
}

export function rankDiscoveredDevices(devices) {
  return devices.map(({ deviceId, deviceName }) => {
    const name = deviceName?.trim();
    const label = name && name !== deviceId ? name : '';
    const sign = /^(?:led[ _-]*ble|ipixel|b[ ._-]*k[ ._-]*light)/i.test(label);
    const led = sign || /(?:^|[^a-z])led(?:[^a-z]|$)|\bled(?:matrix|sign|panel)\b/i.test(label);
    return { deviceId, label: label || `Unnamed device · ${deviceId.slice(-8)}`, led, priority: sign ? 2 : Number(led) };
  }).sort((a, b) => b.priority - a.priority);
}

function checkSlot(slot, minimum) {
  if (!Number.isInteger(slot) || slot < minimum || slot > 255) throw new RangeError('Invalid device slot.');
}

export function makeUploadWindows(bytes, animated, slot = 0) {
  checkSlot(slot, 0);
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const windows = [];
  for (let offset = 0; offset < bytes.length; offset += WINDOW_SIZE) {
    const data = bytes.subarray(offset, offset + WINDOW_SIZE);
    const packet = new Uint8Array(15 + data.length);
    const header = new DataView(packet.buffer);
    header.setUint16(0, packet.length, true);
    packet[2] = animated ? 3 : 2;
    packet[4] = offset ? 2 : 0;
    header.setUint32(5, bytes.length, true);
    header.setUint32(9, ~crc, true);
    packet[13] = animated ? 2 : 0;
    packet[14] = slot;
    packet.set(data, 15);
    windows.push(packet);
  }
  return windows;
}

export async function connectSign(onDisconnect, onSelected, onStage = () => {}, previous, signal) {
  if (!previous && !navigator.bluetooth) throw new Error('Bluetooth is unavailable. Open the desktop app on a computer with Bluetooth.');
  const device = previous ?? await navigator.bluetooth.requestDevice({
    acceptAllDevices: true, optionalServices: [serviceId]
  });
  onSelected(device);

  const owner = {};
  connectionOwners.set(device.gatt, owner);
  let cancelled = false;
  let stage;
  let timer;
  let abort;
  const checkActive = () => {
    if (cancelled || connectionOwners.get(device.gatt) !== owner) {
      // A late connect must not disconnect a newer connection to the same sign.
      if (connectionOwners.get(device.gatt) === owner) device.gatt.disconnect();
      throw new Error('Connection setup was cancelled.');
    }
  };
  const open = async () => {
    checkActive();
    stage = 'Open Bluetooth link';
    onStage(stage);
    const server = await device.gatt.connect();
    checkActive();
    stage = 'Find LED panel service';
    onStage(stage);
    const service = await server.getPrimaryService(serviceId);
    checkActive();
    stage = 'Find LED write characteristic';
    onStage(stage);
    const writer = await service.getCharacteristic(writeId);
    checkActive();
    if (!device.gatt.connected) throw new DOMException('The sign disconnected during setup.', 'NetworkError');
    if (!writer.properties.write && !writer.properties.writeWithoutResponse) {
      throw new Error('The panel characteristic does not allow writes.');
    }
    return { device, service, writer, owner };
  };
  const openWithRetry = async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await open();
      } catch (error) {
        checkActive();
        if (attempt >= 3 || error.name !== 'NetworkError') throw error;
        device.gatt.disconnect();
        onStage(`Bluetooth setup interrupted; retrying ${attempt + 1}/3`);
        await sleep(attempt * 750);
      }
    }
  };
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out after 60 seconds. Complete any Bluetooth pairing prompt, then retry.')), 60_000);
    });
    const stopped = new Promise((_, reject) => {
      abort = () => reject(new DOMException('Connection cancelled', 'AbortError'));
      signal?.addEventListener('abort', abort, { once: true });
    });
    signal?.throwIfAborted();
    const link = await Promise.race([openWithRetry(), timeout, stopped]);
    device.addEventListener('gattserverdisconnected', onDisconnect, { once: true });
    return link;
  } catch (error) {
    cancelled = true;
    if (connectionOwners.get(device.gatt) === owner) device.gatt.disconnect();
    const hint = error.name === 'NotFoundError'
      ? 'Check that you selected the B.K. Light sign.'
      : 'Close other sign apps, power-cycle the sign, then retry.';
    throw new Error(`${stage}: ${error.message} ${hint}`, { cause: error });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    window.signPicker?.cancelPairing();
  }
}

async function writeChunks(link, bytes, { live = false, chunkSize = uploadChunkSizes.compatible, onWrite = () => {}, trace = () => {} } = {}) {
  const { writer } = link;
  const withResponse = writer.properties.write && (!live || !writer.properties.writeWithoutResponse);
  trace(`Bluetooth writes: ${withResponse ? 'with response' : 'without response'}, up to ${chunkSize} bytes.`);
  // Chromium does not expose the negotiated MTU. Small upload writes also work on 23-byte links.
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    const method = withResponse ? 'writeValueWithResponse' : 'writeValueWithoutResponse';
    await gattOperation(link, `Write at byte ${offset}/${bytes.length}`, () => writer[method](chunk));
    onWrite(chunk.length);
    if (!withResponse) await sleep(live ? 9 : 8);
  }
}

export async function sendLiveFrame(link, rgba) {
  const packet = new Uint8Array(3081);
  packet.set([9, 12, 0, 0, 0, 0, 12, 0, 0]);
  for (let pixel = 0; pixel < 1024; pixel++) {
    packet.set(rgba.subarray(pixel * 4, pixel * 4 + 3), 9 + pixel * 3);
  }
  try {
    await writeChunks(link, packet, { live: true, chunkSize: 244 });
  } catch (error) {
    invalidateLink(link);
    throw error;
  }
}

export async function uploadMedia(link, bytes, animated, {
  progress, trace = () => {}, onWrite = () => {}, transport = 'compatible', slot = 0
}) {
  return sendWindows(link, makeUploadWindows(bytes, animated, slot), {progress, trace, onWrite, transport}, true);
}

export async function playSlot(link, slot) {
  checkSlot(slot, 1);
  const command = Uint8Array.of(7, 0, 8, 128, 1, 0, slot);
  return sendWindows(link, [command], { transport: 'compatible' }, false);
}

async function sendWindows(link, windows, {progress = () => {}, trace = () => {}, onWrite = () => {}, transport}, requireFinal) {
  const chunkSize = uploadChunkSizes[transport];
  let notification;
  let acknowledged = false;
  let completed = false;
  const receive = event => {
    const value = event.target.value;
    if (value.byteLength < 5 || value.getUint8(0) !== 5) return;
    const code = value.getUint8(4);
    trace(`Panel acknowledgment code 0x${code.toString(16).padStart(2, '0')}.`);
    if ([0, 1, 3].includes(code)) acknowledged = true;
    if (code === 3) completed = true;
  };
  async function waitFor(check) {
    const deadline = performance.now() + 7000;
    while (!check()) {
      if (!link.device.gatt.connected) throw new Error('The sign disconnected.');
      if (performance.now() > deadline) throw new Error(requireFinal ? 'The sign did not confirm the upload. Reconnect and try live streaming if it persists.' : 'No playback acknowledgment. Check the sign before retrying.');
      await sleep(30);
    }
  }

  try {
    if (!chunkSize) throw new Error('Unknown Bluetooth upload speed.');
    notification = await gattOperation(link, 'Find upload notification characteristic', () => link.service.getCharacteristic(notifyId));
    notification.addEventListener('characteristicvaluechanged', receive);
    await gattOperation(link, 'Enable upload notifications', () => notification.startNotifications());

    const total = windows.reduce((sum, packet) => sum + packet.length, 0);
    let written = 0;
    progress(0, windows.length);
    onWrite(0, total);
    for (const [index, packet] of windows.entries()) {
      acknowledged = false;
      if (index && transport !== "compatible") await sleep(120);
      trace(`Writing upload window ${index + 1}/${windows.length} (${packet.length} bytes).`);
      await writeChunks(link, packet, {
        chunkSize,
        trace,
        onWrite: count => {
          written += count;
          onWrite(written, total);
        }
      });
      await waitFor(() => acknowledged);
      progress(index + 1, windows.length);
    }
    if (requireFinal) await waitFor(() => completed);
    // The panel has committed the upload even if unsubscribe fails.
    try {
      await gattOperation(link, 'Disable upload notifications', () => notification.stopNotifications());
    } catch (error) {
      trace(error.message);
      invalidateLink(link);
    }
  } catch (error) {
    // Never replay a partially accepted packet: reset the connection and require a new upload.
    invalidateLink(link);
    throw error;
  } finally {
    notification?.removeEventListener('characteristicvaluechanged', receive);
  }
}
