import test from 'node:test';
import assert from 'node:assert/strict';
import { streamFrames } from './live-stream.mjs';

test('unchanged frames continue past five seconds and stop without overlapping writes', async t => {
  let now = 0, busy = false, active = true;
  t.mock.method(performance, 'now', () => now);
  const starts = [], gaps = [];
  await streamFrames({
    active: () => active, cadence: 250, gap: ms => gaps.push(ms),
    async write(start) {
      assert.equal(busy, false);
      busy = true;
      starts.push(start);
      await Promise.resolve();
      now += starts.length === 23 ? 1300 : 120;
      busy = false;
    },
    async wait(ms) {
      assert.equal(busy, false);
      now += ms;
      if (starts.length === 24) active = false;
    }
  });
  assert.deepEqual(starts, [...Array.from({length:23}, (_,i)=>i*250),6800]);
  assert.deepEqual(gaps,[1300]);
});

test('failed frame stops the loop immediately', async () => {
  await assert.rejects(streamFrames({
    active: () => true, cadence: 250, write: async () => {throw Error('link lost')},
    wait: () => assert.fail('unexpected retry')
  }), /link lost/);
});
