# SP-04K — durable repository event/request-key linkage (offline)

## Problem and boundary

SP-04J proves atomic history+audit+receipt and recovery parity. SP-04K must bind an API request identity to the exact immutable repository-binding event beyond the generic receipt TTL. It must not infer a historical association from timestamps, UUID shape, matching payload, or current projection.

## Verified implementation lineage at base HEAD 20f1d85

- src/app/api/v1/products/[productId]/repository/route.ts: POST accepts Idempotency-Key matching ^[A-Za-z0-9._:-]{16,128}$; both confirm and revoke use operation repository.confirm. Canonical payload includes productId and parsed command. Handler calls executeIdempotent.
- src/domain/workflow-service.ts: executeIdempotent hashes payload, serializes with a transaction advisory lock over orgId:actorId:key:operation, stores response in hub_idempotency, and sets expires_at = now()+24h. On expired row it deletes that receipt and executes callback again. Generic idempotency alone therefore does not prevent a second append after expiry.
- db/008-workflow.sql: receipt uniqueness is (org_id,actor_id,idempotency_key,operation). Expired receipt DELETE is explicitly permitted; UPDATE/TRUNCATE are denied. Cross-product payload mismatch is detected because productId is in canonical payload, while product is not part of uniqueness namespace.
- src/domain/repository-binding.ts: confirmRepositoryBinding locks product, checks active status and durable owner membership, verifies expected version, appends next binding version, then appends before/after audit digests in same transaction. It currently does not receive request key.
- db/013-repository-bindings.sql: binding history is append-only; owner, active product and sequential version are enforced by trigger.
- db/015-repository-binding-idempotency.sql: hub_repository_binding.idempotency_key is UUID with random default, unique only per (org_id,product_id,idempotency_key). It is not linked to caller text request key and cannot establish request-to-event lineage.
- scripts/ci-runtime.sql: runtime role has SELECT/INSERT on binding and workflow idempotency tables; it has no UPDATE/DELETE on binding history. Workflow idempotency DELETE is granted for expired receipt cleanup.

## Semantics decision

1. Preserve generic receipt namespace org/actor/key/operation and 24-hour receipt behavior; do not broaden or silently alter it.
2. Add a separate durable, append-only request-to-event identity record for repository commands. It must use the same namespace dimensions as the receipt and additionally record product, canonical payload digest, command kind, resulting binding version/event identity, response status/body, and creation time. Unique (org_id,actor_id,idempotency_key,operation) preserves cross-product collision detection after receipt expiry.
3. Same namespace + same product + same canonical payload after receipt expiry returns exact stored original response and does not invoke mutation callback. Same namespace with different payload/product/operation returns non-mutating conflict. Actor remains part of namespace; a different actor is not treated as the same key, but must pass current owner/MFA authorization and cannot read/replay another actor response.
4. Legacy rows with random/default UUID and no durable request mapping are LEGACY_UNKNOWN. They remain readable as history but are never retroactively linked, replayed, or treated as evidence of which request key created them. An expired generic receipt without durable mapping is also unknown; fail closed with non-mutating conflict for attempted legacy key reuse. No guessed provenance.
5. Confirmation and revocation remain distinct command payloads, although both retain established operation label. Cross-product reuse collides at wider namespace because product is part of payload digest.
6. Durable mapping, binding append and audit event must commit or roll back atomically. No mapping may exist without its event, and no new SP-04K event may commit without its mapping.

## Acceptance criteria and mandatory tests

1. Freeze candidate encoding with golden vector, deterministic cross-process output, UUID textual casing, distinct tenant/product/actor and case-sensitive keys, and invalid key/identity rejection.
2. Implement and prove actual confirm/revoke route → command → persistence → immutable binding event → audit digest → receipt/mapping lineage in disposable loopback PostgreSQL.
3. Prove same-key/same-payload replay before and after 24h TTL returns original result without another event; cross-product and changed-payload reuse conflicts; legacy unknown key reuse fails closed; owner and foreign-tenant denial remains.
4. PostgreSQL fault/rollback, concurrent same-key retry, stale distinct-key race, receipt TTL expiry via controlled synthetic fixture, and restore parity preserve exact row counts, versions, event IDs, request-key namespace, audit digests and durable mappings.
5. Existing SP-04I/J persistence and full Chrome/PostgreSQL/restore/fresh MFA regression remains mandatory. No production writes, live provider, agent execution, export, purge, merge or deployment.
6. No schema/runtime change until constraints and semantics above are covered by disposable integration tests. If safe lineage cannot be proven, fail closed and keep SP-04K OPEN.

## Current status at base 20f1d85

The pure key-derivation candidate and unit tests exist; CI 53285457755 on exact HEAD 20f1d85 SUCCESS. This does not implement durable persistence or API lineage. Acceptance criteria 2–6 remain OPEN. PR #52 remains the single Draft; no acceptance claim is made.

### SP-04K — durable repository event/request-key linkage ACCEPTED WITH CONDITIONS (2027-01-02)

Implementation exact HEAD `bcc10d86d2c673432947e2f36d95220f40b48578`; full CI [53299837812 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53299837812), verify job `165062965446`. Dependency audit, lint, typecheck, unit tests, production build and the complete Chrome/disposable-PostgreSQL/cross-cluster-restore/fresh-MFA job all succeeded. Evidence includes restored `hub_repository_event_request` table parity, SP-04J rollback/replay and SQL-fault/concurrency markers, restored audit/history/receipt tables, owner-only fresh MFA, demotion/logout, and all prior SP-04I/J regression checks. PostgreSQL append-only trigger checks remain active; parent-table TRUNCATE checks explicitly assert FK SQLSTATE `0A000` without widening the shared denial oracle.

SP-04K durable request-to-event mapping, route/persistence linkage, TTL replay/conflict behavior, cross-product collision handling, legacy unknown fail-closed handling, rollback/concurrency and restore parity are accepted on the disposable offline test boundary. No production writes, live provider, export, purge or agent execution. PR #52 is the sole Draft and remains unmerged.

Conditions/OPEN: independent security review; owner approval; external AUTH-01 Windows/PostgreSQL evidence; separate operational/release gates; review of restore evidence against an independently trusted backup anchor. Acceptance does not authorize merge, deployment, live GitHub access or owner-gate bypass. Main and production unchanged.
