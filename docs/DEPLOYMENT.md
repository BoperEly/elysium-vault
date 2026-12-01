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
