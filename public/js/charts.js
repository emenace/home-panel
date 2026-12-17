const SVG_NS = 'http://www.w3.org/2000/svg';

export function computeChartDomain(values, { min = 0, max = null, floorMax = 10 } = {}) {
  if (max !== null && Number.isFinite(max)) {
    return [min, max];
  }

  let peak = 0;
  for (const val of values) {
    if (Number.isFinite(val) && val > peak) peak = val;
  }

  if (peak <= 0) return [min, floorMax];
  const padded = peak * 1.15;
  const magnitude = 10 ** Math.floor(Math.log10(padded));
  const niceMax = Math.ceil(padded / magnitude) * magnitude;
  return [min, Math.max(floorMax, niceMax)];
}

export function buildPolylinePoints(
  values,
  { width, height, padX = 12, padLeft = padX, padRight = padX, padY = 14, domainMin, domainMax }
) {
  const count = values.length;
  if (count === 0) return [];

  const innerW = Math.max(1, width - padLeft - padRight);
  const innerH = Math.max(1, height - padY * 2);
  const span = Math.max(1e-9, domainMax - domainMin);

  const coords = [];
  for (let i = 0; i < count; i += 1) {
    const val = values[i];
    if (!Number.isFinite(val)) continue;
    const xRatio = count === 1 ? 1 : i / (count - 1);
    const yRatio = Math.min(1, Math.max(0, (val - domainMin) / span));
    const x = Math.round((padLeft + xRatio * innerW) * 10) / 10;
    const y = Math.round((padY + innerH - yRatio * innerH) * 10) / 10;
    coords.push({ index: i, x, y, value: val });
  }
  return coords;
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function formatClock(ts) {
  if (!Number.isFinite(ts)) return '--';
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

export function renderTimeSeriesChart(container, config) {
  const { title, history, series, fixedMax = null, floorMax = 10, emptyMessage } = config;
  const rows = Array.isArray(history) ? history : [];

  const validCounts = series.map(
    (s) => rows.filter((pt) => Number.isFinite(pt?.[s.key])).length
  );
  const maxValid = Math.max(0, ...validCounts);

  if (maxValid < 2) {
    const empty = document.createElement('p');
    empty.className = 'chart-empty';
    empty.textContent =
      emptyMessage || 'Collecting live samples. Graph appears after two readings.';
    container.replaceChildren(empty);
    return;
  }

  const allValues = [];
  for (const s of series) {
    for (const pt of rows) {
      if (Number.isFinite(pt?.[s.key])) allValues.push(pt[s.key]);
    }
  }

  const [domainMin, domainMax] = computeChartDomain(allValues, {
    min: 0,
    max: fixedMax,
    floorMax
  });

  const frame = document.createElement('div');
  frame.className = 'chart-frame';

  const header = document.createElement('div');
  header.className = 'chart-header';

  const titleEl = document.createElement('p');
  titleEl.className = 'chart-title';
  titleEl.textContent = title;

  const readoutEl = document.createElement('span');
  readoutEl.className = 'chart-readout mono';

  header.append(titleEl, readoutEl);

  if (series.length > 1) {
    const legend = document.createElement('div');
    legend.className = 'chart-legend';
    for (const s of series) {
      const item = document.createElement('span');
      item.className = 'legend-item';
      const swatch = document.createElement('span');
      swatch.className = 'legend-swatch';
      swatch.style.background = `var(${s.colorVar})`;
      const text = document.createElement('span');
      text.textContent = s.label;
      item.append(swatch, text);
      legend.appendChild(item);
    }
    header.appendChild(legend);
  }

  const width = 600;
  const height = 160;
  const padLeft = 72;
  const padRight = 14;
  const padY = 14;
  const innerW = width - padLeft - padRight;
  const innerH = height - padY * 2;

  const svg = createSvgEl('svg', {
    class: 'chart-svg',
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': title
  });

  const svgTitle = createSvgEl('title');
  svgTitle.textContent = title;
  svg.appendChild(svgTitle);

  // Draw 3 calibrated horizontal reference lines (max, mid, 0).
  const ticks = [
    { ratio: 1, value: domainMax },
    { ratio: 0.5, value: domainMin + (domainMax - domainMin) / 2 },
    { ratio: 0, value: domainMin }
  ];

  const primaryFormatter = series[0].formatValue;
  for (const tick of ticks) {
    const y = Math.round((padY + innerH - tick.ratio * innerH) * 10) / 10;
    svg.appendChild(
      createSvgEl('line', {
        x1: padLeft,
        y1: y,
        x2: width - padRight,
        y2: y,
        class: 'chart-grid-line'
      })
    );
    const label = createSvgEl('text', {
      x: padLeft - 8,
      y: y + 4,
      'text-anchor': 'end',
      class: 'chart-axis-label'
    });
    label.textContent = primaryFormatter(tick.value);
    svg.appendChild(label);
  }

  const plottedSeries = series.map((s) => ({
    ...s,
    coords: buildPolylinePoints(
      rows.map((pt) => pt?.[s.key]),
      { width, height, padLeft, padRight, padY, domainMin, domainMax }
    )
  }));

  // Subtle translucent fill under the primary series only.
  const firstCoords = plottedSeries[0]?.coords || [];
  if (firstCoords.length >= 2) {
    const baseLineY = padY + innerH;
    const areaPoints = [
      `${firstCoords[0].x},${baseLineY}`,
      ...firstCoords.map((c) => `${c.x},${c.y}`),
      `${firstCoords[firstCoords.length - 1].x},${baseLineY}`
    ].join(' ');
    svg.appendChild(
      createSvgEl('polygon', {
        points: areaPoints,
        fill: `var(${plottedSeries[0].colorVar})`,
        'fill-opacity': '0.12'
      })
    );
  }

  for (const s of plottedSeries) {
    if (s.coords.length < 2) continue;
    svg.appendChild(
      createSvgEl('polyline', {
        points: s.coords.map((c) => `${c.x},${c.y}`).join(' '),
        fill: 'none',
        stroke: `var(${s.colorVar})`,
        'stroke-width': '2',
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round'
      })
    );
  }

  const cursorLine = createSvgEl('line', {
    x1: padLeft,
    y1: padY,
    x2: padLeft,
    y2: padY + innerH,
    class: 'chart-cursor',
    visibility: 'hidden'
  });
  svg.appendChild(cursorLine);

  function showReadoutAt(index) {
    const idx = Math.min(rows.length - 1, Math.max(0, index));
    const pt = rows[idx];
    if (!pt) return;
    const parts = series.map((s) => {
      const val = pt[s.key];
      const formatted = Number.isFinite(val) ? s.formatValue(val) : '--';
      return series.length > 1 ? `${s.label} ${formatted}` : formatted;
    });
    readoutEl.textContent = `${formatClock(pt.t)} | ${parts.join(' / ')}`;
  }

  function inspectClientX(clientX) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const clampedX = Math.min(width - padRight, Math.max(padLeft, svgX));
    const ratio = (clampedX - padLeft) / innerW;
    const index = Math.round(ratio * Math.max(0, rows.length - 1));
    const snapX =
      rows.length <= 1 ? width - padRight : padLeft + (index / (rows.length - 1)) * innerW;

    cursorLine.setAttribute('x1', String(snapX));
    cursorLine.setAttribute('x2', String(snapX));
    cursorLine.setAttribute('visibility', 'visible');
    showReadoutAt(index);
  }

  svg.addEventListener('pointermove', (e) => inspectClientX(e.clientX));
  svg.addEventListener('pointerdown', (e) => inspectClientX(e.clientX));
  svg.addEventListener('pointerleave', () => {
    cursorLine.setAttribute('visibility', 'hidden');
    showReadoutAt(rows.length - 1);
  });

  showReadoutAt(rows.length - 1);

  const footer = document.createElement('div');
  footer.className = 'chart-footer mono';
  const startLabel = document.createElement('span');
  startLabel.textContent = formatClock(rows[0]?.t);
  const windowLabel = document.createElement('span');
  windowLabel.textContent = `${rows.length} samples (10m window)`;
  const endLabel = document.createElement('span');
  endLabel.textContent = formatClock(rows[rows.length - 1]?.t);
  footer.append(startLabel, windowLabel, endLabel);

  frame.append(header, svg, footer);
  container.replaceChildren(frame);
}
