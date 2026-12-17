import fs from 'node:fs/promises';
import path from 'node:path';

const PRIMARY_LABEL_PATTERN =
  /x86_pkg_temp|package|coretemp|k10temp|tctl|cpu[-_ ]?thermal|soc[-_ ]?thermal|cpu/i;

export function normalizeTempValue(rawText) {
  const value = Number.parseFloat(String(rawText).trim());
  if (!Number.isFinite(value)) return null;
  const celsius = value >= 1000 ? value / 1000 : value;
  if (celsius <= 0 || celsius > 150) return null;
  return Math.round(celsius * 10) / 10;
}

export function selectPrimarySensor(sensors) {
  if (!sensors.length) return null;
  const preferred = sensors.find((s) => PRIMARY_LABEL_PATTERN.test(s.label));
  if (preferred) return preferred;
  return sensors.reduce((best, s) => (s.celsius > best.celsius ? s : best), sensors[0]);
}

async function safeReadTrim(readFile, filePath) {
  try {
    return (await readFile(filePath, 'utf8')).trim();
  } catch {
    return null;
  }
}

async function readHwmonSensors(readdir, readFile) {
  const baseDir = '/sys/class/hwmon';
  let entries = [];
  try {
    entries = await readdir(baseDir);
  } catch {
    return [];
  }

  const sensors = [];
  for (const dir of entries.sort()) {
    const hwmonPath = path.join(baseDir, dir);
    let files = [];
    try {
      files = await readdir(hwmonPath);
    } catch {
      continue;
    }

    const chipName = (await safeReadTrim(readFile, path.join(hwmonPath, 'name'))) || dir;
    const inputFiles = files.filter((f) => /^temp\d+_input$/.test(f)).sort();

    for (const inputFile of inputFiles) {
      const prefix = inputFile.replace(/_input$/, '');
      const raw = await safeReadTrim(readFile, path.join(hwmonPath, inputFile));
      const celsius = raw !== null ? normalizeTempValue(raw) : null;
      if (celsius === null) continue;

      const labelText = await safeReadTrim(
        readFile,
        path.join(hwmonPath, `${prefix}_label`)
      );
      const label = labelText ? `${chipName}: ${labelText}` : `${chipName} ${prefix}`;
      sensors.push({ id: `${dir}/${prefix}`, label, celsius });
    }
  }
  return sensors;
}

async function readThermalZoneSensors(readdir, readFile) {
  const baseDir = '/sys/class/thermal';
  let entries = [];
  try {
    entries = await readdir(baseDir);
  } catch {
    return [];
  }

  const zones = entries.filter((e) => /^thermal_zone\d+$/.test(e)).sort();
  const sensors = [];
  for (const zone of zones) {
    const zonePath = path.join(baseDir, zone);
    const raw = await safeReadTrim(readFile, path.join(zonePath, 'temp'));
    const celsius = raw !== null ? normalizeTempValue(raw) : null;
    if (celsius === null) continue;

    const zoneType = (await safeReadTrim(readFile, path.join(zonePath, 'type'))) || zone;
    sensors.push({ id: zone, label: zoneType, celsius });
  }
  return sensors;
}

export function createTemperatureCollector({
  readdir = fs.readdir,
  readFile = fs.readFile
} = {}) {
  return async function collectTemperature() {
    const [hwmonSensors, thermalSensors] = await Promise.all([
      readHwmonSensors(readdir, readFile),
      readThermalZoneSensors(readdir, readFile)
    ]);

    // Prefer hwmon labels when available; keep thermal_zone entries whose label is distinct.
    const seenLabels = new Set(hwmonSensors.map((s) => s.label.toLowerCase()));
    const sensors = [...hwmonSensors];
    for (const s of thermalSensors) {
      if (!seenLabels.has(s.label.toLowerCase())) {
        sensors.push(s);
        seenLabels.add(s.label.toLowerCase());
      }
    }

    if (!sensors.length) {
      return {
        available: false,
        primaryC: null,
        peakC: null,
        reason: 'No thermal sensors exposed by this host kernel.',
        sensors: []
      };
    }

    const primary = selectPrimarySensor(sensors);
    const peakC = Math.max(...sensors.map((s) => s.celsius));

    return {
      available: true,
      primaryC: primary.celsius,
      peakC,
      reason: null,
      sensors
    };
  };
}
