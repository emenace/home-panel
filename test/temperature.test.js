import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTemperatureCollector,
  normalizeTempValue
} from '../src/collectors/temperature.js';

test('normalizeTempValue handles millidegrees and rejects invalid readings', () => {
  assert.equal(normalizeTempValue('46500'), 46.5);
  assert.equal(normalizeTempValue('52.4'), 52.4);
  assert.equal(normalizeTempValue('0'), null);
  assert.equal(normalizeTempValue('-12000'), null);
});

test('createTemperatureCollector returns honest unavailable object when no sensors exist', async () => {
  const collect = createTemperatureCollector({
    readdir: async () => {
      throw new Error('ENOENT');
    },
    readFile: async () => {
      throw new Error('ENOENT');
    }
  });

  const res = await collect();
  assert.equal(res.available, false);
  assert.equal(res.primaryC, null);
  assert.equal(res.peakC, null);
  assert.match(res.reason, /no thermal sensors/i);
  assert.deepEqual(res.sensors, []);
});

test('createTemperatureCollector reads hwmon and picks package sensor as primary', async () => {
  const fsMap = new Map([
    ['/sys/class/hwmon', ['hwmon0']],
    ['/sys/class/hwmon/hwmon0', ['name', 'temp1_input', 'temp1_label', 'temp2_input', 'temp2_label']],
    ['/sys/class/thermal', []]
  ]);
  const files = new Map([
    ['/sys/class/hwmon/hwmon0/name', 'coretemp\n'],
    ['/sys/class/hwmon/hwmon0/temp1_input', '49000\n'],
    ['/sys/class/hwmon/hwmon0/temp1_label', 'Package id 0\n'],
    ['/sys/class/hwmon/hwmon0/temp2_input', '53000\n'],
    ['/sys/class/hwmon/hwmon0/temp2_label', 'NVMe Composite\n']
  ]);

  const collect = createTemperatureCollector({
    readdir: async (dir) => {
      if (!fsMap.has(dir)) throw new Error('ENOENT');
      return fsMap.get(dir);
    },
    readFile: async (file) => {
      if (!files.has(file)) throw new Error('ENOENT');
      return files.get(file);
    }
  });

  const res = await collect();
  assert.equal(res.available, true);
  assert.equal(res.primaryC, 49);
  assert.equal(res.peakC, 53);
  assert.equal(res.sensors.length, 2);
});
