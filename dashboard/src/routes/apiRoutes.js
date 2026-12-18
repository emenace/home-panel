import crypto from 'node:crypto';
import { generateAgentToken, hashAgentToken } from '../server/auth.js';

function parseOptionalQuota(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) return undefined;
  return n;
}

const VALID_SETTING_BOUNDS = {
  offline_timeout_sec: [5, 3600],
  retention_hours: [1, 720],
  cpu_warn_pct: [1, 100],
  ram_warn_pct: [1, 100],
  disk_warn_pct: [1, 100],
  temp_warn_c: [20, 150],
  default_traffic_quota_gb: [1, 1_000_000]
};

export async function handleApiRoutes({
  method,
  pathname,
  url,
  req,
  res,
  config = {},
  repo,
  sse,
  session,
  readJson,
  sendJson
}) {
  const clientRepo = {
    owner: config.clientRepoOwner || 'emenace',
    name: config.clientRepoName || 'home-panel',
    branch: config.clientRepoBranch || 'main'
  };
  if (!session) {
    sendJson(res, 401, { ok: false, error: 'Unauthorized' });
    return true;
  }

  if (method === 'GET' && pathname === '/api/stream') {
    const servers = repo.listServers();
    const accepted = sse.addClient(req, res, {
      event: 'snapshot',
      data: {
        servers,
        openAlertCount: repo.countOpenAlerts()
      }
    });
    if (!accepted) {
      sendJson(res, 503, { ok: false, error: 'Maximum SSE client limit reached' });
    }
    return true;
  }

  if (method === 'GET' && pathname === '/api/servers') {
    const servers = repo.listServers();
    const activeCount = servers.filter((s) => s.status === 'active').length;
    const shutdownCount = servers.filter((s) => s.status !== 'active').length;
    sendJson(res, 200, {
      servers,
      counts: {
        total: servers.length,
        active: activeCount,
        shutdown: shutdownCount
      },
      openAlertCount: repo.countOpenAlerts(),
      settings: repo.getSettings()
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/servers') {
    const body = await readJson(req, 32 * 1024);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 64) {
      sendJson(res, 400, { ok: false, error: 'Server name must be 1 to 64 characters' });
      return true;
    }

    const quota = parseOptionalQuota(body.trafficQuotaGb);
    if (quota === undefined) {
      sendJson(res, 400, { ok: false, error: 'Invalid trafficQuotaGb value' });
      return true;
    }

    const id = crypto.randomUUID();
    const agentToken = generateAgentToken();
    const tokenHash = hashAgentToken(agentToken);
    const server = repo.createServer({
      id,
      name,
      trafficQuotaGb: quota,
      tokenHash
    });

    sse.broadcast('server-status', { serverId: server.id, status: server.status });
    sendJson(res, 201, { server, agentToken, clientRepo });
    return true;
  }

  if (method === 'POST' && pathname === '/api/servers/reorder') {
    const body = await readJson(req);
    const orderedIds = body?.orderedIds;
    if (
      !Array.isArray(orderedIds) ||
      orderedIds.length === 0 ||
      orderedIds.length > 500 ||
      orderedIds.some((id) => typeof id !== 'string' || !id.trim())
    ) {
      sendJson(res, 400, { error: 'orderedIds must be a non-empty array of server IDs' });
      return true;
    }

    const servers = repo.reorderServers(orderedIds.map((id) => id.trim()));
    sendJson(res, 200, { ok: true, servers });
    return true;
  }

  const serverDetailMatch = /^\/api\/servers\/([^/]+)$/.exec(pathname);
  if (serverDetailMatch) {
    const serverId = decodeURIComponent(serverDetailMatch[1]);

    if (method === 'GET') {
      const server = repo.getServerById(serverId);
      if (!server) {
        sendJson(res, 404, { ok: false, error: 'Server not found' });
        return true;
      }
      const rawLimit = Number.parseInt(url.searchParams.get('limit') || '60', 10);
      const limit = Number.isInteger(rawLimit) && rawLimit >= 10 && rawLimit <= 120 ? rawLimit : 60;

      const latest = repo.getLatestTelemetry(serverId);
      const history = repo.getChartHistory(serverId, limit);
      const processes = repo.getProcessSnapshot(serverId);
      const commands = repo.listRecentCommands(serverId, 15);
      const settings = repo.getSettings();

      sendJson(res, 200, {
        server,
        latest,
        history,
        processSummary: processes
          ? {
              ts: processes.ts,
              totalCount: processes.totalCount,
              runningCount: processes.runningCount
            }
          : null,
        commands,
        settings
      });
      return true;
    }

    if (method === 'PATCH') {
      const body = await readJson(req, 32 * 1024);
      const patch = {};

      if (body.name !== undefined) {
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (!name || name.length > 64) {
          sendJson(res, 400, { ok: false, error: 'Server name must be 1 to 64 characters' });
          return true;
        }
        patch.name = name;
      }

      if (body.trafficQuotaGb !== undefined) {
        const quota = parseOptionalQuota(body.trafficQuotaGb);
        if (quota === undefined) {
          sendJson(res, 400, { ok: false, error: 'Invalid trafficQuotaGb value' });
          return true;
        }
        patch.trafficQuotaGb = quota;
      }

      let agentToken = null;
      if (body.rotateToken === true) {
        agentToken = generateAgentToken();
        patch.tokenHash = hashAgentToken(agentToken);
      }

      const updated = repo.updateServer(serverId, patch);
      if (!updated) {
        sendJson(res, 404, { ok: false, error: 'Server not found' });
        return true;
      }

      sendJson(
        res,
        200,
        agentToken ? { server: updated, agentToken, clientRepo } : { server: updated }
      );
      return true;
    }

    if (method === 'DELETE') {
      const deleted = repo.deleteServer(serverId);
      if (!deleted) {
        sendJson(res, 404, { ok: false, error: 'Server not found' });
        return true;
      }
      sse.broadcast('server-status', { serverId, deleted: true });
      sendJson(res, 200, { ok: true });
      return true;
    }
  }

  const procMatch = /^\/api\/servers\/([^/]+)\/processes$/.exec(pathname);
  if (method === 'GET' && procMatch) {
    const serverId = decodeURIComponent(procMatch[1]);
    const server = repo.getServerById(serverId);
    if (!server) {
      sendJson(res, 404, { ok: false, error: 'Server not found' });
      return true;
    }
    const snapshot = repo.getProcessSnapshot(serverId);
    sendJson(
      res,
      200,
      snapshot || { serverId, ts: null, totalCount: 0, runningCount: 0, processes: [] }
    );
    return true;
  }

  const cmdMatch = /^\/api\/servers\/([^/]+)\/commands$/.exec(pathname);
  if (method === 'POST' && cmdMatch) {
    const serverId = decodeURIComponent(cmdMatch[1]);
    const server = repo.getServerById(serverId);
    if (!server) {
      sendJson(res, 404, { ok: false, error: 'Server not found' });
      return true;
    }
    const body = await readJson(req, 32 * 1024);
    if (body.action !== 'stop' && body.action !== 'restart') {
      sendJson(res, 400, { ok: false, error: 'Action must be "stop" or "restart"' });
      return true;
    }

    const command = repo.createCommand({
      id: crypto.randomUUID(),
      serverId,
      action: body.action,
      requestedBy: session.username
    });
    sse.broadcast('command-update', command);
    sendJson(res, 201, { command });
    return true;
  }

  if (method === 'GET' && pathname === '/api/alerts') {
    const status = url.searchParams.get('status') === 'open' ? 'open' : 'all';
    sendJson(res, 200, {
      alerts: repo.listAlerts(status),
      openCount: repo.countOpenAlerts()
    });
    return true;
  }

  const alertAckMatch = /^\/api\/alerts\/(\d+)\/ack$/.exec(pathname);
  if (method === 'POST' && alertAckMatch) {
    const alertId = Number.parseInt(alertAckMatch[1], 10);
    const alert = repo.ackAlert(alertId);
    if (!alert) {
      sendJson(res, 404, { ok: false, error: 'Alert not found' });
      return true;
    }
    sse.broadcast('alert', { ...alert, openCount: repo.countOpenAlerts() });
    sendJson(res, 200, { ok: true, alert, openCount: repo.countOpenAlerts() });
    return true;
  }

  if (method === 'GET' && pathname === '/api/settings') {
    sendJson(res, 200, { settings: repo.getSettings() });
    return true;
  }

  if (method === 'PATCH' && pathname === '/api/settings') {
    const body = await readJson(req, 32 * 1024);
    const patch = {};
    for (const [key, [min, max]] of Object.entries(VALID_SETTING_BOUNDS)) {
      if (body[key] === undefined) continue;
      const n = Number(body[key]);
      if (!Number.isFinite(n) || n < min || n > max) {
        sendJson(res, 400, {
          ok: false,
          error: `Setting ${key} must be between ${min} and ${max}`
        });
        return true;
      }
      patch[key] = n;
    }
    const settings = repo.updateSettings(patch);
    sendJson(res, 200, { ok: true, settings });
    return true;
  }

  return false;
}

