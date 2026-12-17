import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, parseEnvFile } from '../src/config.js';

test('parseEnvFile parses quoted values and ignores comments', () => {
  const parsed = parseEnvFile(`
    # Comment line
    HOST="127.0.0.1"
    PORT=4000
    AUTH_PASSWORD='secret value'
  `);
  assert.deepEqual(parsed, {
    HOST: '127.0.0.1',
    PORT: '4000',
    AUTH_PASSWORD: 'secret value'
  });
});

test('loadConfig clamps bounds and lets process env override .env', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hp-cfg-'));
  const envPath = path.join(tmpDir, '.env');
  await fs.writeFile(
    envPath,
    'PORT=8080\nAUTH_USERNAME=fileuser\nAUTH_PASSWORD=filepass\n'
  );

  try {
    const cfg = loadConfig(
      { PORT: '99999', POLL_INTERVAL_MS: '100', AUTH_USERNAME: 'overrideuser' },
      { dotEnvPath: envPath }
    );
    assert.equal(cfg.port, 65535);
    assert.equal(cfg.pollIntervalMs, 1000);
    assert.equal(cfg.auth.username, 'overrideuser');
    assert.equal(cfg.auth.password, 'filepass');
    assert.equal(cfg.auth.sessionTtlMs, 3600000);
    assert.equal(cfg.auth.sessionSecret.length, 64);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
