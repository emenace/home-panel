import {
  escapeSvgText,
  formatBytesCompact,
  renderBandwidthChart,
  renderSteppedChart,
  renderTrafficGauge
} from './charts.js';
import { filterAndSortProcesses } from './processes.js';

export function escapeHtml(value) {
  return escapeSvgText(value).replace(/'/g, '&#39;');
}

export function formatUptime(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return 'Unavailable';
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function formatTimestamp(ms) {
  if (!ms) return 'Never';
  return new Date(ms).toLocaleString();
}

export function formatSpecPill(server) {
  const cores = server.cpuCores ? `${server.cpuCores} core` : 'Pending';
  const ram = server.ramTotalBytes ? formatBytesCompact(server.ramTotalBytes) : '';
  return ram ? `${cores}, ${ram}` : cores;
}

export function renderServerList(servers, selectedId) {
  const active = servers.filter((s) => s.status === 'active');
  const shutdown = servers.filter((s) => s.status !== 'active');

  const renderGroup = (items, group) =>
    items
      .map((s) => {
        const selected = s.id === selectedId;
        const ipText = s.primaryIp || (s.status === 'pending' ? 'Pending agent setup' : 'IP unavailable');
        return `<li class="server-list-item" draggable="true" data-server-id="${escapeHtml(s.id)}" data-server-group="${group}" title="Drag or press Alt+Up/Alt+Down to reorder">
          <button type="button" class="server-row ${selected ? 'server-row--selected' : ''}" data-select-server="${escapeHtml(s.id)}" aria-current="${selected ? 'true' : 'false'}">
            <span class="server-row-left">
              <svg class="server-grip" width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden="true">
                <circle cx="2.5" cy="2.5" r="1.1"></circle>
                <circle cx="7.5" cy="2.5" r="1.1"></circle>
                <circle cx="2.5" cy="7" r="1.1"></circle>
                <circle cx="7.5" cy="7" r="1.1"></circle>
                <circle cx="2.5" cy="11.5" r="1.1"></circle>
                <circle cx="7.5" cy="11.5" r="1.1"></circle>
              </svg>
              <span class="server-row-main">
                <span class="server-row-name">${escapeHtml(s.name)}</span>
                <span class="server-row-ip">${escapeHtml(ipText)}</span>
              </span>
            </span>
            <span class="server-spec-pill">${escapeHtml(formatSpecPill(s))}</span>
          </button>
        </li>`;
      })
      .join('');

  return {
    activeCount: active.length,
    shutdownCount: shutdown.length,
    activeHtml: renderGroup(active, 'active'),
    shutdownHtml: renderGroup(shutdown, 'shutdown')
  };
}

function renderDockerSection(docker, dockerFilter) {
  if (!docker || docker.available === false) {
    const reason = docker?.reason || 'Docker not detected on this host';
    return `<section class="docker-panel" aria-label="Docker containers">
      <div class="panel-header">
        <h2 class="panel-title">Docker containers</h2>
      </div>
      <p class="panel-meta">Unavailable: ${escapeHtml(reason)}.</p>
    </section>`;
  }

  const all = Array.isArray(docker.containers) ? docker.containers : [];
  const filtered = all.filter((c) => {
    if (dockerFilter === 'active') return c.state === 'active';
    if (dockerFilter === 'shutdown') return c.state !== 'active';
    return true;
  });

  const filterBtn = (key, label) =>
    `<button type="button" class="filter-pill-btn" data-docker-filter="${key}" aria-pressed="${dockerFilter === key ? 'true' : 'false'}">${label}</button>`;

  const itemsHtml =
    filtered.length === 0
      ? `<p class="panel-meta">No ${dockerFilter === 'all' ? '' : `${escapeHtml(dockerFilter)} `}containers reported.</p>`
      : `<div class="docker-grid">
          ${filtered
            .map((c) => {
              const cpu = Math.max(0, Math.min(100, Number(c.cpuPct) || 0));
              const mem = Math.max(0, Math.min(100, Number(c.memPct) || 0));
              return `<article class="docker-item">
                <div class="docker-item-head">
                  <span class="docker-item-name">${escapeHtml(c.name)}</span>
                  <span class="docker-item-id">${escapeHtml(c.id)}</span>
                </div>
                <div class="docker-bars">
                  <div>
                    <div class="mini-bar-label">CPU: <span class="mono-num">${cpu.toFixed(1)}%</span></div>
                    <svg class="mini-bar-svg" viewBox="0 0 100 3" preserveAspectRatio="none" aria-hidden="true">
                      <rect width="100" height="3" fill="var(--track-bg)"/>
                      <rect width="${cpu}" height="3" fill="var(--ink-primary)"/>
                    </svg>
                  </div>
                  <div>
                    <div class="mini-bar-label">RAM: <span class="mono-num">${mem.toFixed(1)}%</span></div>
                    <svg class="mini-bar-svg" viewBox="0 0 100 3" preserveAspectRatio="none" aria-hidden="true">
                      <rect width="100" height="3" fill="var(--track-bg)"/>
                      <rect width="${mem}" height="3" fill="var(--ink-primary)"/>
                    </svg>
                  </div>
                </div>
              </article>`;
            })
            .join('')}
        </div>`;

  return `<section class="docker-panel" aria-label="Docker containers">
    <div class="panel-header">
      <h2 class="panel-title">Docker containers</h2>
      <div class="filter-pills" role="group" aria-label="Filter containers by state">
        ${filterBtn('all', 'All')}
        ${filterBtn('active', 'Active')}
        ${filterBtn('shutdown', 'Shutdown')}
      </div>
    </div>
    <div data-slot="docker-slot">${itemsHtml}</div>
  </section>`;
}

export function renderEmptyServersState() {
  return `<section class="empty-workspace">
    <h2>No servers registered yet</h2>
    <p>Add your first Linux, macOS, or Windows server to generate a one-time agent token and start streaming live telemetry.</p>
    <button type="button" class="btn btn-lime" data-action="open-add-server">+ ADD SERVER</button>
  </section>`;
}

function buildOverviewComputed(detail) {
  const { server, latest, history = [], commands = [], settings = {} } = detail;
  const ramTotal = latest?.ramTotalBytes ?? server.ramTotalBytes ?? null;
  const ramUsed = latest?.ramUsedBytes ?? null;
  const ramHeader =
    ramUsed !== null && ramTotal !== null
      ? `${formatBytesCompact(ramUsed)} / ${formatBytesCompact(ramTotal)}`
      : 'Unavailable';

  const hasTemp = typeof latest?.tempC === 'number' && Number.isFinite(latest.tempC);
  const tempDisplay = hasTemp ? `${latest.tempC.toFixed(1)} C` : '-';
  const tempTitleText = hasTemp ? '' : latest?.tempReason || 'Temperature unavailable';

  const quotaGb = server.trafficQuotaGb ?? settings.default_traffic_quota_gb ?? null;
  const monthBytes =
    latest && (typeof latest.rxMonthBytes === 'number' || typeof latest.txMonthBytes === 'number')
      ? (latest.rxMonthBytes || 0) + (latest.txMonthBytes || 0)
      : null;

  const cpuSvg = renderSteppedChart(history, {
    valueSelector: (s) => s.cpuPct,
    label: 'CPU usage'
  });
  const ramSvg = renderSteppedChart(history, {
    valueSelector: (s) =>
      typeof s.ramUsedBytes === 'number' && typeof s.ramTotalBytes === 'number' && s.ramTotalBytes > 0
        ? (s.ramUsedBytes / s.ramTotalBytes) * 100
        : null,
    label: 'RAM usage'
  });

  const lastCmd = commands[0];
  const cmdNote = lastCmd
    ? `<p class="panel-meta">Last command: <span class="mono-num">${escapeHtml(lastCmd.action.toUpperCase())}</span> (${escapeHtml(lastCmd.mode)}, ${escapeHtml(lastCmd.status)})</p>`
    : '';

  return {
    ramHeader,
    tempDisplay,
    tempTitleText,
    quotaGb,
    monthBytes,
    cpuSvg,
    ramSvg,
    bandwidthSvg: renderBandwidthChart(history),
    trafficSvg: renderTrafficGauge(monthBytes, quotaGb),
    cmdNote
  };
}

export function renderOverview(detail, { dockerFilter = 'all' } = {}) {
  const { server, latest } = detail;

  if (server.status === 'pending' && !latest) {
    return `<section class="empty-workspace">
      <h2>Waiting for agent connection: ${escapeHtml(server.name)}</h2>
      <p>No telemetry has arrived from this server yet. Start the client agent with the token created for this server ID: <code class="mono-num">${escapeHtml(server.id)}</code>.</p>
      <div class="info-actions">
        <button type="button" class="btn btn-outline" data-action="open-server-settings">Server Settings / Rotate Token</button>
      </div>
    </section>`;
  }

  const c = buildOverviewComputed(detail);
  const tempTitle = c.tempTitleText ? ` title="${escapeHtml(c.tempTitleText)}"` : '';

  const offlineBanner =
    server.status === 'shutdown'
      ? `<div class="notice-banner notice-banner--warn">
          <span>Server offline or stopped. Last heartbeat: ${escapeHtml(formatTimestamp(server.lastSeenAt))}</span>
        </div>`
      : '';

  return `${offlineBanner}
    <div class="overview-top" data-overview-server="${escapeHtml(server.id)}">
      <section class="info-panel" aria-label="Server profile">
        <div>
          <div class="panel-header">
            <h2 class="panel-title">Info</h2>
            <span class="panel-meta" data-slot="server-status">${escapeHtml(server.status)}</span>
          </div>
          <dl class="info-dl">
            <dt>OS</dt>
            <dd>${escapeHtml(server.osName || 'Unavailable')}</dd>
            <dt>CPU</dt>
            <dd>${server.cpuCores ? `${server.cpuCores} core${server.cpuCores === 1 ? '' : 's'}` : 'Unavailable'}</dd>
            <dt>Memory</dt>
            <dd>${server.ramTotalBytes ? escapeHtml(formatBytesCompact(server.ramTotalBytes)) : 'Unavailable'}</dd>
            <dt>Storage</dt>
            <dd>${server.storageTotalBytes ? escapeHtml(formatBytesCompact(server.storageTotalBytes)) : 'Unavailable'}</dd>
            <dt>IP</dt>
            <dd class="mono-num">${escapeHtml(server.primaryIp || 'Unavailable')}</dd>
            <dt>Temp</dt>
            <dd data-slot="temp-val"${tempTitle}>${escapeHtml(c.tempDisplay)}</dd>
            <dt>Uptime</dt>
            <dd class="mono-num" data-slot="uptime-val">${escapeHtml(formatUptime(server.uptimeSec))}</dd>
          </dl>
          <div data-slot="cmd-note">${c.cmdNote}</div>
        </div>
        <div class="info-actions">
          <button type="button" class="btn btn-subtle" data-power-action="stop">STOP</button>
          <button type="button" class="btn btn-subtle" data-power-action="restart">RESTART</button>
          <button type="button" class="btn btn-subtle btn-icon" data-action="open-server-settings" aria-label="More server options" title="More server options">...</button>
        </div>
      </section>

      <div class="spark-stack">
        <section class="spark-panel" aria-label="CPU usage">
          <div class="panel-header">
            <h2 class="panel-title">CPU usage</h2>
          </div>
          <div class="chart-box" data-slot="cpu-chart">${c.cpuSvg}</div>
        </section>

        <section class="spark-panel" aria-label="RAM usage">
          <div class="panel-header">
            <h2 class="panel-title">RAM usage</h2>
            <span class="panel-meta mono-num" data-slot="ram-header">${escapeHtml(c.ramHeader)}</span>
          </div>
          <div class="chart-box" data-slot="ram-chart">${c.ramSvg}</div>
        </section>
      </div>
    </div>

    <div class="overview-mid">
      <section class="bandwidth-panel" aria-label="Bandwidth">
        <div class="panel-header">
          <h2 class="panel-title">Bandwidth</h2>
        </div>
        <div class="chart-box" data-slot="bw-chart">${c.bandwidthSvg}</div>
      </section>

      <section class="traffic-panel" aria-label="Traffic usage">
        <div class="panel-header">
          <h2 class="panel-title">Traffic usage</h2>
          <span class="panel-meta" data-slot="month-key">${escapeHtml(latest?.monthKey || 'Current month')}</span>
        </div>
        <div class="traffic-gauge-wrap" data-slot="traffic-gauge">${c.trafficSvg}</div>
      </section>
    </div>

    ${renderDockerSection(latest?.docker, dockerFilter)}`;
}

export function patchOverviewLive(container, detail, { dockerFilter = 'all' } = {}) {
  const root = container.querySelector('[data-overview-server]');
  if (!root || root.dataset.overviewServer !== detail.server.id) return false;
  if (detail.server.status === 'shutdown') return false;

  const c = buildOverviewComputed(detail);
  const setSlotText = (name, value) => {
    const el = container.querySelector(`[data-slot="${name}"]`);
    if (el) el.textContent = value;
  };
  const setSlotHtml = (name, html) => {
    const el = container.querySelector(`[data-slot="${name}"]`);
    if (el) el.innerHTML = html;
  };

  setSlotText('server-status', detail.server.status);
  setSlotText('uptime-val', formatUptime(detail.server.uptimeSec));
  setSlotText('ram-header', c.ramHeader);
  setSlotText('month-key', detail.latest?.monthKey || 'Current month');

  const tempEl = container.querySelector('[data-slot="temp-val"]');
  if (tempEl) {
    tempEl.textContent = c.tempDisplay;
    if (c.tempTitleText) {
      tempEl.setAttribute('title', c.tempTitleText);
    } else {
      tempEl.removeAttribute('title');
    }
  }

  setSlotHtml('cpu-chart', c.cpuSvg);
  setSlotHtml('ram-chart', c.ramSvg);
  setSlotHtml('bw-chart', c.bandwidthSvg);
  setSlotHtml('traffic-gauge', c.trafficSvg);
  setSlotHtml('cmd-note', c.cmdNote);

  const dockerWrapper = container.querySelector('[data-slot="docker-slot"]');
  if (dockerWrapper && detail.latest?.docker?.available) {
    // Only refresh container bars when Docker is active to avoid wiping filter buttons.
    const tmp = document.createElement('div');
    tmp.innerHTML = renderDockerSection(detail.latest.docker, dockerFilter);
    const nextInner = tmp.querySelector('[data-slot="docker-slot"]');
    if (nextInner) {
      dockerWrapper.innerHTML = nextInner.innerHTML;
    }
  }

  return true;
}

export function renderProcessesView(detail, snapshot, { query = '', sortKey = 'cpuPct', sortDir = 'desc', paused = false } = {}) {
  const { server, latest } = detail;
  const totalCount = snapshot?.totalCount ?? 0;
  const runningCount = snapshot?.runningCount ?? 0;
  const rows = filterAndSortProcesses(snapshot?.processes || [], { query, sortKey, sortDir });

  const cpuVal = typeof latest?.cpuPct === 'number' ? `${latest.cpuPct.toFixed(1)}%` : 'Unavailable';
  const ramVal =
    typeof latest?.ramUsedBytes === 'number' && typeof latest?.ramTotalBytes === 'number'
      ? `${formatBytesCompact(latest.ramUsedBytes)} / ${formatBytesCompact(latest.ramTotalBytes)}`
      : 'Unavailable';
  const loadVal =
    typeof latest?.load1m === 'number'
      ? `${latest.load1m.toFixed(2)} ${latest.load5m?.toFixed(2) ?? '-'} ${latest.load15m?.toFixed(2) ?? '-'}`
      : 'N/A (OS does not expose POSIX loadavg)';

  const sortHeader = (key, label) => {
    const active = sortKey === key;
    const ariaSort = active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
    const indicator = active ? (sortDir === 'asc' ? ' ^' : ' v') : '';
    return `<th aria-sort="${ariaSort}">
      <button type="button" class="sort-btn" data-sort-proc="${key}">${escapeHtml(label)}${indicator}</button>
    </th>`;
  };

  const tableRows =
    rows.length === 0
      ? `<tr><td colspan="7" class="panel-meta">${
          snapshot?.processes?.length
            ? 'No processes match your filter.'
            : `No process snapshot reported yet for ${escapeHtml(server.name)}.`
        }</td></tr>`
      : rows
          .map(
            (p) => `<tr>
              <td class="mono-num">${escapeHtml(p.pid)}</td>
              <td>${escapeHtml(p.user)}</td>
              <td class="mono-num">${escapeHtml(p.state)}</td>
              <td class="mono-num">${Number(p.cpuPct || 0).toFixed(1)}%</td>
              <td class="mono-num">${Number(p.memPct || 0).toFixed(1)}%</td>
              <td class="mono-num">${escapeHtml(formatBytesCompact(Number(p.rssBytes) || 0))}</td>
              <td class="cmd-cell mono-num" title="${escapeHtml(p.command)}">${escapeHtml(p.command)}</td>
            </tr>`
          )
          .join('');

  return `<section class="section-view" aria-label="Process monitor">
    <div class="htop-summary">
      <div>
        <div class="htop-stat-label">Tasks</div>
        <div class="htop-stat-value mono-num">${totalCount} total, ${runningCount} running</div>
      </div>
      <div>
        <div class="htop-stat-label">CPU</div>
        <div class="htop-stat-value mono-num">${escapeHtml(cpuVal)}</div>
      </div>
      <div>
        <div class="htop-stat-label">Memory</div>
        <div class="htop-stat-value mono-num">${escapeHtml(ramVal)}</div>
      </div>
      <div>
        <div class="htop-stat-label">Load average (1m 5m 15m)</div>
        <div class="htop-stat-value mono-num">${escapeHtml(loadVal)}</div>
      </div>
    </div>

    <div class="toolbar-row">
      <div class="toolbar-filter">
        <label for="proc-filter">Filter processes (PID, user, or command)</label>
        <input id="proc-filter" type="search" value="${escapeHtml(query)}" placeholder="Type to filter...">
      </div>
      <div class="info-actions">
        <button id="proc-pause-btn" type="button" class="btn ${paused ? 'btn-lime' : 'btn-outline'}" aria-pressed="${paused ? 'true' : 'false'}">
          ${paused ? 'Resume' : 'Pause'}
        </button>
        <button id="proc-refresh-btn" type="button" class="btn btn-subtle">Refresh</button>
      </div>
    </div>

    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            ${sortHeader('pid', 'PID')}
            ${sortHeader('user', 'USER')}
            ${sortHeader('state', 'STATE')}
            ${sortHeader('cpuPct', 'CPU%')}
            ${sortHeader('memPct', 'MEM%')}
            ${sortHeader('rssBytes', 'RSS')}
            ${sortHeader('command', 'COMMAND')}
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>
  </section>`;
}

export function renderStorageView(detail) {
  const { latest, settings = {} } = detail;
  const disks = Array.isArray(latest?.disks) ? latest.disks : [];
  const sensors = Array.isArray(latest?.sensors) ? latest.sensors : [];
  const warnDisk = settings.disk_warn_pct ?? 90;

  const diskRows =
    disks.length === 0
      ? '<p class="panel-meta">No mounted filesystems reported yet.</p>'
      : `<div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Mount</th>
                <th>FS</th>
                <th>Used / Total</th>
                <th>Usage</th>
              </tr>
            </thead>
            <tbody>
              ${disks
                .map((d) => {
                  const pct = Math.max(0, Math.min(100, Number(d.usedPct) || 0));
                  const fill = pct >= 96 ? '#B91C1C' : pct >= warnDisk ? '#9A5B00' : '#0E5245';
                  return `<tr>
                    <td class="mono-num">${escapeHtml(d.mount)}</td>
                    <td class="mono-num">${escapeHtml(d.fs || 'unknown')}</td>
                    <td class="mono-num">${escapeHtml(formatBytesCompact(d.usedBytes))} / ${escapeHtml(formatBytesCompact(d.totalBytes))}</td>
                    <td>
                      <div class="mini-bar-label mono-num">${pct.toFixed(1)}%</div>
                      <svg class="mini-bar-svg" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
                        <rect width="100" height="4" fill="var(--track-bg)"/>
                        <rect width="${pct}" height="4" fill="${fill}"/>
                      </svg>
                    </td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>`;

  const sensorHtml =
    sensors.length > 0
      ? `<div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Sensor</th><th>Temperature</th></tr></thead>
            <tbody>
              ${sensors
                .map(
                  (s) => `<tr>
                    <td>${escapeHtml(s.label)}</td>
                    <td class="mono-num">${Number(s.tempC).toFixed(1)} C</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`
      : `<p class="panel-meta">Thermal sensors unavailable: ${escapeHtml(
          latest?.tempReason || 'no thermal sensors exposed by host OS'
        )}.</p>`;

  return `<section class="section-view two-col-section" aria-label="Storage and sensors">
    <div class="card-box">
      <div class="panel-header">
        <h2 class="panel-title">Mounted Storage</h2>
        <span class="panel-meta">${disks.length} volume${disks.length === 1 ? '' : 's'}</span>
      </div>
      ${diskRows}
    </div>

    <div class="card-box">
      <div class="panel-header">
        <h2 class="panel-title">Thermal Sensors</h2>
        <span class="panel-meta">${
          typeof latest?.tempC === 'number' ? `${latest.tempC.toFixed(1)} C package` : '-'
        }</span>
      </div>
      ${sensorHtml}
    </div>
  </section>`;
}

export function renderAlertsView(alerts, filterStatus = 'open') {
  const list = Array.isArray(alerts) ? alerts : [];
  const pill = (key, label) =>
    `<button type="button" class="filter-pill-btn" data-alert-filter="${key}" aria-pressed="${
      filterStatus === key ? 'true' : 'false'
    }">${label}</button>`;

  const rowsHtml =
    list.length === 0
      ? `<p class="panel-meta">${
          filterStatus === 'open' ? 'No open alerts across your servers.' : 'No alerts recorded yet.'
        }</p>`
      : `<ul class="alerts-list">
          ${list
            .map(
              (a) => `<li class="alert-row">
                <div>
                  <div>
                    <span class="severity-tag severity-tag--${a.severity === 'critical' ? 'critical' : 'warning'}">${escapeHtml(a.severity)}</span>
                    <strong>${escapeHtml(a.serverName || a.serverId)}</strong>
                    <span class="panel-meta mono-num">${escapeHtml(formatTimestamp(a.createdAt))}</span>
                  </div>
                  <div class="alert-message">${escapeHtml(a.message)}</div>
                </div>
                <div>
                  ${
                    a.acknowledgedAt
                      ? `<span class="panel-meta">Acknowledged</span>`
                      : `<button type="button" class="btn btn-outline" data-ack-alert="${escapeHtml(a.id)}">Acknowledge</button>`
                  }
                </div>
              </li>`
            )
            .join('')}
        </ul>`;

  return `<section class="section-view" aria-label="Alerts">
    <div class="panel-header">
      <h2 class="panel-title">Alerts</h2>
      <div class="filter-pills" role="group" aria-label="Filter alerts">
        ${pill('open', 'Open')}
        ${pill('all', 'All')}
      </div>
    </div>
    ${rowsHtml}
  </section>`;
}

export function renderSettingsView(settings = {}, feedback = null) {
  const feedbackHtml = feedback
    ? `<div class="form-feedback form-feedback--${feedback.kind === 'error' ? 'error' : 'ok'}" role="${
        feedback.kind === 'error' ? 'alert' : 'status'
      }">${escapeHtml(feedback.text)}</div>`
    : '';

  return `<section class="section-view" aria-label="Global settings">
    <div class="panel-header">
      <h2 class="panel-title">Global Monitoring Settings</h2>
      <span class="panel-meta">Saved in SQLite</span>
    </div>
    <form id="global-settings-form">
      <div class="settings-grid">
        <div class="field">
          <label for="set-offline-timeout">Offline timeout (seconds)</label>
          <input id="set-offline-timeout" name="offline_timeout_sec" type="number" min="5" max="3600" required value="${escapeHtml(settings.offline_timeout_sec ?? 15)}">
        </div>
        <div class="field">
          <label for="set-retention-hours">Telemetry retention (hours)</label>
          <input id="set-retention-hours" name="retention_hours" type="number" min="1" max="720" required value="${escapeHtml(settings.retention_hours ?? 24)}">
        </div>
        <div class="field">
          <label for="set-cpu-warn">CPU alert threshold (%)</label>
          <input id="set-cpu-warn" name="cpu_warn_pct" type="number" min="1" max="100" required value="${escapeHtml(settings.cpu_warn_pct ?? 85)}">
        </div>
        <div class="field">
          <label for="set-ram-warn">RAM alert threshold (%)</label>
          <input id="set-ram-warn" name="ram_warn_pct" type="number" min="1" max="100" required value="${escapeHtml(settings.ram_warn_pct ?? 90)}">
        </div>
        <div class="field">
          <label for="set-disk-warn">Disk alert threshold (%)</label>
          <input id="set-disk-warn" name="disk_warn_pct" type="number" min="1" max="100" required value="${escapeHtml(settings.disk_warn_pct ?? 90)}">
        </div>
        <div class="field">
          <label for="set-temp-warn">Temperature threshold (C)</label>
          <input id="set-temp-warn" name="temp_warn_c" type="number" min="20" max="150" required value="${escapeHtml(settings.temp_warn_c ?? 80)}">
        </div>
        <div class="field">
          <label for="set-default-quota">Default monthly traffic quota (GB)</label>
          <input id="set-default-quota" name="default_traffic_quota_gb" type="number" min="1" max="1000000" required value="${escapeHtml(settings.default_traffic_quota_gb ?? 1000)}">
        </div>
      </div>
      ${feedbackHtml}
      <div class="info-actions settings-actions">
        <button type="submit" class="btn btn-pine">Save Settings</button>
      </div>
    </form>
  </section>`;
}
