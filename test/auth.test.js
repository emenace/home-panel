import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClearCookieHeader,
  buildSessionCookieHeader,
  createLoginRateLimiter,
  createSessionToken,
  parseCookies,
  verifyCredentials,
  verifySessionToken
} from '../src/server/auth.js';

const authConfig = {
  username: 'emenace',
  password: 'secret-password',
  sessionSecret: 'test-secret-key-0123456789',
  sessionTtlMs: 3600000,
  cookieSecure: false
};

test('verifyCredentials validates matching username and password only', () => {
  assert.equal(verifyCredentials('emenace', 'secret-password', authConfig), true);
  assert.equal(verifyCredentials('emenace', 'wrong', authConfig), false);
  assert.equal(verifyCredentials('other', 'secret-password', authConfig), false);
  assert.equal(
    verifyCredentials('emenace', '', { ...authConfig, password: '' }),
    false
  );
});

test('session token verifies before 1-hour expiry and rejects tampered or expired tokens', () => {
  const start = 1700000000000;
  const token = createSessionToken('emenace', authConfig, () => start);

  const valid = verifySessionToken(token, authConfig, () => start + 3599000);
  assert.equal(valid.valid, true);
  assert.equal(valid.username, 'emenace');

  const expired = verifySessionToken(token, authConfig, () => start + 3600001);
  assert.equal(expired.valid, false);

  const tampered = `${token.slice(0, -1)}X`;
  assert.equal(verifySessionToken(tampered, authConfig, () => start + 1000).valid, false);
});

test('cookie header builders and parser enforce 1-hour HttpOnly attributes', () => {
  const header = buildSessionCookieHeader('abc.def', authConfig);
  assert.match(header, /hp_session=abc\.def/);
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=Lax/);
  assert.match(header, /Max-Age=3600/);

  const cleared = buildClearCookieHeader(authConfig);
  assert.match(cleared, /Max-Age=0/);

  const parsed = parseCookies('foo=1; hp_session=abc.def; bar=2');
  assert.equal(parsed.hp_session, 'abc.def');
});

test('login rate limiter blocks after 10 failures and resets on clear', () => {
  let now = 1000;
  const limiter = createLoginRateLimiter({
    maxAttempts: 10,
    windowMs: 60000,
    now: () => now
  });

  for (let i = 0; i < 10; i += 1) {
    assert.equal(limiter.isBlocked('1.2.3.4'), false);
    limiter.recordFailure('1.2.3.4');
  }
  assert.equal(limiter.isBlocked('1.2.3.4'), true);

  limiter.clear('1.2.3.4');
  assert.equal(limiter.isBlocked('1.2.3.4'), false);
});
