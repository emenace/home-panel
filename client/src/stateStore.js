import fs from 'node:fs/promises';
import path from 'node:path';

export function getMonthKey(now = Date.now()) {
  const d = new Date(now);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export class TrafficStateStore {
  constructor(dataDir) {
    this.filePath = path.join(dataDir, 'traffic-state.json');
    this.state = null;
  }

  async load(now = Date.now()) {
    const monthKey = getMonthKey(now);
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && parsed.monthKey === monthKey) {
        this.state = {
          monthKey,
          rxMonthBytes: Number(parsed.rxMonthBytes) || 0,
          txMonthBytes: Number(parsed.txMonthBytes) || 0,
          lastRawRx: parsed.lastRawRx ?? null,
          lastRawTx: parsed.lastRawTx ?? null
        };
        return this.state;
      }
    } catch {
      // Start fresh when state file is missing or corrupt.
    }

    this.state = {
      monthKey,
      rxMonthBytes: 0,
      txMonthBytes: 0,
      lastRawRx: null,
      lastRawTx: null
    };
    return this.state;
  }

  async recordCounters(rawRx, rawTx, now = Date.now()) {
    if (!this.state) {
      await this.load(now);
    }

    const monthKey = getMonthKey(now);
    if (this.state.monthKey !== monthKey) {
      this.state = {
        monthKey,
        rxMonthBytes: 0,
        txMonthBytes: 0,
        lastRawRx: rawRx,
        lastRawTx: rawTx
      };
      await this.save();
      return { rxDelta: 0, txDelta: 0, ...this.state };
    }

    let rxDelta = 0;
    let txDelta = 0;

    if (typeof rawRx === 'number' && Number.isFinite(rawRx) && rawRx >= 0) {
      if (this.state.lastRawRx !== null) {
        // If counter wrapped or reboot reset to 0, count only the new bytes since 0.
        rxDelta = rawRx >= this.state.lastRawRx ? rawRx - this.state.lastRawRx : rawRx;
      }
      this.state.lastRawRx = rawRx;
      this.state.rxMonthBytes += rxDelta;
    }

    if (typeof rawTx === 'number' && Number.isFinite(rawTx) && rawTx >= 0) {
      if (this.state.lastRawTx !== null) {
        txDelta = rawTx >= this.state.lastRawTx ? rawTx - this.state.lastRawTx : rawTx;
      }
      this.state.lastRawTx = rawTx;
      this.state.txMonthBytes += txDelta;
    }

    await this.save();
    return {
      rxDelta,
      txDelta,
      monthKey: this.state.monthKey,
      rxMonthBytes: this.state.rxMonthBytes,
      txMonthBytes: this.state.txMonthBytes
    };
  }

  async save() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(this.state, null, 2), 'utf8');
  }
}

