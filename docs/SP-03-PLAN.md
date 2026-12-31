# SP-03 — Transactional workflow and audit

**Status:** isolated implementation plan; Draft PR #15.  
**Dependency:** SP-02C–K branch stack.  
**Source plan:** `PH-02-TECHNICAL-SPIKE.md`, package SP-03.  
**Environment:** disposable PostgreSQL only. No production data, deployment, connected-product writes or GitHub write integration.

## Objective

Implement the first business-domain workflow in PRO Improvement Hub. The system must preserve original feedback, version requirements, enforce explicit state transitions and record material changes atomically with auditable provenance.

## Scope

- immutable original feedback and separate annotations;
- explicit feedback-to-request relationships;
- improvement requests with independent lifecycle;
- immutable requirement versions and acceptance criteria pinned to an exact version;
- work items with independent lifecycle;
- dependency graph with cycle prevention;
- atomic state transition + append-only audit event;
- idempotent mutation handling;
- optimistic concurrency and stale-write conflict;
- independent reviewer/implementer separation;
- owner acceptance as a separate command.

Out of scope: attachments/object storage, AI provider, agent runtime, GitHub writes, release/deployment, production identity provider and live data.

## Data model

Use `PH-02-DATA-MODEL.md` as the conceptual baseline. Refine the migration design before writing SQL.

1. `hub_feedback`: organization/product scope, source type, immutable original text, reporter, source metadata, created timestamp.
2. `hub_feedback_annotation`: additive context; never rewrites original feedback.
3. `hub_feedback_request_link`: explicit ORIGINATES/SUPPORTS/DUPLICATE_OF/CONTRADICTS/SPLIT_FROM relationship.
4. `hub_improvement_request`: organization/product scope, request key, problem, desired outcome, priority, request status and optimistic version.
5. `hub_requirement_version`: immutable versioned scope, assumptions, open questions, risk, rationale, content digest, author and approval metadata.
6. `hub_acceptance_criterion`: criterion attached to one immutable requirement version, with mandatory flag and verification method.
7. `hub_work_item`: request and requirement-version reference, title, description, role, assignee, status, optimistic version and implementer identity.
8. `hub_work_item_dependency`: predecessor/successor and dependency type; reject self-links and cycles.
9. `hub_audit_event`: actor, organization/product, action, target, before/after digest, reason, correlation ID and timestamp. Append-only for application roles.
10. `hub_idempotency`: organization/actor/key/operation/request digest and stored result, with unique key and bounded expiry.

Tenant-owned foreign keys and queries must include organization/product scope. Use composite foreign keys where possible. Never trust a browser-supplied UUID without a server-side scoped lookup.

## Lifecycle rules

Request lifecycle is independent from work items:

`DRAFT → TRIAGE → ANALYSIS → NEEDS_CLARIFICATION / READY_FOR_SPECIFICATION → OWNER_REVIEW → APPROVED → PLANNED → IMPLEMENTING → TECHNICAL_VERIFICATION → INDEPENDENT_REVIEW → OWNER_ACCEPTANCE → ACCEPTED → CLOSED`.

Alternative outcomes: `REJECTED`, `DUPLICATE`, `DEFERRED`, `BLOCKED`, `RETURNED_FOR_REWORK`, `CANCELLED`.

Work-item lifecycle is separate:

`TODO → READY → IN_PROGRESS → REVIEW → DONE`, with explicit `BLOCKED` and `CANCELLED` paths.

No arbitrary status PATCH. All transitions are named commands validated against current state, actor permissions, exact requirement version and dependency gates.

## Transaction invariants

1. Successful transition and corresponding audit event commit in the same DB transaction.
2. Rejected transition changes neither domain state nor audit history.
3. Every mutation checks `expectedVersion`; stale versions return 409 and do not overwrite newer state.
4. Idempotency key + operation + actor + organization prevents duplicate writes and duplicate audit events on retry.
5. Work cannot start until the exact requirement version is approved.
6. Completing all work items does not automatically accept or close the request.
7. Mandatory criteria belong to the approved requirement version; later drafts cannot rewrite it.
8. Review references exact commit/evidence snapshot and cannot be authored by the implementer of that work item.
9. Owner acceptance is a separate command; it is not inferred from reviewer approval or work-item DONE.
10. Cross-organization and cross-product access is denied even when a caller guesses a valid UUID.
11. Dependency graph rejects self-dependency and cycles in a transaction.
12. Audit records contain digests and metadata, not raw credentials or unredacted sensitive payloads.

## Work packages

### SP-03A — schema and domain service
- Design migrations and composite tenant constraints.
- Implement feedback create/annotate/link with immutable source.
- Implement request creation and requirement versioning/approval.
- Implement request/work-item transition services with transaction + audit.
- Add idempotency and optimistic concurrency.
- Add dependency cycle prevention.
- No UI yet.

### SP-03B — API and authorization
- Versioned REST endpoints under `/api/v1`.
- Load verified principal from current session service.
- Apply `authorize()` and resource-scoped DB lookup to every route.
- Use command endpoints for transitions, never arbitrary status updates.
- Stable error envelope and request ID.
- No GitHub write routes.

### SP-03C — browser acceptance
- Minimal feedback intake, request dossier, work-item board and history.
- Verify owner vs analyst vs implementer vs reviewer behavior.
- Show request status separately from work-item status.
- Show provenance and review evidence references.

## Mandatory verification

- Unit tests for each transition matrix and invalid transitions.
- PostgreSQL integration tests for transaction rollback, audit atomicity, idempotency replay, concurrency/stale version and dependency cycles.
- Cross-org/product negative tests for every resource family.
- Immutable feedback and approved requirement-version tests.
- Reviewer/implementer separation and owner-acceptance separation.
- Browser critical path: feedback → request → requirement draft → owner approval → work item → evidence → independent review → owner decision.
- CI uses a fresh disposable PostgreSQL database; no production migration.
- Record exact SHA, CI run, test counts, artifacts and skipped tests.

## Exit criteria

SP-03 is not accepted until all mandatory invariants and end-to-end browser scenarios pass. Any unimplemented endpoint, missing negative test, skipped mandatory gate or unverified DB behavior remains OPEN. Technical acceptance does not authorize production rollout.


## Implementation status (2027-01-01)

SP-03A implementation and PR #19 remediation are synchronized in PR #17. PR #20's only unique append-only TRUNCATE test correction was ported to PR #17; PR #20 is closed as superseded. CI #114 passed on the preceding head, but a full CI on the corrected exact HEAD and parent-stack synchronization are mandatory before SP-03A is accepted. SP-03B is the next package, but implementation begins only after this exit gate passes.


## Parent/child stack synchronization — 2027-01-01

PR #17 now records PR #15's parent-only commit as its second parent at synchronization HEAD `e8a0c3516b97981416132aad472c10e5fe378cfe`; its tree retains the newer SP-03A implementation and docs. PR #20 is closed as superseded after its unique append-only TRUNCATE test correction was ported. CI #114 is historical evidence for `8ff8fd0`, not the corrected/synchronized head. Exact-head CI and mergeability remain OPEN; do not begin SP-03B implementation or claim SP-03A acceptance until both pass.


## SP-03A acceptance evidence update — 2027-01-01

PR #17 exact candidate `aab650ef3e96447ded5cd0e6a145aa831436b4d7` passed full CI #121 / run `53024284875`: 78/78 unit, 2/2 service integration, PostgreSQL invariants, HTTPS browser/security matrix, 26/26 restore and restored MFA. SP-03A is technically accepted with conditions for isolated schema/domain services only. PR #15 CI #119 exposed a stale SQL test fixture in the parent branch (`"fixture"` quoted as an identifier); corrected without weakening checks and undergoing full CI #122. The stacked PR #17 must be synchronized to the corrected parent and pass a fresh exact-head CI before SP-03B implementation proceeds.


## Final SP-03A acceptance and next-stage gate — 2027-01-01

SP-03A is **ACCEPTED WITH CONDITIONS** for the isolated schema/domain-service prototype only. Parent PR #15 HEAD `21f74a669d5916de0fc85daf462a062dd2d62cc1` passed CI #125 / run `53025193677`; child PR #17 exact synchronized HEAD `ceb6456651a7b2c89113238b8af37989fb972aec` passed CI #126 / run `53025503299`. The child run verified 78/78 unit tests, service integration 2/2, PostgreSQL workflow invariants, HTTPS Chrome/security matrix, 26/26 restore and restored MFA/demotion/logout. Parent run verified 76/76 unit tests and the same parent-level browser/database/restore gates. Historical CI #119/#122 failures are documented and excluded after fixing fixture quoting and approval-trigger version lookup.

PR #17 is 33 commits ahead / 0 behind PR #15; both are mergeable and remain Draft. SP-03B PR #21 may now be synchronized onto this accepted SP-03A baseline. SP-03B still requires its own current-head CI and security tests; SP-03A acceptance does not accept or authorize API exposure, main merge, production migration, deployment or pilot.


## SP-03B feedback API vertical slice — exact-head acceptance — 2027-01-01

The feedback GET/POST slice is **ACCEPTED WITH CONDITIONS** for the isolated synthetic prototype only. PR #21 exact candidate `6d4f17ad4f2aa6513e4eeccdafb7d8045a730fdd` passed CI #140 / run `53029504099`: audit 0, lint/typecheck/build PASS, 85/85 unit tests, PostgreSQL service integration 3/3, SP-03A DB invariants, HTTPS browser/security checks, 26/26 restore and restored MFA login/demotion/logout. Feedback create/replay/conflict/list, single-row/single-audit atomicity, proxy fail-closed, quota counters and cross-tenant/forged-scope denials were verified.

This is not whole SP-03B acceptance. Annotation/link, request, requirement, work-item, dependency, evidence, review, owner-decision and audit APIs remain OPEN. Continue SP-03B API resource families before SP-03C browser acceptance. No main merge, production migration or deployment is authorized.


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
