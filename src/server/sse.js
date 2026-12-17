export function createSseHub({ maxClients = 50, keepaliveMs = 15000 } = {}) {
  const clients = new Set();

  const keepaliveTimer = setInterval(() => {
    for (const res of clients) {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }
  }, keepaliveMs);
  keepaliveTimer.unref();

  function addClient(req, res, initPayload) {
    if (clients.size >= maxClients) {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Too many active telemetry streams.' }));
      return false;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });

    res.write(`event: init\ndata: ${JSON.stringify(initPayload)}\n\n`);
    clients.add(res);

    const cleanup = () => {
      clients.delete(res);
    };

    req.on('close', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
    return true;
  }

  function broadcast(eventName, payload) {
    if (clients.size === 0) return;
    const message = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of clients) {
      if (res.writableEnded) {
        clients.delete(res);
        continue;
      }
      res.write(message);
    }
  }

  function clientCount() {
    return clients.size;
  }

  function closeAll() {
    clearInterval(keepaliveTimer);
    for (const res of clients) {
      if (!res.writableEnded) {
        res.end();
      }
    }
    clients.clear();
  }

  return { addClient, broadcast, clientCount, closeAll };
}
