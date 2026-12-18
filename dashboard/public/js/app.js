import { api, connectSse } from './api.js';
import { compactChartPoint, MAX_CHART_POINTS } from './charts.js';
import { buildClientInstallCommand } from './setupCommands.js';
import {
  patchOverviewLive,
  renderAlertsView,
  renderEmptyServersState,
  renderOverview,
  renderProcessesView,
  renderServerList,
  renderSettingsView,
  renderStorageView
} from './render.js';

const SUN_SVG =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
  '<circle cx="8" cy="8" r="3" stroke="currentColor" stroke-width="1.4"/>' +
  '<path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" stroke="currentColor" stroke-width="1.4"/>' +
  '</svg>';

const MOON_SVG =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
  '<path d="M13.4 9.7A5.6 5.6 0 0 1 6.3 2.6a5.6 5.6 0 1 0 7.1 7.1Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>' +
  '</svg>';

const state = {
  username: 'Operator',
  view: 'servers',
  tab: 'overview',
  dockerFilter: 'all',
  setupOs: 'linux',
  lastCreatedServer: null,
  copyToastTimer: null,
  lastSidebarSig: '',
  livePatchFrame: null,
  lastProcessFetchAt: 0,
  servers: [],
  selectedServerId: null,
  selectedDetail: null,
  processSnapshot: null,
  processQuery: '',
  processSortKey: 'cpuPct',
  processSortDir: 'desc',
  processesPaused: false,
  alerts: [],
  alertFilter: 'open',
  settings: null,
  settingsFeedback: null,
  openAlertCount: 0,
  lastModalTrigger: null,
  pendingPowerAction: null
};

const els = {
  rail: document.getElementById('rail-nav'),
  serverPane: document.getElementById('server-pane'),
  backdrop: document.getElementById('drawer-backdrop'),
  menuBtn: document.getElementById('mobile-menu-btn'),
  serversBtn: document.getElementById('mobile-servers-btn'),
  railCloseBtn: document.getElementById('rail-close-btn'),
  navServers: document.getElementById('nav-servers'),
  navAlerts: document.getElementById('nav-alerts'),
  navSettings: document.getElementById('nav-settings'),
  railAddBtn: document.getElementById('rail-add-btn'),
  railAlertBadge: document.getElementById('rail-alert-badge'),
  operatorAvatar: document.getElementById('operator-avatar'),
  operatorName: document.getElementById('operator-name'),
  logoutBtn: document.getElementById('logout-btn'),
  activeCount: document.getElementById('active-servers-count'),
  activeList: document.getElementById('active-servers-list'),
  activeEmpty: document.getElementById('active-servers-empty'),
  shutdownCount: document.getElementById('shutdown-servers-count'),
  shutdownList: document.getElementById('shutdown-servers-list'),
  shutdownEmpty: document.getElementById('shutdown-servers-empty'),
  addServerBtn: document.getElementById('add-server-btn'),
  topbar: document.getElementById('workspace-topbar'),
  serverTabs: document.getElementById('server-tabs'),
  tabOverview: document.getElementById('tab-overview'),
  tabProcesses: document.getElementById('tab-processes'),
  tabProcessesCount: document.getElementById('tab-processes-count'),
  tabStorage: document.getElementById('tab-storage'),
  serverSettingsBtn: document.getElementById('server-settings-btn'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  sseDot: document.getElementById('sse-dot'),
  sseLabel: document.getElementById('sse-label'),
  notice: document.getElementById('global-notice'),
  content: document.getElementById('workspace-content')
};

function showNotice(message, kind = 'ok') {
  els.notice.textContent = message;
  els.notice.className = `notice-banner notice-banner--${kind}`;
  els.notice.classList.remove('hidden');
}

function clearNotice() {
  els.notice.classList.add('hidden');
  els.notice.textContent = '';
}

function showCopyToast(message) {
  const toast = document.getElementById('copy-toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('hidden');
  if (state.copyToastTimer) {
    clearTimeout(state.copyToastTimer);
  }
  state.copyToastTimer = setTimeout(() => {
    toast.classList.add('hidden');
    state.copyToastTimer = null;
  }, 2500);
}

async function copyToClipboard(text, successMessage) {
  let copied = false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
  }
  if (!copied) {
    // Fallback enables one-click copy on non-HTTPS local LAN URLs.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.className = 'sr-only';
    document.body.appendChild(area);
    area.select();
    copied = document.execCommand('copy');
    area.remove();
  }
  showCopyToast(copied ? successMessage : 'Copy failed; select the text manually.');
}

function renderSetupCommand() {
  if (!state.lastCreatedServer) return;
  const cmdBox = document.getElementById('new-server-cmd-box');
  cmdBox.textContent = buildClientInstallCommand({
    os: state.setupOs,
    dashboardUrl: window.location.origin,
    serverId: state.lastCreatedServer.id,
    agentToken: state.lastCreatedServer.agentToken,
    repo: state.lastCreatedServer.clientRepo
  });
  for (const btn of document.querySelectorAll('[data-setup-os]')) {
    btn.setAttribute('aria-pressed', btn.dataset.setupOs === state.setupOs ? 'true' : 'false');
  }
}

function closeDrawers() {
  els.rail.classList.remove('rail--open');
  els.serverPane.classList.remove('server-pane--open');
  els.backdrop.classList.remove('drawer-backdrop--open');
  els.menuBtn.setAttribute('aria-expanded', 'false');
  els.serversBtn.setAttribute('aria-expanded', 'false');
}

function openModal(modalId, trigger = document.activeElement) {
  state.lastModalTrigger = trigger;
  const modal = document.getElementById(modalId);
  modal.classList.remove('hidden');
  const firstInput = modal.querySelector('input, button');
  firstInput?.focus();
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  state.lastModalTrigger?.focus?.();
  state.lastModalTrigger = null;
}

function updateRailNav() {
  const map = [
    [els.navServers, 'servers'],
    [els.navAlerts, 'alerts'],
    [els.navSettings, 'settings']
  ];
  for (const [btn, key] of map) {
    btn.classList.toggle('rail-nav-btn--active', state.view === key);
  }
  els.railAddBtn.classList.toggle('rail-quick-add--active', state.view === 'servers');

  if (state.openAlertCount > 0) {
    els.railAlertBadge.textContent = String(state.openAlertCount);
    els.railAlertBadge.classList.remove('hidden');
  } else {
    els.railAlertBadge.classList.add('hidden');
  }
}

function updateThemeUi() {
  if (!els.themeToggleBtn) return;
  const isDark = document.documentElement.dataset.theme === 'dark';
  els.themeToggleBtn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
  els.themeToggleBtn.setAttribute(
    'aria-label',
    isDark ? 'Switch to light mode' : 'Switch to dark mode'
  );
  els.themeToggleBtn.setAttribute(
    'title',
    isDark ? 'Switch to light mode' : 'Switch to dark mode'
  );
  els.themeToggleBtn.innerHTML = isDark ? SUN_SVG : MOON_SVG;
}

function updateTabsUi() {
  const showServerBar = state.view === 'servers' && Boolean(state.selectedServerId);
  els.serverTabs.classList.toggle('hidden', !showServerBar);
  els.serverSettingsBtn.classList.toggle('hidden', !showServerBar);

  const tabs = [
    [els.tabOverview, 'overview'],
    [els.tabProcesses, 'processes'],
    [els.tabStorage, 'storage']
  ];
  for (const [btn, key] of tabs) {
    const active = state.tab === key;
    btn.classList.toggle('tab-btn--active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  }

  const procCount =
    state.selectedDetail?.processSummary?.totalCount ??
    state.servers.find((s) => s.id === state.selectedServerId)?.processCount ??
    0;
  els.tabProcessesCount.textContent = String(procCount);
}

function renderServerSidebar() {
  const sig =
    `${state.selectedServerId || ''}|` +
    state.servers
      .map((s) => `${s.id}:${s.name}:${s.status}:${s.primaryIp || ''}:${s.cpuCores || 0}:${s.ramTotalBytes || 0}`)
      .join(';');
  if (sig === state.lastSidebarSig) return;
  state.lastSidebarSig = sig;

  const { activeCount, shutdownCount, activeHtml, shutdownHtml } = renderServerList(
    state.servers,
    state.selectedServerId
  );
  els.activeCount.textContent = String(activeCount);
  els.shutdownCount.textContent = String(shutdownCount);
  els.activeList.innerHTML = activeHtml;
  els.shutdownList.innerHTML = shutdownHtml;
  els.activeEmpty.classList.toggle('hidden', activeCount > 0);
  els.shutdownEmpty.classList.toggle('hidden', shutdownCount > 0);
}

async function persistServerOrder(nextServers, prevServers, focusServerId = null) {
  state.servers = nextServers;
  state.lastSidebarSig = '';
  renderServerSidebar();
  if (focusServerId) {
    const btn = els.serverPane.querySelector(`[data-select-server="${CSS.escape(focusServerId)}"]`);
    if (btn) btn.focus();
  }

  try {
    const res = await api.reorderServers(nextServers.map((s) => s.id));
    if (Array.isArray(res.servers)) {
      state.servers = res.servers;
      state.lastSidebarSig = '';
      renderServerSidebar();
      if (focusServerId) {
        const btn = els.serverPane.querySelector(`[data-select-server="${CSS.escape(focusServerId)}"]`);
        if (btn) btn.focus();
      }
    }
    showCopyToast('Server order saved');
  } catch (err) {
    state.servers = prevServers;
    state.lastSidebarSig = '';
    renderServerSidebar();
    showCopyToast(err.message || 'Failed to save server order');
  }
}

function reorderRelative(dragId, targetId, placeAfter) {
  if (!dragId || !targetId || dragId === targetId) return null;
  const fromIdx = state.servers.findIndex((s) => s.id === dragId);
  if (fromIdx === -1) return null;
  const dragged = state.servers[fromIdx];
  const rest = state.servers.filter((s) => s.id !== dragId);
  const targetIdx = rest.findIndex((s) => s.id === targetId);
  if (targetIdx === -1) return null;

  const insertIdx = placeAfter ? targetIdx + 1 : targetIdx;
  const next = [...rest.slice(0, insertIdx), dragged, ...rest.slice(insertIdx)];
  const unchanged = next.every((s, idx) => s.id === state.servers[idx].id);
  return unchanged ? null : next;
}

function moveServerByKey(serverId, direction) {
  const target = state.servers.find((s) => s.id === serverId);
  if (!target) return null;
  const isActive = target.status === 'active';
  const groupItems = state.servers.filter((s) => (s.status === 'active') === isActive);
  const idx = groupItems.findIndex((s) => s.id === serverId);
  const neighbor = groupItems[idx + direction];
  if (!neighbor) return null;
  return reorderRelative(serverId, neighbor.id, direction > 0);
}

function scheduleLivePatch() {
  if (state.livePatchFrame !== null) return;
  state.livePatchFrame = requestAnimationFrame(() => {
    state.livePatchFrame = null;
    updateTabsUi();
    if (!state.selectedDetail || state.view !== 'servers') return;
    if (state.tab === 'overview') {
      const patched = patchOverviewLive(els.content, state.selectedDetail, {
        dockerFilter: state.dockerFilter
      });
      if (!patched) renderWorkspace();
    } else if (state.tab === 'storage') {
      renderWorkspace();
    }
  });
}

function renderWorkspace() {
  updateRailNav();
  updateTabsUi();

  const activeEl = document.activeElement;
  const preserveFilterFocus = activeEl && activeEl.id === 'proc-filter';
  const selStart = preserveFilterFocus ? activeEl.selectionStart : null;
  const selEnd = preserveFilterFocus ? activeEl.selectionEnd : null;

  if (state.view === 'alerts') {
    els.content.innerHTML = renderAlertsView(state.alerts, state.alertFilter);
    return;
  }

  if (state.view === 'settings') {
    els.content.innerHTML = renderSettingsView(state.settings || {}, state.settingsFeedback);
    return;
  }

  if (state.servers.length === 0) {
    els.content.innerHTML = renderEmptyServersState();
    return;
  }

  if (!state.selectedDetail) {
    els.content.innerHTML = '<section class="section-view"><p class="panel-meta">Loading server telemetry...</p></section>';
    return;
  }

  if (state.tab === 'overview') {
    els.content.innerHTML = renderOverview(state.selectedDetail, {
      dockerFilter: state.dockerFilter
    });
    return;
  }

  if (state.tab === 'processes') {
    els.content.innerHTML = renderProcessesView(state.selectedDetail, state.processSnapshot, {
      query: state.processQuery,
      sortKey: state.processSortKey,
      sortDir: state.processSortDir,
      paused: state.processesPaused
    });
    if (preserveFilterFocus) {
      const input = document.getElementById('proc-filter');
      if (input) {
        input.focus();
        if (selStart !== null && selEnd !== null) {
          input.setSelectionRange(selStart, selEnd);
        }
      }
    }
    return;
  }

  els.content.innerHTML = renderStorageView(state.selectedDetail);
}

async function loadProcesses(serverId) {
  if (!serverId) return;
  try {
    state.processSnapshot = await api.getProcesses(serverId);
    if (state.view === 'servers' && state.tab === 'processes') {
      renderWorkspace();
    }
  } catch (err) {
    showNotice(`Failed to load processes: ${err.message}`, 'error');
  }
}

async function loadAlerts() {
  try {
    const res = await api.getAlerts(state.alertFilter);
    state.alerts = res.alerts || [];
    state.openAlertCount = res.openCount ?? state.openAlertCount;
    renderWorkspace();
  } catch (err) {
    showNotice(`Failed to load alerts: ${err.message}`, 'error');
  }
}

async function loadSettings() {
  try {
    const res = await api.getSettings();
    state.settings = res.settings || {};
    renderWorkspace();
  } catch (err) {
    showNotice(`Failed to load settings: ${err.message}`, 'error');
  }
}

async function selectServer(serverId) {
  const switching = state.selectedServerId !== serverId;
  state.selectedServerId = serverId;
  state.view = 'servers';
  if (switching) {
    state.selectedDetail = null;
    state.processSnapshot = null;
  }
  renderServerSidebar();
  renderWorkspace();
  try {
    const detail = await api.getServerDetail(serverId);
    if (state.selectedServerId !== serverId) return;
    detail.history = (detail.history || []).slice(-MAX_CHART_POINTS).map(compactChartPoint);
    state.selectedDetail = detail;
    if (state.tab === 'processes') {
      await loadProcesses(serverId);
    }
    renderWorkspace();
  } catch (err) {
    if (state.selectedServerId === serverId) {
      showNotice(`Failed to load server telemetry: ${err.message}`, 'error');
    }
  }
}

async function refreshServerList(preferId = null) {
  const res = await api.getServers();
  state.servers = res.servers || [];
  state.openAlertCount = res.openAlertCount || 0;

  if (preferId && state.servers.some((s) => s.id === preferId)) {
    state.selectedServerId = preferId;
  } else if (!state.selectedServerId || !state.servers.some((s) => s.id === state.selectedServerId)) {
    const firstActive = state.servers.find((s) => s.status === 'active');
    state.selectedServerId = firstActive?.id || state.servers[0]?.id || null;
  }

  renderServerSidebar();
  if (state.selectedServerId) {
    await selectServer(state.selectedServerId);
  } else {
    state.selectedDetail = null;
    renderWorkspace();
  }
}

function openAddServerModal(trigger) {
  document.getElementById('modal-add-title').textContent = 'Add Server';
  document.getElementById('add-server-form').reset();
  document.getElementById('add-server-form').classList.remove('hidden');
  document.getElementById('add-server-token-view').classList.add('hidden');
  document.getElementById('add-server-error').classList.add('hidden');
  openModal('modal-add-server', trigger);
}

function openTokenCommandModal({ id, agentToken, clientRepo, title = 'Agent Setup Command', trigger = null }) {
  state.lastCreatedServer = { id, agentToken, clientRepo };
  document.getElementById('modal-add-title').textContent = title;
  document.getElementById('add-server-form').classList.add('hidden');
  document.getElementById('add-server-token-view').classList.remove('hidden');
  document.getElementById('new-server-token-box').textContent = agentToken;
  renderSetupCommand();
  if (document.getElementById('modal-add-server').classList.contains('hidden')) {
    openModal('modal-add-server', trigger);
  }
}

function openPowerModal(action, trigger) {
  if (!state.selectedDetail) return;
  state.pendingPowerAction = action;
  const label = action === 'stop' ? 'STOP' : 'RESTART';
  document.getElementById('modal-power-title').textContent = `Confirm ${label} (Dry-Run)`;
  document.getElementById('modal-power-body').textContent =
    `Queue a dry-run ${label} command for "${state.selectedDetail.server.name}"?`;
  document.getElementById('power-modal-error').classList.add('hidden');
  openModal('modal-confirm-power', trigger);
}

function openServerSettingsModal(trigger) {
  if (!state.selectedDetail) return;
  const srv = state.selectedDetail.server;
  document.getElementById('edit-server-name').value = srv.name;
  document.getElementById('edit-server-quota').value = srv.trafficQuotaGb ?? '';
  document.getElementById('edit-server-feedback').classList.add('hidden');
  document.getElementById('rotated-token-wrap').classList.add('hidden');
  openModal('modal-server-settings', trigger);
}

function bindEvents() {
  els.menuBtn.addEventListener('click', () => {
    const open = !els.rail.classList.contains('rail--open');
    closeDrawers();
    if (open) {
      els.rail.classList.add('rail--open');
      els.backdrop.classList.add('drawer-backdrop--open');
      els.menuBtn.setAttribute('aria-expanded', 'true');
    }
  });

  els.serversBtn.addEventListener('click', () => {
    const open = !els.serverPane.classList.contains('server-pane--open');
    closeDrawers();
    if (open) {
      els.serverPane.classList.add('server-pane--open');
      els.backdrop.classList.add('drawer-backdrop--open');
      els.serversBtn.setAttribute('aria-expanded', 'true');
    }
  });

  els.railCloseBtn.addEventListener('click', closeDrawers);
  els.backdrop.addEventListener('click', closeDrawers);

  for (const btn of [els.navServers, els.navAlerts, els.navSettings]) {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      state.settingsFeedback = null;
      closeDrawers();
      renderWorkspace();
      if (state.view === 'alerts') loadAlerts();
      if (state.view === 'settings') loadSettings();
    });
  }

  els.railAddBtn.addEventListener('click', (e) => openAddServerModal(e.currentTarget));
  els.addServerBtn.addEventListener('click', (e) => openAddServerModal(e.currentTarget));
  els.serverSettingsBtn.addEventListener('click', (e) => openServerSettingsModal(e.currentTarget));
  els.themeToggleBtn?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('hp_theme', next);
    } catch {
      // Ignore storage errors in restricted browser contexts.
    }
    updateThemeUi();
  });

  els.logoutBtn.addEventListener('click', async () => {
    await api.logout().catch(() => {});
    window.location.href = '/login';
  });

  for (const tabBtn of [els.tabOverview, els.tabProcesses, els.tabStorage]) {
    tabBtn.addEventListener('click', () => {
      state.tab = tabBtn.dataset.tab;
      renderWorkspace();
      if (state.tab === 'processes' && state.selectedServerId) {
        loadProcesses(state.selectedServerId);
      }
    });
  }

  els.serverPane.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-select-server]');
    if (!btn) return;
    closeDrawers();
    selectServer(btn.dataset.selectServer);
  });

  let dragServer = null;
  const clearDragMarkers = () => {
    els.serverPane
      .querySelectorAll('.server-list-item--dragging, .server-list-item--drop-before, .server-list-item--drop-after')
      .forEach((el) => {
        el.classList.remove(
          'server-list-item--dragging',
          'server-list-item--drop-before',
          'server-list-item--drop-after'
        );
      });
  };

  els.serverPane.addEventListener('dragstart', (e) => {
    const item = e.target.closest('.server-list-item[data-server-id]');
    if (!item) return;
    dragServer = { id: item.dataset.serverId, group: item.dataset.serverGroup };
    item.classList.add('server-list-item--dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragServer.id);
    }
  });

  els.serverPane.addEventListener('dragover', (e) => {
    if (!dragServer) return;
    const item = e.target.closest('.server-list-item[data-server-id]');
    if (!item || item.dataset.serverGroup !== dragServer.group || item.dataset.serverId === dragServer.id) {
      return;
    }
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    const rect = item.getBoundingClientRect();
    const placeAfter = e.clientY - rect.top > rect.height / 2;
    els.serverPane
      .querySelectorAll('.server-list-item--drop-before, .server-list-item--drop-after')
      .forEach((el) => {
        if (el !== item) {
          el.classList.remove('server-list-item--drop-before', 'server-list-item--drop-after');
        }
      });
    item.classList.toggle('server-list-item--drop-before', !placeAfter);
    item.classList.toggle('server-list-item--drop-after', placeAfter);
  });

  els.serverPane.addEventListener('dragleave', (e) => {
    const item = e.target.closest('.server-list-item[data-server-id]');
    if (!item || (e.relatedTarget && item.contains(e.relatedTarget))) return;
    item.classList.remove('server-list-item--drop-before', 'server-list-item--drop-after');
  });

  els.serverPane.addEventListener('drop', (e) => {
    if (!dragServer) return;
    const item = e.target.closest('.server-list-item[data-server-id]');
    if (!item || item.dataset.serverGroup !== dragServer.group || item.dataset.serverId === dragServer.id) {
      return;
    }
    e.preventDefault();
    const rect = item.getBoundingClientRect();
    const placeAfter = e.clientY - rect.top > rect.height / 2;
    const prevServers = state.servers.slice();
    const nextServers = reorderRelative(dragServer.id, item.dataset.serverId, placeAfter);
    dragServer = null;
    clearDragMarkers();
    if (nextServers) {
      persistServerOrder(nextServers, prevServers);
    }
  });

  els.serverPane.addEventListener('dragend', () => {
    dragServer = null;
    clearDragMarkers();
  });

  els.serverPane.addEventListener('keydown', (e) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const btn = e.target.closest('[data-select-server]');
    if (!btn) return;
    e.preventDefault();
    const direction = e.key === 'ArrowUp' ? -1 : 1;
    const serverId = btn.dataset.selectServer;
    const prevServers = state.servers.slice();
    const nextServers = moveServerByKey(serverId, direction);
    if (nextServers) {
      persistServerOrder(nextServers, prevServers, serverId);
    }
  });

  els.content.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'proc-filter') {
      state.processQuery = e.target.value;
      renderWorkspace();
    }
  });

  els.content.addEventListener('submit', async (e) => {
    if (e.target && e.target.id === 'global-settings-form') {
      e.preventDefault();
      const formData = new FormData(e.target);
      const payload = {};
      for (const [k, v] of formData.entries()) {
        payload[k] = Number(v);
      }
      try {
        const res = await api.updateSettings(payload);
        state.settings = res.settings;
        state.settingsFeedback = { kind: 'ok', text: 'Settings saved.' };
      } catch (err) {
        state.settingsFeedback = { kind: 'error', text: err.message };
      }
      renderWorkspace();
    }
  });

  els.content.addEventListener('click', async (e) => {
    const addBtn = e.target.closest('[data-action="open-add-server"]');
    if (addBtn) {
      openAddServerModal(addBtn);
      return;
    }

    const settingsBtn = e.target.closest('[data-action="open-server-settings"]');
    if (settingsBtn) {
      openServerSettingsModal(settingsBtn);
      return;
    }

    const powerBtn = e.target.closest('[data-power-action]');
    if (powerBtn) {
      openPowerModal(powerBtn.dataset.powerAction, powerBtn);
      return;
    }

    const filterBtn = e.target.closest('[data-docker-filter]');
    if (filterBtn) {
      state.dockerFilter = filterBtn.dataset.dockerFilter;
      renderWorkspace();
      return;
    }

    const sortBtn = e.target.closest('[data-sort-proc]');
    if (sortBtn) {
      const key = sortBtn.dataset.sortProc;
      if (state.processSortKey === key) {
        state.processSortDir = state.processSortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.processSortKey = key;
        state.processSortDir = key === 'user' || key === 'command' || key === 'pid' ? 'asc' : 'desc';
      }
      renderWorkspace();
      return;
    }

    if (e.target.closest('#proc-pause-btn')) {
      state.processesPaused = !state.processesPaused;
      renderWorkspace();
      return;
    }

    if (e.target.closest('#proc-refresh-btn') && state.selectedServerId) {
      await loadProcesses(state.selectedServerId);
      return;
    }

    const alertFilterBtn = e.target.closest('[data-alert-filter]');
    if (alertFilterBtn) {
      state.alertFilter = alertFilterBtn.dataset.alertFilter;
      await loadAlerts();
      return;
    }

    const ackBtn = e.target.closest('[data-ack-alert]');
    if (ackBtn) {
      try {
        const res = await api.ackAlert(ackBtn.dataset.ackAlert);
        state.openAlertCount = res.openCount ?? 0;
        await loadAlerts();
        updateRailNav();
      } catch (err) {
        showNotice(`Failed to acknowledge alert: ${err.message}`, 'error');
      }
    }
  });

  document.addEventListener('click', (e) => {
    const closeBtn = e.target.closest('[data-close-modal]');
    if (closeBtn) {
      closeModal(closeBtn.dataset.closeModal);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDrawers();
      closeModal('modal-add-server');
      closeModal('modal-confirm-power');
      closeModal('modal-server-settings');
    }
  });

  document.getElementById('add-server-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('add-server-error');
    errEl.classList.add('hidden');
    const name = document.getElementById('add-server-name').value.trim();
    const rawQuota = document.getElementById('add-server-quota').value.trim();
    const payload = { name };
    if (rawQuota) payload.trafficQuotaGb = Number(rawQuota);

    try {
      const res = await api.createServer(payload);
      openTokenCommandModal({
        id: res.server.id,
        agentToken: res.agentToken,
        clientRepo: res.clientRepo,
        title: 'Add Server - Setup Command'
      });
      await refreshServerList(res.server.id);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  for (const btn of document.querySelectorAll('[data-setup-os]')) {
    btn.addEventListener('click', () => {
      state.setupOs = btn.dataset.setupOs;
      renderSetupCommand();
    });
  }

  document.getElementById('copy-token-btn').addEventListener('click', () => {
    const text = document.getElementById('new-server-token-box').textContent;
    copyToClipboard(text, 'Token copied to clipboard');
  });

  document.getElementById('copy-cmd-btn').addEventListener('click', () => {
    const text = document.getElementById('new-server-cmd-box').textContent;
    copyToClipboard(text, 'Command copied to clipboard');
  });

  document.getElementById('copy-rotated-token-btn').addEventListener('click', () => {
    const text = document.getElementById('rotated-token-box').textContent;
    copyToClipboard(text, 'Token copied to clipboard');
  });

  document.getElementById('confirm-power-btn').addEventListener('click', async () => {
    if (!state.selectedServerId || !state.pendingPowerAction) return;
    const errEl = document.getElementById('power-modal-error');
    errEl.classList.add('hidden');
    try {
      const res = await api.sendCommand(state.selectedServerId, state.pendingPowerAction);
      closeModal('modal-confirm-power');
      showNotice(
        `Queued dry-run ${res.command.action.toUpperCase()} command (${res.command.status}).`,
        'ok'
      );
      if (state.selectedDetail) {
        state.selectedDetail.commands = [res.command, ...(state.selectedDetail.commands || [])].slice(0, 15);
        renderWorkspace();
      }
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  document.getElementById('server-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.selectedServerId) return;
    const fb = document.getElementById('edit-server-feedback');
    const name = document.getElementById('edit-server-name').value.trim();
    const rawQuota = document.getElementById('edit-server-quota').value.trim();
    try {
      await api.updateServer(state.selectedServerId, {
        name,
        trafficQuotaGb: rawQuota ? Number(rawQuota) : null
      });
      fb.textContent = 'Server updated.';
      fb.className = 'form-feedback form-feedback--ok';
      fb.classList.remove('hidden');
      await refreshServerList(state.selectedServerId);
    } catch (err) {
      fb.textContent = err.message;
      fb.className = 'form-feedback form-feedback--error';
      fb.classList.remove('hidden');
    }
  });

  document.getElementById('rotate-token-btn').addEventListener('click', async () => {
    if (!state.selectedServerId) return;
    const fb = document.getElementById('edit-server-feedback');
    try {
      const res = await api.updateServer(state.selectedServerId, { rotateToken: true });
      closeModal('modal-server-settings');
      openTokenCommandModal({
        id: res.server.id,
        agentToken: res.agentToken,
        clientRepo: res.clientRepo,
        title: 'Token Revoked - Agent Setup Command',
        trigger: els.serverSettingsBtn
      });
      showNotice(`Previous token revoked for "${res.server.name}". Copy the new setup command.`, 'ok');
    } catch (err) {
      fb.textContent = err.message;
      fb.className = 'form-feedback form-feedback--error';
      fb.classList.remove('hidden');
    }
  });

  document.getElementById('delete-server-btn').addEventListener('click', async () => {
    if (!state.selectedServerId) return;
    try {
      await api.deleteServer(state.selectedServerId);
      closeModal('modal-server-settings');
      showNotice('Server deleted.', 'ok');
      await refreshServerList();
    } catch (err) {
      const fb = document.getElementById('edit-server-feedback');
      fb.textContent = err.message;
      fb.className = 'form-feedback form-feedback--error';
      fb.classList.remove('hidden');
    }
  });
}

async function init() {
  updateThemeUi();
  bindEvents();
  try {
    const me = await api.getMe();
    state.username = me.username || 'Operator';
    els.operatorName.textContent = state.username;
    els.operatorAvatar.textContent = state.username.slice(0, 1).toUpperCase();
    await refreshServerList();
  } catch (err) {
    showNotice(`Initialization error: ${err.message}`, 'error');
  }

  connectSse({
    onStatus: (status) => {
      els.sseLabel.textContent = status === 'live' ? 'Live' : 'Reconnecting';
      els.sseDot.className = `sse-dot ${status === 'live' ? '' : 'sse-dot--warn'}`;
    },
    onEvent: async (evt, payload) => {
      if (evt === 'snapshot') {
        state.servers = payload.servers || state.servers;
        state.openAlertCount = payload.openAlertCount ?? state.openAlertCount;
        renderServerSidebar();
        updateRailNav();
        return;
      }

      if (evt === 'telemetry') {
        const idx = state.servers.findIndex((s) => s.id === payload.serverId);
        if (idx >= 0) {
          state.servers[idx] = {
            ...state.servers[idx],
            ...payload.server,
            latest: payload.sample,
            processCount: payload.processSummary?.totalCount ?? state.servers[idx].processCount
          };
        }
        if (state.selectedDetail && state.selectedServerId === payload.serverId) {
          const compact = compactChartPoint(payload.sample);
          const nextHistory = (state.selectedDetail.history || []).slice(-(MAX_CHART_POINTS - 1));
          if (compact) nextHistory.push(compact);
          const prevLatest = state.selectedDetail.latest;
          let nextLatest = payload.sample;
          if (
            nextLatest &&
            nextLatest.tempC == null &&
            typeof prevLatest?.tempC === 'number' &&
            Number.isFinite(prevLatest.tempC)
          ) {
            nextLatest = {
              ...nextLatest,
              tempC: prevLatest.tempC,
              tempReason: null,
              sensors:
                Array.isArray(nextLatest.sensors) && nextLatest.sensors.length > 0
                  ? nextLatest.sensors
                  : prevLatest.sensors || []
            };
          }
          state.selectedDetail.server = payload.server;
          state.selectedDetail.latest = nextLatest;
          state.selectedDetail.history = nextHistory;
          if (payload.processSummary) {
            state.selectedDetail.processSummary = payload.processSummary;
          }
          if (state.view === 'servers' && (state.tab === 'overview' || state.tab === 'storage')) {
            scheduleLivePatch();
          } else if (
            state.view === 'servers' &&
            state.tab === 'processes' &&
            !state.processesPaused &&
            payload.processSummary &&
            Date.now() - state.lastProcessFetchAt >= 4000
          ) {
            state.lastProcessFetchAt = Date.now();
            await loadProcesses(payload.serverId);
          }
        }
        renderServerSidebar();
        return;
      }

      if (evt === 'server-status') {
        await refreshServerList(state.selectedServerId);
        return;
      }

      if (evt === 'command-update' && state.selectedDetail && payload.serverId === state.selectedServerId) {
        const cmds = state.selectedDetail.commands || [];
        const existingIdx = cmds.findIndex((c) => c.id === payload.id);
        if (existingIdx >= 0) {
          cmds[existingIdx] = payload;
        } else {
          cmds.unshift(payload);
        }
        state.selectedDetail.commands = cmds.slice(0, 15);
        if (payload.status === 'acknowledged') {
          showNotice(`Dry-run ${payload.action.toUpperCase()} acknowledged by client.`, 'ok');
        }
        if (state.view === 'servers' && state.tab === 'overview') {
          renderWorkspace();
        }
        return;
      }

      if (evt === 'alert') {
        if (typeof payload.openCount === 'number') {
          state.openAlertCount = payload.openCount;
        } else if (!payload.acknowledgedAt) {
          state.openAlertCount += 1;
        }
        updateRailNav();
        if (state.view === 'alerts') {
          await loadAlerts();
        }
      }
    }
  });
}

init();
