import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'hp_session';
export const SESSION_TTL_MS = 60 * 60 * 1000;

function sha256Buffer(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return crypto.timingSafeEqual(sha256Buffer(a), sha256Buffer(b));
}

export function verifyCredentials(username, password, config) {
  if (!config.authPassword) return false;
  return (
    safeEqualStrings(username, config.authUsername) &&
    safeEqualStrings(password, config.authPassword)
  );
}

function signPayload(payloadB64, secret) {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function createSessionToken(username, secret, now = Date.now()) {
  const payload = JSON.stringify({
    sub: username,
    exp: now + SESSION_TTL_MS
  });
  const payloadB64 = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = signPayload(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = signPayload(payloadB64, secret);
  const actualBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (now >= parsed.exp) return null;
    return { username: parsed.sub, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

export function authenticateSession(req, config, now = Date.now()) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;
  return verifySessionToken(rawToken, config.sessionSecret, now);
}

export function buildSessionCookie(token, cookieSecure) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
  ];
  if (cookieSecure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookie(cookieSecure) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=0'
  ];
  if (cookieSecure) parts.push('Secure');
  return parts.join('; ');
}

export function generateAgentToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashAgentToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function authenticateAgent(req, repo) {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;

  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return null;

  const rawToken = match[1].trim();
  if (!rawToken) return null;

  const candidateHash = hashAgentToken(rawToken);
  const record = repo.getServerRecordByTokenHash(candidateHash);
  if (!record || !record.token_hash) return null;

  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(record.token_hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  const headerServerId = req.headers['x-server-id'];
  if (headerServerId && String(headerServerId).trim() !== record.id) {
    return null;
  }

  return repo.getServerById(record.id);
}

