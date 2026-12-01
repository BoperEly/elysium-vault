# Incident response

1. Record chain ID, block, contract, transaction and observed symptom. Preserve logs and relevant read-only RPC responses.
2. The guardian can pause new deposits and allocations. Owners can revoke executors independently.
3. Verify the exact vault, asset and owner through independent chain reads. Withdraw available idle with the owner wallet. Exit an active adapter only after checking its bytecode and realistic proceeds.
4. Remove compromised web or Worker access and disclose affected versions and confirmed facts privately to the repository owner.
5. Resume only after reviewing the incident, testing the fix and validating deployed permissions. Existing vault code is immutable, so a new deployment may require an owner-managed migration.
