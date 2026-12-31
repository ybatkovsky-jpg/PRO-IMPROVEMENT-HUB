# SP-03B.6 — Audit read API and final owner acceptance

Status: Draft implementation; child PR #31 stacked on PR #29.
Synthetic PostgreSQL and HTTPS browser acceptance only.

## Scope

- GET `/api/v1/audit-events`, product-scoped and read-only.
- Cursor pagination ordered by `created_at DESC, id DESC`; page size 1–100, default 50.
- Optional paired `targetType` + `targetId` and optional action filter.
- Expose audit metadata/digests only; never raw request bodies, secrets or evidence payloads.
- Authorization: organization owner and product reviewer may read; analyst, implementer and contributor denied.
- Add product/time/id index for bounded feed reads.
- Full positive API path: approved request → assigned implementer → machine evidence → independent accepted review → work item DONE → OWNER_ACCEPTANCE → owner ACCEPT_WITH_CONDITIONS → request ACCEPTED.
- Unit and browser role matrix, invalid filters/cursors, pagination stability, owner/implementer separation and DB guard regression.

## Invariants

- Organization and product scope are derived from verified session and product grant.
- No audit write/update/delete API. Existing audit rows remain append-only.
- Cursor is opaque, validated and stable; no offset pagination.
- Target filters require both targetType and targetId; filters cannot escape the authenticated product.
- Final acceptance remains gated by accepted independent review, all work items DONE, request OWNER_ACCEPTANCE, exact requirement version and owner distinct from every implementer.
- Audit endpoint returns only actor/action/target/digest/reason/timestamp metadata.

## Acceptance

Pending exact-head CI. Required: dependency audit 0 high/critical; lint/typecheck/build; unit tests; HTTPS browser audit pagination/filter/role checks and full positive owner acceptance path; PostgreSQL workflow invariants, restore and MFA checks. No weakening of owner gates or DB constraints.

## Non-goals

No audit mutation, UI, agent execution, CI artifact ingestion, GitHub writes, production migration/deployment, live credentials, operational pilot, main merge or owner-gate bypass. External security review remains OPEN.
