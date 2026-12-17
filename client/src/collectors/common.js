import os from 'node:os';

export function computeCpuDeltaPct(prevTotals, nextTotals) {
  if (!prevTotals || !nextTotals) return null;
  const totalDiff = nextTotals.total - prevTotals.total;
  const idleDiff = nextTotals.idle - prevTotals.idle;
  if (totalDiff <= 0) return 0;
  const pct = ((totalDiff - idleDiff) / totalDiff) * 100;
  return Number(Math.max(0, Math.min(100, pct)).toFixed(1));
}

export function sampleOsCpuTotals() {
  let idle = 0;
  let total = 0;
  for (const cpu of os.cpus()) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total };
}

export function getPrimaryIp() {
  const nets = os.networkInterfaces();
  let fallbackIpv6 = null;
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const addr of entries) {
      if (addr.internal) continue;
      if (addr.family === 'IPv4') return addr.address;
      if (!fallbackIpv6 && addr.family === 'IPv6') {
        fallbackIpv6 = addr.address;
      }
    }
  }
  return fallbackIpv6 || '127.0.0.1';
}

export function collectBaseProfile(osNameOverride = null, storageTotalBytes = null) {
  const cpus = os.cpus();
  return {
    hostname: os.hostname(),
    osName: osNameOverride || `${os.type()} ${os.release()}`,
    arch: os.arch(),
    cpuModel: cpus[0]?.model?.trim() || 'Unknown CPU',
    cpuCores: cpus.length || 1,
    ramTotalBytes: os.totalmem(),
    storageTotalBytes,
    primaryIp: getPrimaryIp(),
    uptimeSec: Math.floor(os.uptime()),
    agentVersion: '1.0.0'
  };
}

export function sumStorageBytes(disks) {
  if (!Array.isArray(disks) || disks.length === 0) return null;
  let total = 0;
  for (const d of disks) {
    if (typeof d.totalBytes === 'number' && Number.isFinite(d.totalBytes)) {
      total += d.totalBytes;
    }
  }
  return total > 0 ? total : null;
}

