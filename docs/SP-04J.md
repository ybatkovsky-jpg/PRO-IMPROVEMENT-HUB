# SP-04J — atomic history/projection transaction and recovery verification (offline)

## Goal
Prove that a repository-binding command cannot leave the mutable current projection and immutable history out of sync, including failures, retries and database restore.

## Scope
- Trace the actual repository-binding service, schema, transaction boundaries and restore harness before changing implementation.
- Make the current binding projection and append-only event insertion one database transaction.
- Require stable idempotency keys and deterministic replay behavior after both committed and rolled-back attempts.
- Ensure failed projection update, failed event append, serialization conflict and client disconnect cannot leave partial state.
- Verify restored snapshots preserve per-tenant/product event order, unique versions, idempotency uniqueness and projection-to-latest-event parity.
- Keep historical records non-authoritative for current access; authorization always consults current owner membership and current projection.
- Synthetic disposable PostgreSQL only. No live provider, production writes, export, purge or agent execution.

## Acceptance criteria
1. Success commits projection and history together; both are visible after commit.
2. Injected failure between projection mutation and history append rolls back both.
3. Injected failure after history append but before commit rolls back both.
4. Retrying the same idempotency key after a committed request returns the original outcome and creates no second event.
5. Retrying after a rolled-back request can complete exactly once.
6. Concurrent distinct commands serialize versions without gaps/duplicates; same-key concurrent retries create one event.
7. Restore/recovery tests verify latest-event/projection parity, tenant separation, event order and uniqueness.
8. Corrupt/missing/reordered history is detected and fails closed; no automatic destructive repair.
9. Full CI on exact HEAD: lint, typecheck, unit, build, Chrome, PostgreSQL, restore and fresh MFA.
10. No weakened assertions, no production data, no live provider.

## Required evidence
- Service/schema trace with exact file/line references.
- PostgreSQL fault-injection and concurrency integration tests on loopback hub_test.
- Restore compatibility evidence and explicit negative assertions.
- Exact SHA and CI in STATE/ROADMAP/PR; independent security review and owner gate remain separate.

## Actual persistence trace
The projection is derived by readRepositoryContext from the latest row, not a separate mutable table. confirmRepositoryBinding appends history and audit in the transaction supplied by executeIdempotent; that wrapper inserts the replay record before commit. See src/domain/repository-binding.ts, src/domain/workflow-service.ts and db/013-repository-bindings.sql. Initial integration coverage tests actual service rollback after history/audit insertion, same-key concurrent retry, payload conflict and scoped reads. Remaining: database fault during audit/receipt insertion, distinct-command race and dedicated restore parity for these fixtures. Existing restore runs before workflow integration, so its success alone does not establish SP-04J fixture recovery.
