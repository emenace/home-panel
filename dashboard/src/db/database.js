import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DEFAULT_SETTINGS = {
  offline_timeout_sec: 15,
  retention_hours: 24,
  cpu_warn_pct: 85,
  ram_warn_pct: 90,
  disk_warn_pct: 90,
  temp_warn_c: 80,
  default_traffic_quota_gb: 1000
};

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS servers (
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
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS telemetry_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  ts INTEGER NOT NULL,
  cpu_pct REAL,
  ram_used_bytes INTEGER,
  ram_total_bytes INTEGER,
  temp_c REAL,
  temp_reason TEXT,
  rx_bps REAL,
  tx_bps REAL,
  rx_month_bytes INTEGER,
  tx_month_bytes INTEGER,
  month_key TEXT,
  load_1m REAL,
  load_5m REAL,
  load_15m REAL,
  disks_json TEXT,
  sensors_json TEXT,
  docker_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_samples_server_ts
  ON telemetry_samples(server_id, ts DESC);

CREATE TABLE IF NOT EXISTS process_snapshots (
  server_id TEXT PRIMARY KEY REFERENCES servers(id) ON DELETE CASCADE,
  ts INTEGER NOT NULL,
  total_count INTEGER NOT NULL,
  running_count INTEGER NOT NULL,
  processes_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS commands (
  id TEXT PRIMARY KEY,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'dry-run',
  status TEXT NOT NULL DEFAULT 'queued',
  requested_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  acked_at INTEGER,
  result_message TEXT
);

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  rule_key TEXT NOT NULL,
  severity TEXT NOT NULL,
  message TEXT NOT NULL,
  metric_value REAL,
  threshold_value REAL,
  created_at INTEGER NOT NULL,
  acknowledged_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_alerts_open
  ON alerts(acknowledged_at, created_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA_SQL);

  // Backfill sort_order on existing databases created before draggable server ordering.
  const serverCols = db.prepare('PRAGMA table_info(servers)').all();
  if (!serverCols.some((c) => c.name === 'sort_order')) {
    db.exec('ALTER TABLE servers ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;');
    const existingRows = db.prepare('SELECT id FROM servers ORDER BY created_at ASC').all();
    const updateOrder = db.prepare('UPDATE servers SET sort_order = ? WHERE id = ?');
    existingRows.forEach((row, idx) => updateOrder.run(idx, row.id));
  }

  const seedStmt = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  const now = Date.now();
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    seedStmt.run(key, String(value), now);
  }

  return db;
}

