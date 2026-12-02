# Redesign Notes — Per-Route Porting Guide for Codex

Read this alongside `App.redesigned.tsx`. It is the map for porting the
reference into the real `App.tsx`. Port route by route; verify each route
against `CHECKLIST.md` before moving on.

**Non-negotiable for every route:** same queries, same helpers, same
`execute()` / `previewFunding()` / `checkReceipt()`, same confirm flow,
same beta / testnet guards, same route names. Only markup, classes, and
the presentational components change. No new routes. No strategies /
allocation enabled. No transaction-logic change.

## Shell (applies to every route)

- Root: `<div className="shell">` (alias `.app-shell` also works).
  Grid: 248 px sidebar + content, 64 px top bar. Landing keeps the same
  shell; content max-width is 1180 px, centred.
- Top bar (`.topbar`): brand left (`.brand` + `.brandmark` — mint square,
  no logo image), `.top-actions` right: `NetworkStatus` (chain + Live /
  Stale / offline) then the `.account` pill or Connect button.
  Add the `.menu-button` (hamburger) as the first top-bar child; it only
  displays ≤ 760 px and toggles `.sidebar.is-open` + `.sidebar-backdrop`.
- Sidebar (`.sidebar`): sticky, `top: 64px`. Three `.nav-group`s with
  `.nav-group-label` — Workspace `[overview, explore, vaults, create]`,
  Intelligence `[strategies, analytics, history]`, Resources
  `[security, docs, settings]`. Active link: `aria-current="page"` +
  `.is-active` (2 px mint inset bar, `.panel` background). `fund` maps to
  the `vaults` nav item; `emergency` has no nav item (linked from security).
  Bottom: `.side-status` — deployment / RPC freshness summary, plain text.
- Mobile bottom nav (`.bottom-nav`): fixed, 5 items — Overview, Explore,
  Vaults, Analytics, History. Only ≤ 760 px. `aria-current="page"` on the
  active item. Content gets 96 px bottom padding on mobile so the nav
  never covers the last panel.
- Main (`.main`): 32 px padding desktop, 16 px mobile. Every route starts
  with `.page-heading` (`.eyebrow` + `h1` + optional `.page-sub`).

## Landing (`landing`, default)

- `.hero`: two columns (copy 1.15fr / emblem 0.85fr), 48 px gap, bottom
  hairline. Copy: eyebrow `Non-custodial yield · Elysium`, 44 px headline,
  17 px muted paragraph (max 520 px), `.actions` with primary
  (Explore vaults) + secondary (Read the docs).
- `.hero-emblem`: flat `.panel` tile, no illustration — mint glyph / wordmark
  only. If the real app has no emblem asset, render the `Glyph` component
  already in `App.tsx` at large size; do not invent an image.
- `.metrics`: 4-up `StatCard`s from the real deployment / network data.
  While loading, render `LoadingSkeleton` inside each card slot — never
  `0.00` presented as a live figure.
- `.landing-grid`: 3-up panels (what it is / how it works / security).
  Keep the copy that already exists; restyle only.
- `.protocol-list`: hairline-separated rows, no cards.

## Overview (`overview`)

- `.overview-head`: page heading left, network pill + date/range control right.
- Stat row: `StatCard`s (total value, deposits, withdrawals, executors or
  whatever the real `vault` query returns — do not invent a metric).
- Main chart in `.chart` with a title + range control. Recharts values from
  `tokens.chart` (stroke `#83E8BD`, width 1.5, fill `#29493C`, grid
  `#1D2B25`, axis 11 px `#8FA49A`).
- Secondary panels: recent activity (`history` rows, max 5) + vault summary.
  Loading: skeleton per panel.

## Explore (`explore`)

- Discovery list renders `YieldDiscovery` (redesigned) inside a
  `SectionPanel`. Venue coverage, screening reasons, and history samples
  use the redesigned presentation; the queries and validation are unchanged.
- Unavailable discovery: warn `Notice` + `EmptyState` (see the redesigned
  component). Do not render an empty table.
- `LendingMarkets` (redesigned) sits below discovery in its own panel with
  a sticky-header table.

## My Vaults (`vaults`)

- Table (`DataTable`) when vaults exist: name, asset, balance, status,
  action. Numbers right-aligned, tabular, mono addresses via `short()`.
- No vaults: `EmptyState` + primary action to `#/create`.
- Disconnected wallet: `EmptyState` + Connect — never a table of zeros.

## Create (`create`)

- `SectionPanel` + `.form-panel`: fields keep their existing names and
  validation. Confirm opens `ConfirmDialog` (the `.preview` dialog):
  `dl` rows for asset, amount, executor, fees — values from the existing
  preview logic. Confirm calls the existing `execute()` path for
  `createVault`; `TxStatus` shows pending → confirmed / failed.

## Fund (`fund`)

- `SegmentedControl`: Deposit / Withdraw / Withdraw all, bound to the
  existing `action` state (`deposit | withdraw | all`).
- `AmountField`: bound to `amount`; asset label from `assetPicker()`;
  `Max` fills the real balance; hint shows balance / allowance note.
- Native HYPE toggle (`native` state) stays as the existing `.check`
  control, restyled.
- Preview: `.preview` `dl` from `previewFunding()` — unchanged figures.
- Confirm: `ConfirmDialog`; on confirm, the existing `execute()` runs
  (approve exact allowance → deposit for USDC; `depositNative` for HYPE;
  `withdraw` / `withdrawAll`). `TxStatus` under the form.
- `depositBlocked` (testnet pause): warn `Notice` replaces the confirm
  button's enabled state — the button is not shown as enabled-then-failing.

## Strategies (`strategies`)

- List + policy panel (allocation, withdrawal buffer, max utilization,
  max slippage, horizon) — copy unchanged in meaning, restyled.
- **Allocation stays disabled.** No new button, no new route, no
  `productionEnabled` change. If the old UI showed a disabled allocation
  control, keep it disabled with the same explanation.

## Analytics (`analytics`)

- Performance chart from the real `performance` query
  (`Exited` / `PartiallyExited` / `Claimed`). Same `.chart` rules as Overview.
- Supporting table of events (type, amount, time) via `DataTable`.
- No performance data: `EmptyState`, not a flat zero line.

## History (`history`)

- `DataTable` (or `.history` rows) from real `records` (last 2000 blocks).
  Columns: type, asset, amount (right, tabular), hash (mono link), time.
- Empty: `EmptyState`. Loading: `LoadingSkeleton`.

## Security (`security`)

- Risk panel with `RiskBadge`s (full text labels), deployment / factory
  verification status, pause status (`registryPause`), and the
  `YieldDiscovery` `riskOnly` section.
- Emergency card: `link-panel` to `#/emergency`, danger-adjacent copy,
  no alarmist styling.
- Keep every security guard and disclosure that already exists.

## Docs (`docs`)

- `.prose` container, max 720 px. Headings, code blocks, and links restyled
  only. Content unchanged.

## Emergency (`emergency`)

- `SectionPanel` + `.form-panel` with the existing `emergencyMinimum` input.
- Confirm: `ConfirmDialog` with `danger` variant; `emergencyExit(floor,
  tip + 300s)` unchanged. Backdrop click / Cancel aborts, no transaction.
- Warn `Notice` at the top explaining what emergency exit does (existing copy).

## Settings (`settings`)

- `SectionPanel`s for network / mode / wallet. Values come from the
  existing config and queries. No new setting that enables a disabled
  production feature.

## States (every route)

- **Loading:** `LoadingSkeleton` per panel.
- **Empty:** `EmptyState` with one action.
- **Unavailable:** warn `Notice` + `EmptyState`.
- **Error:** danger `Notice` + retry (re-run the existing query via
  `refetch` where the real code already exposes it; do not add new
  retry machinery that changes query behaviour).
- **Stale:** `NetworkStatus` shows `Stale Ns`; data stays visible.
- **Beta read-only:** signing actions replaced by the read-only `Notice` +
  source-code link (existing `walletActions` behaviour). Never a
  disabled-looking primary button.
- **Wrong network:** warn `Notice` in the page head + gated actions.

## Back-compat classes

The replacement `style.css` restyles every legacy class name; do not rename
classes in `App.tsx` unless the reference file already does so — and if it
does, the old name must still work (the stylesheet defines both). The full
legacy list is in `README-CODEX.md` §8 and in the `style.css` header.
