export function filterAndSortProcesses(items, { query = '', sortKey = 'cpuPct', sortDir = 'desc' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  const list = Array.isArray(items) ? items : [];

  const filtered = q
    ? list.filter((p) => {
        const cmd = String(p.command || '').toLowerCase();
        const user = String(p.user || '').toLowerCase();
        const pid = String(p.pid ?? '');
        return cmd.includes(q) || user.includes(q) || pid.includes(q);
      })
    : [...list];

  const dir = sortDir === 'asc' ? 1 : -1;
  const numericKeys = new Set(['pid', 'cpuPct', 'memPct', 'rssBytes']);

  filtered.sort((a, b) => {
    if (numericKeys.has(sortKey)) {
      const av = Number(a[sortKey]) || 0;
      const bv = Number(b[sortKey]) || 0;
      if (av !== bv) return (av - bv) * dir;
      return (Number(a.pid) || 0) - (Number(b.pid) || 0);
    }
    const as = String(a[sortKey] || '').toLowerCase();
    const bs = String(b[sortKey] || '').toLowerCase();
    const cmp = as.localeCompare(bs);
    if (cmp !== 0) return cmp * dir;
    return (Number(a.pid) || 0) - (Number(b.pid) || 0);
  });

  return filtered;
}

