import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCpuPercent,
  createCpuCollector,
  parseProcStat
} from '../src/collectors/cpu.js';

test('parseProcStat extracts idle+iowait and total ticks', () => {
  const stat = parseProcStat(
    'cpu  100 20 30 800 50 0 0 0 0 0\ncpu0 50 10 15 400 25 0 0 0 0 0\n'
  );
  assert.deepEqual(stat, { idle: 850, total: 1000 });
});

test('computeCpuPercent returns null on baseline and computes delta percentage', () => {
  const s1 = { idle: 850, total: 1000 };
  const s2 = { idle: 925, total: 1100 };
  assert.equal(computeCpuPercent(null, s1), null);
  assert.equal(computeCpuPercent(s1, s2), 25);
});

test('createCpuCollector reads /proc/stat across consecutive polls', async () => {
  const snapshots = [
    'cpu  100 0 50 850 0 0 0 0\n',
    'cpu  150 0 100 950 0 0 0 0\n'
  ];
  let idx = 0;

  const collect = createCpuCollector({
    readFile: async () => snapshots[idx++],
    osModule: {
      loadavg: () => [0.512, 0.344, 0.2],
      cpus: () => [{}, {}, {}, {}]
    }
  });

  const first = await collect();
  assert.equal(first.usagePercent, null);
  assert.deepEqual(first.loadAvg, [0.51, 0.34, 0.2]);
  assert.equal(first.cores, 4);

  const second = await collect();
  assert.equal(second.usagePercent, 50);
});
