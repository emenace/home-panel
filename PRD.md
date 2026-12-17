# Product Requirements Document (PRD): home-panel

**Project:** `home-panel`
**Version:** 1.0 (Planning)
**Date:** 2026-12-17

## 1. Product Goal & Target User

`home-panel` is a self-hosted Linux server monitoring dashboard built with Node.js. It lets a server administrator check machine condition, health status, and live telemetry from a desktop, tablet, or phone browser over a local network or VPN without deploying external agents or heavy monitoring stacks.

## 2. Core Functional Requirements

### 2.1 Server Health & Status Strip (Header)

The top strip answers whether the server is healthy and whether the dashboard connection is live:

- **Host identity:** Hostname, OS and kernel summary, and formatted system uptime.
- **Overall health verdict:** Computed state (`Healthy`, `Warning`, or `Critical`) derived from metric thresholds. Every status indicator pairs text and a distinct shape icon with color, never color alone.
- **Stream state:** Live connection status (`Live`, `Paused`, `Reconnecting`, or `Disconnected`) with a real state dot (no glow, no endless pulse).
- **Pause / Resume control:** Working button that freezes live dashboard updates when paused and resumes streaming on click.
- **Theme toggle:** Working Light / Dark mode switch persisted in `localStorage`, defaulting to the OS `prefers-color-scheme` preference.
- **Sign out control:** Working button that ends the current session cookie and returns to the login screen.

### 2.0 Authentication & 1-Hour Session

Before accessing the dashboard or any telemetry endpoint, users must sign in on the `/login` screen:

- **Login screen (`/login`):** Username and password form with visible labels, theme toggle support, loading feedback during sign-in, and clear inline error feedback on invalid credentials.
- **1-hour session cookie:** Successful sign-in sets an `HttpOnly`, `SameSite=Lax` session cookie valid for 1 hour (`3600` seconds).
- **Session expiry & logout:** Unauthenticated requests to `/` redirect to `/login`, and unauthenticated API/SSE requests return `401`. When the 1-hour session expires, the dashboard redirects to `/login?expired=1` with a clear notice to sign in again. Clicking Sign out clears the cookie and redirects to `/login`.

### 2.2 Five Main Metric Cards

1. **CPU Usage**
   - Real-time data: Overall CPU utilization percentage, 1m / 5m / 15m load averages, and logical core count.
   - Graph title (question answered): "CPU usage (%) over the last 10 minutes".
2. **RAM Usage**
   - Real-time data: Used and total memory in GiB, utilization percentage, available memory, and swap used / total (displayed when total swap > 0).
   - Graph title (question answered): "Memory usage (%) over the last 10 minutes".
3. **Disk Used (All Disks)**
   - Real-time data: Aggregate used / total capacity and percentage across all mounted real disks, plus a per-disk breakdown listing mount point, device or filesystem, used / total, percentage bar, and per-disk health state.
   - Graph title (question answered): "Aggregate disk usage (%) over the last 10 minutes".
4. **Network Traffic**
   - Real-time data: Live aggregate RX (download) and TX (upload) rates in auto-scaled units (`B/s`, `KB/s`, `MB/s`, `GB/s`) excluding loopback (`lo`), plus per-interface breakdown with current RX/TX rates and cumulative totals.
   - Graph title (question answered): "Network RX and TX throughput over the last 10 minutes".
5. **Temperature**
   - Real-time data: Primary CPU, SoC, or package temperature in degrees C, peak sensor reading, and a per-sensor list when multiple hardware sensors exist.
   - Graph title (question answered): "Primary temperature (C) over the last 10 minutes".
   - Unavailable sensor handling: When the host kernel exposes no thermal sensors (common in virtual machines, containers, or WSL2), the card displays an explicit unavailable message explaining why no reading exists rather than showing `0 C` or invented numbers.

### 2.3 Responsive Graph Display Behavior

- **Desktop (`>= 1024px`):** Multi-column grid with all 5 card graphs visible inline on initial load.
- **Tablet (`640px` to `1023px`):** Two-column grid (with the All Disks card spanning full width) and all 5 card graphs visible inline on initial load.
- **Phone (`< 640px`):** Single-column layout showing real-time numeric data only on each card by default (graphs collapsed). Each card provides a native toggle button (`>= 44x44px` tap target) to expand its graph inline on click or tap, and collapse it on a second click or tap. Cards expand independently so multiple graphs can stay open at once.
- **Viewport resizing:** Crossing the `640px` boundary switches cleanly between collapsed-by-default phone behavior and always-visible tablet/desktop graphs without hiding desktop/tablet charts or leaving dead controls.

### 2.4 Required UI States

Every data surface must handle non-ideal states explicitly:

- **Loading state:** Shown before the first snapshot arrives, naming what is loading ("Connecting to host metrics stream").
- **Warming-up / empty graph state:** Shown when fewer than 2 samples exist in history, explaining that live samples are accumulating.
- **Sensor-unavailable state:** Shown when hardware metrics (such as thermal zones) are absent on the host, naming the reason.
- **Connection error state:** Shown when SSE reconnection fails or snapshot fetch errors out, naming the failure and providing a working Retry button.

### 2.5 Health Threshold Rules

| Metric | Warning | Critical | Notes |
|---|---|---|---|
| CPU Usage | `>= 80%` | `>= 95%` | Based on overall delta CPU utilization |
| RAM Usage | `>= 80%` | `>= 95%` | Based on `(MemTotal - MemAvailable) / MemTotal` |
| Disk Used (per real mount) | `>= 80%` | `>= 92%` | Worst individual real disk sets the Disk card state |
| Temperature | `>= 75 C` | `>= 85 C` | Evaluated only when sensors are available |
| Network | No active non-loopback interface | N/A | Informational (`Healthy` when readable) |

Overall server health equals the highest active severity (`Critical` > `Warning` > `Healthy`) across available metrics.

## 3. Non-Functional Requirements

- **Low overhead:** Designed for small VPS instances, mini PCs, and Raspberry Pi hosts; avoids spawning shell subprocesses on each poll tick.
- **Offline LAN ready:** Zero external CDN fonts, scripts, or chart libraries. All assets are served locally by Node.js.
- **Accessibility:** Meets WCAG AA contrast (`>= 4.5:1` for normal text, `>= 3:1` for large text and UI boundaries) and full keyboard operability in both light and dark modes.
- **Safe network default:** Binds to `127.0.0.1:3000` by default; `HOST` and `PORT` are configurable via environment variables for LAN or reverse-proxy exposure.

## 4. v1 Out of Scope (Deferred)

- Multi-user role management, self-registration, or password-reset flows (v1 uses a single configured admin username and password via environment variables).
- Multi-host aggregation or remote collector agents.
- Persistent database retention (v1 keeps a 10-minute in-memory ring buffer).
- Alert webhooks, email notifications, process killing, or web terminal access.

## 5. Acceptance Criteria

1. Unauthenticated visits to `/` redirect to `/login`; signing in with valid credentials sets a 1-hour `HttpOnly` session cookie and opens the dashboard.
2. Running the Node.js server serves the dashboard and live `/api/stream` telemetry with all 5 metric cards updating at the configured interval.
2. All mounted real disks appear in the Disk card with accurate aggregate and per-mount usage, excluding virtual pseudo-filesystems and duplicate bind mounts.
3. Network traffic displays live RX/TX throughput and interface breakdown excluding `lo`.
4. Temperature renders live sensor readings when exposed by Linux sysfs, or an honest unavailable state when absent.
5. Desktop (`>= 1024px`) and tablet (`640px` to `1023px`) show all 5 graphs on load; phone (`< 640px`) hides graphs by default and expands/collapses each card's graph inline on tap or click.
6. Pause/Resume freezes and resumes live updates; Light/Dark theme toggle switches all surfaces cleanly; keyboard navigation (`Tab`, `Enter`, `Space`) operates all interactive controls with visible focus rings.
