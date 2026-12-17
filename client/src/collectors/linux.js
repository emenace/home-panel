import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { computeCpuDeltaPct } from './common.js';

const IGNORED_FS_TYPES = new Set([
  'proc', 'sysfs', 'tmpfs', 'devtmpfs', 'devpts', 'cgroup', 'cgroup2',
  'pstore', 'securityfs', 'debugfs', 'tracefs', 'hugetlbfs', 'mqueue',
  'fusectl', 'configfs', 'binfmt_misc', 'autofs', 'overlay', 'squashfs',
  'nsfs', 'ramfs', 'efivarfs', 'bpf', 'rpc_pipefs'
]);

export function parseOsRelease(text) {
  for (const line of String(text || '').split('\n')) {
    if (line.startsWith('PRETTY_NAME=')) {
      return line.slice('PRETTY_NAME='.length).trim().replace(/^["']|["']$/g, '');
    }
  }
  return null;
}

export function parseProcStat(text) {
  const firstLine = String(text || '').split('\n').find((l) => l.startsWith('cpu '));
  if (!firstLine) return null;
  const parts = firstLine.trim().split(/\s+/).slice(1).map(Number);
  if (parts.length < 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const idle = parts[3] + (parts[4] || 0);
  const total = parts.reduce((acc, n) => acc + n, 0);
  return { idle, total };
}

export function parseProcMeminfo(text) {
  const map = {};
  for (const line of String(text || '').split('\n')) {
    const m = /^([^:]+):\s+(\d+)/.exec(line);
    if (m) map[m[1].trim()] = Number(m[2]) * 1024;
  }
  const totalBytes = map.MemTotal || os.totalmem();
  let availableBytes = map.MemAvailable;
  if (availableBytes === undefined) {
    availableBytes = (map.MemFree || 0) + (map.Buffers || 0) + (map.Cached || 0);
  }
  const usedBytes = Math.max(0, totalBytes - availableBytes);
  return { ramUsedBytes: usedBytes, ramTotalBytes: totalBytes };
}

export function parseProcNetDev(text) {
  let rxBytes = 0;
  let txBytes = 0;
  for (const line of String(text || '').split('\n').slice(2)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const iface = line.slice(0, idx).trim();
    if (!iface || iface === 'lo') continue;
    const cols = line.slice(idx + 1).trim().split(/\s+/).map(Number);
    if (cols.length >= 9 && Number.isFinite(cols[0]) && Number.isFinite(cols[8])) {
      rxBytes += cols[0];
      txBytes += cols[8];
    }
  }
  return { rxBytes, txBytes };
}

export function parseProcMounts(text) {
  const seenDevices = new Set();
  const mounts = [];
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 3) continue;
    const [device, mount, fsType] = parts;
    if (IGNORED_FS_TYPES.has(fsType)) continue;
    if (!device.startsWith('/dev/')) continue;
    if (mount.startsWith('/snap/') || mount.startsWith('/var/lib/docker/')) continue;
    if (seenDevices.has(device)) continue;
    seenDevices.add(device);
    mounts.push({ device, mount: mount.replace(/\\040/g, ' '), fs: fsType });
  }
  return mounts;
}

export function parseProcPidStat(statText) {
  const openIdx = statText.indexOf('(');
  const closeIdx = statText.lastIndexOf(')');
  if (openIdx < 0 || closeIdx <= openIdx) return null;
  const pid = Number.parseInt(statText.slice(0, openIdx).trim(), 10);
  const comm = statText.slice(openIdx + 1, closeIdx);
  const rest = statText.slice(closeIdx + 2).trim().split(/\s+/);
  if (rest.length < 22) return null;
  const state = rest[0];
  const utime = Number(rest[11]);
  const stime = Number(rest[12]);
  const rssPages = Number(rest[21]);
  if (!Number.isFinite(pid) || !Number.isFinite(utime) || !Number.isFinite(stime)) return null;
  return { pid, comm, state, cpuTicks: utime + stime, rssPages: Number.isFinite(rssPages) ? rssPages : 0 };
}

export function createLinuxCollector() {
  let prevCpu = null;
  let prevProcTotalTicks = null;
  const prevPidTicks = new Map();
  let uidCache = null;

  async function readUidMap() {
    if (uidCache) return uidCache;
    const map = new Map();
    try {
      const passwd = await fs.readFile('/etc/passwd', 'utf8');
      for (const line of passwd.split('\n')) {
        const parts = line.split(':');
        if (parts.length >= 3) {
          map.set(Number(parts[2]), parts[0]);
        }
      }
    } catch {
      // Fall back to numeric UIDs if /etc/passwd cannot be read.
    }
    uidCache = map;
    return map;
  }

  async function readOsName() {
    try {
      const raw = await fs.readFile('/etc/os-release', 'utf8');
      return parseOsRelease(raw) || `Linux ${os.release()}`;
    } catch {
      return `Linux ${os.release()}`;
    }
  }

  async function readCpuAndMem() {
    const [statRaw, memRaw] = await Promise.all([
      fs.readFile('/proc/stat', 'utf8'),
      fs.readFile('/proc/meminfo', 'utf8')
    ]);
    const nextCpu = parseProcStat(statRaw);
    const cpuPct = computeCpuDeltaPct(prevCpu, nextCpu);
    prevCpu = nextCpu;
    const mem = parseProcMeminfo(memRaw);
    return { cpuPct, ...mem };
  }

  async function readNetCounters() {
    const raw = await fs.readFile('/proc/net/dev', 'utf8');
    return parseProcNetDev(raw);
  }

  async function readDisks() {
    try {
      const mountsRaw = await fs.readFile('/proc/mounts', 'utf8');
      const mounts = parseProcMounts(mountsRaw);
      const results = [];
      for (const m of mounts) {
        try {
          const st = await fs.statfs(m.mount);
          const totalBytes = Number(st.blocks) * Number(st.bsize);
          const availBytes = Number(st.bavail) * Number(st.bsize);
          const freeBytes = Number(st.bfree) * Number(st.bsize);
          const usedBytes = Math.max(0, totalBytes - freeBytes);
          const usedPct = totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(1)) : 0;
          if (totalBytes > 0) {
            results.push({
              mount: m.mount,
              fs: m.fs,
              totalBytes,
              usedBytes,
              availBytes,
              usedPct
            });
          }
        } catch {
          // Skip mountpoints that are transiently inaccessible.
        }
      }
      return results;
    } catch {
      return [];
    }
  }

  async function readThermals() {
    const sensors = [];

    try {
      const hwmonDir = '/sys/class/hwmon';
      const hwmons = await fs.readdir(hwmonDir).catch(() => []);
      for (const hm of hwmons) {
        const base = path.join(hwmonDir, hm);
        const name = (await fs.readFile(path.join(base, 'name'), 'utf8').catch(() => hm)).trim();
        const files = await fs.readdir(base).catch(() => []);
        for (const f of files) {
          const m = /^temp(\d+)_input$/.exec(f);
          if (!m) continue;
          try {
            const tempRaw = await fs.readFile(path.join(base, f), 'utf8');
            const labelRaw = await fs
              .readFile(path.join(base, `temp${m[1]}_label`), 'utf8')
              .catch(() => '');
            const milliC = Number.parseFloat(tempRaw.trim());
            const tempC = Number((milliC > 1000 ? milliC / 1000 : milliC).toFixed(1));
            if (Number.isFinite(tempC) && tempC >= 5 && tempC <= 130) {
              sensors.push({
                label: labelRaw.trim() ? `${name}: ${labelRaw.trim()}` : name,
                tempC
              });
            }
          } catch {
            // Skip unreadable hwmon sensor file.
          }
        }
      }
    } catch {
      // Ignore missing sysfs hwmon directory.
    }

    try {
      const thermalDir = '/sys/class/thermal';
      const entries = await fs.readdir(thermalDir).catch(() => []);
      for (const entry of entries) {
        if (!entry.startsWith('thermal_zone')) continue;
        try {
          const tempRaw = await fs.readFile(path.join(thermalDir, entry, 'temp'), 'utf8');
          const typeRaw = await fs.readFile(path.join(thermalDir, entry, 'type'), 'utf8').catch(() => entry);
          const milliC = Number.parseFloat(tempRaw.trim());
          const tempC = Number((milliC > 1000 ? milliC / 1000 : milliC).toFixed(1));
          if (Number.isFinite(tempC) && tempC >= 5 && tempC <= 130) {
            sensors.push({
              label: typeRaw.trim() || entry,
              tempC
            });
          }
        } catch {
          // Skip unreadable thermal zone.
        }
      }
    } catch {
      // Ignore missing sysfs thermal directory.
    }

    if (sensors.length === 0) {
      return {
        tempC: null,
        tempReason: 'No Linux CPU thermal sensors exposed under /sys/class/hwmon or /sys/class/thermal',
        sensors: []
      };
    }

    const pkg =
      sensors.find((s) => /coretemp|k10temp|zenpower|x86_pkg|tctl|tdie|package|cpu/i.test(s.label)) ||
      sensors[0];
    return {
      tempC: pkg.tempC,
      tempReason: null,
      sensors: sensors.slice(0, 16)
    };
  }

  async function readProcesses(ramTotalBytes) {
    const statRaw = await fs.readFile('/proc/stat', 'utf8');
    const cpuTotals = parseProcStat(statRaw);
    const totalTickDelta =
      prevProcTotalTicks && cpuTotals ? Math.max(1, cpuTotals.total - prevProcTotalTicks) : null;
    if (cpuTotals) prevProcTotalTicks = cpuTotals.total;

    const uidMap = await readUidMap();
    const entries = await fs.readdir('/proc', { withFileTypes: true });
    const items = [];
    const seenPids = new Set();
    const pageSize = 4096;
    const cpuCount = os.cpus().length || 1;

    for (const ent of entries) {
      if (!ent.isDirectory() || !/^\d+$/.test(ent.name)) continue;
      const pid = Number.parseInt(ent.name, 10);
      try {
        const procDir = `/proc/${pid}`;
        const [statText, procStat, cmdlineRaw] = await Promise.all([
          fs.readFile(`${procDir}/stat`, 'utf8'),
          fs.stat(procDir),
          fs.readFile(`${procDir}/cmdline`, 'utf8').catch(() => '')
        ]);
        const parsed = parseProcPidStat(statText);
        if (!parsed) continue;
        seenPids.add(pid);

        const prevTicks = prevPidTicks.get(pid);
        prevPidTicks.set(pid, parsed.cpuTicks);
        let cpuPct = 0;
        if (totalTickDelta && prevTicks !== undefined) {
          const delta = Math.max(0, parsed.cpuTicks - prevTicks);
          cpuPct = Number(((delta / totalTickDelta) * cpuCount * 100).toFixed(1));
        }

        const rssBytes = parsed.rssPages * pageSize;
        const memPct =
          ramTotalBytes > 0 ? Number(((rssBytes / ramTotalBytes) * 100).toFixed(1)) : 0;
        const cmdline = cmdlineRaw.replace(/\0+/g, ' ').trim();
        const command = cmdline || parsed.comm;

        items.push({
          pid,
          user: uidMap.get(procStat.uid) || String(procStat.uid),
          state: parsed.state,
          cpuPct,
          memPct,
          rssBytes,
          command: command.slice(0, 200)
        });
      } catch {
        // Process exited between readdir and stat.
      }
    }

    for (const oldPid of prevPidTicks.keys()) {
      if (!seenPids.has(oldPid)) prevPidTicks.delete(oldPid);
    }

    items.sort((a, b) => b.cpuPct - a.cpuPct || b.rssBytes - a.rssBytes);
    const runningCount = items.filter((p) => p.state === 'R').length;
    return {
      totalCount: items.length,
      runningCount,
      items: items.slice(0, 150)
    };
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

