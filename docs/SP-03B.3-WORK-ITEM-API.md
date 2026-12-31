# SP-03B.3 — Work-item API contract

Status: ACCEPTED WITH CONDITIONS for the tested create/list/replay/conflict and READY/IN_PROGRESS transition slice; PR #24 remains Draft. Broader SP-03B capabilities remain open.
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

## Exact-head acceptance — 2027-01-01

- Tested implementation SHA: `c32f133e491e32fb21848d474609d8f80468d239`.
- CI #181 / run `53035735890`: SUCCESS; all workflow steps complete.
- 0 dependency vulnerabilities; lint/typecheck/build PASS; 85/85 unit tests across 12 files.
- HTTPS marker PASS: approved request before create; work-item create/list/replay/conflict; READY/IN_PROGRESS transitions; replay; stale expectedVersion 409; one create and two transition audit events; quota attempts=7, denied=2.
- All 26 PostgreSQL tables restored; restored-cluster HTTPS MFA login/demotion/logout PASS; SP-03A workflow invariants PASS; integration tests 3/3.
- Acceptance is conditional and limited to the tested routes and transitions. Dependency management/API, evidence, independent review, owner decisions and audit read APIs remain OPEN. DONE remains blocked without accepted independent review; reviewer cannot be implementer.
- PR #24 remains Draft; no merge to main, deployment, live credentials or pilot. Owner gates and external security review remain OPEN.
