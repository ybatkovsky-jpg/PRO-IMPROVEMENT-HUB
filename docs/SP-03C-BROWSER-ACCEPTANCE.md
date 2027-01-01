# SP-03C — Browser workspace and end-to-end acceptance

Status: **IN PROGRESS** — first browser workspace slice implemented and exact-head CI verified. PR #33 remains Draft.

## SP-03C — owner browser path through READY (2027-01-01)

Draft PR #33, implementation `51980f3bb3e2a6faebe059d79466808a67a6ec92`, [CI #301](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53137177787) SUCCESS. Lint, typecheck, build, 86/86 unit tests, 3/3 integration tests, PostgreSQL restore and fresh HTTPS MFA login passed.

Chrome verified feedback intake and a separate request draft, specification, owner approval, work-item POST 201, READY and board visibility. Runs #297–298 timed out on task visibility. After synchronizing on persisted approval, #300 passed this path but failed the role audit. The test now checks the worker's initial implementer role before verifying implementer → analyst → no access, session revocation and demotion.

Full SP-03C remains OPEN. Feedback linkage, evidence, independent review, final owner decision, role matrix and recovery scenarios still need browser acceptance. No merge, deployment or pilot. External security review and owner gates remain open.

## First slice evidence

- Implementation SHA: `0f5d7968f02a6d639dee91a5e5acdaf02612ba37`
- Draft PR: #33, stacked on SP-03B.7 / PR #32.
- CI #278 / run `53049312898`: **SUCCESS** on the exact HEAD.
- Dependency audit: 0 vulnerabilities; lint, TypeScript and production build PASS.
- Unit tests: 86/86 across 12 files.
- HTTPS marker: `SP-03C workspace, feedback inbox, request dossier, work board and audit UI PASS`.
- Existing SP-03B.6 positive owner acceptance and SP-03B.7 audit role/tenant HTTPS markers PASS.
- PostgreSQL restore: 26/26; restored-cluster HTTPS MFA login/demotion/logout PASS; SP-03A PostgreSQL workflow invariants PASS; workflow integration tests 1/1.

## Implemented first slice

- Authenticated workspace shell and product context.
- Feedback inbox with source-aware intake form and original-text preservation.
- Request registry with role-aware request-draft visibility.
- Request dossier showing request state separately from work-item state, requirement versions, criteria, work items, dependency/evidence/review/owner-decision references.
- Request-scoped read-only work board.
- Role-gated GET-only audit history with filters and cursor navigation.
- Real HTTPS browser test visits the workspace, feedback inbox, request registry, request dossier, work board and audit UI using the synthetic owner session.
- Login page exposes workspace entry to authenticated users; owner management entry remains owner-only.

## Remaining SP-03C work — OPEN

1. Verify feedback-to-request linkage, idempotency, replay and conflict feedback.
2. Exercise stale versions and repeated owner approval.
3. Verify implementer transitions and stale-version handling.
4. Add append-only evidence submission, independent review and owner-decision UI; preserve reviewer/implementer and owner/implementer separation.
5. Exercise the complete UI critical path from feedback to owner decision.
6. Browser role matrix for owner, analyst, implementer, reviewer and contributor; verify hidden/disabled actions match server authorization.
7. Mobile viewport and explicit loading/empty/error/offline/forbidden/conflict/success tests; pagination continuation and session-expiry recovery.

## Preserved gates

No invented API contract, mock workflow success, body-supplied actor or client-side authority. All mutations remain server-authorized and use idempotency keys. Evidence/audit remain append-only; request and work-item statuses remain separate.

No merge to `main`, production migration/deployment, live credentials or pilot. Independent external security review and owner operational gates remain OPEN.
