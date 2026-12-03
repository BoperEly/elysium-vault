# Independent audit package

Internal preparation only. This package documents the locked review baseline and the release tooling. An independent reviewer must review the separately implemented successor before any real-money use.

## Exact Solidity scope

- Source commit `31e30363e85f246bdcc4fd6a4a7ff1b1987698a2`. Git tree for `contracts/` is `b01db4dda640f6f0696920449e2c8f95f6c9a702` on both `main` and the approved redesign baseline. A reviewer can reproduce the Solidity tree with `git rev-parse 31e30363:contracts`.
- Foundry 1.9.0, solc 0.8.30, Cancun, optimizer enabled with 200 runs. Use the workspace lock with `@openzeppelin/contracts` 5.6.1, Node 24.17.0 and pnpm 11.25.0. [Compiler configuration](../foundry.toml) · [Dependency lock](../pnpm-lock.yaml)
- Scope includes the vault, factory, registries, risk manager, standard ERC-4626 adapter, experimental Kinlend adapter, and locked factory. Production configuration is read-only. [Mainnet manifest](../deployments/mainnet.json)

## Reproduce and review

1. Run `pnpm install --frozen-lockfile`, `forge build`, and `forge test --no-match-path 'contracts/test/*Fork.t.sol'`. Repository settings run 2,048 fuzz cases and 512 invariant runs at depth 128.
2. Use the pinned Elysium block `14825990` through a verified archive RPC. Run `forge test --fork-url https://elysium.drpc.org/ --fork-block-number 14825990 --match-path 'contracts/test/{Elysium,Kinlend}Fork.t.sol'`. The test changes the local fork chain ID for gated transactions and also tests public-chain guards. [Kinlend evidence](../deployments/kinlend-evidence.json) · [DEX evidence](../deployments/dex-evidence.json)
3. Re-run Slither 0.11.6 for `PersonalVault.sol`, `ERC4626Adapter.sol` and `KinlendAdapter.sol` using the pinned solc and OpenZeppelin remapping. Keep all detector output, including expected balance-delta and callback warnings. [Existing detector dispositions](SECURITY_REVIEW.md)
4. Run the dry-run policy, journal, RPC reliability and discovery tests. Use loopback Anvil for rehearsals and ignore all generated rehearsal state and unsigned files. [Deployment](DEPLOYMENT.md)

The fresh unfiltered Slither runs reported 60, 23 and 50 results including imported dependencies. The primary source in the three target files accounted for 19, 8 and 10 results respectively. The additional adapter-target finding flags differing dependency pragma ranges. The actual compiler is pinned. Balance-delta, callback, loop and permission findings remain subject to the source-level dispositions. There is no new finding disposition that enables deployment.

## Boundaries and external dependencies

- [Threat model](THREAT_MODEL.md) and [permission matrix](PERMISSIONS.md) describe owner exits, guardian pause, single-use executor grants and admission review. Examine malicious callbacks, exact allowances, shared adapter units, fee reserves, rounding, total loss, and redemption at zero proceeds. The emergency close can explicitly accept zero proceeds if the adapter proves full position closure. Retain direct idle withdrawals during a pause.
- Canonical Elysium USDC, WHYPE, the sequencer, bridge, public RPCs and the Kinlend core, IRM and oracle are external dependencies. Token or oracle admin changes and an illiquid market can still interfere with exit. Review settings, runtime and proxy slots at the intended height, and require independent price data before pricing-dependent admission.
- Review the current mainnet guards before considering the [successor design](PRODUCTION_RELEASE_DESIGN.md). The present factory cannot be activated. The intended successor introduces new authority and requires its own source freeze, audit and launch approval.
- Ethereum’s [security resources](https://ethereum.org/developers/docs/smart-contracts/security/) are useful for finding reviewers and asking for peer feedback. Community feedback has no guaranteed scope, availability or sign-off. No audit engagement or financial commitment was made.

Current verification results and open release dependencies are in the [release report](../FINAL_REPORT.md) and [release gates](RELEASE_GATES.md).
