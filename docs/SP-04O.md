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


## SP-04O evidence checkpoint — 2027-01-02
Implementation exact HEAD `d35977175ff7b0bdba0282e30f5ac33c3a9b9c28`; full CI [53309627579 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53309627579). Full verify job passed: audit, lint, typecheck, 177/177 unit tests, build, Chrome/database guards, SP-04I/J/K/L/M regression, disposable PostgreSQL restore parity and fresh MFA. SP-04O tests verify distinct UNKNOWN_KEY and REVOKED_KEY outcomes; duplicate/malformed trust bundle returns MALFORMED_TRUST_BUNDLE fail-closed; verification does not advance sequence; shared synthetic atomic compare-and-advance allows exactly one concurrent same-sequence commit and one replay rejection; source identity isolation and commit failure behavior are covered. ACCEPTED WITH CONDITIONS for offline synthetic protocol only.

OPEN: in-memory policy is not durable/distributed anti-rollback; external trust anchor, external key custody and operational rotation, trusted timestamp/sequence service, production/runtime integration, security review, owner and release gates remain OPEN. Synthetic keys and in-memory policy are not provenance. No production keys/live service/runtime integration used.
