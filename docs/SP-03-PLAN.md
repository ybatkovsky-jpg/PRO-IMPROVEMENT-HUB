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


## SP-03B.1 request collection API — exact-head acceptance — 2027-01-01

The request collection GET/POST slice is **ACCEPTED WITH CONDITIONS** for the isolated synthetic prototype only. PR #22 exact candidate `99a4d15043fd50ea2b416f0515c3deec957cf332` passed CI #145 / run `53030540050`: audit 0, lint/typecheck/build PASS, 85/85 unit tests, PostgreSQL service integration 3/3, HTTPS browser create/replay/conflict/list, tenant isolation, one-row/one-audit atomicity, 26/26 restore and restored MFA login/demotion/logout. Overall SP-03B remains IN PROGRESS until all route families and role/tenant/idempotency/atomicity requirements pass. No main merge or production rollout.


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
