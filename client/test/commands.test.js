import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { executeDryRunCommands } from '../src/commands.js';

test('executeDryRunCommands writes audit log and acks stop/restart without executing OS commands', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hp-cmd-'));
  const acked = [];
  const mockTransport = {
    ackCommand: async (id, body) => {
      acked.push({ id, ...body });
    }
  };

  try {
    const results = await executeDryRunCommands(
      [
        { id: 'c1', action: 'restart', requestedBy: 'admin' },
        { id: 'c2', action: 'invalid-op', requestedBy: 'admin' }
      ],
      { dataDir: tmpDir, transport: mockTransport }
    );

    assert.equal(results.length, 2);
    assert.equal(results[0].status, 'acknowledged');
    assert.equal(results[1].status, 'failed');
    assert.equal(acked.length, 2);

    const logContent = await fs.readFile(path.join(tmpDir, 'command-audit.log'), 'utf8');
    assert.ok(logContent.includes('"commandId":"c1"'));
    assert.ok(logContent.includes('"mode":"dry-run"'));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

