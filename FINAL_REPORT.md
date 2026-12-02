# Elysium Vault Phase 3 report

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
