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


## SP-03B.1 request collection API — technical acceptance — 2027-01-01

**ACCEPTED WITH CONDITIONS — GET/POST `/api/v1/requests` collection only. Overall SP-03B remains IN PROGRESS.**

Exact implementation HEAD `99a4d15043fd50ea2b416f0515c3deec957cf332`; PR #22 CI #145 / run `53030540050` SUCCESS. Audit 0; lint/typecheck/build PASS; 85/85 unit tests across 12 files; PostgreSQL service integration 3/3; SP-03A DB invariants; HTTPS browser/security matrix; 26/26 restore and restored MFA login/demotion/logout PASS.

Verified: create 201, same-key replay 201 returns same request ID, changed payload 409, list 200, one request row and one audit event, forged scope 400, cross-tenant 404, global/source quota counter 4 attempts. Migration `010-request-api-rate-limit.sql` adds only the new request quota route (120/min global, 40/min per trusted source). Request, audit and idempotency result commit through one transaction. No generic status PATCH.

The remainder of SP-03B is OPEN: request detail/transition commands, requirement versions and owner approval, feedback annotations/links, work items/dependencies, evidence/review, owner decisions and audit read APIs. Full role matrix, concurrent duplicate API requests and route-family negative tests remain mandatory. No production exposure authorized.


## SP-03B.2 requirement version and owner approval API — exact-head acceptance — 2027-01-01

**Verdict: ACCEPTED WITH CONDITIONS — requirement version GET/POST and owner approval POST only, isolated synthetic prototype. Overall SP-03B remains IN PROGRESS.**

- Exact CI-tested implementation HEAD: `7203c0911ead547f965ead336e7611f15451b2c8`.
- PR #23 CI #152 / run `53032090149` — SUCCESS on exact SHA.
- Dependency audit: 0 vulnerabilities; lint, TypeScript, unit tests and production build PASS. Unit suite 85/85 across 12 files. PostgreSQL domain-service integration 3/3.
- HTTPS browser marker `SP-03B requirement version create/replay/conflict/list and owner approval atomicity PASS`: requirement POST 201; identical key/payload replay 201 returns same version ID; changed payload with same key 409; GET list 200 returns acceptance criteria; owner approval 201; approval replay returns same result; exactly one requirement-version-create audit, one approval audit and one approval row.
- Migration `db/011-requirement-api-rate-limit.sql` adds the dedicated `requirement` quota route (90/min global, 30/min per trusted source); existing limits unchanged.
- Least privilege: API role has no UPDATE on `hub_requirement_version` or `hub_requirement_approval`; approval reads the immutable version without row-lock privilege after taking the scoped request row lock. Request row serialization preserves version/approval ordering. No version update/delete endpoint.
- Restore: all 26 tables PASS; restored-cluster HTTPS MFA login, demotion and logout PASS; SP-03A PostgreSQL workflow invariants PASS.
- CI #151 / run `53031776226` failed because `SELECT ... FOR SHARE` on immutable `hub_requirement_version` required UPDATE privilege absent by design; changed to plain SELECT under the existing locked request transaction and added explicit no-UPDATE privilege assertions. No permission grants or guards were weakened.
- Acceptance scope limited to requirement version list/create and owner approval. Multi-version stale approval, non-owner API denial, concurrent duplicate submission and rollback proofs remain required before this route family is fully closed. Request transition commands, work-item/evidence/review/owner-decision/audit APIs and feedback annotation/link APIs remain OPEN.
- PR #23 remains Draft; no main merge, production migration/deployment, live credentials or pilot. External security review and owner gates remain OPEN.
