import crypto from 'node:crypto';

// shortcut: stateless HMAC-signed session cookie with 1-hour expiry and single-user env credentials; upgrade to a server-side session store if immediate revocation or multi-user accounts are needed.
export const SESSION_COOKIE_NAME = 'hp_session';

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function signPayload(encodedPayload, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
}

export function verifyCredentials(username, password, authConfig) {
  if (typeof username !== 'string' || typeof password !== 'string') return false;
  if (!authConfig.password) return false;

  const userOk = crypto.timingSafeEqual(sha256(username), sha256(authConfig.username));
  const passOk = crypto.timingSafeEqual(sha256(password), sha256(authConfig.password));
  return userOk && passOk;
}

export function createSessionToken(username, authConfig, now = Date.now) {
  const payload = {
    u: username,
    exp: now() + authConfig.sessionTtlMs
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signPayload(encoded, authConfig.sessionSecret);
  return `${encoded}.${signature}`;
}

export function verifySessionToken(token, authConfig, now = Date.now) {
  if (typeof token !== 'string' || !token.includes('.')) {
    return { valid: false };
  }
  const dotIdx = token.indexOf('.');
  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encoded || !providedSig) return { valid: false };

  const expectedSig = signPayload(encoded, authConfig.sessionSecret);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { valid: false };
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || typeof payload.u !== 'string' || typeof payload.exp !== 'number') {
      return { valid: false };
    }
    if (now() >= payload.exp) return { valid: false };
    return { valid: true, username: payload.u, exp: payload.exp };
  } catch {
    return { valid: false };
  }
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;

  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) cookies[key] = decodeURIComponentSafe(val);
  }
  return cookies;
}

function decodeURIComponentSafe(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function buildSessionCookieHeader(token, authConfig) {
  const maxAgeSec = Math.floor(authConfig.sessionTtlMs / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAgeSec}`
  ];
  if (authConfig.cookieSecure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearCookieHeader(authConfig) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=0'
  ];
  if (authConfig.cookieSecure) parts.push('Secure');
  return parts.join('; ');
}

export function createLoginRateLimiter({
  maxAttempts = 10,
  windowMs = 60000,
  now = Date.now
} = {}) {
  const attempts = new Map();

  function pruneExpired(ip, currentTime) {
    const list = attempts.get(ip);
    if (!list) return [];
    const fresh = list.filter((ts) => currentTime - ts < windowMs);
    if (fresh.length === 0) {
      attempts.delete(ip);
    } else {
      attempts.set(ip, fresh);
    }
    return fresh;
  }

  return {
    isBlocked(ip) {
      return pruneExpired(ip, now()).length >= maxAttempts;
    },
    recordFailure(ip) {
      const currentTime = now();
      const fresh = pruneExpired(ip, currentTime);
      fresh.push(currentTime);
      attempts.set(ip, fresh);
    },
    clear(ip) {
      attempts.delete(ip);
    }
  };
}
