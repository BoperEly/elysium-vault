# Elysium Vault Phase 2 report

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
