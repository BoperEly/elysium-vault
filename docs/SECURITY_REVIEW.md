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

## Phase 3 dispositions

The 15-to-20 increase in Phase 2 came from diagnostics on partial settlement, exact wrapped-token debit and the corresponding ABI. Slither added two high `reentrancy-balance` results for partial exit and native withdrawal, one medium `reentrancy-no-eth` result for partial exit, one low `reentrancy-benign` result for partial exit, and one informational `missing-inheritance` result. The Phase 2 tables describe every item in that review.

Phase 3 dropped the vault’s medium `unused-return` diagnostic with an explicit registry check that validates the adapter’s recorded asset and runtime identity for owner exits. Disabling an adapter still blocks new allocations. The fee insolvency fix reports zero owner-withdrawable idle when liquid assets fail to cover reserves. Fee claims revert atomically unless the idle balance covers both the claim and the open position’s reserve. Partial exits release proportional basis using integer division, and complete exit assigns remaining rounding to final settlement. Regression tests cover an additional deposit while the position is open, profitable partial exit followed by a loss, reserve insolvency, an impaired adapter, and guardian and reviewer permission boundaries.

| Remaining detector | Scanner severity | Vault | Adapter | Disposition |
|---|---|---:|---:|---|
| `reentrancy-balance` | High | 5 | 4 | Vault allocation, claim, full exit, partial exit and unwrap measure asset changes. Adapter entry and redemption each check both assets and shares. Mutating entry points and sensitive valuation reads are guarded. Verified token and adapter behavior remain dependencies. |
| `incorrect-equality` | Medium | 1 | 0 | The zero-amount comparison rejects an empty withdrawal. The availability bound compares actual liquid assets to the reserve. |
| `reentrancy-no-eth` | Medium | 3 | 1 | Vault allocation and both exit paths and adapter entry update storage after their external read or settlement. Guarded reads reject callbacks. Raw getters can reveal intermediate state during callbacks and cannot serve as price inputs. |
| `missing-zero-check` | Low | 2 | 0 | Setting executor to zero revokes privileges. A zero registry reviewer closes strategy admission. |
| `reentrancy-benign` | Low | 5 | 0 | Vault deposit, allocation, claim and both exits update accounting after settlement. Guarded settlement reverts atomically on mismatches. |
| `timestamp` | Low | 1 | 2 | Vault risk manager and adapter entry/redemption use timestamps for transaction deadlines. |
| `low-level-calls` | Informational | 1 | 0 | Native withdrawal sends to the immutable owner after exact debit and credit checks and requires call success. |
| `missing-inheritance` | Informational | 1 | 0 | The vault’s owner-only partial settlement and the adapter’s caller-scoped redemption have distinct responsibilities despite a shared method signature. |

Vault results total 19 and adapter results total 7 with Slither 0.11.6 and Solidity 0.8.30. The scans retain all applicable detectors with the existing imported-dependency path filter. This review is AI-assisted development work. Deployment-specific audits, an independent pricing source and liquidity stress tests remain release gates.

## Phase 5 release checks

The reviewed vault and adapter source remains unchanged. The Phase 3 dispositions still cover the 19 vault and seven adapter findings. Exact asset and share deltas and reentrancy guards remain in place on the callback-sensitive settlement paths. The registry/runtime check limits admitted adapters, while external proxy administration and liquidity remain separate trust dependencies. Regression coverage now explicitly proves that an authorized executor cannot call full exit, partial exit, emergency exit or claim strategy rewards. Testnet and mainnet contracts still block allocation independently of executor authorization.

## Phase 6 internal review

| Surface | Disposition |
| --- | --- |
| Callback and token settlement | Vault and adapter mutation paths use reentrancy guards. Exact asset and protocol share deltas are checked after external calls. Public raw getters can expose an intermediate value. A third-party oracle must avoid these inputs. A runtime-pinned adapter can still misreport value or block settlement, so admission continues to require deployment-specific review. |
| Loss, reserves and precision | Reserve only the increase in the lifetime realized high-water fee base. A losing partial redemption can release unneeded reserve before final close. Fees already assessed retain priority and claims fail while reserves are insolvent. Partial exits round cost basis downward with the residual carried to final settlement. A zero-proceeds emergency settlement can fully record a lost position. |
| Approval and permission | Clear exactly scoped adapter and protocol allowances after use. Executors require an owner-issued, capped, single-use grant. They cannot change custody, collect rewards or invoke settlement. Replacing an executor or adapter invalidates the grant. A successful emergency close also clears all prior allocation consent. |
| Guardian, reviewer and caps | The guardian can pause entry but cannot change owner or seize vault balances. A zero reviewer permanently disables admission. The deposit check counts idle assets and active basis, so unsolicited token transfers consume headroom instead of minting principal or bypassing caps. Unsolicited native value can be returned to the immutable owner. Owners unable to receive native currency can withdraw WHYPE as an ERC-20. |
| Oracle and dependencies | Kinlend per-market share valuation is a protocol accounting mark. Independent collateral values are a separate admission requirement. Token controls, proxy implementation changes, borrower utilization, oracle failure and protocol insolvency can interfere with exits. A disabled adapter can unwind while its recorded runtime still matches. Changed adapter code blocks settlement. Idle withdrawals remain available subject to actual token controls and fee reserves. |

Slither reported 21 results for `PersonalVault`, seven for the existing ERC-4626 adapter and 11 for the experimental Kinlend adapter. The existing 19 vault and seven ERC-4626 dispositions still apply to the corresponding callback, equality, timestamp, zero address and interface patterns. The two additional vault findings relate to zero-balance validation and the fixed owner native call. The Kinlend results cover guarded balance/reentrancy checks, deadline control and unused components of protocol tuple getters. All warnings remain visible. No launch eligibility or independent audit is claimed. A future release requires a deployment-specific review of protocol bytecode provenance, token upgrades and controls, oracle behavior, stressed borrower liquidity and owner emergency unwinds.

Both test assets use proxy runtimes. The test USDC beacon and implementation, and the test WHYPE implementation slot and runtime, are now pinned and checked. The testnet browser rechecks deployment receipt evidence and token wiring before it asks a wallet to sign. It requires the exact ERC-20 allowance and reports confirmation only for the signed transaction hash. Its pause check keeps owner withdrawal paths available. Test asset governance can still change the implementation, in which case this site disables signing until new evidence is reviewed. No independent audit was performed.
