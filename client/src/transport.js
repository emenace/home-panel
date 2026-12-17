export function createTransport(config, fetchImpl = globalThis.fetch) {
  function buildHeaders() {
    const headers = {
      Authorization: `Bearer ${config.agentToken}`,
      'Content-Type': 'application/json'
    };
    if (config.serverId) {
      headers['X-Server-Id'] = config.serverId;
    }
    return headers;
  }

  async function postJson(pathname, payload) {
    const url = `${config.dashboardUrl}${pathname}`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: buildHeaders(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000)
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} on ${pathname}: ${text.slice(0, 200)}`);
    }
    return res.json();
  }

  return {
    register: (profile) => postJson('/api/agent/register', profile),
    sendTelemetry: (payload) => postJson('/api/agent/telemetry', payload),
    ackCommand: (commandId, body) =>
      postJson(`/api/agent/commands/${encodeURIComponent(commandId)}/ack`, body)
  };
}

