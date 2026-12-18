export const MAX_CHART_POINTS = 60;

export function compactChartPoint(sample) {
  if (!sample || typeof sample !== 'object') return null;
  return {
    ts: sample.ts ?? null,
    cpuPct: sample.cpuPct ?? null,
    ramUsedBytes: sample.ramUsedBytes ?? null,
    ramTotalBytes: sample.ramTotalBytes ?? null,
    rxBps: sample.rxBps ?? null,
    txBps: sample.txBps ?? null
  };
}

export function escapeSvgText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildSteppedPaths(values, width, height, minVal, maxVal) {
  const padTop = 8;
  const padBottom = 8;
  const plotH = Math.max(10, height - padTop - padBottom);
  const range = Math.max(1, maxVal - minVal);
  const stepX = values.length > 1 ? width / (values.length - 1) : width;

  let linePath = '';
  let areaPath = '';
  let prevX = 0;
  let prevY = 0;

  for (let i = 0; i < values.length; i += 1) {
    const x = Number((i * stepX).toFixed(2));
    const norm = Math.max(0, Math.min(1, (values[i] - minVal) / range));
    const y = Number((padTop + plotH * (1 - norm)).toFixed(2));
    if (i === 0) {
      linePath = `M ${x} ${y}`;
      areaPath = `M ${x} ${height} L ${x} ${y}`;
    } else {
      // Stepped-after geometry matches the reference telemetry sparklines.
      linePath += ` L ${x} ${prevY} L ${x} ${y}`;
      areaPath += ` L ${x} ${prevY} L ${x} ${y}`;
    }
    prevX = x;
    prevY = y;
  }

  areaPath += ` L ${prevX} ${height} Z`;
  return { linePath, areaPath };
}

export function renderSteppedChart(samples, { valueSelector, label = 'Metric', emptyText = 'Waiting for telemetry samples.' }) {
  const values = (samples || [])
    .slice(-MAX_CHART_POINTS)
    .map(valueSelector)
    .filter((v) => typeof v === 'number' && Number.isFinite(v));

  if (values.length === 0) {
    return `<div class="chart-empty">${escapeSvgText(emptyText)}</div>`;
  }

  const width = 460;
  const height = 84;
  const plotWidth = 412;
  const minVal = Math.floor(Math.min(...values));
  const maxVal = Math.max(minVal + 5, Math.ceil(Math.max(...values, 10)));
  const current = values[values.length - 1];
  const { linePath, areaPath } = buildSteppedPaths(values, plotWidth, height, minVal, maxVal);

  const curText = `${Math.round(current)}%`;
  const minText = `${minVal}%`;

  return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeSvgText(label)}: current ${escapeSvgText(curText)}, baseline ${escapeSvgText(minText)}">
    <line x1="0" y1="22" x2="${plotWidth}" y2="22" stroke="var(--border-hairline)" stroke-dasharray="3 3" stroke-width="1"/>
    <line x1="0" y1="${height - 12}" x2="${plotWidth}" y2="${height - 12}" stroke="var(--border-hairline)" stroke-dasharray="3 3" stroke-width="1"/>
    <path d="${areaPath}" fill="var(--pine-area-fill)"/>
    <path d="${linePath}" fill="none" stroke="var(--pine-line)" stroke-width="1.5" stroke-linejoin="miter"/>
    <text x="${width - 2}" y="25" text-anchor="end" fill="var(--ink-primary)" font-family="ui-monospace, monospace" font-size="11.5" font-weight="600">${escapeSvgText(curText)}</text>
    <text x="${width - 2}" y="${height - 8}" text-anchor="end" fill="var(--ink-secondary)" font-family="ui-monospace, monospace" font-size="11">${escapeSvgText(minText)}</text>
  </svg>`;
}

export function formatBitrate(bps) {
  if (typeof bps !== 'number' || !Number.isFinite(bps) || bps < 0) return '0 bps';
  if (bps >= 1_000_000_000) return `${(bps / 1_000_000_000).toFixed(2)} Gbps`;
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(1)} Mbps`;
  if (bps >= 1_000) return `${(bps / 1_000).toFixed(1)} Kbps`;
  return `${Math.round(bps)} bps`;
}

export function renderBandwidthChart(samples) {
  const valid = (samples || [])
    .slice(-MAX_CHART_POINTS)
    .filter((s) => typeof s.rxBps === 'number' || typeof s.txBps === 'number');
  if (valid.length === 0) {
    return '<div class="chart-empty">Waiting for network interface samples.</div>';
  }

  const width = 460;
  const height = 144;
  const plotWidth = 390;
  const midY = 72;
  const maxHalf = 54;

  const rxVals = valid.map((s) => Math.max(0, Number(s.rxBps) || 0));
  const txVals = valid.map((s) => Math.max(0, Number(s.txBps) || 0));
  const peak = Math.max(1000, ...rxVals, ...txVals);
  const stepX = valid.length > 1 ? plotWidth / (valid.length - 1) : plotWidth;

  let rxLine = '';
  let rxArea = `M 0 ${midY}`;
  let txLine = '';
  let txArea = `M 0 ${midY}`;

  for (let i = 0; i < valid.length; i += 1) {
    const x = Number((i * stepX).toFixed(2));
    const rxY = Number((midY - (rxVals[i] / peak) * maxHalf).toFixed(2));
    const txY = Number((midY + (txVals[i] / peak) * maxHalf).toFixed(2));
    rxLine += i === 0 ? `M ${x} ${rxY}` : ` L ${x} ${rxY}`;
    rxArea += ` L ${x} ${rxY}`;
    txLine += i === 0 ? `M ${x} ${txY}` : ` L ${x} ${txY}`;
    txArea += ` L ${x} ${txY}`;
  }

  const endX = valid.length > 1 ? plotWidth : 0;
  rxArea += ` L ${endX} ${midY} Z`;
  txArea += ` L ${endX} ${midY} Z`;

  const curRx = formatBitrate(rxVals[rxVals.length - 1]);
  const curTx = formatBitrate(txVals[txVals.length - 1]);

  return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Bandwidth download ${escapeSvgText(curRx)} and upload ${escapeSvgText(curTx)}">
    <text x="0" y="14" fill="var(--ink-secondary)" font-size="11">download</text>
    <text x="0" y="${height - 4}" fill="var(--ink-secondary)" font-size="11">upload</text>
    <line x1="0" y1="${midY}" x2="${plotWidth}" y2="${midY}" stroke="var(--border-hairline)" stroke-width="1"/>
    <path d="${rxArea}" fill="var(--pine-area-fill)"/>
    <path d="${rxLine}" fill="none" stroke="var(--pine-line)" stroke-width="1.35"/>
    <path d="${txArea}" fill="var(--pine-upload-fill)"/>
    <path d="${txLine}" fill="none" stroke="var(--pine-upload)" stroke-width="1.35"/>
    <text x="${width - 2}" y="${midY - 12}" text-anchor="end" fill="var(--ink-primary)" font-family="ui-monospace, monospace" font-size="11.5" font-weight="600">${escapeSvgText(curRx)}</text>
    <text x="${width - 2}" y="${midY + 22}" text-anchor="end" fill="var(--ink-primary)" font-family="ui-monospace, monospace" font-size="11.5" font-weight="600">${escapeSvgText(curTx)}</text>
  </svg>`;
}

export function formatBytesCompact(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  const fixed = idx === 0 ? 0 : val >= 100 ? 0 : 1;
  return `${val.toFixed(fixed)} ${units[idx]}`;
}

export function renderTrafficGauge(usedBytes, quotaGb) {
  const hasUsed = typeof usedBytes === 'number' && Number.isFinite(usedBytes) && usedBytes >= 0;
  if (!hasUsed) {
    return '<div class="chart-empty">Waiting for monthly traffic counter.</div>';
  }

  const quotaBytes =
    typeof quotaGb === 'number' && Number.isFinite(quotaGb) && quotaGb > 0
      ? quotaGb * 1024 * 1024 * 1024
      : null;

  const pct = quotaBytes ? Math.max(0, Math.min(100, Math.round((usedBytes / quotaBytes) * 100))) : null;
  const radius = 56;
  const cx = 80;
  const cy = 78;
  // 270-degree open-bottom arc matching the reference Traffic usage ring.
  const arcSpan = 0.75 * 2 * Math.PI * radius;
  const fullCircumference = 2 * Math.PI * radius;
  const activeLen = pct !== null ? (pct / 100) * arcSpan : 0;

  const centerMain = pct !== null ? `${pct}%` : formatBytesCompact(usedBytes);
  const subText = quotaBytes
    ? `${formatBytesCompact(usedBytes)} / ${formatBytesCompact(quotaBytes)}`
    : `${formatBytesCompact(usedBytes)} used`;

  return `<svg class="chart-svg" width="160" height="150" viewBox="0 0 160 150" role="img" aria-label="Traffic usage ${escapeSvgText(centerMain)}, ${escapeSvgText(subText)}">
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="var(--track-bg)" stroke-width="7"
      stroke-dasharray="${arcSpan.toFixed(2)} ${fullCircumference.toFixed(2)}"
      stroke-linecap="round" transform="rotate(135 ${cx} ${cy})"/>
    ${
      pct !== null && activeLen > 0
        ? `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="var(--pine-chart)" stroke-width="7"
            stroke-dasharray="${activeLen.toFixed(2)} ${fullCircumference.toFixed(2)}"
            stroke-linecap="round" transform="rotate(135 ${cx} ${cy})"/>`
        : ''
    }
    <text x="${cx}" y="${cy - 2}" text-anchor="middle" fill="var(--ink-primary)" font-family="ui-monospace, monospace" font-size="22" font-weight="700">${escapeSvgText(centerMain)}</text>
    <text x="${cx}" y="${cy + 18}" text-anchor="middle" fill="var(--ink-secondary)" font-size="11.5">${escapeSvgText(subText)}</text>
  </svg>`;
}
