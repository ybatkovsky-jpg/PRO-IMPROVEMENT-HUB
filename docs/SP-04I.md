# SP-04I — append-only history persistence boundary (offline)

## Goal
Enforce immutable repository-binding history at the persistence boundary, not merely in UI/domain conventions.

## Scope
- Inspect existing schema and repository-binding transaction code; add narrowly scoped migration/constraints/triggers only where the actual persistence model supports them.
- Make event version sequencing and idempotency transaction-safe under concurrent owner actions.
- Deny UPDATE, DELETE and TRUNCATE of historical event rows at the database boundary.
- Keep current binding projection separately mutable and authoritative; historical events never authorize access.
- Preserve org/product isolation and owner authorization; no live provider calls.
- Persist immutable provenance with database-authored timestamps and stable caller idempotency keys.

## Acceptance criteria
1. Concurrent writes cannot create duplicate or skipped versions for one org/product.
2. Duplicate command/idempotency key is deterministic and cannot append a second event.
3. Database rejects UPDATE, DELETE and TRUNCATE of history rows, including direct SQL outside application services.
4. Cross-tenant reads/writes and guessed product IDs fail closed.
5. Current binding projection and history event commit atomically.
6. Rollback leaves neither a projection-only update nor an orphan history event.
7. History remains read-only and cannot grant current authorization.
8. Tests include PostgreSQL concurrency, direct SQL mutation denial, rollback, idempotency, tenant isolation and restore compatibility.
9. Provenance requires active owner membership in the same org; timestamp is database-authored.
10. Full CI on exact HEAD, including Chrome/PostgreSQL/restore/fresh MFA, passes without reducing coverage.

## Non-goals
No production data migration, production writes, deployment, purge, external/live provider, export, background worker, or agent execution. Draft-only synthetic acceptance; all SQL tests run against disposable loopback hub_test.
