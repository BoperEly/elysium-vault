# Erolend

<img src="apps/web/public/assets/brand/erolend.webp" width="112" alt="Erolend logo">

**The open capital layer for Elysium.**

[Website](https://erolend.xyz) · [Launch App](https://erolend.xyz/earn) · [Docs](https://erolend.xyz/docs) · [X](https://x.com/ErolendXyz)

Erolend is an independent, open-source decentralized finance project building a unified experience for lending, borrowing, and non-custodial vault strategies on Elysium.

Designed around user ownership, transparent markets, and risk-aware capital allocation, Erolend aims to simplify how users discover and interact with decentralized financial opportunities.

## Overview

Decentralized capital markets are often fragmented across multiple protocols, interfaces, and financial strategies.

Erolend brings market discovery, portfolio monitoring, and developing financial infrastructure together within a single application.

Our vision is to create an accessible capital layer where users can explore opportunities, manage supported positions, and eventually access qualified financial strategies while retaining control of their assets.

## Products

### Earn

A non-custodial vault product in development, designed to provide access to qualified lending and capital allocation strategies.

Explore available market observations, indicative rates, and supported assets.

[Explore Earn](https://erolend.xyz/earn)

### Borrow

A unified interface for discovering collateralized borrowing opportunities across supported Elysium lending markets.

Compare collateral assets, available liquidity, borrowing rates, liquidation parameters, and market-specific risks.

[Explore Borrow](https://erolend.xyz/borrow)

### Markets

Discover decentralized financial markets through verified blockchain observations.

Explore market liquidity, lending opportunities, interest rates, supported assets, and strategy eligibility.

[Explore Markets](https://erolend.xyz/markets)

### Portfolio

Connect a compatible wallet to view supported asset balances and existing positions across verified lending markets.

Portfolio is designed to provide transparent, consolidated financial information without requiring spending authorization.

[Explore Portfolio](https://erolend.xyz/portfolio)

## How Erolend Works

Erolend separates its application interface, market discovery infrastructure, personal vault contracts, strategy integration, and execution permissions.

The architecture is designed around several core components:

- **Application** — A unified interface for discovering markets and monitoring supported positions.
- **Market discovery** — Blockchain-backed observations of external financial markets.
- **EVLE native lending** — Erolend’s on-chain USDC market against WHYPE collateral on Elysium. The market accounts for real lender cash, debt, and borrower interest. Its virtual reserve affects borrowing rates only.
- **Idle Vault V2** — Separate, live vaults for owner-controlled HYPE and USDC custody and withdrawals.
- **Strategy integration** — Controlled interaction with qualified external financial protocols.
- **Execution engine** — Restricted and explicitly authorized financial operations under development.

A discovered market is not automatically approved for production allocation.

Strategy eligibility depends on pricing reliability, liquidity, execution economics, protocol behavior, and security requirements.

## Core Principles

- User-controlled ownership.
- Transparent and verifiable financial data.
- Risk-aware capital allocation.
- Restricted execution permissions.
- Open-source infrastructure.
- Responsible development and financial activation.

Erolend does not promise fixed returns, guaranteed profits, or risk-free financial activity.

## Built on Elysium

Erolend is currently focused on the Elysium ecosystem.

Its market discovery infrastructure observes supported on-chain financial opportunities and external protocol data.

Erolend is an independent project. External protocol integration does not imply an official partnership or endorsement.

## Current Availability

The public Erolend application currently supports:

- Live market discovery.
- Read-only wallet connectivity.
- Supported asset balances.
- Verified lending position monitoring.
- Borrowing market exploration.
- Product documentation.

Idle Vault V2 supports mainnet deposits and owner withdrawals. [EVLE](deployments/evle-mainnet.json) is the app’s primary lending market. Earn, Borrow, Markets, Portfolio, and Activity show native on-chain data. Supply and borrowing remain closed while EVLE qualifies independent pricing, authenticated sequencer status, and executable liquidation under stress. [Legacy positions](https://erolend.xyz/portfolio?lending=legacy) remain accessible. Automated strategy allocation remains disabled.

Development tests are not equivalent to an independent security audit or production deployment.

## Security

Erolend's architecture is designed around asset isolation, owner-controlled withdrawals, restricted permissions, and conservative strategy admission.

The project uses automated testing, static analysis, and local blockchain fork testing.

An independent production security audit has not yet been completed.

All decentralized financial activity involves risk, including smart contract vulnerabilities, liquidity shortages, liquidation, oracle failures, and asset losses.

Read the [Security Policy](SECURITY.md) and [Erolend Docs](https://erolend.xyz/docs) for additional information.

## Open Source

Erolend's original source code is available under the MIT License.

The repository contains the application, market data infrastructure, smart contracts, SDK, configuration packages, and supporting technical documentation.

For development setup, architecture, and testing instructions, see:

- [Development Guide](docs/DEVELOPMENT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Security Policy](SECURITY.md)
- [License](LICENSE)

## Official Links

| Resource | Link |
| --- | --- |
| Website | https://erolend.xyz |
| Application | https://erolend.xyz/earn |
| Documentation | https://erolend.xyz/docs |
| X | https://x.com/ErolendXyz |
| GitHub | https://github.com/erolend/erolend |

No official Erolend token has been announced.

Always verify project announcements and links through official channels.
