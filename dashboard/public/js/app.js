import { api, connectSse } from './api.js';
import { buildClientInstallCommand } from './setupCommands.js';
import {
  renderAlertsView,
  renderEmptyServersState,
  renderOverview,
  renderProcessesView,
  renderServerList,
  renderSettingsView,
  renderStorageView
} from './render.js';

const state = {
  username: 'Operator',
  view: 'servers',
  tab: 'overview',
  dockerFilter: 'all',
  setupOs: 'linux',
  lastCreatedServer: null,
  copyToastTimer: null,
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
  tabOverview: document.getElementById('tab-overview'),
  tabProcesses: document.getElementById('tab-processes'),
  tabProcessesCount: document.getElementById('tab-processes-count'),
  tabStorage: document.getElementById('tab-storage'),
  serverSettingsBtn: document.getElementById('server-settings-btn'),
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

function updateTabsUi() {
  const showServerBar = state.view === 'servers' && Boolean(state.selectedServerId);
  els.topbar.classList.toggle('hidden', !showServerBar);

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
  state.selectedServerId = serverId;
  state.view = 'servers';
  state.processSnapshot = null;
  renderServerSidebar();
  renderWorkspace();
  try {
    state.selectedDetail = await api.getServerDetail(serverId);
    if (state.tab === 'processes') {
      await loadProcesses(serverId);
    }
    renderWorkspace();
  } catch (err) {
    showNotice(`Failed to load server telemetry: ${err.message}`, 'error');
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
          state.selectedDetail.server = payload.server;
          state.selectedDetail.latest = payload.sample;
          state.selectedDetail.history = [...(state.selectedDetail.history || []), payload.sample].slice(-300);
          if (payload.processSummary) {
            state.selectedDetail.processSummary = payload.processSummary;
          }
          if (state.view === 'servers' && (state.tab === 'overview' || state.tab === 'storage')) {
            renderWorkspace();
          } else if (state.view === 'servers' && state.tab === 'processes' && !state.processesPaused && payload.processSummary) {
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
