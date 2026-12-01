# Security review status

This report records development checks and does not represent an independent audit. The supplied production manifest leaves deposits and strategies disabled.

Review priorities before admitting an adapter include value manipulation, position ownership, external approvals, allowed recipient enforcement, exit during partial failure, decimals, token controls, oracle staleness and manipulation, and withdrawal lifecycle under losses. See the [threat model](THREAT_MODEL.md) and [test results](../FINAL_REPORT.md).

The admission hook checks runtime code hash. Review must also establish whether a proxy or external contract can change position behavior. Slither, Foundry, fork, TypeScript and browser outcomes are tracked in the final report.

## Slither triage

Slither reported balance reads around external calls, cross-function read paths, timestamp checks, a low-level native transfer, and deliberately valid zero addresses. The owner-only deposit now uses the caller rather than the stored owner as the transfer source. Writable entry points and sensitive availability and valuation reads are guarded. Fork and unit tests cover callback rejection and owner withdrawal. Timestamp checks are used to bound transaction validity. A zero executor revokes access and a zero reviewer closes adapter admission. Native transfer has a fixed recipient and checks success. Balance-delta settlement still depends on reviewed token and adapter behavior.

Run Slither with a workspace-local virtual environment and the project Solidity compiler. Treat each scanner finding as a review input. No scanner output authorizes a mainnet deployment.

## Phase 2 Slither 0.11.6

The Phase 2 baseline was run at d5d7e55. The current scan ran on the same compiler and settings. Solidity unit and fork tests complement the static output. Imported dependency paths were excluded from both runs. No detector was disabled.

### vault before (15)

| Detector | Scanner severity | Source | Disposition |
|---|---|---|---|
| reentrancy-balance | High | `contracts/src/PersonalVault.sol#L208-L229` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/PersonalVault.sol#L191-L206` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/PersonalVault.sol#L157-L180` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| incorrect-equality | Medium | `contracts/src/PersonalVault.sol#L252-L268` | Amount zero is input validation. The remaining check bounds it by actual available assets. |
| reentrancy-no-eth | Medium | `contracts/src/PersonalVault.sol#L208-L229` | Guarded state and valuation reads. Raw public getters are observable, so a future adapter must not treat the intermediate public units as an independent oracle. |
| reentrancy-no-eth | Medium | `contracts/src/PersonalVault.sol#L157-L180` | Guarded state and valuation reads. Raw public getters are observable, so a future adapter must not treat the intermediate public units as an independent oracle. |
| unused-return | Medium | `contracts/src/PersonalVault.sol#L208-L229` | The enabled flag is intentionally omitted for owner exits. The asset and recorded runtime hash must still match. |
| missing-zero-check | Low | `contracts/src/PersonalVault.sol#L122` | Zero executor revokes permission. Zero reviewer permanently closes strategy admission. |
| missing-zero-check | Low | `contracts/src/StrategyRegistry.sol#L22` | Zero executor revokes permission. Zero reviewer permanently closes strategy admission. |
| reentrancy-benign | Low | `contracts/src/PersonalVault.sol#L157-L180` | Accounting depends on a completed external call. The guarded transaction reverts as a unit on settlement mismatch. |
| reentrancy-benign | Low | `contracts/src/PersonalVault.sol#L140-L146` | Accounting depends on a completed external call. The guarded transaction reverts as a unit on settlement mismatch. |
| reentrancy-benign | Low | `contracts/src/PersonalVault.sol#L208-L229` | Accounting depends on a completed external call. The guarded transaction reverts as a unit on settlement mismatch. |
| reentrancy-benign | Low | `contracts/src/PersonalVault.sol#L191-L206` | Accounting depends on a completed external call. The guarded transaction reverts as a unit on settlement mismatch. |
| timestamp | Low | `contracts/src/RiskManager.sol#L20-L22` | Deadline comparison only. The timestamp is not a rate, oracle price, random value or revenue source. |
| low-level-calls | Informational | `contracts/src/PersonalVault.sol#L252-L268` | Native transfer goes only to immutable owner and must return success. Wrapped-token debit and native credit are checked first. |

### adapter before (7)

| Detector | Scanner severity | Source | Disposition |
|---|---|---|---|
| reentrancy-balance | High | `contracts/src/adapters/ERC4626Adapter.sol#L59-L74` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/adapters/ERC4626Adapter.sol#L37-L57` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/adapters/ERC4626Adapter.sol#L59-L74` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/adapters/ERC4626Adapter.sol#L37-L57` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-no-eth | Medium | `contracts/src/adapters/ERC4626Adapter.sol#L37-L57` | Guarded state and valuation reads. Raw public getters are observable, so a future adapter must not treat the intermediate public units as an independent oracle. |
| timestamp | Low | `contracts/src/adapters/ERC4626Adapter.sol#L59-L74` | Deadline comparison only. The timestamp is not a rate, oracle price, random value or revenue source. |
| timestamp | Low | `contracts/src/adapters/ERC4626Adapter.sol#L37-L57` | Deadline comparison only. The timestamp is not a rate, oracle price, random value or revenue source. |

### vault after (20)

| Detector | Scanner severity | Source | Disposition |
|---|---|---|---|
| reentrancy-balance | High | `contracts/src/PersonalVault.sol#L190-L207` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/PersonalVault.sol#L213-L228` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/PersonalVault.sol#L238-L255` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/PersonalVault.sol#L160-L183` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/PersonalVault.sol#L278-L295` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| incorrect-equality | Medium | `contracts/src/PersonalVault.sol#L278-L295` | Amount zero is input validation. The remaining check bounds it by actual available assets. |
| reentrancy-no-eth | Medium | `contracts/src/PersonalVault.sol#L160-L183` | Guarded state and valuation reads. Raw public getters are observable, so a future adapter must not treat the intermediate public units as an independent oracle. |
| reentrancy-no-eth | Medium | `contracts/src/PersonalVault.sol#L190-L207` | Guarded state and valuation reads. Raw public getters are observable, so a future adapter must not treat the intermediate public units as an independent oracle. |
| reentrancy-no-eth | Medium | `contracts/src/PersonalVault.sol#L238-L255` | Guarded state and valuation reads. Raw public getters are observable, so a future adapter must not treat the intermediate public units as an independent oracle. |
| unused-return | Medium | `contracts/src/PersonalVault.sol#L230-L236` | The enabled flag is intentionally omitted for owner exits. The asset and recorded runtime hash must still match. |
| missing-zero-check | Low | `contracts/src/PersonalVault.sol#L123` | Zero executor revokes permission. Zero reviewer permanently closes strategy admission. |
| missing-zero-check | Low | `contracts/src/StrategyRegistry.sol#L22` | Zero executor revokes permission. Zero reviewer permanently closes strategy admission. |
| reentrancy-benign | Low | `contracts/src/PersonalVault.sol#L190-L207` | Accounting depends on a completed external call. The guarded transaction reverts as a unit on settlement mismatch. |
| reentrancy-benign | Low | `contracts/src/PersonalVault.sol#L160-L183` | Accounting depends on a completed external call. The guarded transaction reverts as a unit on settlement mismatch. |
| reentrancy-benign | Low | `contracts/src/PersonalVault.sol#L238-L255` | Accounting depends on a completed external call. The guarded transaction reverts as a unit on settlement mismatch. |
| reentrancy-benign | Low | `contracts/src/PersonalVault.sol#L213-L228` | Accounting depends on a completed external call. The guarded transaction reverts as a unit on settlement mismatch. |
| reentrancy-benign | Low | `contracts/src/PersonalVault.sol#L143-L149` | Accounting depends on a completed external call. The guarded transaction reverts as a unit on settlement mismatch. |
| timestamp | Low | `contracts/src/RiskManager.sol#L20-L22` | Deadline comparison only. The timestamp is not a rate, oracle price, random value or revenue source. |
| low-level-calls | Informational | `contracts/src/PersonalVault.sol#L278-L295` | Native transfer goes only to immutable owner and must return success. Wrapped-token debit and native credit are checked first. |
| missing-inheritance | Informational | `contracts/src/PersonalVault.sol#L19-L315` | The vault exposes an owner-facing method with the same signature as the adapter ABI. The adapter receives funds for a calling vault, while this owner entry point coordinates accounting. |

### adapter after (7)

| Detector | Scanner severity | Source | Disposition |
|---|---|---|---|
| reentrancy-balance | High | `contracts/src/adapters/ERC4626Adapter.sol#L37-L57` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/adapters/ERC4626Adapter.sol#L68-L88` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/adapters/ERC4626Adapter.sol#L37-L57` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-balance | High | `contracts/src/adapters/ERC4626Adapter.sol#L68-L88` | Guarded settlement. Pre-call values are intentionally compared with post-call balances. Callback and exact-delta tests cover the available paths. Accepted adapters and tokens remain trust dependencies. |
| reentrancy-no-eth | Medium | `contracts/src/adapters/ERC4626Adapter.sol#L37-L57` | Guarded state and valuation reads. Raw public getters are observable, so a future adapter must not treat the intermediate public units as an independent oracle. |
| timestamp | Low | `contracts/src/adapters/ERC4626Adapter.sol#L68-L88` | Deadline comparison only. The timestamp is not a rate, oracle price, random value or revenue source. |
| timestamp | Low | `contracts/src/adapters/ERC4626Adapter.sol#L37-L57` | Deadline comparison only. The timestamp is not a rate, oracle price, random value or revenue source. |

Phase 2 fixed extra ERC-20 debits on deposit, withdrawal and fee claim, checked the wrapped-token debit on native exits, and added proportional partial settlement and a reserve for potential fees until final close. The regressions check atomic failure, loss carry, illiquidity, owner-only settlement and paused withdrawals. No deployment-specific token, adapter or oracle audit has been completed. Independent review remains a production gate.
