# Getting started

## Introduction

The open capital layer for Elysium.

Erolend is an independent decentralized finance project building a unified experience for lending, borrowing, and intelligent capital allocation on Elysium.

Decentralized financial markets offer a wide range of opportunities, but discovering, evaluating, and managing those opportunities can require interacting with multiple applications, understanding different risk models, and monitoring changing market conditions.

Erolend is designed to bring these activities together through a consistent interface focused on transparency, user control, and accessible financial infrastructure.

Our long-term vision is to make capital more productive without requiring users to surrender control of their assets.

### What Erolend is building

**Earn**

A non-custodial vault experience designed to help users access qualified lending and other decentralized financial strategies.

**Borrow**

A unified interface for discovering collateralized borrowing opportunities across supported lending markets.

**Markets**

A transparent view of observed market liquidity, interest rates, supported assets, and relevant risk information.

**Portfolio**

A consolidated experience for monitoring supported positions, balances, and financial activity.

### Our principles

- User-controlled assets.
- Transparent market information.
- Risk-aware capital allocation.
- Verifiable financial data.
- Responsible automation.
- Open financial infrastructure.

Erolend does not promise fixed returns, guaranteed profits, or risk-free financial activity.

### Current availability

Erolend currently provides a read-only market discovery experience. Vault operations have been exercised in controlled development environments, but real-money deposits, withdrawals through new Erolend vaults, borrowing execution, and automated strategy execution are not currently enabled.

These capabilities require further validation before public activation.

## How Erolend Works

Erolend is designed as an application and vault infrastructure layer connecting users with decentralized financial opportunities.

Rather than requiring users to navigate each supported protocol separately, Erolend aims to provide a consistent experience for exploring markets, evaluating risk, and managing supported positions.

The architecture separates several responsibilities.

**Application interface**

The interface presents verified market information, supported asset details, position views, and transaction preparation when available.

**Market discovery**

The discovery system reads available blockchain and protocol data to identify lending markets and other financial opportunities.

**Personal vault infrastructure**

The vault architecture is designed to isolate user assets and enforce ownership and permission boundaries.

**Strategy infrastructure**

Strategies define how approved assets may interact with qualified external financial protocols.

**Monitoring and execution**

Monitoring evaluates changing market conditions. Future execution capabilities may perform specifically authorized actions within enforced limits.

These components are intentionally separated. A market appearing in Erolend does not automatically make that market eligible for vault allocation or transaction execution.

## Getting Started

Exploring Erolend does not require a deposit or a financial commitment.

To begin:

1. Visit the Erolend website.
2. Select Open app.
3. Explore Earn, Borrow, and Markets.
4. Review the available asset information and market details.
5. Read the relevant risks before considering any future transaction.

Use **Connect wallet** with a compatible injected wallet and switch to Elysium Mainnet. Portfolio reads native HYPE, canonical USDC and WHYPE, and positions in the 12 listed Kinlend markets. Switch accounts in your wallet to view a different account, or select **Disconnect** to end the connection.

Wallet connection allows the application to access the public wallet address and supported wallet information. Connecting a wallet does not itself transfer assets.

Never share your recovery phrase or private key.

Erolend will never require your recovery phrase to connect a wallet.

During the read-only release, transaction execution remains restricted.

## Product Availability

Erolend separates market discovery from financial execution.

**Currently available**

- Public market exploration.
- Supported asset information.
- Observed supply rates and dated borrowing rates where available.
- Market liquidity information.
- Market risk information.
- Docs.

**Validated in development environments**

- Personal vault creation.
- Supported asset deposits.
- Partial and full withdrawals.
- Selected lending strategy allocation.
- Strategy redemption.
- Emergency recovery.
- Limited executor authorization.

**Not currently enabled for public financial use**

- Mainnet personal vault creation and deposits.
- Live vault strategy allocation.
- Borrowing and repayment execution through Erolend.
- Autonomous rebalancing.
- Live automated signing.
- Performance fee collection.

Development simulations and fork tests do not constitute live mainnet transaction history or independent security approval.

Availability may change only after the relevant release requirements are satisfied.

# Products

## Earn

Earn is Erolend's planned non-custodial vault product.

It is designed to simplify access to qualified decentralized financial strategies while preserving user ownership.

Instead of requiring users to manually evaluate every supported strategy, the vault infrastructure is intended to provide controlled allocation mechanisms subject to eligibility checks and explicit permissions.

### How earning works

When a strategy becomes available for production use, a user may create a supported personal vault and deposit an eligible asset.

The deposited assets may remain idle or be allocated to a qualified strategy according to the vault's supported permissions and risk limits.

In a lending strategy, interest generally originates from borrowers paying to access supplied liquidity.

The value of a lending position may increase as interest accrues, depending on the underlying protocol and market conditions.

Returns may vary over time.

### Understanding displayed rates

Market rates displayed by Erolend are observations of underlying markets.

They are not guaranteed vault returns.

A market's reported annual percentage rate may differ from the return a user could realize after considering:

- Network fees.
- Execution costs.
- Protocol fees.
- Changes in interest rates.
- Liquidity constraints.
- Strategy losses.
- Other market-specific costs.

An attractive headline rate does not necessarily represent a viable strategy.

Erolend distinguishes discovered opportunities from strategies qualified for production allocation.

### Supported assets

Supported asset information is derived from verified token contracts and market observations.

An asset appearing in Markets does not mean it is approved as a personal vault deposit asset.

Deposit availability depends on the applicable contract configuration, strategy eligibility, and security review.

### Withdrawals

Future vault withdrawals may be limited by available idle assets, strategy redemption behavior, and underlying market liquidity.

Erolend does not guarantee instant withdrawals from every external financial position.

Earn is currently available for exploration only. Mainnet vault deposits and strategy allocation are disabled.

## Borrow

Borrow is Erolend's interface for discovering collateralized borrowing opportunities.

Collateralized borrowing allows users to access liquidity without immediately selling the assets they provide as collateral.

A borrower supplies an eligible collateral asset to a supported lending market and borrows another asset according to that market's rules.

### How borrowing works

A typical borrowing lifecycle includes:

1. Selecting a supported lending market.
2. Reviewing its collateral requirements and borrowing costs.
3. Supplying an eligible collateral asset.
4. Borrowing an available loan asset.
5. Monitoring the outstanding debt and collateral value.
6. Repaying the debt.
7. Withdrawing collateral when permitted by the market.

The exact transaction sequence depends on the underlying protocol.

### Borrow interest

Borrowers may pay variable interest on their outstanding debt.

Borrow interest can increase or decrease according to market utilization and the underlying interest rate model.

Borrowing costs may continue accumulating until the debt is repaid.

### Collateral requirements

Each market defines its own supported collateral asset, borrowing asset, pricing mechanism, and liquidation threshold.

Users should review these parameters before considering a borrowing position.

### Liquidation risk

If the value of collateral declines relative to the outstanding debt, a position may become eligible for liquidation.

Liquidation may result in the loss of part or all of the collateral, depending on the market rules and market conditions.

Adding collateral or repaying debt may reduce liquidation exposure, but neither action guarantees protection during rapidly changing markets.

### Repayment

Repayment reduces outstanding debt.

The amount required to close a position may change as interest accrues.

Users must account for applicable interest, transaction costs, and underlying protocol behavior.

### Is borrowing available now?

Erolend currently provides a read-only borrowing market interface. Kinlend supplies the underlying market observations. Available liquidity and utilization come from the discovery feed. Displayed borrow APRs are dated historical observations and can differ from the rate offered now. The market oracle is not an independently qualified price. Borrowing and repayment execution are unavailable.

Collateral deposits, borrowing, repayment, and collateral withdrawal execution through Erolend are not enabled on mainnet.

Borrowing is separate from the personal vault product. Erolend does not automatically borrow against a user's vault assets.

## Markets

Markets provides a consolidated view of discovered financial opportunities across supported Elysium protocols.

The interface is designed to help users compare market characteristics and understand the conditions associated with each opportunity.

Depending on available data, a market may display:

- Asset pair.
- Lending or borrowing rate.
- Available liquidity.
- Market utilization.
- Collateral requirements.
- Liquidation parameters.
- Underlying protocol information.
- Market availability and risks.

### Market discovery is not strategy approval

A discovered market may be unsuitable for production allocation because of insufficient liquidity, unreliable pricing, uncertain security assumptions, or unfavorable execution economics.

The presence of a market in Erolend must not be interpreted as an endorsement or recommendation.

### Market data freshness

Market conditions can change between observations.

Displayed liquidity and interest rates represent available observations and may not reflect the conditions of a future transaction.

Unavailable or stale data should be treated with caution.

### Tokenized assets

Some supported markets may reference tokenized representations of external assets, including equities or other financial instruments.

These tokens may involve issuer, custody, redemption, pricing, transfer, and regulatory risks in addition to blockchain risks.

Holding a tokenized representation does not necessarily provide the same legal ownership rights as holding the underlying asset directly.

Users should review the relevant issuer's terms.

## Portfolio and Activity

Portfolio shows wallet balances and verified on-chain positions for the selected Kinlend market. It shows supplied assets, collateral, outstanding debt, and interest accrued since the last protocol update. The liquidation indication uses the market's oracle and displays the observation time. Personal vault balances and automated strategy execution are unavailable on Mainnet.

Activity is intended to provide a history of supported and confirmed transactions.

Transaction history should distinguish pending, confirmed, failed, and replaced transactions where applicable.

Erolend does not fabricate portfolio balances, earnings, or transaction history.

During the current release, views are limited to supported read-only information.

An unavailable position should not be interpreted as proof that no position exists on an external protocol.

# Core concepts

## Personal Vaults

Erolend's personal vault architecture is designed to isolate user assets and maintain enforceable ownership boundaries.

Unlike a shared account controlled by an operator, a personal vault assigns ownership and permissions at the smart contract level.

The intended architecture allows approved operations to occur within defined limits while preserving owner-controlled withdrawal destinations.

### Vault isolation

Each user's position should be accounted for independently.

One user's vault must not be able to withdraw another user's assets.

### Ownership

Vault ownership determines which account may authorize supported operations.

The loss or compromise of the controlling wallet may result in permanent loss of access or unauthorized activity.

Erolend cannot recover a user's private key or recovery phrase.

### Permissions

Selected operations may require explicit authorization from the vault owner.

Permissions must be restricted by applicable operation, strategy, amount, deadline, and other contract-enforced conditions.

An executor must not receive unrestricted access to user funds.

Personal vault functionality remains unavailable for public mainnet deposits.

## Capital Allocation

Capital allocation refers to the process of directing assets toward eligible financial strategies.

Erolend's strategy selection is intended to consider more than the highest advertised interest rate.

A suitable strategy must be evaluated against several factors:

**Economic viability**

Expected returns must be considered alongside gas, fees, slippage, and execution costs.

**Liquidity**

A strategy must provide sufficient evidence of executable entry and exit conditions.

**Pricing**

Asset prices must satisfy appropriate reliability and manipulation-resistance requirements.

**Protocol risk**

External smart contracts, administrative controls, and upgrade mechanisms must be considered.

**Exposure limits**

Allocation sizes must respect applicable concentration and risk limits.

**Exit behavior**

A strategy must have a documented and tested mechanism for reducing or closing exposure.

If a strategy does not satisfy the necessary conditions, it should remain unavailable for production allocation.

Keeping capital idle may be preferable to entering an unqualified strategy.

## Lending Interest

Lending interest generally originates from borrowers paying for access to supplied assets.

A lending market may calculate interest using a utilization-based interest rate model.

Higher utilization may increase borrowing costs, but actual behavior depends on the underlying market's implementation.

### APR and APY

APR represents an annualized rate without necessarily including compounding.

APY represents an annualized return that incorporates a specified compounding assumption.

For a constant nominal APR compounded n times per year:

APY = (1 + APR / n)^n − 1

This relationship assumes the rate remains constant and the stated compounding conditions are met.

Actual decentralized market rates may vary continuously.

### Gross and net return

Gross return represents earnings before relevant costs.

Net return considers applicable fees, execution costs, and realized strategy outcomes.

For example, a hypothetical 5% annual rate on 1,000 USDC would represent approximately 50 USDC of gross annual interest under a simple constant-rate assumption.

Actual net returns could be lower or negative.

This example is educational and does not represent an available Erolend rate.

Some lending positions accrue interest directly through changes in share value. They do not necessarily require repeated compounding transactions.

## Collateral and Liquidation

Collateral is an asset supplied to support a borrowing position.

The collateral provides economic security to the underlying lending market.

### Loan-to-value

Loan-to-value, or LTV, compares the value of outstanding debt with the value of supplied collateral.

LTV = Debt value / Collateral value × 100%

For example, borrowing 400 USDC against collateral worth 1,000 USDC produces an LTV of 40%, assuming both valuations are accurate.

This is an educational illustration.

### Liquidation loan-to-value

LLTV defines a market-specific threshold beyond which a position may become eligible for liquidation.

If collateral value declines or debt increases, the position's LTV may approach or exceed that threshold.

A position below the liquidation threshold can still be exposed to significant market risk.

### Health factor

Some lending systems express liquidation proximity through a health factor or a similar risk metric.

The exact calculation depends on the protocol.

Erolend should only display such a metric when its calculation and pricing inputs have been verified.

### Managing borrowing risk

Borrowers should understand collateral volatility, variable interest, liquidation costs, and potential pricing disruptions.

Borrowing against volatile assets can result in rapid changes in position health.

## Automation

Erolend is developing controlled automation intended to reduce repetitive financial operations.

Automation may eventually assist with:

- Monitoring eligible markets.
- Evaluating allocation opportunities.
- Checking strategy risk.
- Preparing transactions.
- Executing explicitly authorized operations.
- Rebalancing positions where economically justified.
- Managing supported strategy exits.

Automation must operate within enforceable authorization boundaries.

A monitoring signal is not itself permission to move assets.

Executor permissions should be limited to supported actions and applicable amounts, strategies, expiry conditions, and settlement destinations.

Owners must retain appropriate control and revocation mechanisms.

Current development includes limited, owner-authorized allocation mechanisms and dry-run execution infrastructure.

Fully autonomous mainnet execution is not currently available.

## Fees

Erolend aims to make financial costs transparent.

Users may encounter different categories of costs when interacting with decentralized financial markets.

**Network fees**

Fees paid to the blockchain for transaction execution.

**Underlying protocol fees**

Fees charged by external financial protocols according to their own rules.

**Borrow interest**

Interest charged on outstanding borrowing positions.

**Execution costs**

Costs associated with swaps, slippage, strategy entry, redemption, and other financial operations.

**Erolend fees**

Any future Erolend-specific fees must be disclosed before they are enabled.

Erolend's current read-only release does not collect vault performance fees or borrowing execution fees.

Erolend has not announced a future fee rate.

# Risk and security

## Risk Management

Decentralized finance involves financial and technical risks that cannot be completely eliminated.

Erolend's approach is designed around evaluating opportunities before permitting production allocation.

Risk assessment may consider market liquidity, price reliability, protocol behavior, exposure concentration, and transaction economics.

### Market risk

Asset prices may decline and financial positions may lose value.

### Liquidity risk

A market may not contain enough available assets to fulfill a requested withdrawal or redemption.

### Smart contract risk

Software defects, unexpected interactions, or malicious behavior may result in financial loss.

### Counterparty and issuer risk

Stablecoins, bridged assets, and tokenized assets may depend on external issuers or custody arrangements.

### Operational risk

Infrastructure failures, wallet compromise, and network disruption may affect access or execution.

### Strategy risk

A strategy may underperform, become unprofitable, or experience losses.

Risk controls are intended to reduce exposure, not guarantee protection.

## Security Architecture

Erolend's development architecture emphasizes user ownership, restricted permissions, and controlled interaction with external protocols.

Security principles include:

- Separation of user vault accounting.
- Restricted executor authorization.
- Enforced withdrawal destinations.
- Supported asset validation.
- Approved strategy boundaries.
- Transaction deadlines and limits where applicable.
- Emergency recovery mechanisms.
- Controlled production activation.

The project has exercised components through automated tests, static analysis, local blockchain simulations, and selected mainnet-fork tests.

These activities provide useful development evidence but do not replace an independent security audit.

Erolend has no completed independent production audit.

## Oracle and Liquidity Risks

Decentralized lending protocols frequently rely on price feeds to determine collateral values and liquidation eligibility.

Incorrect, stale, or manipulated prices may result in inaccurate position valuations or improper liquidations.

An oracle should not be considered reliable solely because it returns a price.

Relevant considerations include source independence, update frequency, price deviation, market depth, and manipulation resistance.

### Liquidity constraints

Available liquidity represents assets that may be available under observed market conditions.

It does not guarantee future redemption capacity.

Borrower utilization, asset transfers, protocol restrictions, and market disruptions can change available liquidity.

Erolend requires further independent pricing and stressed liquidity evidence before enabling affected production strategies.

## Withdrawals and Emergency Recovery

The personal vault architecture is designed to preserve owner-controlled recovery mechanisms.

When production functionality becomes available, a withdrawal may involve either available idle vault assets or redemption from an underlying strategy.

External protocol restrictions and liquidity shortages may affect redemption.

Emergency recovery is intended to provide supported recovery options during adverse conditions.

It cannot guarantee recovery from every exploit, insolvency event, frozen asset, unavailable market, or irreversible financial loss.

A pause mechanism must not be represented as insurance or a guarantee of asset safety.

Current withdrawal and emergency recovery behavior has been exercised in development environments.

Public mainnet vault operations remain disabled.

## Security Status

Erolend follows a staged development and release process.

Current development evidence includes:

- Automated smart contract tests.
- Property-based and invariant testing.
- Static analysis.
- Local blockchain simulations.
- Selected Elysium mainnet-fork tests.
- Frontend regression testing.
- Infrastructure and market data verification.

The current production review identified unresolved requirements relating to independent pricing, strategy economics, stressed liquidity, and independent security review.

Consequently, real-money vault deposits and automated financial execution remain disabled.

Erolend does not claim that its development infrastructure is fully audited or production-ready for custody or management of real user funds.

# Resources

## Frequently Asked Questions

**What is Erolend?**

Erolend is an independent DeFi project building a unified experience for lending, borrowing, market discovery, and non-custodial vault strategies on Elysium.

**What network does Erolend support?**

Erolend is currently focused on Elysium.

**Is Erolend custodial?**

The intended personal vault architecture is non-custodial and designed around user-controlled ownership. External strategies may introduce additional contract and protocol dependencies.

**Can I deposit assets now?**

No. Public mainnet vault deposits are currently disabled.

**Can I borrow through Erolend now?**

Borrowing markets can be explored, but real borrowing execution through Erolend is currently disabled.

**Where will earnings come from?**

Future earnings may originate from qualified external lending markets and other approved financial strategies.

No production vault return is currently guaranteed or established.

**Are displayed interest rates guaranteed?**

No. Observed rates can change and do not necessarily represent realized net returns.

**Can Erolend withdraw my assets?**

The intended architecture restricts withdrawal ownership and settlement destinations. Users should review the actual deployed contract permissions when production functionality becomes available.

**Does Erolend use external protocols?**

Yes. The project discovers opportunities through existing decentralized financial infrastructure and intends to integrate qualified external strategies.

**Does Erolend own the liquidity shown in Markets?**

Not necessarily. Displayed liquidity may belong to underlying external markets.

**What happens if a borrowing position is liquidated?**

The underlying lending protocol may seize or sell collateral according to its market rules.

**Can I withdraw at any time?**

Future withdrawal availability depends on vault configuration, external strategy behavior, and market liquidity.

Instant or unrestricted redemption cannot be guaranteed.

**Has Erolend been independently audited?**

No completed independent production audit is currently established.

Development testing and internal security review have been performed.

**Does Erolend have an official token?**

Erolend has not announced an official token launch or token contract.

Do not trust unverified tokens claiming to represent Erolend.

**Does connecting my wallet transfer funds?**

No. Wallet connection alone does not authorize a token transfer.

Always review any subsequent signature or transaction request.

**Will Erolend ask for my recovery phrase?**

Never share your recovery phrase or private key with anyone claiming to represent Erolend.

**Why are some markets unavailable?**

A discovered market may fail liquidity, pricing, security, or economic viability requirements.

**Where can I find official updates?**

See [Official links and support](#docs/official-links-and-support) for the designated domain, account and source repository.

## Glossary

**APR**

Annual percentage rate, an annualized rate that does not necessarily include compounding.

**APY**

Annual percentage yield, an annualized return incorporating a specified compounding assumption.

**Collateral**

Assets provided to support a borrowing position.

**DeFi**

Decentralized finance, financial applications operating through blockchain-based infrastructure.

**Executor**

An account or mechanism permitted to perform specifically authorized operations.

**Gas**

The network resource cost associated with blockchain transactions.

**Liquidity**

The availability of assets for financial operations such as borrowing, trading, or redemption.

**Liquidation**

The process through which an eligible borrowing position may have collateral seized or sold according to protocol rules.

**LLTV**

Liquidation loan-to-value, a market-specific liquidation eligibility threshold.

**LTV**

The ratio between the value of outstanding debt and collateral.

**Non-custodial**

An architecture intended to preserve user-controlled ownership rather than relying on a conventional centralized custodian.

**Oracle**

A mechanism that provides external or derived information, such as asset prices, to smart contracts.

**Rebalancing**

Adjusting an existing allocation or position according to defined objectives and constraints.

**Slippage**

The difference between expected and actual execution outcomes.

**Smart contract**

Program code executed on a blockchain according to its defined rules.

**Strategy**

A defined method for allocating assets to a financial opportunity.

**Utilization**

A measure of how much available lending market liquidity is being used.

**Vault**

A smart contract architecture used to hold and manage assets under defined rules and permissions.

**Yield**

A financial return generated by an asset or strategy. Yield may vary and may be negative after costs or losses.

## Transparency and External Protocols

Erolend is building an application and strategy infrastructure layer rather than claiming ownership of every financial market it displays.

Certain market information and future financial strategies depend on external decentralized protocols.

Underlying protocol information should be available within relevant market and strategy details.

Erolend's development includes market discovery and controlled fork testing involving Kinlend lending markets.

This does not establish an official partnership, endorsement, or production strategy approval.

Other discovered protocols may remain unavailable until appropriate verification is completed.

Users should understand that interacting with external protocols can introduce additional smart contract, administrative, liquidity, and pricing risks.

Erolend aims to distinguish its own infrastructure from underlying protocol functionality and external market liquidity.

### Asset and protocol marks

USDC is a mark of Circle Internet Group, Inc. and its affiliates. HYPE and the Hyperliquid blob logo are marks of Hyper Foundation. Kinetiq supplies the kHYPE and KNTQ marks. The ETH mark represents the underlying asset for UETH and is credited to ethereum.org and the Ethereum Foundation under CC BY 4.0. The Aero and Ramses marks come from their media kits. Uniswap is a trademark of Uniswap Labs. These marks identify external assets or protocols and do not indicate affiliation or endorsement.

## Official Links and Support

**Designated website**

erolend.xyz. Domain ownership and launch have not been verified.

**Designated X account**

@erolend. The public account could not be verified.

**Source repository**

[GitHub repository](https://github.com/BoperEly/elysium-vault). The repository retains its original development name. See the [artwork credits](https://github.com/BoperEly/elysium-vault/blob/main/THIRD_PARTY_NOTICES.md) and [Elysium network docs](https://elysium.kinetiq.xyz/docs/connecting-to-elysium).

Use verified official channels for updates. Ignore unsolicited direct messages requesting deposits, signatures or wallet secrets.

If private reporting is available, submit security-sensitive issues privately through the [repository security page](https://github.com/BoperEly/elysium-vault/security). Keep sensitive details private during coordinated review.

# Legal

## Risk Disclosure

Digital assets and decentralized financial protocols involve substantial financial and technical risks.

Users may experience partial or complete loss of assets.

Relevant risks include market volatility, smart contract vulnerabilities, liquidation, oracle failure, liquidity shortages, stablecoin depegging, issuer restrictions, blockchain disruption, and wallet compromise.

Information presented by Erolend is provided for informational purposes and should not be interpreted as a guarantee of investment performance.

Historical observations and simulated outcomes do not guarantee future results.

Users are responsible for understanding financial operations before authorizing transactions.

Product availability may differ according to technical, security, and applicable legal requirements.

## Terms of Use — Draft

Erolend provides an interface for exploring decentralized financial information and may introduce additional financial functionality following applicable release requirements.

Users are responsible for protecting their wallets and reviewing all transaction requests.

Information displayed through the application may be incomplete, delayed, or inaccurate.

External protocols operate according to their own smart contract rules and applicable terms.

Access to Erolend does not establish a guarantee of financial returns, insurance coverage, uninterrupted availability, or recovery of lost assets.

Users are responsible for complying with applicable laws when using decentralized financial applications.

These terms are a preliminary draft and require review before being represented as finalized legal terms.

## Privacy Policy — Draft

Erolend is designed to minimize unnecessary collection of personal information.

Blockchain transactions and public wallet addresses may be publicly visible.

Connecting a wallet may expose the public wallet address and supported network information to the application.

Cloudflare hosts the current read-only website and discovery Worker. The Worker stores public market observations. Service providers may process request metadata for delivery and security. Preview-only artwork may also contact its image hosts.

External wallet providers, infrastructure services, and underlying protocols may have their own privacy practices.

Erolend does not require users to disclose private keys or recovery phrases.

The final privacy policy must accurately reflect the application's actual data collection, storage, cookies, analytics, hosting services, external dependencies, and retention practices.

This policy is a preliminary draft and requires review against the actual production infrastructure and applicable legal requirements.
