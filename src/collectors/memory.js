import fs from 'node:fs/promises';
import os from 'node:os';

export function parseProcMeminfo(text) {
  const kb = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^([A-Za-z0-9_()]+):\s+(\d+)/.exec(line);
    if (match) kb[match[1]] = Number(match[2]);
  }

  if (!kb.MemTotal) return null;

  const totalBytes = kb.MemTotal * 1024;
  // Older kernels omit MemAvailable; estimate from free, buffers, and cached pages.
  const availableKb =
    kb.MemAvailable ?? (kb.MemFree || 0) + (kb.Buffers || 0) + (kb.Cached || 0);
  const availableBytes = Math.min(totalBytes, availableKb * 1024);
  const usedBytes = Math.max(0, totalBytes - availableBytes);
  const usedPercent = Math.round((usedBytes / totalBytes) * 1000) / 10;

  const swapTotalBytes = (kb.SwapTotal || 0) * 1024;
  const swapFreeBytes = (kb.SwapFree || 0) * 1024;
  const swapUsedBytes = Math.max(0, swapTotalBytes - swapFreeBytes);

  return {
    totalBytes,
    usedBytes,
    availableBytes,
    usedPercent,
    swapTotalBytes,
    swapUsedBytes
  };
}

export function createMemoryCollector({
  readFile = fs.readFile,
  osModule = os
} = {}) {
  return async function collectMemory() {
    try {
      const text = await readFile('/proc/meminfo', 'utf8');
      const parsed = parseProcMeminfo(text);
      if (parsed) return parsed;
    } catch {
      // Fall back to os helpers on non-Linux hosts.
    }

    const totalBytes = osModule.totalmem();
    const availableBytes = osModule.freemem();
    const usedBytes = Math.max(0, totalBytes - availableBytes);
    const usedPercent =
      totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 1000) / 10 : 0;

    return {
      totalBytes,
      usedBytes,
      availableBytes,
      usedPercent,
      swapTotalBytes: 0,
      swapUsedBytes: 0
    };
  };
}
