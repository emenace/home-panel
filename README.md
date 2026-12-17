# home-panel

Self-hosted Node.js dashboard for monitoring Linux server condition, health, and live telemetry (CPU, RAM, all mounted disks, network traffic, and temperature) across desktop, tablet, and phone screens, gated behind a username/password login with a 1-hour `HttpOnly` session cookie.

## Quickstart

Requires Node.js `>= 20.0.0` LTS on a Linux target host.

```bash
cp .env.example .env
# Edit .env and set AUTH_USERNAME, AUTH_PASSWORD, and SESSION_SECRET
npm test
npm start
```

Open `http://127.0.0.1:3000` in a browser (unauthenticated requests redirect to `/login`).

## Configuration (`.env` or environment variables)

| Variable | Default | Description |
|---|---|---|
| `HOST` | `127.0.0.1` | Bind address (`127.0.0.1` keeps access local by default) |
| `PORT` | `3000` | HTTP server port |
| `POLL_INTERVAL_MS` | `2000` | Collector poll interval in ms (`1000` to `60000`) |
| `HISTORY_SIZE` | `300` | Ring buffer capacity (`300` = 10 minutes at 2s) |
| `MAX_SSE_CLIENTS` | `50` | Maximum concurrent `/api/stream` connections |
| `AUTH_USERNAME` | `admin` | Operator login username |
| `AUTH_PASSWORD` | `""` | Operator login password (required for login) |
| `SESSION_SECRET` | Random on boot | HMAC-SHA256 key for signing `hp_session` cookies |
| `COOKIE_SECURE` | `false` | Set `true` when served over HTTPS behind a reverse proxy |

## Reverse Proxy & Systemd Notes

- Keep `HOST=127.0.0.1` when placing `home-panel` behind Nginx or Caddy with TLS, set `COOKIE_SECURE=true`, and ensure SSE buffering is disabled (`proxy_buffering off;` in Nginx; the server also sends `X-Accel-Buffering: no`).
- Run `node src/index.js` under `systemd` with `EnvironmentFile=/path/to/home-panel/.env` for automatic startup and restart.

## Documentation Index

- [PRD.md](./PRD.md): Product scope, metric cards, health thresholds, and responsive desktop/tablet/phone graph rules.
- [ARCHITECTURE.md](./ARCHITECTURE.md): Zero-dependency Node.js module structure, `/proc` and `/sys` collectors, SSE/HTTP contract, and frontend state flow.
- [DESIGN.md](./DESIGN.md): Approved design direction, WCAG AA light/dark Tailwind CSS tokens, Apple-style squircle controls, typography, and three-state responsive layout.
- [AGENTS.md](./AGENTS.md): Engineering standards, UI/accessibility rules, verification commands, and tracking workflow.
- [DEVELOPMENT-PART.md](./DEVELOPMENT-PART.md): Part-by-part implementation roadmap, checklists, development log, and decision ledger.

## Status

- **Current Status:** v1 implemented and automated-verified (`25/25` `node:test` + live `curl`/SSE checks); manual browser click-through pending on client browser (`chrome_devtools` MCP and local Chrome binary were unavailable in the workspace sandbox).
