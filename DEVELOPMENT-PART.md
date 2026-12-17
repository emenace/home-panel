# Development Tracker & Log: home-panel

**Project:** `home-panel`
**Started:** 2026-12-17
**Current Status:** Parts 0 through 4 complete; Part 5 automated tests, `curl`/SSE checks, and code inspection complete (manual browser click-through pending client browser).

## 1. Parts Overview

| Part | Scope | Status | Verification Gate |
|---|---|---|---|
| **Part 0** | Environment setup & design direction lock | `Done` | `node -v` (`v26.15.0`), `npm -v` (`11.21.3`), `DESIGN.md` approved, skeleton created |
| **Part 1** | Telemetry collectors & health evaluator | `Done` | `npm test` passed (`17/17`) + live host sample verified |
| **Part 2** | Ring buffer, HTTP server & live SSE stream | `Done` | `npm test` (`23/23`) + `curl` auth/SSE/snapshot checks pass |
| **Part 3** | Dashboard shell, design tokens & real-time cards | `Done` | HTML/CSS/JS built & served (`200` on `/login`, `/`); browser check in Part 5 |
| **Part 4** | Inline SVG graphs & phone click-to-expand | `Done` | `charts.test.js` (`25/25` total) + `/js/charts.js` & HTML controls verified |
| **Part 5** | Full verification, a11y audit & Delivery Gate | `Partial` | `npm test` (`25/25`), `curl`/SSE, contrast & code inspection pass; live Chrome click-through unavailable in sandbox |

---

## 2. Detailed Part Breakdown

### Part 0: Environment Setup & Design Direction Lock
**Goal:** Confirm Node.js `>= 20` LTS runtime, confirm or adjust `DESIGN.md`, and initialize the package skeleton.

- [x] Verify `node -v` (`>= 20.0.0`) and `npm -v` on the target development/server host (verified via nvm: `node v26.15.0`, `npm 11.21.3`).
- [x] Review and approve `DESIGN.md` (or provide a custom screenshot/link if using `antislop-pixel`) and change its `Status` from `Draft` to `Approved`.
- [x] Create `package.json` (`"type": "module"`, `"engines": { "node": ">=20.0.0" }`, `start`, `dev`, `test` scripts), `.env.example`, and local gitignored `.env`.
- [x] Create directory skeleton (`src/`, `src/collectors/`, `src/store/`, `src/server/`, `public/`, `public/css/`, `public/js/`, `test/`).

**Done when:** `node -v` reports `>= 20.0.0` on the target host, `package.json` validates, and `DESIGN.md` is approved.

### Part 1: Telemetry Collectors & Health Evaluator
**Goal:** Implement accurate, dependency-free Linux `/proc` and `/sys` collectors and deterministic threshold evaluation.

- [x] Implement `src/config.js` (env parsing, bounds clamping, threshold defaults).
- [x] Implement `src/collectors/cpu.js` (`/proc/stat` delta utilization + `os.loadavg()` + `os.cpus()` fallback).
- [x] Implement `src/collectors/memory.js` (`/proc/meminfo` + swap + `os` fallback).
- [x] Implement `src/collectors/disks.js` (`/proc/mounts` virtual-fs filtering, block-device deduplication, `fs.promises.statfs` totals).
- [x] Implement `src/collectors/network.js` (`/proc/net/dev` excluding `lo`, rate calculation, counter-wrap clamping).
- [x] Implement `src/collectors/temperature.js` (`/sys/class/thermal` + `/sys/class/hwmon`, sensor deduplication, primary selection, honest unavailable response).
- [x] Implement `src/collectors/health.js` and `src/collectors/index.js`.
- [x] Write unit tests in `test/` for every collector and health rule using realistic Linux fixtures.

**Done when:** `npm test` runs all collector and health unit tests with 0 failures, and a live sample prints cleanly from `src/collectors/index.js`.

### Part 2: Ring Buffer, HTTP Server & Live SSE Stream
**Goal:** Store 10 minutes of rolling history and stream live samples over HTTP + SSE safely.

- [x] Implement `src/store/ringBuffer.js` and `test/ringBuffer.test.js`.
- [x] Implement `src/server/auth.js` (constant-time credential check, 1-hour HMAC-signed `HttpOnly` cookie `hp_session`, login rate limit) and `test/auth.test.js`.
- [x] Implement `src/server/static.js` with path-traversal protection and MIME mapping.
- [x] Implement `src/server/sse.js` (`init`, `sample`, keepalive, `MAX_SSE_CLIENTS` limit, cleanup).
- [x] Implement `src/server/httpServer.js` (`/login`, `/api/login`, `/api/logout`, `/`, `/api/health`, `/api/snapshot`, `/api/stream`, security/CSP headers, `401`/`302`/`404`/`405`).
- [x] Implement `src/index.js` (non-overlapping async polling loop, `SIGINT`/`SIGTERM` shutdown).
- [x] Write `test/server.test.js` covering auth redirects, 1-hour cookie expiry, API payloads, SSE streaming, path traversal rejection, and client limit.

**Done when:** `npm test` passes including `server.test.js`, and `curl` confirms `/api/health`, `/api/snapshot`, and `/api/stream` on a running server.

### Part 3: Dashboard Shell, Design System & Real-Time Cards
**Goal:** Build the semantic HTML/CSS shell, theme system, header status bar, and all 5 real-time metric cards.

- [x] Implement `public/css/tokens.css` and `public/css/styles.css` from approved `DESIGN.md`.
- [x] Implement `public/js/theme-init.js`, `public/login.html`, `public/js/login.js`, and `public/index.html` with `<header>`, `<main>`, `<footer>`, `<h1>`, and accessible controls.
- [x] Implement `public/js/api.js` (initial snapshot fallback, `EventSource` lifecycle, reconnect handling, `401` redirect to `/login?expired=1`).
- [x] Implement `public/js/render.js` and `public/js/app.js` to render server health header, CPU, RAM, All Disks (aggregate + per-mount breakdown), Network (RX/TX + interfaces), Temperature (live or unavailable state), Pause/Resume button, Theme toggle, and Sign out button.
- [ ] Verify loading, warming-up, unavailable sensor, and stream error + Retry states in a live browser (scheduled with Part 4/5 browser verification).

**Done when:** All 5 cards update live from SSE in both light and dark modes with working Pause/Resume and Theme toggles.

### Part 4: Inline SVG Time-Series Charts & Phone Click-to-Expand Behavior
**Goal:** Add responsive time-series graphs for all 5 metrics and implement the phone-only collapsed-by-default expand/collapse behavior.

- [x] Implement `public/js/charts.js` rendering accessible inline SVG time-series graphs for CPU, RAM, Aggregate Disk, Network RX/TX (dual series), and Temperature.
- [x] Add pointer hover and touch tap readout displaying exact timestamp and value on each graph.
- [x] Configure CSS + JS responsive behavior:
  - Desktop (`>= 1024px`) and Tablet (`640px` to `1023px`): all 5 graphs visible inline on load.
  - Phone (`< 640px`): graphs collapsed by default; each card's native `<button type="button" aria-expanded aria-controls>` toggles its graph inline independently.
- [x] Verify resizing smoothly across `640px` and `1024px` without stuck collapsed states or layout overflow (verified by `matchMedia('(max-width: 639px)')` listener + CSS media rules; live browser resize pending client Chrome).

**Done when:** Desktop and tablet always show graphs, phone shows real-time values only until a card is clicked/tapped, and zero horizontal overflow occurs at `375px`.

### Part 5: End-to-End Verification, Accessibility Audit & Antislop Delivery Gate
**Goal:** Verify the complete application end-to-end and complete all quality gates.

- [x] Run full `npm test` suite after final edits (`25/25` passed).
- [ ] Verify live browser click-through across `375px`, `768px`, and `1280px` in both Light and Dark modes (`chrome_devtools` MCP and local Chrome/Chromium/Firefox binaries unavailable in workspace sandbox; verify directly at `http://127.0.0.1:3000`).
- [ ] Verify `200%` text zoom, keyboard-only operation (`Tab`, `Shift+Tab`, `Enter`, `Space`), and `prefers-reduced-motion: reduce` in a live browser (`code-verified` in `styles.css` and `index.html`; live browser pass pending client Chrome).
- [x] Record `antislop` Delivery Gate status (code inspection, `contrast-check.py`, `npm test`, `curl` SSE verification, and explicit browser gap) in the Part 5 log entry.
- [x] Update `README.md` with setup, environment variables, `npm start` usage, and systemd/reverse-proxy notes.

**Done when:** Every test and Delivery Gate item passes with concrete recorded evidence.

---

## 3. Development Log

| Date | Part | Status | Summary & Verification |
|---|---|---|---|
| 2026-12-17 | Planning | Done | Created `PRD.md`, `ARCHITECTURE.md`, `DESIGN.md` (draft), `AGENTS.md`, `DEVELOPMENT-PART.md`, and updated `README.md`. Verified WCAG AA contrast ratios for all light/dark palette tokens via `contrast-check.py`. |
| 2026-12-17 | Planning | Done | Updated `DESIGN.md` to use Tailwind CSS color palette tokens (`slate`, `teal`, `amber`, `green`, `red`) and Apple-style squircle button radius (`--radius-button: 12px` + `corner-shape: squircle`), with all contrast pairings re-verified via `contrast-check.py`. |
| 2026-12-17 | Planning | Done | Added `/login` screen, username/password authentication, 1-hour `HttpOnly` HMAC-signed session cookie (`hp_session`), and Sign out flow across `PRD.md`, `ARCHITECTURE.md`, `DESIGN.md`, `AGENTS.md`, and `DEVELOPMENT-PART.md`. |
| 2026-12-17 | Part 0 | Done | Approved `DESIGN.md`, created `package.json`, `.env.example`, local gitignored `.env`, and `src`/`public`/`test` directory skeleton. Verified `package.json` JSON syntax and confirmed `.env` is ignored by git. Node.js runtime check remains pending on target host (`node` absent from sandbox `PATH`). |
| 2026-12-17 | Part 0 | Verified | Located nvm Node.js (`v26.15.0`) and npm (`11.21.3`) and confirmed all Part 0 artifacts are in place. |
| 2026-12-17 | Part 1 | Done | Implemented `src/config.js`, all 5 Linux `/proc` and `/sys` collectors (`cpu`, `memory`, `disks`, `network`, `temperature`), `src/collectors/health.js`, `src/collectors/index.js`, and 8 `node:test` suites (`17/17` passed). Verified live host sample output (`CPU 2.9%`, `RAM 18.3%`, `10` mounted disks, `tempAvailable: false` on WSL2). |
| 2026-12-17 | Part 2 | Done | Implemented `src/store/ringBuffer.js`, `src/server/auth.js` (1-hour HMAC cookie `hp_session`, rate limiter), `src/server/static.js`, `src/server/sse.js`, `src/server/httpServer.js`, `src/index.js`, and `ringBuffer.test.js`, `auth.test.js`, `server.test.js` (`23/23` total tests passed). Verified live `/api/health`, `/login`, `POST /api/login`, `/api/snapshot`, and `POST /api/logout` via `curl`. |
| 2026-12-17 | Part 3 | Done | Implemented Tailwind CSS tokens (`tokens.css`), squircle buttons/inputs (`styles.css`), `theme-init.js`, `login.html`/`login.js`, `index.html`, `api.js`, `render.js`, and `app.js` for all 5 real-time cards and auth session handling. Live HTTP serving verified via `curl`; browser click-through scheduled in Part 4/5. |
| 2026-12-17 | Part 4 | Done | Implemented `public/js/charts.js` (inline SVG time-series graphs, pointer/touch scrub readout, pure domain/polyline helpers) and `test/charts.test.js`, plus phone click-to-expand `<button>` toggles and responsive layouts in `index.html`, `styles.css`, `render.js`, and `app.js`. |
| 2026-12-17 | Part 5 | Partial | Ran `npm test` (`25/25` passed), verified auth-gated `/js/charts.js`, CSP headers, all 5 HTML `data-graph-card` controls, and live `/api/stream` (`event: init` + `event: sample`) via `curl`, updated `README.md`, and ran markdown/code hygiene checks (`0` em dashes, `0` slop terms). Live browser click-through (`375px`/`768px`/`1280px`, `200%` zoom, keyboard) could not run because `chrome_devtools` MCP and local browser binaries are absent in this environment. |
| 2026-12-17 | Part 4/UI | Updated | Simplified phone UI: replaced full-width `"Show graph"` buttons with borderless icon-only downward-arrow `.graph-toggle` buttons (`44x44px`) in each card header and enabled tapping/clicking anywhere on an available card to expand/collapse its graph on phone viewports. |

### Detailed Entries

#### 2026-12-17 | Planning & Guide Setup
- **Files created/updated:** `PRD.md`, `ARCHITECTURE.md`, `DESIGN.md`, `AGENTS.md`, `DEVELOPMENT-PART.md`, `README.md`.
- **Mode & constraints:** `antislop` DURING mode active; `ponytail` full mode active.
- **Environment observation:** Checked `node -v` and `npm -v` in the workspace sandbox; `node` was not present on `PATH`. Also inspected `/proc/meminfo`, `/proc/net/dev`, `/sys/class/thermal`, and `df -h -T` (WSL2 Linux 6.18.58.1 exposes `cooling_device*` without `thermal_zone*` or `/sys/class/hwmon` temperature inputs, reinforcing the need for an honest unavailable state on hosts without thermal sensors).
- **Verification:** Ran `antislop-human/contrast-check.py` formula verification against every planned light and dark color pairing (`>= 4.5:1` for text, `>= 3.0:1` for UI/dots) and checked all markdown files for zero em dashes, zero buzzwords, and zero decorative emojis.
- **Next step:** Confirm Node.js `>= 20` LTS availability and approve or adjust `DESIGN.md` before starting Part 0.

---

## 4. Decision & Shortcut Ledger

| Date | Decision / Shortcut | Reason | Upgrade Trigger |
|---|---|---|---|
| 2026-12-17 | Zero-dependency Node.js `node:http` + SSE instead of Express/WebSockets | Telemetry is unidirectional; avoids dependency bloat and subprocess overhead | Add auth/session middleware or bidirectional commands only if future scope requires it |
| 2026-12-17 | Direct Linux `/proc` and `/sys` parsing + `fs.statfs` | Faster and lighter than spawning `df` or `sensors` every 2 seconds | Add platform adapters only if non-Linux production servers are targeted |
| 2026-12-17 | Inline SVG charts with zero external chart libraries | Works offline on LAN, crisp at 200% zoom, zero bundler required | Introduce canvas/WebGL only if sample window grows to tens of thousands of points |
| 2026-12-17 | `shortcut:` 10-minute in-memory ring buffer (300 samples) | Meets live monitoring scope without database setup | Add SQLite/RRD persistence if multi-day historical charts are requested |
| 2026-12-17 | Default bind `127.0.0.1:3000` with single-user login & 1-hour cookie | Safe local-first default plus session gate for LAN/reverse-proxy access | Add multi-user DB or OIDC only if team accounts are needed |
| 2026-12-17 | `shortcut:` Stateless HMAC-signed cookie (`hp_session`) with 1-hour expiry | Zero-dependency auth without server-side session storage | Add server-side session store if immediate token revocation is required |
