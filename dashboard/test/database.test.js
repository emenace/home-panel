import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { openDatabase, DEFAULT_SETTINGS } from '../src/db/database.js';
import { createRepository } from '../src/db/repository.js';
import { hashAgentToken } from '../src/server/auth.js';

test('database seeds default settings and supports updates', () => {
  const db = openDatabase(':memory:');
  const repo = createRepository(db);

  const initial = repo.getSettings();
  assert.deepEqual(initial, DEFAULT_SETTINGS);

  const updated = repo.updateSettings({ cpu_warn_pct: 92, retention_hours: 48 });
  assert.equal(updated.cpu_warn_pct, 92);
  assert.equal(updated.retention_hours, 48);
  assert.equal(updated.offline_timeout_sec, 15);
  db.close();
});

test('repository manages server lifecycle, telemetry, processes, commands, and cascade delete', () => {
  const db = openDatabase(':memory:');
  const repo = createRepository(db);
  const now = 1_700_000_000_000;

  const created = repo.createServer({
    id: 'srv-1',
    name: 'homelab-node',
    trafficQuotaGb: 500,
    tokenHash: hashAgentToken('tok-1'),
    now
  });
  assert.equal(created.status, 'pending');
  assert.equal(created.trafficQuotaGb, 500);

  repo.registerAgentProfile(
    'srv-1',
    {
      osName: 'Ubuntu 24.04',
      arch: 'x64',
      cpuModel: 'AMD Ryzen 5',
      cpuCores: 6,
      ramTotalBytes: 16 * 1024 ** 3,
      storageTotalBytes: 256 * 1024 ** 3,
      primaryIp: '192.168.1.50',
      agentVersion: '1.0.0',
      uptimeSec: 1200
    },
    now + 1000
  );

  repo.insertTelemetrySample(
    'srv-1',
    {
      ts: now + 2000,
      cpuPct: 31.5,
      ramUsedBytes: 4 * 1024 ** 3,
      ramTotalBytes: 16 * 1024 ** 3,
      tempC: 49.2,
      rxBps: 120000,
      txBps: 45000,
      rxMonthBytes: 1000000,
      txMonthBytes: 500000,
      monthKey: '2026-12',
      disks: [{ mount: '/', fs: 'ext4', usedPct: 42 }]
    },
    now + 2000
  );

  repo.insertTelemetrySample(
    'srv-1',
    {
      ts: now + 5000,
      cpuPct: 44.0,
      ramUsedBytes: 5 * 1024 ** 3,
      ramTotalBytes: 16 * 1024 ** 3
    },
    now + 5000
  );

  const history = repo.getTelemetryHistory('srv-1', 60, now + 6000);
  assert.equal(history.length, 2);
  assert.equal(history[0].cpuPct, 31.5);
  assert.equal(history[1].cpuPct, 44.0);

  const pruned = repo.pruneTelemetry(now + 3000);
  assert.equal(pruned, 1);
  assert.equal(repo.getTelemetryHistory('srv-1', 60, now + 6000).length, 1);

  repo.upsertProcessSnapshot(
    'srv-1',
    {
      ts: now + 5000,
      totalCount: 2,
      runningCount: 1,
      processes: [
        { pid: 10, user: 'root', state: 'R', cpuPct: 12.1, memPct: 1.5, rssBytes: 102400, command: 'node' },
        { pid: 20, user: 'root', state: 'S', cpuPct: 0.2, memPct: 0.4, rssBytes: 40960, command: 'sshd' }
      ]
    },
    now + 5000
  );
  assert.equal(repo.getProcessSnapshot('srv-1').processes.length, 2);

  const cmd = repo.createCommand({
    id: 'cmd-1',
    serverId: 'srv-1',
    action: 'restart',
    requestedBy: 'admin',
    now: now + 5500
  });
  assert.equal(cmd.mode, 'dry-run');
  assert.equal(cmd.status, 'queued');

  const claimed = repo.claimQueuedCommands('srv-1');
  assert.equal(claimed.length, 1);
  assert.equal(claimed[0].status, 'dispatched');
  assert.equal(repo.claimQueuedCommands('srv-1').length, 0);

  const acked = repo.ackCommand('srv-1', 'cmd-1', {
    status: 'acknowledged',
    message: 'dry-run logged',
    now: now + 6000
  });
  assert.equal(acked.status, 'acknowledged');
  assert.equal(acked.resultMessage, 'dry-run logged');

  const alert = repo.createAlert({
    serverId: 'srv-1',
    ruleKey: 'cpu_high',
    severity: 'warning',
    message: 'CPU high',
    metricValue: 90,
    thresholdValue: 85,
    now: now + 6000
  });
  assert.equal(repo.countOpenAlerts(), 1);
  assert.equal(repo.hasOpenAlert('srv-1', 'cpu_high'), true);

  repo.ackAlert(alert.id, now + 6500);
  assert.equal(repo.countOpenAlerts(), 0);

  const stale = repo.markStaleServersShutdown(now + 10000, now + 20000);
  assert.equal(stale.length, 1);
  assert.equal(repo.getServerById('srv-1').status, 'shutdown');

  assert.equal(repo.deleteServer('srv-1'), true);
  assert.equal(repo.getServerById('srv-1'), null);
  assert.equal(repo.getProcessSnapshot('srv-1'), null);
  db.close();
});

test('repository assigns incremental sort_order and reorders servers atomically', () => {
  const db = openDatabase(':memory:');
  const repo = createRepository(db);
  const now = 1_700_000_000_000;

  repo.createServer({ id: 'srv-a', name: 'alpha', tokenHash: hashAgentToken('a'), now });
  repo.createServer({ id: 'srv-b', name: 'beta', tokenHash: hashAgentToken('b'), now: now + 10 });
  repo.createServer({ id: 'srv-c', name: 'gamma', tokenHash: hashAgentToken('c'), now: now + 20 });

  assert.deepEqual(
    repo.listServers().map((s) => [s.id, s.sortOrder]),
    [
      ['srv-a', 0],
      ['srv-b', 1],
      ['srv-c', 2]
    ]
  );

  // Unknown IDs are ignored and omitted existing servers stay at the tail.
  const reordered = repo.reorderServers(['srv-c', 'missing-id', 'srv-a'], now + 30);
  assert.deepEqual(
    reordered.map((s) => [s.id, s.sortOrder]),
    [
      ['srv-c', 0],
      ['srv-a', 1],
      ['srv-b', 2]
    ]
  );
  assert.deepEqual(
    repo.listServers().map((s) => s.id),
    ['srv-c', 'srv-a', 'srv-b']
  );
  db.close();
});

test('openDatabase migrates legacy servers table by backfilling sort_order', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hp-db-mig-'));
  const dbFile = path.join(tmpDir, 'legacy.db');
  try {
    const legacyDb = new DatabaseSync(dbFile);
    legacyDb.exec(`
      CREATE TABLE servers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        token_hash TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        traffic_quota_gb REAL,
        os_name TEXT,
        arch TEXT,
        cpu_model TEXT,
        cpu_cores INTEGER,
        ram_total_bytes INTEGER,
        storage_total_bytes INTEGER,
        primary_ip TEXT,
        agent_version TEXT,
        uptime_sec INTEGER,
        last_seen_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      INSERT INTO servers (id, name, token_hash, created_at, updated_at)
      VALUES ('s2', 'second', 'h2', 2000, 2000), ('s1', 'first', 'h1', 1000, 1000);
    `);
    legacyDb.close();

    const db = openDatabase(dbFile);
    const repo = createRepository(db);
    assert.deepEqual(
      repo.listServers().map((s) => [s.id, s.sortOrder]),
      [
        ['s1', 0],
        ['s2', 1]
      ]
    );
    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

