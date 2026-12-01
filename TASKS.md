# Elysium Vault tasks

- [x] Initialize the pnpm workspace and Foundry layout.
- [x] Record verified network, ecosystem and Quiver reference research.
- [x] Implement isolated personal vaults, owner withdrawals and opt-in fee accounting.
- [x] Implement an unregistered ERC-4626 adapter and local security tests.
- [x] Fork-test canonical HYPE wrapping and real Uniswap V2/V3 contract behavior.
- [x] Build the SDK, wallet frontend, Worker API and read-only rule engine.
- [x] Prepare free-tier CI, local deployment commands and operating instructions.
- [ ] Verify a durable oracle, executable depth and unwind policy, then implement and independently review V2/V3 strategy adapters. Keep all allocation disabled meanwhile.
- [ ] Independently review the vault contracts, privileged roles and external dependencies. Set production caps only with owner approval.
- [ ] Provision and exercise a Cloudflare D1 binding, confirm index capacity in the deployment environment and run hosted CI.
- [ ] Qualify documented testnet assets before considering a testnet deployment.
- [ ] Design and test signer authorization, durable execution journal, nonce handling, confirmations and reorg recovery before enabling live automation.

## Phase 2

- [x] Verify Kinlend contract state, market parameters and captured event history.
- [x] Survey 94 V2 pairs, canonical V3 quotes and selected Aero, Ramses, V4 and Nest pools.
- [x] Harden exact-transfer accounting and add guarded partial strategy exits.
- [x] Validate durable local job reservation, same-nonce replacement, confirmations and reorg recovery.
- [x] Add read-only lending evidence, executor permissions, and emergency exit UI.
- [x] Validate local D1 migrations and scheduled heartbeat persistence.
- [x] Add chain-guarded unsigned testnet preparation.
- [ ] Independently verify a safe market, pricing and an economically realistic unwind before adding a production strategy.
- [ ] Owner review of public publishing license and explicit public push approval.
- [ ] Owner Cloudflare authentication and separate hosted testnet or production deployment approval.
