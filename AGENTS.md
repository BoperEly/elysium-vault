# Elysium Vault repository guidance

Use the pinned Node and pnpm toolchain, the workspace dependency lock, and Foundry. Run the relevant unit, browser, and fork tests before changing deployment readiness. Keep the Elysium mainnet manifest read-only until the owner approves a separately reviewed deployment. Derive financial totals from chain reads and leave missing data unavailable. Test adapters and fixtures belong under `contracts/test`. Never store or request wallet secrets. Preserve the local `.codex` configuration.
