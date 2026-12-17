import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import { computeCpuDeltaPct, sampleOsCpuTotals } from './common.js';

const execFileAsync = promisify(execFile);

function toArray(parsed) {
  if (!parsed) return [];
  return Array.isArray(parsed) ? parsed : [parsed];
}

export function parseWinDisksJson(jsonText) {
  const rows = toArray(JSON.parse(jsonText));
  const disks = [];
  for (const row of rows) {
    const usedBytes = Number(row.Used);
    const availBytes = Number(row.Free);
    if (!Number.isFinite(usedBytes) || !Number.isFinite(availBytes)) continue;
    const totalBytes = usedBytes + availBytes;
    if (totalBytes <= 0) continue;
    disks.push({
      mount: `${String(row.Name || '').replace(/:?$/, ':')}\\`,
      fs: 'NTFS',
      totalBytes,
      usedBytes,
      availBytes,
      usedPct: Number(((usedBytes / totalBytes) * 100).toFixed(1))
    });
  }
  return disks;
}

export function parseWinNetStatsJson(jsonText) {
  const rows = toArray(JSON.parse(jsonText));
  let rxBytes = 0;
  let txBytes = 0;
  for (const row of rows) {
    const rx = Number(row.ReceivedBytes);
    const tx = Number(row.SentBytes);
    if (Number.isFinite(rx)) rxBytes += rx;
    if (Number.isFinite(tx)) txBytes += tx;
  }
  return { rxBytes, txBytes };
}

export function parseWinThermalJson(jsonText) {
  const rows = toArray(JSON.parse(jsonText));
  const sensors = [];
  for (const row of rows) {
    const tenthsKelvin = Number(row.CurrentTemperature);
    if (!Number.isFinite(tenthsKelvin) || tenthsKelvin <= 0) continue;
    const tempC = Number((tenthsKelvin / 10 - 273.15).toFixed(1));
    if (tempC > -40 && tempC < 200) {
      sensors.push({ label: String(row.InstanceName || 'ACPI Zone'), tempC });
    }
  }
  if (sensors.length === 0) {
    return {
      tempC: null,
      tempReason: 'Windows ACPI thermal zones did not return valid readings',
      sensors: []
    };
  }
  return { tempC: sensors[0].tempC, tempReason: null, sensors };
}

export function parseWinProcessesJson(jsonText, ramTotalBytes = os.totalmem()) {
  const rows = toArray(JSON.parse(jsonText));
  const items = [];
  for (const row of rows) {
    const pid = Number(row.Id);
    const rssBytes = Number(row.WorkingSet64) || 0;
    if (!Number.isFinite(pid)) continue;
    items.push({
      pid,
      user: 'win32',
      state: row.Responding === false ? 'D' : 'R',
      cpuPct: typeof row.CPU === 'number' ? Number(Math.min(100, row.CPU).toFixed(1)) : 0,
      memPct: ramTotalBytes > 0 ? Number(((rssBytes / ramTotalBytes) * 100).toFixed(1)) : 0,
      rssBytes,
      command: String(row.ProcessName || 'unknown').slice(0, 200)
    });
  }
  items.sort((a, b) => b.rssBytes - a.rssBytes);
  return { totalCount: items.length, runningCount: items.length, items: items.slice(0, 150) };
}

async function runPowerShell(script) {
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { timeout: 5000, maxBuffer: 2 * 1024 * 1024 }
  );
  return stdout.trim();
}

export function createWin32Collector() {
  let prevCpu = null;

  async function readOsName() {
    return `Windows ${os.release()}`;
  }

  async function readCpuAndMem() {
    const nextCpu = sampleOsCpuTotals();
    const cpuPct = computeCpuDeltaPct(prevCpu, nextCpu);
    prevCpu = nextCpu;
    const total = os.totalmem();
    return {
      cpuPct,
      ramUsedBytes: Math.max(0, total - os.freemem()),
      ramTotalBytes: total
    };
  }

  async function readNetCounters() {
    try {
      const out = await runPowerShell(
        'Get-NetAdapterStatistics | Select-Object ReceivedBytes,SentBytes | ConvertTo-Json -Compress'
      );
      return out ? parseWinNetStatsJson(out) : { rxBytes: 0, txBytes: 0 };
    } catch {
      return { rxBytes: 0, txBytes: 0 };
    }
  }

  async function readDisks() {
    try {
      const out = await runPowerShell(
        'Get-PSDrive -PSProvider FileSystem | Where-Object {$_.Used -ne $null} | Select-Object Name,Used,Free | ConvertTo-Json -Compress'
      );
      return out ? parseWinDisksJson(out) : [];
    } catch {
      return [];
    }
  }

  async function readThermals() {
    try {
      const out = await runPowerShell(
        'Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature | Select-Object InstanceName,CurrentTemperature | ConvertTo-Json -Compress'
      );
      if (!out) {
        return {
          tempC: null,
          tempReason: 'Windows ACPI thermal WMI returned empty output',
          sensors: []
        };
      }
      return parseWinThermalJson(out);
    } catch {
      return {
        tempC: null,
        tempReason: 'Windows thermal sensors require elevated WMI access or hardware support',
        sensors: []
      };
    }
  }

  async function readProcesses(ramTotalBytes) {
    try {
      const out = await runPowerShell(
        'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 150 Id,ProcessName,WorkingSet64,Responding | ConvertTo-Json -Compress'
      );
      return out
        ? parseWinProcessesJson(out, ramTotalBytes)
        : { totalCount: 0, runningCount: 0, items: [] };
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

