import os from 'node:os';
import { createCpuCollector } from './cpu.js';
import { createMemoryCollector } from './memory.js';
import { createDisksCollector } from './disks.js';
import { createNetworkCollector } from './network.js';
import { createTemperatureCollector } from './temperature.js';
import { evaluateHealth } from './health.js';

export function createTelemetryCollector(config, overrides = {}) {
  const collectCpu = overrides.collectCpu || createCpuCollector();
  const collectMemory = overrides.collectMemory || createMemoryCollector();
  const collectDisks = overrides.collectDisks || createDisksCollector();
  const collectNetwork = overrides.collectNetwork || createNetworkCollector();
  const collectTemperature =
    overrides.collectTemperature || createTemperatureCollector();
  const osModule = overrides.osModule || os;
  const now = overrides.now || Date.now;

  function getHostInfo() {
    return {
      hostname: osModule.hostname(),
      platform: osModule.platform(),
      release: osModule.release(),
      arch: osModule.arch(),
      uptimeSec: Math.floor(osModule.uptime()),
      cpuCores: osModule.cpus().length
    };
  }

  async function collect() {
    const timestamp = now();
    const [cpu, memory, disksRaw, network, temperature] = await Promise.all([
      collectCpu(),
      collectMemory(),
      collectDisks(),
      collectNetwork(),
      collectTemperature()
    ]);

    const evaluation = evaluateHealth(
      { cpu, memory, disks: disksRaw, network, temperature },
      config.thresholds
    );

    const disks = {
      aggregate: disksRaw.aggregate,
      items: disksRaw.items.map((item, idx) => ({
        ...item,
        status: evaluation.diskStatuses[idx]
      }))
    };

    const sample = {
      timestamp,
      health: {
        overall: evaluation.overall,
        reasons: evaluation.reasons,
        byMetric: evaluation.byMetric
      },
      cpu,
      memory,
      disks,
      network,
      temperature
    };

    const point = {
      t: timestamp,
      cpuPct: cpu.usagePercent,
      memPct: memory.usedPercent,
      diskPct: disks.aggregate.usedPercent,
      netRxBps: network.rxBytesPerSec,
      netTxBps: network.txBytesPerSec,
      tempC: temperature.available ? temperature.primaryC : null
    };

    return { sample, point };
  }

  return { getHostInfo, collect };
}
