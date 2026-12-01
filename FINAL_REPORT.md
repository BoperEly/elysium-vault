# Elysium Vault development report

The repository delivers a local-fork personal vault and a read-only mainnet website. Production deposits and yield allocation are disabled. No external cloud service or public chain deployment was performed.

## Delivered

- Immutable per-owner, per-asset vaults with owner-only partial and full withdrawals, canonical native HYPE wrapping, idle balance accounting, risk caps, guardian pause, executor revocation and optional performance fees.
- An unregistered ERC-4626 adapter with per-vault share accounting and local loss, illiquidity and minimum-exit checks. There is no active lending market integration.
- React wallet UI with transaction previews and simulation, exact allowance when needed, block-derived balances, recent chain-derived cash-flow history and explicit unavailable states.
- Optional Cloudflare Worker with health, network, protocol, executor, vault discovery and analytics endpoints. Finalized indexing uses atomic D1 checkpoint and reorg logic when configured. The executor is read-only and can simulate and estimate gas for eligible input. No signer is configured.
- ABI exports, verified network manifests, local Anvil deployment, testnet RPC verification, mainnet preparation, CI and operating documentation.

## Verification

The final frozen lockfile install passed using pnpm 11.25.0.

See the linked repository guidance for exact start commands and direct-withdrawal instructions. [README](README.md) · [Deployment](docs/DEPLOYMENT.md)

| Check | Evidence |
|---|---|
| Foundry contract tests | `forge test --use ./.tools/solc-0.8.30.exe --no-match-path contracts/test/ElysiumFork.t.sol` passed 12 tests including 256 fuzz cases and 4,096 state-machine calls with no reverts. |
| Mainnet fork tests | `forge test --use ./.tools/solc-0.8.30.exe --match-path contracts/test/ElysiumFork.t.sol --fork-url https://rpc.elysium.kinetiq.xyz --fork-block-number 14790533 -vv` passed four tests covering canonical USDC and WHYPE deposits and withdrawals, V2 wiring, and a real V3 swap, NFT mint, decrease, collect and burn in fork state. |
| Web and TypeScript | `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, passed under Node 24.17.0. Vitest passed 10 tests, including SQLite checkpoint race and reorg coverage. Playwright passed two tests covering responsive navigation and local wallet connection, network switching, vault creation, native HYPE wrapping, partial and full withdrawal, and exact ERC-20 approval followed by deposit. |
| RPC and executor | `pnpm network:verify`, `node contracts/script/verify-testnet.mjs` and `pnpm executor:dry` verify actual public reads and disabled strategy status. |
| Worker | Local Wrangler returned HTTP 200 for health, live mainnet network status, the protocol registry and executor status. A manual scheduled invocation returned HTTP 200. The local Worker ran without a D1 binding. Hosted D1 was not provisioned. |
| Static analysis | Slither 0.11.6 ran against the vault and ERC-4626 adapter. It flagged external-call balance checks, timestamp guards, native transfer handling and related patterns. No clean scan or independent audit is claimed. [Security review](docs/SECURITY_REVIEW.md) |

## Verified integrations and open work

Uniswap V2 factory and router passed wiring reads, but the canonical pool was economically unusable at the sampled block. Uniswap V3 completed an NFT position lifecycle in a fork test. That primitive test does not establish production strategy suitability. No independent HYPE pricing and risk bounds were verified. V4, Aero and other protocol records remain disabled. No APY or TVL is shown for this application. [Ecosystem research](docs/ECOSYSTEM_RESEARCH.md)

Production work still requires independently reviewed strategy and oracle code, deployment-specific risk parameters, reviewed roles and a verified unwind path. An actual signer, durable nonce journal, receipt confirmation and executor reorg recovery remain deferred. A production D1 deployment and GitHub-hosted CI run have not been exercised.

## Operation and readiness

- Frontend preview: [http://127.0.0.1:5173/](http://127.0.0.1:5173/). Local Worker: [health](http://127.0.0.1:8787/health).
- Infrastructure: Node 24.17.0, pnpm 11.25.0, Foundry 1.9.0, an Elysium RPC, optional Cloudflare Pages, Worker and D1. [Operating costs](docs/OPERATING_COSTS.md)
- A mainnet deployment would need HYPE for gas. The three local contracts used 3,505,111 total gas units in a fork deployment. This is a development measurement. An approved live build needs a new estimate at the intended deployment state.
- Source is committed locally on `main`. The first vault-core revision is `9b0436d`. Run `git rev-parse HEAD` for the exact checkout revision. No GitHub push was performed.
