# home-panel

Self-hosted Node.js dashboard for monitoring Linux server condition, health, and live telemetry (CPU, RAM, all mounted disks, network traffic, and temperature) across desktop, tablet, and phone screens.

## Documentation Index

- [PRD.md](./PRD.md): Product scope, metric cards, health thresholds, and responsive desktop/tablet/phone graph rules.
- [ARCHITECTURE.md](./ARCHITECTURE.md): Zero-dependency Node.js module structure, `/proc` and `/sys` collectors, SSE/HTTP contract, and frontend state flow.
- [DESIGN.md](./DESIGN.md): Approved design direction, WCAG AA light/dark Tailwind CSS tokens, Apple-style squircle controls, typography, and three-state responsive layout.
- [AGENTS.md](./AGENTS.md): Engineering standards, UI/accessibility rules, verification commands, and tracking workflow.
- [DEVELOPMENT-PART.md](./DEVELOPMENT-PART.md): Part-by-part implementation roadmap, checklists, development log, and decision ledger.

## Prerequisites & Status

- **Runtime:** Node.js `>= 20.0.0` LTS on a Linux target host.
- **Status:** Part 1 complete; ready for Part 2 (Ring Buffer, HTTP Server & Live SSE Stream).
