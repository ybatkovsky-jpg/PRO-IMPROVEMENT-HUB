# SP-02C–J — stacked security review checkpoint

**Date:** 2027-01-01  
**Scope:** PR #6–13, isolated implementation series only.  
**Decision:** HOLD for independent security review and owner approval. No merge, production migration, pilot credentials or deployment.

## PR stack and evidence

| PR | Package | Base → head branch | Recorded CI | State |
|---:|---|---|---|---|
| #6 | SP-02C local MFA/sessions | SP-02B → SP-02C | 52907416007 SUCCESS | Draft |
| #7 | SP-02D invite/recovery | SP-02C → SP-02D | 52909756410 SUCCESS | Draft |
| #8 | SP-02E owner panel/audit | SP-02D → SP-02E | 52911938659 SUCCESS | Draft |
| #9 | SP-02F organization/member/product admin | SP-02E → SP-02F | 52942319683 SUCCESS | Draft |
| #10 | SP-02G operator/bootstrap/key rotation | SP-02F → SP-02G | 52946493238 SUCCESS | Draft |
| #11 | SP-02H readiness/runtime role/restore | SP-02G → SP-02H | 52948333284 SUCCESS | Draft |
| #12 | SP-02I DB guards/restore | SP-02H → SP-02I | 52950354996 SUCCESS | Draft |
| #13 | SP-02J source limits/retention | SP-02I → SP-02J | 53008422480 SUCCESS | Draft |

All PRs are open and reported mergeable. There are no formal review submissions or inline review threads on PRs #6–13. CI does not replace independent security review.

## Verified technical evidence

- SP-02C–J each have a successful recorded CI run on their listed head SHA.
- SP-02J final head `513cfd7`: 57/57 tests across six files, npm audit 0, lint/typecheck/build, HTTPS Chrome, fail-closed proxy-required matrix, database role/readiness guards, retention preview/cleanup and audit preservation, 12/12 table restore and fresh MFA login after restore.
- CI #62 is excluded from evidence: its job was marked SUCCESS despite a logged AssertionError. The harness was corrected to fail on uncaught asynchronous errors and compare actual audit counts before/after cleanup.
- SP-02J proxy mode now supports `HUB_PROXY_REQUIRED=true`; missing/invalid proxy configuration causes readiness 503 and guarded POST 503. Direct mode remains available only when explicitly not required.

## Findings before operational pilot

| Priority | Finding | Required closure |
|---|---|---|
| P1 | JSON POST bodies on session/access/owner have no explicit application-level byte limit before `request.json()`. Request quotas do not bound the size of one request. | Enforce a strict body-size limit at proxy and application boundary; test oversized and chunked requests. |
| P1 | Operator CLI scripts rely on interactive TTY / `--offline`, but do not independently verify target DB identity or assert an approved operator DB role. | Add target/role preflight and explicit production-environment guard; test wrong DB, wrong role and missing confirmation. |
| P1 | Trusted reverse-proxy implementation and source-tag pseudonym generation are not deployed or exercised against a real perimeter. | Implement a proxy config that strips client-supplied hub headers and injects its own HMAC assertion; document source-tag HMAC, rotation and failure behavior; test from an external client. |
| P1 | No independent reviewer has signed off the stacked PR series. | Assign an independent security reviewer; require recorded review on the stack and closure of findings. |
| P1 | Hosting region, data residency, backup location/encryption, key custody and RPO/RTO are unresolved. | Owner-approved operational architecture and recovery runbook. |
| P1 | Retention login, retention schedule and backup-before-delete process are not provisioned. | DBA-created least-privilege login, approved retention period, scheduled preview, backup verification and controlled apply procedure. |
| P2 | No WAF/network-level DDoS controls or perimeter rate tests. Application-level quotas are not a substitute. | Define perimeter controls and load/abuse test. |
| P2 | Audit history has append-only update/delete guards but remains dependent on DB owner/privileged operator and application inserts; it is not cryptographically tamper-evident. | Preserve explicit limitation or add independent tamper-evident export/anchoring before claiming immutable audit. |

## Recommended next package: SP-02K operational hardening

1. Request-size caps for all JSON POST routes, with tests for absent, oversized, malformed and streamed bodies.
2. Operator command safety: database identity, role, environment and explicit target confirmation.
3. Trusted proxy deployment contract: strip/overwrite headers, source pseudonym derivation, HMAC key rotation and required-proxy mode.
4. Rate-limit concurrency/multiprocess tests and proxy boundary tests.
5. Retention runbook: approved period, dedicated login, backup verification, preview evidence, controlled deletion and audit trail.
6. Independent review of SP-02C–K, followed by a separate owner decision.

## Merge policy

Do not merge #13 or any predecessor independently. Preserve the stack and its history. When independent review and owner approval are complete, merge in dependency order from #6 upward, rechecking each PR's base/head and CI after each merge. Keep production and live credentials untouched until a separate release authorization.
