# Agent & Contributor Guide: home-panel

**Project:** `home-panel` (Node.js server condition, health, and status monitoring dashboard)
**Current Phase:** v1 implemented and automated-verified (Parts 0 through 4 complete; Part 5 manual browser click-through pending client browser).

## 1. Mandatory Read Order

Before changing code or architecture, read these documents in order:

1. `PRD.md`: Scope, metric cards, responsive graph rules, health thresholds, and v1 boundaries.
2. `ARCHITECTURE.md`: Module layout, Linux `/proc` & `/sys` collectors, SSE/HTTP contract, and frontend structure.
3. `DESIGN.md`: Visual tokens, verified WCAG AA contrast pairs, three-state responsive layout, and UI copy rules. Verify `DESIGN.md` status before starting Part 3 UI work.
4. `DEVELOPMENT-PART.md`: Active part, pending tasks, verification criteria, and chronological development log.

## 2. Engineering Rules

- **Keep it minimal (`ponytail` discipline):** Write the smallest complete solution that meets `PRD.md`. Do not introduce Express, WebSocket libraries, frontend frameworks, bundlers, or external chart packages unless an explicit requirement forces them.
- **No child-process polling:** Never shell out (`df`, `sensors`, `top`, `free`) inside the polling interval. Read `/proc` and `/sys` directly and use `fs.promises.statfs`. Keep parsers pure so `node:test` can test them deterministically against fixture text.
- **Document intentional shortcuts:** Any deliberate v1 simplification must include a one-line comment in the form `shortcut: <the limit>, <when to upgrade>` and an entry in `DEVELOPMENT-PART.md`.
- **Protect trust boundaries:**
  - Default `HOST` to `127.0.0.1` so the service never binds publicly by accident.
  - Gate `/` and all telemetry routes (`/api/snapshot`, `/api/stream`) behind the 1-hour `HttpOnly` HMAC-signed session cookie (`hp_session`), verified with `crypto.timingSafeEqual`.
  - Validate static file paths under `public/` with a strict prefix check (`resolved.startsWith(publicDir + path.sep)`).
  - Serve strict `Content-Security-Policy` headers with zero inline scripts (`theme-init.js` lives in `public/js/`).
  - Cap active SSE connections (`MAX_SSE_CLIENTS`) and detach listeners cleanly on client disconnect and server shutdown.

## 3. UI, Copy & Code Comment Rules (`antislop` DURING Mode)

- **Design approval gate (R-37):** Before writing UI files in Part 3, confirm `DESIGN.md` has owner approval (or replace it with an owner-supplied reference).
- **Apply all UI filters while coding:** Follow `antislop` core plus `antislop-ui`, `antislop-layoutmobile`, `antislop-human`, `antislop-copywriting`, and `antislop-code`.
- **No invented numbers (R-17, R-38):** Never display `0 C`, placeholder percentages, or synthetic series when a sensor or interface is absent. Render the explicit unavailable state naming the cause.
- **Native interactive semantics (R-32, R-39):** Use `<button type="button">` (never clickable `<div>` or `<span>`) for phone card graph toggles, Pause/Resume, Theme toggle, and Retry controls, with `aria-expanded` and `aria-controls` on toggles and `>= 44x44px` touch targets on phone.
- **No em dashes or decorative clutter (R-02, R-04, R-16):** Never use em dashes (U+2014), decorative emojis, glow-heavy badges, or endless CSS pulse animations in UI copy, docs, or code comments.
- **Short, useful code comments (`antislop-code`):** Comment only the non-obvious why in one or two sentence-case lines. Never add banner dividers (`// ====`), line-by-line narration, or signature-echo JSDoc.
- **UI Delivery Gate (R-35):** Before marking Part 4 or Part 5 done, run the app and record click-through verification at `375px` (phone), `768px` (tablet), and `1280px` (desktop), in both Light and Dark themes, at `200%` zoom, and using keyboard-only navigation (`Tab`, `Enter`, `Space`).

## 4. Verification Commands

Once Node.js `>= 20` LTS is installed on the host:

```bash
node -v
npm test
npm start
curl -s http://127.0.0.1:3000/api/health
curl -s http://127.0.0.1:3000/api/snapshot | head -c 500
```

## 5. Development Tracking Protocol

Every development session must keep `DEVELOPMENT-PART.md` current:

1. Mark the active part `In Progress` when work begins.
2. Check off completed tasks (`- [x]`) as code and tests are verified.
3. Append a dated entry to the **Development Log** with files touched, commands executed, observed results, and any issues or next actions.
4. Update the **Decision & Shortcut Ledger** whenever an architectural trade-off or `shortcut:` comment is added or retired.
