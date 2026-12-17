import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNetworkCollector,
  parseProcNetDev
} from '../src/collectors/network.js';

test('parseProcNetDev skips headers and excludes loopback lo', () => {
  const fixture = [
    'Inter-|   Receive | Transmit',
    ' face |bytes packets errs drop fifo frame compressed multicast|bytes packets errs drop fifo colls carrier compressed',
    '    lo: 1000 10 0 0 0 0 0 0 1000 10 0 0 0 0 0 0',
    '  eth0: 5000 50 0 0 0 0 0 0 2000 20 0 0 0 0 0 0'
  ].join('\n');

  assert.deepEqual(parseProcNetDev(fixture), [
    { name: 'eth0', rxTotalBytes: 5000, txTotalBytes: 2000 }
  ]);
});

test('createNetworkCollector computes byte/s rates and clamps counter resets', async () => {
  const frames = [
    'h1\nh2\neth0: 1000 0 0 0 0 0 0 0 500 0 0 0 0 0 0 0\n',
    'h1\nh2\neth0: 5000 0 0 0 0 0 0 0 2500 0 0 0 0 0 0 0\n',
    'h1\nh2\neth0: 200 0 0 0 0 0 0 0 100 0 0 0 0 0 0 0\n'
  ];
  const times = [1000, 3000, 5000];
  let idx = 0;

  const collect = createNetworkCollector({
    readFile: async () => frames[idx],
    now: () => times[idx++]
  });

  const first = await collect();
  assert.equal(first.rxBytesPerSec, 0);
  assert.equal(first.txBytesPerSec, 0);

  const second = await collect();
  assert.equal(second.rxBytesPerSec, 2000);
  assert.equal(second.txBytesPerSec, 1000);

  const reset = await collect();
  assert.equal(reset.rxBytesPerSec, 0);
  assert.equal(reset.txBytesPerSec, 0);
});
