# Elysium Vault frontend review

The light-only workspace uses locally bundled Inter, neutral surfaces, compact navigation, and exact financial values. Landing, Overview, and Explore Vaults introduce the planned USDC and HYPE vaults and the owner withdrawal model. External observations live in Markets, with market-level reasons in the detail drawer. Strategies explains why allocation remains closed and identifies the external venue for the USDC lending research. Security and Documentation describe the custody model and unaudited status.

## Data source audit

| Display | Source and checks |
| --- | --- |
| Network status | The production Worker `/network` response must identify chain `99901`, a recognized connectivity state, a numeric block, and a plausible timestamp. Local review can check the configured RPC directly. Last-known blocks retain their freshness warning. |
| Market names, liquidity, indicative APR, execution quotes and events | The production Worker `/discovery` feed uses Elysium RPC. The UI checks chain and release status, contract and block identity, timestamps, and expected numeric field types. Liquidity and APR columns render only if there is applicable evidence. Null stays unavailable and a verified zero remains zero. Rates and cash belong to the market at its observation block. |
| Eligibility and required liquidity | `classifyOpportunity` still applies the same policy to the selected screening size. The market table labels incomplete qualification **Under review** and stale observations, unavailable venues, failed liquidity, unqualified pricing and negative net screening outcomes **Unavailable**. A passing screen remains under review because production allocation is disabled. The drawer shows the original screening decision, reasons, and applicable failed thresholds. The screening input cannot trigger a transaction. |
| Market history | The production Worker `/discovery/history` endpoint reads stored D1 observations. Entries must match the market ID, chain, contract and block. The indicative APR chart requires at least two observed rates and leaves gaps for unavailable rates. Market-level borrow-interest event windows can overlap. |
| Vault balances, activity and performance | Vault queries use the verified factory and SDK chain reads. Activity uses confirmed events, and the charts derive sums from those events in the displayed block window. Mainnet shows an availability state because it has no production vault deployment through the app. |
| Wallet and transaction lifecycle | The injected wallet UI and status reflect the existing validation, simulation, submission and receipt flow. A successful confirmation requires a real receipt from the isolated supported deployment. |
| Asset identity | `verified-assets.json` holds token names, addresses and decimals rechecked against Elysium chain `99901`, block `15639824`. Pairs come from reported token addresses, confirmed Kinlend market keys, or pinned pool keys. It contains identity metadata only. [Asset coverage report](ASSET_BRAND_COVERAGE.md) |

The prior bundled Kinlend balances and rates were removed from the frontend. Historical protocol evidence files remain in the repository for the existing backend and research. Test fixtures are used by local automated checks only.

## Brand assets

`asset-branding.json` records the chosen artwork, its source and the allowed context. The locally served marks identify HYPE, WHYPE using the underlying HYPE mark, USDC, kHYPE, KNTQ, Aero and RamsesX. The two slots in a verified pair always show the respective symbol and either its mark or an accessible unavailable-logo indicator. Documentation provides attribution. [Asset coverage report](ASSET_BRAND_COVERAGE.md)

## Interface and motion

Application text uses 13–14 px Inter, supporting labels use 12 px, and page titles use 28 px on desktop. Financial text uses tabular numerals. Primary actions use the black button token. Row eligibility uses neutral labels and the drawer explains the material risks. Market columns align comparable figures and move protocol, liquidity and freshness into the row on narrow screens.

The workspace animates route entry, mobile navigation, desktop sidebar width, dialog opening and real table reordering. Landing headings and actions enter in sequence. The source and availability sections reveal once as they enter view. Verified changes animate the new exact string without interpolating prices or balances. Reduced-motion preferences disable CSS animation and the table’s programmatic motion. Transaction confirmation, errors and warnings are set by the existing flow.

## Review locally

Use the pinned workspace Node and pnpm versions. These PowerShell commands start the local read-only review. The Vite development proxy forwards the existing discovery read paths to the production Worker.

```powershell
$env:ELYSIUM_PREVIEW_PROXY = '1'
$env:VITE_DISCOVERY_API = 'http://127.0.0.1:51939'
pnpm --filter @elysium/web dev --port 51939 --strictPort
```

Set `REDESIGN_PREVIEW_URL` to that loopback URL and run `pnpm exec playwright test tests/browser/redesign.spec.ts`. Set `REDESIGN_SCREENSHOTS` to capture each route and dialog at 1920×1080, 1440×900, 1280×800, 768×1024 and 390×844. The compiled-beta check uses `REDESIGN_BUILD_URL` for a separately served public build and authentic Worker responses through a test-only loopback CORS adapter. The wallet checks require a separate `VITE_MODE=local` dev server and a disposable Anvil Mainnet fork.

The preserved routes are Landing, Overview, My Vaults, Explore Vaults, Create Vault, Deposit & Withdraw, Markets, Strategies, Analytics, Activity, Security, Documentation, Settings and Emergency Withdrawal. Public navigation prioritizes Overview, Explore Vaults, My Vaults, Activity, Markets, and Documentation. The detailed strategy screen is reachable from Markets and Security. Direct access to unavailable controls resolves to explicit availability information.
