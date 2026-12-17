import assert from 'node:assert/strict';
import test from 'node:test';
import { filterAndSortProcesses } from '../public/js/processes.js';

const SAMPLE_PROCS = [
  { pid: 10, user: 'root', state: 'S', cpuPct: 1.2, memPct: 0.5, rssBytes: 1024, command: 'systemd' },
  { pid: 220, user: 'emenace', state: 'R', cpuPct: 18.4, memPct: 4.2, rssBytes: 81920, command: 'node dashboard' },
  { pid: 305, user: 'postgres', state: 'S', cpuPct: 6.5, memPct: 9.1, rssBytes: 163840, command: 'postgres writer' }
];

test('filterAndSortProcesses filters by command, user, or PID and sorts numerically/alphabetically', () => {
  const byCpuDesc = filterAndSortProcesses(SAMPLE_PROCS, { sortKey: 'cpuPct', sortDir: 'desc' });
  assert.deepEqual(
    byCpuDesc.map((p) => p.pid),
    [220, 305, 10]
  );

  const byRssAsc = filterAndSortProcesses(SAMPLE_PROCS, { sortKey: 'rssBytes', sortDir: 'asc' });
  assert.deepEqual(
    byRssAsc.map((p) => p.pid),
    [10, 220, 305]
  );

  const byUserAsc = filterAndSortProcesses(SAMPLE_PROCS, { sortKey: 'user', sortDir: 'asc' });
  assert.deepEqual(
    byUserAsc.map((p) => p.user),
    ['emenace', 'postgres', 'root']
  );

  const filtered = filterAndSortProcesses(SAMPLE_PROCS, { query: 'node' });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].pid, 220);

  const byPidQuery = filterAndSortProcesses(SAMPLE_PROCS, { query: '305' });
  assert.equal(byPidQuery.length, 1);
  assert.equal(byPidQuery[0].user, 'postgres');
});

