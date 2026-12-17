# Design Direction & Tokens: home-panel

**Status:** Approved (2026-12-17; Tailwind CSS palette, Apple-style squircle buttons/inputs, and login screen confirmed by owner).
**Date:** 2026-12-17

## 1. Design Read & Liveliness Dials

> Reading this as: real-time Linux server monitoring dashboard for self-hosted and homelab operators, in an industrial instrument-panel style, dial `ENERGY 1 / RHYTHM 2 / MOTION 1`.

- **ENERGY: 1** (calm, high-legibility instrument readout suited to both bright daylight and dark server rooms)
- **RHYTHM: 2** (shared card grammar with deliberate layout breaks across compute, I/O + thermal, and full-width disk inventory)
- **MOTION: 1** (functional state transitions only: hover/active feedback and phone graph expand/collapse; zero ambient loops, pulses, or decorative animation; respects `prefers-reduced-motion`)

### Liveliness Levers

- **Focal point:** Top host health status badge paired with the primary numeric reading on each of the five cards.
- **Hierarchical contrast:** Large tabular numerals for live metric values, secondary weight for unit/sub-metrics, and muted captions for axis bounds and timestamps.
- **Structural whitespace:** Defined spacing scale separating the status strip from the card grid and separating cards cleanly (tighter register on phone viewports).
- **One deliberate accent:** Tailwind `teal-700` (`#0F766E`) in light mode and `teal-400` (`#2DD4BF`) in dark mode, reserved for active focus rings, primary control highlight, and primary chart strokes. Tailwind `amber-700` (`#B45309`) / `amber-400` (`#FBBF24`) appears solely as the secondary chart series for Network TX differentiation.
- **Identity motif:** Crisp 1px instrument borders, calibrated hairline ruler ticks along chart bounds, aligned `tabular-nums` values across every readout, and Apple-style squircle button corners (`--radius-button: 12px` with `corner-shape: squircle`).

## 2. Purpose-Gate Decision Log (R-31)

- **Tailwind CSS color palette (`slate` neutrals + `teal` accent + `green`/`amber`/`red` status):** Uses standard, well-calibrated Tailwind v3/v4 hex tokens in both light and dark themes without generic blue-purple gradients (R-01, R-21, R-29).
- **Apple-style squircle buttons (`--radius-button: 12px` + `corner-shape: squircle`):** Gives interactive buttons a distinct tactile shape compared to `10px` cards and `6px` inner bars, while preserving full `border-radius` fallback in browsers without `corner-shape` support (R-11).
- **Working Light / Dark toggle:** Monitoring dashboards are used at all hours, so both themes ship as first-class modes rather than forcing dark mode alone (R-21, R-34).
- **System sans + small tabular mono:** System sans keeps UI labels crisp at every zoom level; monospace is restricted to small tabular metrics and mount paths for vertical alignment, avoiding large monospace headings (R-06).
- **Varied card proportions (RHYTHM 2):** CPU and RAM share equal width, Network (dual-series) sits wider than Temperature, and All Disks spans full width to fit multi-mount rows cleanly instead of forcing five identical tiles (R-05, R-14).
- **Flat surfaces with 1px borders instead of heavy shadows/glass:** Keeps dense telemetry legible without floating card stacks or frosted blur layers (R-10, R-12).
- **Question-first chart titles:** Every graph states what it answers (for example, "CPU usage (%) over the last 10 minutes") so charts communicate rather than fill space.
- **Real non-pulsing state dot:** The header stream dot marks live, paused, reconnecting, or disconnected state paired with explicit text, with no glow and no endless pulse (R-13, R-19).
- **No decorative emojis or stock library icon clutter:** Status badges pair concise text with minimal geometric SVG state marks (`check`, `triangle`, `octagon`) where shape reinforces color (R-04).

## 3. Color System (Tailwind CSS Palette) & Verified WCAG AA Tokens

All colors use standard Tailwind CSS palette tokens (`slate`, `teal`, `amber`, `green`, `red`). Every pairing below was verified with `antislop-human/contrast-check.py` (normal text `>= 4.5:1`, UI boundaries/dots `>= 3.0:1`).

```css
:root {
  /* Tailwind CSS light tokens: slate-50, white, slate-100, slate-900, slate-600, slate-200, slate-500 */
  --bg: #F8FAFC;
  --surface: #FFFFFF;
  --surface-subtle: #F1F5F9;
  --text-primary: #0F172A;
  --text-muted: #475569;
  --border: #E2E8F0;
  --border-strong: #64748B;
  /* Tailwind teal-700, white, amber-700 */
  --accent: #0F766E;
  --accent-ink: #FFFFFF;
  --series-primary: #0F766E;
  --series-secondary: #B45309;
  /* Tailwind green-800/100/700, amber-800/100/700, red-800/100/700 */
  --status-ok-fg: #166534;
  --status-ok-bg: #DCFCE7;
  --status-ok-dot: #15803D;
  --status-warn-fg: #92400E;
  --status-warn-bg: #FEF3C7;
  --status-warn-dot: #B45309;
  --status-crit-fg: #991B1B;
  --status-crit-bg: #FEE2E2;
  --status-crit-dot: #B91C1C;
  /* Radius scale: inner badges/bars, cards, and Apple-style squircle buttons */
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-button: 12px;
}

[data-theme="dark"] {
  /* Tailwind CSS dark tokens: slate-900, slate-800, slate-700, slate-50, slate-300, slate-400 */
  --bg: #0F172A;
  --surface: #1E293B;
  --surface-subtle: #334155;
  --text-primary: #F8FAFC;
  --text-muted: #CBD5E1;
  --border: #334155;
  --border-strong: #94A3B8;
  /* Tailwind teal-400, teal-950, amber-400 */
  --accent: #2DD4BF;
  --accent-ink: #042F2E;
  --series-primary: #2DD4BF;
  --series-secondary: #FBBF24;
  /* Tailwind green-300/900/400, amber-200/900/400, red-200/900/400 */
  --status-ok-fg: #86EFAC;
  --status-ok-bg: #14532D;
  --status-ok-dot: #4ADE80;
  --status-warn-fg: #FDE68A;
  --status-warn-bg: #78350F;
  --status-warn-dot: #FBBF24;
  --status-crit-fg: #FECACA;
  --status-crit-bg: #7F1D1D;
  --status-crit-dot: #F87171;
}
```

### Button & Form Control Shape (Apple-Style Squircle)

All interactive buttons (Sign in, Sign out, Pause/Resume, Theme toggle, Retry connection, and phone `.graph-toggle`) and form inputs use a continuous squircle corner profile rather than pill shapes or sharp rectangles:

```css
button,
input {
  border-radius: var(--radius-button);
  corner-shape: squircle;
}
```

`border-radius: 12px` provides the fallback in browsers that do not yet implement `corner-shape: squircle`.

### Measured Contrast Table

| Pairing | Light Ratio | Dark Ratio | Standard |
|---|---|---|---|
| `--text-primary` on `--bg` | `17.06:1` | `17.06:1` | Pass (`>= 4.5:1`) |
| `--text-primary` on `--surface` | `17.85:1` | `13.98:1` | Pass (`>= 4.5:1`) |
| `--text-muted` on `--surface` | `7.58:1` | `9.85:1` | Pass (`>= 4.5:1`) |
| `--text-muted` on `--bg` | `7.24:1` | `12.02:1` | Pass (`>= 4.5:1`) |
| `--accent` on `--surface` | `5.47:1` | `7.86:1` | Pass (`>= 4.5:1`) |
| `--accent-ink` on `--accent` | `5.47:1` | `7.77:1` | Pass (`>= 4.5:1`) |
| `--accent` focus ring on `--bg` | `5.23:1` | `9.59:1` | Pass (`>= 3.0:1`) |
| `--border-strong` on `--surface` | `4.76:1` | `5.71:1` | Pass UI (`>= 3.0:1`) |
| `--series-primary` on `--surface` | `5.47:1` | `7.86:1` | Pass UI (`>= 3.0:1`) |
| `--series-secondary` on `--surface` | `5.02:1` | `8.76:1` | Pass UI (`>= 3.0:1`) |
| `--status-ok-fg` on `--status-ok-bg` | `6.49:1` | `6.49:1` | Pass (`>= 4.5:1`) |
| `--status-warn-fg` on `--status-warn-bg` | `6.37:1` | `7.28:1` | Pass (`>= 4.5:1`) |
| `--status-crit-fg` on `--status-crit-bg` | `6.80:1` | `6.93:1` | Pass (`>= 4.5:1`) |
| `--status-ok-dot` / `warn-dot` / `crit-dot` on `--surface` | `5.02` / `5.02` / `6.47:1` | `8.40` / `8.76` / `5.29:1` | Pass UI (`>= 3.0:1`) |

## 4. Typography & Spacing Scale

- **Sans stack:** `"Segoe UI", -apple-system, BlinkMacSystemFont, "Liberation Sans", "Noto Sans", sans-serif`
- **Tabular telemetry stack:** `ui-monospace, SFMono-Regular, "Liberation Mono", "DejaVu Sans Mono", monospace` with `font-variant-numeric: tabular-nums`
- **Fluid scale:**
  - Page `<h1>` title: `clamp(1.125rem, 1rem + 0.6vw, 1.375rem)`
  - Primary card metric value: `clamp(1.5rem, 1.25rem + 1.1vw, 2.125rem)`
  - Card `<h2>` heading: `1rem` (`600` weight)
  - Body / secondary readout: `0.9375rem` (`15px`), chart captions `0.8125rem` (`13px`)
- **Spacing register:**
  - Phone (`< 640px`): `12px` page padding, `12px` grid gap, `14px` card padding
  - Tablet / Desktop (`>= 640px`): `20px` to `24px` page padding, `16px` grid gap, `18px` to `20px` card padding

## 5. Three-State Responsive Layout & Phone Graph Expansion

1. **Phone (`< 640px`):**
   - Single-column stack, zero horizontal overflow (`min-width: 0` on all grid children).
   - Graphs are collapsed by default so the phone screen shows real-time values at high scan density.
   - Each card renders a compact, borderless icon-only downward-arrow button (`<button type="button" class="graph-toggle" aria-expanded="false" aria-controls="graph-<metric>" aria-label="Show <metric> graph">`) in the card header (`44x44px` touch area), and tapping or clicking anywhere on the card body on phone viewports toggles its graph inline; multiple cards can stay expanded independently.
2. **Tablet (`640px` to `1023px`):**
   - Two-column grid: Row 1 (`CPU`, `RAM`), Row 2 (`Network`, `Temperature`), Row 3 (`All Disks` spanning 2 columns).
   - All five graphs render inline automatically; `.graph-toggle` is hidden (`display: none`) and removed from focus flow.
3. **Desktop (`>= 1024px`):**
   - Centered container (`max-width: 1360px`).
   - Row 1: `CPU` (`1fr`) + `RAM` (`1fr`).
   - Row 2: `Network` (`7fr`) + `Temperature` (`5fr`).
   - Row 3: `All Disks` spanning full width, displaying the per-disk breakdown alongside the aggregate usage graph.
   - All five graphs render inline automatically; `.graph-toggle` is hidden.

## 6. Accessibility, Interaction & Copy Standards

- **Document semantics:** `<html lang="en">`, unique `<title>`, `<header>`, `<main>`, `<footer>`, single `<h1>`, `<h2>` per card, zoomable viewport meta (`width=device-width, initial-scale=1`, never `user-scalable=no`).
- **Base interaction layer:** `cursor: pointer` on enabled interactive controls; `cursor: not-allowed` on disabled controls; `2px solid var(--accent)` `:focus-visible` outline with `2px` offset.
- **Motion safety:** Wrap transitions in `@media (prefers-reduced-motion: no-preference)`; keep duration short (`150ms`).
- **Honest UI state copy:**
  - Loading: `"Connecting to host metrics stream..."`
  - Empty graph (< 2 points): `"Collecting live samples. Graph appears after two readings."`
  - Unavailable temperature: `"No thermal sensors exposed by this host kernel (common on virtual machines or WSL2)."`
  - Stream error: `"Live metrics stream disconnected. Check that the home-panel service is running."` with a working `"Retry connection"` button.
  - Login screen (`/login`): Centered single-column card with `<h1>` ("Sign in to home-panel"), visible `<label for="username">` and `<label for="password">`, `min-height: 44px` fields and `"Sign in"` submit button, `"Signing in..."` loading state, inline error alert (`role="alert"`), and session-expired notice when redirected with `?expired=1` ("Your 1-hour session expired. Sign in again."). Focused inputs scroll into view on mobile keyboards.
