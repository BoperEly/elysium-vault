# Deployment

## Local fork

Build with Foundry and run the loopback Anvil commands in the README. Use chain 31337. The deployment helper validates that the client is Anvil, confirms canonical asset code exists and funds only local addresses using Anvil RPC. It writes a local-only ignored manifest. Use `--fork-block-number <verified-block>` for reproducible forensic runs when the RPC supports that height.

## Static site and API

Use a Cloudflare Pages Free project with Node 24.17.0 and pnpm 11.25.0. Build using `pnpm install --frozen-lockfile && pnpm build` from the repository root and set the output directory to `apps/web/dist`. Leave `VITE_MODE` unset when hosting. The application uses public RPC directly for its read-only network view.

The optional Worker uses `apps/api/wrangler.toml`. Create a D1 database on the free plan when indexing is needed, enter its real identifier under a `DB` binding, then apply migrations with Wrangler from `apps/api`. Set `INDEX_FACTORY` and `INDEX_START` only after a reviewed factory is deployed and its creation block is recorded. Configure a verified alternative endpoint via `RPC_FALLBACK` when available. Current deployments have no automatic publishing step.

## Mainnet and testnet

`node contracts/script/prepare-mainnet.mjs` is read-only. The manifest intentionally carries no deployed factory address. An eventual deployment requires official network revalidation, independent security review, verified chain-guarded bytecode, owner approval of guardian/caps/fees, and a current HYPE gas estimate plus explicit broadcast authorization. Testnet RPC was verified independently and has no configured wallet transaction path in this application.

## Direct withdrawal

Read `vaultOf(owner, asset)` from a factory address verified for your deployment and check the returned vault’s `owner()` and `asset()`. Read `availableIdleAssets()` and simulate the call on that chain. In the owner’s wallet or contract interface call `withdraw(amount, false)` using token base units. Set the boolean to `true` only to unwrap verified WHYPE into native HYPE. `withdrawAll(bool)` withdraws owner-available idle after position closure. If an adapter holds funds, `exit(minimumAssets, deadline)` or `emergencyExit(minimumAssets, deadline)` precedes full withdrawal. Idle withdrawal remains available while the guardian pause is set.

## Phase 2 free-tier local and hosted setup

Build Pages from the repository root with Node 24.17.0 and run `pnpm install --frozen-lockfile && pnpm build`. The Pages configuration selects `apps/web/dist` when invoked from `apps/web`. Leave `VITE_MODE` unset in Cloudflare Pages. Set `VITE_ELYSIUM_RPC` only for a public unauthenticated RPC. Keep authenticated RPC endpoints in server-side secrets.

From `apps/api`, use these commands with the dedicated emulator configuration.

```powershell
pnpm.cmd exec wrangler d1 migrations apply elysium-vault-local --local --config wrangler.local.toml
pnpm.cmd exec wrangler dev --config wrangler.local.toml --port 8788
```

The fixture database ID belongs only to that local configuration. Trigger the local cron endpoint and read `/executor` to verify heartbeat persistence. In an approved free Cloudflare account, create a D1 database, insert its issued binding ID in the production Worker configuration as `DB`, apply migrations to the named remote database, then deploy the read-only Worker. Keep `INDEX_FACTORY` and `INDEX_START` unset until a reviewed deployment exists. Set `RPC_FALLBACK` only after verifying chain identity and freshness. Keep Cron configured for monitoring. Pages may be connected to the repository after the public push is approved. The deploy workflow requires owner Cloudflare authentication. No hosted resource has been provisioned.

## Testnet preparation

Explicitly verify Elysium testnet ID 99801 and test HYPE. Run `pnpm testnet:prepare` for a read-only check. Pass a public guardian and independently sourced test WHYPE and USDC addresses to the script to encode unsigned registry constructors. The script guards chain identity, rejects the known mainnet asset addresses, verifies runtime and decimals, and simulates a zero-value wrap. Token provenance requires separate review and the proposed factory is creation-disabled. Use the resulting registry addresses and `false` in the factory constructor only after the owner approves a testnet deployment. The official faucet and explorer links returned HTTP 429 from the terminal. The owner can open the faucet normally for disposable test HYPE. No Elysium testnet deployment was verified for Kinlend or the supported mainnet DEX candidates. [Kinetiq testnet settings](https://elysium.kinetiq.xyz/docs/connecting-to-elysium.md) · [Testnet faucet](https://elysium.kinetiq.xyz/testnet-faucet)

## Disposable executor verification

Start a separate Anvil with `anvil --host 127.0.0.1 --port 8546 --chain-id 31337 --silent`, then run `node tests/local-executor.mjs`. The test uses Anvil-managed disposable accounts and zero-value self-transfers. It snapshots and restores the local state. The journal does not automatically rebroadcast ambiguous, reverted or orphaned jobs, and configured Worker monitoring remains read-only.
