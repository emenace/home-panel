import fs from 'node:fs/promises';

export const IGNORED_FS_TYPES = new Set([
  'tmpfs',
  'devtmpfs',
  'proc',
  'sysfs',
  'cgroup',
  'cgroup2',
  'overlay',
  'squashfs',
  'tracefs',
  'debugfs',
  'pstore',
  'securityfs',
  'fusectl',
  'configfs',
  'mqueue',
  'hugetlbfs',
  'ramfs',
  'autofs',
  'nsfs',
  'rpc_pipefs',
  'efivarfs',
  'devpts',
  'bpf',
  'binfmt_misc',
  'fuse.lxcfs',
  'fuse.portal',
  'fuse.gvfsd-fuse'
]);

function unescapeMountField(value) {
  return value.replace(/\\([0-7]{3})/g, (_, oct) =>
    String.fromCharCode(Number.parseInt(oct, 8))
  );
}

export function parseProcMounts(text) {
  const byDevice = new Map();

  for (const rawLine of text.split(/\r?\n/)) {
    if (!rawLine.trim()) continue;
    const parts = rawLine.split(' ');
    if (parts.length < 3) continue;

    const device = unescapeMountField(parts[0]);
    const mountPoint = unescapeMountField(parts[1]);
    const fsType = parts[2];

    if (IGNORED_FS_TYPES.has(fsType)) continue;
    if (device === 'none') continue;
    if (
      mountPoint === '/proc' ||
      mountPoint.startsWith('/proc/') ||
      mountPoint === '/sys' ||
      mountPoint.startsWith('/sys/') ||
      mountPoint === '/dev' ||
      mountPoint.startsWith('/dev/')
    ) {
      continue;
    }

    // Deduplicate bind mounts by keeping the shortest mount path (preferring '/').
    const existing = byDevice.get(device);
    if (!existing || mountPoint.length < existing.mountPoint.length) {
      byDevice.set(device, { device, mountPoint, fsType });
    }
  }

  return Array.from(byDevice.values()).sort((a, b) => {
    if (a.mountPoint === '/') return -1;
    if (b.mountPoint === '/') return 1;
    return a.mountPoint.localeCompare(b.mountPoint);
  });
}

export function createDisksCollector({
  readFile = fs.readFile,
  statfs = fs.statfs
} = {}) {
  return async function collectDisks() {
    let mounts = [];
    try {
      const text = await readFile('/proc/mounts', 'utf8');
      mounts = parseProcMounts(text);
    } catch {
      mounts = [];
    }

    const statsList = await Promise.all(
      mounts.map(async (mount) => {
        try {
          const st = await statfs(mount.mountPoint);
          const bsize = Number(st.bsize || 0);
          const blocks = Number(st.blocks || 0);
          if (bsize <= 0 || blocks <= 0) return null;

          const totalBytes = blocks * bsize;
          const bfree = Number(st.bfree || 0);
          const bavail = Number(st.bavail || 0);
          const usedBytes = Math.max(0, (blocks - bfree) * bsize);
          const availableBytes = Math.max(0, bavail * bsize);
          const usedPercent = Math.round((usedBytes / totalBytes) * 1000) / 10;

          return {
            device: mount.device,
            mountPoint: mount.mountPoint,
            fsType: mount.fsType,
            totalBytes,
            usedBytes,
            availableBytes,
            usedPercent
          };
        } catch {
          return null;
        }
      })
    );

    const items = statsList.filter(Boolean);
    let totalBytes = 0;
    let usedBytes = 0;
    let availableBytes = 0;

    for (const item of items) {
      totalBytes += item.totalBytes;
      usedBytes += item.usedBytes;
      availableBytes += item.availableBytes;
    }

    const usedPercent =
      totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 1000) / 10 : 0;

    return {
      aggregate: { totalBytes, usedBytes, availableBytes, usedPercent },
      items
    };
  };
}
