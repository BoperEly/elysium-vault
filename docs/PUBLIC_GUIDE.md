# Elysium Vault user guide

The public application is a read-only view of Elysium markets. Earn describes planned vault products, Markets shows external liquidity and indicative rates, and Strategy & risk explains eligibility. A market rate may change before any transaction. A missing quote appears as unavailable. Observed external liquidity is separate from user deposits, balances or realized earnings. Elysium Vault has no deployed mainnet vaults in this release and does not accept deposits or generate yield.

## Personal vaults

On a supported, verified deployment, one personal vault holds one asset and has an immutable owner. The future mainnet design uses canonical USDC and WHYPE. Native HYPE may be wrapped into WHYPE during a supported deposit. The owner reviews the network, asset contract, amount, spender and exact allowance in their wallet. A confirmed receipt and resulting on-chain events establish transaction history. A preview shows the proposed operation and can still fail at execution.

The owner may withdraw idle assets even when deposits are paused, subject to the token’s transfer controls. Full withdrawal from an allocated vault requires position settlement. A lending market with little idle cash may delay redemption. A safe exit uses a current minimum-proceeds amount and deadline. In a verified deployment, check the factory mapping, vault owner and asset before invoking a direct wallet exit. [Direct withdrawal](DEPLOYMENT.md#direct-withdrawal)

## Strategies, fees and permissions

Kinlend’s WHYPE-collateral USDC market is under review. Its experimental supply adapter has been rehearsed on a local mainnet fork. Lending interest accrues through position shares and may be offset by borrower defaults, liquidations, token restrictions or execution costs. Liquidity pool positions can lose value through price movement, slippage, inventory imbalance and protocol failures. No production strategy has passed review.

The local design supports a revocable, single-use allocation authorization with limits on amount, minimum units and deadline. The executor cannot withdraw user assets or perform settlements, emergency exits or claims. The planned initial production release is fee-free. A fee-enabled variant requires separate review and explicit disclosure. Users would still pay any wallet gas for supported public-chain transactions. [Permission matrix](PERMISSIONS.md) · [Strategy risks](STRATEGY_RISKS.md)

## Security and reporting

Internal analysis and fork testing have been performed. An independent audit remains outstanding. Do not provide seed phrases, wallet private keys, RPC credentials or unredacted private user records. For a suspected vulnerability, use GitHub’s private vulnerability reporting if the repository exposes it. The owner should verify that channel or publish an alternative private contact before release. Avoid putting live exploit details or private data in a public issue. [Repository security page](https://github.com/BoperEly/elysium-vault/security)

## Frequently asked questions

- **Can I deposit today?** Mainnet vault creation, deposits, strategy allocation and signing are disabled.
- **Why is a rate displayed without a vault return?** The rate describes the observed external market. Vault net yield requires actual execution, position fees, gas, losses and settlement evidence.
- **Does the application control my wallet?** Wallets control signatures. The public read-only interface does not request live signatures. The project does not require a seed phrase or private key.
- **Can a guardian or executor recover assets for me?** The owner controls the recovery destination. A guardian may pause entry. Executor powers are scoped by owner consent.

## Draft terms of use

For owner and qualified legal review before publication. The read-only service presents market observations and may be unavailable or delayed. It provides no return guarantee, execution commitment or custody service. External venues and networks operate under their own terms and risks. Review the final operator identity, permitted use, jurisdiction, contact and remedies before accepting or publishing final terms.

## Draft privacy notice

For owner and qualified legal review before publication. The public site fetches observation data from a Cloudflare Worker. Cloudflare and upstream providers may process request and connection metadata to serve and protect the service. The Worker stores sampled market and network observations. A supported wallet workflow may read the public wallet address and on-chain activity required by that operation. Public chain activity is visible to network participants. Confirm the operator, retention settings, data recipients, jurisdiction, user rights and contact before publishing this notice. Remote artwork in the owner’s local preview makes requests to the artwork hosts. Those references are excluded from production builds.
