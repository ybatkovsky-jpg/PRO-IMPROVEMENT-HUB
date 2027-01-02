# SP-04J — atomic history/projection transaction and recovery verification (offline)

## Goal
Prove that a repository-binding command cannot leave the derived current projection and immutable history out of sync, including failures, retries and database restore.

## Scope
- Trace the actual repository-binding service, schema, transaction boundaries and restore harness before changing implementation.
- Validate the projection derived from the append-only event and the history/audit/receipt writes in one database transaction.
- Require stable idempotency keys and deterministic replay behavior after both committed and rolled-back attempts.
- Ensure failed derived projection transaction, failed event append, serialization conflict and client disconnect cannot leave partial state.
- Verify restored snapshots preserve per-tenant/product event order, unique versions, idempotency uniqueness and projection-to-latest-event parity.
- Keep historical records non-authoritative for current access; authorization always consults current owner membership and current projection.
- Synthetic disposable PostgreSQL only. No live provider, production writes, export, purge or agent execution.

## Acceptance criteria
1. Success commits projection and history together; both are visible after commit.
2. Because there is no separate mutable projection, inject failure at history INSERT; verify unchanged projection, history, audit and receipt.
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

## Actual persistence trace and verification
- `src/domain/repository-binding.ts`: readRepositoryContext derives the current projection from the latest event by tenant/product/version; confirmRepositoryBinding locks the active product and current owner, appends the event, computes the projection and appends the audit row in the provided transaction.
- `src/domain/workflow-service.ts`: executeIdempotent serializes the operation/key with an advisory transaction lock and inserts the receipt before the same transaction commits. The receipt TTL is 24h. Its key is distinct from the database-default event UUID in migration 015; durable linkage beyond TTL is not established by this stage.
- `db/013-repository-bindings.sql` and `db/015-repository-binding-idempotency.sql`: composite tenant/product PK/FKs, append-only trigger, active owner and version guards; unique event UUID per tenant/product. No schema change.
- `scripts/ci-restore.sh`: run the dedicated source test before pg_dump, then retain every existing full-table checksum check and run the restricted-role restore parity test before existing restored MFA. Existing workflow suite runs separately unchanged.
- `src/domain/repository-binding.integration.ts`: actual runtime-role commands; revoke and restore INSERT grants in finally for history, audit and receipt separately, assert exact unchanged rows and projection; thrown failure and terminated transaction backend; same-key retry, distinct-key stale race and corrected retry, payload mismatch, two tenants, foreign owner denial, final revoke and historical receipt replay without resurrection.
- `src/domain/repository-binding-restore.integration.ts`: source and separate restored cluster comparisons of scoped ordered raw events, positive counts (4 and 1), unique event UUIDs and receipt keys, audit digest chain, receipt bodies and derived latest state; negative foreign tenant/actor and missing, duplicated, reordered, tampered observed history checks via the existing SP-04H verifier. Detection is relative to the source snapshot, not an external immutable trust anchor or runtime authorization check. Restore is read-only for repository data; registration remains blocked outside hub_test.
- Initial candidate `49117651c5e39208026e877bb7f42f331dc754e3` / CI 53282747043 SUCCESS; not final acceptance. Full exact-HEAD CI required for extended matrix.

CI 53283489711 on `155e01587b0ae6efcf3b4849dcb110c03c321a7a`: transaction/fault/concurrency assertions printed PASS, but the deliberately terminated shared client's teardown exceeded Vitest's hook timeout; restore did not run. Excluded. Isolate the killed backend in a dedicated one-connection pool, close it with bounded disposal, and keep normal runtime pool/transaction checks unchanged. Both confirm and revoke use API operation repository.confirm; audit actions remain distinct.
