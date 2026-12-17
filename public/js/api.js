export async function fetchSnapshot() {
  const res = await fetch('/api/snapshot', { cache: 'no-store' });
  if (res.status === 401) {
    const err = new Error('Unauthorized');
    err.status = 401;
    throw err;
  }
  if (!res.ok) {
    throw new Error(`Snapshot failed (${res.status})`);
  }
  return res.json();
}

export async function logout() {
  await fetch('/api/logout', { method: 'POST' });
}

export function connectStream({ onInit, onSample, onStateChange, onUnauthorized }) {
  let source = null;
  let closed = false;

  function open() {
    if (closed) return;
    onStateChange('connecting');
    source = new EventSource('/api/stream');

    source.addEventListener('init', (event) => {
      onStateChange('live');
      onInit(JSON.parse(event.data));
    });

    source.addEventListener('sample', (event) => {
      onStateChange('live');
      onSample(JSON.parse(event.data));
    });

    source.onerror = async () => {
      if (closed) return;
      onStateChange('reconnecting');
      // Distinguish expired 1-hour cookie (401) from transient network disconnects.
      try {
        const probe = await fetch('/api/snapshot', { cache: 'no-store' });
        if (probe.status === 401) {
          close();
          onUnauthorized();
          return;
        }
      } catch {
        onStateChange('error');
      }
    };
  }

  function close() {
    closed = true;
    if (source) {
      source.close();
      source = null;
    }
  }

  function reconnect() {
    if (source) {
      source.close();
      source = null;
    }
    closed = false;
    open();
  }

  open();
  return { close, reconnect };
}
