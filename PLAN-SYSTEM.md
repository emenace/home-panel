# Development Plan & Tracking System: home-panel

This document defines every development part for `home-panel`, tracks task completion, records architectural decisions, and provides step-by-step **Manual Verification Checklists** so the owner can verify each part independently before moving forward.

## Part Status Overview

| Part | Name | Status | Automated Gate | Owner Manual Check |
|---|---|---|---|---|
| **Part 0** | Workspace Reset & System Specifications | Complete (Awaiting Review) | Clean folder + zero em-dash/link check | Pending owner sign-off & `DESIGN.md` approval |
| **Part 1** | Dashboard Core, SQLite DB, Auth & Agent API | Pending | `node --test` (DB, auth, agent ingest, SSE) | Pending |
| **Part 2** | Cross-Platform Client App (`Linux`/`macOS`/`Windows`) | Pending | `node --test` (cross-OS fixtures, stateStore, dry-run) | Pending |
| **Part 3** | Dashboard UI Shell, Reference Overview & Dry-Run Controls | Pending | Live server + click-through & contrast audit | Pending |
| **Part 4** | HTOP Processes, Storage & Sensors, Alerts & Settings UI | Pending | Live server + full R-35 responsive/zoom/a11y gate | Pending |
| **Part 5** | PM2 Config, Client Service/SEA Packaging & E2E Sign-off | Pending | Full `dashboard/` + `client/` + PM2 live verification | Pending |

---

## Part 0: Workspace Reset & System Specifications

**Status:** `Complete (Awaiting Owner Review)`
**Objective:** Remove all legacy v0 files (preserving `.git` and overwriting `README.md`) and establish complete specifications for the two-app `home-panel` system (`dashboard/` + `client/`).

### Deliverables
- `.gitignore`
- `README.md`
- `PRD.md`
- `ARCHITECTURE.md`
- `DESIGN.md`
- `AGENTS.md`
- `PLAN-SYSTEM.md`

### Task Checklist
- [x] Delete previous v0 code/docs while preserving `.git` history.
- [x] Write fresh `.gitignore` and `README.md` with `home-panel` identity and tagline.
- [x] Write `PRD.md` covering Dashboard App (`dashboard/`) and Cross-Platform Client App (`client/`).
- [x] Write `ARCHITECTURE.md` covering `node:sqlite` schema, PM2 config, HTTP/SSE API, and Linux/macOS/Windows collector matrix.
- [x] Write `DESIGN.md` matching the reference screenshot palette and layout with verified WCAG AA contrast ratios.
- [x] Write `AGENTS.md` and `PLAN-SYSTEM.md`.

### Owner Manual Verification Checklist (Part 0)
1. Confirm directory contents show only `.git`, `.gitignore`, and the 6 markdown docs (`README.md`, `PRD.md`, `ARCHITECTURE.md`, `DESIGN.md`, `AGENTS.md`, `PLAN-SYSTEM.md`).
2. Review [DESIGN.md](./DESIGN.md) palette, typography, layout, and replacement of mock tabs (`Finances`, `Backups`, `Firewall`) with real `home-panel` views, and confirm approval for Part 3 UI work.
3. Confirm [PRD.md](./PRD.md) and [ARCHITECTURE.md](./ARCHITECTURE.md) match your expectations for safe dry-run `STOP`/`RESTART`, HTOP `Processes`, and Node.js Client App design before authorizing Part 1.

---

## Part 1: Dashboard Core, SQLite DB, Auth & Agent API (`dashboard/`)

**Status:** `Pending`
**Objective:** Build the `dashboard/` Node.js backend, `node:sqlite` WAL monitoring database, session/token authentication, telemetry ingestion, alert evaluator, and SSE stream hub.

### Planned Deliverables
- `dashboard/package.json`, `dashboard/.env.example`, `dashboard/ecosystem.config.cjs`
- `dashboard/src/config.js`, `dashboard/src/index.js`
- `dashboard/src/db/database.js`, `dashboard/src/db/repository.js`
- `dashboard/src/server/auth.js`, `dashboard/src/server/httpServer.js`, `dashboard/src/server/sse.js`, `dashboard/src/server/static.js`, `dashboard/src/server/evaluator.js`
- `dashboard/src/routes/authRoutes.js`, `dashboard/src/routes/agentRoutes.js`, `dashboard/src/routes/apiRoutes.js`
- `dashboard/test/*.test.js`

### Task Checklist
- [ ] Initialize `dashboard/package.json`, `.env.example`, and `ecosystem.config.cjs` (PM2 single-instance fork mode).
- [ ] Implement `database.js` (`node:sqlite` WAL mode, foreign keys, schema creation) and `repository.js`.
- [ ] Implement `auth.js` (`hp_session` HMAC cookie + SHA-256 hashed Bearer `agentToken` verification).
- [ ] Implement `httpServer.js`, `static.js` (strict `public/` prefix check + CSP), and `sse.js` (bounded client cap + cleanup).
- [ ] Implement `authRoutes.js`, `apiRoutes.js` (servers CRUD, processes, dry-run commands, alerts, settings), and `agentRoutes.js` (`register`, `telemetry`, `commands/:id/ack`).
- [ ] Implement `evaluator.js` (threshold alerts, offline server sweep, retention pruning).
- [ ] Write and run `node --test` unit and integration tests for DB, auth, routes, evaluator, and SSE.

### Owner Manual Verification Checklist (Part 1)
1. Start `dashboard/` locally (`cd dashboard && npm start`) and run `curl -s http://127.0.0.1:3000/api/health`.
2. Log in via `POST /api/auth/login`, create a test server via `POST /api/servers`, and confirm a one-time `agentToken` is returned.
3. Post a mock telemetry payload to `POST /api/agent/telemetry` with the Bearer token, verify SQLite stores it, and confirm `GET /api/servers` shows the server as `active`.

---

## Part 2: Cross-Platform Client App (`client/`)

**Status:** `Pending`
**Objective:** Build the lightweight Node.js Client App supporting Linux, macOS, and Windows with system collectors, persistent monthly traffic tracking, HTOP process snapshots, optional Docker probe, and dry-run command auditing.

### Planned Deliverables
- `client/package.json`, `client/.env.example`, `client/sea-config.json`
- `client/src/index.js`, `client/src/config.js`, `client/src/transport.js`, `client/src/stateStore.js`, `client/src/commands.js`
- `client/src/collectors/index.js`, `common.js`, `linux.js`, `darwin.js`, `win32.js`, `docker.js`
- `client/test/*.test.js`

### Task Checklist
- [ ] Initialize `client/package.json`, `.env.example`, and `config.js`.
- [ ] Implement `common.js`, `linux.js` (`/proc` + `/sys` + `statfs`), `darwin.js` (`vm_stat`, `df`, `netstat`, `ps`), and `win32.js` (Node `os` + PowerShell CIM/`Get-Process` adapters).
- [ ] Implement `docker.js` optional container probe (Unix socket on Linux/macOS, named pipe on Windows) with graceful unavailable reporting.
- [ ] Implement `stateStore.js` (persistent monthly cumulative rx/tx byte counters) and `commands.js` (dry-run `stop`/`restart` audit log + ack).
- [ ] Implement `transport.js` and `index.js` (tiered fast/medium/slow scheduler + exponential backoff).
- [ ] Write and run `node --test` fixture tests covering Linux, macOS, and Windows parsers plus `commands.js` and `stateStore.js`.

### Owner Manual Verification Checklist (Part 2)
1. Run `cd client && node src/index.js --once` pointed at your running `dashboard/` instance.
2. Confirm `POST /api/agent/register` and `POST /api/agent/telemetry` succeed and your host's real OS, cores, RAM, disks, CPU temp (or explicit unavailable cause), and processes appear in `GET /api/servers/:id`.
3. Queue a dry-run `restart` command in the dashboard API and confirm the client logs it to `client/data/command-audit.log` and acknowledges it without rebooting your machine.

---

## Part 3: Dashboard UI Shell, Screenshot-Matched Overview & Dry-Run Controls (`dashboard/public/`)

**Status:** `Pending` (Requires `DESIGN.md` owner approval)
**Objective:** Build the login view and the reference-matched dashboard UI shell, server list, `Overview` telemetry cards/charts, `+ ADD SERVER` onboarding modal, and dry-run `STOP`/`RESTART` confirmation flow.

### Planned Deliverables
- `dashboard/public/login.html`, `dashboard/public/js/login.js`
- `dashboard/public/index.html`, `dashboard/public/css/tokens.css`, `dashboard/public/css/styles.css`
- `dashboard/public/js/api.js`, `dashboard/public/js/charts.js`, `dashboard/public/js/render.js`, `dashboard/public/js/app.js`

### Task Checklist
- [ ] Build `login.html` and `login.js` matching the obsidian + pine + acid-lime visual system.
- [ ] Build `tokens.css` and `styles.css` implementing the three-state responsive layout (Desktop `>= 1120px`, Tablet `768px-1119px`, Phone `< 768px`).
- [ ] Implement `charts.js` pure inline SVG generators (stepped CPU/RAM area charts, mirrored Bandwidth download/upload chart, circular Traffic ring gauge) + unit tests.
- [ ] Implement Server List (`Active servers <N>`, `Shutdown servers <N>`, `+ ADD SERVER` modal with one-time token display).
- [ ] Implement `Overview` tab (`Info` card with dry-run `STOP` / `RESTART` / `⋮` overflow, `CPU usage`, `RAM usage`, `Bandwidth`, `Traffic usage`, `Docker containers` with `All | Active | Shutdown` filter).
- [ ] Wire live SSE updates (`api.js` + `app.js`) with explicit loading, empty, error, and offline states.

### Owner Manual Verification Checklist (Part 3)
1. Open `http://127.0.0.1:3000` in your browser, sign in, and compare layout/colors side-by-side against your reference screenshot.
2. Click `+ ADD SERVER`, copy the token, connect the Client App, and watch `Active servers` increment and live graphs update in real time.
3. Click `STOP` and `RESTART`, verify the dry-run warning modal, confirm execution, and verify the dry-run audit notice appears.
4. Resize browser across `1280px`, `768px`, and `375px` and test keyboard navigation (`Tab`, `Enter`, `Space`, `Escape`).

---

## Part 4: HTOP Processes, Storage & Sensors, Alerts & Settings UI

**Status:** `Pending`
**Objective:** Complete all remaining interactive workspace views and pass the full `antislop` R-35 Delivery Gate.

### Planned Deliverables
- Updated `dashboard/public/js/render.js`, `dashboard/public/js/app.js`, `dashboard/public/css/styles.css`

### Task Checklist
- [ ] Build `Processes <N>` HTOP tab (tasks/CPU/RAM/load summary bar, sortable columns, search filter, `Pause`/`Resume` toggle).
- [ ] Build `Storage & Sensors` tab (mounted disks table + thermal sensors list with explicit unavailable explanations).
- [ ] Build `Alerts` view (rail badge count, severity markers, `Acknowledge` action) and `Settings` view (persisted threshold & retention form).
- [ ] Run full R-35 UI Delivery Gate across Desktop (`1280px`), Tablet (`768px`), Phone (`375px`), `200%` zoom, and keyboard-only flow; record element-by-element click-through evidence.

### Owner Manual Verification Checklist (Part 4)
1. Open `Processes <N>`, sort by `CPU%` and `MEM%`, filter by process name, and test `Pause`/`Resume`.
2. Open `Storage & Sensors` and verify real mounted drives and temperature readings (or explicit unavailable reason).
3. Trigger or test an alert and verify `Acknowledge` clears the rail badge; update a threshold in `Settings`, reload the page, and confirm persistence.
4. Verify phone (`375px`) drawers (`Menu`, `Servers`), zero horizontal overflow, and `200%` browser zoom.

---

## Part 5: PM2 Config, Cross-OS Client Service Packaging & End-to-End Sign-off

**Status:** `Pending`
**Objective:** Finalize PM2 process management for `dashboard/`, background service templates and Node SEA packaging config for `client/`, and verify the complete two-app system end to end.

### Planned Deliverables
- Verified `dashboard/ecosystem.config.cjs`
- `client/services/home-panel-client.service` (`systemd`)
- `client/services/com.homepanel.client.plist` (`launchd`)
- `client/services/install-windows-task.ps1` (Windows Scheduled Task)
- `client/services/ecosystem.config.cjs` (PM2)
- `client/sea-config.json` and packaging README instructions

### Task Checklist
- [ ] Verify `pm2 start dashboard/ecosystem.config.cjs` runs cleanly, survives `pm2 reload`/`restart`, and preserves SQLite data.
- [ ] Add and validate `client/services/` background templates for Linux (`systemd`), macOS (`launchd`), Windows (Task Scheduler), and PM2.
- [ ] Configure `client/sea-config.json` and verify Node SEA build capability on the host Node `v26.15.0` runtime.
- [ ] Run all `dashboard/` and `client/` automated tests after final edits and perform live end-to-end verification.

### Owner Manual Verification Checklist (Part 5)
1. Run `pm2 start dashboard/ecosystem.config.cjs` and confirm `pm2 status` shows `home-panel-dashboard` online.
2. Start the client agent via PM2 or `systemd --user` on Linux (and optionally test on macOS/Windows targets) and confirm background telemetry continues when terminals close.
3. Perform final browser walkthrough across `Servers`, `Overview`, `Processes`, `Storage & Sensors`, `Alerts`, and `Settings`.

---

## Development Log

- **2026-12-17 (Part 0):** Deleted all previous v0 files except `.git` and `README.md`. Created fresh `.gitignore`, `README.md`, `PRD.md`, `ARCHITECTURE.md`, `DESIGN.md`, `AGENTS.md`, and `PLAN-SYSTEM.md` for the two-app `home-panel` system (`dashboard/` + `client/`). Verified WCAG AA contrast ratios via `contrast-check.py`, zero em dashes across all docs, and clean workspace state. Awaiting owner review of `DESIGN.md` and Part 0 sign-off before starting Part 1.

---

## Decision & Shortcut Ledger

| Date | Decision / Shortcut | Reason / Upgrade Path |
|---|---|---|
| 2026-12-17 | Use `antislop` `DURING` mode | Owner selected `DURING` so UI, accessibility, copy, and comment rules apply continuously during build. |
| 2026-12-17 | Build `client/` with Node.js (`>= 20`) | Owner chose Node.js to match `dashboard/`, run directly on installed Node `v26.15.0`, and support OS services + Node SEA single binaries. |
| 2026-12-17 | Replace mock screenshot items (`Finances`, `Backups`, `Firewall`, `Rayna Franci`) with real `home-panel` views | Preserves the exact visual hierarchy and colors while eliminating dead navigation and fabricated personas (`antislop` R-24, R-38). |
| 2026-12-17 | Safe dry-run mode for `STOP` and `RESTART` in v1 | Owner selected dry-run audit logging for v1; upgrade later with explicit opt-in OS power flag after RBAC/2FA. |
| 2026-12-17 | `shortcut: single-operator AUTH_USERNAME/AUTH_PASSWORD from env` | Simplifies v1 homelab setup; upgrade to multi-user SQLite table when RBAC is required. |
| 2026-12-17 | `shortcut: PM2 single-instance fork mode for dashboard/` | Serializes `node:sqlite` writes and keeps SSE fan-out in one process; upgrade to Redis pub/sub if scaling horizontally. |
| 2026-12-17 | `shortcut: client process snapshot capped at top 150 processes` | Keeps SQLite storage and 4s SSE updates lightweight; upgrade with pagination if full kernel-thread inspection is needed. |

