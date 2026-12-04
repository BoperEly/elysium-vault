# Financial release readiness

## EVLE native market candidate

EVLE is a separate Elysium USDC market with WHYPE collateral. The [confirmed deployment record](../deployments/evle-mainnet.json) pins the transaction, block, runtime, administrator, fee recipient and market parameters. Deployment began with zero liquidity, both entry flags closed and no risk source. The existing Idle Vault V2 factory and its withdrawal rights are independent. No liquidity migration is built in.

The proposed 10,000 USDC virtual reserve affects only the borrow-rate curve. Real borrower debt, lender cash, and fees determine lender assets. Donations cannot increase share value. The 70% utilization ceiling applies after each new borrow, leaving at least 30% real cash at that instant. Lenders can still withdraw available cash, so future withdrawals can take the market above 70% and new borrowing stays constrained until it recovers. At 1,000 USDC of real capital, modeled borrow APR is 2.00% with no debt, 15.10% at 70% utilization, and 45.51% at 90%. These are parameter checks, not promised yields. The 10% fee accrues against interest actually paid and retained fees absorb bad debt before lender assets.

Proposed initial limits are 10,000 USDC of lender assets at entry, 250 USDC of market borrowing, 25 USDC per borrower, and 1 USDC minimum debt on new borrowing. The proposed initial LTV is 50%, liquidation threshold 65%, and liquidation bonus 5%. Accrued interest can take outstanding debt above entry caps. An orderly liquidation must improve the remaining position or use the all-collateral settlement path with an explicit loss. These limits still require independent economic and security review. Unreviewed or empty markets have no promised yield or guaranteed exit. A supply-only launch has zero borrower interest while borrowing stays closed.

Two RPCs confirmed bytecode and readable rounds for the Elysium WHYPE/USD and USDC/USD mirrors at approximately block 17147914. The USDC round was roughly 22.5 hours old, beyond the five-minute bound. Both mirrors provide a single reference path. Before borrowing, qualify a second independent WHYPE/USDC reference, authenticated sequencer status and fresh executable liquidation depth at the proposed debt cap and slippage. Reproduce dependency code and role control end to end. No confirmed deployment of those risk inputs is assumed. [Price relay and mirror](https://github.com/LuminaryHype/Luminary-stack#deployments) · [Pyth contract directory](https://docs.pyth.network/pro/contract-addresses)

The confirmed creation used administrator `0x45162DABF8cEe402DC3d188FeEE048Ceff54106E`, nonce 2, and 0.0014537396898 HYPE in fees. The deployment script and local review surface prevent a second deployment from this release. The native read-only interface uses the confirmed address, runtime hash and deployment block. Keep supply, borrowing, and `primaryRiskHash` closed or unset until the owner reviews qualified pricing, sequencer health, and executable liquidation depth.

### Native risk-source qualification

- At Elysium block `17161594` (`0x8b157abf8630db8081d049d52ad13795ff9efab61d9264a8475b4e0eed458aa8`), Kinetiq RPC and dRPC both returned `0x` for HyperEVM’s legacy HYPE oracle call (`0x0807`, index `159`) and HyperCore block call (`0x0809`). The HYPE oracle call returned a nonzero word on HyperEVM as a control. Kinetiq still documents the Elysium-specific precompile as a post-launch ArbOS upgrade and has not published a mainnet address and ABI in its contract directory. Verify the actual Elysium interface after publication, including asset mapping, quote denomination, timestamp and block-height semantics. Kinetiq describes the observations as sequencer attestations. Authenticating that path does not establish upstream independence or sequencer recovery. [Kinetiq market data](https://elysium.kinetiq.xyz/docs/hypercore-market-data) · [Mainnet addresses](https://elysium.kinetiq.xyz/docs/contract-addresses)
- Require an independently sourced WHYPE/USDC reference with both price observations at most 300 seconds old and at most 2% apart, using the lower value. Verify canonical asset denomination and shared upstream price or relay dependencies. The existing mirror remains a conditional candidate. Require authenticated outage and recovery state with a reviewed post-recovery grace period. Advancing L2 blocks or a market-data timestamp cannot substitute for that status. [Chainlink uptime feed directory](https://docs.chain.link/data-feeds/l2-sequencer-feeds)
- At the same block, Stoa Router quotes for canonical WHYPE to USDC returned **26.173163 USDC** for **0.42 WHYPE** via Liquidity Book and **261.680158 USDC** for **4.2 WHYPE** via Ramses, with both RPCs in agreement. Uniswap V2 and the direct Stoa maker pool quoted zero at those sizes. These are fixed-input simulated spot quotes. To qualify a route, verify the exact pools and dependencies, and fork-simulate liquidation plus redemption with available funding and minimum proceeds across position sizes, including fees, gas, adverse prices, and reduced depth. Confirm carry and unwind capacity under the selected debt ceiling. [Stoa router](https://stoadex.com/docs/router-sdk) · [Stoa contract directory](https://stoadex.com/docs/contracts) · [Uniswap v2 deployments](https://developers.uniswap.org/docs/protocols/v2/deployments)

### Binding and production cutover

The candidate `EvleRiskPolicy` implements the deployed market’s existing interface. Its constructor takes the verified primary, secondary, depth and sequencer adapters and a reviewed immutable debt ceiling from 1 to 250 USDC in base units. It reports the lower of that ceiling and fresh stressed net USDC proceeds divided by `1.05`, rounded down for the liquidation bonus. Stress proceeds must account for transaction costs and headroom for accrued interest as part of qualification. For example, a 25 USDC ceiling needs at least 26.25 USDC of qualifying net proceeds before any additional buffer. The lower limit constrains new debt on-chain. Liquidations continue to rely on qualified prices and sequencer health when depth falls. Repayment needs neither.

1. Verify each adapter’s exact runtime, input contracts, proxy implementations, configuration, roles and upgrade authority on two RPCs before deploying the policy. Recompile with the pinned toolchain, simulate exact creation from the administrator, and compare the resulting runtime on both providers. Then estimate creation, one-time binding and entry activation from the exact transactions on mainnet or a pinned mainnet fork with the same dependencies. Record gas units and the maximum fee per transaction in HYPE. The full deployment cost is unavailable until those dependencies and constructor arguments are qualified.
2. Recheck both entry flags are closed, risk source is unset, and lender shares are zero. After explicit approval, verify the deployed policy and its live outputs before calling `configureRisk(policyAddress, runtimeHash)`. Binding is permanent. Verify the binding on both RPCs before opening supply. Open borrowing only after verifying risk, real cash, and the live debt limit. `setEntry(false, false)` pauses entry while preserving normal repayment and cash-backed withdrawals.
3. Use the confirmed market address, runtime hash and deployment block in `VITE_EVLE_DEPLOYMENT` for the native read-only cutover. Verify Earn, Borrow, Markets, Portfolio and Activity. Legacy positions remain accessible at `/portfolio?lending=legacy`, and Idle Vault V2 keeps its existing factory and routes. Add `primaryRiskHash` only after separate approval of the bound policy.

### Focused security review

- Fee collection requires the administrator and is bounded by collected cash fees. The regression test uses separate lender and administrator accounts, rejects claims before repayment and over the earned fee, and verifies that claiming the earned fee leaves lender withdrawal value intact. Interest eligible for fees is bounded by actual payments and aggregate accrued interest so rounded borrower shares cannot inflate the fee base.
- Separate tests cover donation and first-depositor accounting, liquidity and LTV gates, deficit handling, liquidation and bad debt, and withdrawal during a pause. These checks are an internal review. The market has not been independently audited.
- The exact price mirror omits round IDs. It authenticates sender through the pinned bridge relay and only accepts newer positive source timestamps. The adapter now checks that exact provenance and maintains the five-minute freshness rule on both USD observations. At block `17155038` neither feed passed freshness. [Verified relay source](https://github.com/LuminaryHype/Luminary-stack/blob/elysium-v1/contracts/src/PriceFeeds.sol)
- A two-RPC read-only quote at that block returned 261.644063 USDC for the modeled WHYPE sale covering the full 250 USDC debt cap and bonus, at 35 bps observed slippage relative to the small quote. The sizing used a stale price for this screen. This one-pool observation does not establish stressed liquidation capacity or an independent price. No authenticated Elysium sequencer status feed or qualifying second source was verified. Borrowing remains closed. [Uniswap v3 deployment directory](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-elysium-deployments) · [Chainlink uptime feed directory](https://docs.chain.link/data-feeds/l2-sequencer-feeds)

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

The protocol caps redeemable funds by the holder's accrued share conversion and executable exit liquidity. The review branch adds operation-specific quoting and signing to Portfolio. The checked-in [approval registry](../deployments/kinlend-operation-approvals.json) is empty. Each future approval must identify one market and operation, the review and owner decision hashes, dependency digest, exact atomic-unit amount and gas caps, and expiration. Supply also requires a reviewed stressed-utilization threshold. Position reads and the earlier WHYPE/USDC local lifecycle remain available.

The existing scheduled discovery feed screens each direct market at 1 USDC and 90% utilization, without counting the proposed deposit as exit cash. It reports stressed depth separately from strategy allocations and keeps production execution disabled. A passing screen still requires a fresh owner-specific simulation and explicit approval. The same schedule observes the fingerprinted kHYPE/WHYPE secondary pool. Kinetiq documents staking and queued redemption on HyperEVM. Local pool observations do not establish an instant Elysium redemption path. [Discovery feed](https://elysium-vault-api.boperely-elysium.workers.dev/discovery) · [Kinetiq staking and unstaking](https://kinetiq.xyz/docs/khype)

### Execution release matrix

The [dependency record](../deployments/kinlend-dependencies.json) ties all 12 IDs to sealed-block observations from two RPC providers. It records collateral decimals, token and logic fingerprints, and the pool or push-feed dependencies. For collateral without populated EIP-1967 slots, the observation establishes the runtime hash and empty slots. Reviewers must still establish whether the runtime uses other upgrade or delegation mechanisms.

| Collateral / USDC | Supply | Partial exit | Full exit | Add collateral | Partial repay | Full share repay | Debt-free collateral exit | Borrow | Leveraged collateral exit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| WHYPE | S | W | F | R | R | D | Z | P | P |
| kHYPE | S | W | F | T/R | R | D | Z | P | P |
| KNTQ | S | W | F | T/R | R | D | Z | P | P |
| MONTRA | S | W | F | T/R | R | D | Z | P | P |
| LiquidV | S | W | F | T/R | R | D | Z | P | P |
| UNSEEN | S | W | F | T/R | R | D | Z | P | P |
| UETH | S | W | F | T/R | R | D | Z | P | P |
| EQNVDA | S | W | F | T/R | R | D | Z | P | P |
| EQSPCX | S | W | F | T/R | R | D | Z | P | P |
| EQTSLA | S | W | F | T/R | R | D | Z | P | P |
| BLOB | S | W | F | T/R | R | D | Z | P | P |
| ICE | S | W | F | T/R | R | D | Z | P | P |

- **R** requires independent review of the exact release commit and owner approval for the market, action, amount, gas and duration. Reviewers must cover token allowance behavior, upgrade authority, and the wallet path. The new WHYPE fork case confirmed that partial repay, full share repay and adding collateral work while `price()` reverts.
- **T** additionally requires review of the market’s collateral transfer semantics, upgrade authority and event behavior, with one targeted settlement rehearsal for that token.
- **D** also requires a fresh repay-share quote whose rounded-up amount fits the exact allowance. Interest may invalidate an approval between blocks. The UI requotes and requires a separate allowance reset or new approval when needed. The wallet owner should verify the remaining debt shares at confirmation.
- **S** additionally requires documented exit capacity at the approved size, a reviewed utilization stress threshold and a fresh executable quote. A successful supply simulation alone cannot establish future exit liquidity.
- **W** additionally requires fresh position shares and actual cash shared by the core across markets. **F** also requires review of the share-denominated settlement. The protocol resolves the amount from shares when mined, and the receipt checks for a changed amount after execution.
- **Z** requires an independently reviewed settlement path that atomically enforces zero debt. The fork confirms a zero-debt exit works with an unavailable oracle, and the same exit enters the oracle-dependent path when debt exists. The present direct call carries no zero-debt precondition.
- **P** requires authenticated independent observations for the exact collateral/USDC pair and enforceable settlement limits. The review helper checks freshness, confidence, depth, source independence and deviation. Public Pyth documentation did not establish an Elysium verifier for these exact pairs. Underlying HYPE, ETH or equity feeds would also need verified wrapper, redemption or bridge basis. The off-chain comparison alone cannot enforce a settlement limit. [Pyth contract directory](https://docs.pyth.network/pro/contract-addresses)

### Smallest owner-wallet smoke test

1. Independently review this exact branch commit and the WHYPE/USDC `repay` path. Have the owner identify a wallet with an existing WHYPE/USDC debt position, approve the amount and separate HYPE gas budget, and approve that single market/operation release record with an expiration.
2. Use a locally verified build of the approved commit with that single record on chain 99901. Quote up to 1 USDC, bounded by the approved cap, wallet balance and a positive debt-share reduction that leaves debt outstanding. If the owner has no existing debt in the market, defer the repayment smoke test.
3. Verify the target, asset, amount, owner and gas in the wallet. Confirm any required USDC allowance reset, then the exact approval to the published core. Requote after each confirmation. Confirm the repayment separately. Stop on a changed account, chain, amount, dependencies, allowance, simulation or an unverified receipt.
4. Record the original transaction hashes and their confirmed receipts. Check the USDC transfer, lower debt shares and residual allowance. If an approval was mined and settlement did not complete, inspect or revoke the residual allowance through the owner’s wallet under the approved gas budget. To stop further entry, remove the single approval or let it expire. Production remains on the read-only release.

Discovery returned 21 rows across nine venues including Kinlend, Nest, Aero and Uniswap. None reported both independent pricing and security review. No venue meets the production requirements for verified exit capacity, pricing and independent security review. No strategy or adapter was admitted.

## V1 review and unsigned preparation

The live Idle Vault V2 factory rejects strategy allocation and executor grants. Use the existing V1 factory and vault as the separate strategy-enabled candidate. Keep existing V2 positions and exits in place. A user who chooses the separate product must initiate their own withdrawal and deposit. [Idle V2 production record](../deployments/idle-v2-production.json)

The strategy accounting reader verifies the vault creation receipt, approved dependency fingerprints, allocation cost and units, idle assets, venue redemption limits, and lifetime realized profit or loss from confirmed settlement events. It leaves incomplete earnings and unverified redemption estimates unavailable. An observed model APR or redemption estimate cannot qualify an execution path.

At block `17139746`, Kinlend’s 12 direct markets shared `0.011456 USDC` of core cash with zero outstanding debt. Only WHYPE/USDC and kHYPE/USDC showed exit headroom, `0.001398 USDC` and `0.010058 USDC` respectively, before stress. Kinlend’s two curated ERC-4626 vaults showed `0.001397 USDC` and zero total assets, and neither held idle USDC. Their deposit limits did not establish an exit route. HYPE/USDC AMM observations did not establish independent pricing and executable owner redemption. Bridged staking exposure requires separate verification of the bridge, staking and redemption paths before it can qualify for HYPE allocation.

`forge build --extra-output storageLayout` and `node contracts/script/prepare-vault-v1.mjs` produce the review package. Supply public `EROLEND_DEPLOYER`, `EROLEND_GOVERNANCE`, `EROLEND_GUARDIAN`, `EROLEND_REVIEWER` and `EROLEND_REVIEW_REPORT_HASH` values. The constructor takes distinct governance, guardian and reviewer addresses plus the derived commitment. The script binds the commitment to chain 99901, public roles, canonical asset addresses, proxy, beacon and implementation fingerprints, limits, both runtime templates, and the review-record hash. Each vault owner is the account that calls `createVault`. `EROLEND_V1_ANVIL` optionally produces estimates from read-only calls and in-memory overrides on the pinned loopback fork. Production addresses and the independent review record are pending.

Review the closed factory, idle custody and owner withdrawals as the first V1 scope. Review strategy admission and scoped executor grants separately once a strategy, its pricing verifier and exit liquidity are independently qualified. The two-day delay still applies to opening entry.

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
