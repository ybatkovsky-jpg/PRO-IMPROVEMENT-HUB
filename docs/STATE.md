# Project State

**As of:** 2027-01-01  
**Status:** SP-01 ACCEPTED; SP-02A AUTHORIZATION POLICY CORE ACCEPTED; SP-02B AUTHENTICATION BOUNDARY CONTRACT ACCEPTED. SP-02C through SP-02J remain isolated prototypes/review pending.

## Repository
- Repository: ybatkovsky-jpg/PRO-IMPROVEMENT-HUB
- Default branch: main
- Foundation branch: foundation/product-architecture
- PH-01 PR: #1 (draft; open; not merged)
- PH-02 design branch: phase/ph-02-technical-spike
- PH-02 PR: #2 (draft; open; not merged)
- SP-01 implementation branch: spike/sp-01-app-skeleton
- SP-01 PR: #3 (draft; open; not merged)
- SP-02A implementation branch: spike/sp-02-authorization-core
- SP-02A PR: #4 (draft; open; not merged)
- SP-02B implementation branch: spike/sp-02b-auth-boundary
- SP-02B PR: #5 (draft; open; not merged)
- SP-02C PR: #6 (draft; open; not merged)
- SP-02D PR: #7 (draft; open; not merged)
- SP-02E PR: #8 (draft; open; not merged)
- SP-02F PR: #9 (draft; open; not merged)
- SP-02F branch: spike/sp-02f-org-user-product-admin

## Completed design
- Product vision, standalone control-plane architecture, delivery protocol and phased roadmap.
- PH-01 independent architecture review and MVP requirements/security drafts.
- PH-02 technical spike plan, logical data model and API contract.

## SP-01 — accepted
- Next.js App Router + TypeScript skeleton and responsive landing page.
- Runtime configuration validation.
- Health endpoint and intentionally-not-ready readiness endpoint.
- Structured JSON logger with sensitive-key redaction.
- ESLint flat configuration, strict TypeScript and CI.
- GitHub Actions run 52904057977 — SUCCESS.
- npm audit: 0 vulnerabilities; tests 6/6; lint/typecheck/build PASS.
- Evidence: docs/PH-02-SP-01-REPORT.md.

## SP-02A — accepted (policy core only)
- Typed principal, product grants, action/context, allow/deny decisions.
- Organization and product isolation; deny-by-default role matrix.
- Owner-only decisions, exact work-item assignment and self-review prevention.
- GitHub Actions run 52904301833 — SUCCESS.
- npm audit: 0 vulnerabilities; tests 15/15; lint/typecheck/build PASS.
- Evidence: docs/PH-02-SP-02-AUTHZ-REPORT.md.

## SP-02B — accepted (provider-neutral boundary only)
- Verified external identity and server-side membership boundary.
- HubPrincipal created only from verified identity and server-side membership data.
- GitHub Actions run 52904596899 — SUCCESS.
- npm audit: 0 vulnerabilities; tests 20/20; lint/typecheck/build PASS.
- Evidence: docs/PH-02-SP-02B-AUTH-BOUNDARY.md.

## SP-02C — isolated prototype, review pending
- Local credentials and revocable PostgreSQL sessions; 24 tests in follow-up e362e1a.
- See docs/SP-02C.md.

## SP-02D — draft PR #7
- Operator-issued invites/recovery, encrypted MFA setup, sign-in and logout at /login.
- Migration 002 and independent HUB_MFA_KEY. See docs/SP-02D.md.
- Synthetic PostgreSQL and HTTPS Chrome verification only.

## SP-02E — draft PR #8
- Owner panel, product role assignment/removal, targeted session revocation.
- Transactional latest-50 organization event list. Not tamper-proof.
- Migration 003. CI 52911938659 passed on cce7740b54d4189d83d5b99e0e044f0eac8bb132: 39 tests, lint, typecheck, build and HTTPS Chrome.

## SP-02F — implementation candidate; review pending
- Organization display-name management; product create/rename/soft-archive/reactivate; scoped employee invitation/cancellation/removal.
- Migration 004 backfills organization records and adds product lifecycle metadata and structured audit details.
- CI 52941955929 passed on bfd639cb6f8036c7ae1b3ba792b80a821ac1d91b: 42/42 tests, lint, typecheck, production build, HTTPS Chrome invite/recovery/owner lifecycle, npm audit 0 vulnerabilities.
- PR #9 remains draft and stacked on #8. No production migration/deployment.

## SP-02G — draft PR #10
- Bootstrap, protected recovery, MFA rotation, per-minute request counters, tenant history export, lockfile and npm ci.
- CI 52946493238 on 4ab11a38156860299f42f2581b055d0f50a0b66f passed 44 tests and HTTPS Chrome. See docs/SP-02G.md.

## SP-02H — draft PR #11
- Isolated database readiness, runtime role, synthetic restore and independent review checklist. See docs/SP-02H.md.
- No production migration or release. No independent sign-off.

## SP-02I — draft PR #12
- Migration 006, membership and history guards, narrower runtime grants, restore to a fresh PostgreSQL 16 cluster and re-authentication. See docs/SP-02I.md.
- Synthetic data only. Independent review, off-site recovery and owner approval remain open.

## Next gate
- Review SP-02C–I as a coherent stacked series before merging.
- Establish hosting/data region, identity sources, recovery, session policy and pilot membership before live use.
- Confirm restricted hosting, operator access, retention, backup/restore and source-level request limits before pilot.


## SP-02J — draft PR #13
- Source-aware POST quotas using short-lived HMAC assertions from a trusted reverse proxy; installation-wide fallback quotas remain active.
- Denial telemetry records route, status, reason and pseudonymous source tag only; no IP address, credentials or request bodies.
- Operator retention CLI supports dry-run preview and bounded deletion (10,000 rows per table per run) for request/source counters and denial telemetry. Audit histories are excluded.
- Initial CI run 52998179423 passed on c727a4cae78eda10ab1ecc71b5814e3279f11909. Independent review identified that invalid proxy assertions could bypass the global quota and create unbounded per-request denial rows.
- Remediation 8e460e3 counts every POST before source validation and bounds denial-log writes. CI #59 passed on 8e460e3; CI #60 passed on 4c5e01b but the follow-up review found the audit-retention assertion used a fixed fixture count.
- CI #62 on 6f1bb20 reported SUCCESS despite an AssertionError (6 actual operator audit rows vs 3 expected); this run is explicitly excluded from evidence. Commit 21bc9d1 added fatal async exception handlers and snapshot-based audit count comparison.
- Final SP-02J candidate: e1d5876fcf77a5ced2e97b4b3bb196f3394c096f. CI #64 (run 53005010300) — SUCCESS: npm audit 0 vulnerabilities; 56/56 tests across 6 files; lint, typecheck, production build; HTTPS Chrome; retention preview/cleanup and audit preservation; restricted role tests; restore to a separate PostgreSQL 16 cluster with 12/12 table content matches; fresh MFA login after restore.
- Internal code review completed for SP-02J; it is not an independent external sign-off. A fail-closed `HUB_PROXY_REQUIRED=true` mode is implemented and tested. CI #67 on 513cfd7 — SUCCESS: 57/57 tests; npm audit 0; lint/typecheck/build; HTTPS Chrome confirmed readiness 503 and POST 503 when required proxy key is missing, readiness 503 for invalid mode, and normal readiness after restoring valid config; retention/audit checks; 12/12 table restore; fresh MFA login after restore. Remaining gates: real trusted proxy implementation and source pseudonym generation, key rotation, hosting/data region, retention schedule and DBA provisioning. PR #13 remains draft; no production migration, merge, or deployment.


## SP-02C–J stacked review checkpoint — 2027-01-01

All implementation PRs #6–13 remain open Draft, stacked in order and mergeable. CI at recorded PR heads:
- #6 SP-02C: run 52907416007 SUCCESS.
- #7 SP-02D: run 52909756410 SUCCESS.
- #8 SP-02E: run 52911938659 SUCCESS.
- #9 SP-02F: run 52942319683 SUCCESS.
- #10 SP-02G: run 52946493238 SUCCESS.
- #11 SP-02H: run 52948333284 SUCCESS.
- #12 SP-02I: run 52950354996 SUCCESS.
- #13 SP-02J: final proxy-required hardening candidate 513cfd7; CI #67 / run 53008422480 SUCCESS, 57/57 tests, zero npm audit findings, HTTPS Chrome, restricted database role, retention/audit preservation, 12/12 restore tables and MFA login after restore.

No formal PR reviews or inline review threads are recorded on #6–13. CI success is implementation evidence, not independent security acceptance. Do not merge the stack or enable a live pilot until an independent reviewer signs off and owner approves the operational gates. See `docs/SP-02C-J-STACK-REVIEW.md`.


## SP-02K — operational hardening (draft PR #14)
- Stream-bounded JSON request bodies (16 KiB) on session/access/owner POST endpoints; HTTP 413 on oversize.
- Operator CLI target preflight: exact database confirmation, primary-only, non-superuser, and table privilege checks for issue-access and MFA rotation.
- HTTPS Chrome and unit tests required before acceptance. No production migration, merge, or deployment.


## SP-02K — current evidence and remediation
- CI #71 on 293c0f passed: 68/68 tests, body-size checks on all three POST routes, operator target preflight, lint/typecheck/build, HTTPS Chrome and restore. This was before DB-backed preflight was added.
- CI #73 on ff0fe failed during cross-cluster restore because the disposable dump contained ACLs for newly added `hub_ci_operator`, but the restore cluster did not provision that role before `pg_restore`. Operator preflight itself passed, including DB/role/confirmation checks and ACCESS EXCLUSIVE table-lock privilege.
- Remediation: provision `hub_ci_operator` in the isolated restore cluster before restoring the dump. New CI run required; CI #73 is not acceptance evidence.


## SP-02K retention CLI gate
- The executable retention CLI now requires interactive confirmation of the exact database and a dedicated non-superuser member of `hub_retention_operator`; the role must have SELECT/DELETE only on telemetry tables and no DELETE on accounts or audit histories.
- CI browser harness verifies the retention role passes and web/superuser roles are rejected. The helper-level function remains directly testable without invoking the CLI.
- CI #73 remains a failed historical run. Restore role setup was corrected in e914f94; full CI after that change is still required.


## SP-02K production proxy default
- Independent second-pass review found that `HUB_PROXY_REQUIRED` omitted in production could allow direct mode. `proxyConfigured` now forces required mode whenever `NODE_ENV=production`, ignoring an unset or false override.
- HTTPS Chrome matrix must prove: production + missing key + unset flag → readiness/POST 503; production + missing key + explicit false → 503; valid key → 200. Direct mode remains a non-production development/test option.
- Previous CI #76 does not include this latest fix; a new full CI is mandatory.


## SP-02K proxy-mode validation remediation
- CI #77 failed in HTTPS Chrome because an invalid explicit `HUB_PROXY_REQUIRED` value was masked by the production forced-required default when a valid key existed. This is a configuration-validation defect; CI #77 is not a pass.
- Resolver now rejects explicit values other than `true` or `false` in all environments; production still forces required=true when the flag is absent or false. Full CI rerun required.


## SP-02K CI failure propagation hardening
- Added explicit catch/finally paths to both the restored-cluster login child and parent HTTPS browser harness. Assertion/runtime failures now set process.exitCode=1 after resource cleanup rather than relying on Next.js uncaughtException listeners.
- CI #78 is excluded; CI #79 is running on the signed-proxy restore harness. New CI after this change is required to verify non-zero failure propagation and successful restored login.


## SP-02K — final evidence and current decision

- Final code candidate: `416d15b3db0158309006468dc12ae076133f37f3`.
- CI #80 / run 53012886408 — SUCCESS: 68/68 tests across 8 files; npm audit 0; lint/typecheck/build; HTTPS Chrome production proxy-required matrix; JSON 16 KiB limits on all three POST routes; database-backed operator and retention CLI preflight; retention/audit preservation; 12/12 restore tables; restored-cluster HTTPS MFA login, demotion and logout.
- CI #76 was green before production proxy default was enforced. CI #77 exposed invalid-mode masking; CI #78 exposed a restored-login harness that bypassed the production proxy and a false-green assertion. Both are excluded from acceptance evidence. CI #79 passed signed-proxy restored login. CI #80 adds explicit catch/finally failure propagation and passes without assertion errors.
- PR #14 remains Draft, stacked on PR #13. No merge, production migration or deployment. Independent security review and owner approval remain required.


## SP-02K — final technical acceptance (2027-01-01)

**Verdict: ACCEPTED WITH CONDITIONS — isolated technical prototype only.**

- Code candidate: `416d15b3db0158309006468dc12ae076133f37f3`.
- Documentation/PR head before this closure record: `77c188d1bf81478167f574816a68fc0bd6aee106`.
- CI #80 / run 53012886408 on code candidate: SUCCESS.
- CI #81 / run 53013471288 on documentation head: SUCCESS.
- Both full runs: 68/68 tests across 8 files; npm audit 0; lint/typecheck/build PASS; HTTPS Chrome PASS; production proxy-required/no-direct-fallback matrix PASS; JSON body cap 16 KiB on session/access/owner PASS; DB-backed operator and retention CLI preflight PASS; retention preview/cleanup and audit preservation PASS; 12/12 restored tables; restored-cluster HTTPS MFA login, demotion and logout PASS.
- CI #73, #77 and #78 are excluded from acceptance evidence for the documented restore-role, invalid-proxy-config and false-green restore-harness defects. Their remediations are covered by CI #79/#80/#81.
- PR #14 remains Draft and stacked on #13. No merge, production migration, live credentials or deployment.

**External gate (does not block isolated engineering):** independent external security review of PR #6–14, including source/proxy trust boundary, key custody/rotation, database privileges, restore and operational controls. No independent external sign-off is currently recorded. The review must be completed before operational pilot/merge/release; implementation of isolated follow-up packages may continue.

**Other operational gates:** actual reverse-proxy/WAF deployment and external-client boundary test; owner-approved hosting/data region; secret/key custody and rotation runbook; encrypted off-site backup with approved RPO/RTO and restore drill; approved retention period and DBA provisioning. These are not claimed as completed by CI.


## SP-02L — trusted proxy boundary and key lifecycle (IN PROGRESS)

- Branch: `spike/sp-02l-trusted-proxy-key-rotation`, based on SP-02K closure commit `5249b974e3a712bd7b506e2e7417eaba0fd4b29b`.
- Draft PR will be stacked on SP-02K / PR #14.
- Goal: close the remaining code-level trust-boundary gap without claiming an actual perimeter deployment.
- External security review remains a separate release gate; this package is isolated and synthetic only.
- Acceptance criteria are defined in `docs/SP-02L.md`. No production, main or live credentials.


SP-02L implementation commit `06af5660249e8645101c3b65081d8bbd20532b80` adds the HTTPS proxy process, source pseudonym and signing-key overlap. Browser and restore harnesses are being moved behind that process; no SP-02L acceptance verdict yet.


SP-02L implementation status: `proxy/trusted-proxy.mjs`, CLI `proxy/server.mjs`, current/previous key verification, source pseudonym unit tests and separate proxy browser/restore harness integration have been added. CI #86 is the first validation run; no SP-02L acceptance verdict is made yet.


SP-02L CI #87 failed one unit assertion: the initial header deny-list regex matched the literal prefixes rather than all header names beginning with `x-hub-` and `x-forwarded-`. Corrected the expressions to match the complete prefixes. No security assertion was weakened; CI #87 is excluded. New full CI required.


SP-02L CI #88 integration review: parent browser harness keeps the Next upstream bound to 127.0.0.1:3444 while the restored-cluster child process also attempted to bind its HTTPS edge to 3444. The child edge/upstream have been moved to 3446/3447 and both harnesses now reject listen errors explicitly. CI #88 is not acceptance evidence; next full CI validates this port isolation.


- CI #89 / run 53016269326 on `6b6b248a6b7adbdbe1a788ab8e53a1082f910d97` — SUCCESS: 76/76 tests; npm audit 0; lint/typecheck/build; independent HTTPS proxy in browser and restored-login flows; spoofed header stripping/source pseudonym/edge Content-Length cap; 12/12 restore and fresh MFA login. Next iteration adds chunked-edge, wrong-Host and upstream-failure scenarios; SP-02L is not yet accepted.


## SP-02L — final technical acceptance (2027-01-01)

**Verdict: ACCEPTED WITH CONDITIONS — isolated reference proxy and synthetic boundary tests only.**

- Candidate: `c87bc14bf8e7d258d9b2239d6796a62526b48435`.
- CI #90 / run 53016827332 — SUCCESS: 77/77 tests across 10 files; npm audit 0; lint/typecheck/build; HTTPS Chrome through a separate proxy process; spoofed header stripping and HMAC source pseudonym; Content-Length/chunked edge body limits; wrong Host 421; upstream error 502; key overlap/retirement tests; operator/retention guards; 12/12 restore; fresh MFA login after restore.
- CI #87 excluded: header-prefix regex defect. CI #88 excluded: restore child port collision/timeout. Fixes are included and verified by #89/#90.
- PR #16 remains Draft, stacked on #14. No merge, production deployment, live credentials or owner release approval.

External security review, real public perimeter/WAF/DDoS controls, hosting/data region, secret custody, off-site encrypted backup/RPO/RTO and DBA-approved retention remain external/owner gates. They do not block isolated engineering.


## SP-02M — multiprocess quota correctness (IN PROGRESS)

- Branch: `spike/sp-02m-multiprocess-rate-limits`, based on SP-02L closure commit `96b89504097fae83282e3b20622303f0af3a03b7`.
- Scope: prove PostgreSQL-backed global/per-source request quotas remain atomic across independent Node worker processes and distinct client peer addresses.
- All tests use disposable PostgreSQL and the local synthetic HTTPS proxy. No production, main or live credentials.
- Acceptance criteria: `docs/SP-02M.md`.


SP-02M first implementation: six independent Node worker processes send HTTPS POST requests through the edge proxy from distinct loopback peer addresses. Worker processes receive no database URL, proxy signing/source keys, session/MFA keys or other application credentials. They exercise only the public HTTP boundary.


- CI #100 / run 53018367548 on `be9af04cb1e4b0557fc2e1653f90c051a0f1c13d` — SUCCESS: 77/77 tests, npm audit 0, lint/typecheck/build, six independent Node worker processes from six distinct loopback peers; 300 requests produce exact 180×401 and 120×429; PostgreSQL aggregate attempts/denied 300; source counters total 180; bounded global denial sample; restart worker remains rate-limited; restore 12/12 and fresh MFA login. Invalid-proxy quota accounting and missing-DB-config 503 are being added.


SP-02M CI #102: multiprocess quota (300 attempts, exact 180×401/120×429), invalid-proxy quota (70 attempts, 60×403/10×429), bounded denial samples and missing-DATABASE_URL 503 all passed. Restore MFA then correctly returned 429 because the restored snapshot inherited the deliberately exhausted login quota from the preceding invalid-proxy test. This is test-state coupling, not an auth failure. The harness now truncates only synthetic request/source minute-window counters after their assertions and before the independent restore/MFA scenario; denial/audit evidence is preserved. CI #102 is excluded; next full CI verifies isolation.


- CI #104 / run 53019354447 — SUCCESS: 77/77 tests; npm audit 0; lint/typecheck/build; 6 processes / 6 peers / 300 attempts / exact 180×401 and 120×429; invalid proxy assertions 70 attempts / 60×403 and 10×429; missing DATABASE_URL 503; 12/12 restore and fresh MFA login. CI #102 excluded: restored login inherited deliberately exhausted test quota; CI #104 clears only disposable request/source windows after asserting evidence and before restore.
- DB privilege failure is being added as a negative-path check before final SP-02M verdict.


## SP-02M — final technical acceptance (2027-01-01)

**Verdict: ACCEPTED WITH CONDITIONS — isolated synthetic multi-process quota verification only.**

- Current code candidate: `ace44aa6989f06b4a4636f879b3e4d2628290552`.
- CI #106 / run 53019875391 — SUCCESS: 77/77 tests across 10 files; npm audit 0; lint/typecheck/production build; HTTPS Chrome through independent edge proxy; six independent Node workers from six distinct loopback peer IPs; 300 owner-route attempts, exactly 180×401 and 120×429; global attempts=300/denied=300; source windows total 180 attempts with no source over 50; one global-limit denial sample; worker restart preserved counters and returned 429; invalid proxy assertions consumed the installation-wide login quota (60×403 followed by 10×429); missing DB configuration and DB permission failure both returned fail-closed 503; denial telemetry/retention and audit preservation; 12/12 restored tables; fresh restored-cluster HTTPS MFA login, demotion and logout.
- Worker processes receive no database URL, proxy signing/source key, session/MFA key or application credential.
- CI #100 was green for the six-process core. CI #102 exposed correct 429 on restore because the test snapshot retained an exhausted login minute; CI #104 was a green intermediate after test isolation. CI #106 is the full green current-head evidence including DB privilege failure. Earlier failures are not acceptance evidence.
- PR #18 remains Draft and stacked on PR #16. No merge, production traffic, live credentials or owner release approval.

### Remaining gates

This is synthetic concurrency verification, not production load/DDoS testing. Independent external security review, real public perimeter/WAF/DDoS controls, hosting/data region, key custody, encrypted off-site backup/RPO/RTO and DBA-approved retention remain separate release gates.
