import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig } from './config.js';
import { createTelemetryCollector } from './collectors/index.js';
import { createRingBuffer } from './store/ringBuffer.js';
import { createSseHub } from './server/sse.js';
import { createAppServer } from './server/httpServer.js';

export async function startServer(options = {}) {
  const config = options.config || loadConfig();
  const collector = options.collector || createTelemetryCollector(config);
  const ringBuffer = options.ringBuffer || createRingBuffer(config.historySize);
  const sseHub =
    options.sseHub ||
    createSseHub({
      maxClients: config.maxSseClients,
      keepaliveMs: options.keepaliveMs ?? 15000
    });

  const state = { lastSampleAt: null };
  let polling = false;

  async function pollOnce() {
    // Prevent slow disk statfs calls from stacking overlapping polls.
    if (polling) return;
    polling = true;
    try {
      const entry = await collector.collect();
      ringBuffer.push(entry);
      state.lastSampleAt = entry.sample.timestamp;
      sseHub.broadcast('sample', {
        latest: entry.sample,
        point: entry.point
      });
    } catch (err) {
      console.error('Telemetry poll error:', err.message);
    } finally {
      polling = false;
    }
  }

  const server = createAppServer({
    config,
    collector,
    ringBuffer,
    sseHub,
    getState: () => state,
    publicDir: options.publicDir || path.resolve('public')
  });

  await pollOnce();

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(config.port, config.host, () => {
        server.removeListener('error', reject);
        resolve();
      });
    });
  } catch (err) {
    sseHub.closeAll();
    throw err;
  }

  const pollTimer = setInterval(pollOnce, config.pollIntervalMs);

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : config.port;

  let stopped = false;
  async function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(pollTimer);
    sseHub.closeAll();
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, config, port, pollOnce, stop };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  startServer()
    .then(({ config, port, stop }) => {
      console.log(`home-panel listening on http://${config.host}:${port}`);
      const shutdown = () => {
        stop().finally(() => process.exit(0));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error('Failed to start home-panel:', err);
      process.exit(1);
    });
}
