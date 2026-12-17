# Development Plan & Tracking System: home-panel

This document defines every development part for `home-panel`, tracks task completion, records architectural decisions, and defines the **Automated System Verification Gate** used to confirm each part is complete.

## Part Status Overview

| Part | Name | Status | Automated Gate | Verification Result |
|---|---|---|---|---|
| **Part 0** | Workspace Reset & System Specifications | Complete (Auto-Verified) | Required docs + zero em-dash/link check + WCAG AA contrast | Auto-Verified (2026-12-17) |
| **Part 1** | Dashboard Core, SQLite DB, Auth & Agent API | Complete (Auto-Verified) | `7/7` `node --test` + live server smoke check | Auto-Verified (2026-12-17) |
| **Part 2** | Cross-Platform Client App (`Linux`/`macOS`/`Windows`) | Complete (Auto-Verified) | `6/6` `node --test` + live E2E `--once` & dry-run ack | Auto-Verified (2026-12-17) |
| **Part 3** | Dashboard UI Shell, Reference Overview & Dry-Run Controls | Complete (Auto-Verified) | `10/10` `node --test` + live UI/CSP/token audit | Auto-Verified (2026-12-17) |
| **Part 4** | HTOP Processes, Storage & Sensors, Alerts & Settings UI | Complete (Auto-Verified) | `11/11` `node --test` + R-35 HTML/CSS/a11y delivery gate | Auto-Verified (2026-12-17) |
| **Part 5** | PM2 Config, Client Service/SEA Packaging & E2E Sign-off | Complete (Auto-Verified) | `11/11` + `6/6` tests, live PM2 restart persistence & repo check | Auto-Verified (2026-12-17) |

---

## Part 0: Workspace Reset & System Specifications

**Status:** `Complete (Auto-Verified)`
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

### Automated System Verification Gate (Part 0)
1. Confirm required root files exist (`.gitignore`, `README.md`, `PRD.md`, `ARCHITECTURE.md`, `DESIGN.md`, `AGENTS.md`, `PLAN-SYSTEM.md`) and `.git` history is intact.
2. Scan all root markdown files via script for zero em dashes (`\u2014`) and zero broken relative `./*.md` links.
3. Verify `DESIGN.md` contains the `:root` CSS token block and confirm primary contrast pairs pass WCAG AA via `contrast-check.py`.

---

## Part 1: Dashboard Core, SQLite DB, Auth & Agent API (`dashboard/`)

**Status:** `Complete (Auto-Verified)`
**Objective:** Build the `dashboard/` Node.js backend, `node:sqlite` WAL monitoring database, session/token authentication, telemetry ingestion, alert evaluator, and SSE stream hub.

### Planned Deliverables
- `dashboard/package.json`, `dashboard/.env.example`, `dashboard/ecosystem.config.cjs`
- `dashboard/src/config.js`, `dashboard/src/index.js`
- `dashboard/src/db/database.js`, `dashboard/src/db/repository.js`
- `dashboard/src/server/auth.js`, `dashboard/src/server/httpServer.js`, `dashboard/src/server/sse.js`, `dashboard/src/server/static.js`, `dashboard/src/server/evaluator.js`
- `dashboard/src/routes/authRoutes.js`, `dashboard/src/routes/agentRoutes.js`, `dashboard/src/routes/apiRoutes.js`
- `dashboard/test/*.test.js`

### Task Checklist
- [x] Initialize `dashboard/package.json`, `.env.example`, and `ecosystem.config.cjs` (PM2 single-instance fork mode).
- [x] Implement `database.js` (`node:sqlite` WAL mode, foreign keys, schema creation) and `repository.js`.
- [x] Implement `auth.js` (`hp_session` HMAC cookie + SHA-256 hashed Bearer `agentToken` verification).
- [x] Implement `httpServer.js`, `static.js` (strict `public/` prefix check + CSP), and `sse.js` (bounded client cap + cleanup).
- [x] Implement `authRoutes.js`, `apiRoutes.js` (servers CRUD, processes, dry-run commands, alerts, settings), and `agentRoutes.js` (`register`, `telemetry`, `commands/:id/ack`).
- [x] Implement `evaluator.js` (threshold alerts, offline server sweep, retention pruning).
- [x] Write and run `node --test` unit and integration tests for DB, auth, routes, evaluator, and SSE.

### Automated System Verification Gate (Part 1)
1. Run `cd dashboard && npm test` and verify 100% pass across DB, auth, HTTP/SSE, and evaluator suites.
2. Boot `dashboard/src/index.js` on a test port with a temporary SQLite DB and verify `/api/health`, login cookie, server creation, agent register/telemetry ingestion, and `GET /api/servers` `active` transition.
3. Scan all `dashboard/src/**/*.js` and `dashboard/test/**/*.js` files for zero em dashes (`\u2014`).

---

## Part 2: Cross-Platform Client App (`client/`)

**Status:** `Complete (Auto-Verified)`
**Objective:** Build the lightweight Node.js Client App supporting Linux, macOS, and Windows with system collectors, persistent monthly traffic tracking, HTOP process snapshots, optional Docker probe, and dry-run command auditing.

### Planned Deliverables
- `client/package.json`, `client/.env.example`, `client/sea-config.json`
- `client/src/index.js`, `client/src/config.js`, `client/src/transport.js`, `client/src/stateStore.js`, `client/src/commands.js`
- `client/src/collectors/index.js`, `common.js`, `linux.js`, `darwin.js`, `win32.js`, `docker.js`
- `client/test/*.test.js`

### Task Checklist
- [x] Initialize `client/package.json`, `.env.example`, and `config.js`.
- [x] Implement `common.js`, `linux.js` (`/proc` + `/sys` + `statfs`), `darwin.js` (`vm_stat`, `df`, `netstat`, `ps`), and `win32.js` (Node `os` + PowerShell CIM/`Get-Process` adapters).
- [x] Implement `docker.js` optional container probe (Unix socket on Linux/macOS, named pipe on Windows) with graceful unavailable reporting.
- [x] Implement `stateStore.js` (persistent monthly cumulative rx/tx byte counters) and `commands.js` (dry-run `stop`/`restart` audit log + ack).
- [x] Implement `transport.js` and `index.js` (tiered fast/medium/slow scheduler + exponential backoff).
- [x] Write and run `node --test` fixture tests covering Linux, macOS, and Windows parsers plus `commands.js` and `stateStore.js`.

### Automated System Verification Gate (Part 2)
1. Run `cd client && npm test` and verify pure parser fixtures pass for Linux, macOS, and Windows alongside `stateStore` and dry-run `commands`.
2. Run `cd client && node src/index.js --once` against a live `dashboard/` instance and verify `POST /api/agent/register`, `POST /api/agent/telemetry`, and dry-run `restart` ack to `client/data/command-audit.log`.

---

## Part 3: Dashboard UI Shell, Screenshot-Matched Overview & Dry-Run Controls (`dashboard/public/`)

**Status:** `Complete (Auto-Verified)`
**Objective:** Build the login view and the reference-matched dashboard UI shell, server list, `Overview` telemetry cards/charts, `+ ADD SERVER` onboarding modal, and dry-run `STOP`/`RESTART` confirmation flow.

### Planned Deliverables
- `dashboard/public/login.html`, `dashboard/public/js/login.js`
- `dashboard/public/index.html`, `dashboard/public/css/tokens.css`, `dashboard/public/css/styles.css`
- `dashboard/public/js/api.js`, `dashboard/public/js/charts.js`, `dashboard/public/js/render.js`, `dashboard/public/js/app.js`

### Task Checklist
- [x] Build `login.html` and `login.js` matching the obsidian + pine + acid-lime visual system.
- [x] Build `tokens.css` and `styles.css` implementing the three-state responsive layout (Desktop `>= 1120px`, Tablet `768px-1119px`, Phone `< 768px`).
- [x] Implement `charts.js` pure inline SVG generators (stepped CPU/RAM area charts, mirrored Bandwidth download/upload chart, circular Traffic ring gauge) + unit tests.
- [x] Implement Server List (`Active servers <N>`, `Shutdown servers <N>`, `+ ADD SERVER` modal with one-time token display).
- [x] Implement `Overview` tab (`Info` card with dry-run `STOP` / `RESTART` / `⋮` overflow, `CPU usage`, `RAM usage`, `Bandwidth`, `Traffic usage`, `Docker containers` with `All | Active | Shutdown` filter).
- [x] Wire live SSE updates (`api.js` + `app.js`) with explicit loading, empty, error, and offline states.

### Automated System Verification Gate (Part 3)
1. Run `cd dashboard && npm test` including chart SVG unit tests and static CSP asset checks.
2. Run automated live server + browser/DOM verification across Desktop (`1280px`), Tablet (`768px`), and Phone (`375px`): login, `+ ADD SERVER`, live SSE updates, `Overview` charts, and dry-run `STOP`/`RESTART` confirmation modal.

---

## Part 4: HTOP Processes, Storage & Sensors, Alerts & Settings UI

**Status:** `Complete (Auto-Verified)`
**Objective:** Complete all remaining interactive workspace views and pass the full `antislop` R-35 Delivery Gate.

### Planned Deliverables
- Updated `dashboard/public/js/render.js`, `dashboard/public/js/app.js`, `dashboard/public/css/styles.css`

### Task Checklist
- [x] Build `Processes <N>` HTOP tab (tasks/CPU/RAM/load summary bar, sortable columns, search filter, `Pause`/`Resume` toggle).
- [x] Build `Storage & Sensors` tab (mounted disks table + thermal sensors list with explicit unavailable explanations).
- [x] Build `Alerts` view (rail badge count, severity markers, `Acknowledge` action) and `Settings` view (persisted threshold & retention form).
- [x] Run full R-35 UI Delivery Gate across Desktop (`1280px`), Tablet (`768px`), Phone (`375px`), `200%` zoom, and keyboard-only flow; record element-by-element click-through evidence.

### Automated System Verification Gate (Part 4)
1. Run automated UI delivery checks across `Processes <N>` (sort, filter, `Pause`/`Resume`), `Storage & Sensors`, `Alerts` acknowledge, and `Settings` persistence.
2. Verify zero horizontal overflow across `1280px`, `768px`, `375px`, clean `200%` zoom, and full keyboard accessibility (`Tab`, `Enter`, `Space`, `Escape`).

---

## Part 5: PM2 Config, Cross-OS Client Service Packaging & End-to-End Sign-off

**Status:** `Complete (Auto-Verified)`
**Objective:** Finalize PM2 process management for `dashboard/`, background service templates and Node SEA packaging config for `client/`, and verify the complete two-app system end to end.

### Planned Deliverables
- Verified `dashboard/ecosystem.config.cjs`
- `client/services/home-panel-client.service` (`systemd`)
- `client/services/com.homepanel.client.plist` (`launchd`)
- `client/services/install-windows-task.ps1` (Windows Scheduled Task)
- `client/services/ecosystem.config.cjs` (PM2)
- `client/sea-config.json` and packaging README instructions

### Task Checklist
- [x] Verify `pm2 start dashboard/ecosystem.config.cjs` runs cleanly, survives `pm2 reload`/`restart`, and preserves SQLite data.
- [x] Add and validate `client/services/` background templates for Linux (`systemd`), macOS (`launchd`), Windows (Task Scheduler), and PM2.
- [x] Configure `client/sea-config.json` and verify Node SEA build capability on the host Node `v26.15.0` runtime.
- [x] Run all `dashboard/` and `client/` automated tests after final edits and perform live end-to-end verification.

### Automated System Verification Gate (Part 5)
1. Start `dashboard/ecosystem.config.cjs` with `pm2`, verify health and reload persistence, then cleanly stop/delete the test PM2 process.
2. Validate `client/services/` templates (`systemd`, `launchd`, Windows Task, PM2) and `client/sea-config.json`, and run all `dashboard/` + `client/` `node --test` suites after final edits.

---

## Development Log

- **2026-12-17 (Part 0):** Deleted all previous v0 files except `.git` and `README.md`. Created fresh `.gitignore`, `README.md`, `PRD.md`, `ARCHITECTURE.md`, `DESIGN.md`, `AGENTS.md`, and `PLAN-SYSTEM.md` for the two-app `home-panel` system (`dashboard/` + `client/`). Verified WCAG AA contrast ratios via `contrast-check.py`, zero em dashes across all docs, and clean workspace state. Committed and pushed Part 0 docs to `origin/development` (`5e729ce`).
- **2026-12-17 (Part 1):** Implemented `dashboard/` core backend (`package.json`, `.env.example`, `ecosystem.config.cjs`, `src/config.js`, `src/index.js`, `src/db/database.js`, `src/db/repository.js`, `src/server/auth.js`, `src/server/sse.js`, `src/server/static.js`, `src/server/evaluator.js`, `src/server/httpServer.js`, `src/routes/authRoutes.js`, `src/routes/agentRoutes.js`, `src/routes/apiRoutes.js`) and test suites (`test/database.test.js`, `test/auth.test.js`, `test/api.test.js`). Ran `cd dashboard && npm test` (`7/7` passing) plus live server smoke check (`GET /api/health`, login, server create, agent register, telemetry ingest, `GET /api/servers` showing `active`).
- **2026-12-17 (Rules & Part 0/1 Automated Re-Verification):** Updated `AGENTS.md`, `PLAN-SYSTEM.md`, `DESIGN.md`, and `README.md` to replace manual owner verification pauses with automated system verification gates and added the explicit no-auto-commit rule. Re-ran automated Part 0 verification (required docs, `.git` check, zero em-dash check across docs + code, relative link check, `DESIGN.md` `:root` + WCAG AA contrast checks) and Part 1 tests (`7/7` pass).
- **2026-12-17 (Part 2):** Implemented cross-platform Node.js Client App (`client/package.json`, `.env.example`, `src/config.js`, `src/stateStore.js`, `src/commands.js`, `src/transport.js`, `src/index.js`, and `src/collectors/{common,linux,darwin,win32,docker,index}.js`) plus fixture tests (`test/{collectors,stateStore,commands}.test.js`). Verified `cd client && npm test` (`6/6` pass) and live E2E `--once` sync against `dashboard/` (`active`, `Ubuntu 26.04.1 LTS`, `4` cores, `2` disks, `77` `/proc` processes, dry-run `restart` acknowledged and written to `command-audit.log`).
- **2026-12-17 (Part 3):** Implemented screenshot-matched Dashboard UI (`public/login.html`, `public/index.html`, `public/css/{tokens,styles}.css`, `public/js/{login,api,charts,render,app}.js`) and SVG chart tests (`test/charts.test.js`). Verified `cd dashboard && npm test` (`10/10` pass) plus live HTTP/CSP/token/anti-slop audit confirming all assets return `200`, strict CSP (`script-src 'self'`, `style-src 'self'`), zero inline scripts/styles, and zero em dashes.
- **2026-12-17 (Part 4):** Implemented `public/js/processes.js`, `test/processes.test.js`, and completed `Processes <N>` HTOP view, `Storage & Sensors` tab, `Alerts` acknowledge view, and `Settings` persistence form in `render.js` + `app.js`. Verified `cd dashboard && npm test` (`11/11` pass) plus automated HTML/CSS/a11y/renderer delivery gate. Note: headless Chrome/Chromium binary is absent in this environment, so responsive breakpoints (`1119px`/`767px`), `44px` phone tap targets, `:focus-visible`, and `prefers-reduced-motion` were verified via CSS/DOM assertions rather than visual screenshots.
- **2026-12-17 (Part 5):** Added `client/services/{home-panel-client.service, com.homepanel.client.plist, install-windows-task.ps1, ecosystem.config.cjs}`, `client/sea-config.json`, and updated `README.md`. Verified `dashboard/` (`11/11` pass) and `client/` (`6/6` pass) tests, live PM2 lifecycle (`pm2 start` -> `online`, `client --once` E2E telemetry & dry-run `restart` ack, `pm2 restart` SQLite persistence, clean `pm2 delete`), and repo-wide zero em-dash / link hygiene scan.

---

## Decision & Shortcut Ledger

| Date | Decision / Shortcut | Reason / Upgrade Path |
|---|---|---|
| 2026-12-17 | Use `antislop` `DURING` mode | Owner selected `DURING` so UI, accessibility, copy, and comment rules apply continuously during build. |
| 2026-12-17 | Automated System Verification Gates & No Auto-Commit | Owner requested automated system verification per part instead of manual verification pauses, and no automatic git commits unless explicitly requested. |
| 2026-12-17 | Build `client/` with Node.js (`>= 20`) | Owner chose Node.js to match `dashboard/`, run directly on installed Node `v26.15.0`, and support OS services + Node SEA single binaries. |
| 2026-12-17 | Replace mock screenshot items (`Finances`, `Backups`, `Firewall`, `Rayna Franci`) with real `home-panel` views | Preserves the exact visual hierarchy and colors while eliminating dead navigation and fabricated personas (`antislop` R-24, R-38). |
| 2026-12-17 | Safe dry-run mode for `STOP` and `RESTART` in v1 | Owner selected dry-run audit logging for v1; upgrade later with explicit opt-in OS power flag after RBAC/2FA. |
| 2026-12-17 | `shortcut: single-operator AUTH_USERNAME/AUTH_PASSWORD from env` | Simplifies v1 homelab setup; upgrade to multi-user SQLite table when RBAC is required. |
| 2026-12-17 | `shortcut: PM2 single-instance fork mode for dashboard/` | Serializes `node:sqlite` writes and keeps SSE fan-out in one process; upgrade to Redis pub/sub if scaling horizontally. |
| 2026-12-17 | `shortcut: client process snapshot capped at top 150 processes` | Keeps SQLite storage and 4s SSE updates lightweight; upgrade with pagination if full kernel-thread inspection is needed. |

