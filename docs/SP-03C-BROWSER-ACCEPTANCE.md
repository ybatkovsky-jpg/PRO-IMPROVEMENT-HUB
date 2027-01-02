# SP-03C — Browser workspace and end-to-end acceptance

Status: **ACCEPTED WITH CONDITIONS — isolated synthetic end-to-end technical workflow only.**

## Exact-head acceptance evidence

### Core browser critical path
- Candidate: `6c2c19daf2ef06c0ad29294506761dd18cf61c22`.
- Draft PR #35; verify run [53252232167](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53252232167) — SUCCESS on exact candidate.
- Documentation closure commit: `0606db6b71789f5063908ed46a0578c2349ba9a6`; follow-up run [53252922434](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53252922434) — SUCCESS.
- Dependency audit, lint, typecheck, 99/99 unit tests, production build and complete Chrome/PostgreSQL/restore/fresh MFA job passed.
- Browser verified feedback intake/linkage through ACCEPTED, five roles, mobile, stale-version conflicts, offline retry, expired session, stable cursor pagination, evidence, independent review and owner decision.
- Cursor regression uses 51 records at a shared non-millisecond timestamp and verifies complete duplicate-free traversal in exact database order.

### Dependency authoring UI
- Candidate: `9c4da9362b647ef7525b01d884e4d28154169ade`.
- Draft PR #38; verify run [53254843246](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53254843246) — SUCCESS on exact implementation candidate.
- Documentation closure commit: `aa1f458291c364aa978bad01c1f7b6fcc5e06646`; follow-up run [53255338575](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53255338575) — SUCCESS.
- Owner-only dependency form remains hidden with one work item and appears with two. HTTPS browser creates a BLOCKS edge; HTTP 201 and exact persisted predecessor/successor/type are verified in PostgreSQL. Authenticated implementer can read the dossier but receives no dependency authoring controls.
- Existing API cycle, duplicate, scope, authorization and idempotency checks remain green.

## Technical scope completed
- Feedback inbox and immutable original input.
- Feedback-to-request links and request lifecycle.
- Immutable requirement versions, acceptance criteria and owner approval.
- Work-item creation, assignment, lifecycle transitions and dependency graph.
- Append-only evidence, independent review and owner decision.
- Role-aware workspace, dossier, board and audit UI.
- Five-role authorization, mobile viewport, loading/empty/error/forbidden/conflict/offline/session-expiry handling.
- Cursor pagination with timestamp precision and deterministic tie-breaker.
- PostgreSQL restore and fresh restored-cluster HTTPS MFA login, demotion and logout.

## OPEN external and owner release gates
1. Independent external security review.
2. Actual public reverse-proxy/WAF/DDoS perimeter deployment and external-client boundary test.
3. Owner-approved hosting and data-region decision.
4. Secret/key custody, rotation and recovery runbook.
5. Encrypted off-site backup with owner-approved RPO/RTO and restore drill.
6. DBA-approved retention policy and provisioning.
7. Owner operational and release approval.
8. AUTH-01 PR #36 Windows/PostgreSQL local acceptance remains external PENDING despite CI SUCCESS/CLEAN.

## Boundaries
PR #35 and PR #38 remain Draft and unmerged. No main/production changes, merge, production migration, deployment, live credentials or pilot are authorized by technical acceptance. All CI evidence is synthetic and isolated. External gates remain release blockers.
