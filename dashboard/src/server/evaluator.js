function maybeRaiseAlert(repo, sse, params, now) {
  if (repo.hasOpenAlert(params.serverId, params.ruleKey)) {
    return null;
  }
  const alert = repo.createAlert({ ...params, now });
  sse.broadcast('alert', alert);
  return alert;
}

export function evaluateTelemetry(repo, sse, server, sample, now = Date.now()) {
  const settings = repo.getSettings();
  const created = [];

  if (typeof sample.cpuPct === 'number' && sample.cpuPct >= settings.cpu_warn_pct) {
    const alert = maybeRaiseAlert(
      repo,
      sse,
      {
        serverId: server.id,
        ruleKey: 'cpu_high',
        severity: sample.cpuPct >= 95 ? 'critical' : 'warning',
        message: `${server.name}: CPU usage at ${sample.cpuPct.toFixed(1)}% (threshold ${settings.cpu_warn_pct}%)`,
        metricValue: sample.cpuPct,
        thresholdValue: settings.cpu_warn_pct
      },
      now
    );
    if (alert) created.push(alert);
  }

  if (
    typeof sample.ramUsedBytes === 'number' &&
    typeof sample.ramTotalBytes === 'number' &&
    sample.ramTotalBytes > 0
  ) {
    const ramPct = (sample.ramUsedBytes / sample.ramTotalBytes) * 100;
    if (ramPct >= settings.ram_warn_pct) {
      const alert = maybeRaiseAlert(
        repo,
        sse,
        {
          serverId: server.id,
          ruleKey: 'ram_high',
          severity: ramPct >= 97 ? 'critical' : 'warning',
          message: `${server.name}: RAM usage at ${ramPct.toFixed(1)}% (threshold ${settings.ram_warn_pct}%)`,
          metricValue: Number(ramPct.toFixed(1)),
          thresholdValue: settings.ram_warn_pct
        },
        now
      );
      if (alert) created.push(alert);
    }
  }

  if (Array.isArray(sample.disks) && sample.disks.length > 0) {
    let maxPct = 0;
    let maxMount = '';
    for (const d of sample.disks) {
      if (typeof d.usedPct === 'number' && d.usedPct > maxPct) {
        maxPct = d.usedPct;
        maxMount = d.mount || '';
      }
    }
    if (maxPct >= settings.disk_warn_pct) {
      const alert = maybeRaiseAlert(
        repo,
        sse,
        {
          serverId: server.id,
          ruleKey: 'disk_high',
          severity: maxPct >= 96 ? 'critical' : 'warning',
          message: `${server.name}: Disk ${maxMount} at ${maxPct.toFixed(1)}% (threshold ${settings.disk_warn_pct}%)`,
          metricValue: Number(maxPct.toFixed(1)),
          thresholdValue: settings.disk_warn_pct
        },
        now
      );
      if (alert) created.push(alert);
    }
  }

  if (typeof sample.tempC === 'number' && sample.tempC >= settings.temp_warn_c) {
    const alert = maybeRaiseAlert(
      repo,
      sse,
      {
        serverId: server.id,
        ruleKey: 'temp_high',
        severity: sample.tempC >= settings.temp_warn_c + 10 ? 'critical' : 'warning',
        message: `${server.name}: CPU temperature at ${sample.tempC.toFixed(1)} C (threshold ${settings.temp_warn_c} C)`,
        metricValue: sample.tempC,
        thresholdValue: settings.temp_warn_c
      },
      now
    );
    if (alert) created.push(alert);
  }

  return created;
}

export function runMaintenance(repo, sse, now = Date.now()) {
  const settings = repo.getSettings();
  const offlineCutoff = now - settings.offline_timeout_sec * 1000;
  const staleServers = repo.markStaleServersShutdown(offlineCutoff, now);

  for (const server of staleServers) {
    sse.broadcast('server-status', {
      serverId: server.id,
      status: 'shutdown',
      lastSeenAt: server.lastSeenAt
    });
    maybeRaiseAlert(
      repo,
      sse,
      {
        serverId: server.id,
        ruleKey: 'server_offline',
        severity: 'critical',
        message: `${server.name}: No heartbeat for over ${settings.offline_timeout_sec}s`,
        metricValue: settings.offline_timeout_sec,
        thresholdValue: settings.offline_timeout_sec
      },
      now
    );
  }

  const retentionCutoff = now - settings.retention_hours * 60 * 60 * 1000;
  const prunedCount = repo.pruneTelemetry(retentionCutoff);

  return {
    staleCount: staleServers.length,
    prunedCount
  };
}

