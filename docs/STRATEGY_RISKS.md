# Strategy risks

## Phase 6 decisions

The experimental Kinlend adapter permits USDC supply in the verified WHYPE collateral market on chain 31337 only. It caps each adapter position at 100 USDC on entry and follows the protocol share exchange rate and available market cash. The vault uses an additional 20% cap on available idle assets at allocation. Interest, loss and withdrawals settle in USDC. Production admission requires an independently qualified collateral valuation, liquidity under borrower utilization and verified liquidation outcomes. An isolated loan market can still lose principal, and sufficient liquidity when sampled cannot guarantee liquidity later. USDC freezing or upgrades could also stop settlement.

The 100 USDC public observations showed 10,000 bps of output deviation in Uniswap V2 and 42 bps on Uniswap V3. V3's simulation alone did not establish an independently valued, executable entry and unwind for a liquidity position. Realized position fees, impermanent loss, rebalancing and reward conversion costs remain unmeasured. V2/V3 strategy adapters remain disabled. V4 hook exposure remains excluded. A lower headline quote deviation cannot qualify any LP strategy by itself.

Read-only comparisons apply a 2× cash buffer to the selected allocation by default. The browser withholds any estimate that would extrapolate a quote at another size. Lending net requires a fresh sampled rate, qualified prices and a complete execution-cost assumption for the selected size. Raw gas in HYPE is displayed separately until a defensible conversion is available. D1 records market-level interest and bad debt in potentially overlapping event windows. They do not measure vault earnings. The headline WHYPE/USDC sample at block 15,042,752 showed 1,328.037071 USDC withdrawable and an indicative 0.03% APR. At a 100 USDC allocation, that rate corresponds to about 0.002465 USDC gross over 30 days, before costs and risk. No strategy has a qualified net return.

V2 deposits would create exposure to two assets. A future adapter needs minimum executable depth, independent prices, time-separated observations, bounded swaps/adds/removals, and a tested LP accounting and unwind path. The verified canonical pair failed the depth screen.

V3 requires validated pool fee tiers and spacing, NFT custody scoped to each vault, observation history, position marking in deposit units, enforceable slippage in both directions, and minimum proceeds across decrease, collect and exit. An out-of-range position can become entirely one-sided and stop earning swap fees. No unattended range changes are implemented.

V4 hooks are extra contracts that may alter settlement, fees and access. An unregistered ERC-4626 adapter has local share-accounting tests. Lending markets, their deployed ERC-4626 behavior, and a suitable independent oracle remain unverified. No idle balance is categorized as yield.

## Phase 2 decisions

Kinlend ownership, fees, liquidity, and TWAP dependencies were verified as historical observations. Independent pricing and a deployment-specific review remain required. The V2 survey found no meaningful USDC depth, and the V3 0.05% canonical pool showed steep or partial output at larger size. Aero and Ramses require independent oracles, verified quotes and risk controls. V4 and Nest hooks remain excluded. No reward, fee or observable position return from those venues is booked into Elysium Vault. [Market evidence](PHASE2_MARKETS.md)
