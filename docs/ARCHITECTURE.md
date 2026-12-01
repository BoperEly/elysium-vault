# Architecture

`VaultFactory` creates one immutable-owner personal vault per owner and asset. The factory holds no principal. `AssetRegistry` fixes eligible assets and caps at construction. `StrategyRegistry` binds approval to a specific asset and adapter runtime hash. The current local deployment uses a zero reviewer which permanently closes approval. `RiskManager` enforces a 20% entry ceiling, deadline bounds, and a conservative entry mark limit.

`PersonalVault` checks deposits against actual token balance changes. Withdrawal recipient is always the immutable owner. Reported idle, available idle, cumulative deposits and withdrawals, marked position, and realized PnL are separate. Positions are opened and closed whole. A pending fee reserve stays separate from withdrawable idle. Direct ERC-20 donations increase idle while remaining outside recorded deposits and strategy PnL.

Web uses Vite, React, Tailwind, Wagmi, Viem, TanStack Query and Recharts. Confirmed block reads drive balances and recent vault logs drive the chart. Wallet transactions and the deployment mock-free flow require a loopback-only local manifest. The generated manifest is excluded from web build artifacts.

The optional Worker serves network and registry reads. With D1 and an approved factory configured it indexes finalized logs and retains checkpoints. The browser can call the contracts directly and does not depend on the Worker. The executor evaluates deterministic rules and exposes read-only health without a signer.
