import { authenticateAgent } from '../server/auth.js';
import { evaluateTelemetry } from '../server/evaluator.js';

function optString(value, maxLen = 160) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

function optNumber(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

function optInt(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const n = optNumber(value, min, max);
  return n === null ? null : Math.round(n);
}

export async function handleAgentRoutes({
  method,
  pathname,
  req,
  res,
  repo,
  sse,
  readJson,
  sendJson
}) {
  if (!pathname.startsWith('/api/agent/')) return false;

  const server = authenticateAgent(req, repo);
  if (!server) {
    sendJson(res, 401, { ok: false, error: 'Invalid agent token' });
    return true;
  }

  if (method === 'POST' && pathname === '/api/agent/register') {
    const body = await readJson(req, 32 * 1024);
    const updated = repo.registerAgentProfile(server.id, {
      osName: optString(body.osName, 120),
      arch: optString(body.arch, 40),
      cpuModel: optString(body.cpuModel, 160),
      cpuCores: optInt(body.cpuCores, 1, 4096),
      ramTotalBytes: optInt(body.ramTotalBytes, 1),
      storageTotalBytes: optInt(body.storageTotalBytes, 0),
      primaryIp: optString(body.primaryIp, 64),
      agentVersion: optString(body.agentVersion, 40),
      uptimeSec: optInt(body.uptimeSec, 0)
    });

    sse.broadcast('server-status', {
      serverId: updated.id,
      status: updated.status,
      lastSeenAt: updated.lastSeenAt
    });
    sendJson(res, 200, { ok: true, server: updated });
    return true;
  }

  if (method === 'POST' && pathname === '/api/agent/telemetry') {
    const body = await readJson(req, 512 * 1024);
    const now = Date.now();
    const sample = {
      ts: optInt(body.ts, 1) ?? now,
      cpuPct: optNumber(body.cpuPct, 0, 100),
      ramUsedBytes: optInt(body.ramUsedBytes, 0),
      ramTotalBytes: optInt(body.ramTotalBytes, 1),
      tempC: optNumber(body.tempC, -50, 200),
      tempReason: optString(body.tempReason, 160),
      rxBps: optNumber(body.rxBps, 0),
      txBps: optNumber(body.txBps, 0),
      rxMonthBytes: optInt(body.rxMonthBytes, 0),
      txMonthBytes: optInt(body.txMonthBytes, 0),
      monthKey: optString(body.monthKey, 16),
      load1m: optNumber(body.load1m, 0, 10000),
      load5m: optNumber(body.load5m, 0, 10000),
      load15m: optNumber(body.load15m, 0, 10000),
      uptimeSec: optInt(body.uptimeSec, 0),
      storageTotalBytes: optInt(body.storageTotalBytes, 0),
      primaryIp: optString(body.primaryIp, 64),
      disks: Array.isArray(body.disks) ? body.disks.slice(0, 64) : null,
      sensors: Array.isArray(body.sensors) ? body.sensors.slice(0, 64) : null,
      docker:
        body.docker && typeof body.docker === 'object' && !Array.isArray(body.docker)
          ? body.docker
          : null
    };

    if (sample.tempC === null) {
      const prevSample = repo.getLatestTelemetry(server.id);
      if (prevSample && typeof prevSample.tempC === 'number' && Number.isFinite(prevSample.tempC)) {
        sample.tempC = prevSample.tempC;
        sample.tempReason = null;
        if ((!sample.sensors || sample.sensors.length === 0) && Array.isArray(prevSample.sensors) && prevSample.sensors.length > 0) {
          sample.sensors = prevSample.sensors;
        }
      }
    }

    const wasShutdown = server.status !== 'active';
    const savedSample = repo.insertTelemetrySample(server.id, sample, now);

    let processSummary = null;
    if (body.processes && Array.isArray(body.processes.items)) {
      const snap = repo.upsertProcessSnapshot(
        server.id,
        {
          ts: sample.ts,
          totalCount: optInt(body.processes.totalCount, 0),
          runningCount: optInt(body.processes.runningCount, 0),
          processes: body.processes.items.slice(0, 150)
        },
        now
      );
      processSummary = {
        totalCount: snap.totalCount,
        runningCount: snap.runningCount
      };
    }

    const refreshedServer = repo.getServerById(server.id);
    if (wasShutdown) {
      sse.broadcast('server-status', {
        serverId: refreshedServer.id,
        status: refreshedServer.status,
        lastSeenAt: refreshedServer.lastSeenAt
      });
    }

    evaluateTelemetry(repo, sse, refreshedServer, savedSample, now);
    sse.broadcast('telemetry', {
      serverId: refreshedServer.id,
      server: refreshedServer,
      sample: savedSample,
      processSummary
    });

    const pendingCommands = repo.claimQueuedCommands(server.id);
    sendJson(res, 200, { ok: true, pendingCommands });
    return true;
  }

  const ackMatch = /^\/api\/agent\/commands\/([^/]+)\/ack$/.exec(pathname);
  if (method === 'POST' && ackMatch) {
    const commandId = decodeURIComponent(ackMatch[1]);
    const body = await readJson(req, 32 * 1024);
    const status = body.status === 'failed' ? 'failed' : 'acknowledged';
    const message = optString(body.message, 300) ?? '';
    const updated = repo.ackCommand(server.id, commandId, { status, message });
    if (!updated) {
      sendJson(res, 404, { ok: false, error: 'Command not found' });
      return true;
    }

    sse.broadcast('command-update', updated);
    sendJson(res, 200, { ok: true, command: updated });
    return true;
  }

  return false;
}

