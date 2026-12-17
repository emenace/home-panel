export function createSseHub({ maxClients = 50, heartbeatMs = 25000 } = {}) {
  const clients = new Set();

  const heartbeat = setInterval(() => {
    for (const res of clients) {
      try {
        res.write(': ping\n\n');
      } catch {
        clients.delete(res);
      }
    }
  }, heartbeatMs);
  // Allow Node to exit cleanly when only the heartbeat timer remains.
  heartbeat.unref();

  function addClient(req, res, initialEvent = null) {
    if (clients.size >= maxClients) {
      return false;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write(': connected\n\n');

    if (initialEvent) {
      res.write(`event: ${initialEvent.event}\ndata: ${JSON.stringify(initialEvent.data)}\n\n`);
    }

    clients.add(res);
    const cleanup = () => {
      clients.delete(res);
    };
    req.on('close', cleanup);
    res.on('error', cleanup);
    return true;
  }

  function broadcast(event, data) {
    if (clients.size === 0) return;
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of clients) {
      try {
        res.write(frame);
      } catch {
        clients.delete(res);
      }
    }
  }

  function closeAll() {
    clearInterval(heartbeat);
    for (const res of clients) {
      try {
        res.end();
      } catch {
        // Ignore sockets already closed by peer.
      }
    }
    clients.clear();
  }

  return {
    addClient,
    broadcast,
    clientCount: () => clients.size,
    closeAll
  };
}

