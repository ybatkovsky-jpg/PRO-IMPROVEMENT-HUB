# SP-03B.5A — positive owner-acceptance HTTP closure

Status: Draft implementation and acceptance work. Child of PR #29; no merge.

## Purpose

Close the sole positive-path condition left open by SP-03B.5: exercise the request's final owner acceptance through the guarded HTTPS API, not only database/domain guards.

## Scenario

1. Synthetic PostgreSQL fixtures create a request at the technical handoff boundary (`INDEPENDENT_REVIEW`), one implementer-owned work item in `REVIEW`, machine-verifiable evidence targeting an exact commit, and an `ACCEPTED` review by the organization owner (reviewer != implementer).
2. The database guard moves the work item to `DONE` only after the accepted review exists.
3. HTTPS request transition API moves request to `OWNER_ACCEPTANCE`.
4. HTTPS owner-decision API records `ACCEPT` with exact requirement-version linkage.
5. HTTPS request transition API moves request to `ACCEPTED`.
6. Independent DB read confirms request `ACCEPTED`, owner decision `ACCEPT`, work item `DONE`.

## Safety and scope

- The fixture is synthetic and isolated to CI PostgreSQL. It does not represent live customer data.
- The API steps use the authenticated owner browser session and normal authorization, origin, idempotency, rate-limit and database guards.
- No direct SQL updates are used to force request status or insert an owner decision. SQL is limited to creating prerequisite fixtures and verifying final state.
- Negative cases from SP-03B.5 remain: self-review, self-acceptance, acceptance before OWNER_ACCEPTANCE, incomplete work, missing accepted review, wrong tenant/product and idempotency conflicts.
- No main merge, production deployment, live credentials, operational pilot or bypass of owner approval.

## Required CI evidence

Exact PR HEAD must pass dependency audit, lint, typecheck, unit tests, production build, HTTPS browser acceptance, database guards, cross-cluster restore, MFA login/demotion/logout and existing SP-03A invariants. The new positive-path marker must be present in logs.
