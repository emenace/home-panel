import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

function requestDockerSocket(socketPath, reqPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        socketPath,
        path: reqPath,
        method: 'GET',
        timeout: 2000
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(`Docker API HTTP ${res.statusCode}`));
            return;
          }
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Docker socket timeout'));
    });
    req.end();
  });
}

export function computeDockerCpuPct(stats) {
  const cpuDelta =
    (stats?.cpu_stats?.cpu_usage?.total_usage || 0) -
    (stats?.precpu_stats?.cpu_usage?.total_usage || 0);
  const sysDelta =
    (stats?.cpu_stats?.system_cpu_usage || 0) -
    (stats?.precpu_stats?.system_cpu_usage || 0);
  const cpus =
    stats?.cpu_stats?.online_cpus ||
    stats?.cpu_stats?.cpu_usage?.percpu_usage?.length ||
    1;
  if (cpuDelta <= 0 || sysDelta <= 0) return 0;
  return Number(((cpuDelta / sysDelta) * cpus * 100).toFixed(1));
}

export function computeDockerMemPct(stats) {
  const usage = stats?.memory_stats?.usage || 0;
  const limit = stats?.memory_stats?.limit || 0;
  if (limit <= 0) return 0;
  return Number(((usage / limit) * 100).toFixed(1));
}

export function parseDockerContainers(list, statsById = {}) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 24).map((c) => {
    const rawName = Array.isArray(c.Names) && c.Names[0] ? c.Names[0] : c.Id || 'unknown';
    const name = rawName.replace(/^\/+/, '');
    const shortId = String(c.Id || '').slice(0, 12);
    const active = String(c.State || '').toLowerCase() === 'running';
    const stats = statsById[c.Id];
    return {
      id: shortId,
      name,
      state: active ? 'active' : 'shutdown',
      statusText: c.Status || c.State || 'unknown',
      cpuPct: active && stats ? computeDockerCpuPct(stats) : 0,
      memPct: active && stats ? computeDockerMemPct(stats) : 0
    };
  });
}

export async function probeDocker(platform = os.platform()) {
  const candidates =
    platform === 'win32'
      ? ['\\\\.\\pipe\\docker_engine']
      : ['/var/run/docker.sock', path.join(os.homedir(), '.docker/run/docker.sock')];

  let lastErr = null;
  for (const sock of candidates) {
    try {
      const list = await requestDockerSocket(sock, '/containers/json?all=1');
      const running = Array.isArray(list)
        ? list.filter((c) => String(c.State || '').toLowerCase() === 'running').slice(0, 12)
        : [];
      const statsEntries = await Promise.all(
        running.map(async (c) => {
          try {
            const st = await requestDockerSocket(sock, `/containers/${c.Id}/stats?stream=false`);
            return [c.Id, st];
          } catch {
            return [c.Id, null];
          }
        })
      );
      const statsById = Object.fromEntries(statsEntries);
      return {
        available: true,
        reason: null,
        containers: parseDockerContainers(list, statsById)
      };
    } catch (err) {
      lastErr = err;
    }
  }

  return {
    available: false,
    reason: lastErr && lastErr.code === 'EACCES'
      ? 'Docker socket permission denied'
      : 'Docker engine not running or socket unavailable',
    containers: []
  };
}

