import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { startServer } from '../src/index.js';

function createStubCollector() {
  let tick = 0;
  return {
    getHostInfo() {
      return {
        hostname: 'test-node',
        platform: 'linux',
        release: '6.8.0',
        arch: 'x64',
        uptimeSec: 500,
        cpuCores: 2
      };
    },
    async collect() {
      tick += 1;
      const t = 1700000000000 + tick * 1000;
      const sample = {
        timestamp: t,
        health: {
          overall: 'healthy',
          reasons: [],
          byMetric: {
            cpu: 'healthy',
            memory: 'healthy',
            disks: 'healthy',
            network: 'healthy',
            temperature: 'unavailable'
          }
        },
        cpu: { usagePercent: 10 + tick, loadAvg: [0.1, 0.1, 0.1], cores: 2 },
        memory: {
          totalBytes: 1000,
          usedBytes: 400,
          availableBytes: 600,
          usedPercent: 40,
          swapTotalBytes: 0,
          swapUsedBytes: 0
        },
        disks: {
          aggregate: { totalBytes: 2000, usedBytes: 800, availableBytes: 1200, usedPercent: 40 },
          items: []
        },
        network: { rxBytesPerSec: 100, txBytesPerSec: 50, interfaces: [{ name: 'eth0', rxBytesPerSec: 100, txBytesPerSec: 50, rxTotalBytes: 100, txTotalBytes: 50 }] },
        temperature: { available: false, primaryC: null, peakC: null, reason: 'No thermal sensors exposed by this host kernel.', sensors: [] }
      };
      const point = {
        t,
        cpuPct: sample.cpu.usagePercent,
        memPct: 40,
        diskPct: 40,
        netRxBps: 100,
        netTxBps: 50,
        tempC: null
      };
      return { sample, point };
    }
  };
}

test('HTTP server gates routes behind 1-hour session cookie, streams SSE, and blocks traversal', async () => {
  const tmpPublic = await fs.mkdtemp(path.join(os.tmpdir(), 'hp-pub-'));
  await fs.mkdir(path.join(tmpPublic, 'css'), { recursive: true });
  await fs.writeFile(path.join(tmpPublic, 'index.html'), '<h1>Dashboard</h1>');
  await fs.writeFile(path.join(tmpPublic, 'login.html'), '<h1>Login</h1>');
  await fs.writeFile(path.join(tmpPublic, 'css', 'tokens.css'), ':root{}');

  const config = loadConfig(
    {
      HOST: '127.0.0.1',
      PORT: '0',
      POLL_INTERVAL_MS: '60000',
      MAX_SSE_CLIENTS: '1',
      AUTH_USERNAME: 'emenace',
      AUTH_PASSWORD: 'test-password',
      SESSION_SECRET: 'integration-secret'
    },
    { dotEnvPath: '' }
  );

  const app = await startServer({
    config,
    collector: createStubCollector(),
    publicDir: tmpPublic,
    keepaliveMs: 60000
  });

  const baseUrl = `http://127.0.0.1:${app.port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'ok');
    assert.equal(healthJson.samplesBuffered, 1);

    const rootUnauth = await fetch(`${baseUrl}/`, { redirect: 'manual' });
    assert.equal(rootUnauth.status, 302);
    assert.equal(rootUnauth.headers.get('location'), '/login');

    const snapUnauth = await fetch(`${baseUrl}/api/snapshot`);
    assert.equal(snapUnauth.status, 401);

    const badLogin = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'emenace', password: 'wrong' })
    });
    assert.equal(badLogin.status, 401);

    const okLogin = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'emenace', password: 'test-password' })
    });
    assert.equal(okLogin.status, 200);
    const setCookie = okLogin.headers.get('set-cookie');
    assert.match(setCookie, /hp_session=/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /Max-Age=3600/);

    const cookieHeader = setCookie.split(';')[0];

    const rootAuth = await fetch(`${baseUrl}/`, {
      headers: { Cookie: cookieHeader }
    });
    assert.equal(rootAuth.status, 200);
    assert.match(await rootAuth.text(), /Dashboard/);

    const snapAuth = await fetch(`${baseUrl}/api/snapshot`, {
      headers: { Cookie: cookieHeader }
    });
    assert.equal(snapAuth.status, 200);
    const snapJson = await snapAuth.json();
    assert.equal(snapJson.host.hostname, 'test-node');
    assert.equal(snapJson.history.length, 1);
    assert.equal(snapJson.latest.health.overall, 'healthy');
    assert.equal(snapJson.latest.cpu.usagePercent, 11);

    // Verify path traversal is blocked.
    const traversal = await fetch(`${baseUrl}/css/%2e%2e/%2e%2e/package.json`);
    assert.ok(traversal.status === 403 || traversal.status === 404);

    // Verify SSE init + sample broadcast + MAX_SSE_CLIENTS cap.
    await new Promise((resolve, reject) => {
      const req = http.get(
        `${baseUrl}/api/stream`,
        { headers: { Cookie: cookieHeader } },
        async (res) => {
          assert.equal(res.statusCode, 200);
          let buffer = '';
          let triggeredSample = false;

          res.on('data', async (chunk) => {
            buffer += chunk.toString('utf8');
            if (!triggeredSample && buffer.includes('event: init')) {
              triggeredSample = true;
              const second = await fetch(`${baseUrl}/api/stream`, {
                headers: { Cookie: cookieHeader }
              });
              assert.equal(second.status, 503);
              await app.pollOnce();
            }
            if (buffer.includes('event: sample')) {
              req.destroy();
              resolve();
            }
          });
        }
      );
      req.on('error', reject);
    });

    const logoutRes = await fetch(`${baseUrl}/api/logout`, {
      method: 'POST',
      headers: { Cookie: cookieHeader }
    });
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers.get('set-cookie'), /Max-Age=0/);
  } finally {
    await app.stop();
    await fs.rm(tmpPublic, { recursive: true, force: true });
  }
});
