import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, loadEnvFile } from './config.js';
import { openDatabase } from './db/database.js';
import { createRepository } from './db/repository.js';
import { createSseHub } from './server/sse.js';
import { runMaintenance } from './server/evaluator.js';
import { createDashboardServer } from './server/httpServer.js';

const BASE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

loadEnvFile(path.join(BASE_DIR, '.env'));
const config = loadConfig(process.env, BASE_DIR);

if (!config.authPassword) {
  console.warn('[home-panel-dashboard] AUTH_PASSWORD is empty; operator login is disabled until set.');
}
if (config.ephemeralSecret) {
  console.warn('[home-panel-dashboard] SESSION_SECRET missing or <32 chars; using ephemeral secret for this boot.');
}

const db = openDatabase(config.dbPath);
const repo = createRepository(db);
const sse = createSseHub({ maxClients: config.maxSseClients });
const server = createDashboardServer({ config, repo, sse });

const maintenanceTimer = setInterval(() => {
  try {
    runMaintenance(repo, sse);
  } catch (err) {
    console.error('[home-panel-dashboard] maintenance error:', err.message);
  }
}, 10000);
maintenanceTimer.unref();

server.listen(config.port, config.host, () => {
  console.log(`[home-panel-dashboard] listening on http://${config.host}:${config.port}`);
});

function shutdown(signal) {
  console.log(`[home-panel-dashboard] received ${signal}, shutting down`);
  clearInterval(maintenanceTimer);
  sse.closeAll();
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

