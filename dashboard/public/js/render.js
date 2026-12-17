import {
  escapeSvgText,
  formatBytesCompact,
  renderBandwidthChart,
  renderSteppedChart,
  renderTrafficGauge
} from './charts.js';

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

  const renderGroup = (items) =>
    items
      .map((s) => {
        const selected = s.id === selectedId;
        const ipText = s.primaryIp || (s.status === 'pending' ? 'Pending agent setup' : 'IP unavailable');
        return `<li>
          <button type="button" class="server-row ${selected ? 'server-row--selected' : ''}" data-select-server="${escapeHtml(s.id)}" aria-current="${selected ? 'true' : 'false'}">
            <span class="server-row-main">
              <div class="server-row-name">${escapeHtml(s.name)}</div>
              <div class="server-row-ip">${escapeHtml(ipText)}</div>
            </span>
            <span class="server-spec-pill">${escapeHtml(formatSpecPill(s))}</span>
          </button>
        </li>`;
      })
      .join('');

  return {
    activeCount: active.length,
    shutdownCount: shutdown.length,
    activeHtml: renderGroup(active),
    shutdownHtml: renderGroup(shutdown)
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
                      <rect width="100" height="3" fill="#E6E8E7"/>
                      <rect width="${cpu}" height="3" fill="#111614"/>
                    </svg>
                  </div>
                  <div>
                    <div class="mini-bar-label">RAM: <span class="mono-num">${mem.toFixed(1)}%</span></div>
                    <svg class="mini-bar-svg" viewBox="0 0 100 3" preserveAspectRatio="none" aria-hidden="true">
                      <rect width="100" height="3" fill="#E6E8E7"/>
                      <rect width="${mem}" height="3" fill="#111614"/>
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
    ${itemsHtml}
  </section>`;
}

export function renderEmptyServersState() {
  return `<section class="empty-workspace">
    <h2>No servers registered yet</h2>
    <p>Add your first Linux, macOS, or Windows server to generate a one-time agent token and start streaming live telemetry.</p>
    <button type="button" class="btn btn-lime" data-action="open-add-server">+ ADD SERVER</button>
  </section>`;
}

export function renderOverview(detail, { dockerFilter = 'all' } = {}) {
  const { server, latest, history = [], commands = [], settings = {} } = detail;

  if (server.status === 'pending' && !latest) {
    return `<section class="empty-workspace">
      <h2>Waiting for agent connection: ${escapeHtml(server.name)}</h2>
      <p>No telemetry has arrived from this server yet. Start the client agent with the token created for this server ID: <code class="mono-num">${escapeHtml(server.id)}</code>.</p>
      <div class="info-actions">
        <button type="button" class="btn btn-outline" data-action="open-server-settings">Server Settings / Rotate Token</button>
      </div>
    </section>`;
  }

  const ramTotal = latest?.ramTotalBytes ?? server.ramTotalBytes ?? null;
  const ramUsed = latest?.ramUsedBytes ?? null;
  const ramHeader =
    ramUsed !== null && ramTotal !== null
      ? `${formatBytesCompact(ramUsed)} / ${formatBytesCompact(ramTotal)}`
      : 'Unavailable';

  const tempDisplay =
    typeof latest?.tempC === 'number'
      ? `${latest.tempC.toFixed(1)} C`
      : `Unavailable (${latest?.tempReason || 'no sensor'})`;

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

  const offlineBanner =
    server.status === 'shutdown'
      ? `<div class="notice-banner notice-banner--warn">
          <span>Server offline or stopped. Last heartbeat: ${escapeHtml(formatTimestamp(server.lastSeenAt))}</span>
        </div>`
      : '';

  return `${offlineBanner}
    <div class="overview-top">
      <section class="info-panel" aria-label="Server profile">
        <div>
          <div class="panel-header">
            <h2 class="panel-title">Info</h2>
            <span class="panel-meta">${escapeHtml(server.status)}</span>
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
            <dd>${escapeHtml(tempDisplay)}</dd>
            <dt>Uptime</dt>
            <dd class="mono-num">${escapeHtml(formatUptime(server.uptimeSec))}</dd>
          </dl>
          ${cmdNote}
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
          <div class="chart-box">${cpuSvg}</div>
        </section>

        <section class="spark-panel" aria-label="RAM usage">
          <div class="panel-header">
            <h2 class="panel-title">RAM usage</h2>
            <span class="panel-meta mono-num">${escapeHtml(ramHeader)}</span>
          </div>
          <div class="chart-box">${ramSvg}</div>
        </section>
      </div>
    </div>

    <div class="overview-mid">
      <section class="bandwidth-panel" aria-label="Bandwidth">
        <div class="panel-header">
          <h2 class="panel-title">Bandwidth</h2>
        </div>
        <div class="chart-box">${renderBandwidthChart(history)}</div>
      </section>

      <section class="traffic-panel" aria-label="Traffic usage">
        <div class="panel-header">
          <h2 class="panel-title">Traffic usage</h2>
          <span class="panel-meta">${escapeHtml(latest?.monthKey || 'Current month')}</span>
        </div>
        <div class="traffic-gauge-wrap">${renderTrafficGauge(monthBytes, quotaGb)}</div>
      </section>
    </div>

    ${renderDockerSection(latest?.docker, dockerFilter)}`;
}
