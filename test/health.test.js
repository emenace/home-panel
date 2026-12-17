import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateHealth } from '../src/collectors/health.js';

const thresholds = {
  cpu: { warn: 80, crit: 95 },
  memory: { warn: 80, crit: 95 },
  disk: { warn: 80, crit: 92 },
  temperature: { warn: 75, crit: 85 }
};

test('evaluateHealth keeps overall healthy when temperature is unavailable', () => {
  const res = evaluateHealth(
    {
      cpu: { usagePercent: 20 },
      memory: { usedPercent: 45 },
      disks: { items: [{ mountPoint: '/', usedPercent: 50 }] },
      network: { interfaces: [{ name: 'eth0' }] },
      temperature: { available: false, primaryC: null }
    },
    thresholds
  );
  assert.equal(res.overall, 'healthy');
  assert.equal(res.byMetric.temperature, 'unavailable');
  assert.deepEqual(res.reasons, []);
});

test('evaluateHealth escalates overall to critical when any disk exceeds 92%', () => {
  const res = evaluateHealth(
    {
      cpu: { usagePercent: 82 },
      memory: { usedPercent: 40 },
      disks: {
        items: [
          { mountPoint: '/', usedPercent: 30 },
          { mountPoint: '/backup', usedPercent: 93.4 }
        ]
      },
      network: { interfaces: [{ name: 'eth0' }] },
      temperature: { available: true, primaryC: 50 }
    },
    thresholds
  );
  assert.equal(res.overall, 'critical');
  assert.equal(res.byMetric.cpu, 'warning');
  assert.equal(res.byMetric.disks, 'critical');
  assert.deepEqual(res.diskStatuses, ['healthy', 'critical']);
  assert.equal(res.reasons.length, 2);
});
