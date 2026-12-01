# Strategy risks

V2 deposits would create exposure to two assets. A future adapter needs minimum executable depth, independent prices, time-separated observations, bounded swaps/adds/removals, and a tested LP accounting and unwind path. The verified canonical pair failed the depth screen.

V3 requires validated pool fee tiers and spacing, NFT custody scoped to each vault, observation history, position marking in deposit units, enforceable slippage in both directions, and minimum proceeds across decrease, collect and exit. An out-of-range position can become entirely one-sided and stop earning swap fees. No unattended range changes are implemented.

V4 hooks are extra contracts that may alter settlement, fees and access. An unregistered ERC-4626 adapter has local share-accounting tests. Lending markets, their deployed ERC-4626 behavior, and a suitable independent oracle remain unverified. No idle balance is categorized as yield.

## Phase 2 decisions

Kinlend ownership, fees, liquidity, and TWAP dependencies were verified as historical observations. Independent pricing and a deployment-specific review remain required. The V2 survey found no meaningful USDC depth, and the V3 0.05% canonical pool showed steep or partial output at larger size. Aero and Ramses require independent oracles, verified quotes and risk controls. V4 and Nest hooks remain excluded. No reward, fee or observable position return from those venues is booked into Elysium Vault. [Market evidence](PHASE2_MARKETS.md)
