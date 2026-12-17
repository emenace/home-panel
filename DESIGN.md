# Design System: home-panel

**Status:** Draft from User Reference Screenshot (Requires Owner Approval before Part 3 UI Implementation)
**Brand:** `home-panel`
**Tagline:** `Manage your home server in your own panel`

## 1. Visual Direction & Screenshot Alignment

The design follows the owner's uploaded reference screenshot: a crisp, architectural three-pane operator console with an obsidian left navigation rail (`#0B0C0B`), acid-lime primary action highlights (`#C6F36A`), deep forest-pine active server selection and active tabs (`#13322B`), a subtle cool-grey server directory (`#F7F8F7`), and a high-contrast white telemetry workspace (`#FFFFFF`) divided by `1px` structural hairlines (`#E6E8E7`) instead of heavy shadows or nested boxes.

To uphold `antislop` honesty rules (R-23, R-24, R-38), non-existent mock sections from the reference graphic (`Finances`, `Backups`, `Firewall`, and the fictional `Rayna Franci` avatar) are replaced with real `home-panel` views and the authenticated operator's real username.

### Antislop Dials
- **ENERGY: 2** (High-contrast obsidian + forest pine + acid-lime precision console; restrained, purposeful accent placement.)
- **RHYTHM: 2** (Asymmetric three-column workspace: Info + stepped sparklines on top, mirrored Bandwidth + circular Traffic ring in the middle, horizontal Docker progress list at the bottom.)
- **MOTION: 1** (Crisp CSS hover/focus transitions and active state feedback only; zero decorative pulses, bounces, or endless loops; honors `prefers-reduced-motion: reduce`.)

## 2. CSS Custom Properties (`:root` Tokens)

```css
:root {
  /* Navigation Rail (Obsidian) */
  --rail-bg: #0B0C0B;
  --rail-surface-hover: #171A18;
  --rail-fg: #F4F6F5;
  --rail-brand: #A6B0AC;
  --rail-divider: #202421;

  /* Acid-Lime Accent (Active Rail Item & Primary CTA) */
  --accent-lime: #C6F36A;
  --accent-lime-hover: #B9E85A;
  --accent-lime-ink: #0B0C0B;

  /* Forest Pine (Selected Server, Active Tab, Primary Telemetry) */
  --pine-deep: #13322B;
  --pine-hover: #194138;
  --pine-pill-bg: #1E433B;
  --pine-pill-fg: #D7E5E0;
  --pine-muted: #B7CBC4;
  --pine-chart: #0E5245;
  --pine-line: #225246;
  --pine-area-fill: rgba(14, 82, 69, 0.08);
  --pine-upload: #486860;
  --pine-upload-fill: rgba(72, 104, 96, 0.08);

  /* Light Workspaces & Surfaces */
  --list-bg: #F7F8F7;
  --list-hover: #EDF0EE;
  --canvas-bg: #FFFFFF;
  --surface-subtle: #EFF1F0;
  --surface-subtle-hover: #E3E7E5;
  --pill-bg: #E8ECEA;
  --pill-fg: #3E4A45;
  --track-bg: #E6E8E7;

  /* Typography & Structural Borders */
  --ink-primary: #111614;
  --ink-secondary: #525E59;
  --border-hairline: #E6E8E7;
  --border-control: #727F7A;

  /* Semantic Status */
  --status-ok: #0E5245;
  --status-warn: #9A5B00;
  --status-danger: #B91C1C;
  --badge-alert-bg: #C92A2A;
  --badge-alert-fg: #FFFFFF;

  /* Radii & Spacing */
  --radius-none: 0px;
  --radius-xs: 2px;
  --radius-sm: 4px;
  --radius-full: 9999px;

  /* Typography */
  --font-sans: "Plus Jakarta Sans", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --font-mono: ui-monospace, "SFMono-Regular", "JetBrains Mono", Menlo, Consolas, monospace;
}
```

## 3. Verified WCAG AA Contrast Pairs

Every pairing below was computed using `antislop-human/contrast-check.py` (WCAG 2.x relative luminance formula). Thresholds: `>= 4.5:1` for normal text, `>= 3.0:1` for large text (18px+) and non-text UI boundaries/chart strokes (WCAG 1.4.11).

| Usage | Foreground | Background | Ratio | Verdict |
|---|---|---|---|---|
| Rail nav text | `#F4F6F5` | `#0B0C0B` | `18.05:1` | PASS (Normal & Large) |
| Rail brand mark / tagline | `#A6B0AC` | `#0B0C0B` | `8.80:1` | PASS (Normal & Large) |
| Rail active item & `+ ADD SERVER` | `#0B0C0B` | `#C6F36A` | `15.33:1` | PASS (Normal & Large) |
| Rail alert count badge | `#FFFFFF` | `#C92A2A` | `5.46:1` | PASS (Normal & Large) |
| Workspace primary text | `#111614` | `#FFFFFF` | `18.28:1` | PASS (Normal & Large) |
| Server list primary text | `#111614` | `#F7F8F7` | `17.17:1` | PASS (Normal & Large) |
| Workspace secondary text | `#525E59` | `#FFFFFF` | `6.77:1` | PASS (Normal & Large) |
| Server list secondary text | `#525E59` | `#F7F8F7` | `6.35:1` | PASS (Normal & Large) |
| Server spec pill (unselected) | `#3E4A45` | `#E8ECEA` | `7.76:1` | PASS (Normal & Large) |
| Selected server title & active tab | `#FFFFFF` | `#13322B` | `13.83:1` | PASS (Normal & Large) |
| Selected server IP / subtitle | `#B7CBC4` | `#13322B` | `8.13:1` | PASS (Normal & Large) |
| Selected server spec pill | `#D7E5E0` | `#1E433B` | `8.42:1` | PASS (Normal & Large) |
| Action buttons (`STOP`, `RESTART`, `⋮`) | `#111614` | `#EFF1F0` | `16.11:1` | PASS (Normal & Large) |
| Traffic ring & OK status text | `#0E5245` | `#FFFFFF` | `9.08:1` | PASS (Normal & Large) |
| CPU / RAM / Download chart stroke | `#225246` | `#FFFFFF` | `8.89:1` | PASS (Normal & Non-text) |
| Upload chart stroke | `#486860` | `#FFFFFF` | `6.13:1` | PASS (Normal & Non-text) |
| Focus ring on rail & pine row | `#C6F36A` | `#13322B` | `10.82:1` | PASS (Non-text >= 3.0) |
| Focus ring on white workspace | `#0E5245` | `#FFFFFF` | `9.08:1` | PASS (Non-text >= 3.0) |
| Warning status text | `#9A5B00` | `#FFFFFF` | `5.43:1` | PASS (Normal & Large) |
| Danger status text | `#B91C1C` | `#FFFFFF` | `6.47:1` | PASS (Normal & Large) |
| Control/input border on canvas | `#727F7A` | `#FFFFFF` | `4.17:1` | PASS (Non-text >= 3.0) |
| Control/input border on list | `#727F7A` | `#F7F8F7` | `3.92:1` | PASS (Non-text >= 3.0) |
| Control/input border on subtle btn | `#727F7A` | `#EFF1F0` | `3.68:1` | PASS (Non-text >= 3.0) |

## 4. Theme Choice Rationale (R-21 & R-37)

The owner provided an explicit screenshot featuring a signature **hybrid obsidian-rail + crisp-light-canvas theme** (rather than a dual light/dark toggle). Preserving this exact visual balance avoids diluting the reference identity. All components and contrast ratios are engineered specifically around this hybrid palette.

## 5. Typography Scale

`home-panel` loads zero external font CDNs so offline homelab LAN deployments never block render or fail CSP. System geometric sans (`--font-sans`) renders crisp labels, while `--font-mono` with `font-variant-numeric: tabular-nums` aligns live CPU percentages, IP addresses, PIDs, and traffic counters without horizontal jitter.

- **Page / Section Heading (`h1` / `h2`):** `18px` (`1.125rem`), weight `600`, line-height `1.3`
- **Card Title:** `15px` (`0.9375rem`), weight `600`, line-height `1.35`
- **Body & Table Cells:** `13.5px` (`0.84375rem`), weight `400/500`, line-height `1.45`
- **Metadata / Axis Labels / Spec Pills:** `12px` (`0.75rem`), weight `500`, line-height `1.35`
- **Hero Gauge Center Value (`Traffic usage` %):** `24px` (`1.5rem`), weight `600`, tabular numerals

## 6. Three-State Responsive Layout

1. **Desktop (`>= 1120px`):**
   - Fixed three-column grid: `200px` obsidian rail + `280px` server list column + `1fr` workspace.
   - Workspace internal grid:
     - Top bar (`48px` height): `Overview`, `Processes <N>`, `Storage & Sensors` tabs flush-left, per-server `Settings` gear button flush-right, separated by a `1px` `--border-hairline` bottom border.
     - Upper 2-column split: Left `300px` `Info` panel; Right `1fr` stacked `CPU usage` and `RAM usage` stepped charts.
     - Middle 2-column split: Left `1.6fr` mirrored `Bandwidth` chart; Right `1fr` `Traffic usage` circular ring gauge.
     - Bottom full-width panel: `Docker containers` (`All | Active | Shutdown`) or explicit unavailable state.
2. **Tablet (`768px` to `1119px`):**
   - Rail compacts to `68px` icon rail with tooltips/accessible labels (`aria-label`) plus a clear `Servers` drawer toggle button (`>= 44x44px`) so the server list opens as an accessible slide-over sheet (`Escape` closes and returns focus to trigger).
   - Upper `Info` + CPU/RAM stack cleanly into a balanced 2-column or single-column grid without cramping sparklines.
3. **Phone (`< 768px`):**
   - Sticky compact header (`52px`) containing `home-panel` title, labeled `Menu` button, and labeled `Servers` button (`>= 44x44px` tap targets, `8px` gap).
   - Navigation rail and Server list open as accessible modal drawers (`Escape` closes, focus trapped).
   - Workspace tabs scroll horizontally only inside their own nav strip if needed (never triggering page-level horizontal overflow) with `>= 44px` tap height.
   - All workspace cards (`Info`, `CPU usage`, `RAM usage`, `Bandwidth`, `Traffic usage`, `Docker containers`) stack vertically in a single column (`100%` width, zero horizontal overflow, clean reflow at `200%` zoom).

## 7. Component & Visualization Rules

- **Hairline Grid Construction:** Panels share `1px solid var(--border-hairline)` borders cleanly instead of stacked rounded cards with drop shadows. Only modal dialogs and mobile/tablet slide-over drawers carry a subtle elevation shadow (`0 12px 32px rgba(11, 12, 11, 0.16)`) to separate overlay layers from the canvas.
- **Info Card & Controls:**
  - Two-column key/value table (`OS`, `CPU`, `Memory`, `Storage`, `IP`, `Temp`, `Uptime`).
  - Bottom action row: `<button type="button">` for `STOP` (with power icon), `RESTART`, and `⋮` (more options: Edit server, Rotate token, Delete server).
  - Clicking `STOP` or `RESTART` opens a confirmation dialog clearly stating: *"Dry-run mode: this queues a simulated stop/restart command to the client audit log without shutting down the host OS."*
- **Stepped Area Charts (`CPU usage`, `RAM usage`):**
  - Inline `<svg>` rendered with crisp stepped (`step-after`) paths (`1.5px` `--pine-line` stroke + subtle `--pine-area-fill` fill), dashed horizontal baseline reference lines, and live right-side scale labels (`current %` and `min %`).
- **Mirrored Bandwidth Chart (`Bandwidth`):**
  - Inline `<svg>` split across a central horizontal baseline: `download` peaks upward in `--pine-line` with live Mbps label on right; `upload` peaks downward in `--pine-upload` with live Mbps label on right.
- **Traffic Usage Ring Gauge (`Traffic usage`):**
  - Inline `<svg>` circular arc (`270deg` open-bottom sweep matching screenshot, `7px` stroke width, `#E6E8E7` track, `--pine-chart` active arc) with centered percentage (`67%` style) and `used / quota` subtitle.
- **Docker Containers Panel:**
  - Filter tabs (`All`, `Active`, `Shutdown`) as real `<button type="button" aria-pressed="...">` controls.
  - Two-column container grid on desktop (`1fr 1fr`), single column on narrow screens, showing container name, short ID, and horizontal thin progress bars for `CPU: X%` and `RAM: Y%`.
- **HTOP Processes View (`Processes <N>`):**
  - Top resource bar (Tasks total/running, CPU%, RAM%, 1m/5m/15m Load).
  - Filter input (`<label for="proc-filter">`) + `Pause` / `Resume` live toggle button.
  - Sortable table (`PID`, `USER`, `STATE`, `CPU%`, `MEM%`, `RSS`, `COMMAND`) with `aria-sort` attributes on active header button and monospace tabular values.

## 8. Required UI States & Accessibility

- **Empty State:** When zero servers exist, the workspace displays a focused onboarding prompt explaining how to add a server and providing a primary `+ ADD SERVER` button.
- **Pending Server State:** Shows server name, copyable setup snippet reminder, and explicit message waiting for first agent heartbeat.
- **Offline / Shutdown Server State:** Clearly badges the server as `Shutdown / Offline` with `last_seen_at` timestamp and retains last known profile/historical metrics without inventing live points.
- **Unavailable Sensor / Docker State:** Displays `Unavailable (<reason>)` in plain text (never `0 C` or fake container rows).
- **Error / Reconnect State:** Inline banner with error cause and working `Retry` button (`<button type="button">`).
- **Keyboard & Focus:** Every button, link, tab, input, and table sort header uses native HTML semantics, shows `cursor: pointer` when enabled, and displays a `2px solid` high-contrast `:focus-visible` ring (`#0E5245` on light surfaces, `#C6F36A` on dark rail/pine surfaces).

## 9. R-31 Design Rationale Ledger

| Decision | One-Line Reason |
|---|---|
| Obsidian rail (`#0B0C0B`) + white canvas (`#FFFFFF`) | Anchors persistent server-fleet navigation separately from dense telemetry charts, matching the owner's screenshot. |
| Acid-lime (`#C6F36A`) restricted to active nav & `+ ADD SERVER` | Keeps the single bright accent focused on current location and the primary onboarding action. |
| Forest pine (`#13322B`) for selected server & active tab | Creates unmistakable contrast (`13.83:1`) between the active target host and inactive rows. |
| `1px` hairline grid instead of shadowed cards | Fits maximum telemetry density (Info, CPU, RAM, Bandwidth, Traffic, Docker) into one viewport without nested-box clutter. |
| Inline SVG charts with zero external chart dependencies | Keeps the dashboard instant-loading offline on local homelabs with strict `script-src 'self'` CSP. |
| System geometric sans + tabular monospace numerals | Prevents live-updating percentages, PIDs, and Mbps readouts from shifting horizontally on 2-second ticks. |

