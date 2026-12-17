import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDisksCollector,
  parseProcMounts
} from '../src/collectors/disks.js';

test('parseProcMounts filters virtual filesystems and deduplicates bind mounts', () => {
  const fixture = [
    'proc /proc proc rw 0 0',
    'tmpfs /run tmpfs rw 0 0',
    '/dev/nvme0n1p2 / ext4 rw 0 0',
    '/dev/nvme0n1p2 /var/lib/docker/overlay2 ext4 rw 0 0',
    '/dev/sda1 /mnt/Media\\040Drive xfs rw 0 0',
    'overlay /var/lib/overlay overlay rw 0 0'
  ].join('\n');

  const mounts = parseProcMounts(fixture);
  assert.deepEqual(mounts, [
    { device: '/dev/nvme0n1p2', mountPoint: '/', fsType: 'ext4' },
    { device: '/dev/sda1', mountPoint: '/mnt/Media Drive', fsType: 'xfs' }
  ]);
});

test('createDisksCollector computes per-disk and aggregate totals', async () => {
  const collect = createDisksCollector({
    readFile: async () =>
      '/dev/sda1 / ext4 rw 0 0\n/dev/sdb1 /data ext4 rw 0 0\n',
    statfs: async (mountPoint) => {
      if (mountPoint === '/') {
        return { bsize: 1000, blocks: 100, bfree: 60, bavail: 55 };
      }
      return { bsize: 1000, blocks: 200, bfree: 50, bavail: 50 };
    }
  });

  const res = await collect();
  assert.equal(res.items.length, 2);
  assert.deepEqual(res.aggregate, {
    totalBytes: 300000,
    usedBytes: 190000,
    availableBytes: 105000,
    usedPercent: 63.3
  });
});
