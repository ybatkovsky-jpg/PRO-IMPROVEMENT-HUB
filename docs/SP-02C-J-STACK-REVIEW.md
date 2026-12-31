# SP-02C–K — focused independent second-pass security review

**Date:** 2027-01-01  
**Reviewer:** VERA, separate review pass from the implementation work.  
**Scope:** security-critical auth/session/MFA code, access and owner routes, DB migrations 001–007, role grants/guards, request-window and retention code, operator CLIs, readiness, CI/browser/restore harness. Compared against `SECURITY-THREAT-MODEL.md`, `PH-02-DATA-MODEL.md`, `PH-02-API-CONTRACT.md` and `DELIVERY_PROTOCOL.md`.  
**Limit:** internal second-pass review, not external penetration testing or third-party certification.

## Exact stack evidence

| PR | Package | Head SHA | Recorded CI |
|---:|---|---|---|
| #6 | SP-02C local MFA/sessions | `10fe4ebe40cb93a1f72d1e4455a7c3de0d661dfd` | `52907416007` SUCCESS |
| #7 | SP-02D invite/recovery | `2e5bab80e42c53773dd0e36e3c10ca54ec2ddac2` | `52909756410` SUCCESS |
| #8 | SP-02E owner panel/audit | `cce7740b54d4189d83d5b99e0e044f0eac8bb132` | `52911938659` SUCCESS |
| #9 | SP-02F org/member/product admin | `662ba52d8cf6d169fba05cb0609768bc128a3563` | `52942319683` SUCCESS |
| #10 | SP-02G operator/bootstrap/MFA rotation | `4ab11a38156860299f42f2581b055d0f50a0b66f` | `52946493238` SUCCESS |
| #11 | SP-02H readiness/runtime role/restore | `95887737acfc3e75dee1064e5e49238fb07eb36e` | `52948333284` SUCCESS |
| #12 | SP-02I DB guards/restore | `8717ef078592af0a4377e34da84bdd6620721c9b` | `52950354996` SUCCESS |
| #13 | SP-02J source limits/retention | `e5dd5bc2b5ca61b71f7ab184beb3d0c2e1b8f18f` | CI #67 / `53008422480` SUCCESS; CI #68 / `53008974844` SUCCESS |
| #14 | SP-02K body limits/operator safety | code `416d15b3db0158309006468dc12ae076133f37f3`; docs `77c188d1bf81478167f574816a68fc0bd6aee106` | CI #80 / `53012886408` SUCCESS; CI #81 / `53013471288` SUCCESS |

A fresh GitHub review check found no formal review submissions and no inline review threads on PRs #6–14. All remain Draft. CI does not substitute for external review.

## Verified controls

- Local password/MFA sessions, encrypted TOTP secret storage, recovery/invite activation, session revocation and key-rotation rollback.
- Organization/product role boundaries, owner actions, reviewer/implementer separation in policy layer.
- Readiness checks for runtime DB privileges and active guard triggers.
- POST counting before source validation; bounded denial telemetry and retention limited to telemetry tables.
- Production proxy fail-closed default: missing key or malformed explicit mode prevents readiness and guarded POST.
- Streaming 16 KiB JSON cap on session/access/owner POST, with 413 on oversize.
- Operator and retention CLI preflight: exact DB confirmation, primary, non-superuser and least-privilege checks.
- CI failure propagation corrected; failed runs #62, #73, #77, #78 are excluded from evidence.

## Final CI #80/#81

- 68/68 tests across 8 files; npm audit 0 vulnerabilities.
- Lint, TypeScript, production build: PASS.
- Production proxy-required/no-direct-fallback and invalid-mode matrix: PASS.
- JSON body limits on all three POST routes: PASS.
- Operator DB identity/role/confirmation and retention least-privilege preflight: PASS.
- Retention preview/cleanup and audit preservation: PASS.
- PostgreSQL 16 restore: 12/12 tables matched by row count/content digest.
- Restored-cluster HTTPS MFA login, demotion and logout through signed synthetic proxy: PASS.
- CI #81 reran the full pipeline on docs-only head with the same successful checks.

## Findings and closure

| Priority | Finding | Status |
|---|---|---|
| P1 | Unbounded JSON POST body | CLOSED IN CODE: 16 KiB streaming cap; ingress cap still required at proxy/WAF. |
| P1 | Operator CLI target/role mistakes | CLOSED IN CODE: explicit DB confirmation, primary/non-superuser and table privileges. Host/cluster identity pinning remains an operational safeguard to define. |
| P1 | Retention CLI with broad privileges | CLOSED IN CODE: TTY, explicit target confirmation, dedicated role, telemetry-only SELECT/DELETE; DBA provisioning still open. |
| P1 | Production direct-mode fallback | CLOSED IN CODE: production forces proxy mode; missing key and malformed flag fail closed. |
| P1 | False-positive CI from uncaught browser/child errors | CLOSED IN HARNESS: explicit catch/finally and non-zero exit; #80/#81 logs contain no assertion/error. |
| P1 | Real reverse proxy/header stripping/source pseudonymization/HMAC key rotation | OPEN — PILOT BLOCKER. Synthetic proxy only; no real perimeter proof. |
| P1 | Independent external security review / penetration test | OPEN — PILOT BLOCKER. No external review submission exists. |
| P1 | Hosting region, data residency, secret custody, backup encryption/location, RPO/RTO | OPEN — OWNER/OPS DECISION. |
| P1 | Approved retention period, DBA login, backup-before-delete and scheduled operations | OPEN — OWNER/OPS DECISION. |
| P2 | WAF/network-level DDoS controls and perimeter rate tests | OPEN — OPS. Application quotas do not replace network protection. |
| P2 | Audit append-only triggers are not cryptographically tamper-evident | OPEN KNOWN LIMITATION: DB owner/superuser can disable triggers. Do not claim immutable logs. |
| P2 | External identity provider and user lifecycle | OPEN — PRODUCT/OWNER DECISION. Current prototype uses local accounts and operator-issued recovery. |

## Verdict

**SP-02C–K: ACCEPTED WITH CONDITIONS for isolated technical prototype only.** The reviewed code scope and synthetic CI evidence are sufficient for the next isolated engineering package.

**Operational pilot: HOLD. Production migration, merge, live credentials and deployment: NOT AUTHORIZED.** The open P1 operational gates remain mandatory. No PR in this stack is approved for merge by this review.
