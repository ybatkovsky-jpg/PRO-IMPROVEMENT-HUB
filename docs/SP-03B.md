# SP-03B — versioned API and resource authorization

**Status:** IN PROGRESS on synchronized branch `spike/sp-03b-api-authorization`; Draft PR #21.
**Dependency:** SP-03A ACCEPTED WITH CONDITIONS at PR #17 exact candidate `ceb6456651a7b2c89113238b8af37989fb972aec`; CI #126 / run `53025503299` SUCCESS. This branch is synchronized to the latest SP-03A tree.
**Environment:** disposable PostgreSQL only. No production/main/live integrations.

## Objective

Expose the SP-03A transactional workflow through versioned REST endpoints while preserving the verified identity boundary, deny-by-default authorization and tenant/product isolation. Browser input must never establish actor identity or authorize resource access.

## Scope

- Versioned API under /api/v1.
- Load verified principal from existing server-side session service only.
- Call authorize() for every operation and enforce scoped SQL lookups for org/product/request/work item.
- Named command endpoints for lifecycle transitions; no generic status PATCH.
- Stable error envelope with request/correlation ID and safe messages.
- Request-body limits and method/content-type validation.
- Runtime DB role receives only required table/column privileges; no owner-level DDL, no broad table grants.
- Audit remains atomic with each successful mutation.
- No GitHub writes, AI-provider calls, agent execution or production data.

## Resource/route families

1. Feedback: create, list/search scoped, annotate, link to request. Original feedback immutable.
2. Requests: create, read, list, transition command.
3. Requirements: create immutable version, list versions, owner approve exact latest version.
4. Work items: create, list/read, add dependency, transition command.
5. Evidence/review: append evidence, independent reviewer submits review, owner records decision.
6. Audit: read-only scoped timeline; no update/delete API.

Every route must:
- reject missing/invalid session (401);
- reject unauthorized role/action (403);
- return 404 for out-of-scope resource without confirming cross-tenant existence;
- validate path/body/query schemas and reject unknown fields;
- pass tenant/product IDs from verified principal/resource context, never trust body-supplied scope;
- use transactions and expectedVersion where applicable;
- return 409 for stale version/idempotency conflict;
- return 429/503 fail-closed when policy/quota/database guard requires.

## Acceptance criteria

- [ ] Route inventory and API contract documented for every endpoint/method.
- [ ] Every route proves verified principal and calls authorize(); no direct user ID/org/product from request body.
- [ ] Cross-org and cross-product negative tests for each resource family, including guessed valid UUIDs.
- [ ] Role matrix: owner, analyst, implementer, reviewer, contributor, unauthenticated and revoked membership.
- [ ] Reviewer cannot review own implementation; owner decisions are owner-only.
- [ ] Transition routes use named commands + expectedVersion; arbitrary status updates rejected.
- [ ] Successful mutation and audit append commit atomically; rejected commands leave both unchanged.
- [ ] Idempotency replay returns same result without duplicate domain/audit rows; changed payload returns 409.
- [ ] Input validation, 16 KiB or tighter route-specific limits, content-type and method checks.
- [ ] Stable error envelope; no SQL, secrets, stack traces or cross-tenant existence leaks.
- [ ] Runtime DB role is non-superuser and has least-privilege grants; negative privilege tests for DDL, cross-tenant reads/writes and audit mutation.
- [ ] CI: npm audit, lint, typecheck, unit, production build, HTTPS Chrome, PostgreSQL API integration, restore 26/26 tables and restored MFA login.
- [ ] Evidence exact SHA, CI run, counts and skipped tests; no mandatory skip.
- [ ] Docs include endpoint table, role/action matrix, data scoping, error contract and operator notes.

## Explicit non-goals

No UI package (SP-03C), attachments, AI/agent runtime, GitHub write integration, external identity provider, public deployment or production migration. External security review and owner release gates remain separate.


## Initial implementation — feedback vertical slice

Implemented shared API helpers in `src/security/api.ts` and GET/POST `/api/v1/feedback?productId=...`.

Security contract:
- principal resolved from the server-side MFA session cookie; no browser-supplied actor/org identity;
- product existence checked within principal organization before authorization; cross-org IDs return indistinguishable 404;
- every operation invokes authorize();
- mutation requires exact HUB_ORIGIN and application/json;
- request body capped at 16 KiB, rejects unknown keys and scope/actor injection;
- stable error envelope with generated request ID and no-store headers;
- CI runtime receives scoped workflow table grants; append-only tables have no UPDATE/DELETE/TRUNCATE grant.


## Synchronized baseline and current validation — 2027-01-01

- Parent baseline: PR #17 SP-03A accepted-with-conditions, exact CI candidate `ceb6456651a7b2c89113238b8af37989fb972aec` / CI #126 / run `53025503299` SUCCESS. No main merge or deployment.
- Draft PR: #21. The branch has been synchronized to the current SP-03A tree while preserving the feedback vertical slice and browser harness.
- Previous CI #115 / run `53023654975` passed on older candidate `c7586b2`, but it predates the final branch synchronization and documentation/test-fixture changes. It is not current-head evidence. New full CI is required on the synchronized PR #21 HEAD.
- Implemented scope remains limited to feedback GET/POST. Request/requirements/work-item/dependency/evidence/review/owner-decision/audit read APIs and command APIs remain unimplemented and OPEN.


## CI #128 failure analysis and correction — 2027-01-01

The synchronized branch's CI #128 passed dependency audit, lint, typecheck, unit tests, production build and the SP-03B feedback API browser scenarios. The combined browser/database step then failed at the existing scoped-history fixture assertion: it expected 4 exported operator events but the database contained 3. The second synthetic organization bootstrap does not create an operator event; the prior expected value of 4 was incorrect. The harness now verifies the export count equals the actual `hub_operator_event` count for the test organization and separately asserts the known scenario count of 3. This corrects the fixture oracle; no product guard, role check or negative test is weakened. Full CI rerun on the new exact HEAD is required.


## CI #130 failure analysis and migration correction — 2027-01-01

The synchronized branch's CI #130 passed dependency audit, lint, typecheck, unit tests and production build. The HTTPS browser step failed on the first feedback POST: the existing `hub_request_window_route_check` rejected route `feedback`, so the shared quota middleware correctly failed closed with HTTP 503. This exposed a schema allowlist omission, not an API authorization defect.

Added migration `db/009-feedback-rate-limit.sql` to extend the existing route allowlists on `hub_request_window`, `hub_source_window` and `hub_denial` with `feedback`. Existing global/per-source limits, counters, denial aggregation and retention behavior are unchanged. The browser harness now applies migration 009 and explicitly proves a missing trusted-proxy assertion is denied with 403; valid requests continue through the signed proxy and bounded quotas. Full CI rerun required.


## CI #130 failure analysis and migration correction — 2027-01-01

The synchronized branch's CI #130 passed dependency audit, lint, typecheck, unit tests and production build. The HTTPS browser step failed on the first feedback POST: the existing `hub_request_window_route_check` rejected route `feedback`, so the shared quota middleware correctly failed closed with HTTP 503. This exposed a schema allowlist omission, not an API authorization defect.

Added migration `db/009-feedback-rate-limit.sql` to extend the existing route allowlists on `hub_request_window`, `hub_source_window` and `hub_denial` with `feedback`. Existing global/per-source limits, counters, denial aggregation and retention behavior are unchanged. The browser harness maps the URL pathname (including query strings) to the signed proxy route, verifies valid source accounting, rejects an invalid HMAC with 403, and confirms production proxy configuration fails closed when the key is absent. Full CI rerun required.


## Feedback vertical slice — current technical acceptance — 2027-01-01

**ACCEPTED WITH CONDITIONS — feedback GET/POST and shared API boundary only.**

Exact PR #21 HEAD `05b7fde3eaee46f664bc59d254302940be146d7b`; CI #135 / run `53027881162` — SUCCESS. Audit 0; lint/typecheck/build PASS; 85/85 unit tests across 12 files; PostgreSQL workflow invariants PASS; service integration 2/2; HTTPS Chrome/security matrix PASS; 26/26 restore tables and restored MFA login/demotion/logout PASS.

Feedback-specific verified markers: create/list, authenticated principal, unauthenticated 401, cross-tenant 404, forged body scope 400, invalid proxy HMAC 403, missing production proxy key 503, global/per-source quota accounting, append-only audit path and strict input validation. Migration `009-feedback-rate-limit.sql` extends the existing route allowlists only; quotas are unchanged.

This does not accept the rest of SP-03B. Feedback annotations/links, requests, requirements, work items, dependencies, evidence, independent reviews, owner decisions and audit read APIs remain OPEN. API-level idempotency, expired-key reclamation and replay/rollback proof remain mandatory. No production exposure or release is authorized.


## SP-03B idempotency hardening — implementation in progress — 2027-01-01

The shared `executeIdempotent` helper had a defect: it read `existing.expires_at` without selecting that column. Expired keys therefore were not reclaimed before payload comparison. The helper now selects the row ID and expiry, deletes only expired rows (the DB guard still protects unexpired rows), and then executes the new mutation. A PostgreSQL integration test seeds an expired record with a valid created_at/expiry ordering and proves the key is reclaimed and the new operation executes exactly once.

Feedback POST now requires a bounded `Idempotency-Key`, stores the result and audit mutation in the same transaction, replays the original response for identical payloads, and returns 409 for a changed payload under the same key. Browser acceptance asserts replayed item identity, one feedback row, one audit event, conflict denial and quota accounting. Full CI rerun required.


## Least-privilege idempotency correction — 2027-01-01

The API runtime role has SELECT/INSERT/DELETE on `hub_idempotency` but intentionally no UPDATE privilege; the database trigger rejects mutation of unexpired keys. `executeIdempotent` already acquires a transaction-scoped advisory lock keyed by organization, actor, idempotency key and operation, which serializes concurrent uses. Removed the unnecessary `SELECT FOR UPDATE` so the API does not require UPDATE privilege. Unique constraint remains the final race guard; expired-key DELETE remains protected by the database trigger. Browser harness now asserts the runtime role has no UPDATE privilege and still completes create/replay/conflict successfully. Full CI rerun required.


## CI #139 failure analysis and transaction-boundary correction — 2027-01-01

CI #139 passed audit, lint, typecheck, unit tests and production build but the first idempotent feedback POST returned 503. The route wrapped `executeIdempotent` in an outer transaction and called `createFeedback`, which itself opened another transaction. To make the transaction boundary explicit and avoid nested transaction semantics, the domain service now exposes `createFeedbackInTransaction(tx, input)`; the ordinary service wrapper still opens its own transaction, while the idempotent route writes feedback and audit directly through the caller's transaction. The idempotency record is inserted in that same outer transaction. The route maps typed WorkflowError values to 409 and emits only sanitized error name/code/message to CI logs for unexpected failures; production responses remain generic 503. Full CI rerun required.


## API-level idempotency — verified with conditions — 2027-01-01

**ACCEPTED WITH CONDITIONS — feedback mutation idempotency only.**

Exact PR #21 HEAD `6d4f17ad4f2aa6513e4eeccdafb7d8045a730fdd`; CI #140 / run `53029504099` SUCCESS. Unit 85/85, dedicated service integration 3/3, audit 0, lint/typecheck/build, HTTPS Chrome/security matrix, PostgreSQL workflow invariants, 26/26 restore and restored MFA login/demotion/logout PASS.

Verified: expired idempotency keys are reclaimed before digest comparison; same key/same payload replays the original response; same key/different payload returns 409; one feedback record and one audit event remain; `hub_ci_web` has no UPDATE privilege on `hub_idempotency`. Advisory transaction lock serializes the idempotency tuple and the unique constraint remains the final race guard. Feedback and audit writes plus idempotency response are atomic through `createFeedbackInTransaction`.

The earlier CI #139 503 was resolved by removing nested transaction creation from the idempotent callback. CI #140 is the current evidence. API-level concurrent duplicate submission and all remaining SP-03B resource/command routes remain OPEN. No production exposure is authorized.


## Concurrent API idempotency — implementation in progress — 2027-01-01

The next browser scenario submits two identical feedback mutations concurrently with the same idempotency key through separate HTTP requests. It asserts both receive 201 and the same resource ID, while the database contains exactly one feedback row, one audit event and one idempotency record for that key. This verifies that PostgreSQL transaction-scoped advisory locks serialize independent requests, not merely sequential retries. Full CI is required.


## CI #144 failure analysis and fixture correction — 2027-01-01

The concurrent duplicate feedback browser requests both returned 201 with the same item ID; the subsequent checks confirmed exactly two feedback rows and two `feedback.create` audit events across the original and concurrent keys. The harness then raised `ReferenceError: ownerId is not defined` while querying the idempotency-record count. This was a missing test-fixture variable, not an API or lock failure. The harness now resolves the owner account ID from the synthetic organization membership before the scenario and uses it in the scoped idempotency assertion. No product checks are weakened; full CI rerun required.


## Concurrent API idempotency — verified — 2027-01-01

**ACCEPTED WITH CONDITIONS — feedback mutation idempotency, including concurrent duplicate requests.**

Exact PR #21 candidate `c4ba465edbc45586bc899f670e7211001dae8aa6`; CI #146 / run `53030771141` SUCCESS. Unit 85/85, service integration 3/3, dependency audit 0, lint/typecheck/build, PostgreSQL workflow invariants, HTTPS browser/security matrix, 26/26 restore and restored MFA PASS.

The concurrent browser scenario sent two simultaneous POSTs with identical actor/org/operation/idempotency key/payload. Both returned HTTP 201 with the same feedback ID. Database assertions confirmed exactly one feedback row, one `feedback.create` audit event and one idempotency record for that concurrent key. Sequential replay, changed-payload 409, expired-key reclamation and runtime no-UPDATE privilege are also verified.

CI #144 failed only because the browser fixture had not loaded `ownerId` for its final idempotency-row count assertion; the fixture was corrected and the full exact-head CI #146 passed. No product or security checks were weakened.

Remaining SP-03B resource and command routes are still OPEN; this acceptance does not imply overall SP-03B completion or production authorization.


## SP-03B requests and requirements API — implementation in progress — 2027-01-01

Added versioned API routes for request create/list/detail and requirement-version list/create/owner-approve. All mutations require Idempotency-Key, execute through transaction-scoped service functions, and use the shared fail-closed trusted-proxy/global/source quota middleware. The request route receives its own `requests` quota label through migration `db/010-requests-api-rate-limit.sql`; existing limits are unchanged. Browser tests cover request create/replay/conflict/list/detail, requirement version create/replay/list, owner approval/replay, one row/one audit invariants and exact quota counters. Full CI on the current exact HEAD is required.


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


## Feedback annotations and request links — implementation in progress — 2027-01-01

Added `GET /api/v1/feedback/{feedbackId}`, `POST /api/v1/feedback/{feedbackId}/annotations` and `POST /api/v1/feedback/{feedbackId}/links`. Reads are tenant/product scoped; annotation requires `feedback:annotate`; linking requires `request:draft` and verifies the target request belongs to the same organization/product. Both mutations require Idempotency-Key and write the append-only annotation/link plus audit in the same transaction. Browser tests cover create/replay/detail readback and exactly one annotation/link/audit record. Full CI on exact current HEAD required.


## Feedback annotation and request-link APIs — verified with conditions — 2027-01-01

Exact PR #21 candidate `93deb809e5cc07b3f25d06ea22790643ad69ad26`; CI #165 / run `53033971030` SUCCESS. Unit 85/85, PostgreSQL service integration 3/3, audit 0, lint/typecheck/build, HTTPS browser/security matrix, 26/26 restore and restored MFA PASS.

Verified: feedback detail GET with tenant/product-scoped annotations and linked request summaries; append-only annotation POST authorized by `feedback:annotate`; link POST authorized by `request:draft` with same-org/product target lookup; idempotent replay; one annotation/link row and one audit event per command. Composite foreign keys and append-only triggers remain active. No new DB grants or migrations were needed.

Overall SP-03B remains IN PROGRESS. Request lifecycle transitions, work items, dependencies, evidence, independent reviews, owner decisions and audit read APIs remain OPEN.


## Request lifecycle transition API — implementation in progress — 2027-01-01

Added `POST /api/v1/requests/{requestId}/transition`. The command requires expectedVersion, a named RequestStatus, a reason and Idempotency-Key. It delegates to a transaction-scoped domain command, checks the current state and optimistic version, writes the transition and audit atomically, and never exposes arbitrary status PATCH. Transitions into APPROVED, REJECTED, OWNER_ACCEPTANCE, ACCEPTED and CLOSED require the owner-only `request:approve` action; other legal transitions use `request:draft`. Browser acceptance covers DRAFT→TRIAGE→ANALYSIS→READY_FOR_SPECIFICATION→OWNER_REVIEW→APPROVED, same-key replay and stale-version 409 with no state/audit mutation. Full exact-head CI required.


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

**Verdict: ACCEPTED WITH CONDITIONS — work-item list/create and expected-version transition slice only, isolated synthetic prototype. Overall SP-03B remains IN PROGRESS.**

- Exact CI-tested implementation HEAD: `c32f133e491e32fb21848d474609d8f80468d239`.
- Draft PR #24 CI #181 / run `53035735890` — SUCCESS on exact SHA.
- Dependency audit: 0 vulnerabilities; lint, TypeScript, unit tests and production build PASS. Unit suite 85/85 across 12 files. PostgreSQL domain-service integration 3/3.
- HTTPS browser markers PASS: request lifecycle reaches APPROVED; work-item create 201, same-key replay 201 returns same ID, changed-payload conflict 409, scoped list 200; TODO→READY and READY→IN_PROGRESS transitions; transition replay; stale expectedVersion 409; final row status IN_PROGRESS/version 3; exactly one create audit and two transition audit events; workItems quota 7 attempts/2 denials; nested signed-proxy route maps to dedicated workItems quota.
- All 26 restore tables PASS; restored-cluster HTTPS MFA login, demotion and logout PASS; SP-03A PostgreSQL workflow invariants PASS. Existing feedback annotations/links, request/requirements APIs and security markers also pass on this stack.
- CI #178 / run `53035414552` exposed a genuine precondition in the synthetic scenario: work-item creation correctly failed closed while the request was still DRAFT. The browser test now drives the owner-authorized lifecycle DRAFT→TRIAGE→ANALYSIS→READY_FOR_SPECIFICATION→OWNER_REVIEW→APPROVED before creating work. No DB trigger, approval guard or API authorization was relaxed.
- Acceptance scope limited to work-item list/create and READY/IN_PROGRESS transitions. Assigned-implementer negative/positive matrix, dependency APIs, evidence recording, independent review, DONE gate and owner decision APIs remain OPEN.
- PR #24 remains Draft and mergeable. No main merge, production migration/deployment, live credentials or pilot. External security review and owner operational gates remain OPEN.


## SP-03B.4 — dependency and evidence API slice

Draft PR #25 (`spike/sp-03b-dependency-evidence-api`) builds on PR #24's accepted work-item list/create/transition APIs.

- GET/POST `/api/v1/work-items/[workItemId]/dependencies` — list scoped dependencies; owner-only idempotent dependency creation. DB rejects self-links and cycles; no dependency update/delete.
- GET/POST `/api/v1/work-items/[workItemId]/evidence` — list append-only evidence; record evidence with evidence/provenance type, tool/source/command, target commit, environment, exit code, artifact SHA-256 and limitations. Session actor and org/product/work-item are server-derived.
- Both mutation families use transaction-aware service functions, idempotency and append-only audit in the same transaction. Evidence requires evidence:attach and assigned implementer/reviewer/owner policy.
- Acceptance: same-key replay, changed-payload 409, one evidence/dependency row and audit, cross-tenant 404, cycle/self dependency denial, invalid SHA/type denial, assigned-role negative tests, 26-table restore and existing HTTPS/DB gates.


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

**ACCEPTED WITH CONDITIONS — tested independent review API and non-final owner decision slice.** Implementation SHA `3334174607683bc8b59dc3101b8bc9f78a20e6fa`; Draft PR #29; CI #231 / run `53040896136` SUCCESS on exact HEAD.

- 0 dependency vulnerabilities; lint/typecheck/build PASS; 85/85 unit tests across 12 files.
- HTTPS marker PASS: `SP-03B independent review, self-review denial, DONE gate and owner decision API PASS`. Browser tests cover accepted review, evidence ID scope, evidence target-commit equality, self-review denial, DONE-before-review denial, DONE-after-review, owner decision DEFER create/list/replay, self-acceptance denial and ACCEPT-before-OWNER_ACCEPTANCE denial.
- PostgreSQL restore 26/26, restored-cluster HTTPS MFA login/demotion/logout PASS, SP-03A workflow invariants PASS, workflow integration tests 3/3.
- Reviewer != implementer; accepted evidence snapshots must be scoped to the reviewed work item and match reviewedCommitSha. Owner decision linked to exact requirement version; final acceptance requires owner/implementer separation across all work items.
- **Open condition:** positive end-to-end HTTP path for ACCEPT/ACCEPT_WITH_CONDITIONS through OWNER_ACCEPTANCE to request ACCEPTED remains OPEN. DB/domain guards pass, but full owner-acceptance HTTP scenario is not yet accepted. Audit read APIs, broader concurrency/rollback/tenant-negative API coverage and external security review remain OPEN.
- PR #29 remains Draft; no main merge, production deployment, live credentials or pilot. Owner operational gates remain OPEN.

## SP-03B.6 audit read API and final owner acceptance — ACCEPTED WITH CONDITIONS — 2027-01-01

Implementation SHA `3aac564bd32f15cdf478f5573b05b46f3a01108e`; Draft PR #31; CI #236 / run `53042563539` SUCCESS on exact HEAD; verify job `164245386226`.

- 0 dependency vulnerabilities; lint/typecheck/build PASS; unit tests 86/86 across 12 files.
- HTTPS PASS: positive owner acceptance through DONE, OWNER_ACCEPTANCE, ACCEPT_WITH_CONDITIONS and request ACCEPTED; audit feed scope, filters, stable cursor and validation.
- PostgreSQL restore 26/26; restored-cluster HTTPS MFA login/demotion/logout and SP-03A workflow invariants PASS.
- Conditions OPEN: HTTP audit role matrix and cross-product negative tests, broader cursor tampering/concurrency coverage, external independent security review and owner operational gates.


- Draft child PR #31, branch `spike/sp-03b-audit-final-acceptance`, stacked on PR #29.
- Adds GET-only product-scoped audit feed with owner/reviewer authorization, validated cursor pagination, paired target filters and bounded page size. Audit table remains append-only; no write endpoint.
- Adds full synthetic HTTP acceptance path: request approval → assigned implementation → machine evidence → independent review → DONE → OWNER_ACCEPTANCE → owner ACCEPT_WITH_CONDITIONS → request ACCEPTED.
- Adds owner/reviewer vs analyst/implementer/contributor role matrix, stable cursor/filter validation, and migration `012-audit-product-cursor.sql`.
- Exact-head CI and browser/PostgreSQL evidence pending. No acceptance yet; main/production/live pilot untouched.

## SP-03B.6 audit read and final owner acceptance — exact-head acceptance — 2027-01-01

**ACCEPTED WITH CONDITIONS — synthetic audit read and final owner acceptance API slice.** Draft PR #31 exact HEAD `3aac564bd32f15cdf478f5573b05b46f3a01108e`; CI #241 / run `53042563539` SUCCESS on exact SHA.

- GET-only product-scoped audit feed; owner and reviewer read allowed, analyst/implementer/contributor denied by policy tests. Opaque cursor pagination (created_at/id), paired target filters, action filter, invalid cursor/filter denial. Metadata/digests only; no raw payloads.
- Migration `012-audit-product-cursor.sql` adds bounded feed index. No audit mutation API; append-only table unchanged.
- Full HTTPS owner acceptance path PASS: request approved, distinct implementer assigned, machine evidence attached, independent review accepted, work item DONE, request OWNER_ACCEPTANCE, owner ACCEPT_WITH_CONDITIONS decision, request ACCEPTED.
- Dependency audit 0 vulnerabilities; lint/typecheck/build PASS; unit tests 86/86 across 12 files; PostgreSQL restore 26/26; restored-cluster HTTPS MFA login/demotion/logout PASS; SP-03A invariants PASS; workflow integration tests 3/3.
- Remaining gates: audit export/advanced retention, external independent security review and production operational gates remain OPEN. PR #31 remains Draft; no main merge, production deployment, live credentials or pilot.
