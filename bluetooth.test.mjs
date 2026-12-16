import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('./bluetooth.js', import.meta.url), 'utf8');
const { makeUploadWindows, playSlot, connectSign, uploadMedia, sendLiveFrame } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

function panel({ failWrite, noAcknowledgments = false, noFinalAcknowledgment = false, response = true } = {}) {
  const device = new EventTarget();
  const notification = new EventTarget();
  const writes = [];
  let notifications = false;
  let buffer = [];
  device.gatt = {
    connected: true,
    disconnect() {
      this.connected = false;
      device.dispatchEvent(new Event('gattserverdisconnected'));
    }
  };
  notification.startNotifications = async () => { notifications = true; };
  notification.stopNotifications = async () => { notifications = false; };
  async function write(bytes) {
    if (failWrite) return failWrite(bytes, writes);
    writes.push(new Uint8Array(bytes));
    if (!notifications) return;
    buffer.push(...bytes);
    const size = buffer[0] | (buffer[1] << 8);
    if (buffer.length < size) return;
    const final = size !== 7 && (buffer[4] === 2 || buffer.length - 15 === new DataView(Uint8Array.from(buffer).buffer).getUint32(5, true));
    buffer = [];
    if (!noAcknowledgments) {
      const event = new Event('characteristicvaluechanged');
      notification.value = new DataView(Uint8Array.from([5, 0, 0, 0, final && !noFinalAcknowledgment ? 3 : 1]).buffer);
      notification.dispatchEvent(event);
    }
  }
  const writer = { properties: { write: response, writeWithoutResponse: true }, writeValueWithResponse: write, writeValueWithoutResponse: write };
  const service = { getCharacteristic: async () => notification };
  return { device, notification, service, writer, writes };
}

test('compatible and fast uploads retain framing, bytes and panel confirmation', async () => {
  for (const [transport, maxSize] of [['compatible', 20], ['balanced', 120], ['fast', 244]]) {
    const link = panel();
    const bytes = Uint8Array.from({ length: 13_000 }, (_, i) => i % 251);
    const progress = [];
    await uploadMedia(link, bytes, true, { transport, progress: (...args) => progress.push(args) });
    assert.ok(link.writes.every(chunk => chunk.length <= maxSize));
    const sent = Buffer.concat(link.writes);
    assert.equal(sent.readUInt16LE(0), 12303);
    assert.equal(sent[4], 0);
    assert.equal(sent[12303 + 4], 2);
    assert.deepEqual(Buffer.concat([sent.subarray(15, 12303), sent.subarray(12303 + 15)]), Buffer.from(bytes));
    assert.deepEqual(progress, [[0, 2], [1, 2], [2, 2]]);
    assert.equal(link.device.gatt.connected, true);
  }
});

test('a failed write invalidates the connection and never replays a chunk', async () => {
  let attempts = 0;
  const link = panel({ failWrite: async () => { attempts++; throw new DOMException('GATT Error Unknown.', 'NetworkError'); } });
  await assert.rejects(uploadMedia(link, new Uint8Array(50), false, { progress() {} }), /Write at byte 0\/65: GATT Error Unknown/);
  assert.equal(attempts, 1);
  assert.equal(link.failed, true);
  assert.equal(link.device.gatt.connected, false);
  await assert.rejects(uploadMedia(link, new Uint8Array(50), false, { progress() {} }), /Reconnect before sending/);
  assert.equal(attempts, 1);
});

test('a stalled native write is disconnected after 12 seconds without queuing another write', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let attempts = 0;
  const link = panel({ failWrite: () => { attempts++; return new Promise(() => {}); } });
  const result = assert.rejects(uploadMedia(link, new Uint8Array(50), false, { progress() {} }), /stopped responding for 12 seconds/);
  for (let i = 0; i < 15; i++) await Promise.resolve();
  assert.equal(attempts, 1);
  t.mock.timers.tick(12_000);
  await result;
  assert.equal(link.failed, true);
  assert.equal(link.device.gatt.connected, false);
  assert.equal(attempts, 1);
});

test('notification setup failure resets the link before a new upload', async () => {
  const link = panel();
  link.service.getCharacteristic = async () => { throw new DOMException('Device unreachable', 'NetworkError'); };
  await assert.rejects(uploadMedia(link, new Uint8Array(1), false, { progress() {} }), /Find upload notification characteristic: Device unreachable/);
  assert.equal(link.failed, true);
  assert.equal(link.device.gatt.connected, false);
});

test('writing all bytes without final panel confirmation is a failure', async () => {
  const link = panel({ noFinalAcknowledgment: true });
  await assert.rejects(uploadMedia(link, new Uint8Array(50), false, { progress() {} }), /did not confirm the upload/);
  assert.ok(link.writes.length > 0);
  assert.equal(link.failed, true);
  assert.equal(link.device.gatt.connected, false);
});

test('late service discovery cannot continue into a new connection after timeout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const link = panel();
  let resolveService;
  let characteristicLookups = 0;
  link.device.gatt.connect = async () => ({ getPrimaryService: () => new Promise(resolve => { resolveService = resolve; }) });
  installNavigator(t, link.device);
  const result = assert.rejects(connectSign(() => {}, () => {}), /Timed out after 60 seconds/);
  for (let i = 0; i < 10; i++) await Promise.resolve();
  t.mock.timers.tick(60_000);
  await result;
  assert.equal(link.device.gatt.connected, false);
  link.device.gatt.connect = async () => {
    link.device.gatt.connected = true;
    return { getPrimaryService: async () => ({ getCharacteristic: async () => link.writer }) };
  };
  await connectSign(() => {}, () => {});
  resolveService({ getCharacteristic: async () => { characteristicLookups++; return link.writer; } });
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.equal(characteristicLookups, 0);
  assert.equal(link.device.gatt.connected, true);
});

test('live frame write failure also invalidates the connection', async () => {
  const link = panel({ failWrite: async () => { throw new Error('Radio lost'); } });
  await assert.rejects(sendLiveFrame(link, new Uint8Array(4096)), /Radio lost/);
  assert.equal(link.failed, true);
  assert.equal(link.device.gatt.connected, false);
});

function installNavigator(t, device) {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: { requestDevice: async () => device } } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
  t.after(() => {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
  });
}

test('a transient service discovery disconnect retries the selected device without reopening the picker', async t => {
  const link = panel();
  let attempts = 0;
  link.device.gatt.connect = async () => {
    link.device.gatt.connected = true;
    attempts++;
    return { getPrimaryService: async () => {
      if (attempts === 1) {
        link.device.gatt.connected = false;
        throw new DOMException('GATT Server is disconnected', 'NetworkError');
      }
      return { getCharacteristic: async () => link.writer };
    } };
  };
  installNavigator(t, link.device);
  const stages = [];
  const connected = await connectSign(() => {}, () => {}, stage => stages.push(stage));
  assert.equal(connected.writer, link.writer);
  assert.equal(attempts, 2);
  assert.ok(stages.some(stage => stage.includes('retrying 2/3')));
});

test('wrong service is reported without retrying or suggesting pairing', async t => {
  const link = panel();
  let attempts = 0;
  link.device.gatt.connect = async () => {
    attempts++;
    return { getPrimaryService: async () => { throw new DOMException('Service not found', 'NotFoundError'); } };
  };
  installNavigator(t, link.device);
  await assert.rejects(connectSign(() => {}, () => {}), /Check that you selected/);
  assert.equal(attempts, 1);
});

test('a late failed transfer on an old link does not disconnect a newer connection', async t => {
  let rejectWrite;
  const link = panel({ failWrite: () => new Promise((_, reject) => { rejectWrite = reject; }) });
  link.device.gatt.connect = async () => {
    link.device.gatt.connected = true;
    return { getPrimaryService: async () => ({ getCharacteristic: async () => link.writer }) };
  };
  installNavigator(t, link.device);
  const oldLink = await connectSign(() => {}, () => {});
  const failed = assert.rejects(sendLiveFrame(oldLink, new Uint8Array(4096)), /Old write failed/);
  const newLink = await connectSign(() => {}, () => {});
  rejectWrite(new Error('Old write failed'));
  await failed;
  assert.equal(oldLink.failed, true);
  assert.equal(newLink.device.gatt.connected, true);
});

test('cancel a hanging setup and reconnect without opening discovery', async t => {
  const link = panel();
  installNavigator(t, link.device);
  navigator.bluetooth.requestDevice = () => assert.fail('unexpected scan');
  const controller = new AbortController();
  link.device.gatt.connect = () => new Promise(() => {});
  const attempt = connectSign(() => {}, () => {}, undefined, link.device, controller.signal);
  controller.abort();
  await assert.rejects(attempt, /Connection cancelled/);
  assert.equal(link.device.gatt.connected, false);
  link.device.gatt.connect = async () => {
    link.device.gatt.connected = true;
    return { getPrimaryService: async () => ({ getCharacteristic: async () => link.writer }) };
  };
  const next = await connectSign(() => {}, () => {}, undefined, link.device);
  assert.equal(next.writer, link.writer);
});

test('confirmation survives a failed unsubscribe and the broken link closes', async () => {
  const link = panel();
  link.notification.stopNotifications = async () => { throw new Error('cleanup failed'); };
  await uploadMedia(link, new Uint8Array(30), false, { progress() {} });
  assert.equal(link.device.gatt.connected, false);
});

test('slot byte is present in every PNG and GIF window without changing CRC or payload', () => {
  for (const animated of [false, true]) {
    const bytes = new Uint8Array(25000).fill(89);
    const defaults = makeUploadWindows(bytes, animated);
    const saved = makeUploadWindows(bytes, animated, 9);
    assert.equal(saved.length, 3);
    saved.forEach((packet,i) => {
      assert.equal(packet[14],9);
      assert.equal(defaults[i][14],0);
      packet[14]=0;
      assert.deepEqual(packet,defaults[i]);
    });
  }
  for (const slot of [-1,256,1.5,NaN]) assert.throws(()=>makeUploadWindows(new Uint8Array(1),false,slot));
});

test('recall sends one command and accepts a per-command acknowledgment', async () => {
  const link=panel({noFinalAcknowledgment:true});
  await assert.rejects(playSlot(link,0));
  await playSlot(link,4);
  assert.deepEqual(link.writes,[Uint8Array.of(7,0,8,128,1,0,4)]);
});
