# SP-03A — schema and transactional domain services

**Status:** ACCEPTED WITH CONDITIONS for the isolated schema/domain-service prototype at candidate `aab650ef3e96447ded5cd0e6a145aa831436b4d7` (CI #121 / run 53024284875 SUCCESS). Parent-stack correction and exact synchronized-head CI remain a continuation gate before SP-03B implementation proceeds. No production writes.

## Migration 008

Adds tenant-scoped tables:
- immutable original feedback, append-only annotations and feedback/request links;
- improvement request with lifecycle status and optimistic version;
- immutable requirement versions and acceptance criteria;
- owner-only requirement approval for the latest version;
- work items pinned to the latest approved requirement version;
- blocking dependencies with per-product advisory-lock serialization and cycle detection;
- evidence records, independent reviews and owner decisions;
- append-only audit events and idempotency records.

Database guards enforce owner-only approval/decision, reviewer role and implementer separation, latest approved requirement before work creation/start, accepted review before DONE, blocking predecessor completion, legal lifecycle transitions, and append-only evidence/audit. Expired idempotency records may be deleted; unexpired records cannot be changed or deleted.

## Domain service

`src/domain/workflow-service.ts` implements:
- feedback and request creation;
- immutable requirement version creation and owner approval;
- work-item creation and dependencies;
- request/work-item transitions with `expectedVersion`;
- evidence, independent review and owner decision;
- atomic audit append in the same PostgreSQL transaction;
- idempotent command execution with advisory-lock serialization, payload digest matching and replay.

## CI / verification

- Migration 008 is applied in the HTTPS/DB CI harness.
- Restore script includes all workflow tables and compares 26 tables on the separate PostgreSQL 16 target.
- `scripts/workflow-db.mjs` exercises SQL constraints, owner/reviewer guards, dependency cycle prevention, state gates, append-only records, idempotency uniqueness and rollback.
- `workflow-service.integration.ts` exercises service-level transitions, stale-version denial, idempotency replay/conflict/rollback, requirement version supersession and independent reviewer/owner separation.
- CI #91 failed only in the DB fixture because the SQL string used an identifier quote around the password placeholder (`"fixture"`); the fixture was corrected to a bound parameter. CI #91 is not acceptance evidence. The remediation PR reruns the full pipeline.

## Known limits / next SP-03B

- API routes and frontend are not yet implemented.
- Runtime DB grants for workflow tables must be minimal and scoped before API exposure.
- GitHub remains read-only; no AI or production integration.
- The migration must remain isolated until full CI, review and owner release decision.


## CI #98 failure analysis and correction

CI #98 completed all prior checks, 26-table restore and restored MFA login, then failed at the negative TRUNCATE test. PostgreSQL returns SQLSTATE `0A000` (feature_not_supported) when a parent table is referenced by a foreign key and the statement omits its dependent table. The test expected only permission/constraint codes and therefore rejected the correct database guard response. The test now expects this exact SQLSTATE for `TRUNCATE hub_feedback`; it does not weaken the invariant or allow the operation. Full CI rerun required.


## CI #103 failure analysis and correction

CI #103 passed the 26-table restore and restored MFA login, then the workflow DB invariant script exposed a migration trigger defect: `hub_require_owner_actor()` referenced `NEW.version`, but the trigger is attached to `hub_requirement_approval`, which has `requirement_version_id` and no `version` column. The trigger now resolves the selected requirement version by its FK and verifies that its version number is the latest for the same tenant/request. The DB harness now explicitly creates v1 and v2, rejects owner approval of stale v1, approves v2, and rejects non-owner approval. Work items and owner decision use the latest approved version. CI #103 is excluded; full rerun required.


The database integration fixture now creates two immutable requirement versions, gives each its own acceptance criterion, proves the older version cannot be approved, approves only the latest version, and rejects approval by a non-owner. The work items and final owner decision are pinned to the latest approved version.


CI #105 progressed past the latest-version approval trigger and confirmed stale-version rejection and owner-only approval. It then exposed malformed SQL test fixture syntax for evidence commit SHAs and non-referential evidence snapshot IDs. The harness now binds SHA values as parameters and references the actual inserted evidence IDs in review snapshots. Full CI rerun required.


CI #107 passed the migration approval-version guard and restore path but failed the accepted-review fixture because the test driver encoded the supplied evidence snapshot as a JSON scalar. The DB fixture now constructs a JSONB array/object directly in SQL with the exact returned evidence ID; the production trigger remains unchanged and continues to require a non-empty evidence array.


## CI #109 failure and test-discovery correction

The database-level workflow harness passed, including latest-version approval, owner/reviewer separation, evidence snapshots, dependency gates, idempotency and rollback. CI then ran `npx vitest run src/domain/workflow-service.integration.ts`, but Vitest 5 did not treat the file as a test because its name does not match the default `*.test.ts` or `*.spec.ts` convention. This was a test-discovery/configuration failure, not a domain assertion. A dedicated config now explicitly includes the integration file; the full pipeline will rerun it after the DB migration harness.


## CI #110 failure and JSONB binding correction

The dedicated Vitest integration suite was discovered and executed. It exposed two persisted-data contract defects: stringifying JSON before passing it to postgres-js caused the driver to encode the string as a JSON scalar, so object constraints failed on `source_metadata` and `response_body`. The same unsafe pattern was present in requirement scope/assumptions/risk, evidence limitations and review findings/snapshots. Service functions now pass the original typed JS object/array values to the postgres-js JSONB parameter encoder. No DB constraints were loosened.


CI #111 stopped at TypeScript because postgres-js deliberately requires explicit `tx.json(value)` wrappers for object/array parameters. All JSONB writes now use that helper, preserving the database's object/array constraints and avoiding JSON scalar strings. Full CI rerun required.


CI #112 stopped at TypeScript because generic domain inputs (`unknown[]`/records) were not assignable to postgres-js `JSONValue`. A strict normalizer now JSON-serializes and parses inputs before passing them to `tx.json`, rejecting non-serializable values and producing the recursive JSON value type. Full CI rerun required.


## SP-03A remediation candidate acceptance — 2027-01-01

**PR #19: ACCEPTED AS REMEDIATION CANDIDATE, pending integration into PR #17 and synchronized PR #17 CI.**

Candidate `6c316774fcccaaf781b4d4794a5967396625259a`; CI #113 / run 53022352192 — SUCCESS:
- npm audit 0; lint/typecheck/unit/build PASS.
- 78/78 unit tests across 10 files.
- Dedicated workflow-service integration suite: 2/2.
- PostgreSQL workflow invariants PASS.
- HTTPS browser and fail-closed DB checks PASS.
- 26/26 cross-cluster restore tables.
- Restored-cluster HTTPS MFA login, demotion and logout PASS.

The remediation fixes the latest-requirement approval trigger, SQL evidence fixtures, JSONB snapshots and postgres-js JSONB serialization. It does not relax constraints. SP-03A itself remains unaccepted until this candidate is integrated into PR #17's branch and PR #17 receives its own full green CI. External security review remains a separate release gate.


## Final technical acceptance — 2027-01-01

**ACCEPTED WITH CONDITIONS — SP-03A schema/domain services in isolated prototype only.**

Synchronized candidate 8ff8fd0aea42048d9b6d764b4549ec43e8d66fe3; CI #114 / run 53022864700 — SUCCESS. The remediation candidate's CI #113 / run 53022352192 also passed before integration.

- 78/78 unit tests across 10 files; dedicated service integration suite 2/2.
- npm audit 0; lint/typecheck/build PASS.
- PostgreSQL workflow invariants PASS.
- HTTPS browser, DB fail-closed checks PASS.
- 26/26 restore tables; restored-cluster HTTPS MFA login, demotion and logout PASS.

PR #19 was incorporated into PR #17's feature branch by fast-forward and closed as incorporated; neither PR was merged to main. PR #17 remains Draft. Production migrations, live identity/AI/GitHub write integrations and deployment remain out of scope. External security review and owner operational gates remain OPEN.


## Final append-only guard verification gate

The TRUNCATE negative test targets the unreferenced append-only `hub_feedback_annotation` table. The prior `hub_feedback` probe was intercepted by dependent foreign keys (SQLSTATE 0A000) before reaching the append-only trigger. PR #20's only unique change was ported into PR #17; PR #20 is closed as superseded. The CI #114 result applies to the preceding head only; a full CI on the corrected HEAD is mandatory before final SP-03A acceptance.


## Exact-head synchronization checkpoint — 2027-01-01

PR #20 is closed as superseded, not merged. Its only unique implementation change is verified in PR #17: `scripts/workflow-db.mjs` now probes `TRUNCATE hub_feedback_annotation`, an unreferenced append-only table, so the append-only trigger is exercised rather than being pre-empted by a foreign-key restriction on `hub_feedback`.

PR #17 was synchronized with the one parent-only commit from PR #15 using a two-parent commit. Current candidate HEAD: `e8a0c3516b97981416132aad472c10e5fe378cfe`; first parent `6275290fec024ecb576066e905891ace94d0fd5c`, second parent `fe4807ff6e4332fd9d55bc87e70c3634e92e905e`. The tree preserves the SP-03A implementation and current documentation rather than importing stale parent status text.

CI #114 (`53022864700`) is green only on prior head `8ff8fd0aea42048d9b6d764b4549ec43e8d66fe3`. No workflow run or combined status is currently visible for exact HEAD `e8a0c3516b97981416132aad472c10e5fe378cfe`. PR #17 also still reports `mergeable=false`. Accordingly the earlier “Final technical acceptance” section is historical and **superseded**: SP-03A is NOT ACCEPTED until a full green CI on exact HEAD and GitHub confirms the PR is mergeable. No skipped or failed mandatory check may be waived.


## Exact candidate technical acceptance — 2027-01-01

**ACCEPTED WITH CONDITIONS — isolated schema/domain services only.**

Candidate PR #17 HEAD `aab650ef3e96447ded5cd0e6a145aa831436b4d7`; CI #121 / run `53024284875` — SUCCESS. The exact run completed all steps: dependency audit, lint, TypeScript, unit tests, production build and combined HTTPS Chrome/PostgreSQL/restore/MFA step. Evidence in logs:
- 10 test files passed; 78 tests passed.
- Proxy-required default and no-direct-fallback PASS; fail-closed readiness/POST matrix PASS; restricted DB role readiness matrix PASS.
- Bootstrap and recovery Chrome HTTPS PASS; JSON body limits on session/access/owner PASS.
- Operator CLI DB identity/role/confirmation preflight PASS; retention restricted-role preflight PASS.
- Membership/history guards, role assignment/revocation, session revocation, audit, demotion, logout and MFA rotation/rollback PASS.
- Retention preview, bounded cleanup and audit preservation PASS.
- All 26 restore tables emitted PASS; restored-cluster HTTPS MFA login, demotion and logout PASS.
- SP-03A PostgreSQL workflow invariants PASS; dedicated service integration suite 2/2 passed.

PR #15 CI #119 / run `53024215585` failed at `scripts/workflow-db.mjs:15`: the parent branch interpolated `"fixture"` as an SQL identifier, producing SQLSTATE 42703 (`column "fixture" does not exist`). All earlier steps and 26-table restore/MFA completed. The test harness has been replaced on the parent branch with the stronger corrected version already passing in PR #17; CI #122 / run `53024796700` is validating that correction. This is a fixture correction only; no assertion, guard or test has been weakened.

PR #19 remediation and PR #20 append-only probe correction are included in PR #17. PR #20 is closed as superseded. No merge to main, production migration or deployment. Independent external security review and owner operational gates remain OPEN.


## Final synchronized-stack verification — 2027-01-01

**ACCEPTED WITH CONDITIONS — SP-03A schema/domain services in isolated synthetic prototype only.**

- Parent PR #15: HEAD `21f74a669d5916de0fc85daf462a062dd2d62cc1`; CI #125 / run `53025193677` SUCCESS. Unit 76/76, dependency audit 0, lint/typecheck/build, HTTPS Chrome/security checks, PostgreSQL workflow DB harness, restore 26/26 and restored MFA PASS.
- Child PR #17: exact synchronized HEAD `ceb6456651a7b2c89113238b8af37989fb972aec`; CI #126 / run `53025503299` SUCCESS. Unit 78/78 across 10 files, service integration 2/2, dependency audit 0, lint/typecheck/build, PostgreSQL workflow invariants, HTTPS browser/security matrix, restore 26/26 and restored MFA/demotion/logout PASS.
- CI #119 and #122 are failed historical runs, explicitly excluded. #119's fixture quoting and #122's stale `NEW.version` trigger reference were corrected. The corrections preserve/strengthen test coverage.
- PR #17 is synchronized with PR #15 (33 ahead, 0 behind) and both PRs are mergeable. No main merge, production migration or deployment. External security review and owner operational gates remain OPEN.
