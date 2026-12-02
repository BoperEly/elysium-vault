# Deployment

## Local fork

Build with Foundry and run the loopback Anvil commands in the README. Use chain 31337. The deployment helper validates that the client is Anvil, confirms canonical asset code exists and funds only local addresses using Anvil RPC. It writes a local-only ignored manifest. Use `--fork-block-number <verified-block>` for reproducible forensic runs when the RPC supports that height.

## Static site and API

The public beta uses the existing Cloudflare Pages project and Worker API on Cloudflare Free. Build the existing static frontend with Node 24.17.0 and pnpm 11.25.0. Set `VITE_PUBLIC_BETA=1` and `VITE_DISCOVERY_API=https://elysium-vault-api.boperely-elysium.workers.dev`, and leave `VITE_MODE` and `VITE_ELYSIUM_RPC` unset. The production build fetches network status and market discovery from the Worker. The build generates a Pages `_headers` file that allows the configured public origins and includes the browser bundle dependency licenses.

Market discovery uses the Worker at `apps/api/wrangler.toml` and its `DB` binding. The Worker accepts cross-origin browser reads from `https://elysium-vault-5r9.pages.dev`. Leave `INDEX_FACTORY` and `INDEX_START` unset for the beta. A configured public RPC fallback must match chain ID and tip freshness. Deploy Pages by direct upload using `wrangler pages deploy ./dist --project-name elysium-vault --branch main` from `apps/web`. The GitHub repository and Pages project use separate publication steps.

## Mainnet and testnet

`node contracts/script/prepare-mainnet.mjs` is read-only. The mainnet manifest has no deployed vault factory and the Phase 3 contracts enforce a mainnet creation, deposit and allocation lock. A production release needs separately reviewed artifacts and explicit authorization. Build the separate testnet interface with `VITE_MODE=testnet`. Its signing actions need a verified factory and registry deployment on chain 99801.

## Direct withdrawal

Read `vaultOf(owner, asset)` from a factory address verified for your deployment and check the returned vault’s `owner()` and `asset()`. Read `availableIdleAssets()` and simulate the call on that chain. In the owner’s wallet or contract interface call `withdraw(amount, false)` using token base units. Set the boolean to `true` only to unwrap verified WHYPE into native HYPE. `withdrawAll(bool)` withdraws owner-available idle after position closure. If an adapter holds funds, `exit(minimumAssets, deadline)` or `emergencyExit(minimumAssets, deadline)` precedes full withdrawal. Idle withdrawal remains available while the guardian pause is set.

## Phase 2 free-tier local and hosted setup

Build Pages from the repository root with Node 24.17.0 and run `pnpm install --frozen-lockfile && pnpm build`. The Pages configuration selects `apps/web/dist` when invoked from `apps/web`. Leave `VITE_MODE` unset in Cloudflare Pages. Set `VITE_ELYSIUM_RPC` only for a public unauthenticated RPC. Keep authenticated RPC endpoints in server-side secrets.

From `apps/api`, use these commands with the dedicated emulator configuration.

```powershell
pnpm.cmd exec wrangler d1 migrations apply elysium-vault-local --local --config wrangler.local.toml
pnpm.cmd exec wrangler dev --config wrangler.local.toml --port 8788 --test-scheduled
```

The fixture database ID belongs only to that local configuration. Trigger the local cron endpoint and read `/executor` to verify heartbeat persistence. In an approved free Cloudflare account, create a D1 database, insert its issued binding ID in the production Worker configuration as `DB`, apply migrations to the named remote database, then deploy the read-only Worker. Keep `INDEX_FACTORY` and `INDEX_START` unset until a reviewed deployment exists. Set `RPC_FALLBACK` only after verifying chain identity and freshness. Keep Cron configured for monitoring. Pages may be connected to the repository after the public push is approved. The deploy workflow requires owner Cloudflare authentication. No hosted resource has been provisioned.

### Owner setup after public deployment approval

1. Sign in to a Cloudflare account on the Free plan and activate its included `workers.dev` subdomain in the dashboard. From `apps/api`, run `pnpm exec wrangler login` and approve OAuth in your browser. Run `pnpm exec wrangler whoami` and verify the account before provisioning. [Wrangler authentication](https://developers.cloudflare.com/workers/wrangler/commands/#login) · [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)
2. From `apps/api`, run `pnpm exec wrangler d1 create elysium-vault-beta`. Use the emitted database name and ID in a `[[d1_databases]]` entry with `binding = "DB"` and `migrations_dir = "migrations"` in `wrangler.toml`. Run `pnpm exec wrangler d1 migrations apply elysium-vault-beta --remote` and `pnpm exec wrangler deploy`. Wait for scheduled samples and verify `/health`, `/network`, `/discovery`, `/discovery/history?venue=Kinlend`, and `/executor` on the issued URL. [D1 commands](https://developers.cloudflare.com/d1/wrangler-commands/)
3. Create a Pages Free project, authorize repository access after the public push, and select the approved production branch. Use the root build command and output path above. Set `NODE_VERSION=24.17.0`, `PNPM_VERSION=11.25.0`, and `VITE_DISCOVERY_API` to the Worker URL. Leave `VITE_MODE` unset. Use the assigned `pages.dev` subdomain. Check the Network, Strategies and Security pages and verify the release labels before sharing the public URL. [Pages Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/) · [Build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)

## Testnet preparation

Run `pnpm testnet:prepare` to check chain 99801, test HYPE, and the documented test WHYPE and USDC. The official faucet and explorer returned HTTP 429 from the terminal. [Kinetiq testnet settings](https://elysium.kinetiq.xyz/docs/connecting-to-elysium.md) · [Testnet explorer](https://elysium.kinetiq.xyz/testnet-explorer) · [Testnet faucet](https://elysium.kinetiq.xyz/testnet-faucet)

After compiling with the project’s Solidity settings, run `node contracts/script/prepare-testnet.mjs <public-guardian> <test-WHYPE> <test-USDC>` for unsigned registry calldata. The script checks the chain, token fingerprints and decimals and simulates a zero-value wrap. After separately authorized registry deployments, add `<asset-registry> <strategy-registry> --enable-testnet-creation` to the same command to validate their settings and produce unsigned factory calldata for a fee-free rehearsal. Deployments require separate owner approval. The application’s `deployments/testnet.json` accepts the approved chain ID, block, three deployed addresses and their verified runtime hashes. Update that manifest and rebuild in testnet mode only after those values are recorded. Testnet allocations are disabled. The fork rehearses idle recovery with the real testnet wrapper runtime, and local adapter fixtures exercise simulated exits.

## Disposable executor verification

Start a separate Anvil with `anvil --host 127.0.0.1 --port 8546 --chain-id 31337 --silent`, then run `node tests/local-executor.mjs`. The test uses Anvil-managed disposable accounts and zero-value self-transfers. It snapshots and restores the local state. The journal does not automatically rebroadcast ambiguous, reverted or orphaned jobs, and configured Worker monitoring remains read-only.
