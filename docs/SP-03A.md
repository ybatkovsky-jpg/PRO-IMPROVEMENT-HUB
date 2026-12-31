# SP-03A — schema and transactional domain services

**Status:** implementation candidate; Draft PR #17 / remediation PR #18. No production writes.

## Migration 008

Adds tenant-scoped tables:
- immutable original feedback, append-only annotations and feedback/request links;
- improvement request with lifecycle status and optimistic version;
- immutable requirement versions and acceptance criteria;
- owner-only requirement approval for the latest version;
- work items pinned to the latest approved requirement version;
- blocking dependencies with per-product advisory-lock serialization and cycle detection;
- evidence records, independent reviews and owner decisions;
- append-only audit events and idempotency records.

Database guards enforce owner-only approval/decision, reviewer role and implementer separation, latest approved requirement before work creation/start, accepted review before DONE, blocking predecessor completion, legal lifecycle transitions, and append-only evidence/audit. Expired idempotency records may be deleted; unexpired records cannot be changed or deleted.

## Domain service

`src/domain/workflow-service.ts` implements:
- feedback and request creation;
- immutable requirement version creation and owner approval;
- work-item creation and dependencies;
- request/work-item transitions with `expectedVersion`;
- evidence, independent review and owner decision;
- atomic audit append in the same PostgreSQL transaction;
- idempotent command execution with advisory-lock serialization, payload digest matching and replay.

## CI / verification

- Migration 008 is applied in the HTTPS/DB CI harness.
- Restore script includes all workflow tables and compares 26 tables on the separate PostgreSQL 16 target.
- `scripts/workflow-db.mjs` exercises SQL constraints, owner/reviewer guards, dependency cycle prevention, state gates, append-only records, idempotency uniqueness and rollback.
- `workflow-service.integration.ts` exercises service-level transitions, stale-version denial, idempotency replay/conflict/rollback, requirement version supersession and independent reviewer/owner separation.
- CI #91 failed only in the DB fixture because the SQL string used an identifier quote around the password placeholder (`"fixture"`); the fixture was corrected to a bound parameter. CI #91 is not acceptance evidence. The remediation PR reruns the full pipeline.

## Known limits / next SP-03B

- API routes and frontend are not yet implemented.
- Runtime DB grants for workflow tables must be minimal and scoped before API exposure.
- GitHub remains read-only; no AI or production integration.
- The migration must remain isolated until full CI, review and owner release decision.


### CI #98 failure analysis

CI #98 completed all 26-table restore and restored HTTPS MFA login, then the workflow DB fixture failed at the TRUNCATE test. It attempted `TRUNCATE hub_feedback`, which PostgreSQL rejected because dependent foreign keys exist; the test expected the append-only trigger's SQLSTATE instead. This is a test-fixture error, not a schema failure. The TRUNCATE probe now targets the unreferenced append-only `hub_feedback_annotation` table so it exercises the trigger itself. CI #98 is not acceptance evidence; the next full run must execute both `workflow-db.mjs` and `workflow-service.integration.ts`.
