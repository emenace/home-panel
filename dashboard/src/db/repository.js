import { DEFAULT_SETTINGS } from './database.js';

function parseJson(raw, fallback = null) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function serializeJson(value) {
  if (value === null || value === undefined) return null;
  return JSON.stringify(value);
}

function mapServerRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    trafficQuotaGb: row.traffic_quota_gb,
    osName: row.os_name,
    arch: row.arch,
    cpuModel: row.cpu_model,
    cpuCores: row.cpu_cores,
    ramTotalBytes: row.ram_total_bytes,
    storageTotalBytes: row.storage_total_bytes,
    primaryIp: row.primary_ip,
    agentVersion: row.agent_version,
    uptimeSec: row.uptime_sec,
    lastSeenAt: row.last_seen_at,
    sortOrder: row.sort_order ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapSampleRow(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    serverId: row.server_id,
    ts: row.ts,
    cpuPct: row.cpu_pct,
    ramUsedBytes: row.ram_used_bytes,
    ramTotalBytes: row.ram_total_bytes,
    tempC: row.temp_c,
    tempReason: row.temp_reason,
    rxBps: row.rx_bps,
    txBps: row.tx_bps,
    rxMonthBytes: row.rx_month_bytes,
    txMonthBytes: row.tx_month_bytes,
    monthKey: row.month_key,
    load1m: row.load_1m,
    load5m: row.load_5m,
    load15m: row.load_15m,
    disks: parseJson(row.disks_json, null),
    sensors: parseJson(row.sensors_json, null),
    docker: parseJson(row.docker_json, null)
  };
}

function mapCommandRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    serverId: row.server_id,
    action: row.action,
    mode: row.mode,
    status: row.status,
    requestedBy: row.requested_by,
    createdAt: row.created_at,
    ackedAt: row.acked_at,
    resultMessage: row.result_message
  };
}

function mapAlertRow(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    serverId: row.server_id,
    serverName: row.server_name ?? null,
    ruleKey: row.rule_key,
    severity: row.severity,
    message: row.message,
    metricValue: row.metric_value,
    thresholdValue: row.threshold_value,
    createdAt: row.created_at,
    acknowledgedAt: row.acknowledged_at
  };
}

export function createRepository(db) {
  const stmts = {
    getAllSettings: db.prepare('SELECT key, value FROM settings'),
    upsertSetting: db.prepare(`
      INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `),

    listServers: db.prepare(`
      SELECT s.*,
        p.total_count AS process_count
      FROM servers s
      LEFT JOIN process_snapshots p ON p.server_id = s.id
      ORDER BY s.sort_order ASC, s.created_at ASC
    `),
    getServerById: db.prepare('SELECT * FROM servers WHERE id = ?'),
    getServerByTokenHash: db.prepare('SELECT * FROM servers WHERE token_hash = ?'),
    insertServer: db.prepare(`
      INSERT INTO servers (id, name, token_hash, status, traffic_quota_gb, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, 'pending', ?, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM servers), ?, ?)
    `),
    updateServerOrder: db.prepare(`
      UPDATE servers
      SET sort_order = ?, updated_at = ?
      WHERE id = ?
    `),
    updateServerMeta: db.prepare(`
      UPDATE servers
      SET name = ?, traffic_quota_gb = ?, updated_at = ?
      WHERE id = ?
    `),
    rotateServerToken: db.prepare(`
      UPDATE servers
      SET token_hash = ?, updated_at = ?
      WHERE id = ?
    `),
    deleteServer: db.prepare('DELETE FROM servers WHERE id = ?'),

    registerAgentProfile: db.prepare(`
      UPDATE servers
      SET status = 'active',
          os_name = COALESCE(?, os_name),
          arch = COALESCE(?, arch),
          cpu_model = COALESCE(?, cpu_model),
          cpu_cores = COALESCE(?, cpu_cores),
          ram_total_bytes = COALESCE(?, ram_total_bytes),
          storage_total_bytes = COALESCE(?, storage_total_bytes),
          primary_ip = COALESCE(?, primary_ip),
          agent_version = COALESCE(?, agent_version),
          uptime_sec = COALESCE(?, uptime_sec),
          last_seen_at = ?,
          updated_at = ?
      WHERE id = ?
    `),
    touchServerTelemetry: db.prepare(`
      UPDATE servers
      SET status = 'active',
          uptime_sec = COALESCE(?, uptime_sec),
          storage_total_bytes = COALESCE(?, storage_total_bytes),
          primary_ip = COALESCE(?, primary_ip),
          ram_total_bytes = COALESCE(?, ram_total_bytes),
          last_seen_at = ?,
          updated_at = ?
      WHERE id = ?
    `),

    insertTelemetry: db.prepare(`
      INSERT INTO telemetry_samples (
        server_id, ts, cpu_pct, ram_used_bytes, ram_total_bytes,
        temp_c, temp_reason, rx_bps, tx_bps, rx_month_bytes, tx_month_bytes,
        month_key, load_1m, load_5m, load_15m, disks_json, sensors_json, docker_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
    getLatestTelemetry: db.prepare(`
      SELECT * FROM telemetry_samples
      WHERE server_id = ?
      ORDER BY ts DESC, id DESC
      LIMIT 1
    `),
    getTelemetryHistory: db.prepare(`
      SELECT * FROM telemetry_samples
      WHERE server_id = ? AND ts >= ?
      ORDER BY ts ASC, id ASC
    `),
    getChartHistory: db.prepare(`
      SELECT ts, cpu_pct, ram_used_bytes, ram_total_bytes, rx_bps, tx_bps
      FROM telemetry_samples
      WHERE server_id = ?
      ORDER BY ts DESC, id DESC
      LIMIT ?
    `),
    pruneTelemetry: db.prepare('DELETE FROM telemetry_samples WHERE ts < ?'),

    upsertProcessSnapshot: db.prepare(`
      INSERT INTO process_snapshots (server_id, ts, total_count, running_count, processes_json)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(server_id) DO UPDATE SET
        ts = excluded.ts,
        total_count = excluded.total_count,
        running_count = excluded.running_count,
        processes_json = excluded.processes_json
    `),
    getProcessSnapshot: db.prepare('SELECT * FROM process_snapshots WHERE server_id = ?'),

    insertCommand: db.prepare(`
      INSERT INTO commands (id, server_id, action, mode, status, requested_by, created_at)
      VALUES (?, ?, ?, 'dry-run', 'queued', ?, ?)
    `),
    listRecentCommands: db.prepare(`
      SELECT * FROM commands
      WHERE server_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `),
    selectQueuedCommands: db.prepare(`
      SELECT * FROM commands
      WHERE server_id = ? AND status = 'queued'
      ORDER BY created_at ASC
    `),
    markCommandsDispatched: db.prepare(`
      UPDATE commands
      SET status = 'dispatched'
      WHERE server_id = ? AND status = 'queued'
    `),
    ackCommand: db.prepare(`
      UPDATE commands
      SET status = ?, acked_at = ?, result_message = ?
      WHERE id = ? AND server_id = ?
    `),
    getCommandById: db.prepare('SELECT * FROM commands WHERE id = ? AND server_id = ?'),

    listAlertsAll: db.prepare(`
      SELECT a.*, s.name AS server_name
      FROM alerts a
      JOIN servers s ON s.id = a.server_id
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT 200
    `),
    listAlertsOpen: db.prepare(`
      SELECT a.*, s.name AS server_name
      FROM alerts a
      JOIN servers s ON s.id = a.server_id
      WHERE a.acknowledged_at IS NULL
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT 200
    `),
    countOpenAlerts: db.prepare(
      'SELECT COUNT(*) AS count FROM alerts WHERE acknowledged_at IS NULL'
    ),
    findOpenAlert: db.prepare(`
      SELECT id FROM alerts
      WHERE server_id = ? AND rule_key = ? AND acknowledged_at IS NULL
      LIMIT 1
    `),
    insertAlert: db.prepare(`
      INSERT INTO alerts (server_id, rule_key, severity, message, metric_value, threshold_value, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `),
    getAlertById: db.prepare(`
      SELECT a.*, s.name AS server_name
      FROM alerts a
      JOIN servers s ON s.id = a.server_id
      WHERE a.id = ?
    `),
    ackAlert: db.prepare(`
      UPDATE alerts
      SET acknowledged_at = COALESCE(acknowledged_at, ?)
      WHERE id = ?
    `),

    findStaleActiveServers: db.prepare(`
      SELECT * FROM servers
      WHERE status = 'active' AND last_seen_at IS NOT NULL AND last_seen_at < ?
    `),
    markServerShutdown: db.prepare(`
      UPDATE servers SET status = 'shutdown', updated_at = ? WHERE id = ?
    `)
  };

  return {
    getSettings() {
      const result = { ...DEFAULT_SETTINGS };
      for (const row of stmts.getAllSettings.all()) {
        if (Object.hasOwn(DEFAULT_SETTINGS, row.key)) {
          const parsed = Number(row.value);
          result[row.key] = Number.isFinite(parsed) ? parsed : DEFAULT_SETTINGS[row.key];
        }
      }
      return result;
    },

    updateSettings(patch, now = Date.now()) {
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const [key, value] of Object.entries(patch)) {
          if (Object.hasOwn(DEFAULT_SETTINGS, key)) {
            stmts.upsertSetting.run(key, String(value), now);
          }
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return this.getSettings();
    },

    listServers() {
      const rows = stmts.listServers.all();
      return rows.map((row) => {
        const server = mapServerRow(row);
        const latestRow = stmts.getLatestTelemetry.get(server.id);
        return {
          ...server,
          processCount: row.process_count ?? 0,
          latest: mapSampleRow(latestRow)
        };
      });
    },

    getServerById(id) {
      return mapServerRow(stmts.getServerById.get(id));
    },

    getServerRecordById(id) {
      return stmts.getServerById.get(id) ?? null;
    },

    getServerRecordByTokenHash(tokenHash) {
      return stmts.getServerByTokenHash.get(tokenHash) ?? null;
    },

    createServer({ id, name, trafficQuotaGb = null, tokenHash, now = Date.now() }) {
      stmts.insertServer.run(id, name, tokenHash, trafficQuotaGb, now, now);
      return this.getServerById(id);
    },

    updateServer(id, patch, now = Date.now()) {
      const existing = stmts.getServerById.get(id);
      if (!existing) return null;

      const nextName = patch.name !== undefined ? patch.name : existing.name;
      const nextQuota =
        patch.trafficQuotaGb !== undefined ? patch.trafficQuotaGb : existing.traffic_quota_gb;
      stmts.updateServerMeta.run(nextName, nextQuota, now, id);

      if (patch.tokenHash) {
        stmts.rotateServerToken.run(patch.tokenHash, now, id);
      }
      return this.getServerById(id);
    },

    deleteServer(id) {
      const result = stmts.deleteServer.run(id);
      return result.changes > 0;
    },

    reorderServers(orderedIds, now = Date.now()) {
      const current = stmts.listServers.all().map((row) => row.id);
      const currentSet = new Set(current);
      const seen = new Set();
      const nextOrder = [];
      for (const id of orderedIds) {
        if (currentSet.has(id) && !seen.has(id)) {
          seen.add(id);
          nextOrder.push(id);
        }
      }
      for (const id of current) {
        if (!seen.has(id)) {
          nextOrder.push(id);
        }
      }

      db.exec('BEGIN IMMEDIATE');
      try {
        nextOrder.forEach((id, idx) => {
          stmts.updateServerOrder.run(idx, now, id);
        });
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return this.listServers();
    },

    registerAgentProfile(id, profile, now = Date.now()) {
      stmts.registerAgentProfile.run(
        profile.osName ?? null,
        profile.arch ?? null,
        profile.cpuModel ?? null,
        profile.cpuCores ?? null,
        profile.ramTotalBytes ?? null,
        profile.storageTotalBytes ?? null,
        profile.primaryIp ?? null,
        profile.agentVersion ?? null,
        profile.uptimeSec ?? null,
        now,
        now,
        id
      );
      return this.getServerById(id);
    },

    insertTelemetrySample(serverId, sample, now = Date.now()) {
      const ts = sample.ts ?? now;
      db.exec('BEGIN IMMEDIATE');
      let sampleId;
      try {
        const res = stmts.insertTelemetry.run(
          serverId,
          ts,
          sample.cpuPct ?? null,
          sample.ramUsedBytes ?? null,
          sample.ramTotalBytes ?? null,
          sample.tempC ?? null,
          sample.tempReason ?? null,
          sample.rxBps ?? null,
          sample.txBps ?? null,
          sample.rxMonthBytes ?? null,
          sample.txMonthBytes ?? null,
          sample.monthKey ?? null,
          sample.load1m ?? null,
          sample.load5m ?? null,
          sample.load15m ?? null,
          serializeJson(sample.disks),
          serializeJson(sample.sensors),
          serializeJson(sample.docker)
        );
        sampleId = Number(res.lastInsertRowid);
        stmts.touchServerTelemetry.run(
          sample.uptimeSec ?? null,
          sample.storageTotalBytes ?? null,
          sample.primaryIp ?? null,
          sample.ramTotalBytes ?? null,
          now,
          now,
          serverId
        );
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return { id: sampleId, serverId, ...sample, ts };
    },

    getLatestTelemetry(serverId) {
      return mapSampleRow(stmts.getLatestTelemetry.get(serverId));
    },

    getTelemetryHistory(serverId, windowSec = 600, now = Date.now()) {
      const since = now - windowSec * 1000;
      return stmts.getTelemetryHistory.all(serverId, since).map(mapSampleRow);
    },

    getChartHistory(serverId, limit = 60) {
      return stmts.getChartHistory
        .all(serverId, limit)
        .reverse()
        .map((row) => ({
          ts: row.ts,
          cpuPct: row.cpu_pct,
          ramUsedBytes: row.ram_used_bytes,
          ramTotalBytes: row.ram_total_bytes,
          rxBps: row.rx_bps,
          txBps: row.tx_bps
        }));
    },

    pruneTelemetry(cutoffMs) {
      const result = stmts.pruneTelemetry.run(cutoffMs);
      return result.changes;
    },

    upsertProcessSnapshot(serverId, snapshot, now = Date.now()) {
      const ts = snapshot.ts ?? now;
      const processes = Array.isArray(snapshot.processes) ? snapshot.processes : [];
      const totalCount = snapshot.totalCount ?? processes.length;
      const runningCount =
        snapshot.runningCount ??
        processes.filter((p) => String(p.state || '').toUpperCase().startsWith('R')).length;

      stmts.upsertProcessSnapshot.run(
        serverId,
        ts,
        totalCount,
        runningCount,
        JSON.stringify(processes)
      );
      return { serverId, ts, totalCount, runningCount, processes };
    },

    getProcessSnapshot(serverId) {
      const row = stmts.getProcessSnapshot.get(serverId);
      if (!row) return null;
      return {
        serverId: row.server_id,
        ts: row.ts,
        totalCount: row.total_count,
        runningCount: row.running_count,
        processes: parseJson(row.processes_json, [])
      };
    },

    createCommand({ id, serverId, action, requestedBy, now = Date.now() }) {
      stmts.insertCommand.run(id, serverId, action, requestedBy, now);
      return mapCommandRow(stmts.getCommandById.get(id, serverId));
    },

    listRecentCommands(serverId, limit = 20) {
      return stmts.listRecentCommands.all(serverId, limit).map(mapCommandRow);
    },

    claimQueuedCommands(serverId) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const queued = stmts.selectQueuedCommands.all(serverId).map(mapCommandRow);
        if (queued.length > 0) {
          stmts.markCommandsDispatched.run(serverId);
          for (const cmd of queued) {
            cmd.status = 'dispatched';
          }
        }
        db.exec('COMMIT');
        return queued;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    ackCommand(serverId, commandId, { status, message = '', now = Date.now() }) {
      const res = stmts.ackCommand.run(status, now, message, commandId, serverId);
      if (res.changes === 0) return null;
      return mapCommandRow(stmts.getCommandById.get(commandId, serverId));
    },

    listAlerts(status = 'all') {
      const rows = status === 'open' ? stmts.listAlertsOpen.all() : stmts.listAlertsAll.all();
      return rows.map(mapAlertRow);
    },

    countOpenAlerts() {
      const row = stmts.countOpenAlerts.get();
      return row ? Number(row.count) : 0;
    },

    hasOpenAlert(serverId, ruleKey) {
      return Boolean(stmts.findOpenAlert.get(serverId, ruleKey));
    },

    createAlert({
      serverId,
      ruleKey,
      severity,
      message,
      metricValue = null,
      thresholdValue = null,
      now = Date.now()
    }) {
      const res = stmts.insertAlert.run(
        serverId,
        ruleKey,
        severity,
        message,
        metricValue,
        thresholdValue,
        now
      );
      return mapAlertRow(stmts.getAlertById.get(Number(res.lastInsertRowid)));
    },

    ackAlert(id, now = Date.now()) {
      const res = stmts.ackAlert.run(now, id);
      if (res.changes === 0) return null;
      return mapAlertRow(stmts.getAlertById.get(id));
    },

    markStaleServersShutdown(cutoffMs, now = Date.now()) {
      const staleRows = stmts.findStaleActiveServers.all(cutoffMs);
      if (staleRows.length === 0) return [];
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const row of staleRows) {
          stmts.markServerShutdown.run(now, row.id);
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return staleRows.map((row) => ({ ...mapServerRow(row), status: 'shutdown', updatedAt: now }));
    }
  };
}

