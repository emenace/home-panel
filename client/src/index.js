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

let stopped = false;

function stopClient() {
  stopped = true;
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

let registered = false;
let backoffMs = config.pollMs;
let lastProcessAt = 0;
let lastSlowAt = 0;

while (!stopped) {
  try {
    if (!registered) {
      await registerWithRetry();
      registered = true;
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
    backoffMs = config.pollMs;
  } catch (err) {
    console.error(`[home-panel-client] sync error: ${err.message}; retrying in ${backoffMs}ms`);
    await delay(backoffMs);
    backoffMs = Math.min(30000, backoffMs * 2);
    continue;
  }

  await delay(config.pollMs);
}

console.log('[home-panel-client] stopped cleanly');

