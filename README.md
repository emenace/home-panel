# home-panel

**Manage your home server in your own panel**

`home-panel` is a self-hosted server control and monitoring system split into two independent Node.js applications: a central **Dashboard App** (backed by built-in SQLite via `node:sqlite`, live SSE updates, and PM2 process management) and a lightweight cross-platform **Client App** (compatible with Linux, macOS, and Windows) that reports telemetry over HTTP(S).

## Repository Layout

```text
home-panel/
├── dashboard/              # App 1: Web dashboard, SQLite monitoring DB, HTTP API, SSE stream, PM2 config
├── client/                 # App 2: Cross-platform background agent (Linux, macOS, Windows)
├── AGENTS.md               # Engineering, security, UI/copy rules, and verification protocol
├── ARCHITECTURE.md         # System topology, SQLite schema, API contract, and cross-OS collectors
├── DESIGN.md               # Reference-matched visual tokens, WCAG AA pairs, and responsive layout spec
├── PLAN-SYSTEM.md          # Part-by-part roadmap, automated verification gates, and development log
├── PRD.md                  # Product requirements, metric scope, controls, and v1 boundaries
└── README.md               # Project overview and quickstart
```

## Quickstart

### 1. Dashboard App (`dashboard/`)

Requires Node.js `>= 22.13` (for built-in `node:sqlite`) and `pm2` for managed background execution:

```bash
cd dashboard
cp .env.example .env
# Edit .env and set AUTH_USERNAME, AUTH_PASSWORD, and SESSION_SECRET (>= 32 chars)
npm test
pm2 start ecosystem.config.cjs
```

Open `http://127.0.0.1:3000` in a browser, sign in, and click `+ ADD SERVER` to create a server entry and copy its one-time agent token.

### 2. Client App (`client/`)

Requires Node.js `>= 20` on the target Linux, macOS, or Windows machine:

```bash
cd client
cp .env.example .env
# Set DASHBOARD_URL, SERVER_ID, and AGENT_TOKEN from the dashboard
npm test
npm run once   # Send a single telemetry check
npm start      # Run continuous background telemetry loop
```

### 3. Background Services & Node SEA Packaging (`client/services/`)

- **PM2 (Linux/macOS/Windows):** `pm2 start client/services/ecosystem.config.cjs`
- **Linux (`systemd`):** Copy `client/services/home-panel-client.service` to `/etc/systemd/system/`, edit paths, and run `systemctl enable --now home-panel-client`.
- **macOS (`launchd`):** Copy `client/services/com.homepanel.client.plist` to `~/Library/LaunchAgents/` and load with `launchctl load`.
- **Windows (Task Scheduler):** Run `powershell -ExecutionPolicy Bypass -File client\services\install-windows-task.ps1` as Administrator.
- **Single Executable (Node SEA):** `cd client && mkdir -p dist && node --experimental-sea-config sea-config.json` generates the SEA blob for `client/src/index.js`.

## Documentation Index

- [PRD.md](./PRD.md): Product scope, server profile & resource views, HTOP process view, and safe dry-run controls.
- [ARCHITECTURE.md](./ARCHITECTURE.md): Two-app architecture, `node:sqlite` schema, HTTP/SSE contracts, and Linux/macOS/Windows collectors.
- [DESIGN.md](./DESIGN.md): Visual tokens, verified WCAG AA contrast ratios, three-state responsive layout, and UI copy rules.
- [AGENTS.md](./AGENTS.md): Mandatory read order, engineering discipline, security boundaries, and delivery gates.
- [PLAN-SYSTEM.md](./PLAN-SYSTEM.md): Part-by-part plan, automated verification gates, and chronological log.

## Status

- **Current Status:** v1 Complete (Parts 0-5 Auto-Verified).
