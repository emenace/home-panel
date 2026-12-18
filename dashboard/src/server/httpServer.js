import http from 'node:http';
import { authenticateSession } from './auth.js';
import { SECURITY_HEADERS, serveStaticAsset } from './static.js';
import { handleAuthRoutes } from '../routes/authRoutes.js';
import { handleAgentRoutes } from '../routes/agentRoutes.js';
import { handleApiRoutes } from '../routes/apiRoutes.js';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders
  });
  res.end(body);
}

async function readJson(req, maxBytes = 32 * 1024) {
  let total = 0;
  const chunks = [];
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new HttpError(413, 'Payload too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, 'JSON body must be an object');
    }
    return parsed;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'Invalid JSON body');
  }
}

export function createDashboardServer({ config, repo, sse }) {
  const startedAt = Date.now();

  return http.createServer(async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = url.pathname;

    try {
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
          dbOk: true,
          sseClients: sse.clientCount()
        });
        return;
      }

      if (await handleAgentRoutes({ method, pathname, req, res, repo, sse, readJson, sendJson })) {
        return;
      }

      const session = authenticateSession(req, config);

      if (
        await handleAuthRoutes({
          method,
          pathname,
          req,
          res,
          config,
          session,
          readJson,
          sendJson
        })
      ) {
        return;
      }

      if (pathname.startsWith('/api/')) {
        const handled = await handleApiRoutes({
          method,
          pathname,
          url,
          req,
          res,
          config,
          repo,
          sse,
          session,
          readJson,
          sendJson
        });
        if (!handled) {
          sendJson(res, 404, { ok: false, error: 'Not found' });
        }
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        return;
      }

      const isPublicStatic =
        pathname === '/login' ||
        pathname === '/login.html' ||
        pathname.startsWith('/css/') ||
        pathname === '/js/login.js' ||
        pathname === '/js/theme-init.js';

      if (!session && !isPublicStatic) {
        res.writeHead(302, { ...SECURITY_HEADERS, Location: '/login' });
        res.end();
        return;
      }

      const served = await serveStaticAsset(pathname, config.publicDir, res);
      if (!served) {
        res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
      }
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.status, { ok: false, error: err.message });
        return;
      }
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: 'Internal server error' });
      } else {
        res.end();
      }
    }
  });
}

