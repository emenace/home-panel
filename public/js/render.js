import { renderTimeSeriesChart } from './charts.js';

const STATUS_LABELS = {
  healthy: 'Healthy',
  warning: 'Warning',
  critical: 'Critical',
  unavailable: 'Unavailable'
};

const STREAM_LABELS = {
  connecting: 'Connecting',
  live: 'Live',
  paused: 'Paused',
  reconnecting: 'Reconnecting',
  error: 'Disconnected',
  disconnected: 'Disconnected'
};

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '--';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const exp = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / 1024 ** exp;
  return `${val >= 100 || exp === 0 ? Math.round(val) : val.toFixed(1)} ${units[exp]}`;
}

export function formatRate(bytesPerSec) {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec < 0) return '--';
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatUptime(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '--';
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${mins}m`);
  return parts.join(' ');
}

function createStatusIcon(status) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(svgNS, 'path');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.8');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');

  if (status === 'healthy') {
    path.setAttribute('d', 'M3.5 8.5 L6.5 11.5 L12.5 4.5');
  } else if (status === 'warning') {
    path.setAttribute('d', 'M8 2.5 L14 13 H2 Z M8 6.5 V9.5 M8 11.5 H8.01');
  } else if (status === 'critical') {
    path.setAttribute('d', 'M5.5 2.5 H10.5 L13.5 5.5 V10.5 L10.5 13.5 H5.5 L2.5 10.5 V5.5 Z M8 5.5 V8.5 M8 10.8 H8.01');
  } else {
    path.setAttribute('d', 'M3.5 8 H12.5');
  }

  svg.appendChild(path);
  return svg;
}

function setStatusBadge(el, status) {
  const normalized = STATUS_LABELS[status] ? status : 'unavailable';
  el.dataset.status = normalized;
  el.replaceChildren(createStatusIcon(normalized));
  const label = document.createElement('span');
  label.textContent = STATUS_LABELS[normalized];
  el.appendChild(label);
}

function renderListPlaceholder(listEl, message) {
  const item = document.createElement('li');
  item.className = 'unavailable-box';
  item.textContent = message;
  listEl.replaceChildren(item);
}

function renderCardGraph(cardId, state, chartConfig) {
  const card = document.querySelector(`.card[data-card="${cardId}"]`);
  const toggleBtn = document.querySelector(`.graph-toggle[data-graph-card="${cardId}"]`);
  const panel = document.getElementById(`graph-${cardId}`);
  if (!panel) return;

  if (chartConfig.unavailable) {
    if (card) card.dataset.expandable = 'false';
    if (toggleBtn) toggleBtn.hidden = true;
    panel.hidden = true;
    return;
  }

  const expanded = state.expandedCards.has(cardId);
  if (card) {
    card.dataset.expandable = state.isPhoneViewport ? 'true' : 'false';
  }
  if (toggleBtn) {
    toggleBtn.hidden = false;
    toggleBtn.setAttribute('aria-expanded', String(expanded));
    toggleBtn.setAttribute(
      'aria-label',
      `${expanded ? 'Hide' : 'Show'} ${chartConfig.shortName} graph`
    );
  }

  const showGraph = !state.isPhoneViewport || expanded;
  panel.hidden = !showGraph;
  if (showGraph) {
    renderTimeSeriesChart(panel, {
      ...chartConfig,
      history: state.history
    });
  }
}

export function renderDashboard(state) {
  const loadingBanner = document.getElementById('loading-banner');
  const errorBanner = document.getElementById('error-banner');
  const reasonsBanner = document.getElementById('health-reasons-banner');
  const reasonsText = document.getElementById('health-reasons-text');
  const grid = document.getElementById('dashboard-grid');

  const streamDot = document.getElementById('stream-dot');
  const streamLabel = document.getElementById('stream-label');
  const effectiveStream = state.paused ? 'paused' : state.connectionState;
  streamDot.dataset.state = effectiveStream;
  streamLabel.textContent = STREAM_LABELS[effectiveStream] || 'Connecting';

  const pauseBtn = document.getElementById('pause-toggle');
  pauseBtn.textContent = state.paused ? 'Resume' : 'Pause';
  pauseBtn.setAttribute('aria-pressed', String(state.paused));

  if (state.connectionState === 'error') {
    errorBanner.hidden = false;
  } else {
    errorBanner.hidden = true;
  }

  if (!state.latest) {
    loadingBanner.hidden = state.connectionState === 'error';
    grid.hidden = true;
    return;
  }

  loadingBanner.hidden = true;
  grid.hidden = false;

  const { host, latest } = state;
  if (host) {
    document.getElementById('host-title').textContent = host.hostname;
    document.getElementById('host-meta').textContent =
      `${host.platform} ${host.release} (${host.arch}) | Uptime ${formatUptime(host.uptimeSec)}`;
  }

  setStatusBadge(document.getElementById('overall-health'), latest.health.overall);

  if (latest.health.reasons.length > 0) {
    reasonsBanner.hidden = false;
    reasonsBanner.dataset.kind =
      latest.health.overall === 'critical' ? 'error' : 'warn';
    reasonsText.textContent = `Active alerts: ${latest.health.reasons.join(' | ')}`;
  } else {
    reasonsBanner.hidden = true;
  }

  // CPU card
  setStatusBadge(document.getElementById('cpu-badge'), latest.health.byMetric.cpu);
  document.getElementById('cpu-value').textContent =
    latest.cpu.usagePercent === null ? 'Sampling...' : `${latest.cpu.usagePercent.toFixed(1)}%`;
  document.getElementById('cpu-sub').textContent =
    latest.cpu.usagePercent === null ? 'Waiting for second poll tick' : 'Total utilization';
  document.getElementById('cpu-load').textContent = latest.cpu.loadAvg.join(' / ');
  document.getElementById('cpu-cores').textContent = String(latest.cpu.cores);

  // RAM card
  setStatusBadge(document.getElementById('ram-badge'), latest.health.byMetric.memory);
  document.getElementById('ram-value').textContent = `${latest.memory.usedPercent.toFixed(1)}%`;
  document.getElementById('ram-sub').textContent =
    `${formatBytes(latest.memory.usedBytes)} / ${formatBytes(latest.memory.totalBytes)}`;
  document.getElementById('ram-available').textContent = formatBytes(latest.memory.availableBytes);
  const swapWrap = document.getElementById('ram-swap-wrap');
  if (latest.memory.swapTotalBytes > 0) {
    swapWrap.hidden = false;
    document.getElementById('ram-swap').textContent =
      `${formatBytes(latest.memory.swapUsedBytes)} / ${formatBytes(latest.memory.swapTotalBytes)}`;
  } else {
    swapWrap.hidden = true;
  }

  // Network card
  setStatusBadge(document.getElementById('net-badge'), latest.health.byMetric.network);
  document.getElementById('net-rx').textContent = `RX ${formatRate(latest.network.rxBytesPerSec)}`;
  document.getElementById('net-tx').textContent = `TX ${formatRate(latest.network.txBytesPerSec)}`;
  const netList = document.getElementById('net-interfaces');
  if (latest.network.interfaces.length === 0) {
    renderListPlaceholder(netList, 'No active non-loopback network interfaces found.');
  } else {
    const rows = latest.network.interfaces.map((iface) => {
      const li = document.createElement('li');
      li.className = 'sub-row';

      const top = document.createElement('div');
      top.className = 'sub-row-top';
      const name = document.createElement('strong');
      name.className = 'mono';
      name.textContent = iface.name;
      const rates = document.createElement('span');
      rates.className = 'mono';
      rates.textContent = `RX ${formatRate(iface.rxBytesPerSec)} | TX ${formatRate(iface.txBytesPerSec)}`;
      top.append(name, rates);

      const meta = document.createElement('div');
      meta.className = 'sub-row-meta mono';
      meta.textContent = `Total: RX ${formatBytes(iface.rxTotalBytes)} | TX ${formatBytes(iface.txTotalBytes)}`;

      li.append(top, meta);
      return li;
    });
    netList.replaceChildren(...rows);
  }

  // Temperature card
  setStatusBadge(document.getElementById('temp-badge'), latest.health.byMetric.temperature);
  const tempLiveWrap = document.getElementById('temp-live-wrap');
  const tempUnavailable = document.getElementById('temp-unavailable');
  if (!latest.temperature.available) {
    tempLiveWrap.hidden = true;
    tempUnavailable.hidden = false;
    tempUnavailable.textContent =
      latest.temperature.reason ||
      'No thermal sensors exposed by this host kernel.';
  } else {
    tempLiveWrap.hidden = false;
    tempUnavailable.hidden = true;
    document.getElementById('temp-value').textContent = `${latest.temperature.primaryC.toFixed(1)} C`;
    document.getElementById('temp-peak').textContent = `Peak ${latest.temperature.peakC.toFixed(1)} C`;
    const tempSensors = document.getElementById('temp-sensors');
    const sensorRows = latest.temperature.sensors.map((sensor) => {
      const li = document.createElement('li');
      li.className = 'sub-row';
      const top = document.createElement('div');
      top.className = 'sub-row-top';
      const label = document.createElement('span');
      label.textContent = sensor.label;
      const val = document.createElement('strong');
      val.className = 'mono';
      val.textContent = `${sensor.celsius.toFixed(1)} C`;
      top.append(label, val);
      li.appendChild(top);
      return li;
    });
    tempSensors.replaceChildren(...sensorRows);
  }

  // Disks card
  setStatusBadge(document.getElementById('disks-badge'), latest.health.byMetric.disks);
  document.getElementById('disks-value').textContent =
    `${latest.disks.aggregate.usedPercent.toFixed(1)}%`;
  document.getElementById('disks-sub').textContent =
    `${formatBytes(latest.disks.aggregate.usedBytes)} / ${formatBytes(latest.disks.aggregate.totalBytes)} across ${latest.disks.items.length} mounts`;

  const aggBar = document.getElementById('disks-aggregate-bar');
  aggBar.style.width = `${Math.min(100, Math.max(0, latest.disks.aggregate.usedPercent))}%`;
  aggBar.dataset.status = latest.health.byMetric.disks;

  const disksList = document.getElementById('disks-list');
  if (latest.disks.items.length === 0) {
    renderListPlaceholder(disksList, 'No mounted block disks found.');
  } else {
    const diskRows = latest.disks.items.map((disk) => {
      const li = document.createElement('li');
      li.className = 'sub-row';

      const top = document.createElement('div');
      top.className = 'sub-row-top';

      const mount = document.createElement('strong');
      mount.className = 'mono';
      mount.textContent = disk.mountPoint;

      const right = document.createElement('div');
      right.className = 'sub-row-top';
      const pct = document.createElement('span');
      pct.className = 'mono';
      pct.textContent = `${disk.usedPercent.toFixed(1)}%`;
      const badge = document.createElement('span');
      badge.className = 'status-badge';
      setStatusBadge(badge, disk.status);
      right.append(pct, badge);

      top.append(mount, right);

      const track = document.createElement('div');
      track.className = 'meter-track';
      track.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('div');
      fill.className = 'meter-fill';
      fill.dataset.status = disk.status;
      fill.style.width = `${Math.min(100, Math.max(0, disk.usedPercent))}%`;
      track.appendChild(fill);

      const meta = document.createElement('div');
      meta.className = 'sub-row-meta mono';
      meta.textContent = `${disk.device} (${disk.fsType}) | ${formatBytes(disk.usedBytes)} used / ${formatBytes(disk.totalBytes)} total (${formatBytes(disk.availableBytes)} free)`;

      li.append(top, track, meta);
      return li;
    });
    disksList.replaceChildren(...diskRows);
  }

  document.getElementById('last-updated').textContent =
    `Last updated ${new Date(latest.timestamp).toLocaleTimeString()}`;

  renderCardGraph('cpu', state, {
    shortName: 'CPU usage',
    title: 'CPU usage (%) over the last 10 minutes',
    fixedMax: 100,
    series: [
      {
        key: 'cpuPct',
        label: 'CPU',
        colorVar: '--series-primary',
        formatValue: (v) => `${Math.round(v * 10) / 10}%`
      }
    ]
  });

  renderCardGraph('ram', state, {
    shortName: 'RAM usage',
    title: 'Memory usage (%) over the last 10 minutes',
    fixedMax: 100,
    series: [
      {
        key: 'memPct',
        label: 'RAM',
        colorVar: '--series-primary',
        formatValue: (v) => `${Math.round(v * 10) / 10}%`
      }
    ]
  });

  renderCardGraph('network', state, {
    shortName: 'Network traffic',
    title: 'Network RX and TX throughput over the last 10 minutes',
    floorMax: 1024,
    series: [
      {
        key: 'netRxBps',
        label: 'RX',
        colorVar: '--series-primary',
        formatValue: formatRate
      },
      {
        key: 'netTxBps',
        label: 'TX',
        colorVar: '--series-secondary',
        formatValue: formatRate
      }
    ]
  });

  renderCardGraph('temperature', state, {
    shortName: 'Temperature',
    unavailable: !latest.temperature.available,
    title: 'Primary temperature (C) over the last 10 minutes',
    floorMax: 100,
    series: [
      {
        key: 'tempC',
        label: 'Temp',
        colorVar: '--series-primary',
        formatValue: (v) => `${v.toFixed(1)} C`
      }
    ]
  });

  renderCardGraph('disks', state, {
    shortName: 'Disk usage',
    title: 'Aggregate disk usage (%) over the last 10 minutes',
    fixedMax: 100,
    series: [
      {
        key: 'diskPct',
        label: 'Disk',
        colorVar: '--series-primary',
        formatValue: (v) => `${Math.round(v * 10) / 10}%`
      }
    ]
  });
}
