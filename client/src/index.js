import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { executeDryRunCommands } from './commands.js';
import { loadConfig, loadEnvFile } from './config.js';
import { createCollectorEngine } from './collectors/index.js';
import { TrafficStateStore } from './stateStore.js';
import { createTransport } from './transport.js';

const BASE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

loadEnvFile(path.join(BASE_DIR, '.env'));
const config = loadConfig({ env: process.env, argv: process.argv.slice(2), baseDir: BASE_DIR });

if (!config.agentToken) {
  console.error('[home-panel-client] AGENT_TOKEN is required.');
  process.exit(1);
}

const stateStore = new TrafficStateStore(config.dataDir);
const transport = createTransport(config);
const engine = await createCollectorEngine({ stateStore });

const statusState = {
  startedAt: Date.now(),
  registered: false,
  lastSyncAt: null,
  lastError: null
};

let statusServer = null;
let stopped = false;

function stopClient() {
  stopped = true;
  statusServer?.close();
}

process.on('SIGINT', stopClient);
process.on('SIGTERM', stopClient);

async function registerWithRetry() {
  const profile = await engine.collectProfile();
  await transport.register(profile);
  return profile;
}

if (config.once) {
  await registerWithRetry();
  // Short gap allows delta-based CPU and network collectors to emit non-null values on single runs.
  await delay(250);
  const payload = await engine.collectTelemetry({ includeProcesses: true, includeSlow: true });
  const res = await transport.sendTelemetry(payload);
  await executeDryRunCommands(res.pendingCommands, { dataDir: config.dataDir, transport });
  console.log(
    `[home-panel-client] sent --once telemetry (cpu=${payload.cpuPct}%, processes=${payload.processes?.totalCount ?? 0})`
  );
  process.exit(0);
}

if (!config.once && config.port) {
  statusServer = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    if (req.method === 'GET' && (pathname === '/health' || pathname === '/status')) {
      const body = JSON.stringify({
        ok: true,
        serverId: config.serverId || null,
        dashboardUrl: config.dashboardUrl,
        registered: statusState.registered,
        lastSyncAt: statusState.lastSyncAt,
        lastError: statusState.lastError,
        uptimeSec: Math.floor((Date.now() - statusState.startedAt) / 1000)
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(body);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end('{"ok":false,"error":"Not found"}');
  });
  statusServer.on('error', (err) => {
    console.warn(`[home-panel-client] status port unavailable (${err.code}); continuing telemetry without local HTTP status port`);
    statusServer = null;
  });
  statusServer.listen(config.port, config.host, () => {
    console.log(`[home-panel-client] status endpoint listening on http://${config.host}:${config.port}`);
  });
}

let backoffMs = config.pollMs;
let lastProcessAt = 0;
let lastSlowAt = 0;

while (!stopped) {
  try {
    if (!statusState.registered) {
      await registerWithRetry();
      statusState.registered = true;
      lastSlowAt = Date.now();
      await delay(250);
    }

    const now = Date.now();
    const includeProcesses = now - lastProcessAt >= config.processPollMs;
    const includeSlow = now - lastSlowAt >= config.slowPollMs;
    if (includeProcesses) lastProcessAt = now;
    if (includeSlow) lastSlowAt = now;

    const payload = await engine.collectTelemetry({ includeProcesses, includeSlow });
    const res = await transport.sendTelemetry(payload);
    await executeDryRunCommands(res.pendingCommands, { dataDir: config.dataDir, transport });
    statusState.lastSyncAt = Date.now();
    statusState.lastError = null;
    backoffMs = config.pollMs;
  } catch (err) {
    statusState.lastError = err.message;
    console.error(`[home-panel-client] sync error: ${err.message}; retrying in ${backoffMs}ms`);
    await delay(backoffMs);
    backoffMs = Math.min(30000, backoffMs * 2);
    continue;
  }

  await delay(config.pollMs);
}

statusServer?.close();
console.log('[home-panel-client] stopped cleanly');

