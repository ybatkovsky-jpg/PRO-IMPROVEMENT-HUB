# SP-04P — offline attestation verified identity and commit binding

Status: ACCEPTED WITH CONDITIONS for offline synthetic attestation binding (implementation evidence below); external and operational gates OPEN.

Base: SP-04O PR #56 documentation HEAD 3c76ba3bd8009c37281ded9320fae19cc3ff3f09, full CI 53311384881 SUCCESS. One stacked Draft only.

## Observed gaps and criteria

Inspection of scripts/backup-attestation.mjs at the base: commitSequence read caller-owned manifest fields after verification, so mutating them could advance a different source or sequence. Signature covered payload but not keyId: aliasing the same key material could change the apparent signing identity. Bundle validation checked field shape, not every PEM or key algorithm. Buffer.from tolerated noncanonical encodings; an explicit false policy commit result was not rejected.

- Authenticate algorithm, key ID, canonical payload and artifact digest together using a versioned domain. Old unbound synthetic signatures must fail; no operational compatibility or provenance is claimed.
- Derive source ID and sequence exclusively from the authenticated byte snapshot, capture the policy commit method, and verify without mutation. After caller or policy-read mutation, only the originally signed source/sequence can commit.
- Verify both source identities can independently advance equal sequence values; replay stays rejected. SP-04O concurrent atomic policy and prior rotation tests remain intact.
- Require canonical base64 and exact Ed25519 signature length; require every supplied key entry (including unrelated and revoked entries) to be an Ed25519 public SPKI PEM; fail closed on malformed key material, duplicates and incorrect algorithms.
- Reject malformed signed source ID/sequence before consulting sequence policy; reject explicit sync/async false commit result, and preserve propagation of exceptions/replay.
- Full unchanged audit/lint/typecheck/unit/build/Chrome/database guards/SP-04I/J/K/L/M/N/O restore/MFA CI. New specific negative tests must execute, not skip.

## OPEN boundary

Offline synthetic fixtures only. v2 signing input intentionally rejects previous unsigned-key-ID synthetic v1 signatures. No production deployment/migration or external compatibility certification. Trusted timestamps, independently trusted external source/anchor, external key custody and operational rotation, real durable/distributed sequence service, trust service outage integration, key-to-source authorization, revocation between verification and commit, restore/sequence transactional coordination and production/runtime integration remain OPEN. Synthetic fixtures are not real provenance; SP-04L UNVERIFIED_SOURCE remains. Independent security/owner/release gates and AUTH-01 Windows/PostgreSQL evidence remain OPEN. No merge, production change, live providers, deployment, or agent execution.

## SP-04P evidence checkpoint — 2027-01-03 (Asia/Vladivostok)

**ACCEPTED WITH CONDITIONS — offline synthetic attestation binding only.** Implementation exact HEAD `dabab0f0daf4b3fa14ddb014e7e1fc92b70cb33d`; full [CI 53312977044 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53312977044), verify job 165104124540. All steps successful: zero dependency vulnerabilities, lint, typecheck, 185/185 unit tests (8 new SP-04P, 4 SP-04N, 3 SP-04O executed), production build, Chrome/database guards, SP-04I/J transaction/rollback/tenant/concurrency and restored history/receipt parity, restored hub_repository_event_request, SP-04L disposable PostgreSQL guard, all eight SP-04M content denials and actual artifact staging preflight, fresh MFA and 3 workflow integration tests. No workflow or existing test changed.

SP-04P verifies authenticated snapshot and captured policy method binding against post-verification and policy-callback mutation, genuine independent two-source advancement and replay rejection, key-ID alias substitution denial, legacy unbound signature denial, strict base64/Ed25519 lengths, all-entry public-key validation (including unrelated/revoked malformed/non-Ed25519/private/concatenated PEM), malformed signed source/sequence before policy reads, and sync/async false commit rejection. v2 synthetic signing input intentionally rejects legacy unbound signatures; not a compatibility claim.

PR #57 remains sole Draft/unmerged. OPEN: independent trust anchor/source provenance (SP-04L UNVERIFIED_SOURCE), external key custody and operational rotation, real trusted timestamp and durable/distributed sequence service, trust outage integration, key-to-source authorization, revocation between verification and commit, restore/sequence transactional coordination, production/runtime integration, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL. Synthetic keys/policy are not provenance. No merge, main/production change, deployment, live provider, or agent execution.

**Next SP-04Q:** offline durable sequence policy on a separate disposable PostgreSQL boundary; explicitly registered sources, atomic compare-and-advance with separate connections, stale/unknown sources, restart/reconnect persistence and rollback/failure behavior. Not an external anti-rollback service.
