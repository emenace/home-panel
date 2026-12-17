import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatBitrate,
  formatBytesCompact,
  renderBandwidthChart,
  renderSteppedChart,
  renderTrafficGauge
} from '../public/js/charts.js';

test('renderSteppedChart produces SVG stepped path and handles empty samples', () => {
  const empty = renderSteppedChart([], { valueSelector: (s) => s.cpuPct, label: 'CPU' });
  assert.ok(empty.includes('chart-empty'));

  const svg = renderSteppedChart(
    [{ cpuPct: 20 }, { cpuPct: 38 }, { cpuPct: 35 }],
    { valueSelector: (s) => s.cpuPct, label: 'CPU usage' }
  );
  assert.ok(svg.startsWith('<svg'));
  assert.ok(svg.includes('35%'));
  assert.ok(svg.includes('#225246'));
});

test('renderBandwidthChart plots mirrored download/upload paths and formats bitrates', () => {
  assert.equal(formatBitrate(5_200_000), '5.2 Mbps');
  assert.equal(formatBitrate(25_600), '25.6 Kbps');

  const svg = renderBandwidthChart([
    { rxBps: 5_200_000, txBps: 2_300_000 },
    { rxBps: 4_100_000, txBps: 1_800_000 }
  ]);
  assert.ok(svg.includes('download'));
  assert.ok(svg.includes('upload'));
  assert.ok(svg.includes('4.1 Mbps'));
  assert.ok(svg.includes('1.8 Mbps'));
});

test('renderTrafficGauge handles quota percentage, missing quota, and byte formatting', () => {
  assert.equal(formatBytesCompact(8 * 1024 ** 3), '8.0 GB');

  const withQuota = renderTrafficGauge(500 * 1024 ** 3, 1000);
  assert.ok(withQuota.includes('50%'));
  assert.ok(withQuota.includes('#0E5245'));

  const noQuota = renderTrafficGauge(250 * 1024 ** 3, null);
  assert.ok(noQuota.includes('250 GB used'));
  assert.ok(!noQuota.includes('NaN'));
});

