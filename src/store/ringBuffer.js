// shortcut: 10-minute history lives in an in-memory ring buffer and resets on restart; upgrade to SQLite if multi-day retention is requested.
export function createRingBuffer(capacity = 300) {
  const max = Math.max(1, Number(capacity) || 300);
  const items = new Array(max);
  let head = 0;
  let count = 0;

  function push(item) {
    const index = (head + count) % max;
    items[index] = item;
    if (count < max) {
      count += 1;
    } else {
      head = (head + 1) % max;
    }
  }

  function toArray() {
    const out = new Array(count);
    for (let i = 0; i < count; i += 1) {
      out[i] = items[(head + i) % max];
    }
    return out;
  }

  function latest() {
    if (count === 0) return null;
    return items[(head + count - 1) % max];
  }

  function size() {
    return count;
  }

  return { push, toArray, latest, size };
}
