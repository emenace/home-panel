import fs from 'node:fs/promises';

export function parseProcNetDev(text) {
  const lines = text.split(/\r?\n/).slice(2);
  const interfaces = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const colonIndex = line.indexOf(':');
    if (colonIndex <= 0) continue;

    const name = line.slice(0, colonIndex).trim();
    if (!name || name === 'lo') continue;

    const fields = line.slice(colonIndex + 1).trim().split(/\s+/).map(Number);
    if (fields.length < 9 || Number.isNaN(fields[0]) || Number.isNaN(fields[8])) {
      continue;
    }

    interfaces.push({
      name,
      rxTotalBytes: fields[0],
      txTotalBytes: fields[8]
    });
  }

  return interfaces;
}

export function createNetworkCollector({
  readFile = fs.readFile,
  now = Date.now
} = {}) {
  let prevAt = null;
  let prevTotals = new Map();

  return async function collectNetwork() {
    let parsed = [];
    try {
      const text = await readFile('/proc/net/dev', 'utf8');
      parsed = parseProcNetDev(text);
    } catch {
      parsed = [];
    }

    const currentAt = now();
    const elapsedSec = prevAt !== null ? (currentAt - prevAt) / 1000 : 0;
    const nextTotals = new Map();

    let rxBytesPerSec = 0;
    let txBytesPerSec = 0;

    const interfaces = parsed.map((iface) => {
      nextTotals.set(iface.name, {
        rx: iface.rxTotalBytes,
        tx: iface.txTotalBytes
      });

      let rxRate = 0;
      let txRate = 0;
      const prev = prevTotals.get(iface.name);

      if (prev && elapsedSec > 0) {
        // Clamp negative deltas on kernel counter wrap or interface reset.
        const rxDelta = Math.max(0, iface.rxTotalBytes - prev.rx);
        const txDelta = Math.max(0, iface.txTotalBytes - prev.tx);
        rxRate = Math.round(rxDelta / elapsedSec);
        txRate = Math.round(txDelta / elapsedSec);
      }

      rxBytesPerSec += rxRate;
      txBytesPerSec += txRate;

      return {
        name: iface.name,
        rxBytesPerSec: rxRate,
        txBytesPerSec: txRate,
        rxTotalBytes: iface.rxTotalBytes,
        txTotalBytes: iface.txTotalBytes
      };
    });

    prevAt = currentAt;
    prevTotals = nextTotals;

    return { rxBytesPerSec, txBytesPerSec, interfaces };
  };
}
