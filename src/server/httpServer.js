import http from 'node:http';
import path from 'node:path';
import {
  SESSION_COOKIE_NAME,
  buildClearCookieHeader,
  buildSessionCookieHeader,
  createLoginRateLimiter,
  createSessionToken,
  parseCookies,
  verifyCredentials,
  verifySessionToken
} from './auth.js';
import { serveStaticFile } from './static.js';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'"
};

const PUBLIC_ASSETS = new Set([
  '/css/tokens.css',
  '/css/styles.css',
  '/js/theme-init.js',
  '/js/login.js'
]);

const PROTECTED_ASSETS = new Set([
  '/js/api.js',
  '/js/render.js',
  '/js/app.js',
  '/js/charts.js'
]);

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

function sendRedirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

function readJsonBody(req, maxBytes = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        req.destroy();
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        const err = new Error('Invalid JSON');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', reject);
  });
}

export function createAppServer({
  config,
  collector,
  ringBuffer,
  sseHub,
  getState,
  publicDir = path.resolve('public')
}) {
  const rateLimiter = createLoginRateLimiter();

  function buildSnapshotPayload() {
    return {
      host: collector.getHostInfo(),
      config: {
        pollIntervalMs: config.pollIntervalMs,
        historySize: config.historySize
      },
      latest: ringBuffer.latest()?.sample ?? null,
      history: ringBuffer.toArray().map((entry) => entry.point)
    };
  }

  function getSession(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    return verifySessionToken(token, config.auth);
  }

  return http.createServer(async (req, res) => {
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
      res.setHeader(key, value);
    }

    let pathname;
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      sendJson(res, 400, { error: 'Invalid request URL.' });
      return;
    }

    if (pathname === '/api/health') {
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'Method not allowed.' });
        return;
      }
      const state = getState();
      sendJson(res, 200, {
        status: 'ok',
        uptimeSec: Math.floor(process.uptime()),
        clients: sseHub.clientCount(),
        samplesBuffered: ringBuffer.size(),
        lastSampleAt: state.lastSampleAt
      });
      return;
    }

    if (pathname === '/api/login') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'Method not allowed.' });
        return;
      }
      const clientIp = req.socket?.remoteAddress || 'unknown';
      if (rateLimiter.isBlocked(clientIp)) {
        sendJson(res, 429, { error: 'Too many login attempts. Wait a minute and retry.' });
        return;
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message });
        return;
      }

      if (!verifyCredentials(body.username, body.password, config.auth)) {
        rateLimiter.recordFailure(clientIp);
        sendJson(res, 401, { error: 'Invalid username or password.' });
        return;
      }

      rateLimiter.clear(clientIp);
      const token = createSessionToken(body.username, config.auth);
      sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': buildSessionCookieHeader(token, config.auth) }
      );
      return;
    }

    if (pathname === '/api/logout') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'Method not allowed.' });
        return;
      }
      sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': buildClearCookieHeader(config.auth) }
      );
      return;
    }

    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed.' });
      return;
    }

    const session = getSession(req);

    if (pathname === '/login') {
      if (session.valid) {
        sendRedirect(res, '/');
        return;
      }
      await serveStaticFile(res, publicDir, '/login.html');
      return;
    }

    if (PUBLIC_ASSETS.has(pathname)) {
      await serveStaticFile(res, publicDir, pathname);
      return;
    }

    if (pathname === '/') {
      if (!session.valid) {
        sendRedirect(res, '/login');
        return;
      }
      await serveStaticFile(res, publicDir, '/index.html');
      return;
    }

    if (pathname === '/api/snapshot') {
      if (!session.valid) {
        sendJson(res, 401, { error: 'Authentication required.' });
        return;
      }
      sendJson(res, 200, buildSnapshotPayload());
      return;
    }

    if (pathname === '/api/stream') {
      if (!session.valid) {
        sendJson(res, 401, { error: 'Authentication required.' });
        return;
      }
      sseHub.addClient(req, res, buildSnapshotPayload());
      return;
    }

    if (PROTECTED_ASSETS.has(pathname)) {
      if (!session.valid) {
        sendJson(res, 401, { error: 'Authentication required.' });
        return;
      }
      await serveStaticFile(res, publicDir, pathname);
      return;
    }

    // Route static path checks through serveStaticFile so encoded traversals get 403/404 consistently.
    if (pathname.startsWith('/css/') || pathname.startsWith('/js/')) {
      await serveStaticFile(res, publicDir, pathname);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });
}
