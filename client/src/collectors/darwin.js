import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import { computeCpuDeltaPct, sampleOsCpuTotals } from './common.js';

const execFileAsync = promisify(execFile);

export function parseVmStat(text, totalMemBytes = os.totalmem()) {
  const pageMatch = /page size of (\d+) bytes/i.exec(String(text || ''));
  const pageSize = pageMatch ? Number(pageMatch[1]) : 4096;
  const stats = {};
  for (const line of String(text || '').split('\n')) {
    const m = /^([^:]+):\s+(\d+)\./.exec(line);
    if (m) stats[m[1].trim()] = Number(m[2]);
  }
  const active = stats['Pages active'] || 0;
  const wired = stats['Pages wired down'] || 0;
  const compressed = stats['Pages occupied by compressor'] || 0;
  const usedBytes = Math.min(totalMemBytes, (active + wired + compressed) * pageSize);
  return { ramUsedBytes: usedBytes, ramTotalBytes: totalMemBytes };
}

export function parseDfOutput(text) {
  const disks = [];
  const lines = String(text || '').trim().split('\n').slice(1);
  for (const line of lines) {
    const m = /^(.+?)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)%\s+(.+)$/.exec(line.trim());
    if (!m) continue;
    const totalBytes = Number(m[2]) * 1024;
    const usedBytes = Number(m[3]) * 1024;
    const availBytes = Number(m[4]) * 1024;
    const usedPct = Number(m[5]);
    const mount = m[6].trim();
    if (!m[1].startsWith('/dev/')) continue;
    disks.push({ mount, fs: 'apfs', totalBytes, usedBytes, availBytes, usedPct });
  }
  return disks;
}

export function parseNetstatIbn(text) {
  let rxBytes = 0;
  let txBytes = 0;
  const seen = new Set();
  for (const line of String(text || '').split('\n').slice(1)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 10) continue;
    const iface = cols[0];
    if (!iface || iface.startsWith('lo') || seen.has(iface)) continue;
    const ibytes = Number(cols[6]);
    const obytes = Number(cols[9]);
    if (Number.isFinite(ibytes) && Number.isFinite(obytes)) {
      seen.add(iface);
      rxBytes += ibytes;
      txBytes += obytes;
    }
  }
  return { rxBytes, txBytes };
}

export function parsePsOutput(text) {
  const items = [];
  for (const line of String(text || '').split('\n').slice(1)) {
    const m = /^\s*(\d+)\s+(\S+)\s+(\S+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(.+)$/.exec(line);
    if (!m) continue;
    items.push({
      pid: Number(m[1]),
      user: m[2],
      state: m[3].slice(0, 1),
      cpuPct: Number(m[4]),
      memPct: Number(m[5]),
      rssBytes: Number(m[6]) * 1024,
      command: m[7].trim().slice(0, 200)
    });
  }
  items.sort((a, b) => b.cpuPct - a.cpuPct || b.rssBytes - a.rssBytes);
  const runningCount = items.filter((p) => p.state === 'R').length;
  return { totalCount: items.length, runningCount, items: items.slice(0, 150) };
}

export function createDarwinCollector() {
  let prevCpu = null;

  async function readOsName() {
    try {
      const { stdout } = await execFileAsync('sw_vers', ['-productVersion'], { timeout: 3000 });
      return `macOS ${stdout.trim()}`;
    } catch {
      return `macOS ${os.release()}`;
    }
  }

  async function readCpuAndMem() {
    const nextCpu = sampleOsCpuTotals();
    const cpuPct = computeCpuDeltaPct(prevCpu, nextCpu);
    prevCpu = nextCpu;
    try {
      const { stdout } = await execFileAsync('vm_stat', [], { timeout: 3000 });
      return { cpuPct, ...parseVmStat(stdout, os.totalmem()) };
    } catch {
      const total = os.totalmem();
      return { cpuPct, ramUsedBytes: total - os.freemem(), ramTotalBytes: total };
    }
  }

  async function readNetCounters() {
    try {
      const { stdout } = await execFileAsync('netstat', ['-ibn'], { timeout: 3000 });
      return parseNetstatIbn(stdout);
    } catch {
      return { rxBytes: 0, txBytes: 0 };
    }
  }

  async function readDisks() {
    try {
      const { stdout } = await execFileAsync('df', ['-kP'], { timeout: 3000 });
      return parseDfOutput(stdout);
    } catch {
      return [];
    }
  }

  async function readThermals() {
    return {
      tempC: null,
      tempReason: 'macOS thermal sensors require privileged SMC tools',
      sensors: []
    };
  }

  async function readProcesses() {
    try {
      const { stdout } = await execFileAsync(
        'ps',
        ['-axo', 'pid=,user=,state=,%cpu=,%mem=,rss=,comm='],
        { timeout: 4000, maxBuffer: 2 * 1024 * 1024 }
      );
      return parsePsOutput(`PID USER STAT %CPU %MEM RSS COMMAND\n${stdout}`);
    } catch {
      return { totalCount: 0, runningCount: 0, items: [] };
    }
  }

  return {
    readOsName,
    readCpuAndMem,
    readNetCounters,
    readDisks,
    readThermals,
    readProcesses
  };
}

