# SP-04L — independent backup provenance and restore trust boundary (offline)

## Goal

Extend SP-04J/SP-04K restore evidence beyond source-snapshot parity. Current restore checks prove that a restored cluster matches the captured source snapshot; they do not establish that the source snapshot itself is authentic, current, complete, or protected against rollback. SP-04L defines and tests an independently verifiable trust boundary for backup/restore evidence.

## Scope and safety boundary

- Disposable PostgreSQL and synthetic backup artifacts only.
- No production reads/writes, live provider, export, purge, merge, deployment, or agent execution.
- No new privilege, owner bypass, or weakening of append-only / tenant-isolation controls.
- No schema/runtime change until existing backup/restore format, operational ownership, and verification path are inspected and documented.
- If there is no independent trust anchor in the current system, record the limitation and keep the affected acceptance criteria OPEN; do not invent a signature authority or claim authenticity from a checksum stored beside the backup.

## Required source inspection

1. Trace the actual backup creation, manifest generation, storage, retention, restore selection, restore execution, and verification commands.
2. Identify which identity controls backup creation and restore approval; distinguish database role, application owner, host/operator, and any external key custodian.
3. Establish whether manifest/digest metadata is stored independently from the backup payload and whether its write path is protected from the same compromise/failure domain.
4. Document timestamp, sequence, source cluster identity, schema/migration version, table inventory, row counts, and digest coverage actually available today.
5. Map current rollback/restore selection semantics and identify whether older valid backups can be replayed as current.

## Acceptance criteria

1. A documented threat model identifies backup tampering, truncation, substitution, replay/rollback, cross-tenant mixing, partial restore, and compromised co-located metadata.
2. A concrete trust-anchor design is derived from existing operational capabilities and owner-controlled authority. If unavailable, status is explicitly UNVERIFIED_SOURCE; no self-authenticating sidecar checksum is accepted as independent provenance.
3. A deterministic backup manifest binds source-cluster identity, creation sequence/time, schema version, complete table inventory, row counts, and cryptographic digests to the exact backup artifact.
4. Verification rejects altered payload, altered manifest, missing/extra tables, row-count drift, wrong source identity, schema mismatch, stale/rolled-back sequence, and cross-tenant artifact substitution.
5. Restore is gated on successful verification before any target mutation; failure leaves the disposable target unchanged. If current restore tooling cannot guarantee preflight-before-mutation, keep the criterion OPEN and document the limitation rather than masking it.
6. PostgreSQL/restore integration tests prove valid restore, tamper rejection, rollback rejection, partial-artifact rejection, tenant boundary, interrupted restore behavior, and exact before/after target state.
7. Full existing CI and SP-04I/J/K regression remains mandatory. Exact HEAD and CI evidence are recorded in docs/STATE.md, docs/ROADMAP.md and this file.

## Verification plan

- Unit: manifest canonicalization, digest coverage, identity/sequence/schema validation, signature or external-anchor verification contract.
- Disposable integration: valid artifact, byte tamper, manifest tamper, truncation, table omission/injection, stale sequence, source-cluster mismatch, tenant mismatch, preflight failure with zero target mutation.
- Restore/recovery: interrupted operation and retry behavior; exact table counts, versions, event IDs, request-key mappings, audit chain, and receipt parity.
- Regression: dependency audit, lint, typecheck, unit, production build, Chrome/database guards/cross-cluster restore/fresh MFA.

## Initial status

**OPEN — design and implementation not yet accepted.** Branch starts from SP-04K documentation closure HEAD e7ce3c23cdea97cd5adada286ef246425dd0f175 (documentation CI 53300573951 SUCCESS). SP-04K implementation remains accepted with conditions at bcc10d86d2c673432947e2f36d95220f40b48578 / CI 53299837812 SUCCESS. SP-04K external gates remain unchanged. This Draft does not authorize merge or deployment.

## Verified baseline inspection (2027-01-02)

Inspected scripts/ci-restore.sh, .github/workflows/ci.yml, and scripts/ci-restored-login.mjs at the SP-04K documentation closure base. Current CI creates two disposable PostgreSQL 16 services, runs the repository-binding integration fixture, streams pg_dump -Fc from hub_test into pg_restore --single-transaction on hub_restore, and compares row counts plus md5(string_agg(row_to_json(...))) for a hard-coded table inventory. It then runs repository-binding-restore.integration.ts and a fresh HTTPS MFA login/demotion/logout against the restored cluster.

Observed limitation: the current pipeline demonstrates source-to-restored-cluster parity for the listed tables, but the inspected scripts do not create or verify an independently stored manifest, signed provenance, external monotonic sequence, or trusted backup identity. The digest is computed from live source rows during the CI run and compared to the restored rows; it is not an independently authenticated property of a retained backup artifact. CI workflow permissions are contents: read. No production backup/restore tooling or operational key authority is present in the inspected paths. Therefore source authenticity, artifact substitution resistance, and anti-rollback are presently UNVERIFIED_SOURCE. This is a factual scope boundary, not a claim that no external operational control exists; broader deployment/operations inventory remains required before designing runtime changes.

No schema/runtime change made. Next inspection must establish whether repository has other operational backup paths or documented external key custody before proposing a manifest/signature mechanism.


## SP-04L evidence checkpoint — 2027-01-02
Implementation 67d1e6dd050d7ec476c4fdeac2285f3889cf376a, CI [53302766052 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53302766052), job 165072116700: 170 tests passed, including seven manifest tests and one actual disposable PostgreSQL test; SP-04I/J markers and restored event-request parity passed. Offline candidate only: canonical manifest, SHA-256 artifact binding, pinned synthetic digest, rejection of altered bytes/truncation/substitution, altered manifest, source/schema/tenant mismatch and stale sequence relative to supplied policy. Missing/extra inventory mutations are rejected by pinned digest; expected inventory mismatch also tested. PostgreSQL sentinel rows unchanged after tampered-byte preflight and interrupted transactional update. This is not a real pg_restore preflight or a complete database snapshot comparison. Row-count/digest metadata is bound but not independently derived from artifact contents; explicit row-count drift, complete inventory extraction, valid actual artifact restore, and full target-state negative matrix remain OPEN. No independent operational anchor found in inspected repository paths; retention.mjs concerns rate/denial rows, not backups. Authenticity and operational anti-rollback remain UNVERIFIED_SOURCE. External key custody, owner/security/release gates and real restore preflight remain OPEN. Status: offline prototype verified, full SP-04L acceptance OPEN. Next independent offline work: SP-04M actual artifact inventory and restore verification, without claiming external provenance. No runtime/schema or production changes.
