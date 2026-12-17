import fs from 'node:fs/promises';
import path from 'node:path';

// shortcut: Stop and Restart execute in safe dry-run audit mode only, upgrade with explicit opt-in OS power flag after RBAC and 2FA
export async function executeDryRunCommands(pendingCommands, { dataDir, transport }) {
  if (!Array.isArray(pendingCommands) || pendingCommands.length === 0) {
    return [];
  }

  await fs.mkdir(dataDir, { recursive: true });
  const logPath = path.join(dataDir, 'command-audit.log');
  const results = [];

  for (const cmd of pendingCommands) {
    const action = String(cmd.action || '').toLowerCase();
    const isAllowed = action === 'stop' || action === 'restart';
    const status = isAllowed ? 'acknowledged' : 'failed';
    const message = isAllowed
      ? `Dry-run ${action} recorded in client audit log (host OS unchanged)`
      : `Unsupported action "${cmd.action}"`;

    const entry = {
      ts: new Date().toISOString(),
      commandId: cmd.id,
      action,
      mode: 'dry-run',
      status,
      requestedBy: cmd.requestedBy || 'unknown',
      message
    };

    await fs.appendFile(logPath, `${JSON.stringify(entry)}\n`, 'utf8');

    if (transport) {
      await transport.ackCommand(cmd.id, { status, message });
    }
    results.push(entry);
  }

  return results;
}

