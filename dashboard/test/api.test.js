import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from '../src/db/database.js';
import { createRepository } from '../src/db/repository.js';
import { createSseHub } from '../src/server/sse.js';
import { createDashboardServer } from '../src/server/httpServer.js';

async function startTestServer() {
  const db = openDatabase(':memory:');
  const repo = createRepository(db);
  const sse = createSseHub({ maxClients: 5, heartbeatMs: 60000 });
  const config = {
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    publicDir: path.resolve(process.cwd(), 'public'),
    authUsername: 'admin',
    authPassword: 'test-password',
    sessionSecret: crypto.randomBytes(32),
    ephemeralSecret: false,
    cookieSecure: false,
    maxSseClients: 5
  };

  const server = createDashboardServer({ config, repo, sse });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    repo,
    sse,
    close: async () => {
      sse.closeAll();
      await new Promise((resolve) => server.close(resolve));
      db.close();
    }
  };
}

test('full API flow: health, auth cookie, server CRUD, agent telemetry, dry-run command, alerts, SSE', async () => {
  const env = await startTestServer();
  try {
    // 1. Public health check and security headers
    const healthRes = await fetch(`${env.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.ok(healthRes.headers.get('content-security-policy')?.includes("script-src 'self'"));
    const healthBody = await healthRes.json();
    assert.equal(healthBody.ok, true);

    // 2. Auth gate
    const unauthApi = await fetch(`${env.baseUrl}/api/servers`);
    assert.equal(unauthApi.status, 401);

    const unauthHtml = await fetch(`${env.baseUrl}/`, { redirect: 'manual' });
    assert.equal(unauthHtml.status, 302);
    assert.equal(unauthHtml.headers.get('location'), '/login');

    const badLogin = await fetch(`${env.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'wrong' })
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await fetch(`${env.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'test-password' })
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    const meRes = await fetch(`${env.baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
    assert.equal(meRes.status, 200);
    assert.deepEqual(await meRes.json(), { username: 'admin' });

    // 3. Create server and receive one-time agentToken
    const createRes = await fetch(`${env.baseUrl}/api/servers`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'proxmox-main', trafficQuotaGb: 2000 })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.server.name, 'proxmox-main');
    assert.equal(created.server.status, 'pending');
    assert.ok(created.agentToken.length > 20);

    // 4. Open SSE stream and capture snapshot + live telemetry event
    const sseEvents = [];
    const sseController = new AbortController();
    const sseReq = http.get(`${env.baseUrl}/api/stream`, { headers: { Cookie: cookie }, signal: sseController.signal }, (res) => {
      res.setEncoding('utf8');
      res.on('data', (chunk) => sseEvents.push(chunk));
    });
    await new Promise((resolve) => setTimeout(resolve, 50));

    // 5. Queue dry-run restart command
    const cmdRes = await fetch(`${env.baseUrl}/api/servers/${created.server.id}/commands`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'restart' })
    });
    assert.equal(cmdRes.status, 201);
    const cmdBody = await cmdRes.json();
    assert.equal(cmdBody.command.mode, 'dry-run');
    assert.equal(cmdBody.command.status, 'queued');

    // 6. Agent register + high-CPU telemetry -> claims command and creates alert
    const regRes = await fetch(`${env.baseUrl}/api/agent/register`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${created.agentToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        osName: 'Debian 12',
        arch: 'x64',
        cpuCores: 8,
        ramTotalBytes: 32 * 1024 ** 3,
        storageTotalBytes: 500 * 1024 ** 3,
        primaryIp: '10.0.0.10'
      })
    });
    assert.equal(regRes.status, 200);

    const telRes = await fetch(`${env.baseUrl}/api/agent/telemetry`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${created.agentToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        cpuPct: 91.2,
        ramUsedBytes: 12 * 1024 ** 3,
        ramTotalBytes: 32 * 1024 ** 3,
        tempC: null,
        tempReason: 'VM hypervisor hides thermal sensors',
        rxBps: 5200000,
        txBps: 2300000,
        rxMonthBytes: 10_000_000_000,
        txMonthBytes: 5_000_000_000,
        monthKey: '2026-12',
        processes: {
          totalCount: 1,
          runningCount: 1,
          items: [
            { pid: 101, user: 'root', state: 'R', cpuPct: 22.5, memPct: 2.1, rssBytes: 64 * 1024 * 1024, command: 'nginx' }
          ]
        }
      })
    });
    assert.equal(telRes.status, 200);
    const telBody = await telRes.json();
    assert.equal(telBody.pendingCommands.length, 1);
    assert.equal(telBody.pendingCommands[0].id, cmdBody.command.id);

    // 7. Agent acknowledges dry-run command
    const ackCmdRes = await fetch(`${env.baseUrl}/api/agent/commands/${cmdBody.command.id}/ack`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${created.agentToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'acknowledged', message: 'Dry-run restart recorded' })
    });
    assert.equal(ackCmdRes.status, 200);

    // 8. Verify detail, processes, alerts, settings, token rotation, and SSE events
    const detailRes = await fetch(`${env.baseUrl}/api/servers/${created.server.id}`, {
      headers: { Cookie: cookie }
    });
    const detail = await detailRes.json();
    assert.equal(detail.server.status, 'active');
    assert.equal(detail.latest.cpuPct, 91.2);
    assert.equal(detail.commands[0].status, 'acknowledged');

    const procRes = await fetch(`${env.baseUrl}/api/servers/${created.server.id}/processes`, {
      headers: { Cookie: cookie }
    });
    const procBody = await procRes.json();
    assert.equal(procBody.processes[0].command, 'nginx');

    const alertsRes = await fetch(`${env.baseUrl}/api/alerts?status=open`, {
      headers: { Cookie: cookie }
    });
    const alertsBody = await alertsRes.json();
    assert.equal(alertsBody.openCount, 1);
    assert.equal(alertsBody.alerts[0].ruleKey, 'cpu_high');

    const ackAlertRes = await fetch(`${env.baseUrl}/api/alerts/${alertsBody.alerts[0].id}/ack`, {
      method: 'POST',
      headers: { Cookie: cookie }
    });
    assert.equal((await ackAlertRes.json()).openCount, 0);

    const badSettings = await fetch(`${env.baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ cpu_warn_pct: 999 })
    });
    assert.equal(badSettings.status, 400);

    const rotateRes = await fetch(`${env.baseUrl}/api/servers/${created.server.id}`, {
      method: 'PATCH',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ rotateToken: true })
    });
    const rotated = await rotateRes.json();
    assert.ok(rotated.agentToken && rotated.agentToken !== created.agentToken);

    const oldTokenAttempt = await fetch(`${env.baseUrl}/api/agent/telemetry`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${created.agentToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ cpuPct: 10 })
    });
    assert.equal(oldTokenAttempt.status, 401);

    await new Promise((resolve) => setTimeout(resolve, 50));
    const joinedSse = sseEvents.join('');
    assert.ok(joinedSse.includes('event: snapshot'));
    assert.ok(joinedSse.includes('event: telemetry'));
    assert.ok(joinedSse.includes('event: alert'));

    sseController.abort();
    sseReq.destroy();

    const delRes = await fetch(`${env.baseUrl}/api/servers/${created.server.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie }
    });
    assert.equal(delRes.status, 200);

    // 9. Reorder servers endpoint validation and persistence
    const first = await (
      await fetch(`${env.baseUrl}/api/servers`, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'node-one' })
      })
    ).json();
    const second = await (
      await fetch(`${env.baseUrl}/api/servers`, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'node-two' })
      })
    ).json();

    const badReorder = await fetch(`${env.baseUrl}/api/servers/reorder`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: [] })
    });
    assert.equal(badReorder.status, 400);

    const reorderRes = await fetch(`${env.baseUrl}/api/servers/reorder`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: [second.server.id, first.server.id] })
    });
    assert.equal(reorderRes.status, 200);
    const reorderBody = await reorderRes.json();
    assert.equal(reorderBody.ok, true);
    assert.deepEqual(
      reorderBody.servers.map((s) => s.id),
      [second.server.id, first.server.id]
    );

    const listAfterReorder = await (
      await fetch(`${env.baseUrl}/api/servers`, { headers: { Cookie: cookie } })
    ).json();
    assert.deepEqual(
      listAfterReorder.servers.map((s) => s.id),
      [second.server.id, first.server.id]
    );

    // 10. Persist last valid temperature across transient null telemetry samples
    const postTel = (payload) =>
      fetch(`${env.baseUrl}/api/agent/telemetry`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${first.agentToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

    assert.equal(
      (
        await postTel({
          cpuPct: 12,
          tempC: 59.4,
          sensors: [{ label: 'CPU Package', tempC: 59.4 }]
        })
      ).status,
      200
    );

    assert.equal(
      (
        await postTel({
          cpuPct: 14,
          tempC: null,
          tempReason: 'transient timeout',
          sensors: []
        })
      ).status,
      200
    );

    const afterNull = await (
      await fetch(`${env.baseUrl}/api/servers/${first.server.id}`, { headers: { Cookie: cookie } })
    ).json();
    assert.equal(afterNull.latest.tempC, 59.4);
    assert.equal(afterNull.latest.tempReason, null);
    assert.deepEqual(afterNull.latest.sensors, [{ label: 'CPU Package', tempC: 59.4 }]);

    assert.equal((await postTel({ cpuPct: 16, tempC: 61.2 })).status, 200);
    const afterUpdate = await (
      await fetch(`${env.baseUrl}/api/servers/${first.server.id}`, { headers: { Cookie: cookie } })
    ).json();
    assert.equal(afterUpdate.latest.tempC, 61.2);
  } finally {
    await env.close();
  }
});

