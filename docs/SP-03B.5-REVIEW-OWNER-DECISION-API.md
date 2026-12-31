# SP-03B.5 — Independent review and owner decision API

Status: Draft implementation slice; PR #27. Child of PR #25 dependency/evidence API.
Scope: synthetic PostgreSQL and HTTPS browser acceptance only.

## Routes

| Method | Route | Authorization | Purpose |
|---|---|---|---|
| GET/POST | `/api/v1/work-items/[workItemId]/reviews` | `product:read` / `review:record` | Read and append independent review |
| GET/POST | `/api/v1/requests/[requestId]/decisions` | `product:read` / owner-only `request:approve` plus final `owner:accept` | Read and append request-level owner decision |

## Invariants

- Principal, organization, product, implementer and reviewer identities are derived from verified server-side session/membership and work-item rows, never request bodies.
- Review submission requires work item status REVIEW. The reviewer must be owner or reviewer-role and must differ from the implementer.
- ACCEPTED review requires a reviewed commit SHA and non-empty evidence snapshot. Every evidence ID must belong to the same work item, organization and product; each evidence record's target commit must equal the reviewed commit.
- Review rows and owner decisions are append-only. Each mutation, audit event and idempotency response commit in one transaction.
- Owner decisions are linked to an exact requirement version. Decision types are typed and rationale is bounded.
- ACCEPT/ACCEPT_WITH_CONDITIONS require request state OWNER_ACCEPTANCE, all work items DONE with accepted independent reviews, and every work item to have an implementer distinct from the owner. The database guard remains authoritative.
- The API cannot force DONE or ACCEPTED; existing transition guards remain decisive.

## Acceptance matrix

- Review GET/POST, accepted review, same-key replay, changed-payload conflict and list read.
- Missing/foreign evidence IDs, evidence commit mismatch, stale work-item state, missing reviewed SHA and empty accepted evidence denied.
- Implementer self-review and non-reviewer denied; owner/reviewer distinct from implementer allowed.
- DONE denied without accepted independent review; succeeds only after accepted review.
- Owner decisions GET/POST, same-key replay, changed-payload conflict, exact requirement-version linkage.
- Non-owner denied; ACCEPT outside OWNER_ACCEPTANCE denied; owner who is an implementer denied final acceptance.
- Request ACCEPTED denied without complete DONE work and accepted independent reviews plus owner decision.
- Transaction rollback leaves domain row, audit and idempotency unchanged.
- HTTPS browser, lint, typecheck, unit, build, PostgreSQL, restore and MFA checks pass on exact PR HEAD.

## Non-goals and gates

No UI, agent execution, CI artifact ingestion, GitHub writes, production migration/deployment, live credentials, operational pilot, main merge or owner-gate bypass. Audit read APIs and external independent security review remain OPEN.
