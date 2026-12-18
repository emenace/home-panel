async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  if (res.status === 401) {
    window.location.href = '/login';
    throw new Error('Session expired');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export const api = {
  getMe: () => requestJson('/api/auth/me'),
  logout: () => requestJson('/api/auth/logout', { method: 'POST', body: '{}' }),
  getServers: () => requestJson('/api/servers'),
  createServer: (payload) =>
    requestJson('/api/servers', { method: 'POST', body: JSON.stringify(payload) }),
  getServerDetail: (id, windowSec = 600) =>
    requestJson(`/api/servers/${encodeURIComponent(id)}?windowSec=${windowSec}`),
  updateServer: (id, payload) =>
    requestJson(`/api/servers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  deleteServer: (id) =>
    requestJson(`/api/servers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  reorderServers: (orderedIds) =>
    requestJson('/api/servers/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds })
    }),
  getProcesses: (id) =>
    requestJson(`/api/servers/${encodeURIComponent(id)}/processes`),
  sendCommand: (id, action) =>
    requestJson(`/api/servers/${encodeURIComponent(id)}/commands`, {
      method: 'POST',
      body: JSON.stringify({ action })
    }),
  getAlerts: (status = 'all') =>
    requestJson(`/api/alerts?status=${encodeURIComponent(status)}`),
  ackAlert: (id) =>
    requestJson(`/api/alerts/${encodeURIComponent(id)}/ack`, { method: 'POST', body: '{}' }),
  getSettings: () => requestJson('/api/settings'),
  updateSettings: (payload) =>
    requestJson('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) })
};

export function connectSse(handlers) {
  let source = null;
  let closed = false;
  let retryMs = 1000;

  function open() {
    if (closed) return;
    handlers.onStatus?.('connecting');
    source = new EventSource('/api/stream');

    source.onopen = () => {
      retryMs = 1000;
      handlers.onStatus?.('live');
    };

    const events = ['snapshot', 'telemetry', 'server-status', 'command-update', 'alert'];
    for (const evt of events) {
      source.addEventListener(evt, (e) => {
        try {
          handlers.onEvent?.(evt, JSON.parse(e.data));
        } catch {
          // Ignore malformed SSE payload frames.
        }
      });
    }

    source.onerror = () => {
      source.close();
      if (closed) return;
      handlers.onStatus?.('reconnecting');
      setTimeout(open, retryMs);
      retryMs = Math.min(15000, retryMs * 2);
    };
  }

  open();
  return () => {
    closed = true;
    source?.close();
  };
}

