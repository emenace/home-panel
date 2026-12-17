const SEVERITY_RANK = {
  unavailable: 0,
  healthy: 1,
  warning: 2,
  critical: 3
};

function evalThreshold(value, rule) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'healthy';
  }
  if (value >= rule.crit) return 'critical';
  if (value >= rule.warn) return 'warning';
  return 'healthy';
}

function worstStatus(statuses) {
  let worst = 'healthy';
  for (const status of statuses) {
    if ((SEVERITY_RANK[status] || 0) > SEVERITY_RANK[worst]) {
      worst = status;
    }
  }
  return worst;
}

export function evaluateHealth(metrics, thresholds) {
  const reasons = [];

  const cpuStatus = evalThreshold(metrics.cpu.usagePercent, thresholds.cpu);
  if (cpuStatus !== 'healthy') {
    reasons.push(`CPU usage at ${metrics.cpu.usagePercent}%`);
  }

  const memStatus = evalThreshold(metrics.memory.usedPercent, thresholds.memory);
  if (memStatus !== 'healthy') {
    reasons.push(`RAM usage at ${metrics.memory.usedPercent}%`);
  }

  const diskStatuses = metrics.disks.items.map((disk) => {
    const status = evalThreshold(disk.usedPercent, thresholds.disk);
    if (status !== 'healthy') {
      reasons.push(`Disk ${disk.mountPoint} at ${disk.usedPercent}%`);
    }
    return status;
  });

  const disksStatus =
    diskStatuses.length > 0 ? worstStatus(diskStatuses) : 'unavailable';

  let networkStatus = 'healthy';
  if (metrics.network.interfaces.length === 0) {
    networkStatus = 'warning';
    reasons.push('No active non-loopback network interface detected');
  }

  let tempStatus = 'unavailable';
  if (metrics.temperature.available) {
    tempStatus = evalThreshold(metrics.temperature.primaryC, thresholds.temperature);
    if (tempStatus !== 'healthy') {
      reasons.push(`Temperature at ${metrics.temperature.primaryC} C`);
    }
  }

  const byMetric = {
    cpu: cpuStatus,
    memory: memStatus,
    disks: disksStatus,
    network: networkStatus,
    temperature: tempStatus
  };

  // Unavailable sensors must not escalate overall server health to warning/critical.
  const overall = worstStatus(Object.values(byMetric));

  return { overall, reasons, byMetric, diskStatuses };
}
