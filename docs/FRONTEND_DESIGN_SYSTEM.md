# Elysium Vault frontend design system

The redesign uses a compact financial workspace with neutral blue-gray surfaces and a distinct Elysium wordmark. The landing preview reuses the live market table and keeps the public beta’s release status next to network health.

## Tokens and typography

`apps/web/src/style.css` defines the shared palette. Canvas `#101114`, sidebar `#18191D`, elevated `#1C1D22`, hover `#23252B`, selected `#292B34`, and border `#292B32` define surface hierarchy. Use `#EDEDEF` for primary text and `#A0A1AB` for supporting text. Reserve `#777984` for low-emphasis decoration. Accent `#5E6AD2` identifies primary actions and `#707BDF` highlights focus and hover. Success, warning, and error use `#62B58C`, `#D4A35A`, and `#D96B76` with accompanying text.

Inter Variable 4.1 is served locally. Its OFL is included under `apps/web/public/fonts`. Financial values use tabular numbers, and addresses, hashes, and chain identifiers use the system monospace stack. Typical sizes are 13–14 px for interface text, 11–12 px for metadata, 28 px for application titles, and up to 74 px for the landing headline. The 4 px spacing grid uses 6 px surface radii, 160 ms navigation transitions, and reduced-motion overrides. Lucide icons ship through the pinned package, with its license in the production build’s third-party notices.

## Components

| Use | Component or pattern |
| --- | --- |
| Navigation | `Workspace` provides the sidebar, breadcrumbs, responsive drawer, and command palette. Use Ctrl+K or Cmd+K, arrows to select, Enter to open, and Escape to close. The market tabs link to the explorer and strategy research views. |
| Actions and forms | Use `.button` with `primary`, `secondary`, or `ghost`. `IconButton` supplies a written accessible name and title. Pair fields with labels. Native selects handle small sets of options. |
| Financial information | `Metric` preserves verified zero values. Use an em dash or “Unavailable” for missing evidence. Tables keep real headers and expose horizontal scrolling inside their region where needed. Chart containers show an empty or loading state before rendering chain data. |
| Market evidence | `YieldDiscovery` handles category and eligibility filters, allocation sizing, sortable columns, and a detail drawer. Use `compact` for dashboard and landing previews. The drawer retains history and risk explanations. |
| Status and feedback | `Status` pairs color with written state. `Skeleton` labels loading, `Empty` supports retry or recovery, and transaction feedback uses a live region with a receipt check when confirmation is uncertain. |
| Dialogs | `Dialog` uses native focus containment and returns focus to the opener. Desktop market evidence opens as a right drawer. Transaction confirmation becomes a bottom sheet on narrow screens. |

## Routes

Landing, Overview, My vaults, Explore vaults, Create vault, Deposit & withdraw, Strategies, Markets, Analytics, Activity, Security & risk, Documentation, Settings, and Emergency withdrawal. Existing hash URLs remain valid. Markets has its own route. Strategies keeps the market explorer along with protocol-level availability and deployment sources.

## Review locally

Use the workspace-pinned Node and pnpm versions. In a PowerShell session at the repository root, start the loopback-only preview. The preview proxy forwards the two existing discovery read paths to the public Worker. The public Worker’s CORS and deployment settings remain under the existing release configuration.

```powershell
$env:ELYSIUM_PREVIEW_PROXY = '1'
$env:VITE_DISCOVERY_API = 'http://127.0.0.1:51939'
pnpm --filter @elysium/web dev --port 51939 --strictPort
```

Open `http://127.0.0.1:51939`. For browser verification, set `REDESIGN_PREVIEW_URL` to that URL. Set `REDESIGN_SCREENSHOTS` to an output directory to capture all 14 routes at 1440, 1920, 768, and 390 px. The compiled-beta test requires `REDESIGN_BUILD_URL` pointed at a separately served build. The browser test adjusts CORS in its own request handler for loopback verification. It uses real read responses from the existing public Worker. The wallet regression requires a separate `VITE_MODE=local` dev instance and a disposable Anvil fork.

```powershell
pnpm exec playwright test tests/browser/redesign.spec.ts
```

## Changed files

| Area | Files |
| --- | --- |
| App and components | `apps/web/src/App.tsx`, `Landing.tsx`, `Workspace.tsx`, `Ui.tsx`, `YieldDiscovery.tsx`, and `LendingMarkets.tsx` |
| Design and assets | `apps/web/src/style.css`, `apps/web/index.html`, `apps/web/public/fonts/inter-variable.woff2`, and `apps/web/public/fonts/Inter-OFL.txt` |
| Client tooling | `apps/web/package.json`, `apps/web/vite.config.ts`, and `pnpm-lock.yaml` |
| Browser verification | `playwright.config.ts`, `tests/browser/redesign.spec.ts`, `tests/browser/release.spec.ts`, and `tests/browser/ui.spec.ts` |
