# Elysium Vault frontend review

The standalone homepage introduces personal vaults and opens the app at Earn. Earn presents Mainnet availability, the planned USDC and HYPE products, and external market observations. Horizontal navigation links to Markets, My vaults, Activity, Security, and Documentation. Strategy details identify the external venue and explain why allocation remains closed. Security and Documentation describe custody and the unaudited status.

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

Body text uses Manrope and headlines use Newsreader. Both fonts are served locally under the SIL Open Font License. Primary actions use black. Market rows emphasize the assets, liquidity, indicative APR and eligibility. Provider names and source links are available in the risk drawer and monitored-venue disclosure. Narrow layouts place liquidity and observation age inside the remaining columns.

The homepage uses an original vector vault iris animation. The workspace animates route entry, the mobile menu, dialogs, and real table reordering. Reduced-motion preferences show the finished artwork and disable CSS and table animations. Transaction confirmation, errors and warnings use the existing flow. The public wallet dialog explains availability. The injected connector remains available only in the existing supported development and testnet modes.

## Review locally

Use the pinned workspace Node and pnpm versions. These PowerShell commands start the local read-only review. The Vite development proxy forwards the existing discovery read paths to the production Worker.

```powershell
$env:ELYSIUM_PREVIEW_PROXY = '1'
$env:VITE_DISCOVERY_API = 'http://127.0.0.1:51939'
pnpm --filter @elysium/web dev --port 51939 --strictPort
```

Set `REDESIGN_PREVIEW_URL` to that loopback URL and run `pnpm exec playwright test tests/browser/redesign.spec.ts`. Set `REDESIGN_SCREENSHOTS` to capture each route and dialog at 1920×1080, 1440×900, 1280×800, 768×1024 and 390×844. The compiled-beta check uses `REDESIGN_BUILD_URL` for a separately served public build and authentic Worker responses through a test-only loopback CORS adapter. The wallet checks require a separate `VITE_MODE=local` dev server and a disposable Anvil Mainnet fork.

Earn is the default app entry from the homepage. The earlier bookmarked routes still resolve, including Overview, Explore Vaults, transaction routes, Strategies, Analytics and Settings. Direct access to unavailable controls resolves to explicit availability information.
