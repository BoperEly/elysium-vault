# Financial release readiness

| Gate | Status | Evidence and release requirements |
| --- | --- | --- |
| A. Mainnet wallet | Ready for a read-only release | The compiled build connects through injected wallets, switches to chain 99901 and shows native HYPE, canonical USDC/WHYPE balances and verified positions selectable across 12 Kinlend markets. A production publish needs separate approval. |
| B. Direct lending | Fork-verified, signing disabled | User-controlled USDC supply and full redemption settled on the fork. Review contract/dependency monitoring, exact approvals, and exit liquidity before authorizing signing. A browser read returned 0.000935 USDC in available market liquidity during verification. Liquidity varies by block. |
| C. Direct borrowing | Fork-verified, signing disabled | WHYPE collateral, USDC borrow, exact-asset repayment, full debt-share repayment, and collateral recovery were exercised on the fork. The UI offers an unsigned exact-asset repayment draft. Full debt-share closure was tested at the protocol level. Require independent price qualification, oracle freshness and deviation limits, liquidity checks and approval. Position LTV uses the Kinlend oracle only. |
| D. Personal vaults | V1 implemented and fork-verified | Factory, vault and recovery contracts are undeployed. Require separate review of custody, accounting, upgradeable asset dependencies, role custody and withdrawal liveness. Approve the exact constructor roles and release commitment before deployment. |
| E. Automated allocation | Blocked for production | Fork-tested with a test-only verifier fixture. Requires a qualified independent pricing and liquidity verifier, adapter dependency review, admission and approval. |
| F. Autonomous execution | Blocked for production | An executor can consume only a scoped, one-shot allocation grant. Settlement, withdrawal and recovery remain owner-only. There is no qualified autonomous release. |

## Verified Elysium dependencies

| Contract | Address |
| --- | --- |
| Kinlend core | `0x8410eD2fCec62F4B314B15697F9c5e5524763A10` |
| USDC | `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` |
| WHYPE | `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` |
| WHYPE market oracle | `0xcF5cc18A09023D15756b538Fd355d3f5f8393c1a` |
| Adaptive rate model | `0x6f462fdda7037Fa5467b205A2ffa0B359fC89C64` |
| Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` |

The WHYPE/USDC draft market ID is `0x116ec678199c1f2363801510f46e735bebc50567f8eff116d2ac9f41187cd98f`. Position reads use one block and simulate interest accrual inside an unsigned read. Drafts verify token proxy implementations, reject mismatched dependencies, and bind settlement to the connected owner. [Kinlend deployment](https://github.com/kinlendfi/kinlend/blob/bd6148907fd6d1f2b96e8978c2e98e3061046dc6/contracts/deployments/99901.json) · [Morpho share math](https://github.com/morpho-org/morpho-blue/blob/main/src/libraries/SharesMathLib.sol)

## Market-by-market review

Liquidity is the lesser of market supplied assets minus debt and the core's shared USDC balance. Each row uses its own parameters and LLTV. The official RPC returned the same liquidity amounts at block `16238340` as the PublicNode reread at block `16243625` on December 3, 2026. Historical ranges use 12 D1 samples from blocks `16121475` to `16233835`. The archive through block `14825990` recorded zero liquidations and zero realized bad debt. A separate official RPC log scan from `14825991` through `16243625` found one kHYPE liquidation with zero realized bad debt and zero liquidations in the other 11 markets. This history leaves liquidation capacity under stress unproven. [Pinned evidence](../deployments/kinlend-evidence.json) · [Read-only review script](../contracts/script/review-kinlend-release.mjs)

| Collateral / USDC | Available USDC | D1 range | Archive USDC | LLTV | Model borrow APR | Oracle dependency |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| WHYPE | 0.000935 | 0.000935 | 1,328.037071 | 77% | 12.3264% | WHYPE–USDC TWAP |
| kHYPE | 50.012939 | 2.269160–52.039645 | 50 | 77% | 0.7232% | kHYPE pool and WHYPE–USDC TWAP |
| KNTQ | 0 | 0 | 0 | 62.5% | 0.8279% | KNTQ pool and WHYPE–USDC TWAP |
| MONTRA | 449.677039 | 449.677039 | 449.677039 | 38.5% | 0.8014% | MONTRA pool and WHYPE–USDC TWAP |
| LiquidV | 0 | 0 | 0 | 38.5% | 0.8294% | LiquidV pool and WHYPE–USDC TWAP |
| UNSEEN | 0 | 0 | 0 | 38.5% | 0.8304% | UNSEEN pool and WHYPE–USDC TWAP |
| UETH | 0 | 0 | 0 | 38.5% | 0.8382% | UETH pool and WHYPE–USDC TWAP |
| EQNVDA | 0 | 0 | 0 | 38.5% | 0.8411% | Kinlend-pushed equity price |
| EQSPCX | 0 | 0 | 0 | 38.5% | 0.8411% | Kinlend-pushed equity price |
| EQTSLA | 0 | 0 | 0 | 38.5% | 0.8411% | Kinlend-pushed equity price |
| BLOB | 0 | 0 | 0 | 38.5% | 0.8861% | BLOB pool and WHYPE–USDC TWAP |
| ICE | 0 | 0 | 0 | 38.5% | 0.8861% | ICE pool and WHYPE–USDC TWAP |

All 12 market IDs, oracle fingerprints and adaptive interest model settings matched. The model rates are simple annualizations of the pinned block's per-second model output. They do not establish executable borrowing or supplier yield. The pool oracles use 1,800-second observations. All three equity oracles use the hub `0xBb06a528222b0caD45bB1CCB684166651a935436` with a 7,200-second maximum price age. At block `16246278`, the hub owner was `0xbaC9F3F4231Ee60699c80807375E8adfa043b465` and the relayer was `0x458EF7307F5b12a48BF29478911DFe0Af01b6FA2`. The EQNVDA, EQSPCX and EQTSLA updates were 15, 196 and 1,216 seconds old, respectively. The same published protocol core handles position health and liquidation across markets. Both oracle architectures still require independent qualification. [Pool oracle](https://github.com/kinlendfi/kinlend/blob/bd6148907fd6d1f2b96e8978c2e98e3061046dc6/contracts/src/KinlendTwapOracle.sol) · [Push oracle](https://github.com/kinlendfi/kinlend/blob/bd6148907fd6d1f2b96e8978c2e98e3061046dc6/contracts/src/KinlendPushOracle.sol)

The protocol caps redeemable funds by the holder's share conversion and exit liquidity. Borrow capacity also depends on collateral headroom at the protocol price. Withdrawals with debt must preserve the required collateral, and account-level eligibility must be recomputed at execution. Kinlend can accept some operations when its available USDC liquidity is zero. Erolend signing stays disabled for all 12 markets. Only WHYPE/USDC supports Erolend transaction drafts. Its checks enforce liquidity, exact approvals, account balances and debt limits. Borrowing and leveraged withdrawals remain unavailable on Mainnet. WHYPE's direct lifecycle and liquidation under a simulated price shock passed on the previous pinned fork. The other markets have read-only position coverage.

Discovery returned 21 rows across nine venues including Kinlend, Nest, Aero and Uniswap. None reported both independent pricing and security review. No venue meets the production requirements for verified exit capacity, pricing and independent security review. No strategy or adapter was admitted.

## V1 review and unsigned preparation

`forge build --extra-output storageLayout` and `node contracts/script/prepare-vault-v1.mjs` produce the review package. Supply public `EROLEND_DEPLOYER`, `EROLEND_GOVERNANCE`, `EROLEND_GUARDIAN`, `EROLEND_REVIEWER` and `EROLEND_REVIEW_REPORT_HASH` values. The constructor takes distinct governance, guardian and reviewer addresses plus the derived commitment. The script binds the commitment to chain 99901, public roles, canonical asset addresses and fingerprints, limits, both runtime templates, and the review-record hash. Each vault owner is the account that calls `createVault`. `EROLEND_V1_ANVIL` optionally produces estimates from read-only calls and in-memory overrides on the pinned loopback fork. A sample with disposable public addresses is for owner inspection. Production addresses and the independent review record are pending.

| Operation | Estimated gas |
| --- | ---: |
| Factory creation with entry closed | 3,783,119 |
| Schedule activation | 47,342 |
| Activate after delay | 50,331 |
| Create first USDC vault | 2,370,048 |
| Create first WHYPE vault | 2,370,092 |
| **Total through both first vaults** | **8,620,932** |
| Emergency pause, separately | 29,602 |

The gas quote was 500,050,000 wei/gas at block `16240834`. Factory creation would cost about **0.0018917487 HYPE**. The total through both first vaults would cost about **0.0043108970 HYPE**. Both are estimates at that quote. Wallet or multisig overhead and changes in gas price can increase cost. User deposits and strategy actions are outside deployment.

The factory runtime template hash is `0xddc7cfe941e51f37de24918fc2c239ebf11982d9cd65f7d4d4bcb88c82507539`. The vault template hash is `0x775383de55b0288bd5b0769f0627c15a4ed47154457550a1505f8411cb938ce1`. Reproduce compiler 0.8.30, Cancun, optimization at 200 runs and the locked inputs. Verify the chain and approved creation calldata, then compare the future receipt's runtime to the constructor-simulated hash for the approved arguments. Check the deployed roles, review commitment, canonical assets, closed entry and empty strategy state. Verify each created vault from its `VaultCreated` log and read its immutable owner, asset and factory. Explorer verification should use the same standard compiler input and constructor arguments.

V1 begins closed with zero fees and no admitted strategies. Review caps are 250 USDC or 4 HYPE per vault and four times those caps in aggregate per asset. Each vault can hold one strategy position and allocate at most 20% of idle assets. Obtain explicit approval for factory creation first, then separately for scheduling and opening entry after the two-day delay. Asset upgrades, custody, adapter dependencies, loss accounting and withdrawal liveness require independent review before approval.

In an emergency, the guardian or governance pauses entry and cancels pending activation. Owners can revoke executor grants and withdraw idle assets to their own address while paused. Owners can settle a recorded strategy subject to its runtime, slippage limit and liquidity, then withdraw the proceeds. Only the owner can recover forced native HYPE. The permanently locked legacy contracts and manifest remain in place.
