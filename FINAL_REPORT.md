# Elysium Vault release preparation

December 3, 2026. **NO-GO for Mainnet vaults and real-money yield.** The redesigned read-only site remains pending owner approval. The local candidate retains the approved light-mode UI and all 14 preview icons. The public bundle contains ten artwork entries and excludes the four preview-only links whose public-use rights are unresolved. Mainnet deposits, strategies, signing and fees remain disabled. [Release gates](docs/RELEASE_GATES.md) · [Independent audit package](docs/AUDIT_PACKAGE.md) · [User guide and legal drafts](docs/PUBLIC_GUIDE.md)

| Area | Result |
| --- | --- |
| Source and deployment | GitHub `main` matched the local `31e3036` baseline. GitHub `frontend-redesign` (`4db4c70`) diverged and changes mainnet wallet connection and design. The approved local branch was preserved, and no merge, push or deployment took place. The Solidity source tree is identical to the locked Phase 6 baseline. |
| Strategy | No production-approved strategy. Read-only RPC block `15819987` confirmed the Kinlend core and IRM hashes match the recorded deployment. The WHYPE/USDC market retained 77% LLTV and reported zero protocol fee. This does not qualify the same-market oracle or prove positive returns after costs. The Worker reported 377.912452 USDC of withdrawable market cash, 0.12% indicative APR and no verified net return. [Market evidence and economics](docs/RELEASE_GATES.md#strategy-evidence) |
| Automation | Read-only discovery, deterministic cost screening, simulation and local durable-state verification are available. Qualification now accounts for protocol and operating costs and rejects invalid execution history. Simulation reuse is scoped to its transport. Settlements, claims and emergency actions remain owner-only. Live rebalancing, compounding and signing are disabled. |
| Contract verification | Foundry passed 21 local checks, including 2,048 fuzz cases and 65,536 invariant calls, and eight pinned Elysium Mainnet fork checks covering canonical assets, real V3 positions, Kinlend allocation, interest, partial/full redemption, paused exits and failed illiquid settlement. These were fork transactions. Static analysis used the pinned compiler with all detectors visible. No independent review has occurred. |
| Dependencies and secrets | Patched transitive `ws` to `8.23.0` and the optional development `esbuild` dependency to `0.28.2`. The frozen install, full package audit and targeted rebuild passed. The history scan passed. Gitleaks candidates were manually classified as 12 loan token and 12 collateral token addresses, all from public on-chain evidence. |
| Unsigned rehearsal | Locked candidate estimates on disposable Anvil were 232,221 / 389,283 / 3,646,501 gas for the asset registry, strategy registry and factory. Total 4,268,005 gas, approximately **0.002136 HYPE** at the Mainnet gas quote of 500,550,000 wei from block `15818159`, before buffer. The unsigned bundle is local and includes only disposable rehearsal inputs. The successor is a separate design and has no finished implementation or gas figure. [Successor design](docs/PRODUCTION_RELEASE_DESIGN.md) |
| Infrastructure | Existing Pages and Worker responded successfully, with secure site headers and exact CORS for the approved public origin. Two network samples seven minutes apart showed block progress and tip ages of 5 and 49 seconds. The Worker reported dry-run heartbeats, one to seven upstream requests on those ticks, and 21 markets. D1 returned 12 Kinlend history records spanning 198 minutes. Account-wide quotas, billing and restoration remain unverified because Wrangler authentication had expired. Additional spend for this task was **$0**. No live transaction was broadcast. |

Targeted checks passed for the approved layout and market controls across desktop, tablet and mobile, the built public site’s read-only and outage-recovery behavior, and the isolated browser wallet flow on Anvil 31337. The wallet check exercised network switching, vault creation, native wrapping, exact approvals, partial and full withdrawals, confirmed history, executor authorization and revocation, and the emergency withdrawal entry. The disposable executor probe covered durable idempotency, same-nonce replacement, three confirmations and orphan recovery. The previous local manifest was restored after the browser run. Live testnet was skipped by owner decision.

## Historical Phase 6 security and yield preparation

December 2, 2026. Baseline `1980ac29e1c5ed83440ec13f186dd55c38f65613`. Implementation commit `b65942c399e42e83c0afbd04899c4c4ee51ea08c`. [GitHub repository](https://github.com/BoperEly/elysium-vault)

| Deliverable | Result |
|---|---|
| Experimental adapter | Kinlend USDC supply in the allowlisted WHYPE collateral market only, with a 100 USDC adapter cap and a 20% vault idle exposure cap. Fork block 14,825,990 exercised a **2.742724 USDC** supply for **2,742,723,032,708 shares**. Advancing the fork clock by 30 days, then partially and fully redeeming, realized **0.000024 USDC**. The fork also exercised minimum-proceeds enforcement and separately exited during a guardian pause after registry disablement. The adapter rejects construction on Mainnet. |
| Security and automation | The owner grants one capped allocation with minimum shares and an expiry. Grants are revocable and consumed atomically. Partial settlement, exit, emergency exit and rewards remain owner-only. Successful emergency exit clears allocation authority. Losses release excess pending fee reserves, and forced native value can be recovered to the immutable owner. Slither reports 21 vault results, seven existing ERC-4626 results and 11 experimental Kinlend results. [Security review](docs/SECURITY_REVIEW.md) · [Permissions](docs/PERMISSIONS.md) |
| Yield economics | The public comparison varies the liquidity buffer with allocation size, separates unverified prices and execution costs, and displays market-level cash, borrow interest and bad debt from historical D1 observations. Kinlend’s indicative 0.03% APR remains an observation. Uniswap V2 failed depth checks. The latest V3 quote still lacks independent pricing and a qualified unwind. No DEX adapter or verified positive net return is available. [Strategy risks](docs/STRATEGY_RISKS.md) |
| Production candidate | The review candidate is permanently closed to vault creation and strategy admission. It pins canonical assets, 1,000 USDC and 10 WHYPE caps, a common guardian and a review commitment. Constructor data and bytecode fingerprints were generated without signing. Loopback `eth_estimateGas` returned 232,221, 389,283 and 3,646,501 gas for the two registries and factory. The total of 4,268,005 gas is about 0.00214 HYPE at the observed Mainnet quote. [Deployment runbook](docs/DEPLOYMENT.md) |
| Cloudflare Free | Existing Pages project and Worker updated. Worker version `b95e0440-562d-4864-9ad0-f7300a309a22`, Pages deployment alias `f0323747`. Remote D1 grew from 52 to 59 observations across all nine venues, spanning 98 minutes and occupying 278,528 bytes at the second query. The post-deployment Worker returned chain 99901, live block 15,056,862, 21 market rows and a dry-run heartbeat with seven upstream requests. [Public beta](https://elysium-vault-5r9.pages.dev) · [Worker health](https://elysium-vault-api.boperely-elysium.workers.dev/health) |
| Infrastructure cost | $0 of additional Cloudflare infrastructure or RPC spend. The account returned zero subscriptions. No real HYPE was spent. The schedule remains one network check per minute and at most one market scan every two minutes, with additional backoff on failures. Upstream attempts are capped at 24 per tick. D1 storage metrics cover the existing database at verification. [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) |

Verification passed 21 local Foundry tests including 2,048 fuzz cases and 65,536 invariant calls, eight Mainnet fork tests, 21 targeted TypeScript tests, three hosted Edge browser tests and two local Edge browser tests. The Kinlend fork test verified that a simulated cash shortfall rejects redemption without erasing shares. The hosted browser verified the read-only gates, mobile layout, live chain observations, exact-origin CORS, error recovery, allocation comparison and historical display. The local browser used a disposable Anvil wallet to confirm funding, rejected an oversized withdrawal preview, and confirmed partial and full withdrawals and executor revocation. The standalone all-venue RPC test was skipped in the targeted unit run. Actual all-venue evidence came from the live production Worker and D1. TypeScript and targeted lint passed. [Security review](docs/SECURITY_REVIEW.md)

The owner skipped live testnet deployment. The phase generated no public-chain vault receipts. Production activation requires an independent review, approved pricing and liquidation evidence, a safe unwind at the intended size, acceptable all-in execution costs and explicit owner authorization for a separately reviewed release. Mainnet signing, deposits, fees and allocation remain disabled.

## Historical Phase 5 testnet readiness and RPC reliability

Verified December 2, 2026 against the published baseline `cff0f77251c13087946ed17486d4a38eb3e88786`.

| Deliverable | Result |
|---|---|
| Current public beta | The existing Pages release passed its two hosted browser tests, including live data and recovery. Mainnet remains read-only. [Public beta](https://elysium-vault-5r9.pages.dev) |
| Public Worker | Reliability update deployed as `f842bc8d-91ec-4b77-afae-a31e39e71a99`. `/network` returned block 15,022,234 with an age of 26 seconds. `/discovery` returned 21 observations. The remote history endpoint returned four Kinlend samples. A network-only scheduled tick used one upstream JSON-RPC batch. [Worker health](https://elysium-vault-api.boperely-elysium.workers.dev/health) |
| Testnet network | The official RPC returned chain 99801. Both token proxy runtimes, their implementations and the USDC beacon were verified. Test USDC is `0x7D29d8047B905000459c0E80c34a26CeedcB47b2`. Test WHYPE is `0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234`. The official faucet and explorer returned HTTP 429. A successful faucet claim remains unverified. [Kinetiq network settings](https://elysium.kinetiq.xyz/docs/connecting-to-elysium.md) |
| Testnet gas | The official RPC estimated 235,001 gas for AssetRegistry and 393,322 for StrategyRegistry using a disposable address. The fork estimated and used 3,191,854 gas for the factory. At the observed 100,000,000 wei per gas, the combined estimate is about 0.000382 test HYPE before buffer. Factory gas must be re-estimated with the actual registry addresses. |
| Live testnet deployment | Subsequently skipped by the owner. No live vault deployment addresses or transaction hashes exist for this release. The verified test asset evidence is recorded, and `approvedDeployment` is null. |
| Testnet website | The isolated build and Cloudflare Pages configuration are prepared. The unapproved manifest passed a browser test with vault creation disabled. A public URL requires separate approval. |
| Cost | $0 in this phase. The existing Worker, Pages site and D1 database were reused. There were no active Cloudflare subscriptions and no real HYPE was spent. |

The Worker retains last-known-good block and market samples in D1. It checks chain identity and freshness, bounds upstream attempts at 24 per invocation, uses batches where supported, and persists exponential provider cooldowns and `Retry-After` deadlines. The minute trigger keeps the network tip fresh for the existing Pages app. Market scans run at most every two minutes and back off to four or eight minutes after failures. The deployed service has demonstrated successful persistence. Sustained coverage still depends on shared providers.

Targeted TypeScript and lint checks, 13 Vitest tests, four Foundry tests and two hosted browser tests passed. A separate browser rehearsal against a loopback Anvil fork of chain 99801 passed wallet connection and switching, vault creation, native HYPE wrapping, exact WHYPE and USDC approvals and deposits, partial and full withdrawals, executor authorization and revocation, paused idle recovery, and confirmed event history. The rehearsal used verified test asset code and a disposable USDC balance. All rehearsal receipts belong to the local fork.

The official faucet was the preferred source of test HYPE. Quicknode advertises free test HYPE subject to a mainnet-balance check, so it was excluded for the testnet-only wallet. Kinetiq’s testnet bridge lists a route for existing HyperEVM Testnet HYPE. Faucet and bridge completion remain unverified. [Kinetiq testnet bridge](https://elysium.kinetiq.xyz/testnet-bridge) · [Quicknode faucet requirements](https://faucet.quicknode.com/elysium/testnet)

The 19 vault and seven adapter findings were reviewed against unchanged contract source. Added regressions verify the executor cannot perform full or partial exit, emergency exit, or reward claims. The browser validates test asset proxy wiring, the approved deployment receipts and exact allowances before signing. Testnet and mainnet allocation guards remain in place. Owner exits and strategy reward claims still require the owner. Production requires independently qualified strategies and a separate security review. [Security review](docs/SECURITY_REVIEW.md) · [Permission boundaries](docs/PERMISSIONS.md)

The Phase 5 local rehearsal remains historical evidence. Live testnet deployment and a hosted testnet website were skipped by owner decision. [Deployment runbook](docs/DEPLOYMENT.md)

## Historical Phase 4 public beta

Published December 2, 2026. The beta uses Cloudflare Free and serves read-only data for Elysium Mainnet chain 99901.

| Deliverable | Verified result |
|---|---|
| Website | [https://elysium-vault-5r9.pages.dev](https://elysium-vault-5r9.pages.dev). Cloudflare Pages production deployment `3e34ff77-776d-4c23-b800-2c592fe065be` used source `43362a83f77542ce37ba73425ed6c5479ba6f8b7`. |
| Worker API | [https://elysium-vault-api.boperely-elysium.workers.dev](https://elysium-vault-api.boperely-elysium.workers.dev). Worker version `ae323d87-708e-4c18-9455-feb6e245a7d7`. `/health` returned HTTP 200 and `read-only`. `/network` returned HTTP 200 at block **15,007,232**. |
| GitHub | [BoperEly/elysium-vault](https://github.com/BoperEly/elysium-vault). Original software is MIT-licensed. The existing third-party notices are preserved and the site serves the bundled dependency licenses. The deployment source SHA is listed above. The [public main ref](https://api.github.com/repos/BoperEly/elysium-vault/git/ref/heads/main) identifies the current remote tip, which can advance when reports change. |
| D1 and Cron | All three migrations applied to remote D1. A direct remote query returned **6 history rows across 4 venues**, up to block **15,007,498**. The minutely Worker heartbeat recorded a successful Uniswap V4 observation at block **15,006,314**. The history API returned two stored Uniswap V3 samples. |
| Cost | **$0 for this deployment.** Cloudflare reported zero active account subscriptions before and after deployment. The release uses Pages, one Worker, one free subdomain and one D1 database. |
| Verification | Two Playwright tests passed against the deployed site in Edge, including desktop and mobile layout, release guards, live network data, disclosures, source link and loading, failure and retry states. The existing local navigation test also passed. TypeScript, targeted ESLint and 10 targeted Vitest tests passed. |

## Public release checks

- The repository history scan passed. Gitleaks flagged 24 values in the Kinlend evidence. All 24 matched the live `idToMarketParams` loan and collateral token addresses at Elysium block 14,991,566. Review of the Phase 3 Slither findings found no release-blocking exposure in the read-only beta. The vault and adapter remain unaudited. [Security review](docs/SECURITY_REVIEW.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
- The production bundle scan found no HTTP loopback dependencies, `/local.json` lookup or testnet RPC reference. The website serves CSP and framing protections, and requests for `/local.json` only receive the static HTML fallback. The Worker allows browser CORS for the exact Pages origin and rejected a different origin with HTTP 403. The live edge rate test returned HTTP 429 with `Retry-After: 60`. The `/network` response carried a five-second cache policy, and `/discovery` a 30-second policy.
- The schedule runs one venue per minute and makes up to four D1 statements on a successful discovery tick. The optional vault event index is off. This workload fits the published request and D1 query budgets. Public providers returned HTTP 429 on earlier scheduled invocations. The Worker now tries PublicNode, dRPC and Kinetiq and records outages without replacing the last valid observations. Successful post-change runs and persistence were verified. Sustained coverage still depends on shared RPC availability. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- Owner authentication is complete. No further owner action is required for the deployed read-only beta. Testnet transactions and any future production contract deployment require separate authorization. Public deposits, live signing, performance fees and allocation are disabled. No smart contracts were deployed and no HYPE was spent.

## Historical Phase 3 report

Verified on December 2, 2026. Phase 3 continues from local commit `5228c9a772c325e3adc7a4a78d796eed6fd02efa`. Run `git rev-parse HEAD` in this repository for the Phase 3 commit SHA.

## Discovery and Kinlend

**PASS.** Live JSON-RPC on Elysium Mainnet 99901 returned 21 market or pool observations at block **14,962,238** across Kinlend, Uniswap V2/V3/V4, Nest, RamsesX, Aero, Synthra and Quotient. The block hash was rechecked after collection. Twelve observations screened as **Insufficient liquidity**, eight as **Unsafe pricing**, and one as **Unavailable**. No observation qualified for further review or produced a verified net return. [Per-venue evidence and research gaps](docs/ECOSYSTEM_RESEARCH.md)

- Kinlend WHYPE had a 1,328.037071 USDC cash bound and a 0.03% indicative supply APR. kHYPE had 50 USDC of cash against the 200 USDC policy requirement and a 1.45% indicative supply APR. The core owner, readable market prices and event window were verified. An independent collateral price, manipulation resistance, liquidation stress capacity and a deployment-specific audit remain outstanding.
- Uniswap V3 quoted 1.464132 WHYPE for 100 USDC with a 0.42% relative output deviation and 100,543 estimated gas units. Synthra quoted 1.299675 WHYPE with a 7.65% relative deviation for the same size. Nest recorded 21 swaps representing 3,906.558141 USDC in the window. Quotient has an initialized pool and still lacks qualified maker inventory and redemption evidence. A quoted swap, pool cash or raw liquidity cannot establish realizable strategy returns.
- The configurable defaults screen a 100 USDC allocation, a 200% withdrawal liquidity buffer, 80% maximum utilization, 0.50% maximum quoted output deviation, a 30-day horizon and a 20-minute freshness limit. The Worker rotates one venue per minute and retains seven days of observations. The rolling windows can overlap or leave gaps. Historical APR samples and booked borrow interest measure different quantities. The net return stays unavailable until independently qualified pricing, rate and execution-cost inputs exist.

## Contract security and regressions

**PASS for the local security changes.** The vault handled fee reserve insolvency without underflow or paying an uncovered fee. An explicit registry check preserves owner exits from a disabled adapter when its asset and runtime match. The mainnet factory cannot create vaults. The vault independently blocks mainnet construction, deposits and allocations. Testnet contracts enforce fee-free creation and block allocation. [Finding-by-finding triage](docs/SECURITY_REVIEW.md)

Slither 0.11.6 reported **20 → 19 vault findings** and **7 → 7 adapter findings**. The Phase 2 increase from 15 to 20 came from diagnostics around partial exit, native withdrawal reconciliation and the partial-exit method signature. The Phase 3 fix removed the medium `unused-return` diagnostic without detector suppressions. Scanner reports retain 5 high findings for the vault and 4 for the adapter on guarded balance-delta code. An independent security audit remains outstanding.

| Check | Result |
|---|---|
| Foundry local | 19 passed. 2,048 fuzz cases and 65,536 invariant calls with zero invariant reverts. Includes fee reserve insolvency, partial and complete settlement, compromised roles, callback rejection, exact-transfer accounting and release guards. |
| Mainnet fork | 4 passed at block 14,790,533 for canonical asset recovery and V2/V3 primitives. The separate Kinlend accrual check passed at block 14,825,990. |
| Testnet fork | 1 passed at block 33,235,528 using verified test asset runtimes and fee-free vault creation, native deposits and withdrawals, executor authorization and revocation, and paused idle recovery. |
| TypeScript, ESLint and Vitest | Type checking and lint passed. 20 normal Vitest tests passed. The separate live-RPC test passed with all nine venues. |
| Playwright | 4 passed in Edge, covering the compiled beta and testnet gate, mobile navigation, and the existing injected-wallet deposit, withdrawal, executor and recovery flows against Anvil. |
| Builds | Separate beta and testnet builds succeeded. Vite emitted the existing dependency warning for the externalized `node:worker_threads` module in `ox`. |
| Worker and D1 | Local migrations, `/health`, `/network`, `/discovery`, `/discovery/history` and `/executor` passed. A scheduled read persisted Uniswap V2 at block 14,962,828 and the history endpoint returned the sample. |
| Disposable executor | Loopback Anvil verified durable idempotency, same-nonce replacement, confirmations and orphan recovery. |

## Public beta and Cloudflare

**PASS for local preview. BLOCKED for a hosted release pending owner approval and Cloudflare authentication.** The compiled beta shows the three release labels, protocol and market evidence, risk disclosures and the source repository link. Public wallet connectors are disabled, and the compiled site does not serve a local deployment manifest. The GitHub remote has no published project branch in this session. The source and hosted data become public only after an approved push and Cloudflare setup. [Local beta](http://127.0.0.1:5175/) · [Cloudflare owner setup](docs/DEPLOYMENT.md) · [Free-tier limits and monitoring](docs/OPERATING_COSTS.md)

## Elysium Testnet

**PASS for the chain-checked fork and unsigned registry preparation. BLOCKED for an end-to-end public testnet wallet flow.** The testnet RPC returned chain 99801 and the documentation identifies test HYPE as gas. Test USDC `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` and test WHYPE `0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234` passed runtime and decimals checks. The official faucet and explorer returned HTTP 429. Unsigned constructors were generated for the two registries. Factory calldata requires those deployed registry addresses. The testnet build is gated on an independently verified, approved deployment manifest. The rehearsal used idle custody and recovery, with adapter behavior confined to local fixtures. [Testnet rehearsal build](http://127.0.0.1:5176/) · [Kinetiq network settings](https://elysium.kinetiq.xyz/docs/connecting-to-elysium.md)

## Release decisions and owner actions

- Approve public source publishing and the Cloudflare Free release separately. Authenticate the Cloudflare account, configure D1 and Cron, and use the assigned `pages.dev` and `workers.dev` URLs. Hosted quotas and sustained RPC availability still require an observation period. [Deployment runbook](docs/DEPLOYMENT.md)
- For a hosted testnet rehearsal, authorize testnet deployment separately and record the actual registry and factory addresses, block and runtime hashes. Verify faucet access with a dedicated test wallet and validate the gated wallet flow against that deployment.
- Production remains **BLOCKED** on independent pricing, sustainable executable depth, liquidation and withdrawal resilience, route-specific economics and independent review. Production deposits, live signing, performance fees and strategy allocations stayed disabled. No live transaction was broadcast, no real funds were spent, and no token was launched.

## Historical Phase 2 report

Phase 2 continues from local commit `d5d7e55e0c4613c7f3b8f1ba9500e74f655f9520`. The local vault is functional. The mainnet interface is read-only. No reviewed Elysium yield strategy cleared the production gates, so public deposits, strategy allocation, fees, and live signing remain disabled.

## Lending and liquidity research

Kinlend’s independently deployed Morpho-compatible lending core is `0x8410eD2fCec62F4B314B15697F9c5e5524763A10` on Elysium 99901. Direct reads confirmed runtime bytecode, owner, market IDs, and the enabled interest rate model. The owner had no deployed runtime code at the sampled block. The custom oracle uses on-chain pool TWAP observations, and the public repository disclosed that the custom components were unaudited. No source-to-runtime reproduction or independent deployment-specific review was established.

At block **14,825,990**, the canonical USDC market against WHYPE had **1,378.037071 USDC** supplied, **50 USDC** borrowed and **1,328.037071 USDC** of available cash by the accounting and token-balance bound, with **0.03%** indicative supply APR. The kHYPE market had **100.000009 USDC** supplied, **50.000009 USDC** borrowed and **50 USDC** of available cash by the same bound, with **1.15%** indicative supply APR. KNTQ had zero supplied or borrowed. Twelve market IDs and exact parameters are in the evidence file. The full sampled events contained nine USDC base units of accrued borrow interest and zero realized bad-debt events. The forecast rates are separate from historical interest. [Market IDs and ownership](docs/PHASE2_MARKETS.md) · [Kinlend evidence](deployments/kinlend-evidence.json)

All **94** sampled V2 pairs were enumerated. Every canonical-USDC candidate had under 0.13 USDC on its USDC side. A real V3 0.05% pool showed activity and executable small quotes, but the 1,000-USDC quote returned 60.42% less output per unit than the 1-USDC quote. No independent Elysium-native reference price and unwind policy were qualified. Aero, RamsesX, V4 and Nest have documented state or hook evidence, with execution, reward or security gates outstanding. [DEX evidence](deployments/dex-evidence.json) · [Strategy risks](docs/STRATEGY_RISKS.md)

## Implemented

- Vault transfers now verify actual debit and credit, including the native unwrap debit. The reference ERC-4626 adapter supports caller-scoped partial redemption. Vault partial settlement releases proportional cost basis, reserves potential fees until final close, and remains owner-only through a pause.
- The deterministic executor rejects unavailable, circular, stale, or divergent pricing, enforces limits and gas budget, and rechecks permissions. Its disposable Anvil path adds a SQLite nonce journal and reconciliation for same-nonce replacement, failed receipts and reorgs. The mainnet executor remains dry-run.
- The frontend shows dated Kinlend market evidence, disabled reasons, realized strategy events separately from cash flow, executor authorization and revocation, and an emergency withdrawal screen. An unresolved receipt blocks further wallet submissions for the current session until checked.
- The Worker exposes the pinned Kinlend snapshot without calling a live provider per market request. Wrangler’s local D1 migration and scheduled heartbeat were exercised. Pages output configuration, unsigned testnet preparation, and public-history scanning are included.

## Verification

| Check | Outcome |
|---|---|
| Foundry unit and invariant | 15 passed, including 512 fuzz cases and 12,288 stateful invariant calls. |
| Elysium fork at block 14,790,533 | 4 passed. Includes canonical USDC and WHYPE vault flows, V2 wiring and V3 position mint, unauthorized NFT transfer rejection, withdrawal and burn. |
| Kinlend fork at block 14,825,990 | 1 passed. The deployed contract accrued interest after advancing time on the fork. There was no vault supply or allocation test to Kinlend because admission was denied. |
| TypeScript, ESLint and Vitest | Type checking and lint passed. 16 Vitest tests passed, covering nonce journal restart and races, failed recovery, oracle guards, and RPC fallback. |
| Playwright | 2 passed for mobile navigation and a desktop injected-wallet session with deposits, withdrawals, executor authorization and revocation, and the emergency screen. |
| Local executor | Disposable chain 31337 passed persisted idempotency, a mined same-nonce replacement, three confirmations and recognition of an orphaned receipt. |
| Worker and D1 | Local migration and HTTP checks passed. Manual cron execution persisted the heartbeat and `/executor` returned it. Hosted resources were not provisioned. |
| Testnet | Guard verified chain 99801 with test HYPE. Explorer and faucet returned HTTP 429 to the terminal. No testnet strategy deployment was qualified. |
| Slither | Vault 15 findings before and 20 after. Reference adapter 7 before and 7 after. Added settlement checks and partial exit introduced additional guard-related diagnostics. Source-level dispositions are recorded with scanner severity. [Security review](docs/SECURITY_REVIEW.md) |

## Operations and release

- The latest loopback deployment consumed **3,711,405 gas units** for the asset registry, strategy registry, and factory. Elysium mainnet transactions are priced in HYPE. The current artifacts and a sample gas quote of 500,350,000 base units per gas at Elysium block 14,835,692 imply about 0.001857 HYPE for that deployment-sized gas bill. The loopback browser receipts measured 2,481,456 gas to create a personal vault, 90,278 to deposit ERC-20, 107,811 to deposit native HYPE, and 97,245 to 114,477 for observed withdrawals. Mainnet estimates must be refreshed against the intended transaction and state. Strategy operation gas remains unmeasured without an approved route.
- Reproduce the application using the [README](README.md). Reproduce the D1, local Anvil recovery, testnet checks and owner-side Cloudflare setup with the [deployment runbook](docs/DEPLOYMENT.md). Free-tier limits and optional services are in [operating costs](docs/OPERATING_COSTS.md).
- Preview runs at [http://127.0.0.1:5173/](http://127.0.0.1:5173/). The local D1 Worker is available at [http://127.0.0.1:8788/health](http://127.0.0.1:8788/health).
- Run `git rev-parse HEAD` for the exact local Phase 2 commit and `node scripts/scan-public-history.mjs` for the credential-pattern and sensitive-filename scan of reachable commits. The owner must confirm the public-license intent and approve a push. Hosted Cloudflare setup requires owner authentication. A testnet deployment and any later mainnet deployment each require separate approval.
- **Production readiness remains blocked.** Required gates include independent security review, a sufficiently liquid market and independent price source, verified liquidation and unwind policy, and approved hosted configuration. No public deployment occurred, no real funds were spent and no real wallet credentials were accessed.
