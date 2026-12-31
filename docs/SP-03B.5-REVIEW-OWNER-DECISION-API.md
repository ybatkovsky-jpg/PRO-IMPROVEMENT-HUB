# SP-03B.5 — Independent review and owner decision API

Status: Draft implementation slice; PR #26.
Base: PR #25 dependency/evidence API; synthetic PostgreSQL/HTTPS only.

## Routes

| Method | Route | Action | Purpose |
|---|---|---|---|
| GET/POST | /api/v1/work-items/[workItemId]/reviews | product:read / review:record | Read and append independent review |
| GET/POST | /api/v1/requests/[requestId]/owner-decisions | owner:accept | Read and append owner decision |

## Invariants

- Reviewer must differ from implementer; implementer identity is read from the work item, never request body.
- Review requires work item status REVIEW and evidence snapshot IDs scoped to the same work item.
- Review and owner decision records are append-only; no update/delete.
- ACCEPT/ACCEPT_WITH_CONDITIONS require request state OWNER_ACCEPTANCE and exact requirement version linkage.
- Mutations require same-origin JSON, strict allowlists, idempotency key and bounded trusted-proxy quota.
- Each mutation writes record + audit + idempotency response in one transaction.
- DONE transition remains blocked until accepted independent review exists.

## Acceptance

- Reviewer role/owner allowed only when not the implementer; implementer self-review denied.
- Missing/foreign evidence IDs denied; stale work-item state rejected.
- Owner decision rejects non-owner and self-acceptance; conditional/accept decisions require OWNER_ACCEPTANCE.
- Same-key replay returns same record; changed payload 409; one row and one audit event.
- DONE accepted only after accepted independent review; denied before review.
- 26-table restore, MFA restore, PostgreSQL and HTTPS browser tests pass.