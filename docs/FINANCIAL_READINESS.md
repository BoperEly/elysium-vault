# Financial release readiness

| Gate | Status | Evidence and release requirements |
| --- | --- | --- |
| A. Mainnet wallet | Ready for a read-only release | The compiled build connected through an injected provider, switched to chain 99901, returned native HYPE and canonical USDC/WHYPE balances from the official RPC, read the Kinlend position, followed an account change, and disconnected. The browser recorded zero signing or sending methods. A production publish needs separate approval. |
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

The integrated WHYPE/USDC market ID is `0x116ec678199c1f2363801510f46e735bebc50567f8eff116d2ac9f41187cd98f`. Position reads use one block and simulate interest accrual inside an unsigned read. Drafts verify token proxy implementations, reject mismatched dependencies, and bind settlement to the connected owner. [Kinlend deployment](https://github.com/kinlendfi/kinlend/blob/bd6148907fd6d1f2b96e8978c2e98e3061046dc6/contracts/deployments/99901.json) · [Morpho share math](https://github.com/morpho-org/morpho-blue/blob/main/src/libraries/SharesMathLib.sol)

## V1 unsigned preparation

`node contracts/script/prepare-vault-v1.mjs` reads locally compiled Foundry artifacts and the official RPC. Supply public `EROLEND_GOVERNANCE`, `EROLEND_GUARDIAN`, `EROLEND_REVIEWER` and `EROLEND_REVIEW_COMMITMENT` values. The optional `EROLEND_V1_ANVIL` URL enables estimation on the pinned loopback fork. The script emits zero-value unsigned creation calldata and bytecode fingerprints.

Factory creation estimated **3,783,119 gas** on fork block `14825990`. The live gas quote of `500,000,000 wei/gas` at block `16227596` implies **0.0018915595 HYPE**. The estimate used disposable public addresses. Actual owner roles and release commitment remain pending.

V1 starts with entry closed, a two-day activation delay, zero fees and no admitted strategies. Review caps are 250 USDC and 4 HYPE per vault and four times those caps in aggregate per asset. Each vault has one position at a time and can allocate at most 20% of idle assets. Asset proxy upgrade authority and downstream adapter dependencies require separate review. Exiting an active strategy depends on its runtime and underlying liquidity. The independent security review is pending. The original locked contracts and deployment manifest are preserved.
