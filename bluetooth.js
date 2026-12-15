const serviceId = '000000fa-0000-1000-8000-00805f9b34fb';
const writeId = '0000fa02-0000-1000-8000-00805f9b34fb';
const notifyId = '0000fa03-0000-1000-8000-00805f9b34fb';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const WINDOW_SIZE = 12 * 1024;
export const uploadChunkSizes = { compatible: 20, fast: 244 };

export function rankDiscoveredDevices(devices) {
  return devices.map(({ deviceId, deviceName }) => {
    const name = deviceName?.trim();
    const label = name && name !== deviceId ? name : '';
    const sign = /^(?:led[ _-]*ble|ipixel|b[ ._-]*k[ ._-]*light)/i.test(label);
    const led = sign || /(?:^|[^a-z])led(?:[^a-z]|$)|\bled(?:matrix|sign|panel)\b/i.test(label);
    return { deviceId, label: label || `Unnamed device · ${deviceId.slice(-8)}`, led, priority: sign ? 2 : Number(led) };
  }).sort((a, b) => b.priority - a.priority);
}

export function makeUploadWindows(bytes, animated) {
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
    packet.set(data, 15);
    windows.push(packet);
  }
  return windows;
}

export async function connectSign(onDisconnect, onSelected, onStage = () => {}) {
  if (!navigator.bluetooth) throw new Error('Bluetooth is unavailable. Open the desktop app on a computer with Bluetooth.');
  const device = await navigator.bluetooth.requestDevice({
    acceptAllDevices: true, optionalServices: [serviceId]
  });
  onSelected();

  let stage;
  let timer;
  const open = async () => {
    stage = 'Open Bluetooth link';
    onStage(stage);
    const server = await device.gatt.connect();
    stage = 'Find LED panel service';
    onStage(stage);
    const service = await server.getPrimaryService(serviceId);
    stage = 'Find LED write characteristic';
    onStage(stage);
    const writer = await service.getCharacteristic(writeId);
    if (!device.gatt.connected) throw new Error('The sign disconnected during setup.');
    if (!writer.properties.write && !writer.properties.writeWithoutResponse) {
      throw new Error('The panel characteristic does not allow writes.');
    }
    return { device, service, writer };
  };
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out after 60 seconds. Complete any Bluetooth pairing prompt, then retry.')), 60_000);
    });
    const connection = open();
    const link = await Promise.race([connection, timeout]).catch(error => {
      // A late GATT connection after a timeout must release the peripheral.
      connection.then(() => device.gatt.disconnect(), () => device.gatt.disconnect());
      throw error;
    });
    device.addEventListener('gattserverdisconnected', onDisconnect, { once: true });
    return link;
  } catch (error) {
    device.gatt.disconnect();
    const hint = stage === 'Open Bluetooth link'
      ? 'Close the phone app, power-cycle the sign, then retry.'
      : 'Check that you selected the B.K. Light sign.';
    throw new Error(`${stage}: ${error.message} ${hint}`, { cause: error });
  } finally {
    clearTimeout(timer);
    window.signPicker?.cancelPairing();
  }
}

async function writeChunks(writer, bytes, { live = false, chunkSize = uploadChunkSizes.compatible, onWrite = () => {} } = {}) {
  const withResponse = writer.properties.write && (!live || !writer.properties.writeWithoutResponse);
  // Chromium does not expose the negotiated MTU. Small upload writes also work on 23-byte links.
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    if (withResponse) await writer.writeValueWithResponse(chunk);
    else {
      await writer.writeValueWithoutResponse(chunk);
    }
    onWrite(chunk.length);
    if (!withResponse) await sleep(live ? 9 : 8);
  }
}

export function sendLiveFrame(link, rgba) {
  const packet = new Uint8Array(3081);
  packet.set([9, 12, 0, 0, 0, 0, 12, 0, 0]);
  for (let pixel = 0; pixel < 1024; pixel++) {
    packet.set(rgba.subarray(pixel * 4, pixel * 4 + 3), 9 + pixel * 3);
  }
  return writeChunks(link.writer, packet, { live: true, chunkSize: 244 });
}

export async function uploadMedia(link, bytes, animated, {
  progress, trace = () => {}, onWrite = () => {}, transport = 'compatible'
}) {
  const chunkSize = uploadChunkSizes[transport];
  const notification = await link.service.getCharacteristic(notifyId);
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
      if (performance.now() > deadline) throw new Error('The sign did not confirm the upload. Reconnect and try live streaming if it persists.');
      await sleep(30);
    }
  }

  notification.addEventListener('characteristicvaluechanged', receive);
  try {
    await notification.startNotifications();
    const windows = makeUploadWindows(bytes, animated);
    const total = windows.reduce((sum, packet) => sum + packet.length, 0);
    let written = 0;
    progress(0, windows.length);
    onWrite(0, total);
    for (const [index, packet] of windows.entries()) {
      acknowledged = false;
      trace(`Writing upload window ${index + 1}/${windows.length} (${packet.length} bytes).`);
      await writeChunks(link.writer, packet, {
        chunkSize,
        onWrite: count => {
          written += count;
          onWrite(written, total);
        }
      });
      await waitFor(() => acknowledged);
      progress(index + 1, windows.length);
    }
    await waitFor(() => completed);
  } finally {
    notification.removeEventListener('characteristicvaluechanged', receive);
    if (link.device.gatt.connected) await notification.stopNotifications().catch(() => {});
  }
}
