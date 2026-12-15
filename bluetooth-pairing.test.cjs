const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { installBluetoothPairing } = require('./bluetooth-pairing.cjs');

function setup(t) {
  const contents = new EventEmitter();
  const ipc = new EventEmitter();
  const sent = [];
  let handler;
  let destroyed = false;
  contents.mainFrame = {};
  contents.session = { setBluetoothPairingHandler: value => { handler = value; } };
  contents.send = (channel, value) => sent.push({ channel, value });
  contents.isDestroyed = () => destroyed;
  installBluetoothPairing(contents, ipc);
  const destroy = () => { destroyed = true; contents.emit('destroyed'); };
  t.after(destroy);
  return {
    contents, ipc, sent, destroy,
    request(kind, callback, frame = contents.mainFrame) {
      handler({ pairingKind: kind, frame, pin: '123456' }, callback);
      return sent.at(-1)?.value?.id;
    },
    respond(id, response, sender = contents) {
      ipc.emit('sign-pairing-response', { sender }, { id, ...response });
    }
  };
}

test('confirmation and PIN comparison resolve exactly once', t => {
  for (const kind of ['confirm', 'confirmPin']) {
    const h = setup(t);
    const results = [];
    const id = h.request(kind, response => results.push(response));
    assert.equal(h.sent.at(-1).value.kind, kind);
    h.respond(id, { confirmed: true });
    h.respond(id, { confirmed: false });
    assert.deepEqual(results, [{ confirmed: true }]);
    assert.equal(h.sent.at(-1).value, null);
  }
});

test('PIN entry requires a value and does not include PIN in confirmation responses', t => {
  const h = setup(t);
  const results = [];
  let id = h.request('providePin', response => results.push(response));
  h.respond(id, { confirmed: true, pin: '  ' });
  id = h.request('providePin', response => results.push(response));
  h.respond(id, { confirmed: true, pin: ' 1234 ' });
  assert.deepEqual(results, [{ confirmed: false }, { confirmed: true, pin: '1234' }]);
});

test('rejects foreign frames and ignores forged or stale IPC responses', t => {
  const h = setup(t);
  const results = [];
  h.request('confirm', response => results.push(response), {});
  assert.deepEqual(results, [{ confirmed: false }]);
  const id = h.request('confirm', response => results.push(response));
  h.respond(id, { confirmed: true }, {});
  h.respond(id + 1, { confirmed: true });
  assert.equal(results.length, 1);
  h.respond(id, { confirmed: false });
  assert.equal(results.length, 2);
});

test('replacement, cancellation, navigation and window destruction release pending pairing', t => {
  const h = setup(t);
  const results = [];
  h.request('confirm', response => results.push(response));
  h.request('confirm', response => results.push(response));
  h.ipc.emit('sign-pairing-cancel', { sender: h.contents });
  h.request('confirm', response => results.push(response));
  h.contents.emit('did-start-navigation', {}, 'file:///index.html', false, true);
  h.request('confirm', response => results.push(response));
  h.destroy();
  assert.deepEqual(results, Array.from({ length: 4 }, () => ({ confirmed: false })));
  assert.equal(h.ipc.listenerCount('sign-pairing-response'), 0);
  assert.equal(h.ipc.listenerCount('sign-pairing-cancel'), 0);
});

test('unanswered pairing is cancelled after 55 seconds', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setup(t);
  const results = [];
  h.request('confirm', response => results.push(response));
  t.mock.timers.tick(55_000);
  assert.deepEqual(results, [{ confirmed: false }]);
});
