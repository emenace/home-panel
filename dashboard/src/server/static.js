import fs from 'node:fs/promises';
import path from 'node:path';

export const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin'
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

export async function serveStaticAsset(reqPath, publicDir, res) {
  let cleanPath;
  try {
    cleanPath = decodeURIComponent(reqPath.split('?')[0]);
  } catch {
    res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request path');
    return true;
  }

  let relative = cleanPath;
  if (relative === '/' || relative === '') {
    relative = 'index.html';
  } else if (relative === '/login') {
    relative = 'login.html';
  } else {
    relative = relative.replace(/^\/+/, '');
  }

  const rootWithSep = publicDir.endsWith(path.sep) ? publicDir : publicDir + path.sep;
  const resolved = path.resolve(publicDir, relative);
  if (!resolved.startsWith(rootWithSep)) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return true;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) return false;
    const body = await fs.readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      'Content-Length': body.length
    });
    res.end(body);
    return true;
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      if (relative === 'index.html' || relative === 'login.html') {
        const msg = JSON.stringify({
          ok: false,
          error: 'Dashboard web UI is scheduled for Part 3; API routes are active.'
        });
        res.writeHead(503, {
          ...SECURITY_HEADERS,
          'Content-Type': 'application/json; charset=utf-8'
        });
        res.end(msg);
        return true;
      }
      return false;
    }
    throw err;
  }
}

