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
  let found = 0;
  for (const row of rows) {
    const rx = Number(row.ReceivedBytes);
    const tx = Number(row.SentBytes);
    if (Number.isFinite(rx)) {
      rxBytes += rx;
      found += 1;
    }
    if (Number.isFinite(tx)) {
      txBytes += tx;
      found += 1;
    }
  }
  return found > 0 ? { rxBytes, txBytes } : null;
}

const CPU_LHM_RE = /cpu\s*package|tctl|tdie|core\s*(max|average)|cpu\s*core|cpu/i;
const CPU_ACPI_RE = /cpu|proc|thrm|tz00|tz01/i;
const CPU_NODE_RE = /intel|amd|ryzen|xeon|epyc|celeron|pentium|core\s*i\d|\bcpu\b/i;

function isPlausibleCpuTemp(tempC) {
  return typeof tempC === 'number' && Number.isFinite(tempC) && tempC >= 20 && tempC <= 130;
}

export function parseLhmHttpJson(data) {
  if (!data || typeof data !== 'object') return null;
  const collected = [];

  function walk(node, inCpuNode, inTempGroup) {
    if (!node || typeof node !== 'object') return;
    const text = String(node.Text || '');
    const img = String(node.ImageURL || '');
    const nextCpu = inCpuNode || img.includes('cpu.png') || CPU_NODE_RE.test(text);
    const nextTemp = inTempGroup || /^temperatures$/i.test(text.trim());

    if (nextTemp && typeof node.Value === 'string') {
      const m = /(-?\d+(?:[.,]\d+)?)\s*(?:°\s*C|C)\b/i.exec(node.Value);
      if (m) {
        const tempC = Number(Number.parseFloat(m[1].replace(',', '.')).toFixed(1));
        if (isPlausibleCpuTemp(tempC)) {
          collected.push({ label: text || 'CPU Sensor', tempC, inCpuNode: nextCpu });
        }
      }
    }

    if (Array.isArray(node.Children)) {
      for (const child of node.Children) {
        walk(child, nextCpu, nextTemp);
      }
    }
  }

  walk(data, false, false);
  const cpuSensors = collected.filter((s) => s.inCpuNode || CPU_LHM_RE.test(s.label));
  if (cpuSensors.length === 0) return null;

  const primary =
    cpuSensors.find((s) => s.inCpuNode && CPU_LHM_RE.test(s.label)) ||
    cpuSensors.find((s) => s.inCpuNode) ||
    cpuSensors[0];

  return {
    tempC: primary.tempC,
    tempReason: null,
    sensors: cpuSensors.slice(0, 16).map(({ label, tempC }) => ({ label, tempC }))
  };
}

export function parseWinThermalJson(jsonText) {
  const rows = toArray(JSON.parse(jsonText));
  const hwSensors = [];
  const acpiCpuSensors = [];

  for (const row of rows) {
    if (typeof row.TempC === 'number' || (row.Label && row.TempC !== undefined)) {
      const tempC = Number(Number(row.TempC).toFixed(1));
      const label = String(row.Label || 'CPU Sensor');
      if (isPlausibleCpuTemp(tempC)) {
        hwSensors.push({ label, tempC });
      }
      continue;
    }

    const tenthsKelvin = Number(row.CurrentTemperature);
    if (!Number.isFinite(tenthsKelvin) || tenthsKelvin <= 0) continue;
    const tempC = Number((tenthsKelvin / 10 - 273.15).toFixed(1));
    const label = String(row.InstanceName || 'ACPI Zone');
    // Reject BIOS stub thermal zones (e.g. TZ10/UAD0 stuck at 2900 dK = 16.9 C).
    if (CPU_ACPI_RE.test(label) && isPlausibleCpuTemp(tempC)) {
      acpiCpuSensors.push({ label, tempC });
    }
  }

  if (hwSensors.length > 0) {
    const primary = hwSensors.find((s) => CPU_LHM_RE.test(s.label)) || hwSensors[0];
    return { tempC: primary.tempC, tempReason: null, sensors: hwSensors.slice(0, 16) };
  }

  if (acpiCpuSensors.length > 0) {
    return { tempC: acpiCpuSensors[0].tempC, tempReason: null, sensors: acpiCpuSensors.slice(0, 16) };
  }

  return {
    tempC: null,
    tempReason:
      'No CPU temperature sensor available (enable LibreHardwareMonitor Remote Web Server on port 8085)',
    sensors: []
  };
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

async function runPowerShell(script, timeoutMs = 15000) {
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 }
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
      return out ? parseWinNetStatsJson(out) : null;
    } catch {
      return null;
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
    const lhmUrl = process.env.LHM_URL || 'http://127.0.0.1:8085/data.json';
    try {
      const res = await fetch(lhmUrl, { signal: AbortSignal.timeout(1500) });
      if (res.ok) {
        const parsed = parseLhmHttpJson(await res.json());
        if (parsed) return parsed;
      }
    } catch {
      // Fall back to WMI when LibreHardwareMonitor HTTP server is not enabled.
    }

    try {
      const script = [
        '$s=@()',
        "foreach($ns in 'root/LibreHardwareMonitor','root/OpenHardwareMonitor'){try{$rows=Get-CimInstance -Namespace $ns -ClassName Sensor -Filter \"SensorType='Temperature'\" -ErrorAction Stop;foreach($r in $rows){$s+=[pscustomobject]@{Source=$ns;Label=$r.Name;TempC=[double]$r.Value}}}catch{}}",
        "if($s.Count -eq 0){try{$rows=Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop;foreach($r in $rows){$s+=[pscustomobject]@{Source='ACPI';InstanceName=$r.InstanceName;CurrentTemperature=$r.CurrentTemperature}}}catch{}}",
        '$s|ConvertTo-Json -Compress'
      ].join(';');
      const out = await runPowerShell(script);
      if (!out || out === 'null' || out === '[]') {
        return {
          tempC: null,
          tempReason:
            'No CPU temperature sensor available (enable LibreHardwareMonitor Remote Web Server on port 8085)',
          sensors: []
        };
      }
      return parseWinThermalJson(out);
    } catch {
      return {
        tempC: null,
        tempReason:
          'Windows CPU temperature unavailable (enable LibreHardwareMonitor Remote Web Server on port 8085)',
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

