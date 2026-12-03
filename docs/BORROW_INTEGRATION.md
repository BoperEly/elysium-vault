# Borrow integration

Erolend Borrow is read-only. It uses the same verified discovery feed as Markets and only lists recognized Kinlend isolated markets on Elysium chain `99901`. The borrowing asset and collateral are matched by verified address. The frontend matches the market ID against the hash of the pinned asset, oracle, interest-model and LLTV parameters. Liquidity and utilization come from the Worker and are withheld when the observation is missing, future-dated, stale or unavailable. Borrow APR is a separately dated simple annualization of the pinned per-second rate. It never substitutes for the live borrowing rate. [Pinned evidence](../deployments/kinlend-evidence.json)

## Future wallet flow

| Action | Planned boundary |
| --- | --- |
| Supply or add collateral | Verify chain, core runtime, market hash, collateral decimals and owner. Preview the exact collateral amount and spender. Use a bounded allowance and supply for the owner’s address. |
| Borrow | Verify current borrowing APR, liquidity, position, asset decimals and independently qualified prices. Simulate a bounded borrow against the same position. The borrower is the receiver. |
| Repay | Quote accrued debt with the market’s share math. Check token decimals, wallet balance and exact allowance. Repay the owner’s position and confirm remaining shares. |
| Withdraw collateral | Simulate against current debt, collateral, threshold and oracle conditions. The owner receives the collateral. |
| Monitor | Read the verified market and owner position. Record the observation time. Withhold health and liquidation warnings that require an independent price when that price is unavailable. |

The intended router is the external lending core. Personal vault assets do not become borrower collateral, and no Erolend-controlled address receives user funds. The application keeps these operations disabled until market qualification, independent pricing, wallet-path review and explicit release approval. No health factor or borrowing button appears in the current interface.

## Disposable rehearsal

`contracts/test/KinlendBorrowFork.t.sol` pins block `14825990` and the Kinlend core fingerprint. It checks canonical decimals, market identity, direct collateral supply, an owner-received borrow, additional collateral, an unauthorized withdrawal rejection, exact share repayment after accruing interest, and return of the owner’s remaining collateral. The test uses local fork state on chain `31337` and emits no public transaction. Use the existing Foundry configuration and verified archive RPC.

```powershell
forge test --fork-url https://elysium.drpc.org/ --fork-block-number 14825990 --match-path 'contracts/test/KinlendBorrowFork.t.sol' -vv
```
