import assert from 'node:assert/strict';
import test from 'node:test';
import { computeCpuDeltaPct } from '../src/collectors/common.js';
import {
  parseOsRelease,
  parseProcMeminfo,
  parseProcMounts,
  parseProcNetDev,
  parseProcPidStat,
  parseProcStat
} from '../src/collectors/linux.js';
import {
  parseDfOutput,
  parseNetstatIbn,
  parsePsOutput,
  parseVmStat
} from '../src/collectors/darwin.js';
import {
  parseLhmHttpJson,
  parseWinDisksJson,
  parseWinNetStatsJson,
  parseWinProcessesJson,
  parseWinThermalJson
} from '../src/collectors/win32.js';
import { parseDockerContainers } from '../src/collectors/docker.js';

test('Linux pure parsers decode /etc/os-release, /proc/stat, meminfo, net/dev, mounts, and pid stat', () => {
  assert.equal(
    parseOsRelease('NAME="Ubuntu"\nPRETTY_NAME="Ubuntu 24.04.1 LTS"\n'),
    'Ubuntu 24.04.1 LTS'
  );

  const cpu1 = parseProcStat('cpu  100 0 50 850 0 0 0 0 0 0\n');
  const cpu2 = parseProcStat('cpu  200 0 100 1700 0 0 0 0 0 0\n');
  assert.equal(computeCpuDeltaPct(cpu1, cpu2), 15.0);

  const mem = parseProcMeminfo('MemTotal:       16384000 kB\nMemAvailable:    8192000 kB\n');
  assert.equal(mem.ramTotalBytes, 16384000 * 1024);
  assert.equal(mem.ramUsedBytes, 8192000 * 1024);

  const net = parseProcNetDev(
    'Inter-|   Receive\n face |bytes\n    lo: 999999 0 0 0 0 0 0 0 999999\n  eth0: 1500 0 0 0 0 0 0 0 3500\n'
  );
  assert.deepEqual(net, { rxBytes: 1500, txBytes: 3500 });

  const mounts = parseProcMounts(
    'proc /proc proc rw 0 0\n/dev/nvme0n1p2 / ext4 rw 0 0\n/dev/nvme0n1p1 /boot/efi vfat rw 0 0\n'
  );
  assert.equal(mounts.length, 2);
  assert.equal(mounts[0].mount, '/');

  const pidStat = parseProcPidStat('421 (node (worker)) S 1 421 421 0 -1 4194304 10 0 0 0 150 50 0 0 20 0 4 0 100 1024000 512');
  assert.equal(pidStat.pid, 421);
  assert.equal(pidStat.comm, 'node (worker)');
  assert.equal(pidStat.cpuTicks, 200);
  assert.equal(pidStat.rssPages, 512);
});

test('macOS pure parsers decode vm_stat, df, netstat, and ps output', () => {
  const vm = parseVmStat(
    'Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages active: 1000.\nPages wired down: 500.\nPages occupied by compressor: 500.\n',
    64 * 1024 * 1024
  );
  assert.equal(vm.ramUsedBytes, 2000 * 16384);

  const disks = parseDfOutput(
    'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/disk3s1 1000 400 600 40% /\ndevfs 10 10 0 100% /dev\n'
  );
  assert.equal(disks.length, 1);
  assert.equal(disks[0].mount, '/');
  assert.equal(disks[0].usedPct, 40);

  const net = parseNetstatIbn(
    'Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll\nlo0 16384 <Link#1> - 10 0 9000 10 0 9000 0\nen0 1500 <Link#6> - 10 0 4000 10 0 2500 0\n'
  );
  assert.deepEqual(net, { rxBytes: 4000, txBytes: 2500 });

  const ps = parsePsOutput(
    'PID USER STAT %CPU %MEM RSS COMMAND\n  120 root Rs 14.5 2.1 20480 /usr/bin/node\n  121 bob S 0.5 1.0 10240 sshd\n'
  );
  assert.equal(ps.totalCount, 2);
  assert.equal(ps.runningCount, 1);
  assert.equal(ps.items[0].pid, 120);
});

test('Windows pure parsers decode PowerShell JSON for disks, net, thermal, and processes', () => {
  const disks = parseWinDisksJson(JSON.stringify({ Name: 'C', Used: 4000, Free: 6000 }));
  assert.equal(disks.length, 1);
  assert.equal(disks[0].mount, 'C:\\');
  assert.equal(disks[0].usedPct, 40);

  const net = parseWinNetStatsJson(JSON.stringify([{ ReceivedBytes: 100, SentBytes: 200 }, { ReceivedBytes: 50, SentBytes: 25 }]));
  assert.deepEqual(net, { rxBytes: 150, txBytes: 225 });
  assert.equal(parseWinNetStatsJson('[]'), null);

  const therm = parseWinThermalJson(JSON.stringify({ InstanceName: 'ACPI\\TZ00', CurrentTemperature: 3182 }));
  assert.equal(therm.tempC, 45.1);

  const lhm = parseWinThermalJson(
    JSON.stringify([
      { Source: 'root/LibreHardwareMonitor', Label: 'GPU Core', TempC: 41.0 },
      { Source: 'root/LibreHardwareMonitor', Label: 'CPU Package', TempC: 54.5 }
    ])
  );
  assert.equal(lhm.tempC, 54.5);

  const stubAcpi = parseWinThermalJson(
    JSON.stringify([
      { Source: 'ACPI', InstanceName: 'ACPI\\ThermalZone\\TZ10_0', CurrentTemperature: 2900 },
      { Source: 'ACPI', InstanceName: 'ACPI\\ThermalZone\\UAD0_0', CurrentTemperature: 2900 }
    ])
  );
  assert.equal(stubAcpi.tempC, null);
  assert.equal(stubAcpi.sensors.length, 0);

  const procs = parseWinProcessesJson(
    JSON.stringify([{ Id: 88, ProcessName: 'node', WorkingSet64: 104857600, Responding: true }]),
    1048576000
  );
  assert.equal(procs.items[0].command, 'node');
  assert.equal(procs.items[0].memPct, 10);

  const lhmHttp = parseLhmHttpJson({
    Text: 'Computer',
    Children: [
      {
        Text: 'AMD Ryzen 5 5600',
        ImageURL: 'images_icon/cpu.png',
        Children: [
          {
            Text: 'Temperatures',
            Children: [
              { Text: 'Core (Tctl/Tdie)', Value: '52,5 °C' },
              { Text: 'CPU Package', Value: '51.0 °C' }
            ]
          }
        ]
      },
      {
        Text: 'NVMe SSD',
        Children: [
          {
            Text: 'Temperatures',
            Children: [{ Text: 'Temperature', Value: '36.0 °C' }]
          }
        ]
      }
    ]
  });
  assert.equal(lhmHttp.tempC, 52.5);
  assert.equal(lhmHttp.sensors.length, 2);
  assert.equal(parseLhmHttpJson({ Text: 'Empty', Children: [] }), null);
});

test('Docker parser maps container states and resource percentages', () => {
  const containers = parseDockerContainers(
    [
      { Id: 'abcdef1234567890', Names: ['/web-proxy'], State: 'running', Status: 'Up 2 hours' },
      { Id: '1122334455667788', Names: ['/backup-job'], State: 'exited', Status: 'Exited (0)' }
    ],
    {
      abcdef1234567890: {
        cpu_stats: { cpu_usage: { total_usage: 50000000 }, system_cpu_usage: 1000000000, online_cpus: 2 },
        precpu_stats: { cpu_usage: { total_usage: 40000000 }, system_cpu_usage: 900000000 },
        memory_stats: { usage: 100, limit: 1000 }
      }
    }
  );
  assert.equal(containers.length, 2);
  assert.equal(containers[0].name, 'web-proxy');
  assert.equal(containers[0].state, 'active');
  assert.equal(containers[0].cpuPct, 20);
  assert.equal(containers[0].memPct, 10);
  assert.equal(containers[1].state, 'shutdown');
});

