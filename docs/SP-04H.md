# SP-04H — bounded history retention policy and integrity verification (offline)

## Goal
Make repository-history retention semantics explicit and independently verifiable without deleting, mutating, exporting or fetching live provider data.

## Scope
- Define a pure, deterministic retention policy for immutable history events.
- Preserve event order and stable version identity; distinguish eligible-for-archive from eligible-for-purge.
- Default to non-destructive archival only. Purge is always denied in this stage.
- Verify a canonical integrity digest over ordered event records; reject reordered, duplicated, missing, altered and malformed records.
- Keep current repository binding state separate from historical events. History never grants current access.
- No live GitHub access, writes to production, scheduled cleanup, data deletion, export, or agent execution.

## Acceptance criteria
1. Retention decisions are deterministic for the same policy, event timestamp and evaluation time.
2. Invalid timestamps, invalid policy bounds, future events and unknown event types fail closed.
3. Expired records are marked archive-eligible only; no destructive operation is returned.
4. Purge eligibility is always false, including for archived and expired records.
5. Canonicalization is stable and includes every security-relevant event field.
6. Integrity verification detects ordering changes, duplicate versions, missing events and content tampering.
7. No history record can be interpreted as a live repository binding or authorization.
8. Unit/property-style tests cover boundary times, malformed inputs, ordering and tampering; full CI must pass on exact HEAD.

## Required evidence
- Unit tests and typecheck/build/lint.
- Browser/HTTPS/database/restore/MFA full acceptance unchanged.
- Exact implementation SHA and CI run in STATE/ROADMAP/PR.
- Independent security review and owner approval remain separate gates.
