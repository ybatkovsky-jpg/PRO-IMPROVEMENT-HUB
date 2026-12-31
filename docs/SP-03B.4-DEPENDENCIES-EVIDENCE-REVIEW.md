# SP-03B.4 — Dependencies, execution evidence, independent review and owner decisions

Status: Draft implementation package; child of SP-03B.3 PR #24.
Base candidate: `7ab8e0e2fff885a0b95a334814ef4e701e8380a7`.
Environment: isolated synthetic PostgreSQL and HTTPS browser acceptance only.

## Existing authoritative invariants

The schema and domain layer already contain the core tables and guards:
- `hub_work_item_dependency`: composite tenant/product FKs, no self-edge, unique edge, transaction-scoped advisory lock and recursive cycle detection for BLOCKS edges; append-only.
- `hub_evidence_record`: typed provenance, SHA-256 constraint, membership/work-item FKs; append-only.
- `hub_work_review`: accepted review requires reviewed commit SHA and evidence snapshot; reviewer must have reviewer role, be different from implementer, and work item must be in REVIEW; append-only.
- `hub_owner_decision`: owner-only database guard, allowed decision types, request/requirement composite FKs, ACCEPT requires OWNER_ACCEPTANCE and all work items DONE with accepted reviews; append-only.
- Work-item transition guard blocks IN_PROGRESS until blocking predecessors are DONE and blocks DONE until an ACCEPTED independent review exists.
- Request transition guard blocks ACCEPTED without all work DONE and owner ACCEPT/ACCEPT_WITH_CONDITIONS decision.

These database guards are authoritative and must not be weakened or bypassed.

## API package

1. Dependencies
   - GET dependencies scoped to work item/product/org.
   - POST dependency edge (predecessor -> current successor), owner-authorized, same request/product/org only, idempotent.
   - No update/delete: dependency records are append-only. A mistaken edge is handled by a new explicit corrective workflow, not mutation/deletion.
   - Reject self-edge, duplicate edge, cross-request/cross-tenant IDs and cycle; concurrent opposite-edge race must remain serialized by PostgreSQL.

2. Execution evidence
   - GET evidence scoped to work item/product/org.
   - POST typed evidence, authorized for owner or assigned implementer; strict payload allowlist, idempotency, append-only audit.
   - MACHINE_VERIFIED provenance requires tool name/version, command/scenario, target commit SHA, environment identifier and integer exit code. MANUAL_ASSERTION must remain explicitly distinguishable and record limitations.
   - Artifact SHA-256 is lowercase 64-hex; commit SHA is 40-hex. Evidence metadata is not proof that an external artifact exists unless its source is independently verified.

3. Independent review
   - GET reviews scoped to work item/product/org.
   - POST review only when work item is REVIEW; reviewer role or owner, never the implementer; ACCEPTED requires a reviewed commit SHA and non-empty evidence snapshot.
   - Idempotent mutation and append-only audit. No endpoint may force work item to DONE; existing DB guard remains decisive.

4. Owner decisions
   - GET decisions scoped to request/product/org.
   - POST decision only by organization owner, with exact requirement version and non-empty rationale; ACCEPT/ACCEPT_WITH_CONDITIONS only while request is OWNER_ACCEPTANCE and after all work items have DONE plus accepted independent reviews.
   - Idempotent mutation and append-only audit. No endpoint may force request to ACCEPTED; existing DB guard remains decisive.

## Acceptance matrix

- Happy paths for dependency read/create, evidence read/create, review read/create and owner decision read/create.
- Same-key replay returns original response; changed payload with same key returns 409.
- Cross-tenant/guessed IDs return indistinguishable 404; non-owner and unassigned implementer denied.
- Dependency self-edge, duplicate edge, cycle, cross-request edge and concurrent opposite-edge race rejected.
- Evidence provenance validation, commit/artifact digest validation and immutable rows.
- Reviewer != implementer; non-reviewer denied; accepted review without commit/evidence denied.
- DONE without accepted independent review denied; owner decision without correct state or complete accepted work denied; non-owner decision denied.
- Transaction rollback leaves domain row, audit and idempotency unchanged.
- HTTPS browser, TypeScript, lint, build, unit tests, PostgreSQL guard suite, restore and MFA restore all pass on exact PR HEAD.

## Non-goals and gates

No UI, agent execution, CI artifact ingestion, GitHub writes, production migration/deployment, live credentials, operational pilot, merge to main, or owner-gate bypass. Do not treat metadata supplied by an agent as verified evidence. External security review remains a separate gate.
