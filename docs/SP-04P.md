# SP-04P — offline attestation verified identity and commit binding

Status: implementation candidate; exact-HEAD full CI and acceptance OPEN.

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
