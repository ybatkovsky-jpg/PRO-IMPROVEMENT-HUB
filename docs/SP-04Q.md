# SP-04Q — offline durable PostgreSQL sequence policy

Status: implementation candidate; exact-HEAD full CI and acceptance OPEN. Stacked exclusively from SP-04P accepted documentation HEAD dbcaea200858e28a7efc117a7536f63a4ac9f312, full CI 53313744163 SUCCESS, verify job 165106540438.

## Acceptance criteria

- Use a separate disposable fixture schema in loopback hub_test, not production migrations/runtime. Register synthetic source identities explicitly; a claimant cannot create its own floor.
- Use one PostgreSQL conditional UPDATE (source identity AND last_sequence < candidate RETURNING) for an atomic compare-and-advance. The signed identity comes exclusively from SP-04P's authenticated byte snapshot; the durable floor must be read successfully before successful verification and commit.
- Two distinct live database connections verify the same signed source/sequence before mutation. Concurrent commits yield exactly one success and one replay rejection, with durable floor equal to the winning sequence. Equal sequence for a different source can advance independently.
- Verify non-mutation using full fixture-scope snapshot. Client reconnect must preserve the committed floor; equal/lower sequence and unregistered sources fail closed and never register themselves. Mutating caller manifest after verification cannot change the committed identity. Invalid signatures do not mutate.
- Real database transaction interruption rolls back floor advance, closed connection read fails closed and failed commit rejects; exact fixture state unchanged, valid retry then succeeds. No claim that transaction-local success precedes a durable commit.
- CI must execute three new actual PostgreSQL tests and explicit SP-04Q markers, plus the same full SP-04I/J/K/L/M/N/O/P, Chrome/database guards/restore/MFA, lint/typecheck/audit/build. No skips in CI; no preexisting tests weakened.

## OPEN boundary

Single disposable PostgreSQL instance and client reconnect only, not server restart/crash, replicated transactional anti-rollback, backup rollback, ambiguous network commit outcome, or external trusted service. SP-04L UNVERIFIED_SOURCE remains; synthetic keys, synthetic database and sequence state are not real provenance. Trusted timestamp, independently trusted external source/anchor, external key custody and operational rotation, real durable/distributed external sequence service and trust service outage integration, key-to-source authorization, revocation between verification and commit, restore/sequence transactional coordination, production/runtime integration, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL evidence remain OPEN. No live production database or data, no production migrations, no merge/deployment/live provider.
