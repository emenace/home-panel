import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { openDatabase } from '../src/db/database.js';
import { createRepository } from '../src/db/repository.js';
import {
  authenticateAgent,
  createSessionToken,
  generateAgentToken,
  hashAgentToken,
  parseCookies,
  SESSION_TTL_MS,
  verifyCredentials,
  verifySessionToken
} from '../src/server/auth.js';

test('verifyCredentials enforces non-empty password and exact username/password match', () => {
  const cfg = { authUsername: 'admin', authPassword: 'secret-password' };
  assert.equal(verifyCredentials('admin', 'secret-password', cfg), true);
  assert.equal(verifyCredentials('admin', 'wrong', cfg), false);
  assert.equal(verifyCredentials('other', 'secret-password', cfg), false);
  assert.equal(verifyCredentials('admin', '', { authUsername: 'admin', authPassword: '' }), false);
});

test('session tokens sign, verify, reject tampering, and expire after TTL', () => {
  const secret = crypto.randomBytes(32);
  const now = 1_700_000_000_000;
  const token = createSessionToken('admin', secret, now);

  const valid = verifySessionToken(token, secret, now + 1000);
  assert.deepEqual(valid, { username: 'admin', exp: now + SESSION_TTL_MS });

  const tampered = token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a');
  assert.equal(verifySessionToken(tampered, secret, now + 1000), null);
  assert.equal(verifySessionToken(token, crypto.randomBytes(32), now + 1000), null);
  assert.equal(verifySessionToken(token, secret, now + SESSION_TTL_MS + 1), null);
});

test('parseCookies extracts session cookie safely', () => {
  const parsed = parseCookies('theme=light; hp_session=abc.def%3D; other=1');
  assert.equal(parsed.hp_session, 'abc.def=');
  assert.equal(parsed.theme, 'light');
});

test('authenticateAgent verifies SHA-256 Bearer token and optional X-Server-Id', () => {
  const db = openDatabase(':memory:');
  const repo = createRepository(db);
  const token = generateAgentToken();

  repo.createServer({
    id: 'srv-auth',
    name: 'auth-box',
    tokenHash: hashAgentToken(token)
  });

  const okReq = { headers: { authorization: `Bearer ${token}`, 'x-server-id': 'srv-auth' } };
  const server = authenticateAgent(okReq, repo);
  assert.equal(server.id, 'srv-auth');

  assert.equal(authenticateAgent({ headers: { authorization: 'Bearer bad-token' } }, repo), null);
  assert.equal(
    authenticateAgent({ headers: { authorization: `Bearer ${token}`, 'x-server-id': 'wrong-id' } }, repo),
    null
  );
  db.close();
});

