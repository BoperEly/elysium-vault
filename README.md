# Elysium Vault

Elysium Vault is an original personal-vault application for Kinetiq Elysium. The initial implementation supports owner-controlled idle deposits and withdrawals on a loopback Anvil fork with canonical WHYPE and USDC. The default web build is a read-only mainnet explorer. Strategy allocation and public deposits are disabled.

**Experimental and unaudited.** The public beta shows read-only mainnet evidence and does not connect a signing wallet. Rates and liquidity observations are research inputs. Original code is distributed under the MIT License. [License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Security disclosures](SECURITY.md)

See the [user guide](docs/PUBLIC_GUIDE.md) for current functionality and disclosure drafts, and the [release gates](docs/RELEASE_GATES.md) and [audit package](docs/AUDIT_PACKAGE.md) for review evidence.

## Start locally

Required tools are Node.js 24.17.0 LTS, pnpm 11.25.0 and Foundry 1.9.0. Commands use PowerShell. Use `pnpm` on Unix.

```powershell
pnpm.cmd install --frozen-lockfile
forge build
pnpm.cmd abi:export
```

On Windows, if Foundry cannot download the compiler, run `node contracts/script/get-solc-windows.mjs` then `forge build --use ./.tools/solc-0.8.30.exe`. The download is checked against the published SHA-256.

In a separate terminal, start a loopback fork using local chain ID 31337.

```powershell
anvil --host 127.0.0.1 --port 8545 --chain-id 31337 --fork-url https://rpc.elysium.kinetiq.xyz --silent
```

Deploy to that fork, then start the browser application.

```powershell
pnpm.cmd local:deploy
$env:VITE_MODE = 'local'
pnpm.cmd dev
```

Open [the local preview](http://127.0.0.1:5173/). For a dedicated development wallet, pass its **public address** to `node contracts/script/local.mjs <public-address>` instead of the first deployment command. The script gives that address a local HYPE balance using Anvil. Select WHYPE as the asset and native HYPE as the deposit input to exercise wrapping. USDC deposits need a local USDC balance. Set your wallet network to loopback RPC, chain 31337 and symbol HYPE. Use a development-only account. No wallet secrets are handled by the application or the deployment script.

## Checks

```powershell
pnpm.cmd typecheck
pnpm.cmd lint
pnpm.cmd test
pnpm.cmd build
pnpm.cmd contracts:test
pnpm.cmd network:verify
forge test --match-path contracts/test/ElysiumFork.t.sol --fork-url https://rpc.elysium.kinetiq.xyz -vv
$env:E2E_LOCAL = '1'
$env:PLAYWRIGHT_CHANNEL = 'msedge'
pnpm.cmd test:browser
pnpm.cmd executor:dry
pnpm.cmd --filter '@elysium/api' dev
```

Browser tests require a running frontend and freshly deployed local fork for the wallet flow. Set `PLAYWRIGHT_CHANNEL=msedge` for an installed Edge browser or install Playwright’s Chromium. Source and operating notes are in [Architecture](docs/ARCHITECTURE.md), [Deployment](docs/DEPLOYMENT.md), and [Security](SECURITY.md).

Phase 2 records Kinlend market reads and DEX quotes in the [market evidence](docs/PHASE2_MARKETS.md). The [deployment runbook](docs/DEPLOYMENT.md) covers the local D1 fixture, disposable executor recovery test and unsigned testnet preparation.
