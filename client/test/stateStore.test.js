import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { TrafficStateStore } from '../src/stateStore.js';

test('TrafficStateStore persists monthly counters, handles counter resets, and resets on month rollover', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hp-traffic-'));
  try {
    const dec1 = Date.UTC(2026, 11, 17, 10, 0, 0);
    const store = new TrafficStateStore(tmpDir);
    await store.load(dec1);

    // Baseline establishes initial raw counter without inflating month bytes.
    const r1 = await store.recordCounters(1000, 500, dec1);
    assert.equal(r1.rxMonthBytes, 0);

    const r2 = await store.recordCounters(2500, 1000, dec1 + 2000);
    assert.equal(r2.rxDelta, 1500);
    assert.equal(r2.rxMonthBytes, 1500);
    assert.equal(r2.txMonthBytes, 500);

    // Simulated OS reboot resets raw counter below lastRawRx.
    const r3 = await store.recordCounters(300, 100, dec1 + 4000);
    assert.equal(r3.rxDelta, 300);
    assert.equal(r3.rxMonthBytes, 1800);

    // Reload from disk preserves accumulated monthly bytes.
    const reloaded = new TrafficStateStore(tmpDir);
    const loadedState = await reloaded.load(dec1 + 5000);
    assert.equal(loadedState.rxMonthBytes, 1800);
    assert.equal(loadedState.txMonthBytes, 600);

    // Month rollover resets monthly counters cleanly.
    const jan1 = Date.UTC(2027, 0, 1, 0, 0, 0);
    const r4 = await reloaded.recordCounters(400, 150, jan1);
    assert.equal(r4.monthKey, '2027-01');
    assert.equal(r4.rxMonthBytes, 0);

    // Null or transient all-zero reads do not reset lastRawRx/tx and do not inflate monthly traffic.
    const r5 = await reloaded.recordCounters(1400, 450, jan1 + 2000);
    assert.equal(r5.rxDelta, 1000);
    assert.equal(r5.rxMonthBytes, 1000);
    const rNull = await reloaded.recordCounters(null, null, jan1 + 4000);
    assert.equal(rNull.rxDelta, 0);
    assert.equal(rNull.rxMonthBytes, 1000);
    const rZero = await reloaded.recordCounters(0, 0, jan1 + 6000);
    assert.equal(rZero.rxDelta, 0);
    assert.equal(rZero.rxMonthBytes, 1000);
    const rNext = await reloaded.recordCounters(1550, 500, jan1 + 8000);
    assert.equal(rNext.rxDelta, 150);
    assert.equal(rNext.txDelta, 50);
    assert.equal(rNext.rxMonthBytes, 1150);
    assert.equal(rNext.txMonthBytes, 350);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

