# Deployment

## Idle Vault V2 production

[Idle Vault V2](https://erolend.xyz/fund) uses a verified Elysium Mainnet factory. The [production record](../deployments/idle-v2-production.json) contains the exact source commit, factory runtime fingerprint, creation and activation transactions, and Pages rollback target. The contracts have not been independently audited.

To reproduce the production build, use the pinned toolchain, set the public build variables below, and set `VITE_IDLE_V2_RELEASE` to the JSON serialization of the record’s `release` object. Check the receipts and live factory with `contracts/script/prepare-idle-v2.mjs` using `EROLEND_IDLE_V2_DEPLOYMENT_TX` and `EROLEND_IDLE_V2_ACTIVATION_TX`. The separate legacy mainnet manifest remains locked.

The V2 factory controls vault creation and entry for native HYPE and USDC. The administrator can pause entry. Each owner retains on-chain withdrawal rights during a pause or a Pages rollback. V2 disallows allocations and executor grants. Strategy-enabled custody needs a separate release and each owner must choose whether to transfer assets.

## EVLE production interface

Set `VITE_EVLE_DEPLOYMENT` to the `address`, `runtimeHash`, and `blockNumber` from [the verified EVLE record](../deployments/evle-mainnet.json). This makes EVLE primary across the five lending views even when entry is closed. Keep `VITE_IDLE_V2_RELEASE` set for live custody and preserve `/portfolio?lending=legacy`. Supply requires a separately approved and bound risk runtime, and borrowing also requires live on-chain risk and account capacity.

The existing Worker cron checks the bound EVLE policy every two minutes through the existing RPC pool and stores the latest result in the existing heartbeat row. `/markets/evle/risk` reports unavailable after three minutes without a fresh check. Unbound or unapproved sources cannot produce qualified results. Set `EVLE_APPROVED_RISK_HASH` and the frontend `primaryRiskHash` only after separate review and approval of the bound policy. The monitor cannot send transactions.

## Local fork

Build with Foundry and run the loopback Anvil commands in the README. Use chain 31337. The deployment helper validates that the client is Anvil, confirms canonical asset code exists and funds only local addresses using Anvil RPC. It writes a local-only ignored manifest. Use `--fork-block-number <verified-block>` for reproducible forensic runs when the RPC supports that height.

## Static site and API

The public beta uses the existing Cloudflare Pages project and Worker API on Cloudflare Free. Build the existing static frontend with Node 24.17.0 and pnpm 11.25.0. Set `VITE_PUBLIC_BETA=1` and `VITE_DISCOVERY_API=https://elysium-vault-api.boperely-elysium.workers.dev`, and leave `VITE_MODE` and `VITE_ELYSIUM_RPC` unset. The production build fetches network status and market discovery from the Worker. The build generates a Pages `_headers` file that allows the configured public origins and includes the browser bundle dependency licenses.

Before any approved update, record the exact source commit, current Pages production deployment, current Worker version and a D1 Time Travel bookmark. Confirm the account is on Free and has room in its current daily row and request budgets. After uploading an approved read-only build, check HTTPS, CSP, `/health`, `/network`, `/discovery` and D1 history. Restore Pages or Worker to the recorded version on a release regression. Review the D1 restore separately because restoring the database can replace newer observations. [Release gates](RELEASE_GATES.md) · [Pages rollback](https://developers.cloudflare.com/pages/configuration/rollbacks/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

Market discovery uses the Worker at `apps/api/wrangler.toml` and its `DB` binding. The Worker accepts cross-origin browser reads from `https://elysium-vault-5r9.pages.dev`. Leave `INDEX_FACTORY` and `INDEX_START` unset for the beta. A configured public RPC fallback must match chain ID and tip freshness. Deploy Pages by direct upload using `wrangler pages deploy ./dist --project-name elysium-vault --branch main` from `apps/web`. The GitHub repository and Pages project use separate publication steps.

## Erolend custom domain release

The candidate uses the existing `elysium-vault` Pages project, the existing Worker hostname `elysium-vault-api.boperely-elysium.workers.dev`, and the existing D1 binding. The Worker candidate permits the exact `https://erolend.xyz` and existing Pages origins. The Pages build uses `VITE_PUBLIC_BETA=1` and `VITE_DISCOVERY_API=https://elysium-vault-api.boperely-elysium.workers.dev`, with no mode override. Pages serves the static files and uses its built-in SPA fallback. No separate API DNS record or D1 migration is needed. [Pages serving behavior](https://developers.cloudflare.com/pages/configuration/serving-pages/)

On December 4, 2026, the owner reported that Hostinger had the assigned nameservers `eoin.ns.cloudflare.com` and `gabriella.ns.cloudflare.com`. Google and Cloudflare recursive DNS both returned NXDOMAIN for the apex. The Cloudflare session had expired, so authenticated zone status and current account usage could not be verified. The legacy Pages site served HTTPS with CSP. The Worker reported a fresh Elysium tip, 21 read-only discovery observations and 12 Kinlend history samples. The live Worker permitted the legacy Pages origin and rejected the apex and www origins. The candidate adds exact apex CORS.

### Publication checklist

1. **Verify delegation and the Free plan.** In the Cloudflare dashboard, confirm the `erolend.xyz` zone is Active and Free. Check that the parent `.xyz` delegation and public recursive DNS both return the two assigned nameservers. Confirm current account usage and available headroom. The prior account snapshot had zero subscriptions, about 3.1 MB of D1 storage, 1,065 Worker requests, and 4,665 D1 rows read and 2,336 written that day at review time. The cron runs up to 1,440 times per day, with up to 720 discovery slots before backoff. Free allowances include 100,000 Worker requests, 5 million D1 rows read and 100,000 rows written per day, and 500 Pages deployments per month. [Custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [Pages limits](https://developers.cloudflare.com/pages/platform/limits/)
2. **Approve the read-only release.** Record the reviewed source SHA and production artifact. Confirm the public [@ErolendXyz profile](https://x.com/ErolendXyz) opens for a signed-out visitor. Obtain owner approval for publication and for shipping EQNVDA, EQTSLA, BLOB and ICE with names only. [Artwork coverage](ASSET_BRAND_COVERAGE.md)
3. **Capture rollback targets before any changes.** Record the current Pages production deployment, Worker version, D1 Time Travel bookmark and current zone records and rules. The last verified Pages and Worker rollback IDs were `f0323747-206a-40da-80ff-a8e23a73b6c1` and `b95e0440-562d-4864-9ad0-f7300a309a22`. Refresh them before the approved release.
4. **Publish Worker, then Pages.** Deploy the reviewed `apps/api/wrangler.toml` configuration to the existing Worker. Retain the `workers.dev` hostname, cron, rate limiter and existing D1 binding. Verify `/health` and `/discovery` with each approved `Origin` header and check for a matching `Access-Control-Allow-Origin` and `Vary: Origin`. Check that www, HTTP and an unrelated origin receive no CORS grant. Upload the approved static artifact to the existing Pages production project using the direct-upload command above. Smoke-test the existing Pages hostname before attaching the apex.
5. **Attach the apex and enable HTTPS.** Add `erolend.xyz` in the Pages project's Custom domains workflow and allow it to create the proxied apex record. Wait for Pages to show the domain Active and for edge certificates to cover both apex and www. Confirm that HTTP requests redirect to HTTPS. Keep the legacy Pages hostname accessible until a later migration decision. [Custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/)
6. **Enable the www redirect.** In Cloudflare DNS add the proxied `A www 192.0.2.1` record. Activate a Bulk Redirect from `www.erolend.xyz` to `https://erolend.xyz` with status `301`, subpath matching, path suffix and query string preservation. Scope the rule to www. Check that `https://www.erolend.xyz/?check=1` redirects to `https://erolend.xyz/?check=1`. [Cloudflare www redirect](https://developers.cloudflare.com/pages/how-to/www-redirect/)
7. **Smoke-test both public entry points.** Check HTTPS, response headers, the canonical URL, `/robots.txt`, `/sitemap.xml`, the favicon and social image. The sitemap lists the clean public paths and Docs articles. Verify direct loads and refreshes on those routes. Verify Open app opens Earn, Docs links and mobile navigation work, and normal navigation has no browser errors. Connect a browser wallet, switch to Elysium and change accounts. Confirm that Portfolio reads supported balances and positions without a signature or transaction prompt. Check Earn and Borrow evidence, freshness and unavailable states. Verify `/health`, `/network`, `/discovery` and `/discovery/history?venue=Kinlend`, including disabled allocation and current timestamps where applicable.
8. **Roll back on regression.** Restore the previous Pages deployment or Worker version and recheck legacy access. A previous Worker version may lack apex CORS. In that case, pause the apex migration and disable the www rule or remove the new Pages domain attachment as needed. Use the recorded zone configuration to reverse launch-only records and rules. A D1 restore replaces newer data and requires separate approval. [Pages rollback](https://developers.cloudflare.com/pages/configuration/rollbacks/) · [Workers rollback](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
9. **Keep financial execution gated.** Direct lending still needs executable exits at the intended size, approval-flow review and sign-off. Direct borrowing also needs qualified independent pricing, freshness and deviation bounds, and a reviewed wallet execution path. Personal Vault V1 needs independently reviewed contracts and dependencies, approved public roles, and separately approved deployment and activation. Automated allocation also needs qualified pricing and liquidity verification and reviewed adapter admission. [Financial readiness](FINANCIAL_READINESS.md) · [Release gates](RELEASE_GATES.md)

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
