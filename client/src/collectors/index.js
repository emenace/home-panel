import os from 'node:os';
import { collectBaseProfile, getPrimaryIp, sumStorageBytes } from './common.js';
import { createDarwinCollector } from './darwin.js';
import { probeDocker } from './docker.js';
import { createLinuxCollector } from './linux.js';
import { createWin32Collector } from './win32.js';

function createPlatformCollector(platform) {
  if (platform === 'linux') return createLinuxCollector();
  if (platform === 'darwin') return createDarwinCollector();
  if (platform === 'win32') return createWin32Collector();
  throw new Error(`Unsupported platform: ${platform}`);
}

export async function createCollectorEngine({ stateStore, platform = os.platform() }) {
  const adapter = createPlatformCollector(platform);
  await stateStore.load();

  let lastNetAt = null;
  let cachedSlow = {
    disks: [],
    storageTotalBytes: null,
    thermals: { tempC: null, tempReason: 'Sensors not sampled yet', sensors: [] },
    docker: { available: false, reason: 'Docker not sampled yet', containers: [] }
  };

  async function refreshSlow() {
    const [disks, thermals, docker] = await Promise.all([
      adapter.readDisks(),
      adapter.readThermals(),
      probeDocker(platform)
    ]);
    const hasNewTemp = typeof thermals?.tempC === 'number' && Number.isFinite(thermals.tempC);
    const hasPrevTemp =
      typeof cachedSlow.thermals?.tempC === 'number' && Number.isFinite(cachedSlow.thermals.tempC);
    cachedSlow = {
      disks,
      storageTotalBytes: sumStorageBytes(disks),
      thermals: hasNewTemp || !hasPrevTemp ? thermals : cachedSlow.thermals,
      docker
    };
    return cachedSlow;
  }

  async function collectProfile() {
    const [osName] = await Promise.all([adapter.readOsName(), refreshSlow()]);
    // Prime CPU and network baselines so the first telemetry tick produces real deltas.
    await Promise.all([adapter.readCpuAndMem(), adapter.readNetCounters()]);
    lastNetAt = Date.now();
    return collectBaseProfile(osName, cachedSlow.storageTotalBytes);
  }

  async function collectTelemetry({ includeProcesses = false, includeSlow = false } = {}) {
    if (includeSlow) {
      await refreshSlow();
    }

    const now = Date.now();
    const [cpuMem, netCounters] = await Promise.all([
      adapter.readCpuAndMem(),
      adapter.readNetCounters()
    ]);

    let traffic;
    let elapsedSec = 1;
    if (netCounters) {
      elapsedSec = lastNetAt ? Math.max(0.1, (now - lastNetAt) / 1000) : 1;
      lastNetAt = now;
      traffic = await stateStore.recordCounters(netCounters.rxBytes, netCounters.txBytes, now);
    } else {
      traffic = await stateStore.recordCounters(null, null, now);
    }
    const rxBps = Number(((traffic.rxDelta * 8) / elapsedSec).toFixed(0));
    const txBps = Number(((traffic.txDelta * 8) / elapsedSec).toFixed(0));

    const [load1m, load5m, load15m] =
      platform === 'win32'
        ? [null, null, null]
        : os.loadavg().map((v) => Number(v.toFixed(2)));

    let processes = null;
    if (includeProcesses) {
      processes = await adapter.readProcesses(cpuMem.ramTotalBytes);
    }

    return {
      ts: now,
      cpuPct: cpuMem.cpuPct,
      ramUsedBytes: cpuMem.ramUsedBytes,
      ramTotalBytes: cpuMem.ramTotalBytes,
      tempC: cachedSlow.thermals.tempC,
      tempReason: cachedSlow.thermals.tempReason,
      rxBps,
      txBps,
      rxMonthBytes: traffic.rxMonthBytes,
      txMonthBytes: traffic.txMonthBytes,
      monthKey: traffic.monthKey,
      load1m,
      load5m,
      load15m,
      uptimeSec: Math.floor(os.uptime()),
      storageTotalBytes: cachedSlow.storageTotalBytes,
      primaryIp: getPrimaryIp(),
      disks: cachedSlow.disks,
      sensors: cachedSlow.thermals.sensors,
      docker: cachedSlow.docker,
      processes
    };
  }

  return {
    collectProfile,
    collectTelemetry,
    refreshSlow
  };
}

