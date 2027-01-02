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
