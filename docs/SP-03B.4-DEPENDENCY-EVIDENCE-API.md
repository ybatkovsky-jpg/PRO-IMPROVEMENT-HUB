# SP-03B.4 — Dependency and evidence API contract

Status: Draft implementation slice; PR #25.
Base: PR #24 work-item API; synthetic PostgreSQL/HTTPS only.

## Routes

| Method | Route | Action | Purpose |
|---|---|---|---|
| GET/POST | /api/v1/work-items/[workItemId]/dependencies | product:read / work:create | List and owner-add dependencies |
| GET/POST | /api/v1/work-items/[workItemId]/evidence | evidence:attach | List and append evidence records |

## Invariants

- Work item lookup scoped by organization and product before authorization.
- Dependency addition is owner-only; DB cycle/self-edge guards remain authoritative.
- Evidence recording requires role/assignment policy; principal, org, product and actor are server-derived.
- Evidence is append-only. No update/delete; provenance type distinguishes machine-verified from manual assertion.
- Mutations require same-origin JSON, strict allowlists, bounded body/arrays, idempotency key and bounded trusted-proxy quota.
- Each mutation writes domain row and audit event in one transaction with idempotency response.
- Evidence SHA-256 must be 64 hex chars when present; machine-verified evidence requires tool/command/environment provenance.

## Acceptance

- List only returns dependencies/evidence in scoped work-item context.
- Same-key replay returns same row; changed payload with same key returns 409; one row and one audit event.
- Self dependency, cycle, cross-tenant and guessed IDs are denied.
- Evidence type/provenance/hash validation enforced; append-only DB grants/guards remain.
- Assigned implementer/reviewer/owner role tests; rollback leaves no domain/audit/idempotency partial state.
- Audit/lint/typecheck/unit/build, PostgreSQL, HTTPS Chrome, 26/26 restore and MFA restore tests pass.