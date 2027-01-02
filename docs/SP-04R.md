# SP-04R — offline scoped key/source/tenant authorization and observable commit-time revocation
Status: implementation candidate; exact-HEAD full CI and acceptance OPEN. Stacked exclusively from SP-04Q accepted documentation HEAD e6163eba9f5f8b1fe9d418f4badd2dd47127afc9, full CI 53315336563 SUCCESS, verify job 165111515078.

## Acceptance criteria

- The cryptographic verifier exposes the key ID, tenant, source and sequence from the authenticated byte snapshot. New offline scoped verifier requires separately injected, exact key/source/tenant grants; no wildcard matching. A correctly signed out-of-scope candidate must fail before reading sequence state.
- Reject missing/unavailable/malformed scope policy including invalid generation, duplicate grants, empty IDs/wildcards and malformed authenticated scope identity. Verification never commits or mutates durable sequence state.
- Bind snapshot (manifest, artifact bytes, envelope, resolver) and captured store methods. Mutation of caller inputs/store method after verification cannot change the approved source/sequence/key/tenant.
- Re-check injected trust and scope at the observed commit boundary. Revoked or removed keys, removed grant, injected policy outage and generation rollback relative to verification reject before mutation. Newer scope generation with retained grant can commit; re-check sequence replay and preserve atomic compare-and-advance.
- Six new offline synthetic test cases must execute, and all unchanged prior SP-04I/J/K/L/M/N/O/P/Q, Chrome/database guards/restore/MFA, audit/lint/typecheck/build, three actual PostgreSQL sequence tests must pass on exact implementation HEAD.

## Explicit OPEN

The scoped wrapper is a separate offline prototype, not a mandatory live runtime authorization gate. Lower-level verifiers remain available for earlier offline protocol tests. Injected synthetic policy, keys and DB are not an independent authorization authority, trust anchor, timestamp or real provenance. A read-time/commit-time re-check only detects policy/key changes observed by those reads; races after the final check, cross-service atomic revocation/authorization, durable policy generation rollback detection, real owner-controlled key-to-source policy, server crash/restore rollback, external key custody and operational rotation, real trusted timestamp and distributed sequence service, actual outage integration, restore/sequence transactional coordination and production/runtime integration remain OPEN. SP-04L UNVERIFIED_SOURCE, independent security/owner/release gates and AUTH-01 Windows/PostgreSQL evidence remain OPEN. No production data, migrations, deployment, merge or live provider.
