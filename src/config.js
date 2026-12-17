import crypto from 'node:crypto';
import fs from 'node:fs';

const DEFAULT_THRESHOLDS = {
  cpu: { warn: 80, crit: 95 },
  memory: { warn: 80, crit: 95 },
  disk: { warn: 80, crit: 92 },
  temperature: { warn: 75, crit: 85 }
};

export function parseEnvFile(text) {
  const result = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

export function loadDotEnv(filePath = '.env') {
  try {
    return parseEnvFile(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    if (err?.code === 'ENOENT') return {};
    throw err;
  }
}

function clampInt(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function loadConfig(env = process.env, { dotEnvPath = '.env' } = {}) {
  const fileEnv = dotEnvPath ? loadDotEnv(dotEnvPath) : {};
  // Process env takes precedence over .env so runtime overrides always win.
  const merged = { ...fileEnv, ...env };

  return {
    host: (merged.HOST || '127.0.0.1').trim() || '127.0.0.1',
    port: clampInt(merged.PORT, 3000, 1, 65535),
    pollIntervalMs: clampInt(merged.POLL_INTERVAL_MS, 2000, 1000, 60000),
    historySize: clampInt(merged.HISTORY_SIZE, 300, 10, 3600),
    maxSseClients: clampInt(merged.MAX_SSE_CLIENTS, 50, 1, 500),
    auth: {
      username: (merged.AUTH_USERNAME || 'admin').trim() || 'admin',
      password: merged.AUTH_PASSWORD ?? '',
      // Generate a per-boot secret when unset so local runs stay signed without config.
      sessionSecret: merged.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
      sessionTtlMs: 3600000,
      cookieSecure: merged.COOKIE_SECURE === 'true'
    },
    thresholds: DEFAULT_THRESHOLDS
  };
}
