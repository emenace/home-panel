# Product Requirements Document (PRD): home-panel

**Product Name:** `home-panel`
**Tagline:** `Manage your home server in your own panel`
**Version:** v1 Specification (Part 0)

## 1. Product Goal & Problem Statement

Homelab and self-hosted web app operators manage multiple machines across Linux, macOS, and Windows. Checking CPU, memory, bandwidth, monthly traffic, disk capacity, CPU temperature, and running processes across separate SSH sessions or disparate tools creates friction.

`home-panel` provides a single, self-hosted monitoring database and control panel split into two separate applications in dedicated directories:

1. **Dashboard App (`dashboard/`):** A Node.js web server and SQLite monitoring database designed to run under `pm2`, serving a multi-server control UI matched to the owner's reference layout.
2. **Client App (`client/`):** A lightweight, cross-platform Node.js background agent that runs on Linux, macOS, and Windows, collects host telemetry, and pushes updates to the Dashboard App API.

## 2. Confirmed Product & Technical Decisions

1. **UI Discipline (`antislop` DURING mode):** Apply all UI, accessibility, copywriting, responsive layout, and code-comment hygiene rules while building (`DURING`). Never use em dashes (U+2014), decorative emojis, invented metrics, or non-functional placeholder panels.
2. **Client App Tech Stack:** **Node.js** (matching the Dashboard App runtime, works directly on Node `>= 20` / host `v26.15.0`, supports background OS services and Node SEA single-binary packaging).
3. **Reference Screenshot Scope:** Keep the exact visual hierarchy, grid lines, and color profile from the owner's reference screenshot while shipping only real working `home-panel` views:
   - Left Rail: `Servers` (with `+` shortcut), `Alerts`, `Settings`, plus an honest signed-in operator footer (no fabricated persona).
   - Server List Column: `Active servers <N>`, `Shutdown servers <N>`, and `+ ADD SERVER` CTA.
   - Detail Tabs: `Overview`, `Processes <N>` (HTOP-style view), `Storage & Sensors`, plus per-server Settings gear button.
   - Overview Bottom Panel: Live `Docker containers` (`All | Active | Shutdown` filter) when Docker is detected on the host, or an honest unavailable state / storage summary when Docker is absent.
4. **Stop & Restart Controls:** **Safe dry-run mode only in v1.** Triggering `STOP` or `RESTART` confirms with the operator, queues a command in SQLite, delivers it to the Client App on its next heartbeat, writes a local audit entry on the client, and acknowledges completion back to the Dashboard audit log without shutting down or rebooting the host OS.

## 3. Functional Requirements: App 1 (`dashboard/`)

### 3.1 Authentication & Access Control
- Operator login page (`/login`) gated by username/password (`AUTH_USERNAME`, `AUTH_PASSWORD`) issuing a 1-hour `HttpOnly` HMAC-SHA256 signed session cookie (`hp_session`).
- Unauthenticated browser requests redirect to `/login`; unauthenticated `/api/*` requests (except `/api/health`, `/api/auth/login`, and token-authenticated `/api/agent/*`) return `401`.
- Authenticated operator info (`GET /api/auth/me`) populates the sidebar footer honestly with a working `Logout` action.

### 3.2 Multi-Server Onboarding & Lifecycle
- Clicking `+ ADD SERVER` (in the server list footer or rail `+` shortcut) opens a modal to register a server with:
  - Server display name (required)
  - Optional monthly traffic quota in GB/TB (defaults to global setting)
  - Optional tags/notes
- Submitting generates a cryptographically random `agentToken`, stores only its SHA-256 hash in SQLite, and displays the raw token **once** with a copyable client `.env` / CLI setup snippet.
- Servers transition cleanly across states:
  - `pending`: Created in dashboard, awaiting first client telemetry.
  - `active`: Telemetry received within `offline_timeout_sec` (listed under `Active servers <N>`).
  - `shutdown`: No heartbeat received beyond `offline_timeout_sec`, or dry-run `stop` acknowledged (listed under `Shutdown servers <N>`).
- Operators can edit server metadata, rotate an agent token, or delete a server from the `Info` card overflow menu (`⋮`) or per-server Settings gear modal.

### 3.3 `Overview` Tab (Reference-Matched Workspace)
- **Info Card:** Displays live server profile reported by the Client App:
  - `OS` (distro/version and platform)
  - `CPU` (core count and model summary)
  - `Memory` (total RAM capacity)
  - `Storage` (aggregate root/mounted capacity)
  - `IP` (primary non-loopback IPv4/IPv6 address)
  - `Temp` (CPU package temperature in C, or explicit unavailable cause)
  - `Uptime` (formatted host uptime)
  - Action bar: `STOP` button, `RESTART` button, and overflow `⋮` menu button.
- **CPU usage Card:** Stepped area/line chart over the recent telemetry window with current percentage and min/baseline scale readouts.
- **RAM usage Card:** Stepped area/line chart showing `used / total` capacity in the header alongside percentage readouts.
- **Bandwidth Card:** Mirrored download (above axis) and upload (below axis) line/area chart with live `Mbps` / `Kbps` readouts.
- **Traffic usage Card:** Circular arc ring gauge showing percentage of monthly quota consumed (`used / quota`). When no quota is configured, displays cumulative monthly transfer without a fabricated percentage.
- **Docker containers Card:** Filterable (`All | Active | Shutdown`) list showing container name, short ID/PID, CPU %, and RAM % progress bars when Docker is available on the target host. When Docker is not installed or socket access is denied, renders an explicit unavailable message naming the cause.

### 3.4 `Processes <N>` Tab (HTOP View)
- Summary header showing total tasks, running tasks, CPU usage bar, RAM usage bar, and 1m / 5m / 15m load averages (or honest `N/A` on Windows where POSIX load average does not exist).
- Interactive table with columns: `PID`, `USER`, `STATE`, `CPU%`, `MEM%`, `RSS`, `COMMAND`.
- Client-side sorting by any column header, live text filter by process name/PID/user, and `Pause` / `Resume` live refresh toggle.

### 3.5 `Storage & Sensors` Tab
- **Mounted Storage Table/List:** Mountpoint or drive letter (`/` on Linux/macOS, `C:\` on Windows), filesystem type, used / total capacity, percentage bar, and warning highlight when usage exceeds threshold.
- **Thermal Sensors List:** Sensor label and current temperature in C. When a host or VM exposes no hardware thermal sensors, displays the explicit cause instead of `0 C`.

### 3.6 `Alerts` & `Settings` Views
- **Alerts View (`Alerts` rail item with unread badge):** Lists active and historical threshold/offline alerts (CPU high, RAM high, Disk high, Temp high, Server offline) with severity, server name, timestamp, and `Acknowledge` button.
- **Settings View (`Settings` rail item):** Allows editing and persisting global monitoring defaults in SQLite (`offline_timeout_sec`, `retention_hours`, `cpu_warn_pct`, `ram_warn_pct`, `disk_warn_pct`, `temp_warn_c`, `default_traffic_quota_gb`).

## 4. Functional Requirements: App 2 (`client/`)

- **Zero-Inbound Cross-Platform Agent:** Runs on Linux, macOS, and Windows without opening any listening firewall ports; communicates strictly outbound via HTTP/HTTPS to `DASHBOARD_URL`.
- **Authentication:** Sends `Authorization: Bearer <AGENT_TOKEN>` and `X-Server-Id: <SERVER_ID>` on every request.
- **System Collectors:**
  - OS & Hardware Profile (`hostname`, `osName`, `arch`, `cpuModel`, `cpuCores`, `ramTotalBytes`, `storageTotalBytes`, `primaryIp`, `uptimeSec`).
  - Live CPU usage %, RAM used/total bytes, CPU temperature C (or `null` + `tempReason`), mounted disks array, interface bandwidth (`rxBps`, `txBps`), and persistent monthly cumulative traffic bytes (`trafficMonthKey`, `rxMonthBytes`, `txMonthBytes`) stored locally so agent restarts do not reset monthly totals.
  - Process list snapshot (`pid`, `user`, `state`, `cpuPct`, `memPct`, `rssBytes`, `command`) on a 4-5 second cadence.
  - Optional Docker container status/CPU/RAM probe when Docker is present locally.
- **Background Execution & Packaging:**
  - Configurable polling intervals and offline queue/backoff retry when the dashboard is temporarily unreachable.
  - Service definitions/install helpers for `systemd` (Linux), `launchd` (macOS), Task Scheduler / Windows Service wrapper (Windows), PM2, plus Node Single Executable Application (SEA) build configuration.
- **Safe Dry-Run Command Execution:**
  - Polls pending commands returned inside `POST /api/agent/telemetry` responses.
  - Validates command (`stop` or `restart`), appends a timestamped dry-run entry to `client/data/command-audit.log`, and posts completion status to `POST /api/agent/commands/:commandId/ack`.

## 5. Non-Functional Requirements

- **Honesty & Data Integrity (`antislop` R-17, R-38):** Never display synthetic series, `0 C` fallback temperatures, or fabricated server metrics. Missing sensors or offline hosts render explicit states.
- **Accessibility & Contrast (`antislop` R-25, R-32, R-39):** All text pairs meet WCAG AA (`>= 4.5:1` normal, `>= 3.0:1` large/non-text). Native `<button>` and `<a href>` semantics, full keyboard navigation, and `>= 44x44px` phone touch targets.
- **Responsive Design:** Three-state layout across Desktop (`>= 1120px`), Tablet (`768px` to `1119px`), and Phone (`< 768px`) with zero horizontal overflow and clean `200%` zoom.
- **Security:** `dashboard/` binds `127.0.0.1` by default, serves strict CSP (`script-src 'self'`), signs cookies with `timingSafeEqual`, hashes agent tokens at rest, and caps SSE connections and JSON payloads.

## 6. v1 Non-Goals (Explicitly Out of Scope)

- Real destructive OS `shutdown` / `reboot` execution on remote hosts (dry-run audit only in v1).
- Billing, invoicing, backup orchestration, or firewall rule editing (`Finances`, `Backups`, `Firewall` from the generic reference mockup).
- Multi-tenant RBAC or OAuth/SSO providers (single operator credential in v1).
- Remote interactive shell / SSH terminal inside the browser.

