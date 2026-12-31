# SP-03B.2 — Requirement version API contract

Status: Draft implementation slice; PR #23.
Base: PR #22 request collection API; isolated synthetic PostgreSQL only.

## Routes

| Method | Route | Action | Purpose |
|---|---|---|---|
| GET | /api/v1/requirements?productId=&requestId= | product:read | Read immutable versions and criteria |
| POST | /api/v1/requirements?productId=&requestId= | request:draft | Create immutable requirement version |
| POST | /api/v1/requirements/approve?productId=&requestId= | request:approve | Owner approval of exact latest version |

## Invariants

- Principal comes only from the verified HttpOnly session.
- Request lookup is scoped by request ID + principal organization + selected product; out-of-scope returns 404.
- authorize() is applied to the scoped resource; only owner may approve.
- No actor/org/product IDs accepted in body.
- Creation requires an idempotency key and writes version, criteria, audit and idempotency response in one transaction.
- Approval requires exact requirementVersionId, latest version, owner membership and idempotency key; approval and audit are atomic.
- Versions and criteria are immutable; no update/delete endpoints.
- Strict allowlists, 16 KiB request body, bounded arrays and field lengths.
- Reusing key with same payload replays result; changed payload returns 409.
- No request status transition in this package.

## Acceptance

- GET returns only versions/criteria in selected request scope.
- Create returns 201 and increments version monotonically; replay creates no duplicates.
- Changed-payload replay returns 409; audit count remains one.
- Owner approval succeeds only for latest version; analyst/non-owner receives 403.
- Approval of old version after newer version exists is denied.
- Cross-tenant and guessed request IDs return 404.
- Failure/rollback leaves version, criteria, approval, audit and idempotency state unchanged.
- Fresh disposable PostgreSQL, HTTPS Chrome, audit/lint/typecheck/unit/build, restore 26/26 and MFA restore tests pass.