# SP-04N — offline backup attestation contract (OPEN)

## Scope
Synthetic-only contract tests for independently supplied Ed25519 trust roots. No production keys, live trust service, runtime integration, backup export, restore execution, or custody changes.

## Acceptance criteria
- Sign canonical artifact-bound manifest bytes using a synthetic Ed25519 private key; verify only against a separately supplied trust bundle/key id.
- Reject altered manifest, artifact digest mismatch, unknown/revoked key, malformed signature, key-id substitution, and trust resolver unavailable/error (fail closed).
- Rotation: new key accepted only when present in independently supplied trust bundle; removed/revoked old key rejected; overlapping active keys explicitly tested.
- Anti-replay: monotonic sequence policy rejects stale/repeated sequence for same source identity; policy state is injected and treated as external input, not locally self-authenticating.
- Sidecar checksum alone never authenticates an artifact; absence of independent trust bundle fails closed.
- Preserve SP-04I/J/K/L/M regression.

## Explicit OPEN
No independent operational trust anchor, external key custody, trusted timestamp/sequence service, production key lifecycle, operational integration, or owner/security/release approval. Synthetic fixture keys and in-memory sequence policy prove protocol behavior only; they are not provenance. No production reads/writes or runtime integration.


## SP-04N evidence checkpoint — 2027-01-02
Implementation exact HEAD `f25d8c3cc217b78d4466a88a19359d7accc3a587`; full CI [53307097181 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53307097181), job 165085731463. Audit, lint, typecheck, unit, build, Chrome/database guards, cross-cluster restore and fresh MFA all passed. New offline tests exercised canonical manifest + artifact SHA-256 payload, Ed25519 verification using an injected trust bundle, key rotation/overlap, revoked-key rejection, payload/artifact/key-id/signature substitution, stale sequence/replay rejection, and fail-closed behavior when trust bundle or sequence policy is absent/unavailable. Sidecar digest alone is not accepted as authentication: verifier requires an independently injected key bundle and valid signature. Scope is synthetic unit tests only; this does not establish a real external trust anchor. OPEN: explicit unknown-key negative fixture (distinct from revoked-key), concurrent/atomic sequence commit semantics, trusted timestamp/sequence service, external key custody and operational rotation, real trust-service outage integration, production/runtime integration, security review and owner/release approval. No production keys or live services used. Status: ACCEPTED WITH CONDITIONS for offline protocol behavior only; not provenance certification.
