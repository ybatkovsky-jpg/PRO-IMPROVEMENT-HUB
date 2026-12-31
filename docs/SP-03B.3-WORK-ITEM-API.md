# SP-03B.3 — Work-item API contract

Status: Draft implementation slice; PR #24.
Base: accepted SP-03B feedback/request/requirements APIs; isolated synthetic PostgreSQL only.

## Routes

| Method | Route | Action | Purpose |
|---|---|---|---|
| GET | /api/v1/requests/[requestId]/work-items | product:read | List request work items |
| POST | /api/v1/requests/[requestId]/work-items | work:create | Owner creates work item for approved requirement |
| POST | /api/v1/work-items/[workItemId]/transition | work:update | Owner or assigned implementer transitions item |

## Invariants

- Session-derived principal only; request and work-item lookups are scoped by organization and product.
- Owner-only creation; implementer transition requires assignment to that user and assigned-work-item grant.
- Mutations require same-origin JSON, strict allowlists, 16 KiB limit, idempotency key and bounded proxy quota.
- Creation writes work item + audit + idempotency response in one transaction.
- Transition writes status/version + audit + idempotency response in one transaction.
- Starting work requires owner-approved requirement and complete blocking dependencies.
- DONE requires accepted independent review; reviewer cannot be implementer.
- No body-supplied actor/org/product/assignee authority; no direct status PATCH.

## Acceptance

- List only returns work items for the scoped request/product/org.
- Owner create returns 201; replay returns same ID; changed payload with same key returns 409; one audit row.
- Cross-tenant/guessed request or work-item IDs return 404.
- Unassigned implementer is denied; assigned implementer and owner are permitted only by action policy.
- Stale expectedVersion returns conflict; invalid transition is rejected.
- Transaction rollback leaves work-item state, audit and idempotency untouched.
- PostgreSQL trigger/guard invariants and HTTPS browser tests pass; 26/26 restore and MFA restore tests pass.