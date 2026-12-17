import assert from 'node:assert/strict';
import test from 'node:test';
import { renderOverview, renderStorageView } from '../public/js/render.js';

const BASE_DETAIL = {
  server: {
    id: 'srv-1',
    name: 'win-host',
    status: 'active',
    osName: 'Windows 10.0.19044',
    cpuCores: 8,
    ramTotalBytes: 16 * 1024 ** 3,
    storageTotalBytes: 500 * 1024 ** 3,
    primaryIp: '127.0.0.1',
    uptimeSec: 3600
  },
  history: [],
  commands: [],
  settings: { disk_warn_pct: 90, default_traffic_quota_gb: 1000 }
};

test('renderOverview and renderStorageView display "-" when temperature is null', () => {
  const detail = {
    ...BASE_DETAIL,
    latest: {
      cpuPct: 12,
      ramUsedBytes: 4 * 1024 ** 3,
      ramTotalBytes: 16 * 1024 ** 3,
      tempC: null,
      tempReason: 'No CPU sensor available',
      disks: [],
      sensors: []
    }
  };
  const overviewHtml = renderOverview(detail);
  assert.ok(overviewHtml.includes('<dt>Temp</dt>'));
  assert.ok(overviewHtml.includes('>-<'));
  assert.ok(!overviewHtml.includes('Unavailable (No CPU sensor available)'));

  const storageHtml = renderStorageView(detail);
  assert.ok(storageHtml.includes('<span class="panel-meta">-</span>'));
});

test('renderOverview displays formatted temperature when valid tempC is present', () => {
  const detail = {
    ...BASE_DETAIL,
    latest: {
      cpuPct: 12,
      ramUsedBytes: 4 * 1024 ** 3,
      ramTotalBytes: 16 * 1024 ** 3,
      tempC: 48.5,
      disks: [],
      sensors: [{ label: 'CPU Package', tempC: 48.5 }]
    }
  };
  const overviewHtml = renderOverview(detail);
  assert.ok(overviewHtml.includes('48.5 C'));
});

