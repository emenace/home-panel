# Agent & Contributor Guide: home-panel

**Project:** `home-panel` ("Manage your home server in your own panel")
**Scope:** Two-app server monitoring and control system (`dashboard/` + `client/`).
**Current Phase:** Part 0 and Part 1 complete (auto-verified); automated verification gates active.

## 1. Mandatory Read Order

Before modifying code or architecture, read these documents in order:

1. [PRD.md](./PRD.md): Product scope, multi-server dashboard requirements, cross-OS client requirements, and safe dry-run controls.
2. [ARCHITECTURE.md](./ARCHITECTURE.md): `dashboard/` + `client/` directory layout, `node:sqlite` schema, HTTP/SSE contracts, and OS collector matrix.
3. [DESIGN.md](./DESIGN.md): Active reference visual specification derived from the owner's screenshot (tokens, verified WCAG AA contrast pairs, three-state responsive layout, and UI state rules).
4. [PLAN-SYSTEM.md](./PLAN-SYSTEM.md): Active part, task checklists, automated verification gates, and development log.

## 2. Engineering Rules

- **Strict two-app separation:** Keep Dashboard App code inside `dashboard/` and Client App code inside `client/`. Never import `dashboard/` files from `client/` or vice versa.
- **Minimalism (`ponytail` discipline):** Write the smallest complete solution that satisfies `PRD.md`. Prefer built-in Node.js modules (`node:http`, `node:sqlite`, `node:crypto`, `node:os`, `node:fs`, `node:test`, global `fetch`) and avoid external runtime npm packages unless an explicit OS requirement makes a dependency unavoidable.
- **Cross-OS client discipline (`client/`):**
  - Every collector must handle Linux, macOS (`darwin`), and Windows (`win32`) cleanly.
  - On Linux, read `/proc` and `/sys` directly with `fs.promises` (no shell polling on the 2s loop).
  - Keep OS output parsers pure so `node:test` can test Linux, macOS, and Windows outputs deterministically using text fixtures on any host OS.
- **Git discipline:** Never run `git commit` or `git push` automatically. Leave changes uncommitted unless the owner explicitly requests a commit or push.
- **Document intentional shortcuts:** Any deliberate v1 simplification must include a one-line comment `shortcut: <the limit>, <when to upgrade>` and an entry in `PLAN-SYSTEM.md`.
- **Protect trust boundaries:**
  - Default `dashboard/` `HOST` to `127.0.0.1` so the panel never binds publicly without explicit intent.
  - Gate dashboard UI and `/api/servers`, `/api/alerts`, `/api/settings`, `/api/stream` behind the 1-hour `HttpOnly` HMAC-signed `hp_session` cookie verified via `crypto.timingSafeEqual`.
  - Gate `/api/agent/*` behind per-server Bearer tokens stored as SHA-256 hashes in SQLite and compared via `crypto.timingSafeEqual`.
  - Enforce `resolved.startsWith(publicDir + path.sep)` for all static asset reads.
  - Serve strict CSP headers (`script-src 'self'`, zero inline `<script>` tags).
  - Keep `STOP` and `RESTART` in safe dry-run audit mode only for v1.

## 3. UI, Copy & Code Comment Rules (`antislop` DURING Mode)

- **Design reference (R-37):** Follow [DESIGN.md](./DESIGN.md) directly as the active visual specification derived from the owner's reference screenshot.
- **Apply all UI filters while coding:** Follow `antislop` core plus `antislop-ui`, `antislop-layoutmobile`, `antislop-human`, `antislop-copywriting`, and `antislop-code`.
- **No invented numbers or personas (R-17, R-18, R-38):** Never display `0 C`, placeholder metrics, fake charts, or fictional user profiles when real data is absent. Render explicit unavailable or pending states naming the cause.
- **Native interactive semantics (R-32, R-39):** Use `<button type="button">` for actions, tab switches, sort headers, Pause/Resume, Add Server, and Stop/Restart controls, and `<a href>` for real navigation. Include `aria-expanded`, `aria-controls`, visible `:focus-visible` outlines, and `>= 44x44px` tap targets on phone.
- **Zero em dashes or decorative clutter (R-02, R-04, R-16):** Never use em dashes (U+2014), decorative emojis, glowing status dots, or endless pulse animations in UI copy, docs, or code comments.
- **Short, useful code comments (`antislop-code`):** Comment only the non-obvious why in one or two sentence-case lines. Never add banner dividers (`// ====`), line-by-line narration, or signature-echo JSDoc.
- **UI Delivery Gate (R-35):** Before marking Part 3, Part 4, or Part 5 done, run the live app and verify click-through across Desktop (`1280px`), Tablet (`768px`), and Phone (`375px`), at `200%` zoom, and using keyboard-only navigation (`Tab`, `Enter`, `Space`, `Escape`).

## 4. Standard Verification Commands

```bash
# Dashboard App (from dashboard/)
node --test test/*.test.js
node src/index.js

# Client App (from client/)
node --test test/*.test.js
node src/index.js --once
```

## 5. Development Tracking Protocol (`PLAN-SYSTEM.md`)

Every implementation session must keep `PLAN-SYSTEM.md` up to date:

1. Mark the active part `In Progress` when work begins.
2. Check off completed tasks (`- [x]`) only after all automated verification checks pass (tests, doc/link/em-dash/contrast checks, live server/API/SSE/agent checks, and automated UI/a11y checks for UI parts).
3. Mark the part `Complete (Auto-Verified)` once its Automated System Verification Gate passes; do not pause waiting for manual owner verification.
4. Append a dated entry to the **Development Log** recording files touched, commands run, and observed results.
5. Update the **Decision & Shortcut Ledger** whenever a `shortcut:` comment or architectural decision is added or retired.

