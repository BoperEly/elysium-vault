# Deployment

## Local fork

Build with Foundry and run the loopback Anvil commands in the README. Use chain 31337. The deployment helper validates that the client is Anvil, confirms canonical asset code exists and funds only local addresses using Anvil RPC. It writes a local-only ignored manifest. Use `--fork-block-number <verified-block>` for reproducible forensic runs when the RPC supports that height.

## Static site and API

The public beta uses the existing Cloudflare Pages project and Worker API on Cloudflare Free. Build the existing static frontend with Node 24.17.0 and pnpm 11.25.0. Set `VITE_PUBLIC_BETA=1` and `VITE_DISCOVERY_API=https://elysium-vault-api.boperely-elysium.workers.dev`, and leave `VITE_MODE` and `VITE_ELYSIUM_RPC` unset. The production build fetches network status and market discovery from the Worker. The build generates a Pages `_headers` file that allows the configured public origins and includes the browser bundle dependency licenses.

Before any approved update, record the exact source commit, current Pages production deployment, current Worker version and a D1 Time Travel bookmark. Confirm the account is on Free and has room in its current daily row and request budgets. After uploading an approved read-only build, check HTTPS, CSP, `/health`, `/network`, `/discovery` and D1 history. Restore Pages or Worker to the recorded version on a release regression. Review the D1 restore separately because restoring the database can replace newer observations. [Release gates](RELEASE_GATES.md) · [Pages rollback](https://developers.cloudflare.com/pages/configuration/rollbacks/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

Market discovery uses the Worker at `apps/api/wrangler.toml` and its `DB` binding. The Worker accepts cross-origin browser reads from `https://elysium-vault-5r9.pages.dev`. Leave `INDEX_FACTORY` and `INDEX_START` unset for the beta. A configured public RPC fallback must match chain ID and tip freshness. Deploy Pages by direct upload using `wrangler pages deploy ./dist --project-name elysium-vault --branch main` from `apps/web`. The GitHub repository and Pages project use separate publication steps.

## Erolend custom domain release

The candidate uses the existing `elysium-vault` Pages project, the existing Worker hostname `elysium-vault-api.boperely-elysium.workers.dev`, and the existing D1 binding. The Worker candidate permits the exact `https://erolend.xyz` and existing Pages origins. The Pages build uses `VITE_PUBLIC_BETA=1` and `VITE_DISCOVERY_API=https://elysium-vault-api.boperely-elysium.workers.dev`, with no mode override. No separate API DNS record or D1 migration is needed.

On December 3, 2026, public DNS returned NXDOMAIN for the apex and the registry RDAP returned HTTP 404. Cloudflare listed no matching zone and the project listed only its Pages hostname. The owner must secure or verify control of the domain, delegate the assigned Cloudflare nameservers and authorize the release. Attach the apex to Pages using its Custom domains workflow once the zone is active. [Cloudflare custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/)

The authenticated Cloudflare account reported zero subscriptions and the D1 database size was 3,129,344 bytes. Account-wide analytics since 00:00 UTC showed 1,065 Worker requests with zero errors, 4,665 D1 rows read and 2,336 written at the time of review. One scheduled trigger invokes the Worker up to 1,440 times per day, with up to 720 discovery slots before backoff. Refresh usage before release. Free limits include 100,000 Worker requests/day, 5 million D1 rows read/day, 100,000 D1 rows written/day and 500 Pages deployments/month. The candidate has 35 files and its largest file is 427,612 bytes. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [Pages limits](https://developers.cloudflare.com/pages/platform/limits/)

After approval, capture fresh rollback IDs and a Time Travel bookmark, then release the Worker CORS configuration first and check both allowed origins. Upload the approved Pages artifact and confirm HTTPS and discovery before exposing the custom domain. The verified rollback targets at review were Pages `f0323747-206a-40da-80ff-a8e23a73b6c1` and Worker `b95e0440-562d-4864-9ad0-f7300a309a22`. D1 returned a usable-format bookmark. A database restore requires separate approval. [Pages rollback](https://developers.cloudflare.com/pages/configuration/rollbacks/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

## Mainnet and testnet

Live testnet deployment was skipped by the owner. Public testnet receipts and public wallet verification remain a release testing gap. Phase 6 transactions used loopback Anvil and Elysium Mainnet forks. Keep the live Mainnet manifest read-only.

### Phase 6 locked review candidate

`ProductionCandidateFactory` inherits the permanent factory guard and independently forces creation off. It requires canonical USDC and WHYPE, caps of 1,000 USDC and 10 WHYPE, a common guardian and zero strategy reviewer. A nonzero `reviewCommitment` identifies the reviewed constructor inputs and artifacts. It does not turn on any function. An activatable successor needs separate reviewed code and explicit owner authorization. Candidate deposits, strategy admission and performance fees are closed.

1. Build with pinned Foundry and Solidity 0.8.30 using the Cancun target and 200 optimizer runs in `foundry.toml`. Run `forge build`, then `node contracts/script/prepare-mainnet.mjs`. The script validates Mainnet chain identity, token bytecode presence and decimals, and prints init-code and runtime-template hashes and a current gas quote. Set `CANDIDATE_RPC=https://elysium.drpc.org` to use the verified alternate read-only endpoint.
2. Set `CANDIDATE_GUARDIAN` to the public guardian address to encode unsigned registry constructors. Configure the candidate bytes with `CANDIDATE_ASSET_REGISTRY`, `CANDIDATE_STRATEGY_REGISTRY` and `CANDIDATE_REVIEW_COMMITMENT`. For rehearsal, use the addresses from the disposable fork. The command emits zero-value deployment data without a sender, nonce or signature. Runtime-template hashes include immutable placeholders.
3. To estimate gas, start Anvil on `127.0.0.1` with local chain ID `31337` and `--fork-block-number 14825990` against the verified Elysium Mainnet RPC. Deploy both registries only to that disposable Anvil fork with the canonical assets and zero reviewer. Pass those local addresses and a rehearsal review commitment to step 2, with `CANDIDATE_ANVIL` set to the loopback URL. The script uses `eth_estimateGas` against Anvil and uses the current Mainnet gas quote only for cost arithmetic.

The rehearsal estimated 232,221 gas for `AssetRegistry`, 389,283 for `StrategyRegistry`, and 3,646,501 for `ProductionCandidateFactory`. The combined 4,268,005 gas at 501,350,000 wei per gas corresponds to approximately 0.00214 HYPE before a gas buffer. The quote came from Mainnet block 15,047,277. Re-estimate with reviewed inputs if a later release is authorized. No production transaction was sent.

## Direct withdrawal

Read `vaultOf(owner, asset)` from a factory address verified for your deployment and check the returned vault’s `owner()` and `asset()`. Read `availableIdleAssets()` and simulate the call on that chain. In the owner’s wallet or contract interface call `withdraw(amount, false)` using token base units. Set the boolean to `true` only to unwrap verified WHYPE into native HYPE. `withdrawAll(bool)` withdraws owner-available idle after position closure. If an adapter holds funds, `exit(minimumAssets, deadline)` or `emergencyExit(minimumAssets, deadline)` precedes full withdrawal. Idle withdrawal remains available while the guardian pause is set.

## Cloudflare Free local and hosted setup

Build Pages from the repository root with Node 24.17.0 and run `pnpm install --frozen-lockfile && pnpm build`. The Pages configuration selects `apps/web/dist` when invoked from `apps/web`. Leave `VITE_MODE` unset in Cloudflare Pages. Set `VITE_ELYSIUM_RPC` only for a public unauthenticated RPC. Keep authenticated RPC endpoints in server-side secrets.

From `apps/api`, use these commands with the dedicated emulator configuration.

```powershell
pnpm.cmd exec wrangler d1 migrations apply elysium-vault-local --local --config wrangler.local.toml
pnpm.cmd exec wrangler dev --config wrangler.local.toml --port 8788 --test-scheduled
```

The fixture database ID belongs only to that local configuration. Trigger the local cron endpoint and read `/executor` to verify heartbeat persistence. For the existing hosted Worker, apply remote migrations to `elysium-vault-beta` before deploying changes that depend on them. Keep `INDEX_FACTORY` and `INDEX_START` unset for the beta. PublicNode is the primary provider, followed by dRPC and Kinetiq. The Worker checks chain identity and tip freshness before accepting a provider. `/executor` reports RPC outages and recent scheduled reads. `/discovery/history` provides the stored observations.

### Owner setup after public deployment approval

1. Sign in to a Cloudflare account on the Free plan and activate its included `workers.dev` subdomain in the dashboard. From `apps/api`, run `pnpm exec wrangler login` and approve OAuth in your browser. Run `pnpm exec wrangler whoami` and verify the account before provisioning. [Wrangler authentication](https://developers.cloudflare.com/workers/wrangler/commands/#login) · [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)
2. From `apps/api`, run `pnpm exec wrangler d1 create elysium-vault-beta`. Use the emitted database name and ID in a `[[d1_databases]]` entry with `binding = "DB"` and `migrations_dir = "migrations"` in `wrangler.toml`. Run `pnpm exec wrangler d1 migrations apply elysium-vault-beta --remote` and `pnpm exec wrangler deploy`. Wait for scheduled samples and verify `/health`, `/network`, `/discovery`, `/discovery/history?venue=Kinlend`, and `/executor` on the issued URL. [D1 commands](https://developers.cloudflare.com/d1/wrangler-commands/)
3. Create a Pages Free project, authorize repository access after the public push, and select the approved production branch. Use the root build command and output path above. Set `NODE_VERSION=24.17.0`, `PNPM_VERSION=11.25.0`, and `VITE_DISCOVERY_API` to the Worker URL. Leave `VITE_MODE` unset. Use the assigned `pages.dev` subdomain. Check the Network, Strategies and Security pages and verify the release labels before sharing the public URL. [Pages Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/) · [Build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)

## Testnet preparation

Run `pnpm testnet:prepare` to check chain 99801, test HYPE, and the documented test WHYPE and USDC. The official faucet and explorer returned HTTP 429 from the terminal. [Kinetiq testnet settings](https://elysium.kinetiq.xyz/docs/connecting-to-elysium.md) · [Testnet explorer](https://elysium.kinetiq.xyz/testnet-explorer) · [Testnet faucet](https://elysium.kinetiq.xyz/testnet-faucet)

Use the official faucet in a browser when it accepts requests. If the dedicated wallet already has HyperEVM Testnet HYPE, Kinetiq lists a testnet bridge. Quicknode’s listed free drip requires a mainnet balance, so it was excluded for the dedicated testnet-only wallet. No claim or bridge transaction was performed. [Kinetiq testnet bridge](https://elysium.kinetiq.xyz/testnet-bridge) · [Quicknode faucet requirements](https://faucet.quicknode.com/elysium/testnet)

After compiling with the project’s Solidity settings, run the commands below with public addresses and hashes.

```text
node contracts/script/prepare-testnet.mjs <public-testnet-guardian> <test-WHYPE> <test-USDC>
node contracts/script/prepare-testnet.mjs <public-testnet-guardian> <test-WHYPE> <test-USDC> <asset-registry> <strategy-registry> --enable-testnet-creation
node contracts/script/prepare-testnet.mjs <public-testnet-guardian> <test-WHYPE> <test-USDC> <asset-registry-tx> <strategy-registry-tx> <factory-tx> --verify-deployment
```

The first command produces wallet-ready unsigned registry data and read-only gas estimates. Review the chain ID, the test wallet, zero value, caps and calldata hashes, then explicitly authorize the testnet deployment before any broadcast. When both registries have confirmed, the second command validates their settings and prepares unsigned factory calldata. The third command checks successful receipts, the deployment sender, exact creation input, pinned and current runtime, and registry wiring. Review that evidence before marking the deployment approved in `deployments/testnet.json`. The approval remains empty until real receipts exist.

Build the separate testnet artifact from `apps/web` with `VITE_MODE=testnet`, leaving the mainnet API override unset. Use the generated `dist-testnet` directory and `wrangler.testnet.toml`. The intended Cloudflare Pages Free project is `elysium-vault-testnet`. It requires separate approval before creation or upload. Use the existing mainnet Pages configuration for the public beta. Testnet signing remains gated on verified deployment and token evidence. Testnet supports only idle custody and recovery, and reportable browser activity comes from confirmed receipts and events.

## Worker RPC reliability

The hourly cadence consists of 60 lightweight scheduled network checks and up to 30 market sampling slots. Visitors reuse the stored network snapshot through `/network`. Each market invocation caps upstream HTTP requests at 24, uses JSON-RPC batches when accepted, and retains per-provider cooldown and batch support in D1. Provider backoff uses `Retry-After` when it exceeds the exponential delay. Consecutive discovery failures stretch the next sample interval to four or eight minutes. Failed or rate-limited samples cannot replace valid discovery history, and stale network samples keep their original block timestamp. The optional vault event index remains off.

## Disposable executor verification

Start a separate Anvil with `anvil --host 127.0.0.1 --port 8546 --chain-id 31337 --silent`, then run `node tests/local-executor.mjs`. The test uses Anvil-managed disposable accounts and zero-value self-transfers. It snapshots and restores the local state. The journal does not automatically rebroadcast ambiguous, reverted or orphaned jobs, and configured Worker monitoring remains read-only.
