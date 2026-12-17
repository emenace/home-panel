import {
  buildClearSessionCookie,
  buildSessionCookie,
  createSessionToken,
  verifyCredentials
} from '../server/auth.js';

export async function handleAuthRoutes({
  method,
  pathname,
  req,
  res,
  config,
  session,
  readJson,
  sendJson
}) {
  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJson(req, 32 * 1024);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!verifyCredentials(username, password, config)) {
      sendJson(res, 401, { ok: false, error: 'Invalid credentials' });
      return true;
    }

    const token = createSessionToken(config.authUsername, config.sessionSecret);
    sendJson(
      res,
      200,
      { ok: true, username: config.authUsername },
      { 'Set-Cookie': buildSessionCookie(token, config.cookieSecure) }
    );
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    sendJson(
      res,
      200,
      { ok: true },
      { 'Set-Cookie': buildClearSessionCookie(config.cookieSecure) }
    );
    return true;
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    if (!session) {
      sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      return true;
    }
    sendJson(res, 200, { username: session.username });
    return true;
  }

  return false;
}

