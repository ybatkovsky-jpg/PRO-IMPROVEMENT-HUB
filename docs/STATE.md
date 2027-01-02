# Project State

**As of:** 2027-01-01  
**Status:** SP-03C in progress. Owner browser workflow through READY verified in CI #301. See latest entry below. Earlier entries record historical milestones.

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


## SP-03 — transactional workflow and audit (draft PR #15)
- Next isolated package after SP-02C–K. Scope and acceptance contract: `docs/SP-03-PLAN.md`.
- Initial commit is plan-only; no schema or runtime changes yet.
- Implementation will start with SP-03A schema/domain services, then SP-03B API/authorization, then SP-03C browser acceptance.
- Mandatory invariants: immutable original feedback, immutable approved requirement versions, atomic state transition + audit, idempotency, optimistic concurrency, dependency cycle prevention, reviewer/implementer separation, separate owner acceptance.
- All work remains on a dedicated branch with disposable PostgreSQL CI; no production/main/live integrations.


## SP-02C–K — VERA second-pass review checkpoint
- Internal focused security review recorded in `docs/SP-02C-J-STACK-REVIEW.md`. This is separate from the implementation pass, but is not an external penetration test or third-party certification.
- PR #6–14 remain Draft; a fresh GitHub check found no formal review submissions or inline review threads on the stack.
- SP-02J code candidate `513cfd7`: CI #67 / 53008422480 SUCCESS; docs head `e5dd5bc2b5ca61b71f7ab184beb3d0c2e1b8f18f`: CI #68 / 53008974844 SUCCESS.
- SP-02K code candidate `416d15b3db0158309006468dc12ae076133f37f3`: CI #80 / 53012886408 SUCCESS; docs head `77c188d1bf81478167f574816a68fc0bd6aee106`: CI #81 / 53013471288 SUCCESS.
- CI #80/#81: 68/68 tests, npm audit 0, lint/typecheck/build, HTTPS proxy-required and body-limit scenarios, operator/retention role preflight, retention/audit checks, 12/12 restore and restored HTTPS MFA login.
- Verdict: ACCEPTED WITH CONDITIONS for isolated prototype only. Operational pilot remains HOLD pending real reverse proxy, hosting/data residency, key/backup custody, approved retention and external security review.


## SP-03A — implementation candidate
- Migration `db/008-workflow.sql`: tenant-scoped feedback, requests, requirement versions/criteria/approvals, work items/dependencies, evidence/reviews/owner decisions, audit and idempotency.
- Typed lifecycle rules in `src/domain/workflow.ts`; transactional services in `src/domain/workflow-service.ts`.
- DB integration harness `scripts/workflow-db.mjs`; service integration tests `src/domain/workflow-service.integration.ts`.
- CI #91 failed at the DB fixture after all 26-table restore and restored MFA login passed; SQL used identifier quoting for the password fixture. Fixed in remediation PR #18; new full CI pending.
- No API or UI yet. SP-03B remains next after SP-03A is accepted.


- CI #98 / run 53018208847 on remediation HEAD `666e214`: lint/typecheck/unit/build PASS, HTTPS auth, 26/26 table restore and restored MFA PASS; workflow DB test failed because PostgreSQL correctly returned SQLSTATE 0A000 for TRUNCATE of parent table referenced by FK, but negative-test helper did not list that expected code. Exact-code assertion corrected in follow-up; CI #98 excluded. Full rerun required.


- CI #103 / run 53018914792 on `4f9f85b`: migration/restore 26/26 and restored MFA login passed; workflow DB test exposed `NEW.version` reference on approval row (no such field). Trigger now checks `NEW.requirement_version_id` against latest tenant-scoped version; DB test covers stale v1 rejection, v2 approval and non-owner rejection. CI #103 excluded; new full CI required.


- CI #103 / run 53018914792 on `4f9f85b`: after exact SQLSTATE 0A000 assertion fix, the DB workflow harness uncovered a real migration defect: approval trigger referenced nonexistent `NEW.version`. The trigger is corrected to join `NEW.requirement_version_id` and compare its version to the latest tenant-scoped version. Added DB test for stale v1 rejection, latest v2 approval (with its own acceptance criterion) and non-owner rejection. CI #103 excluded; full rerun required.


- CI #105 / run 53019726257 on `1e46f1d`: migration trigger fix and stale-version v1/v2 approval checks passed, as did restore 26/26 and MFA login. Workflow DB test then found malformed SQL fixture expressions `'a'.repeat(40)` / `'b'.repeat(40)` embedded as SQL text. Replaced with bound 40-character SHA parameters and review snapshots containing actual returned evidence IDs. CI #105 excluded; full rerun required.


- CI #107 / run 53020218483: approval trigger fix, stale v1 rejection, latest v2 approval, owner-only approval, 26-table restore and restored MFA login all passed. Workflow DB test then exposed `jsonb_array_length` receiving a scalar snapshot value from the driver parameter encoding. Test now constructs the evidence snapshot with PostgreSQL `jsonb_build_array(jsonb_build_object(...))` using the actual inserted evidence ID. CI #107 excluded; full rerun required.


- CI #109 / run 53020695063: all 26-table restore, restored MFA login, SP-03A PostgreSQL DB invariants and all 78 unit tests passed. The final explicit service-integration command found no test files because the filename `workflow-service.integration.ts` does not match Vitest's default `*.test.ts|*.spec.ts` discovery pattern. Added a dedicated `vitest.workflow.config.mts` that explicitly includes this integration file and changed the CI command to use it. CI #109 excluded; full rerun required.


- CI #110 / run 53021255168: test discovery is fixed; the dedicated workflow integration suite ran and found two real JSONB binding defects. The service passed JSON.stringify strings into postgres-js for `hub_feedback.source_metadata` and `hub_idempotency.response_body`, which the driver encoded as JSON scalar strings, violating object constraints. The same pattern existed for requirement arrays/objects, evidence limitations and review snapshots. All JSONB parameters now pass typed JS objects/arrays directly to postgres-js; the driver serializes them as JSON values. CI #110 excluded; full rerun required.


- CI #111 / run 53021857874: lint passed, TypeScript rejected direct JS object/array interpolation into postgres tagged templates (driver's type requires explicit JSON wrapper). The service now uses the typed `tx.json(value)` helper for all JSONB object/array parameters; this both satisfies TypeScript and forces JSON serialization rather than scalar-string encoding. Also removed an unused feedback ID local in the integration test. CI #111 excluded; full rerun required.


- CI #112 / run 53022112274: postgres-js `tx.json` wrapper was correct but its public type requires recursive `JSONValue`, while service inputs are typed as `unknown[]`/records. Added a strict JSON normalization helper: JSON.stringify validates serializability, JSON.parse produces a JSON-compatible value, then `tx.json` binds it. No JSONB constraints changed. CI #112 excluded; full rerun required.


## SP-03A remediation PR #19 — validated (2027-01-01)

**PR #19 verdict: ACCEPTED AS REMEDIATION CANDIDATE, pending integration into PR #17 and synchronized PR #17 CI.**

- Candidate: `6c316774fcccaaf781b4d4794a5967396625259a`.
- CI #113 / run 53022352192 — SUCCESS.
- npm audit: 0 vulnerabilities; lint, TypeScript, unit tests, production build: PASS.
- Unit suite: 78/78 across 10 files.
- Dedicated service integration suite: 2/2.
- PostgreSQL workflow invariants: PASS, including latest requirement version approval, stale-version rejection, owner-only approvals/decisions, independent reviewer, work evidence, dependency cycle/blocking guards, audit append-only, idempotency lifecycle.
- HTTPS browser flows and database fail-closed checks: PASS.
- Cross-cluster restore: 26/26 tables; restored-cluster HTTPS MFA login, demotion and logout: PASS.
- PR #19 remains Draft until remediation is synchronized into PR #17. No merge to main, production migration or deployment.


## SP-03A — final technical acceptance (2027-01-01)

**Verdict: ACCEPTED WITH CONDITIONS — schema/domain service layer in isolated prototype only.**

- Synchronized PR #17 head: 8ff8fd0aea42048d9b6d764b4549ec43e8d66fe3.
- PR #19 remediation was fast-forwarded into PR #17's feature branch; PR #19 is closed as incorporated. No merge to main occurred.
- CI #113 / run 53022352192 on remediation candidate and CI #114 / run 53022864700 on synchronized PR #17 head — SUCCESS.
- npm audit: 0 vulnerabilities; lint, TypeScript, unit tests and production build: PASS.
- Unit suite: 78/78 across 10 files; dedicated service integration suite: 2/2.
- PostgreSQL workflow invariants PASS: tenant-scoped foreign keys, immutable feedback and requirement versions, latest-version-only owner approval, stale-version rejection, independent reviewer, work evidence, dependency-cycle and blocking gates, lifecycle transitions, atomic audit and idempotency.
- HTTPS Chrome and database fail-closed checks PASS.
- Cross-cluster restore: 26/26 tables; restored-cluster HTTPS MFA login, demotion and logout PASS.
- PR #17 remains Draft; no main merge, production migration, live credentials or deployment. Independent external security review and owner operational gates remain release gates.

### Next package: SP-03B

API and authorization layer, separate branch/Draft PR. No endpoint may bypass verified session principal, authorize() and tenant/product-scoped DB access. See the new docs/SP-03B.md acceptance contract.


## SP-03A final test correction — pending exact-HEAD CI (2027-01-01)

PR #20 was inspected file-by-file. Its only non-duplicate change was the append-only TRUNCATE test correction. The previous probe targeted `hub_feedback`; PostgreSQL rejected it first because dependent foreign keys exist (SQLSTATE 0A000), so the append-only trigger was not exercised. Ported the correction to the unreferenced `hub_feedback_annotation` table in PR #17 at the new candidate head. PR #20 is closed as superseded, not merged; all other remediation is already present via PR #19.

CI #114 / run 53022864700 passed on the preceding PR #17 head `8ff8fd0` (78/78 unit tests, service integration 2/2, audit/lint/typecheck/build, PostgreSQL workflow invariants, HTTPS browser/DB fail-closed, 26/26 restore and MFA). That run predates this final test correction. The earlier unconditional SP-03A acceptance statement is therefore superseded: acceptance remains conditional on a full green CI on the corrected exact HEAD and parent-stack synchronization.


## SP-03A current checkpoint — 2027-01-01 05:20 local

- Live GitHub refs rechecked. PR #17 head is `e8a0c3516b97981416132aad472c10e5fe378cfe` on `spike/sp-03a-workflow-core`; it is a two-parent synchronization commit whose first parent is prior SP-03A head `6275290fec024ecb576066e905891ace94d0fd5c` and second parent is PR #15 head `fe4807ff6e4332fd9d55bc87e70c3634e92e905e`. Its tree retains the SP-03A candidate and resolves the parent-only README/status conflicts in favour of the newer SP-03A tree.
- PR #20 is CLOSED, not merged. Its sole unique code correction (`TRUNCATE hub_feedback_annotation`) is present in `scripts/workflow-db.mjs` on PR #17. The PR #20 documentation/fixture context is superseded by PR #19 and current PR #17 records.
- PR #19 is MERGED into the SP-03A feature branch only; not into main.
- CI #114 / run `53022864700` is SUCCESS only for prior head `8ff8fd0aea42048d9b6d764b4549ec43e8d66fe3`; it predates the append-only correction and is not evidence for current HEAD. GitHub API currently returns no workflow run for synchronized HEAD `e8a0c3516b97981416132aad472c10e5fe378cfe`; combined status has no checks. Exact-HEAD CI is therefore OPEN, not passed.
- PR #17 still reports `mergeable=false` after synchronization; do not treat stack as clean until GitHub recalculates and reports mergeable, and inspect any conflict if it remains false.
- SP-03A verdict: NOT ACCEPTED / HOLD pending exact-HEAD full CI and mergeability confirmation. Earlier unconditional acceptance text above is superseded by this checkpoint and the final-append-only gate below.
- No SP-03B implementation starts until SP-03A exit criteria pass. No main changes, merge, production migration, deployment, live credentials or pilot. External security review and owner operational gates remain OPEN.


## SP-03A technical acceptance — exact candidate 2027-01-01

**Verdict: ACCEPTED WITH CONDITIONS — schema/domain-service layer for isolated synthetic prototype only.**

- Exact candidate SHA: `aab650ef3e96447ded5cd0e6a145aa831436b4d7` (PR #17).
- CI #121 / run `53024284875` — SUCCESS on that exact SHA.
- Dependency audit, lint, TypeScript, unit tests and production build: PASS.
- Unit tests: 78/78 across 10 files.
- PostgreSQL workflow harness: `SP-03A PostgreSQL workflow invariants PASS`.
- Dedicated service integration: 2/2 passed.
- HTTPS Chrome: proxy-required/no-direct-fallback, restricted DB role/readiness, bootstrap/recovery, 16 KiB POST limits, operator/retention preflight, membership/history guards, role grant/revocation, session revocation, MFA rotation/rollback, scoped history and retention/audit preservation all emitted PASS markers.
- Restore: 26/26 tables emitted `Restore <table> PASS`; restored-cluster HTTPS MFA login, demotion and logout emitted PASS.
- PR #15 CI #119 / run `53024215585` FAILED after the 26-table restore and restored MFA flow due to an older `scripts/workflow-db.mjs` fixture that quoted the literal `fixture` as an SQL identifier. This was a real test-harness defect, not a product invariant failure. The parent branch was updated with the stronger corrected SP-03A DB harness from PR #17; CI #122 / run `53024796700` is validating the corrected parent HEAD `550d7da3fd3fc23725ebf69f2b83d9f6e1034724`.
- SP-03A acceptance is limited to schema/domain services. API/auth routes and browser workflow UI are not accepted by this package.
- External security review, approved operational policies, production DB grants/migration review and owner release decision remain separate OPEN gates. No main merge, production migration, deployment, live credentials or pilot.

This acceptance applies to exact candidate `aab650e` and CI #121. The stacked branch is being synchronized with the corrected parent; a full CI on the resulting exact child HEAD is mandatory before SP-03B implementation continues.


## SP-03A exact synchronized-stack acceptance — 2027-01-01

**Verdict: ACCEPTED WITH CONDITIONS — schema/domain-service layer for isolated synthetic prototype only.**

- Parent PR #15 exact HEAD `21f74a669d5916de0fc85daf462a062dd2d62cc1`; CI #125 / run `53025193677` — SUCCESS. 76/76 unit tests on parent branch; dependency audit (0 vulnerabilities), lint, typecheck, production build, HTTPS Chrome/security checks, workflow DB invariants, 26/26 restore tables and restored-cluster MFA login/demotion/logout PASS.
- Child PR #17 exact synchronized HEAD `ceb6456651a7b2c89113238b8af37989fb972aec`; CI #126 / run `53025503299` — SUCCESS on exact SHA. Full stack: dependency audit (0 vulnerabilities), lint, TypeScript, unit tests 78/78 across 10 files, production build, dedicated service integration 2/2, PostgreSQL workflow invariants, HTTPS Chrome/security matrix, all 26 restore tables and restored-cluster MFA login/demotion/logout PASS.
- CI #121 / run `53024284875` on candidate `aab650e` and CI #124 / run `53024965908` on pre-final-sync candidate `d5a99fc` also passed. CI #126 is the current exact-head evidence and supersedes the earlier candidate-only checkpoint.
- Parent historical failures retained: CI #119 exposed a quoted SQL fixture literal; CI #122 exposed an old approval trigger referencing nonexistent `NEW.version`. Both were fixed by porting the bound-parameter fixture and `requirement_version_id`/latest-version guard from SP-03A. No guard or assertion was weakened.
- PR #17 is 33 commits ahead / 0 behind PR #15; both report `mergeable=true`. PR #19 remediation and PR #20's unique append-only TRUNCATE probe correction are incorporated in PR #17's feature branch only. PR #19 is incorporated; PR #20 is closed as superseded.
- Acceptance scope is limited to SP-03A schema/domain services. API/auth endpoints and browser workflow UI are not accepted by SP-03A.
- External security review, approved operational policies, production DB grants/migration review and owner release decision remain OPEN. No main merge, production migration, deployment, live credentials or pilot.


## SP-03B — synchronized with accepted SP-03A — 2027-01-01

- Branch: `spike/sp-03b-api-authorization`; Draft PR #21.
- Synchronized to SP-03A accepted-with-conditions candidate `ceb6456651a7b2c89113238b8af37989fb972aec` (CI #126 / run `53025503299` SUCCESS); branch also contains the subsequent documentation-only acceptance record commit.
- Implemented first vertical slice: shared API authentication/error helpers and GET/POST `/api/v1/feedback?productId=...`.
- Principal is resolved only from the HttpOnly MFA session cookie via LocalSessions. Actor and organization are server-derived; product lookup is organization-scoped before authorize().
- POST enforces same-origin JSON, 16 KiB body limit, strict key allowlist, source/metadata validation and server-side tenant scope. Browser harness covers create/list, unauthenticated 401, cross-tenant product 404 and forged scope 400.
- Previous CI #115 / run `53023654975` SUCCESS on older candidate `c7586b2`; subsequent PR #21 documentation/test-fixture changes mean it is historical, not current-head acceptance. Full CI is required on the synchronized branch head.
- Remaining SP-03B route families and role/tenant/idempotency/atomic-audit tests remain OPEN. No API family is accepted based only on the feedback slice.


## SP-03B CI #128 — failure and fixture correction — 2027-01-01

- Exact PR #21 HEAD `155723f0b5758e10e019da27cd6e41cf9a76e8ba`; CI #128 / run `53026352787` — FAILURE in the combined HTTPS browser/database step. Dependency audit, lint, typecheck, unit tests and production build passed. Feedback API markers passed: owner create/list, unauthenticated 401, cross-tenant product 404, forged-scope 400 and audit path.
- Failure: `scripts/access-browser.mjs:295` expected 4 exported operator history events; actual DB count was 3. The second synthetic organization bootstrap does not emit an operator event, so the fixture expectation was wrong.
- Correction: compare exported operator history rows to the actual scoped `hub_operator_event` count and assert the known scenario total 3. No security assertion or permission check was relaxed. Full CI rerun required on the corrected exact HEAD.


## SP-03B CI #130 — quota route schema correction — 2027-01-01

- Exact PR #21 HEAD `dc43dd9307f03e429b4975c255fc7c4f6b76d563`; CI #130 / run `53026746570` — FAILURE in the HTTPS browser step. Audit/lint/typecheck/unit/build passed. First feedback POST returned 503 because `guarded("feedback")` correctly attempted to increment `hub_request_window`, but the DB route CHECK still allowed only `login/access/owner`.
- Root cause: schema allowlists in migrations 005/007 did not include the new `feedback` quota route. The fail-closed middleware was correct; do not bypass or weaken it.
- Added `db/009-feedback-api-quotas.sql` extending CHECK constraints on `hub_request_window`, `hub_source_window` and `hub_denial` to include `feedback`, without changing quota limits, counters or retention behavior. Browser harness now applies migration 009 and tests missing trusted-proxy assertion denial (403).
- Full CI on the corrected exact HEAD is required before SP-03B slice acceptance.


## SP-03B CI #130 — quota route schema correction — 2027-01-01

- Exact PR #21 HEAD `dc43dd9307f03e429b4975c255fc7c4f6b76d563`; CI #130 / run `53026746570` — FAILURE in the HTTPS browser step. Audit/lint/typecheck/unit/build passed. First feedback POST returned 503 because `guarded("feedback")` correctly attempted to increment `hub_request_window`, but the DB route CHECK still allowed only `login/access/owner`.
- Root cause: schema allowlists in migrations 005/007 did not include the new `feedback` quota route. The fail-closed middleware was correct; do not bypass or weaken it.
- Added canonical migration `db/009-feedback-rate-limit.sql` extending CHECK constraints on `hub_request_window`, `hub_source_window` and `hub_denial` to include `feedback`, without changing quota limits, counters or retention behavior. The browser harness applies migration 009, maps the versioned URL path to the signed proxy route, verifies invalid HMAC denial and global/source counters. Unit tests prove missing production proxy key fails closed.
- CI #130 is excluded; full CI on the corrected exact HEAD is required before SP-03B slice acceptance.


## SP-03B feedback vertical slice — technical acceptance — 2027-01-01

**Verdict: ACCEPTED WITH CONDITIONS — feedback GET/POST slice only, isolated synthetic prototype.**

- Exact PR #21 candidate HEAD: `05b7fde3eaee46f664bc59d254302940be146d7b`.
- CI #135 / run `53027881162` — SUCCESS on that exact SHA.
- Dependency audit: 0 vulnerabilities; lint, TypeScript, unit tests and production build PASS.
- Unit suite: 85/85 tests across 12 files, including production proxy-required configuration tests.
- HTTPS browser markers PASS: bootstrap/recovery, feedback create/list, session-derived auth, unauthenticated 401, cross-tenant product 404, forged-scope 400, invalid HMAC 403, missing production proxy key 503, global/source quota counters, 16 KiB body limits, operator/retention preflight, membership/history guards, role grant/revoke, session revocation, MFA rotation/rollback, scoped history, retention and audit preservation.
- PostgreSQL workflow invariants PASS; service integration suite 2/2 PASS.
- Restore: all 26 tables PASS; restored-cluster HTTPS MFA login, demotion and logout PASS.
- Migration `db/009-feedback-rate-limit.sql` extends only the feedback route allowlists for existing bounded quota/denial tables; limits and retention semantics are unchanged.
- This acceptance covers only feedback GET/POST and shared API security helpers. Annotation/link, requests, requirements, work items, dependencies, evidence, reviews, owner decisions and audit API families remain OPEN. Idempotency must be wired into each mutation and tested at API level before those endpoints are accepted.
- PR #21 remains Draft and mergeable. No main merge, production migration, deployment, live credentials or pilot. Independent security review and owner operational gates remain OPEN.


## SP-03B idempotency implementation — current candidate — 2027-01-01

- Fixed `executeIdempotent`: the existing-row query now selects `id` and `expires_at`; expired keys are deleted under the existing advisory lock and only then can a new payload execute. The database guard continues to forbid mutation/deletion of unexpired keys.
- Added PostgreSQL integration test for expired-key reclamation, changed payload execution and one-time execution.
- Feedback POST now requires `Idempotency-Key` (16–128 safe characters), persists response with the feedback/audit transaction, replays identical payloads and returns 409 for a different payload under the same key.
- Browser tests verify same response/item ID on replay, 409 conflict, one feedback row, exactly one `feedback.create` audit event and correct global/source quota counters.
- New full CI on the current exact HEAD is required. The previously accepted feedback slice CI #135 remains historical evidence for the pre-idempotency candidate only; this new work is not accepted yet.


## SP-03B idempotency least-privilege correction — 2027-01-01

- `executeIdempotent` uses a transaction-scoped advisory lock to serialize the idempotency tuple. Removed unnecessary `FOR UPDATE` from the row lookup because `hub_ci_web` intentionally has no UPDATE privilege on `hub_idempotency`; this preserves least privilege and does not weaken concurrency protection.
- Unique constraint remains the final race guard. Expired-key deletion remains restricted by the DB trigger. Browser harness explicitly asserts `has_table_privilege('hub_ci_web','hub_idempotency','UPDATE') = false` and then exercises idempotent API create/replay/conflict through the restricted runtime role.
- Full CI on the corrected exact HEAD is required.


## SP-03B CI #139 — idempotent feedback transaction correction — 2027-01-01

- Exact PR #21 HEAD `ee6b1be478b3bf293559404da570aff4fd1a4008`; CI #139 / run `53029023860` — FAILURE at first feedback POST (HTTP 503). Audit/lint/typecheck/unit/build passed. The idempotency helper used an outer transaction and called `createFeedback`, which opened a nested transaction.
- Refactored to expose `createFeedbackInTransaction(tx, input)`. The ordinary service wrapper retains its own transaction; the idempotent API passes its transaction directly, keeping feedback row, audit and idempotency response atomic without nested transaction boundaries.
- Typed WorkflowError responses map to 409; unexpected failures remain generic 503. CI-only diagnostics emit sanitized error metadata, not request payloads/secrets. Full CI on the corrected exact HEAD is required.


## SP-03B feedback API idempotency — verified candidate — 2027-01-01

**Verdict: ACCEPTED WITH CONDITIONS — feedback create/list plus idempotency boundary only, isolated synthetic prototype.**

- Exact PR #21 candidate HEAD: `6d4f17ad4f2aa6513e4eeccdafb7d8045a730fdd`.
- CI #140 / run `53029504099` — SUCCESS on exact SHA.
- Dependency audit: 0 vulnerabilities; lint, TypeScript, unit tests and production build PASS.
- Unit suite: 85/85 across 12 files.
- PostgreSQL service integration suite: 3/3 PASS, including expired idempotency key reclamation and one-time execution.
- HTTPS browser/security matrix PASS: feedback create/list; identical-key replay returns same item; changed payload with same key returns 409; one feedback row and one `feedback.create` audit event; missing production proxy key 503; invalid HMAC 403; global/source quota accounting; tenant scope/validation; 16 KiB limits; existing auth, MFA, operator and retention checks.
- `hub_ci_web` has no UPDATE privilege on `hub_idempotency`. `executeIdempotent` uses transaction-scoped advisory lock, unique constraint and DB-protected expired-key deletion; no `SELECT FOR UPDATE`.
- Restore: 26/26 tables PASS; restored-cluster HTTPS MFA login, demotion and logout PASS. PostgreSQL workflow invariants PASS.
- This acceptance covers only feedback GET/POST and idempotency helper usage in feedback creation. Concurrent API duplicate submission, annotations/links, requests, requirements, work items, dependencies, evidence, reviews, owner decisions and audit read APIs remain OPEN.
- PR #21 remains Draft/mergeable. No main merge, production migration, deployment, live credentials or pilot. Independent security review and owner operational gates remain OPEN.


## SP-03B concurrent idempotency test — current candidate — 2027-01-01

Added a concurrent duplicate-submission browser scenario: two simultaneous feedback POSTs with the same actor/org/operation/key/payload must both return 201 with the same item ID; exactly one feedback row, one audit event and one idempotency row are persisted for that key. This verifies cross-connection serialization by PostgreSQL advisory lock. Current exact-head CI is required; no acceptance until green.


## SP-03B CI #144 — concurrent idempotency fixture correction — 2027-01-01

- Exact PR #21 HEAD `cde16dd9ab0ebffc114660bc5e96c3334a30d6b6`; CI #144 / run `53030363921` — FAILURE after concurrent duplicate POSTs had returned 201 with the same resource ID, and the harness had verified two feedback rows and two audit events.
- Failure was `ReferenceError: ownerId is not defined` in the final idempotency-row count assertion. The browser fixture now resolves the owner account ID from `hub_membership` for the synthetic organization before issuing the idempotency assertions.
- No application code or security check changed; the missing fixture reference is corrected and the same count assertion remains. Full CI on corrected exact HEAD required.


## SP-03B concurrent idempotency — verified — 2027-01-01

**ACCEPTED WITH CONDITIONS — feedback create/list/idempotency, including concurrent duplicate submissions, for isolated synthetic prototype.**

- Exact PR #21 candidate HEAD: `c4ba465edbc45586bc899f670e7211001dae8aa6`.
- CI #146 / run `53030771141` — SUCCESS on exact SHA.
- Dependency audit: 0; lint/typecheck/build PASS; unit suite 85/85 across 12 files; PostgreSQL service integration 3/3.
- Concurrent browser marker: `SP-03B concurrent idempotent feedback submission PASS`. Two simultaneous POSTs with same actor/org/operation/key/payload both returned 201 with same resource ID. Exactly one feedback row, one `feedback.create` audit event and one idempotency record persisted for the concurrent key.
- Sequential replay, changed-payload conflict 409, expired-key reclamation, no UPDATE privilege on `hub_idempotency`, missing proxy key 503, invalid HMAC 403, quota counters and tenant scope PASS.
- HTTPS browser/security matrix, PostgreSQL workflow invariants, 26/26 restore and restored MFA login/demotion/logout PASS.
- CI #144's missing `ownerId` was a test-fixture error; corrected by resolving the synthetic owner membership. CI #146 verifies the unchanged assertions. CI #144 remains historical failure.
- Scope remains limited to feedback GET/POST and idempotency. Annotation/link, requests, requirements, work items, dependencies, evidence, reviews, owner decisions and audit read APIs remain OPEN.
- PR #21 remains Draft. No main merge, production migration, deployment, live credentials or pilot; independent security review and owner operational gates remain OPEN.


## SP-03B request and requirement API — current candidate — 2027-01-01

- Implemented `/api/v1/requests` GET/POST and `/api/v1/requests/[requestId]` GET.
- Implemented `/api/v1/requests/[requestId]/requirements` GET/POST and `/api/v1/requests/[requestId]/requirements/[versionId]/approve` POST.
- Mutations use required Idempotency-Key and the shared transaction-scoped executeIdempotent helper; transaction-scoped domain functions preserve atomic audit writes. Owner approval is checked both in API authorization and DB/domain service.
- Migration `db/010-requests-api-rate-limit.sql` adds the `requests` label to existing request/source/denial quota constraints. No quota thresholds or retention behavior changed.
- Browser tests cover create/list/detail, replay, changed-payload 409, requirement version/criteria, owner approval, audit counts and exact global/source quota counters. Current exact-head CI is required; this package is not accepted yet.


## SP-03B request and requirements APIs — exact-head acceptance — 2027-01-01

**Verdict: ACCEPTED WITH CONDITIONS — feedback, request collection/detail, immutable requirement version list/create and owner approval APIs only. Overall SP-03B remains IN PROGRESS.**

- Exact implementation HEAD: `02cd1a1f04835afd7becd8b6859cfbf1488ea3f1`.
- PR #21 CI #160 / run `53033053059` — SUCCESS on exact SHA.
- Dependency audit: 0 vulnerabilities; lint, TypeScript, unit tests and production build PASS. Unit suite 85/85 across 12 files. PostgreSQL domain-service integration 3/3.
- HTTPS markers PASS: bootstrap/recovery; feedback create/list, same-key replay, changed-payload conflict, concurrent idempotent feedback submission, auth/scope/validation/audit, proxy fail-closed and quota counters; request create/replay/conflict/list/detail; requirement version create/replay/list/criteria readback; owner approval and approval replay; one request row/audit event, one requirement version/audit event, one approval/audit row; no cross-tenant access or forged scope; 16 KiB body limits.
- PostgreSQL restore: all 26 tables PASS; restored-cluster HTTPS MFA login, demotion and logout PASS; SP-03A PostgreSQL workflow invariants PASS.
- CI #155/#157/#158 failures retained as history: callback envelopes were corrected to match `executeIdempotent` result type; validated requirement fields are now narrowed into local variables before use. No assertions or guards were weakened. No additional DB grants were added to immutable requirement tables.
- Accepted scope: feedback GET/POST; request GET/POST collection and GET detail; requirement GET/POST immutable versions; owner-only exact-version approval. Remaining SP-03B APIs are OPEN: feedback annotations/links, request transitions, work-item creation/transitions, dependencies, evidence, independent reviews, owner decisions, audit read APIs, complete role matrix and concurrent/rollback/tenant-negative coverage.
- PR #21 remains Draft and mergeable. No main merge, production migration/deployment, live credentials or pilot. External security review and owner operational gates remain OPEN.


## SP-03B feedback annotations and request links — current candidate — 2027-01-01

- Added scoped feedback detail GET with annotations and linked request summary.
- Added append-only feedback annotation POST, authorized by `feedback:annotate`.
- Added feedback/request link POST, authorized by `request:draft`; request is looked up in the same org/product before mutation and DB composite FKs remain in force.
- Both commands require Idempotency-Key and use transaction-scoped service helpers; append-only data and audit events are atomic.
- Browser tests cover same-key replay, detail readback, and exactly one annotation/link/audit record. Current exact-head CI required; not yet accepted.


## SP-03B feedback annotations and request links — verified candidate — 2027-01-01

**Verdict: ACCEPTED WITH CONDITIONS — feedback detail, append-only annotation and feedback/request link APIs in isolated synthetic prototype only.**

- Exact PR #21 candidate HEAD: `93deb809e5cc07b3f25d06ea22790643ad69ad26`.
- CI #165 / run `53033971030` — SUCCESS on exact SHA.
- Dependency audit 0; lint/typecheck/production build PASS; unit suite 85/85 across 12 files; PostgreSQL service integration 3/3.
- Browser marker `SP-03B feedback annotations, request links and detail API PASS`.
- Feedback detail GET returns only org/product-scoped feedback, annotations and linked requests.
- Annotation POST requires `feedback:annotate`; link POST requires `request:draft`, validates the target request in the same org/product and retains composite DB FKs.
- Both commands require Idempotency-Key; same-key replay returns the same resource. Exactly one annotation row, one link row, and one audit event for each command were verified.
- Feedback concurrent idempotency, request/requirements APIs, owner approval, proxy fail-closed, quota, tenant scope, PostgreSQL workflow invariants, 26/26 restore and restored MFA login/demotion/logout PASS.
- Remaining SP-03B APIs OPEN: request lifecycle transitions, work items, dependencies, evidence, independent reviews, owner decisions and audit read APIs. Full SP-03B is not accepted.
- PR #21 remains Draft. No main merge, production migration, deployment, live credentials or pilot. External security review and owner operational gates remain OPEN.


## SP-03B request lifecycle transitions — current candidate — 2027-01-01

- Added POST `/api/v1/requests/[requestId]/transition`; all state changes are named commands, not arbitrary PATCH.
- Requires positive expectedVersion, valid RequestStatus, non-empty reason and Idempotency-Key.
- Uses transaction-scoped service command with state-machine validation, optimistic concurrency and atomic audit append.
- Owner-only status targets (APPROVED, REJECTED, OWNER_ACCEPTANCE, ACCEPTED, CLOSED) require `request:approve`; analyst/owner legal workflow transitions require `request:draft`.
- Browser tests cover five legal transitions, same-key replay, stale-version 409 and no extra audit on rejected stale write. Exact quota expectations updated. Current exact-head CI required; not yet accepted.


## SP-03B request lifecycle transition — exact-head acceptance — 2027-01-01

**Verdict: ACCEPTED WITH CONDITIONS — feedback, request collection/detail, immutable requirement version/owner approval and request lifecycle transition API slice. SP-03B remains IN PROGRESS.**

- Implementation SHA tested: `d8d531ea1f28d279a4877e1ee2f89ae9e944fffe`.
- PR #21 CI run `53035048482` (CI #174) — **SUCCESS** on that exact SHA; all workflow steps completed successfully.
- Dependency audit: 0 vulnerabilities; lint, TypeScript, unit tests (85/85 across 12 files), production build PASS.
- HTTPS browser markers: bootstrap/recovery; feedback mutation fail-closed without proxy key; global/source quota and invalid-proxy denial; concurrent idempotent feedback; feedback auth/scope/validation/audit; feedback annotations/request links/detail; request/requirements API, owner approval and idempotency; 5 legal request transitions DRAFT→TRIAGE→ANALYSIS→READY_FOR_SPECIFICATION→OWNER_REVIEW→APPROVED; same-key transition replay; stale expectedVersion returns 409 and does not append another audit; JSON body byte limits.
- PostgreSQL: restricted-role readiness; membership/history guards; owner revocation/audit/demotion; MFA rotation and wrong-key rollback; scoped history and denial counts; retention cleanup and audit preservation; all 26 tables restored; restored-cluster HTTPS MFA login/demotion/logout; SP-03A PostgreSQL workflow invariants PASS; domain integration tests 3/3.
- Expected database guard rejections (invalid request transition, append-only evidence/history, owner-only, dependency cycle/incomplete dependency, independent reviewer, idempotency retention) are intentional negative tests; no unexpected CI errors.
- Acceptance is limited to tested API slice and synthetic isolated environment. Work-item lifecycle, request decision/evidence/review/audit read APIs and full role/concurrency/rollback matrix remain OPEN. PR #21 remains Draft; no main merge, production migration/deployment, live credentials or pilot. External security review and owner operational gates remain OPEN.

## SP-03B.3 work-item API — exact-head acceptance — 2027-01-01

**Verdict: ACCEPTED WITH CONDITIONS — scoped work-item create/list and READY/IN_PROGRESS transition API slice. SP-03B remains IN PROGRESS.**

- Implementation SHA tested: `c32f133e491e32fb21848d474609d8f80468d239` (PR #24, branch `spike/sp-03b-work-item-api`), based on accepted parent SHA `e8e2558a586942a9794c3cfb32c87397a5abfdbd`.
- CI #181 / run `53035735890` — **SUCCESS** on the exact implementation SHA; verify job and all workflow steps completed successfully.
- Dependency audit: 0 vulnerabilities; lint, TypeScript, unit tests (85/85 across 12 files), production build PASS.
- HTTPS browser markers: request lifecycle reaches APPROVED before work-item creation; work-item create/list/replay/conflict; READY and IN_PROGRESS transitions; transition replay; stale expectedVersion 409; exact final status/version and one-create/two-transition audit events; expected dedicated workItems quota attempts=7/denied=2. Marker: `SP-03B work-item create/list/replay/conflict, guarded transitions, stale version and atomic audit PASS`.
- Additional HTTPS markers: feedback mutation fail-closed without proxy key; global/source quota and invalid-proxy denial; concurrent idempotent feedback; feedback auth/scope/validation/audit; feedback annotations/request links/detail; request/requirements API and owner approval; request lifecycle transitions; body byte limits; operator/retention preflight; membership/history guards; owner revocation/audit/demotion; logout; MFA rotation and wrong-key rollback; scoped history and access denial counts; bounded retention cleanup and audit preservation.
- PostgreSQL restore: all 26 tables PASS, including work item, dependency, evidence, review and owner-decision tables; restored-cluster HTTPS MFA login/demotion/logout PASS; SP-03A PostgreSQL workflow invariants PASS; workflow integration tests 3/3.
- Historical failures/cancellations remain in CI history; no checks, assertions, quotas, authorization rules or DB guards were weakened to obtain this result.
- Acceptance is limited to tested create/list/replay/conflict and READY/IN_PROGRESS transition slice. Dependency API/management, evidence submission/read, independent review API, owner decision API, audit read APIs, full role matrix and broader concurrency/rollback/tenant-negative coverage remain OPEN. DONE must remain guarded by accepted independent review and cannot be self-reviewed.
- PR #24 remains Draft and mergeable. No main merge, production migration/deployment, live credentials or pilot. External security review and owner operational gates remain OPEN.


## SP-03B.3 work-item API — exact-head acceptance — 2027-01-01

**Verdict: ACCEPTED WITH CONDITIONS — work-item list/create and expected-version transition slice only, isolated synthetic prototype. Overall SP-03B remains IN PROGRESS.**

- Exact CI-tested implementation HEAD: `c32f133e491e32fb21848d474609d8f80468d239`.
- Draft PR #24 CI #181 / run `53035735890` — SUCCESS on exact SHA.
- Dependency audit: 0 vulnerabilities; lint, TypeScript, unit tests and production build PASS. Unit suite 85/85 across 12 files. PostgreSQL domain-service integration 3/3.
- HTTPS browser markers PASS: request lifecycle reaches APPROVED; work-item create 201, same-key replay 201 returns same ID, changed-payload conflict 409, scoped list 200; TODO→READY and READY→IN_PROGRESS transitions; transition replay; stale expectedVersion 409; final row status IN_PROGRESS/version 3; exactly one create audit and two transition audit events; workItems quota 7 attempts/2 denials; nested signed-proxy route maps to dedicated workItems quota.
- All 26 restore tables PASS; restored-cluster HTTPS MFA login, demotion and logout PASS; SP-03A PostgreSQL workflow invariants PASS. Existing feedback annotations/links, request/requirements APIs and security markers also pass on this stack.
- CI #178 / run `53035414552` exposed a genuine precondition in the synthetic scenario: work-item creation correctly failed closed while the request was still DRAFT. The browser test now drives the owner-authorized lifecycle DRAFT→TRIAGE→ANALYSIS→READY_FOR_SPECIFICATION→OWNER_REVIEW→APPROVED before creating work. No DB trigger, approval guard or API authorization was relaxed.
- Acceptance scope limited to work-item list/create and READY/IN_PROGRESS transitions. Assigned-implementer negative/positive matrix, dependency APIs, evidence recording, independent review, DONE gate and owner decision APIs remain OPEN.
- PR #24 remains Draft and mergeable. No main merge, production migration/deployment, live credentials or pilot. External security review and owner operational gates remain OPEN.


## SP-03B.4 — dependency and evidence APIs — IN PROGRESS — 2027-01-01

- Draft PR #25, branch spike/sp-03b-dependency-evidence-api, stacked on PR #24 work-item API acceptance.
- Scope: scoped dependency list/create with cycle/tenant guards; append-only evidence list/record with provenance, hash and artifact metadata.
- Dependency mutation owner-only; evidence mutation uses work-item assignment/role authorization. Both idempotent and atomic with audit.
- No dependency delete/update or evidence mutation/delete. Independent review, DONE gate and owner decision remain follow-on acceptance.


## SP-03B.4 dependency and evidence APIs — exact-head acceptance — 2027-01-01

**Verdict: ACCEPTED WITH CONDITIONS — work-item dependency list/create and append-only evidence list/record only, isolated synthetic prototype. Overall SP-03B remains IN PROGRESS.**

- Exact CI-tested implementation HEAD: `9f890bbec86582d8ca1b665a60bbb1d25d70e57b`.
- Draft PR #25 CI #200 / run `53037242500` — SUCCESS on exact SHA.
- Dependency audit: 0 vulnerabilities; lint, TypeScript, unit tests and production build PASS. Unit suite 85/85 across 12 files. PostgreSQL domain-service integration 3/3.
- HTTPS markers PASS: dependency create/replay/changed-payload conflict/list; self-dependency denial; reverse-cycle denial by DB trigger (SQLSTATE 23514 mapped to 409); exactly one dependency row and one audit event; evidence create/replay/conflict/list; provenance validation for machine-verified evidence; exactly one evidence row and one audit event; final workItems quota 16 attempts/6 denials. Existing feedback, request, requirements and work-item lifecycle markers also pass.
- All 26 restore tables PASS; restored-cluster HTTPS MFA login, demotion and logout PASS; SP-03A PostgreSQL workflow invariants PASS.
- CI #191 lint failure (transaction helper closure and unused import) and CI #197 typecheck failure (missing UUID import and optional evidence string nullability) are retained as history and corrected. No test, trigger, role guard or DB grant was weakened.
- Acceptance scope limited to dependency list/create and evidence list/record. Assigned implementer/reviewer role matrix, independent review API, review-before-DONE end-to-end, owner decision API and audit read APIs remain OPEN.
- PR #25 remains Draft and mergeable. No main merge, production migration/deployment, live credentials or pilot. External security review and owner operational gates remain OPEN.

## SP-03B.4 dependency/evidence hardening — exact-head acceptance — 2027-01-01

**ACCEPTED WITH CONDITIONS — dependency list/create and append-only evidence list/record, including same-request dependency scope.** This supersedes the earlier limited candidate at `9f890bbec86582d8ca1b665a60bbb1d25d70e57b` without rewriting its history.

- Exact PR HEAD: `8b783eef8ec104e47314e8bd88691e496138aaff`; Draft PR #25.
- CI #226 / run `53040277625` — **SUCCESS** on exact SHA; all workflow steps complete.
- Dependency audit 0 vulnerabilities; lint, TypeScript, build PASS; unit tests 85/85 across 12 files; PostgreSQL workflow integration 3/3.
- HTTPS: dependency create/replay/changed-payload conflict/list; self-edge and reverse-cycle rejection; cross-request edge rejection even within same org/product (HTTP 409); exactly one dependency row/audit event; evidence create/replay/conflict/list; machine-verified provenance and SHA validation; exactly one evidence row/audit event; workItems quota 17 attempts/7 denials.
- Existing feedback/request/requirements/work-item HTTPS markers PASS. Proxy fail-closed and quota checks PASS. PostgreSQL restore 26/26, including dependency/evidence/review/owner-decision tables; restored-cluster HTTPS MFA login/demotion/logout PASS; SP-03A PostgreSQL invariants PASS.
- Earlier lint/typecheck/browser failures remain in history and were corrected without weakening checks, triggers, role guards or grants. Browser fixture reuses the existing synthetic member; owner-session revocation remains covered.
- Acceptance remains limited to dependency list/create and evidence list/record. Independent review, DONE gate, owner decision, audit read APIs and full role matrix are separate/open scope.
- PR #25 remains Draft. No main merge, production migration/deployment, live credentials or pilot. External security review and owner operational gates remain OPEN.

## SP-03B.5 independent review and owner decision API — exact-head acceptance — 2027-01-01

**ACCEPTED WITH CONDITIONS — tested independent review API and non-final owner decision slice.** Implementation SHA `3334174607683bc8b59dc3101b8bc9f78a20e6fa`; Draft PR #29; CI #231 / run `53040896136` SUCCESS on exact HEAD (verify job `164239816684`). Earlier exact-head candidate `9aee1d7e2f9e8f3b226fee1b404f390799b46654` / CI #225 also passed; this record supersedes it for the current PR head.

- 0 dependency vulnerabilities; lint/typecheck/build PASS; 85/85 unit tests across 12 files.
- HTTPS marker PASS: `SP-03B independent review, self-review denial, DONE gate and owner decision API PASS`. Browser tests cover accepted review, evidence ID scope, evidence target-commit equality, self-review denial, DONE-before-review denial, DONE-after-review, owner decision DEFER create/list/replay, self-acceptance denial and ACCEPT-before-OWNER_ACCEPTANCE denial.
- PostgreSQL restore 26/26, restored-cluster HTTPS MFA login/demotion/logout PASS, SP-03A workflow invariants PASS, workflow integration tests 3/3.
- Reviewer != implementer; accepted evidence snapshots must be scoped to the reviewed work item and match reviewedCommitSha. Owner decision linked to exact requirement version; final acceptance requires owner/implementer separation across all work items.
- **Closed by SP-03B.6:** positive end-to-end HTTPS path through OWNER_ACCEPTANCE, ACCEPT_WITH_CONDITIONS and request ACCEPTED passed. Audit HTTP role/tenant hardening is subsequently accepted with conditions by SP-03B.7. External independent security review and broader cursor/high-volume pagination remain OPEN.
- PR #29 remains Draft; no main merge, production deployment, live credentials or pilot. Owner operational gates remain OPEN.

## SP-03B.6 audit read and final owner acceptance — exact-head acceptance — 2027-01-01

**ACCEPTED WITH CONDITIONS — synthetic audit read and final owner acceptance API slice.** Implementation SHA `3aac564bd32f15cdf478f5573b05b46f3a01108e`; CI #241 / run `53042563539` SUCCESS. Documentation/base-sync follow-up verified on PR #32 exact HEAD `7554381c0b84768f833cbf81966a1a922a2ae7a2`; CI #259 / run `53046187956` SUCCESS.

- GET-only product-scoped audit feed; owner and reviewer read allowed, analyst/implementer/contributor denied by policy tests. Opaque cursor pagination (created_at/id), paired target filters, action filter, invalid cursor/filter denial. Metadata/digests only; no raw payloads.
- Migration `012-audit-product-cursor.sql` adds bounded feed index. No audit mutation API; append-only table unchanged.
- Full HTTPS owner acceptance path PASS: request approved, distinct implementer assigned, machine evidence attached, independent review accepted, work item DONE, request OWNER_ACCEPTANCE, owner ACCEPT_WITH_CONDITIONS decision, request ACCEPTED.
- Dependency audit 0 vulnerabilities; lint/typecheck/build PASS; unit tests 86/86 across 12 files; PostgreSQL restore 26/26; restored-cluster HTTPS MFA login/demotion/logout PASS; SP-03A invariants PASS; workflow integration tests 3/3.
- Remaining gates: audit export/advanced retention, external independent security review and production operational gates remain OPEN. PR #31 remains Draft; no main merge, production deployment, live credentials or pilot.


## SP-03B.7 audit API HTTP role and tenant hardening — ACCEPTED WITH CONDITIONS — 2027-01-01

Implementation SHA `7554381c0b84768f833cbf81966a1a922a2ae7a2`; Draft PR #32; CI #259 / run `53046187956` SUCCESS on exact HEAD; verify job `164257307853`.

- Dependency audit: 0 vulnerabilities; lint/typecheck/build PASS; unit tests 86/86 across 12 files.
- HTTPS PASS: reviewer product-grant read, analyst/implementer/contributor denial, cross-organization non-disclosing 404, metadata-only projection, filter/limit validation and stable repeated page; SP-03B.6 positive owner-acceptance path remains PASS.
- PostgreSQL restore 26/26; restored-cluster HTTPS MFA login/demotion/logout PASS; SP-03A PostgreSQL workflow invariants PASS; workflow integration tests 1/1.
- History fixture count is explicitly 7: three baseline operator events plus four synthetic role-invite events from the HTTP role matrix.
- Conditions OPEN: independent external security review; broader cursor-tampering and high-volume/concurrent pagination; audit export/advanced retention; owner operational gates. PR #32 remains Draft. No main merge, production deployment, live credentials or pilot.


## SP-03C browser workspace — first slice implemented, CI verified — 2027-01-01

PR #33 Draft; implementation SHA `0f5d7968f02a6d639dee91a5e5acdaf02612ba37`; CI #278 / run `53049312898` SUCCESS on exact HEAD. 0 dependency vulnerabilities; lint/typecheck/build PASS; unit tests 86/86 across 12 files. HTTPS browser marker: `SP-03C workspace, feedback inbox, request dossier, work board and audit UI PASS`. Existing SP-03B.6 owner acceptance and SP-03B.7 audit HTTP role/tenant markers PASS. PostgreSQL restore 26/26, restored-cluster HTTPS MFA login/demotion/logout PASS, SP-03A PostgreSQL workflow invariants PASS, workflow integration tests 1/1.

Implemented first read/UI shell slice: authenticated workspace, feedback intake/inbox, role-aware request registry, request dossier, read-only request work board and role-gated audit history. Full SP-03C remains OPEN: UI mutation path, requirement editor/owner approval, work-item create/transitions, evidence/review/owner-decision controls, full role matrix, mobile/error/offline/session-expiry acceptance. PR #33 remains Draft; no main merge, production deployment, live credentials or pilot. External independent security review and owner operational gates remain OPEN.

## SP-03C — owner browser path through READY (2027-01-01)

Draft PR #33, implementation `51980f3bb3e2a6faebe059d79466808a67a6ec92`, [CI #301](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53137177787) SUCCESS. Lint, typecheck, build, 86/86 unit tests, 3/3 integration tests, PostgreSQL restore and fresh HTTPS MFA login passed.

Chrome verified feedback intake and a separate request draft, specification, owner approval, work-item POST 201, READY and board visibility. Runs #297–298 timed out on task visibility. After synchronizing on persisted approval, #300 passed this path but failed the role audit. The test now checks the worker's initial implementer role before verifying implementer → analyst → no access, session revocation and demotion.

Full SP-03C remains OPEN. Feedback linkage, evidence, independent review, final owner decision, role matrix and recovery scenarios still need browser acceptance. No merge, deployment or pilot. External security review and owner gates remain open.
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


## SP-04A — agent work-package snapshot (2027-01-02)

- Draft branch `feature/sp04a-agent-work-packages`, based on main `aaa744e9e678034652bfe430b62d1500b77dc595`; independent of unmerged PR #38.
- Added read-only `GET /api/v1/work-items/:workItemId/agent-package`. It requires a verified session and product-scoped `product:read`, binds the exact work item's immutable requirement version, and refuses package generation unless that exact version has an approval row.
- Package v1 includes task/request identity and context, approved specification/hash, pinned acceptance criteria, predecessor/successor dependency direction, feedback link provenance, explicit execution constraints, unresolved inputs and a canonical SHA-256 digest. It does not expose original feedback text, credentials, cookies, signing keys or audit payloads; response is private/no-store.
- Browser acceptance added for HTTP 200, no-store, exact work-item/requirement binding, criterion inclusion, absence of raw feedback field and stable digest across repeated reads. Full CI pending.
- Specification: `docs/SP-04A-AGENT-WORK-PACKAGE.md`. No agent invocation, GitHub writes, merge, deployment, production access or owner-gate bypass.


### SP-04A — first implementation acceptance candidate

- Draft PR #40 / branch `feature/sp04a-agent-work-packages`, base main `aaa744e9e678034652bfe430b62d1500b77dc595`.
- Initial implementation candidate `86877a7edf9eebf5e15130ecd8d2d190435179bf`; full CI [53256000408](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53256000408) SUCCESS on exact SHA.
- Verified-session GET endpoint, exact approved requirement-version binding, criteria pinning, dependency direction, feedback provenance, execution constraints, canonical digest and no-store response passed Chrome/PostgreSQL/restore/fresh MFA. Browser marker: `SP-04A approved requirement agent package, criteria pinning, no-store and stable digest PASS`.
- Design decision: on-demand read-only export, no persisted snapshot/lifecycle/retention; all product members with `product:read` may read; repository URL/default branch are explicitly `NOT_CONFIGURED` unless later owner-approved configuration exists. Decisions and refinements in `docs/SP-04A-AGENT-WORK-PACKAGE.md`.
- Follow-up refinement adds explicit repositoryContext and browser assertions; new exact-head CI pending. No agent invocation, GitHub writes, merge, deployment, production access or owner-gate bypass.


### SP-04A — refined exact-head acceptance

**Verdict: ACCEPTED WITH CONDITIONS — deterministic on-demand package export only.**

- Refined candidate: `66aefb7ca0a30910f185c50b4d74c5ad5d68e3b3`; full verify run [53256516954](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53256516954) SUCCESS on exact HEAD.
- Dependency audit, lint, typecheck, unit tests, production build and Chrome/PostgreSQL/restore/fresh MFA all PASS. Browser marker `SP-04A approved requirement agent package, criteria pinning, no-store and stable digest PASS`; explicit `repositoryContext.state=NOT_CONFIGURED` and null repository/default branch asserted. All 27 persisted hub tables restored; restored-cluster HTTPS MFA login/demotion/logout PASS.
- Initial implementation candidate `86877a7edf9eebf5e15130ecd8d2d190435179bf` also passed full CI `53256000408`; refinement added explicit unconfigured repository state and resolved v1 design decisions without broadening permissions or introducing writes.
- Contract decisions: on-demand read-only export, no persisted snapshot/lifecycle/retention; all authenticated product members with `product:read` may read; exact approved requirement version required; canonical digest excludes only generatedAt and itself; repository identity is never inferred; no generation audit write.
- PR #40 remains Draft, unmerged. No agent execution, GitHub writes, main/production changes, deploy or pilot.
- External security review, real public perimeter/WAF/DDoS and external-client boundary, approved hosting/data region, key custody/rotation, encrypted off-site backup/RPO/RTO, DBA retention/provisioning and owner operational gates remain OPEN. AUTH-01 PR #36 Windows/PostgreSQL local acceptance remains external PENDING.

- CI `53257142517` on `620e911` failed only in the added role-matrix assertion: the test compared later role reads to the first package digest captured before the work item transitioned from TODO to READY. The package correctly includes current work-item status/version, so the digest correctly changed. The harness now captures a fresh baseline after the transition and compares all role reads to that current snapshot; no product checks or assertions are weakened. Full exact-head CI rerun required.

- CI `53258006413` on `d52b479` passed SP-04A role/trust-boundary marker, but the existing operator-history fixture count then failed: six role-invite fixtures now create six operator events, plus three baseline events (actual 9; old assertion expected 7). The exact expected count/comment are updated to 9 in `13989ca`; no runtime security checks were weakened. Full exact-head CI rerun required.


### SP-04A — final role/trust-boundary acceptance

**Verdict: ACCEPTED WITH CONDITIONS — deterministic on-demand package export for the synthetic product workflow.**

- Exact candidate HEAD `8a6c063999581d5f88a27e16c3e03296b08731e1`; full verify run [53258588213](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53258588213) SUCCESS.
- Dependency audit, lint, typecheck, unit tests, production build and Chrome/PostgreSQL/restore/fresh MFA all PASS.
- Browser markers PASS: approved requirement and criteria pinning; no-store; stable digest; repository `NOT_CONFIGURED`; product-read role matrix for owner, analyst, implementer, reviewer and contributor; unauthenticated 401; no-write audit/idempotency/work-item assertion; explicit untrusted user-authored data boundary. Marker: `SP-04A product-read role matrix, unauthenticated denial, no-write behavior and untrusted-source boundary PASS`.
- All 27 persisted hub tables restored; restored-cluster HTTPS MFA login, demotion and logout PASS; SP-03A PostgreSQL workflow invariants PASS.
- Two browser test corrections are documented above: digest comparison now uses a fresh baseline after the work-item state transition; operator history exact count is 9 (six synthetic role-invite events + three baseline events). Neither correction weakens runtime security checks.
- PR #40 remains Draft, unmerged. No agent invocation, GitHub writes, branch creation, main/production changes, deployment or pilot.
- External security review, real public perimeter/WAF/DDoS and external-client boundary, approved hosting/data region, key custody/rotation, encrypted off-site backup/RPO/RTO, DBA retention/provisioning and owner operational gates remain OPEN. AUTH-01 PR #36 Windows/PostgreSQL local acceptance remains external PENDING.


### SP-04A — final exact-head acceptance (2027-01-02)

**Verdict: ACCEPTED WITH CONDITIONS — deterministic on-demand, read-only agent work-package export.**

- Exact final candidate: `d8bc5a859d4f327b1cb6552c6e78ef6e8c1a3bf8`; full CI [53259163380](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53259163380) SUCCESS on exact HEAD. Prior full CI [53258588213](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53258588213) SUCCESS on `8a6c063999581d5f88a27e16c3e03296b08731e1`.
- Exact final CI steps: dependency audit, lint, typecheck, unit tests, production build and Chrome/PostgreSQL/database guards/cross-cluster restore/fresh MFA all SUCCESS.
- Browser markers PASS: approved requirement and criteria pinning, no-store, stable digest; product-read role matrix (owner/analyst/implementer/reviewer/contributor); unauthenticated 401; no-write audit/idempotency/work-item assertion; untrusted-source boundary; explicit repository `NOT_CONFIGURED`.
- All 27 persisted hub tables restored; restored-cluster HTTPS MFA login, demotion and logout PASS; SP-03A PostgreSQL workflow invariants PASS. Full marker and job log evidence is CI run 53259163380.
- The two test-harness corrections remain: role-read digest compares a fresh baseline after TODO→READY; operator history asserts 9 events (six invite fixtures plus three baseline). No runtime guard or security check was weakened.
- PR #40 remains Draft, unmerged, based on main. No agent invocation, GitHub writes, merge, main/production changes, deployment or pilot.
- OPEN external/owner gates: independent security review; actual public reverse-proxy/WAF/DDoS perimeter and external-client boundary; owner-approved hosting/data region; secret/key custody and rotation; encrypted off-site backup with owner-approved RPO/RTO and restore drill; DBA-approved retention/provisioning; owner operational/release approval. AUTH-01 PR #36 Windows/PostgreSQL local acceptance remains external PENDING.


### SP-04B — implementation started

- Branch `feature/sp04b-github-readonly-traceability`, stacked on SP-04A PR #40 branch at `98a830d745feebdef77401ddff11753f1f8c46e6`; PR base remains the SP-04A branch, not main.
- Added `docs/SP-04B-GITHUB-READONLY-TRACEABILITY.md`, a typed public GitHub read-only adapter and synthetic tests. Adapter accepts only explicit owner/repository binding, commit SHA or PR number; constructs fixed `api.github.com` URLs; uses GET/no-store/redirect-error/5s timeout; caps response at 128 KiB; projects minimal metadata; has no auth header, private repo support, writes, API route or production invocation.
- Exact-head CI is pending. No repository binding, live provider call, database change, agent execution, GitHub write, merge or deployment. Owner approval remains required before registering a real repository.


### SP-04B — adapter acceptance checkpoint (2027-01-02)

**Verdict: ACCEPTED WITH CONDITIONS — isolated public GitHub read-only adapter and synthetic tests only.**

- Exact candidate HEAD `f81a913c9336687c8a64054862d9571c76fab436`; full CI [53260383134](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53260383134) SUCCESS.
- Dependency audit, lint, typecheck, unit tests, production build and full Chrome/PostgreSQL/database guard/cross-cluster restore/fresh MFA regression all SUCCESS. SP-04A package, five-role access/no-write/trust-boundary, all 27 table restore, restored-cluster MFA and SP-03A PostgreSQL workflow invariants remained PASS.
- SP-04B synthetic unit coverage verifies fixed public API origin, GET/no-store/redirect-error, absence of Authorization, explicit repository binding, SHA/PR validation, minimal projection, redirect/non-200/malformed/oversized/wrong-origin/provider-failure denial. No live GitHub request is made by CI.
- PR #41 remains Draft and stacked on PR #40; no route, DB migration, repository registration, live binding, agent invocation, GitHub write, merge, main/production change or deployment.
- Owner approval and independent security review remain required before any real repository registration/live lookup. All existing external/owner gates remain OPEN; AUTH-01 PR #36 Windows/PostgreSQL remains external PENDING.


### SP-04B — final documentation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — isolated adapter and synthetic tests only.** Implementation `f81a913c9336687c8a64054862d9571c76fab436`, CI 53260383134 SUCCESS; documentation HEAD `b4e77f9f5b81a362b327fb94c3b8493e4e9b868e`, [CI 53260944672](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53260944672) SUCCESS (job 164939588132). Full audit/lint/typecheck/unit/build/Chrome/PostgreSQL/restore/fresh MFA regression passed. Draft PR #41 remains stacked on #40, unmerged. No real registration or live lookup, private access, credentials, agent execution, GitHub writes, merge or deployment. Independent security review and explicit owner approval remain mandatory before real registration/live use; public perimeter/WAF/DDoS, external-client boundary, hosting/data region, key custody/rotation, encrypted off-site backup/RPO/RTO/drill, DBA retention/provisioning and operational/release gates OPEN; AUTH-01 PR #36 external Windows/PostgreSQL PENDING.


### SP-04C — implementation candidate

Stacked on SP-04B PR #41. Synthetic-only product-scoped repository registry, owner confirmation, explicit exact branch allowlist, optimistic version and revoke, immutable history, idempotency/audit and package metadata projection. Contract: docs/SP-04C-MANAGED-REPOSITORY-BINDINGS.md. Full CI pending; no real registration, provider access, agent execution or release gates closed.


### SP-04C — exact implementation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only offline registry.** Exact implementation `28cc00ea863a5132e9048671e88ff5b67354cd9c`, [CI 53262466316](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53262466316) SUCCESS, verify job `164944388422`. Audit zero vulnerabilities; lint, typecheck, 121/121 unit tests (15 files), build, 3/3 workflow integration, full Chrome/PostgreSQL and cross-cluster restore including populated `hub_repository_binding`, restored HTTPS MFA/demotion/logout PASS. Exact marker: `SP-04C owner confirmation, tenant and role denial, exact branch list, replay, concurrency, revoke, immutable history, audit and package projection PASS`. SP-04A no-write/role/trust regression and SP-03A PostgreSQL invariants PASS. Earlier CI `53262234187` on `6440caf` failed TS2559; fix `4f4285d` retained the synthetic gate. CI `53262338718` on `4f4285d` failed browser harness duplicate binding declaration; block-scoped fixture correction `28cc00e` retained all assertions. Both failed runs excluded. PR #42 canonical Draft on #41; duplicate alternative #43 closed without merge, branch preserved. Registration is blocked in non-disposable DBs and without explicit test mode; no live GitHub access, agent execution, branch operations, main/production, merge or deployment. Owner security/operational gates, public perimeter, approved hosting/data region, key custody/rotation, off-site backup/RPO/RTO, DBA retention/provisioning remain OPEN; AUTH-01 PR #36 external PENDING. UI not delivered in this API-focused candidate; use only synthetic API until owner approves further scope. This acceptance is engineering evidence, not independent review or release approval.


### SP-04C — exact implementation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only managed product repository registry.** Candidate `d71e24abcd3fee694f67fec298773e6cea0aa877`; full [CI 53262466316](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53262466316) SUCCESS, job 164944388422; checked out merge ref 8aef86a of candidate into SP-04B base `1f334ea59b8bea6f61b1344fdf81ef1701290766`. Dependency audit zero vulnerabilities; lint, typecheck, 121/121 unit tests (15 files), production build, Chrome/PostgreSQL and 3/3 workflow integration tests PASS. Browser marker: SP-04C owner confirmation, tenant and role denial, exact branch list, replay, concurrency, revoke, immutable history, audit and package projection PASS. Three history versions and three audit events asserted; restore of all 27 enumerated tables including hub_repository_binding PASS; restored-cluster HTTPS MFA login, demotion and logout PASS; SP-04A no-write/role/trust checks and SP-03A DB invariants PASS.

Earlier failures preserved: CI 53262234187 (`6440caf175053863772448f62ecd6d4414699650`) TS2559 environment typing; fixed in `4f4285d7759bbfaef00c2fc5b72dbf6725579e63`. CI 53262338718 on that SHA failed browser syntax due to duplicated fixture binding identifier; fixed by lexical block in accepted candidate. No assertions, tests or runtime guards removed or weakened. PR #42 remains Draft stacked on #41 (duplicate #43 closed without merge). The delivered registry is API-only and synthetic-only; real registration remains disabled by runtime and PostgreSQL guards. No live GitHub access, provider authentication, private repos, inferred identity, agent execution, branch operations, merge, deployment, main or production modification. Explicit owner authorization and independent review remain required for real registration and live lookup; perimeter/WAF/DDoS, external-client boundary, hosting/data region, key custody/rotation, encrypted off-site backup/RPO/RTO/drill, DBA retention/provisioning and operational/release gates OPEN; AUTH-01 PR #36 external Windows/PostgreSQL PENDING.


### SP-04C — final documentation CI closure (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only registry.** Exact implementation `28cc00ea863a5132e9048671e88ff5b67354cd9c` / CI `53262466316` SUCCESS; exact documentation HEAD `c6218dc217fb51efa5aef3870a0b823f457ccf4e` / [full CI 53263020474](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53263020474) SUCCESS, job `164946123472`. Verified logs: zero dependency vulnerabilities; lint, typecheck, build; 121/121 unit tests (15 files); 3/3 workflow tests; SP-04C explicit owner/tenant/roles/branch/replay/concurrency/revoke/history/audit/package PASS; 27/27 restore incl. `hub_repository_binding`, restored HTTPS MFA/demotion/logout PASS. The earlier reference to `d71e24a` as candidate in the duplicate acceptance entry is a documentation-only commit, not implementation checkout; exact implementation and evidence above are authoritative. PR #42 remains open Draft, no merge/deployment. Real registration, provider access and execution remain disabled; all owner and independent/external release gates remain OPEN, AUTH-01 external PENDING. Next SP-04D: owner-panel UI using existing synthetic-only API, explicit preview/confirmation, stale conflict and disabled-state handling; separate Draft stacked on #42.


### SP-04D — owner repository management UI candidate (2027-01-02)

Stacked on SP-04C PR #42, explicit active product selection, versioned confirmation/revoke preview, cancel, stale reload, disabled-state read-only and existing synthetic-only API. Server capability is a UI hint; POST/DB guards unchanged. Contract and acceptance: `docs/SP-04D-REPOSITORY-OWNER-UI.md`. Implementation and additive unit/Chrome acceptance tests prepared; full exact-head CI pending. No actual provider call or registration outside synthetic mode; main/production/owner gates untouched.


### SP-04D — exact implementation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only owner management UI.** Exact implementation `f2300bc79698ab9f0da15480ee8f0013c6cfc8e3`, [CI 53264273909](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53264273909) SUCCESS, verify job `164950061223`. Zero dependency vulnerabilities; lint, typecheck, 125/125 unit (16 files), build, 3/3 workflow integration; exact Chrome marker `SP-04D owner repository panel explicit product, validation, cancel, confirm, stale refresh, revoke and server-disabled controls PASS`. Tested six immutable binding versions/six audit events, stale UI 409 with reload and fresh confirmation, revoked package v6 NOT_CONFIGURED, disabled controls and no implicit product selection. Prior SP-04C/SP-04A/SP-03A and owner role/revocation/audit/demotion markers PASS, 27/27 restored tables incl. registry, restored HTTPS MFA login/demotion/logout PASS. Prior CI 53263727262 on `1604334` passed new SP-04D marker but failed full regression on ambiguous legacy `select` locator; corrected to `select[name=role]` on `f2300bc` with unchanged assertions and strengthened audit/revoked package check. Excluded failed run. PR #44 remains open Draft stacked on #42 `df408bb`; no new migration or external provider calls. All operational owner/independent review gates remain OPEN; live GitHub access, real registration and agent execution disabled, AUTH-01 external PENDING. No merge/deployment, main/production unchanged. This is engineering evidence only, not release authorization.


### SP-04D — final documentation CI closure (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only owner management UI.** Exact implementation `f2300bc79698ab9f0da15480ee8f0013c6cfc8e3` / CI 53264273909 SUCCESS; exact documentation HEAD `24b0085552d94d6d7889c90f0e81f93d926104ac` / [full CI 53264866488](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53264866488) SUCCESS, verify job 164951915498. Checkout log merge acaf2b9 into SP-04C base `df408bbb31627dc6108e974c7bc9dbe4672d1173`. Logs verified: zero vulnerabilities; lint, typecheck, 125/125 unit (16 files), build, 3/3 workflow integration; SP-04D explicit product, validation, cancel, confirm, stale refresh, revoke and server-disabled controls PASS; SP-04C/04A/03A and owner role/revocation/audit/demotion PASS; 27/27 restore including registry, restored HTTPS MFA/demotion/logout PASS. Draft PR #44 remains unmerged; real registration, live access and execution disabled. Owner/independent/external release gates OPEN; AUTH-01 external PENDING. No main/production or deployment. Next SP-04E: lifecycle safety (archive revokes binding atomically, fresh owner confirmation after activation), separate stacked Draft.


### SP-04E — repository lifecycle safety candidate (2027-01-02)

Archive and repository revocation in one owner-authorized transaction; new migration 014 prohibits lifecycle transition with a confirmed current registry binding. Reactivation restores neither grants nor binding; stale commands cannot re-confirm. Existing owner/MFA, synthetic registry and immutable history guards preserved. Acceptance and additive browser/DB checks: `docs/SP-04E-REPOSITORY-LIFECYCLE.md`. Full exact-head CI pending. No live access, real registration, execution, main/production, merge or deployment; all owner/independent/external gates OPEN.


### SP-04E — exact implementation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only repository lifecycle safety.** Exact implementation `ac98ba8bc88be5fc11b437a6225e645f49e6f61c`, [CI 53265692360](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53265692360) SUCCESS, verify job 164954499277; checkout dfc417b merged exact candidate into SP-04D final evidence `5e7343383500b8e2aeab4aed71a67161e865cda2` (its separate CI 53265435307 SUCCESS). Zero dependency vulnerabilities; lint, typecheck, 125/125 unit (16 files), build, 3/3 workflow integration. Exact marker: `SP-04E lifecycle owner denial, SQL guard, atomic rollback, archive revoke, restore without resurrection, stale and fresh confirmation PASS`. Isolated fixture asserts non-owner and direct SQL denial, owner-event insert failure rolls back registry/audit/grants/product, two archive operations append immutable revoked versions, activate does not restore binding/grants, old expected version rejected, historical replay cannot restore binding, fresh expected version accepted. Four registry versions/four audit events/three owner events; original owner regression remains independently exact. SP-04A/C/D and SP-03A, scoped history, owner roles/revocation/demotion PASS; restore 27/27 including registry; restored HTTPS MFA/demotion/logout PASS.

Initial candidate `39d1e86f93181aeb4408c8818d5749dcf042d13e` CI 53265521692 failed 124/125 unit, SQLSTATE 42P01 because isolated legacy test schema stopped at migration 007. The accepted candidate applies all migrations through 014 in the existing isolated schema and resolves the guard against the safely quoted trigger relation schema with pinned search_path. Failed run excluded; no assertion removed or weakened. PR #45 remains open Draft stacked on #44. No real registration, live GitHub access, branch operations, agent execution, main/production changes, merge or deployment. Legacy inactive confirmed bindings fail closed; repair is out of scope and separately owner-gated. All independent review, owner and external operational/release gates OPEN; AUTH-01 external PENDING. Engineering acceptance only; not release authorization.


### SP-04E — final documentation CI closure (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only repository lifecycle safety.** Exact implementation `ac98ba8bc88be5fc11b437a6225e645f49e6f61c` / CI 53265692360 SUCCESS; exact documentation HEAD `26012fec02c8f5c6bfc890169fb61192923327f8` / [full CI 53266286516](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53266286516) SUCCESS, verify job 164956427734. Checkout abcea94 merged this exact head into SP-04D `5e7343383500b8e2aeab4aed71a67161e865cda2`. Logs verified: zero vulnerabilities; lint, typecheck, 125/125 unit (16 files), build, 3/3 workflow integration; SP-04E lifecycle owner denial, SQL guard, atomic rollback, archive revoke, restore without resurrection, stale and fresh confirmation PASS. SP-04A/C/D, SP-03A, owner role/revocation/demotion and scoped history PASS; 27/27 restore including registry, restored HTTPS MFA/demotion/logout PASS. PR #45 remains open Draft; no real registration, live access, branch operations, agent execution, main/production, merge or deployment. Legacy inactive confirmed bindings fail closed; repair outside scope, separate owner approval required. All independent review, owner and external operational/release gates OPEN; AUTH-01 external PENDING. Next SP-04F: bounded owner-only local repository version history for active/archived products, separate stacked Draft; no historical entry grants current authorization.


### SP-04F — bounded owner repository history candidate (2027-01-02)

Owner-only offline history GET, active and archived products, scoped immutable version cursor, strict limit and historical-only projection. Existing verified MFA/owner policy plus durable owner recheck, no registry or workflow mutation. Unit/Chrome acceptance criteria: `docs/SP-04F-REPOSITORY-HISTORY.md`; full exact-head CI pending. No UI, external calls, real registration, agent execution, branch operations, main/production, merge or deployment. Owner and independent/external gates remain OPEN.


### SP-04F CI #369 — initial browser failure and remediation (2027-01-02)

- Exact candidate `d3567ba997aa4900f73477e71e4acfd9cc0e8730`; CI `53266891354` failed in Chrome acceptance at the first history GET (HTTP 403 where 200 was expected). Audit, lint, typecheck, unit tests and production build passed. Existing SP-04A/C/D markers passed before the new assertion.
- Remediation moves product existence/tenant scoping and archived-product row locking into the same read transaction as the durable enabled-owner recheck; route no longer relies on the session's potentially stale organization-role projection for this owner-only history read. It validates UUID and returns non-disclosing 404 for absent/cross-tenant products; durable owner membership remains mandatory and locked. Browser fixture explicitly asserts a current owner session before history checks. No authorization condition, owner recheck, denial case or acceptance assertion is removed.
- Remediation candidate exact-head CI pending. Initial failed run excluded. PR #46 remains Draft; no main/production, merge, live provider, registration or agent execution.


### SP-04E — exact documentation synchronization closure (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only lifecycle safety.** Implementation `ac98ba8bc88be5fc11b437a6225e645f49e6f61c` / CI `53265692360` SUCCESS; documentation closure HEAD `1695485192020c822825bea9a0c9274d719dc66d` / [full exact-head CI 53266845121](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53266845121) SUCCESS, verify job `164958153989`. Verified logs: zero dependency vulnerabilities; lint, typecheck, unit suite, production build; all prior SP-03A/B/C and SP-04A/C/D/E browser/security markers; 27/27 restore including `hub_repository_binding`; restored HTTPS MFA login, demotion and logout; SP-03A PostgreSQL workflow invariants and workflow integration 3/3 PASS. PR #45 remains open Draft/unmerged. No live registration, provider access, agent execution, main/production changes, merge or deployment. Owner, independent security and external operational/release gates remain OPEN.


### SP-04F CI #372 — fresh owner login fixture correction (2027-01-02)

- Candidate `6d50e75aa8ab8081032d7e98880bfc5e83da2590`; CI `53268875279` failed in Chrome at the fresh owner login: the browser timed out waiting for the success message. Audit, lint, typecheck, unit and production build passed; prior SP-03A/B/C and SP-04A/C/D markers passed.
- The dedicated owner context now explicitly selects the synthetic organization ID before MFA login and asserts `/api/session` returns 200, with sanitized body diagnostics on denial. Existing persisted owner-membership assertion, current-owner history checks, all role/tenant/demotion cases and no-write assertions remain. No runtime authorization guard is relaxed.
- Exact-head full CI on the corrected candidate is pending; failed runs excluded.


### SP-04F CI #373 — login fixture missing account identifier (2027-01-02)

- Candidate `c225bb2bc927de45fe77e931b4a01465c4068e7e`; CI `53269469017` failed at fresh owner login with `/api/session` 401. Audit, lint, typecheck, unit and production build passed; previous regression markers passed.
- Browser log showed the login form still displayed after submit. The fixture supplied organization, password and TOTP but omitted the required login field. It now supplies the known synthetic owner login as well. This is a test-fixture correction; application auth and owner checks remain unchanged. Full exact-head CI pending.


### SP-04F CI #375 — same-connection and transaction owner diagnostics

- Candidate `2ebb23686ceafae5f75ca688f7450a839efdc0af`; CI `53271418126` failed with history GET 403. Browser-side database diagnostic confirmed the fresh MFA session's `account_id`, `org_id`, matching membership keys, `is_owner=true`, and enabled account; this matches the owner account used by `/api/owner`. The previous browser diagnostic used the privileged test connection, so it did not prove visibility through the restricted application DB role.
- Added CI-only diagnostics at the route using the same restricted DB connection as `authenticateApi`, and inside the history read transaction immediately after the durable owner SELECT. They report only IDs and match booleans; no auth decisions or denial behavior change. History denial now logs response headers/body as well. The next exact-head run will distinguish restricted-role visibility from transaction/query behavior.


### SP-04F CI #376 — trusted-proxy route classification root cause and fix

- Exact candidate `b9382a4e50e71bd3997fddd83cc7cdb0447541ab`; CI `53272056756` reproduced the 403. Browser DB evidence showed the fresh MFA session and durable membership matched exactly: same account UUID, same organization UUID, `is_owner=true`, account enabled. The response was an empty 403 with only proxy no-store/security headers, not the JSON error emitted by the route.
- Root cause: `guarded("requests")` validates a signed proxy source assertion for the history GET, but `proxy/trusted-proxy.mjs` did not classify GET `/api/v1/products/:id/repository/history`; it therefore forwarded no `x-hub-source/time/signature`. `counted()` rejected it as an invalid proxy assertion before the handler, explaining why no route/transaction diagnostics appeared. This was not an owner membership mismatch.
- Fix: classify only the exact history GET path as `requests`, matching the handler's existing quota; proxy now injects the required signed assertion. Added pure classifier tests for the history GET, existing POST owner mutation and nonmatching paths. Removed temporary route/domain debug logging; retained exact session-to-membership assertions and response diagnostics in the browser test. No auth, role, owner, tenant, quota or denial condition weakened.
- Exact-head full CI pending; PR #46 remains Draft and stacked on #45. Main/production, merge and owner gates unchanged.


### SP-04F CI #377 — proxy fix verified; cache assertion aligned

- Exact candidate `bdbeccc09231f35bb1037c2a7a306781f5b132ea`; CI `53272921394` passed dependency audit, lint, typecheck, unit tests and production build. Chrome passed trusted-proxy checks, fresh MFA session-to-membership match, initial empty owner history GET, SP-04A/C/D and SP-04E lifecycle regression markers. The new history request now reaches the route; the prior 403 is resolved.
- CI then failed only at the history response cache assertion: trusted proxy intentionally overwrites upstream `private, no-store` with its global `no-store` response header. Both prevent storage; the existing proxy policy is retained. Browser acceptance now accepts exactly `no-store` or `private, no-store`, and rejects other values. No runtime policy or test scenario weakened; exact-head full CI pending.


### SP-04F — exact-head implementation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — offline synthetic-only owner history API.** Implementation candidate `bdbeccc09231f35bb1037c2a7a306781f5b132ea`; documentation/evidence HEAD `943e5f584eb81ae8f9bfb749365b53930da404bc`; [full exact-head CI 53273487969](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53273487969) SUCCESS, verify job `164979400661`. Verified: zero dependency vulnerabilities; lint, typecheck, production build; 143/143 unit tests (16 files); 3/3 workflow integration tests; trusted proxy route classification; SP-04A/C/D and SP-04E regression markers; fresh MFA session account/org matched durable enabled owner membership; SP-04F owner-only history, archived access, stable cursor, tenant and all-role denial, no domain writes and demotion PASS; logout and MFA rotation PASS; restore 27/27 including `hub_repository_binding`; restored HTTPS MFA login, demotion and logout PASS.

Root cause of the repeated 403 was proxy classification, not account/membership mismatch: trusted proxy did not classify GET `/api/v1/products/:id/repository/history`, so it omitted the signed `requests` source assertion and `guarded("requests")` rejected the request before the route. Exact GET path is now classified as `requests`; POST repository mutation remains `owner`. Classifier tests added. Cache assertion matches the proxy's global `no-store` policy. No authorization, owner, tenant, quota or denial check was relaxed.

PR #46 remains open Draft stacked on PR #45; no merge, main/production changes, deployment, live provider, real registration or agent execution. Historical rows confer no current authorization. Independent security review, owner and external operational/release gates remain OPEN; AUTH-01 external PENDING. Engineering acceptance only; not release authorization. Next stage: SP-04G read-only owner UI for browsing history, separate Draft stacked on PR #46; no export or mutation in that stage.


### SP-04F — documentation pointer correction CI closure (2027-01-02)

Documentation closure HEAD `44440681de5a95dd449b0d099f4937e6c0d2ee11`; full exact-head CI [53275374302](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53275374302) **SUCCESS**, verify job `164985490548`. This follow-up corrects the distinction between the implementation HEAD (`943e5f5`) and the earlier documentation commit (`63f4447`); the documentation pointer correction itself is also CI-verified. PR #46 remains Draft, open and unmerged. Engineering acceptance and release gates unchanged.


### SP-04G — read-only repository history UI accepted with conditions (2027-01-02)

Implementation HEAD `847a73af87a5bf3faf5e57cbbdc4c6fe469b9a60`; full exact-HEAD CI [53276837742 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53276837742), all jobs and steps completed successfully. Browser acceptance verified active/archived product context, history rendering and pagination; the active event assertion is the actual confirmed event label `Версия 4 · Подтверждение`. No test weakening. PR #47 remains Draft and unmerged, stacked on #46. Historical rows are read-only and do not confer current authorization. Independent security review, owner approval, external AUTH-01 Windows/PostgreSQL evidence and release gates remain OPEN/PENDING. No merge, main/production changes, deployment, live GitHub provider, registration or agent execution is authorized.


### SP-04H — offline history retention and integrity accepted with conditions (2027-01-02)

Implementation HEAD `43dbd90872709e1cb5a87e979bc71018ddd0569c`; full exact-HEAD CI [53278732295 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53278732295), all jobs completed successfully. Pure deterministic retention evaluator and canonical history integrity verifier; expiry only marks non-destructive archive eligibility, purge is always denied. Tests cover boundary/fail-closed timestamp and policy handling, future/duplicate/unordered records, immutable non-purge decisions and reordered/missing/tampered event detection. No live provider, export, scheduled cleanup, destructive mutation or agent execution. PR #48 remains Draft and unmerged. Independent security review, owner approval, AUTH-01 external Windows/PostgreSQL evidence and release gates remain OPEN/PENDING. No merge, main/production changes or deployment authorized.


### SP-04H documentation closure (2027-01-02)

Documentation HEAD `5a985426d5d5adc5b8a5971eda9d46be8dbe5dd7`; full exact-head CI [53279558255 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53279558255), all jobs completed successfully. SP-04H implementation accepted with conditions at `43dbd90872709e1cb5a87e979bc71018ddd0569c`, full CI `53278732295 SUCCESS`. PR #48 remains Draft/unmerged. OPEN: independent security review, owner approval, AUTH-01 external Windows/PostgreSQL evidence, release gates. No production writes, live provider, destructive purge, export or agent execution.

**Next: SP-04I — append-only history persistence boundary (offline).** Enforce idempotent append keys, tenant-scoped immutable provenance, transactionally serialized version sequencing and PostgreSQL denial of UPDATE/DELETE/TRUNCATE. Disposable loopback `hub_test` only; no production writes, live provider, purge, export or agent execution.


### SP-04I — append-only history persistence boundary accepted with conditions (2027-01-02)

Implementation HEAD `7a305b317421bc41cb041649c498682a32b4cc14`; full exact-HEAD CI [53281185894 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53281185894), including lint, typecheck, unit/build and Chrome/PostgreSQL/restore/fresh-MFA acceptance. PostgreSQL persistence fixture is run only after the duplicate-bootstrap invariant assertion; bootstrap still verifies exactly one organization before and after the duplicate attempt. PR #50 is the sole authoritative Draft; duplicate PR #49 is closed without merge. Coverage includes idempotency uniqueness, concurrent version claim, provenance, UPDATE/DELETE/TRUNCATE denial and tenant-isolation cases. Conditions/OPEN: independent security review, owner approval, AUTH-01 external Windows/PostgreSQL evidence, deeper transactional projection/history rollback and restore verification, and release gates. No production writes, live provider, destructive purge, export, merge, deployment or agent execution.

**Next: SP-04J — atomic history/projection transaction and recovery verification (offline).** Prove current binding projection and append-only history commit or roll back together, enforce idempotent retry semantics across transaction failure, and verify restore/recovery preserves event order, uniqueness and tenant boundaries. Disposable PostgreSQL only; no production writes or live provider.


### SP-04I final documentation CI closure — 2027-01-02

PR #50 exact documentation HEAD `38d7ffde3636bc0d313e732069a4649715bf8773`, [CI 53281890993 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53281890993), verify job 165006267225; implementation acceptance and external gates unchanged.

### SP-04J — atomic repository history/projection recovery acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — disposable offline PostgreSQL evidence only.** Implementation HEAD `56bfd2dabd4bc8f71984c0b8dd6aa9b1a65bbf93`, full [CI 53284116414 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53284116414), verify job 165013365236. Audit zero vulnerabilities; lint, typecheck, 159/159 units (18 files), build, 1/1 actual transaction and 1/1 scoped restore integration tests, 3/3 workflow integration, 27/27 cross-cluster full-table matches, restored HTTPS MFA/demotion/logout PASS. Markers: `SP-04J_TRANSACTION_ROLLBACK_REPLAY_PASS`, `SP-04J_SQL_FAULT_DISCONNECT_TENANT_CONCURRENCY_PASS`, `SP-04J_RESTORE_ORDER_UNIQUENESS_TENANT_AUDIT_RECEIPT_PARITY_PASS`. Tests exercise restricted runtime role SQL permission faults on history/audit/receipt, thrown failure, backend termination, no partial persisted rows, exact same-key concurrent retry, stale distinct-command conflict and corrected retry, payload mismatch, two tenant/owner boundaries, version order and unique keys, restored audit digest chain and receipt parity, revoke without resurrection, missing/duplicate/reordered/tampered observed history rejection. No separate mutable projection exists; it is derived from the latest persisted row. No schema or runtime changes. Initial CI 53282747043 (4911765) SUCCESS was incomplete coverage; CI 53283489711 (155e015) FAILURE due to teardown of the intentionally killed shared pool, excluded; isolated bounded disposal and accurate API operation scope in final candidate. All prior checks preserved.

PR #51 is the sole Draft and remains unmerged. Restore integrity is relative to the source snapshot, not an external trust anchor; DB default event UUID and API replay key/24h receipt remain distinct. Independent security review, owner approval, AUTH-01 external Windows/PostgreSQL evidence and release/operational gates OPEN/PENDING. No production writes, live provider, export, purge, agent execution, merge or deployment. Details: docs/SP-04J.md.

**Next SP-04K:** offline durable repository-event request-key linkage and replay boundary beyond receipt TTL; separate Draft on accepted SP-04J. Define legacy treatment and fail-closed key conflicts, preserve owner/tenant and append-only invariants; no live use or schema speculation.


### SP-04J — final documentation CI closure (2027-01-02)

Exact documentation HEAD `49ae7b9f7750b6eedca780401028372fc8d7d39e`, [full CI 53284738283 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53284738283), verify job 165015394533. All 159 unit tests, three SP-04J markers, 27 full-table restore comparisons, restored MFA and 3 workflow integration tests passed again. Implementation `56bfd2dabd4bc8f71984c0b8dd6aa9b1a65bbf93` / CI 53284116414 SUCCESS. PR #51 sole authoritative Draft, unmerged; engineering acceptance conditions and owner/external gates unchanged.

### SP-04K — durable event-to-request key linkage (offline; started)

Single stacked Draft on SP-04J. Contract and initial pure key derivation in `docs/SP-04K.md`, `src/domain/repository-event-key.ts` and its unit tests. No runtime wiring, migration, live provider, production writes, export, purge or execution. Initial local Node smoke passed; full exact-head CI and disposable PostgreSQL implementation acceptance pending.


### SP-04K — verified API/persistence semantics checkpoint (2027-01-02)

PR #52 exact starting HEAD 20f1d85 had full CI 53285457755 SUCCESS, but this was only the pure key-derivation candidate and does not constitute SP-04K implementation acceptance. Direct source inspection established the actual route → executeIdempotent → confirmRepositoryBinding → hub_repository_binding + hub_audit_event lineage. Generic receipt namespace is (org_id,actor_id,idempotency_key,operation), payload digest includes productId, operation is repository.confirm for both confirm/revoke, and receipt expires after 24h; expired receipts are deleted and the callback runs again. Migration 015 adds a separate random UUID unique only per org/product, not linked to the caller key. Therefore current behavior permits a second append after receipt expiry and cannot prove request-to-event lineage. Existing owner/MFA, active product, sequential version, audit digest and append-only triggers remain mandatory.

SP-04K semantics and test matrix are recorded in docs/SP-04K.md: preserve the existing namespace; add a separate append-only durable mapping with the same namespace dimensions and product/payload/event response lineage; replay identical payload without mutation after TTL; conflict on payload/product mismatch; legacy rows and expired receipts without mapping remain LEGACY_UNKNOWN and fail closed (no inferred provenance). Actor remains a namespace dimension and current owner/MFA checks remain required. No runtime/schema change has yet been made. Acceptance items for durable route integration, disposable PostgreSQL TTL/concurrency/rollback/restore and exact-head CI remain OPEN. PR #52 stays the sole Draft and unmerged. Main/production and owner gates unchanged.


### SP-04K — durable repository event/request-key linkage ACCEPTED WITH CONDITIONS (2027-01-02)

Implementation exact HEAD `bcc10d86d2c673432947e2f36d95220f40b48578`; full CI [53299837812 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53299837812), verify job `165062965446`. Dependency audit, lint, typecheck, unit tests, production build and the complete Chrome/disposable-PostgreSQL/cross-cluster-restore/fresh-MFA job all succeeded. Evidence includes restored `hub_repository_event_request` table parity, SP-04J rollback/replay and SQL-fault/concurrency markers, restored audit/history/receipt tables, owner-only fresh MFA, demotion/logout, and all prior SP-04I/J regression checks. PostgreSQL append-only trigger checks remain active; parent-table TRUNCATE checks explicitly assert FK SQLSTATE `0A000` without widening the shared denial oracle.

SP-04K durable request-to-event mapping, route/persistence linkage, TTL replay/conflict behavior, cross-product collision handling, legacy unknown fail-closed handling, rollback/concurrency and restore parity are accepted on the disposable offline test boundary. No production writes, live provider, export, purge or agent execution. PR #52 is the sole Draft and remains unmerged.

Conditions/OPEN: independent security review; owner approval; external AUTH-01 Windows/PostgreSQL evidence; separate operational/release gates; review of restore evidence against an independently trusted backup anchor. Acceptance does not authorize merge, deployment, live GitHub access or owner-gate bypass. Main and production unchanged.


### SP-04L — independent backup provenance and restore trust boundary (started 2027-01-02)

Single Draft workstream on branch feature/sp04l-restore-trust-boundary, based on SP-04K documentation closure HEAD e7ce3c23cdea97cd5adada286ef246425dd0f175 (CI 53300573951 SUCCESS). Scope and acceptance criteria: docs/SP-04L.md. Goal is to establish whether restore artifacts have an independently verifiable trust anchor beyond source-snapshot parity, with offline synthetic artifacts and disposable PostgreSQL only. Required evidence includes real backup/manifest/storage/restore lineage, owner-controlled authority, anti-tamper and anti-rollback verification, complete inventory/digest binding, preflight-before-mutation, tenant separation, interrupted-restore behavior and exact target-state checks. No schema/runtime change before source inspection. If independent provenance is unavailable, retain UNVERIFIED_SOURCE and leave criteria OPEN. No production access/writes, live provider, export, purge, agent execution, merge, deployment or owner-gate changes.


SP-04L source-inspection checkpoint: scripts/ci-restore.sh, .github/workflows/ci.yml and scripts/ci-restored-login.mjs inspected. Existing CI uses disposable PG16 source/restore clusters, pg_dump -Fc/pg_restore --single-transaction, then compares per-table row counts and MD5 of ordered row JSON, followed by restore integration and HTTPS MFA/demotion/logout. Inspected paths do not provide independently stored/signed manifest, external monotonic sequence or authenticated backup identity; current evidence proves parity against the live CI source snapshot only. Artifact authenticity and anti-rollback are therefore UNVERIFIED_SOURCE. No schema/runtime change. See docs/SP-04L.md; wider operational backup/key-custody inventory remains OPEN.


## SP-04L evidence checkpoint — 2027-01-02
Implementation 67d1e6dd050d7ec476c4fdeac2285f3889cf376a, CI [53302766052 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53302766052), job 165072116700: 170 tests passed, including seven manifest tests and one actual disposable PostgreSQL test; SP-04I/J markers and restored event-request parity passed. Offline candidate only: canonical manifest, SHA-256 artifact binding, pinned synthetic digest, rejection of altered bytes/truncation/substitution, altered manifest, source/schema/tenant mismatch and stale sequence relative to supplied policy. Missing/extra inventory mutations are rejected by pinned digest; expected inventory mismatch also tested. PostgreSQL sentinel rows unchanged after tampered-byte preflight and interrupted transactional update. This is not a real pg_restore preflight or a complete database snapshot comparison. Row-count/digest metadata is bound but not independently derived from artifact contents; explicit row-count drift, complete inventory extraction, valid actual artifact restore, and full target-state negative matrix remain OPEN. No independent operational anchor found in inspected repository paths; retention.mjs concerns rate/denial rows, not backups. Authenticity and operational anti-rollback remain UNVERIFIED_SOURCE. External key custody, owner/security/release gates and real restore preflight remain OPEN. Status: offline prototype verified, full SP-04L acceptance OPEN. Next independent offline work: SP-04M actual artifact inventory and restore verification, without claiming external provenance. No runtime/schema or production changes.


## SP-04M evidence checkpoint — 2027-01-02
Implementation exact HEAD `5ccc33023a225d37a67e46bb078ba918f72a0806`; full CI [53305212581 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53305212581), verify job 165079807537. Logs confirm real synthetic PostgreSQL 16 custom-format `pg_dump -Fc`, separate disposable restore service, restore into isolated staging, independent public-table enumeration with canonical row counts and SHA-256 row digests, pinned synthetic source/tenant/migration expectations, then target restore only after staging comparison. Negative archive-content cases emitted PASS for missing table, extra table, row-count drift, digest drift, source mismatch, tenant mismatch, migration mismatch and schema mismatch; manifest/byte tamper, truncation, substitution and stale sequence remain covered by SP-04L verifier tests. A deliberately interrupted real pg_restore into disposable DB asserted rollback and exact before/after state; valid restore compared expected inventory. Full SP-04I/J/K and Chrome/MFA restore regression passed in same CI. Scope is synthetic CI only; fixture expectations are test oracles, not independent provenance. OPEN: operational source-cluster identity proof, independent trust anchor/signature and anti-rollback, external key custody, real operational backup/restore integration, broader partial/corrupt archive matrix and release/security/owner gates. SP-04L UNVERIFIED_SOURCE remains. Status: ACCEPTED WITH CONDITIONS for offline synthetic artifact verification only; not production restore certification.


## SP-04N evidence checkpoint — 2027-01-02
Implementation exact HEAD `f25d8c3cc217b78d4466a88a19359d7accc3a587`; full CI [53307097181 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53307097181), job 165085731463. Audit, lint, typecheck, unit, build, Chrome/database guards, cross-cluster restore and fresh MFA all passed. New offline tests exercised canonical manifest + artifact SHA-256 payload, Ed25519 verification using an injected trust bundle, key rotation/overlap, revoked-key rejection, payload/artifact/key-id/signature substitution, stale sequence/replay rejection, and fail-closed behavior when trust bundle or sequence policy is absent/unavailable. Sidecar digest alone is not accepted as authentication: verifier requires an independently injected key bundle and valid signature. Scope is synthetic unit tests only; this does not establish a real external trust anchor. OPEN: explicit unknown-key negative fixture (distinct from revoked-key), concurrent/atomic sequence commit semantics, trusted timestamp/sequence service, external key custody and operational rotation, real trust-service outage integration, production/runtime integration, security review and owner/release approval. No production keys or live services used. Status: ACCEPTED WITH CONDITIONS for offline protocol behavior only; not provenance certification.


## SP-04O evidence checkpoint — 2027-01-02
Implementation exact HEAD `d35977175ff7b0bdba0282e30f5ac33c3a9b9c28`; full CI [53309627579 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53309627579). Full verify job passed: audit, lint, typecheck, 177/177 unit tests, build, Chrome/database guards, SP-04I/J/K/L/M regression, disposable PostgreSQL restore parity and fresh MFA. SP-04O tests verify distinct UNKNOWN_KEY and REVOKED_KEY outcomes; duplicate/malformed trust bundle returns MALFORMED_TRUST_BUNDLE fail-closed; verification does not advance sequence; shared synthetic atomic compare-and-advance allows exactly one concurrent same-sequence commit and one replay rejection; source identity isolation and commit failure behavior are covered. ACCEPTED WITH CONDITIONS for offline synthetic protocol only.

OPEN: in-memory policy is not durable/distributed anti-rollback; external trust anchor, external key custody and operational rotation, trusted timestamp/sequence service, production/runtime integration, security review, owner and release gates remain OPEN. Synthetic keys and in-memory policy are not provenance. No production keys/live service/runtime integration used.

## SP-04P evidence checkpoint — 2027-01-03 (Asia/Vladivostok)

**ACCEPTED WITH CONDITIONS — offline synthetic attestation binding only.** Implementation exact HEAD `dabab0f0daf4b3fa14ddb014e7e1fc92b70cb33d`; full [CI 53312977044 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53312977044), verify job 165104124540. All steps successful: zero dependency vulnerabilities, lint, typecheck, 185/185 unit tests (8 new SP-04P, 4 SP-04N, 3 SP-04O executed), production build, Chrome/database guards, SP-04I/J transaction/rollback/tenant/concurrency and restored history/receipt parity, restored hub_repository_event_request, SP-04L disposable PostgreSQL guard, all eight SP-04M content denials and actual artifact staging preflight, fresh MFA and 3 workflow integration tests. No workflow or existing test changed.

SP-04P verifies authenticated snapshot and captured policy method binding against post-verification and policy-callback mutation, genuine independent two-source advancement and replay rejection, key-ID alias substitution denial, legacy unbound signature denial, strict base64/Ed25519 lengths, all-entry public-key validation (including unrelated/revoked malformed/non-Ed25519/private/concatenated PEM), malformed signed source/sequence before policy reads, and sync/async false commit rejection. v2 synthetic signing input intentionally rejects legacy unbound signatures; not a compatibility claim.

PR #57 remains sole Draft/unmerged. OPEN: independent trust anchor/source provenance (SP-04L UNVERIFIED_SOURCE), external key custody and operational rotation, real trusted timestamp and durable/distributed sequence service, trust outage integration, key-to-source authorization, revocation between verification and commit, restore/sequence transactional coordination, production/runtime integration, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL. Synthetic keys/policy are not provenance. No merge, main/production change, deployment, live provider, or agent execution.

**Next SP-04Q:** offline durable sequence policy on a separate disposable PostgreSQL boundary; explicitly registered sources, atomic compare-and-advance with separate connections, stale/unknown sources, restart/reconnect persistence and rollback/failure behavior. Not an external anti-rollback service.

## SP-04Q evidence checkpoint — 2027-01-03 (Asia/Vladivostok)

**ACCEPTED WITH CONDITIONS — actual disposable PostgreSQL sequence policy only.** Implementation exact HEAD `22368612a4e5c29ee88228ca8bce0acd1c69b356`; full [CI 53314557095 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53314557095), verify job 165109052254. All steps passed: zero vulnerabilities, lint, typecheck, 188/188 unit/integration tests including 3 actual SP-04Q disposable PostgreSQL tests, full build, Chrome/database guards, SP-04I/J transactional/tenant/concurrency/restore parity, hub_repository_event_request restored, SP-04L preflight, all SP-04M content denial and actual staging preflight markers, SP-04N/O/P tests, fresh MFA, 3 workflow integration tests. No existing test or CI workflow altered.

Markers: SP-04Q_PG_ATOMIC_COMPARE_ADVANCE_PASS, SP-04Q_PG_RECONNECT_REPLAY_UNKNOWN_PASS, SP-04Q_PG_ROLLBACK_OUTAGE_RETRY_PASS. Actual distinct PostgreSQL backend sessions, two non-mutating verifications and concurrent same-sequence commit (one success, one rejection), independently advanced second source, stale/equal replay and unknown source denial, no implicit registration, floor persisted across client reconnect, post-verification mutation bound to original source/sequence, bad-signature denial, transaction rollback from deliberate interruption, closed-client read/commit fail closed with exact before/after fixture rows and successful retry. One conditional SQL UPDATE per source. Scope: randomly named disposable loopback hub_test schema; no deployed schema or runtime migration.

PR #58 sole Draft/unmerged. OPEN: server crash/restart/backup rollback and ambiguous commit outcome, external durable/distributed anti-rollback service, trusted timestamp, independent trust anchor/source provenance (SP-04L UNVERIFIED_SOURCE), external key custody and operational rotation, real trust-service outage integration, key-to-source/tenant authorization, revocation between verification/commit, restore/sequence transactional coordination, production/runtime integration, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL. Synthetic keys/DB policy are not provenance. No merge, main/production access/write/deployment, live provider, or agent execution.

**Next SP-04R:** offline scoped key/source/tenant authorization and observable revocation at commit boundary; no externally trusted authorization or atomic cross-service revocation claims.

## SP-04R evidence checkpoint — 2027-01-03 (Asia/Vladivostok)

**ACCEPTED WITH CONDITIONS — offline synthetic scoped policy and observed commit-time trust recheck only.** Implementation exact HEAD `7708b5f3145c0438611d5e48cc23f9c5252d5964`; full [CI 53316117731 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53316117731), verify job 165113981441. All steps passed, zero vulnerabilities, lint, typecheck, 194/194 tests (6 actual SP-04R tests, 8 SP-04P, all 3 real SP-04Q PostgreSQL tests and markers), build, Chrome/database guards, SP-04I/J transactional/tenant/concurrency/restore parity, hub_repository_event_request restored, SP-04L preflight, all SP-04M content denial/actual stage preflight, SP-04N/O tests, fresh MFA, 3 workflow integration tests. No existing tests or CI workflow changed.

Evidence: authenticated exact key/source/tenant scope and cross-scope signed denials before sequence reads; unavailable/malformed/duplicate/wildcard grants and malformed scope identity; observable revoked/removed signing key, removed grant, injected policy outage and policy-generation rollback before commit; immutable candidate and captured store methods despite mutation; newer generation retaining grant and replay recheck. The new scoped wrapper is a distinct offline prototype, not a mandatory live gate. Recheck is not atomic across services; races after final lookup remain.

PR #59 sole Draft/unmerged. OPEN: independent trust anchor/source provenance (SP-04L UNVERIFIED_SOURCE), owner-controlled authorization source, durable generation rollback prevention, atomic cross-service revoke/authorization, external key custody and operational rotation, real trusted timestamp and distributed sequence service, server crash/restore rollback and ambiguous commit, real trust-service outage integration, restore/sequence transactional coordination, production/runtime integration, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL evidence. Synthetic keys/policy/DB not provenance. No merge, main/production changes, deployment, live provider, or agent execution.

**Next SP-04S:** offline actual signed artifact staging and reserve-before-target restore orchestration. Denial/preflight/reservation failure must not invoke target; confirmed reservation stays consumed after target failure. Actual rollback evidence must be verified separately; no distributed atomicity claims.

## SP-04S evidence checkpoint — 2027-01-03 (Asia/Vladivostok)

**ACCEPTED WITH CONDITIONS — actual disposable signed artifact restore/reservation boundary only.** Implementation exact HEAD `96842d737c346f769f9bf18d7976c2c596f281bb`; full [CI 53317705910 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53317705910), verify job 165118998886. All steps passed, zero vulnerabilities, lint, typecheck, 198/198 tests (4 SP-04S offline coordinator tests, 6 SP-04R, 3 actual SP-04Q tests/markers), build, Chrome/database guards, SP-04I/J transactional/tenant/concurrency/restore parity, hub_repository_event_request restored, SP-04L preflight, all SP-04M negative/actual staging markers, SP-04N/O/P regression, fresh MFA, 3 workflow integration tests. CI workflow adds only the new mandatory real harness invocation; no prior check/test removed or weakened.

Actual CI markers: SP-04S_REAL_PREFLIGHT_ZERO_TARGET_MUTATION_PASS; SP-04S_REAL_COMPETING_RESTORE_SINGLE_TARGET_PASS; SP-04S_REAL_RESTORE_ROLLBACK_CONSUMED_RESERVATION_PASS. Separate disposable restore service generated a real signed pg_dump -Fc. Tampered bytes denied before stage; genuinely signed altered rows and signed wrong schema denied in isolated staging before sequence reservation or target invocation; exact prior fixture table inventory/row counts/SHA-256 unchanged. Two staged same-sequence attempts allowed exactly one target invocation and one unconfirmed-reservation denial. Valid target matches fixture plus sentinel. Deliberately conflicting actual pg_restore --single-transaction failed after confirmed reservation; independent fixture snapshot unchanged, reserved floor remained advanced, same-sequence replay denied before target, higher signed sequence restored a clean target. Synthetic unit tests additionally verify callback copy isolation, staging denial, ambiguous/explicit reserve failure and no target call, consumed reservation after target failure. Coordinator honestly reports target UNVERIFIED on failed callback; separate harness proves the actual fixture rollback, not a distributed transaction.

PR #60 sole Draft/unmerged. OPEN: independent trust anchor/source provenance (SP-04L UNVERIFIED_SOURCE), owner-controlled authorization source, durable generation rollback prevention, atomic cross-service revoke/authorization, external key custody and operational rotation, real trusted timestamp and distributed sequence service, server crash/restore rollback and ambiguous commit/restore reconciliation, actual trust-service outage integration, global restore/sequence transactional coordination and operational recovery, production/runtime integration, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL evidence. Synthetic keys/policy/DB not provenance. Reserve-before-target may consume sequence on restore failure; no automatic recovery or production restore certification. No merge, main/production changes, deployment, live provider, or agent execution.

**Next SP-04T:** offline atomic reservation receipt journal and exact operation/payload binding for reconciliation; never infer target restore completion from reservation.

## SP-04T evidence checkpoint — 2027-01-03 (Asia/Vladivostok)

**ACCEPTED WITH CONDITIONS — actual disposable PostgreSQL reservation receipt and exact read-only reconciliation only.** Original exact HEAD `3edc729f86b1e3767f445c60558f8e7c2d284361`, [full CI 53319373446 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53319373446), verify job 165124331077, 201/201 tests including all three original SP-04T tests and markers. Strengthened exact implementation/evidence HEAD `b6fe2bc248fa2a2fd804d1f79132748c7da7162a`, [full CI 53320136529 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53320136529), verify job 165126763228: 201/201 including all three expanded real PostgreSQL tests, zero vulnerabilities, audit/lint/typecheck/build, Chrome/database guards, SP-04I/J transaction/tenant/recovery parity, SP-04L/M actual preflight/restore, SP-04N/O/P/Q/R regression and all three SP-04S real artifact restore markers, fresh MFA, three workflow integration tests. Only additive assertions in the original SP-04T test file; no adapter/workflow or prior checks weakened.

Markers: SP-04T_SQL_SESSION_BINDING_UNIQUE_PASS, SP-04T_DIRECT_CTE_RACE_UNKNOWN_SOURCE_PASS, SP-04T_ATOMIC_RESERVATION_RECEIPT_PASS, SP-04T_RECONNECT_EXACT_BINDING_CONFLICT_PASS, SP-04T_ROLLBACK_FLOOR_AND_JOURNAL_PASS.

Code and evidence: one data-modifying CTE (conditional floor UPDATE WHERE source_id and last_sequence<candidate, followed by receipt INSERT SELECT from the UPDATE RETURNING) in one SQL statement; no journal UPDATE/DELETE in adapter, only floor UPDATE and receipt INSERT/read. The fixture has PRIMARY KEY(operation_id) and UNIQUE(source_id,sequence); actual duplicate source/sequence INSERT and duplicate operation_id at higher sequence denied with SQLSTATE 23505; conflict leaves complete floor/journal fixture snapshot unchanged. Distinct pg_backend_pid values, two scoped non-mutating verifications, concurrent commands exactly one commit/receipt; direct competing CTE calls exactly one true and one false, no implicit unknown-source registration, separate source advancement. Receipt row matches original authenticated source/tenant/key/sequence and SHA-256 of signed payload after caller manifest/envelope mutation. **Operation ID is caller-supplied, captured and uniqueness-bound to the authenticated payload receipt; it is not itself a field signed by the attestation.** No assertion that the receipt itself has an independent signature, provenance, or arbitrary-admin immutability.

Reconciliation after actual successful local SQL commit, deliberately discarded acknowledgement and client reconnect: exact binding CONFIRMED, same-sequence changed signed payload or higher sequence CONFLICT, no matching row UNCONFIRMED, closed connection UNAVAILABLE; every receipt state explicitly target UNKNOWN. Actual interrupted local transaction rolls back both floor and journal, exact snapshot unchanged; transaction-local receipt visibility is not durable commit proof. No target restore invocation or automatic replay/recovery inferred. No actual ambiguous network commit was induced.

PR #61 sole Draft/unmerged. OPEN: external trust anchor/source provenance (SP-04L UNVERIFIED_SOURCE), owner authorization source, durable generation rollback prevention, external key custody and operational rotation, real trusted timestamp/distributed sequence service, server crash/restore rollback and actual ambiguous commit/reconciliation/outage recovery, immutable storage under arbitrary DB administrator access, cross-service revocation races, global restore/sequence transactional coordination and operational recovery, journal integration into restore/runtime or production, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL evidence. Synthetic keys/policy/DB not provenance. No main/production changes, merge, deployment, live application GitHub/provider access, or agent execution.

**Next SP-04U:** offline journaled restore coordination requiring both fresh acknowledged reservation and independently read exact receipt before target; simulated lost acknowledgement must not automatically invoke target even if receipt confirmed. Explicitly separate receipt evidence and target state, exercise actual disposable SQL target callbacks and preserve SP-04S real pg_restore regression.
