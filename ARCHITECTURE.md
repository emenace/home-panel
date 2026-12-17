# Technical Architecture: home-panel

**Project:** `home-panel`
**Date:** 2026-12-17

## 1. Stack Decisions & Rationale

- **Runtime:** Node.js `>= 20.0.0` LTS using ES Modules (`"type": "module"`). Relies on built-in modules (`node:http`, `node:crypto`, `node:fs/promises`, `node:os`, `node:path`, `node:test`).
- **Zero runtime npm dependencies (v1):** Reading `/proc` and `/sys` directly plus `fs.promises.statfs` avoids spawning external processes (`df`, `sensors`, `top`) every 2 seconds, removes dependency bloat, and keeps memory overhead low.
- **Transport (Server-Sent Events):** Live telemetry flows strictly from server to browser. SSE (`text/event-stream`) uses standard HTTP, reconnects automatically via native `EventSource`, and needs no WebSocket dependency.
- **Frontend (Vanilla HTML, CSS, ES Modules, inline SVG):** Instant startup with no build step, zero third-party CDN requests, crisp vector charts at 200% zoom, and straightforward CSS custom property theming.

## 2. Planned Project Structure

```text
home-panel/
├── package.json
├── .env.example
├── src/
│   ├── index.js
│   ├── config.js
│   ├── collectors/
│   │   ├── index.js
│   │   ├── cpu.js
│   │   ├── memory.js
│   │   ├── disks.js
│   │   ├── network.js
│   │   ├── temperature.js
│   │   └── health.js
│   ├── store/
│   │   └── ringBuffer.js
│   └── server/
│       ├── auth.js
│       ├── httpServer.js
│       ├── sse.js
│       └── static.js
├── public/
│   ├── index.html
│   ├── login.html
│   ├── css/
│   │   ├── tokens.css
│   │   └── styles.css
│   └── js/
│       ├── theme-init.js
│       ├── login.js
│       ├── api.js
│       ├── charts.js
│       ├── render.js
│       └── app.js
└── test/
    ├── auth.test.js
    ├── cpu.test.js
    ├── memory.test.js
    ├── disks.test.js
    ├── network.test.js
    ├── temperature.test.js
    ├── health.test.js
    ├── ringBuffer.test.js
    └── server.test.js
```

### Module Responsibilities

- `package.json`: Sets `"type": "module"`, `"engines": { "node": ">=20.0.0" }`, and scripts `start` (`node src/index.js`), `dev` (`node --watch src/index.js`), and `test` (`node --test`).
- `src/config.js`: Reads and clamps environment settings: `HOST` (default `127.0.0.1`), `PORT` (default `3000`), `POLL_INTERVAL_MS` (default `2000`, clamped `1000` to `60000`), `HISTORY_SIZE` (default `300`, covering 10 minutes at 2s intervals), `MAX_SSE_CLIENTS` (default `50`), `AUTH_USERNAME`, `AUTH_PASSWORD`, `SESSION_SECRET` (random 32-byte fallback at startup if unset), `SESSION_TTL_MS` (fixed `3600000` for 1-hour session), `COOKIE_SECURE` (`false` by default, `true` under HTTPS), and threshold overrides.
- `src/collectors/cpu.js`: Pure parser for `/proc/stat` computing delta utilization across consecutive samples (avoiding a false `0%` or `NaN` on the first sample), combined with `os.loadavg()` and `os.cpus().length`. Falls back to `os.cpus()` timing deltas on non-Linux hosts.
- `src/collectors/memory.js`: Pure parser for `/proc/meminfo` computing `usedBytes = MemTotal - MemAvailable` and `SwapTotal - SwapFree`, with `os.totalmem()` and `os.freemem()` fallback on non-Linux hosts.
- `src/collectors/disks.js`: Parses `/proc/mounts`, excludes virtual/pseudo filesystems (`tmpfs`, `devtmpfs`, `proc`, `sysfs`, `cgroup`, `cgroup2`, `overlay`, `squashfs`, `tracefs`, `debugfs`, `pstore`, `securityfs`, `fusectl`, `configfs`, `mqueue`, `hugetlbfs`, `ramfs`, `autofs`, `nsfs`, `rpc_pipefs`, `efivarfs`, `devpts`, `bpf`), deduplicates bind mounts by block device path (preferring the shortest mount path such as `/`), and calls `fs.promises.statfs(mountPoint)` for `totalBytes`, `usedBytes`, `availableBytes`, and `usedPercent`, plus aggregate totals across all unique real disks.
- `src/collectors/network.js`: Pure parser for `/proc/net/dev` excluding loopback `lo`, calculating `rxBytesPerSec` and `txBytesPerSec` from byte deltas divided by elapsed seconds, clamping negative deltas on counter resets to `0`, and returning aggregate rates plus per-interface entries.
- `src/collectors/temperature.js`: Reads `/sys/class/thermal/thermal_zone*/temp` (and `type`) plus `/sys/class/hwmon/hwmon*/temp*_input` (and `name` / `temp*_label`), converts millidegrees C to degrees C, filters invalid sentinel readings, deduplicates sensors, selects the primary CPU/package sensor (`x86_pkg_temp`, `coretemp`, `k10temp`, `cpu-thermal`, `soc_thermal`, or highest valid sensor), and returns `{ available: false, primaryC: null, peakC: null, sensors: [], reason }` when no hardware sensors exist.
- `src/collectors/health.js`: Pure threshold evaluator returning per-metric status (`healthy`, `warning`, `critical`, or `unavailable`), overall host status, and active warning/critical reasons.
- `src/collectors/index.js`: Executes all collectors concurrently via `Promise.all` and builds a timestamped `MetricSample`.
- `src/store/ringBuffer.js`: Fixed-capacity circular buffer (`push`, `toArray`, `latest`, `size`).
- `src/server/auth.js`: Verifies credentials using `crypto.timingSafeEqual` on SHA-256 digests, signs and verifies stateless HMAC-SHA256 session cookies (`hp_session`) with a 1-hour (`3600s`) expiry, enforces an in-memory login failure rate limit (`10` attempts per minute per IP returning `429`), and parses/builds `Set-Cookie` headers (`HttpOnly; SameSite=Lax; Path=/; Max-Age=3600`).
- `src/server/sse.js`: Tracks active SSE connections, rejects requests over `MAX_SSE_CLIENTS` with HTTP `503`, emits `event: init` on connect and `event: sample` on each tick, writes `: keepalive\n\n` every 15s, and detaches listeners on `close` or `error`.
- `src/server/static.js`: Resolves requested files inside `public/` with a strict path-prefix check (`resolvedPath.startsWith(publicDir + path.sep)`) to block path traversal, sets MIME types (`.html`, `.css`, `.js`, `.svg`, `.json`), and sets `X-Content-Type-Options: nosniff`.
- `src/server/httpServer.js`: Routes public endpoints (`GET /login`, `POST /api/login`, `POST /api/logout`, `GET /api/health`, plus shared theme/login assets `/css/*`, `/js/theme-init.js`, `/js/login.js`) and authenticated routes (`GET /` redirecting `302` to `/login` when unauthenticated, `GET /api/snapshot` and `GET /api/stream` returning `401` when unauthenticated, plus dashboard JS modules); returns `405` for unsupported methods and `404` for unknown routes; sends strict security headers including `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'`.
- `src/index.js`: Boots configuration, ring buffer, non-overlapping async polling loop, and HTTP server; handles `SIGINT` and `SIGTERM` by closing SSE clients, clearing timers, and closing the HTTP server.

## 3. Data Flow

```mermaid
flowchart LR
  Proc["Linux /proc and /sys"] --> Collectors["Parallel Collectors"]
  Collectors --> Health["Health Evaluator"]
  Health --> Buffer["Ring Buffer (300 samples)"]
  Buffer --> Server["Node HTTP + SSE Server"]
  Server -->|"GET /api/snapshot and /api/stream"| Client["Browser State Store"]
  Client --> Cards["Metric Cards (Real-Time Values)"]
  Client --> Charts["Responsive Inline SVG Charts"]
```

## 4. API & SSE Contract

### `POST /api/login` (Public)

Request body (`application/json`, max 4 KB):

```json
{
  "username": "admin",
  "password": "your-password"
}
```

- `200 OK` with `Set-Cookie: hp_session=<token>; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600` and `{ "ok": true }`.
- `401 Unauthorized` with `{ "error": "Invalid username or password." }`.
- `429 Too Many Requests` when failed attempts exceed 10 per minute from the same IP.

### `POST /api/logout`

Clears `hp_session` (`Max-Age=0`) and returns `200 { "ok": true }`.

### `GET /api/health` (Public)

```json
{
  "status": "ok",
  "uptimeSec": 124,
  "clients": 2,
  "samplesBuffered": 62,
  "lastSampleAt": 1797493496000
}
```

### `GET /api/snapshot`

Returns initial state and buffered history for instant hydration or manual retry:

```json
{
  "host": {
    "hostname": "homelab-01",
    "platform": "linux",
    "release": "6.8.0-generic",
    "arch": "x64",
    "uptimeSec": 482910,
    "cpuCores": 4
  },
  "config": {
    "pollIntervalMs": 2000,
    "historySize": 300
  },
  "latest": {
    "timestamp": 1797493496000,
    "health": {
      "overall": "healthy",
      "reasons": [],
      "byMetric": {
        "cpu": "healthy",
        "memory": "healthy",
        "disks": "healthy",
        "network": "healthy",
        "temperature": "healthy"
      }
    },
    "cpu": {
      "usagePercent": 18.4,
      "loadAvg": [0.42, 0.39, 0.35],
      "cores": 4
    },
    "memory": {
      "totalBytes": 16777216000,
      "usedBytes": 6442450944,
      "availableBytes": 10334765056,
      "usedPercent": 38.4,
      "swapTotalBytes": 2147483648,
      "swapUsedBytes": 0
    },
    "disks": {
      "aggregate": {
        "totalBytes": 1000204886016,
        "usedBytes": 420086052126,
        "availableBytes": 580118833890,
        "usedPercent": 42.0
      },
      "items": [
        {
          "device": "/dev/nvme0n1p2",
          "mountPoint": "/",
          "fsType": "ext4",
          "totalBytes": 500107862016,
          "usedBytes": 210045302046,
          "availableBytes": 290062559970,
          "usedPercent": 42.0,
          "status": "healthy"
        }
      ]
    },
    "network": {
      "rxBytesPerSec": 1245184,
      "txBytesPerSec": 262144,
      "interfaces": [
        {
          "name": "eth0",
          "rxBytesPerSec": 1245184,
          "txBytesPerSec": 262144,
          "rxTotalBytes": 8592041200,
          "txTotalBytes": 1920412000
        }
      ]
    },
    "temperature": {
      "available": true,
      "primaryC": 46.5,
      "peakC": 48.0,
      "reason": null,
      "sensors": [
        {
          "id": "hwmon0/temp1",
          "label": "Package id 0",
          "celsius": 46.5
        }
      ]
    }
  },
  "history": [
    {
      "t": 1797493494000,
      "cpuPct": 17.9,
      "memPct": 38.4,
      "diskPct": 42.0,
      "netRxBps": 1102000,
      "netTxBps": 240100,
      "tempC": 46.2
    }
  ]
}
```

### `GET /api/stream` (`text/event-stream`)

- `event: init`: Payload matches `GET /api/snapshot`.
- `event: sample`: Payload `{ "latest": MetricSample, "point": HistoryPoint }`.
- Keepalive comment `: keepalive\n\n` every 15 seconds.

Keeping `HistoryPoint` compact ensures a full 300-sample `init` payload stays small (under 35 KB).

## 5. Frontend Architecture

- **State Store (`app.js`):** Holds `connectionState` (`connecting`, `live`, `paused`, `reconnecting`, `error`), `paused`, `theme`, `host`, `latest`, `history`, `expandedCards` (`Set` of metric IDs for phone mode), and `isPhoneViewport` (`window.matchMedia('(max-width: 639px)')`).
- **Theme Initialization (`theme-init.js`):** Loaded synchronously as a local first-party script in `<head>` (avoiding `'unsafe-inline'` in CSP) to set `data-theme` before first paint.
- **Pause / Resume Behavior:** Clicking Pause freezes visual updates and updates the stream status badge to `Paused` while keeping state clear. Clicking Resume fetches or applies live samples immediately.
- **Charts (`charts.js`):** Generates accessible inline `<svg role="img" aria-label="...">` time-series charts with fixed `viewBox`, reserved container height (preventing layout shift), explicit y-axis min/max labels, and pointer/touch inspection that reads out the exact timestamp and value without blocking scroll on touch devices.

## 6. Security, Edge Cases & Known Shortcuts

- **Security:** Binds `127.0.0.1` by default, rejects path traversal outside `public/`, caps concurrent SSE clients (`MAX_SSE_CLIENTS`), and enforces CSP without inline scripts.
- **Edge cases handled:** Non-overlapping async polling guard (prevents slow disk `statfs` calls from piling up), network counter wrap/reset clamped to `0`, first CPU/network tick baseline handled without bogus spikes, and absent hardware thermal sensors reported honestly.
- **Known shortcuts (`shortcut:`):**
  - `shortcut: 10-minute history lives in an in-memory ring buffer and resets on process restart; upgrade to SQLite or RRD storage if multi-day persistence is requested.`
  - `shortcut: collectors target Linux /proc and /sys with minimal os-module fallback on non-Linux dev hosts; add a dedicated cross-platform adapter only if macOS/Windows production targets are added.`
  - `shortcut: stateless HMAC-signed session cookie with 1-hour expiry and single-user env credentials; upgrade to a server-side session store if immediate per-token revocation or multi-user accounts are needed.`
