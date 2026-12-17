import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_DASHBOARD_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseEnvText(raw) {
  const parsed = {};
  for (const line of raw.split(/\r?\n/)) {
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
    // Preserve explicit environment overrides over .env file defaults.
    if (targetEnv[key] === undefined) {
      targetEnv[key] = value;
    }
  }
}

function parseIntBound(raw, fallback, min, max) {
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(String(raw), 10);
  if (!Number.isInteger(n) || n < min || n > max) return fallback;
  return n;
}

function parseBoolean(raw, fallback = false) {
  if (raw === undefined || raw === '') return fallback;
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  return fallback;
}

export function loadConfig(env = process.env, baseDir = DEFAULT_DASHBOARD_DIR) {
  const rawDbPath = (env.DB_PATH || './data/home-panel.db').trim();
  const dbPath = rawDbPath === ':memory:' ? ':memory:' : path.resolve(baseDir, rawDbPath);
  const rawSecret = (env.SESSION_SECRET || '').trim();
  const ephemeralSecret = rawSecret.length < 32;
  const sessionSecret = ephemeralSecret
    ? crypto.randomBytes(32)
    : Buffer.from(rawSecret, 'utf8');

  return {
    host: (env.HOST || '127.0.0.1').trim() || '127.0.0.1',
    port: parseIntBound(env.PORT, 3000, 0, 65535),
    dbPath,
    publicDir: path.resolve(baseDir, 'public'),
    authUsername: (env.AUTH_USERNAME || 'admin').trim() || 'admin',
    authPassword: env.AUTH_PASSWORD || '',
    sessionSecret,
    ephemeralSecret,
    cookieSecure: parseBoolean(env.COOKIE_SECURE, false),
    maxSseClients: parseIntBound(env.MAX_SSE_CLIENTS, 50, 1, 1000),
    clientRepoOwner: (env.CLIENT_REPO_OWNER || 'emenace').trim() || 'emenace',
    clientRepoName: (env.CLIENT_REPO_NAME || 'home-panel').trim() || 'home-panel',
    clientRepoBranch: (env.CLIENT_REPO_BRANCH || 'development').trim() || 'development'
  };
}

