# Production release design v1

Design for separate review. The separately versioned V1 implementation and its deployment evidence are tracked in [Financial release readiness](FINANCIAL_READINESS.md). The locked `ProductionCandidateFactory`, its bytecode, and the mainnet manifest are preserved.

## Release scope

Start with one personal owner-controlled vault per verified canonical asset, USDC and WHYPE, on chain 99901. Verify runtime and upgrade topology against reviewed addresses and block hashes. Wrap native HYPE only through canonical WHYPE when explicitly requested by the owner. Preserve exact token accounting, partial withdrawals, full withdrawal after position close, fixed owner proceeds, and emergency native recovery. Start fee-free with zero fee recipient and no privileged fee toggle. An optional later fee release requires separate consent and a new review.

Deployments would begin with creation, entry, and strategy admission disabled. Reviewed immutable or tightly capped constructor bounds cover individual deposits, strategy exposure and global per-asset exposure. Treat the historical 1,000 USDC and 10 WHYPE amounts as locked rehearsal settings. Production caps require stress evidence and explicit approval. A delayed acceptance step binds activation to the chain, code hash, constructor values, reviewer and approved configuration hash. The guardian may pause entry immediately and can disable a strategy. The guardian cannot redirect settlement, force an owner transition, raise a cap or bypass an admission delay. The initial release should keep adapter admission closed until a single route passes the strategy gates.

## Permissions and failure behavior

| Role | Powers |
| --- | --- |
| Owner | Create, fund, withdraw, approve a reviewed adapter, settle, revoke and recover assets to the fixed owner. Select nonzero minimum proceeds except for a deliberate full-loss emergency close that verifies units are fully extinguished. |
| Executor | Initially a single-owner-granted allocation intent only. A future operation-specific grant must bind vault, chain, adapter, action, amount or shares, minimum proceeds, deadline and revocable nonce. Consume it atomically before interaction. No arbitrary routing, ownership changes or destination selection. |
| Guardian and admission reviewer | Pause or disable entry. Admit approved code and reviewed dependency fingerprints with a delay. Keep idle recovery independent of oracle and admission state. |

The planner defaults to no action. Derive budget and unit costs from fresh witnesses before building an unsigned intent. Re-simulate at the intended head and under failed RPC, full utilization and price-deviation conditions. The durable journal keys reservations by chain, sender, nonce and intent. Ambiguous receipts, replacements, RPC disagreement or reorganizations require reconciliation before any retry. An operation without proven safe bounds stays owner-only. Rewards, partial settlement, rebalancing and compounding require individual adapter-specific permissions and tests before future automation. Lending share appreciation needs no periodic reinvestment call.

## Controlled launch checklist

1. Freeze and independently review the successor tree, compiler inputs, constructor values, external bytecode, upgrade paths, economic thresholds, and multisig and guardian ownership. Rehearse with multiple independent vaults and zero-proceeds, illiquid, stale-price, malicious-callback and reorg cases.
2. Generate unsigned zero-value payloads for the exact reviewed artifacts. Re-estimate on an isolated fork and re-check the live fee quote. Verify the signer and fingerprint offline. Require separate deployment approval.
3. Following any separately authorized deployment, compare each receipt, chain ID, runtime and constructor-derived setting before recording a manifest. Smoke-test all paused-state invariants. Keep the published site read-only until manifest and activation receive explicit approval.
4. Start a limited fee-free cohort only after release gates pass. Check receipts, independent prices, execution costs, liquidity and monitoring. Pause admission on safety failure. Owners retain consent and recovery paths during rollback or incident response.
