import assert from 'node:assert/strict';
import test from 'node:test';
import { buildClientInstallCommand } from '../public/js/setupCommands.js';

const SAMPLE = {
  dashboardUrl: 'http://192.168.1.10:3000/',
  serverId: 'srv-123',
  agentToken: 'tok-abc',
  repo: { owner: 'emenace', name: 'home-panel', branch: 'main' }
};

test('buildClientInstallCommand generates single-line GitHub client-only installer for Linux and macOS', () => {
  for (const os of ['linux', 'macos']) {
    const cmd = buildClientInstallCommand({ os, ...SAMPLE });
    assert.ok(!cmd.includes('\n'), `${os} command must be single-line`);
    assert.ok(cmd.includes('https://codeload.github.com/emenace/home-panel/tar.gz/refs/heads/main'));
    assert.ok(cmd.includes('home-panel-main/client'));
    assert.ok(cmd.includes('DASHBOARD_URL=http://192.168.1.10:3000'));
    assert.ok(cmd.includes('SERVER_ID=srv-123'));
    assert.ok(cmd.includes('AGENT_TOKEN=tok-abc'));
    assert.ok(!cmd.includes('PORT=3001'));
    assert.ok(cmd.includes('src/index.js'));
  }
});

test('buildClientInstallCommand generates single-line PowerShell client-only installer for Windows', () => {
  const cmd = buildClientInstallCommand({ os: 'windows', ...SAMPLE });
  assert.ok(!cmd.includes('\n'), 'Windows command must be single-line');
  assert.ok(!cmd.includes('"'), 'Windows command must not contain double quotes');
  assert.ok(!cmd.includes('\\"'), 'Windows command must not contain escaped quotes');
  assert.ok(!cmd.startsWith('powershell '), 'Windows command runs directly inside PowerShell');
  assert.ok(cmd.startsWith("$ErrorActionPreference='Stop';"));
  assert.ok(cmd.includes('SecurityProtocolType]::Tls12'));
  assert.ok(cmd.includes('Join-Path'));
  assert.ok(cmd.includes('-UseBasicParsing'));
  assert.ok(cmd.includes('-Encoding Ascii'));
  assert.ok(cmd.includes('https://codeload.github.com/emenace/home-panel/zip/refs/heads/main'));
  assert.ok(cmd.includes('home-panel-main\\client\\*'));
  assert.ok(cmd.includes('DASHBOARD_URL=http://192.168.1.10:3000'));
  assert.ok(cmd.includes('SERVER_ID=srv-123'));
  assert.ok(cmd.includes('AGENT_TOKEN=tok-abc'));
  assert.ok(!cmd.includes('PORT=3001'));
  assert.ok(cmd.includes('-RedirectStandardOutput'));
  assert.ok(cmd.includes('-RedirectStandardError'));
  assert.ok(cmd.includes('client.log'));
  assert.ok(cmd.includes('client.err.log'));
  assert.ok(cmd.includes('Start-Process'));
});

test('buildClientInstallCommand defaults to main branch and safely quotes special characters', () => {
  const cmd = buildClientInstallCommand({
    os: 'linux',
    dashboardUrl: 'http://127.0.0.1:3000',
    serverId: 'id-1',
    agentToken: "tok'quote"
  });
  assert.ok(cmd.includes('/refs/heads/main'));
  assert.ok(cmd.includes("'AGENT_TOKEN=tok'\\''quote'"));
});
