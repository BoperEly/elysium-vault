# Threat model

| Scenario | Current handling | Residual exposure |
|---|---|---|
| Compromised executor | Owner allowlists a reviewed adapter and may revoke the executor. Only one active position, bounded input and short deadlines. | An approved live adapter would still expose up to its entry limit to loss. |
| Compromised guardian | Guardian can pause deposits and disable an adapter. Owner can withdraw idle and exit unchanged adapter code. | A guardian can disrupt operations. |
| Malicious adapter | Asset binding, recorded runtime hash, exact allowance, balance deltas, owner-only exit. | Code hash cannot prove upgrade immutability or external dependency safety. No production adapters are admitted. |
| Token restrictions | Matched incoming and outgoing balance checks. | Canonical bridged assets may pause, blacklist or change behavior. |
| RPC or wallet failure | Chain matching, preflight simulation, bounded gas and receipt UI. | RPC can be unavailable or dishonest. Verify the target with independent sources. |
| Failed or timed-out strategy exit | Owner can withdraw available idle first and try an emergency exit with an explicit lower bound. | Illiquidity, changed bytecode or protocol restrictions can trap allocated funds. |
| Oracle manipulation | No pricing-dependent production strategy enabled. | Feed, TWAP and execution-bound verification are required for strategy activation. |
