import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_CLIENT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseEnvText(raw) {
  const parsed = {};
  const clean = String(raw || '').replace(/^\uFEFF/, '');
  for (const line of clean.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    parsed[key] = value;
  }
  return parsed;
}

export function loadEnvFile(envPath, targetEnv = process.env) {
  if (!fs.existsSync(envPath)) return;
  const parsed = parseEnvText(fs.readFileSync(envPath, 'utf8'));
  for (const [key, value] of Object.entries(parsed)) {
    if (targetEnv[key] === undefined) {
      targetEnv[key] = value;
    }
  }
}

export function parseCliArgs(argv) {
  const flags = { once: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--once') {
      flags.once = true;
    } else if (arg === '--dashboard-url' && argv[i + 1]) {
      flags.dashboardUrl = argv[++i];
    } else if (arg === '--server-id' && argv[i + 1]) {
      flags.serverId = argv[++i];
    } else if (arg === '--token' && argv[i + 1]) {
      flags.agentToken = argv[++i];
    } else if (arg === '--data-dir' && argv[i + 1]) {
      flags.dataDir = argv[++i];
    } else if (arg === '--poll-ms' && argv[i + 1]) {
      flags.pollMs = argv[++i];
    } else if (arg === '--port' && argv[i + 1]) {
      flags.port = argv[++i];
    }
  }
  return flags;
}

function parseIntBound(raw, fallback, min, max) {
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(String(raw), 10);
  if (!Number.isInteger(n) || n < min || n > max) return fallback;
  return n;
}

export function loadConfig({ env = process.env, argv = [], baseDir = DEFAULT_CLIENT_DIR } = {}) {
  const cli = parseCliArgs(argv);
  const rawUrl = (cli.dashboardUrl ?? env.DASHBOARD_URL ?? 'http://127.0.0.1:3000').trim();
  const dashboardUrl = rawUrl.replace(/\/+$/, '');
  const dataDir = path.resolve(baseDir, (cli.dataDir ?? env.DATA_DIR ?? './data').trim() || './data');

  return {
    once: cli.once,
    dashboardUrl,
    serverId: (cli.serverId ?? env.SERVER_ID ?? '').trim(),
    agentToken: (cli.agentToken ?? env.AGENT_TOKEN ?? '').trim(),
    pollMs: parseIntBound(cli.pollMs ?? env.POLL_MS, 2000, 1000, 60000),
    processPollMs: parseIntBound(env.PROCESS_POLL_MS, 4000, 2000, 120000),
    slowPollMs: parseIntBound(env.SLOW_POLL_MS, 15000, 5000, 300000),
    host: (env.HOST || '127.0.0.1').trim() || '127.0.0.1',
    port: parseIntBound(cli.port ?? env.PORT, null, 1, 65535),
    dataDir
  };
}

