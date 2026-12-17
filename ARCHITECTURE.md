# System Architecture: home-panel

## 1. High-Level Topology

`home-panel` separates telemetry collection from central storage and visualization using two independent applications under one repository. Client agents push metrics outbound to the Dashboard App over HTTP(S), so monitored machines behind NAT or home routers do not need open inbound ports.

```mermaid
flowchart LR
  subgraph Agents["Client Apps (client/)"]
    L["Linux Agent (systemd / PM2)"]
    M["macOS Agent (launchd / PM2)"]
    W["Windows Agent (Service / Task)"]
  end

  subgraph Dash["Dashboard App (dashboard/ on PM2)"]
    API["HTTP API + Auth & Bearer Guard"]
    DB["node:sqlite (WAL Monitoring DB)"]
    EVAL["Alert & Offline Evaluator"]
    SSE["SSE Live Stream Hub"]
    UI["Static Web UI (HTML/CSS/Vanilla JS)"]
  end

  B["Operator Browser (Desktop / Tablet / Phone)"]

  L -->|"POST /api/agent/telemetry (Bearer)"| API
  M -->|"POST /api/agent/telemetry (Bearer)"| API
  W -->|"POST /api/agent/telemetry (Bearer)"| API
  API --> DB
  API --> EVAL
  EVAL --> DB
  API -->|"Broadcast deltas & alerts"| SSE
  SSE -->|"GET /api/stream"| B
  B -->|"Cookie Auth + REST + Static"| UI
  UI --> API
```

## 2. Repository Directory Structure

```text
home-panel/
├── dashboard/
│   ├── package.json              # Zero-runtime-dependency Node >= 22.13 app
│   ├── ecosystem.config.cjs      # PM2 single-instance fork config + env wiring
│   ├── .env.example              # HOST, PORT, AUTH_*, SESSION_SECRET, DB_PATH
│   ├── data/                     # SQLite database files (gitignored)
│   ├── src/
│   │   ├── index.js              # Bootstraps SQLite, evaluators, HTTP server, graceful shutdown
│   │   ├── config.js             # Validated env config parser
│   │   ├── db/
│   │   │   ├── database.js       # node:sqlite DatabaseSync connection, PRAGMA WAL, migrations
│   │   │   └── repository.js     # Prepared queries for servers, samples, processes, commands, alerts, settings
│   │   ├── server/
│   │   │   ├── httpServer.js     # Router, JSON body parser with size limits, error mapping
│   │   │   ├── auth.js           # Operator HMAC cookie (hp_session) + Agent SHA-256 Bearer verification
│   │   │   ├── sse.js            # Bounded SSE client hub (MAX_SSE_CLIENTS) + keepalive heartbeats
│   │   │   ├── static.js         # Safe path-prefixed static asset server + CSP headers
│   │   │   └── evaluator.js      # Threshold alert checks, offline sweep, retention pruning
│   │   └── routes/
│   │       ├── authRoutes.js     # Login, logout, current operator session
│   │       ├── agentRoutes.js    # Register, telemetry ingest, command ack
│   │       └── apiRoutes.js      # Servers CRUD, processes, dry-run commands, alerts, settings
│   ├── public/
│   │   ├── index.html            # Authenticated dashboard shell
│   │   ├── login.html            # Operator login page
│   │   ├── css/
│   │   │   ├── tokens.css        # DESIGN.md custom properties
│   │   │   └── styles.css        # 3-state responsive layout, components, print/a11y rules
│   │   └── js/
│   │       ├── api.js            # Fetch wrapper + SSE client with reconnect backoff
│   │       ├── charts.js         # Pure inline SVG generators (stepped area, mirrored bandwidth, ring gauge)
│   │       ├── render.js         # DOM renderers for server list, Overview, Processes, Storage/Sensors, Alerts, Settings
│   │       └── app.js            # Client state store, modal focus traps, keyboard shortcuts
│   └── test/                     # node:test suites for DB, auth, routes, evaluator, charts
├── client/
│   ├── package.json              # Zero-runtime-dependency Node >= 20 app
│   ├── .env.example              # DASHBOARD_URL, SERVER_ID, AGENT_TOKEN, POLL_MS
│   ├── sea-config.json           # Node Single Executable Application (SEA) packaging config
│   ├── data/                     # Persistent traffic counter + dry-run command-audit.log (gitignored)
│   ├── services/
│   │   ├── home-panel-client.service      # Linux systemd unit template
│   │   ├── com.homepanel.client.plist     # macOS launchd plist template
│   │   ├── install-windows-task.ps1       # Windows Scheduled Task / background runner script
│   │   └── ecosystem.config.cjs           # Cross-OS PM2 background config
│   ├── src/
│   │   ├── index.js              # Main loop, fast/medium/slow tick scheduler, backoff sender
│   │   ├── config.js             # Env + CLI arg config parser
│   │   ├── transport.js          # Built-in fetch client with Bearer headers and timeouts
│   │   ├── stateStore.js         # Local JSON state for monthly cumulative traffic bytes
│   │   ├── commands.js           # Safe dry-run handler for stop/restart + audit log writer
│   │   └── collectors/
│   │       ├── index.js          # Orchestrates OS-specific adapters + capability detection
│   │       ├── common.js         # Shared OS profile, CPU delta math, memory, uptime helpers
│   │       ├── linux.js          # /proc & /sys readers (CPU, temp, disks, net, /proc/<pid> HTOP)
│   │       ├── darwin.js         # macOS vm_stat, df, netstat, ps, sysctl/thermal adapters
│   │       ├── win32.js          # Windows statfs/wmic/PowerShell CIM & Get-Process adapters
│   │       └── docker.js         # Optional Docker Engine API probe (unix socket or named pipe)
│   └── test/                     # node:test suites with fixture parsers for Linux, macOS, Windows
├── AGENTS.md
├── ARCHITECTURE.md
├── DESIGN.md
├── PLAN-SYSTEM.md
├── PRD.md
└── README.md
```

## 3. Dashboard App (`dashboard/`) Architecture

### 3.1 Runtime & PM2 Configuration
- **Node.js Built-ins Only:** Uses `node:http`, `node:sqlite`, `node:crypto`, `node:fs/promises`, `node:path`, and `node:test`. No Express, no external ORM, no chart libraries, and no frontend build step.
- **PM2 (`ecosystem.config.cjs`):** Runs `instances: 1` and `exec_mode: 'fork'`. Keeping a single Node worker ensures `node:sqlite` writes stay serialized in-process without multi-process lock contention and every browser SSE client shares one in-memory broadcast hub.

### 3.2 SQLite Schema (`node:sqlite` WAL Mode)

On startup, `database.js` enables `PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;`, and `PRAGMA busy_timeout = 5000;` before applying idempotent schema DDL:

- **`servers`**:
  - `id TEXT PRIMARY KEY` (UUID or slug-safe ID)
  - `name TEXT NOT NULL`
  - `token_hash TEXT NOT NULL` (hex SHA-256 of raw `agentToken`)
  - `status TEXT NOT NULL DEFAULT 'pending'` (`'pending' | 'active' | 'shutdown'`)
  - `traffic_quota_gb REAL` (nullable; falls back to global setting)
  - `os_name TEXT`, `arch TEXT`, `cpu_model TEXT`, `cpu_cores INTEGER`, `ram_total_bytes INTEGER`, `storage_total_bytes INTEGER`, `primary_ip TEXT`, `agent_version TEXT`
  - `uptime_sec INTEGER`, `last_seen_at INTEGER` (epoch ms), `created_at INTEGER NOT NULL`, `updated_at INTEGER NOT NULL`
- **`telemetry_samples`**:
  - `id INTEGER PRIMARY KEY AUTOINCREMENT`
  - `server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE`
  - `ts INTEGER NOT NULL` (epoch ms)
  - `cpu_pct REAL`, `ram_used_bytes INTEGER`, `ram_total_bytes INTEGER`, `temp_c REAL`, `temp_reason TEXT`
  - `rx_bps REAL`, `tx_bps REAL`, `rx_month_bytes INTEGER`, `tx_month_bytes INTEGER`, `month_key TEXT`
  - `load_1m REAL`, `load_5m REAL`, `load_15m REAL`
  - `disks_json TEXT`, `sensors_json TEXT`, `docker_json TEXT`
  - Index: `idx_samples_server_ts ON telemetry_samples(server_id, ts DESC)`
- **`process_snapshots`** (latest snapshot per server, upserted via `ON CONFLICT(server_id) DO UPDATE`):
  - `server_id TEXT PRIMARY KEY REFERENCES servers(id) ON DELETE CASCADE`
  - `ts INTEGER NOT NULL`, `total_count INTEGER NOT NULL`, `running_count INTEGER NOT NULL`, `processes_json TEXT NOT NULL`
- **`commands`**:
  - `id TEXT PRIMARY KEY`
  - `server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE`
  - `action TEXT NOT NULL` (`'stop' | 'restart'`)
  - `mode TEXT NOT NULL DEFAULT 'dry-run'`
  - `status TEXT NOT NULL DEFAULT 'queued'` (`'queued' | 'dispatched' | 'acknowledged' | 'failed'`)
  - `requested_by TEXT NOT NULL`, `created_at INTEGER NOT NULL`, `acked_at INTEGER`, `result_message TEXT`
- **`alerts`**:
  - `id INTEGER PRIMARY KEY AUTOINCREMENT`
  - `server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE`
  - `rule_key TEXT NOT NULL` (`'cpu_high' | 'ram_high' | 'disk_high' | 'temp_high' | 'server_offline'`)
  - `severity TEXT NOT NULL` (`'warning' | 'critical'`)
  - `message TEXT NOT NULL`, `metric_value REAL`, `threshold_value REAL`
  - `created_at INTEGER NOT NULL`, `acknowledged_at INTEGER`
  - Index: `idx_alerts_open ON alerts(acknowledged_at, created_at DESC)`
- **`settings`**:
  - `key TEXT PRIMARY KEY`, `value TEXT NOT NULL`, `updated_at INTEGER NOT NULL`
  - Seeded defaults: `offline_timeout_sec=15`, `retention_hours=24`, `cpu_warn_pct=85`, `ram_warn_pct=90`, `disk_warn_pct=90`, `temp_warn_c=80`, `default_traffic_quota_gb=1000`.

### 3.3 HTTP & SSE API Contract

#### Public & Operator Auth Routes
- `GET /api/health` -> `200 { ok: true, uptimeSec, dbOk: true, sseClients }`
- `POST /api/auth/login` -> `{ username, password }` -> sets `hp_session` cookie, `200 { ok: true, username }`
- `POST /api/auth/logout` -> clears `hp_session` cookie, `200 { ok: true }`
- `GET /api/auth/me` (cookie required) -> `200 { username }`

#### Dashboard UI Routes (Cookie Required)
- `GET /api/servers` -> Lists all servers split into active/shutdown counts, latest sample summary, and unread alert count.
- `POST /api/servers` -> Creates server `{ name, trafficQuotaGb? }`, returns `{ server, agentToken }` (raw token returned once).
- `GET /api/servers/:id?windowSec=600` -> Server profile, latest sample, time-series history for charts, recent commands, and alerts for this server.
- `PATCH /api/servers/:id` -> Updates `name`, `trafficQuotaGb`, or `rotateToken: true` (returns new one-time `agentToken`).
- `DELETE /api/servers/:id` -> Deletes server and cascades its telemetry/processes/commands/alerts.
- `GET /api/servers/:id/processes` -> Latest HTOP process snapshot (`totalCount`, `runningCount`, `processes[]`).
- `POST /api/servers/:id/commands` -> `{ action: 'stop' | 'restart' }` -> inserts `queued` `dry-run` command, returns `201 { command }`.
- `GET /api/alerts?status=all|open` -> Lists alerts newest-first.
- `POST /api/alerts/:id/ack` -> Marks alert acknowledged.
- `GET /api/settings` / `PATCH /api/settings` -> Reads or updates global thresholds and retention settings.
- `GET /api/stream` -> Server-Sent Events stream emitting `snapshot`, `telemetry`, `server-status`, `command-update`, and `alert` events, capped at `MAX_SSE_CLIENTS` (default `50`).

#### Client Agent Routes (Bearer Token Required)
- `POST /api/agent/register` -> Upserts static hardware/OS profile (`osName`, `arch`, `cpuModel`, `cpuCores`, `ramTotalBytes`, `storageTotalBytes`, `primaryIp`, `agentVersion`) and marks server `active`.
- `POST /api/agent/telemetry` -> Validates payload bounds, inserts `telemetry_samples` row, optionally upserts `process_snapshots`, evaluates threshold alerts, marks server `active`, broadcasts SSE update, and returns `{ ok: true, pendingCommands: [...] }` (transitioning returned commands from `queued` to `dispatched`).
- `POST /api/agent/commands/:commandId/ack` -> `{ status: 'acknowledged' | 'failed', message }` -> updates command row and broadcasts `command-update` via SSE.

### 3.4 Security & Trust Boundaries
- **Default Loopback Bind:** `HOST` defaults to `127.0.0.1`. Putting `home-panel` on a LAN or public domain should either configure `HOST=0.0.0.0` explicitly behind TLS/reverse proxy or set `COOKIE_SECURE=true`.
- **Session Cookie (`hp_session`):** `HttpOnly; SameSite=Lax; Path=/`, 1-hour expiry, HMAC-SHA256 signed with `SESSION_SECRET` (minimum 32 bytes; random ephemeral secret generated on boot if unset, with startup warning). Signature verification uses `crypto.timingSafeEqual`.
- **Per-Server Agent Tokens:** Generated via `crypto.randomBytes(32).toString('base64url')`, stored only as SHA-256 hex digest in `servers.token_hash`, compared with `crypto.timingSafeEqual`.
- **Static & CSP Hardening:** `static.js` resolves paths against `public/` and verifies `resolved.startsWith(publicDir + path.sep)`. Responses include `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'` and `X-Content-Type-Options: nosniff`.
- **Request Limits:** JSON body parser enforces `<= 512 KB` for telemetry/process payloads and `<= 32 KB` for control endpoints.

## 4. Client App (`client/`) Architecture

### 4.1 Cross-OS Collector Matrix

Every collector returns normalized numbers or explicit `null` + reason string when unavailable on the host OS:

| Metric | Linux | macOS (`darwin`) | Windows (`win32`) |
|---|---|---|---|
| **OS & Hardware Profile** | `os.platform()`, `/etc/os-release`, `os.cpus()`, `os.totalmem()`, `os.networkInterfaces()` | `os.platform()`, `sw_vers -productVersion`, `os.cpus()`, `os.totalmem()` | `os.platform()`, `os.release()`, `os.cpus()`, `os.totalmem()`, `os.networkInterfaces()` |
| **CPU Usage %** | Pure `/proc/stat` idle/total delta (zero child process) | `os.cpus()` tick delta across intervals | `os.cpus()` tick delta across intervals |
| **RAM Used / Total** | Pure `/proc/meminfo` (`MemTotal - MemAvailable`) | `vm_stat` page counts + `os.totalmem()` (fallback `os.freemem()`) | `os.totalmem() - os.freemem()` |
| **CPU Temperature** | `/sys/class/thermal/thermal_zone*/temp` and `/sys/class/hwmon/hwmon*/temp*_input`; `null` + reason if missing | `osx-cpu-temp` / `ioreg` thermal probe if readable; otherwise `null` + explicit macOS sandboxing reason | WMI `MSAcpi_ThermalZoneTemperature` via PowerShell if permitted; otherwise `null` + explicit reason |
| **Mounted Disks** | `/proc/mounts` + `fs.promises.statfs` (skipping virtual/pseudo FS) | `df -kP` parsed into mountpoints + capacities | PowerShell `Get-PSDrive -PSProvider FileSystem` / `wmic logicaldisk` |
| **Bandwidth & Traffic** | `/proc/net/dev` byte deltas + persisted `client/data/traffic-state.json` | `netstat -ibn` byte deltas + persisted `client/data/traffic-state.json` | `netstat -e` / PowerShell `Get-NetAdapterStatistics` deltas + persisted `client/data/traffic-state.json` |
| **Processes (HTOP)** | Pure `/proc/<pid>/stat`, `/proc/<pid>/cmdline`, `/proc/stat` delta (zero shell) | `ps -axo pid,user,state,%cpu,%mem,rss,comm` | PowerShell `Get-Process` JSON projection (CPU time delta, WorkingSet64, ProcessName) |
| **Docker Containers (Optional)** | Unix socket `/var/run/docker.sock` HTTP-over-socket `/containers/json?all=1` + `/stats?stream=false` | Unix socket `/var/run/docker.sock` (or `~/.docker/run/docker.sock`) | Named pipe `\\.\pipe\docker_engine` HTTP-over-pipe |

### 4.2 Cadence, Backoff & Resilience
- **Fast Tick (default `2000ms`):** CPU, RAM, Bandwidth, Traffic delta.
- **Medium Tick (default `4000ms`):** Top processes snapshot (capped at top 150 by CPU/RSS to keep payloads compact).
- **Slow Tick (default `15000ms`):** Disks, Thermal sensors, Docker containers.
- **Retry & Backoff:** Failed telemetry POSTs trigger exponential backoff (`2s -> 4s -> 8s -> max 30s`) while continuing local traffic byte accumulation so monthly totals stay accurate across transient network blips.

### 4.3 Background Services & Single-Binary Packaging
- **Linux:** `systemd` unit (`Restart=always`, `RestartSec=5`) or `pm2`.
- **macOS:** `launchd` LaunchAgent / LaunchDaemon `.plist` (`KeepAlive: true`, `RunAtLoad: true`).
- **Windows:** PowerShell installer creating a background Scheduled Task (`AtStartup`) or `pm2` daemon.
- **Node SEA (`sea-config.json`):** Bundles `client/src/index.js` into a standalone executable for hosts without Node installed.

## 5. Intentional v1 Shortcuts

- `shortcut: single-operator AUTH_USERNAME/AUTH_PASSWORD from env rather than a users table, upgrade when multi-user RBAC is needed`
- `shortcut: PM2 runs dashboard in single-instance fork mode so SQLite writes and SSE fan-out stay in one process, upgrade to Redis pub/sub + Postgres if horizontal scaling is ever required`
- `shortcut: Stop and Restart commands execute in safe dry-run audit mode only, upgrade with an explicit opt-in OS power flag after RBAC and 2FA are added`
- `shortcut: Client process list caps at top 150 processes per snapshot to keep SQLite and SSE payloads small, upgrade with pagination if full kernel-thread inspection is requested`

