import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryCollector,
  parseProcMeminfo
} from '../src/collectors/memory.js';

test('parseProcMeminfo computes RAM and swap bytes accurately', () => {
  const fixture = [
    'MemTotal:       16000000 kB',
    'MemFree:         2000000 kB',
    'MemAvailable:    8000000 kB',
    'SwapTotal:       2000000 kB',
    'SwapFree:        1500000 kB'
  ].join('\n');

  const res = parseProcMeminfo(fixture);
  assert.equal(res.totalBytes, 16000000 * 1024);
  assert.equal(res.availableBytes, 8000000 * 1024);
  assert.equal(res.usedBytes, 8000000 * 1024);
  assert.equal(res.usedPercent, 50);
  assert.equal(res.swapTotalBytes, 2000000 * 1024);
  assert.equal(res.swapUsedBytes, 500000 * 1024);
});

test('createMemoryCollector falls back to os module when /proc/meminfo fails', async () => {
  const collect = createMemoryCollector({
    readFile: async () => {
      throw new Error('ENOENT');
    },
    osModule: {
      totalmem: () => 4000,
      freemem: () => 1000
    }
  });

  const res = await collect();
  assert.equal(res.totalBytes, 4000);
  assert.equal(res.usedBytes, 3000);
  assert.equal(res.usedPercent, 75);
});
