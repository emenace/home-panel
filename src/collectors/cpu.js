import fs from 'node:fs/promises';
import os from 'node:os';

export function parseProcStat(text) {
  const firstLine = text.split('\n', 1)[0] || '';
  if (!firstLine.startsWith('cpu ')) return null;
  const parts = firstLine.trim().split(/\s+/).slice(1).map(Number);
  if (parts.length < 4 || parts.some(Number.isNaN)) return null;

  const idle = (parts[3] || 0) + (parts[4] || 0);
  const total = parts.reduce((sum, val) => sum + val, 0);
  return { idle, total };
}

export function computeCpuPercent(prev, curr) {
  if (!prev || !curr) return null;
  const totalDelta = curr.total - prev.total;
  if (totalDelta <= 0) return null;
  const idleDelta = Math.max(0, curr.idle - prev.idle);
  const usedRatio = (totalDelta - idleDelta) / totalDelta;
  const clamped = Math.min(100, Math.max(0, usedRatio * 100));
  return Math.round(clamped * 10) / 10;
}

function readOsCpuSnapshot(osModule) {
  const cpus = osModule.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total, cores: cpus.length };
}

export function createCpuCollector({
  readFile = fs.readFile,
  osModule = os
} = {}) {
  let prevSample = null;

  return async function collectCpu() {
    let curr = null;
    try {
      const text = await readFile('/proc/stat', 'utf8');
      curr = parseProcStat(text);
    } catch {
      curr = readOsCpuSnapshot(osModule);
    }

    const usagePercent = computeCpuPercent(prevSample, curr);
    if (curr) prevSample = curr;

    const loadAvg = osModule.loadavg().map((v) => Math.round(v * 100) / 100);
    const cores = osModule.cpus().length;

    return { usagePercent, loadAvg, cores };
  };
}
