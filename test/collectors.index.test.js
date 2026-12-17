import test from 'node:test';
import assert from 'node:assert/strict';
import { createTelemetryCollector } from '../src/collectors/index.js';
import { loadConfig } from '../src/config.js';

test('createTelemetryCollector combines collectors into sample and compact point', async () => {
  const config = loadConfig({}, { dotEnvPath: '' });
  const collector = createTelemetryCollector(config, {
    now: () => 1700000000000,
    collectCpu: async () => ({ usagePercent: 12.5, loadAvg: [0.1, 0.2, 0.3], cores: 4 }),
    collectMemory: async () => ({
      totalBytes: 1000,
      usedBytes: 400,
      availableBytes: 600,
      usedPercent: 40,
      swapTotalBytes: 0,
      swapUsedBytes: 0
    }),
    collectDisks: async () => ({
      aggregate: { totalBytes: 2000, usedBytes: 1000, availableBytes: 1000, usedPercent: 50 },
      items: [
        {
          device: '/dev/sda1',
          mountPoint: '/',
          fsType: 'ext4',
          totalBytes: 2000,
          usedBytes: 1000,
          availableBytes: 1000,
          usedPercent: 50
        }
      ]
    }),
    collectNetwork: async () => ({
      rxBytesPerSec: 1200,
      txBytesPerSec: 300,
      interfaces: [{ name: 'eth0', rxBytesPerSec: 1200, txBytesPerSec: 300, rxTotalBytes: 5000, txTotalBytes: 1000 }]
    }),
    collectTemperature: async () => ({
      available: false,
      primaryC: null,
      peakC: null,
      reason: 'No thermal sensors exposed by this host kernel.',
      sensors: []
    })
  });

  const host = collector.getHostInfo();
  assert.ok(host.hostname.length > 0);
  assert.ok(host.cpuCores > 0);

  const { sample, point } = await collector.collect();
  assert.equal(sample.health.overall, 'healthy');
  assert.equal(sample.disks.items[0].status, 'healthy');
  assert.deepEqual(point, {
    t: 1700000000000,
    cpuPct: 12.5,
    memPct: 40,
    diskPct: 50,
    netRxBps: 1200,
    netTxBps: 300,
    tempC: null
  });
});
