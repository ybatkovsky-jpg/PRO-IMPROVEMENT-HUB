# SP-04O — offline sequence atomicity and key-rotation edge cases (OPEN)

## Acceptance criteria
- Unknown key ID is rejected distinctly from revoked key; malformed/duplicate key IDs in supplied trust bundle fail closed.
- Sequence policy contract requires an atomic compare-and-advance operation per source identity; verification alone is non-mutating and never advances sequence.
- Concurrent same-sequence attempts against a shared synthetic atomic policy yield exactly one commit; loser is rejected as replay/stale. Different source identities remain isolated.
- Sequence commit failure/timeout is fail-closed and does not report acceptance.
- Rotation overlap, removal, revocation, key-id substitution, and unknown key are tested.
- Preserve full SP-04I/J/K/L/M regression.

## Explicit OPEN
The synthetic policy is an in-memory test double, not a durable distributed anti-rollback service. External trusted timestamp/sequence service, trust anchor, key custody, operational key rotation, production integration, security review and owner/release approval remain OPEN. No production keys, live services, runtime integration or database mutation.
