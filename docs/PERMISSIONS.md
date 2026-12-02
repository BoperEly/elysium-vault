# Permissions

- **Owner** holds the only withdrawal permission. The owner chooses executor and the allowlisted adapter, and may revoke either. The owner approves every risk-bearing exit and reward claim.
- **Executor** is limited to allocation into the owner-selected approved adapter on a configuration that permits allocation. Elysium Mainnet and Testnet block allocation in the vault. The executor has no withdrawal, exit, emergency exit, reward claim, or recipient-setting authority. The hosted monitoring job only reads chain data.
- **Guardian** may pause or resume new deposits and allocations, and permanently disable an approved adapter.
- **Reviewer** can admit adapter code hashes only when a nonzero reviewer exists. Zero prevents future admission. Every admission would require review of adapter, oracle, target dependencies and upgrade paths.
- **Fee recipient** may claim accrued fees. The owner explicitly chooses recipient and rate at vault creation. Terms are immutable and capped at 10%. Factory creation defaults to zero fee. Fees use cumulative net realized profit and track prior assessments through losses.

The dry-run rule engine’s exit availability input refers to a viable exit path for the owner. It does not grant the executor permission to submit that exit or claim rewards.
