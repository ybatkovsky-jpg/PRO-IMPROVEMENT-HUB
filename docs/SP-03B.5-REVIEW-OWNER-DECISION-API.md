# SP-03B.5 — Independent review and owner decision API

Status: ACCEPTED WITH CONDITIONS for the tested API slice; Draft PR #29.
Implementation candidate tested: `3334174607683bc8b59dc3101b8bc9f78a20e6fa`.
CI #231 / run `53040896136`: SUCCESS on exact PR HEAD (verify job `164239816684`).

## Routes

| Method | Route | Authorization | Purpose |
|---|---|---|---|
| GET/POST | `/api/v1/work-items/[workItemId]/reviews` | `product:read` / `review:record` | Read and append independent review |
| GET/POST | `/api/v1/requests/[requestId]/owner-decisions` | Owner-only `owner:accept` with work-item context | Read and append request-level owner decision |

GET owner decisions requires a productId query parameter. POST includes workItemId and exact requirementVersionId.

## Accepted tested slice

- Review submission requires work item status REVIEW; reviewer must be owner/reviewer-role and distinct from implementer. Implementer identity comes from the work item, not request payload.
- ACCEPTED review requires reviewed commit SHA and evidence snapshot. Snapshot IDs are scoped to the same work item, organization and product; each evidence record's target commit must equal reviewedCommitSha.
- Evidence ownership and commit mismatch are denied. Self-review is denied. DONE is denied before accepted independent review and succeeds after accepted review.
- Owner decisions are append-only and linked to exact requirement version. Owner identity and work-item implementer context are server-derived. Self-acceptance is denied.
- DEFER decision create/list/replay is verified; ACCEPT before OWNER_ACCEPTANCE is denied.
- Mutations use transaction-scoped domain functions, idempotency and append-only audit. Database guards remain authoritative.

## CI evidence

- CI #231 / run `53040896136` SUCCESS on `3334174607683bc8b59dc3101b8bc9f78a20e6fa`.
- 0 dependency vulnerabilities; lint, TypeScript, build PASS; unit tests 85/85 across 12 files.
- HTTPS marker: `SP-03B independent review, self-review denial, DONE gate and owner decision API PASS`.
- PostgreSQL restore 26/26, restored-cluster HTTPS MFA login/demotion/logout PASS, SP-03A invariants PASS, workflow integration tests 3/3.

## Open conditions

- Positive end-to-end API path for ACCEPT/ACCEPT_WITH_CONDITIONS through OWNER_ACCEPTANCE to request ACCEPTED remains OPEN. Database/domain guards are tested, but the complete owner-acceptance HTTP scenario is not yet accepted.
- Audit read APIs, full role matrix, broader concurrency/rollback/tenant-negative API coverage and external independent security review remain OPEN.
- PR #29 remains Draft. No main merge, production migration/deployment, live credentials or pilot. Owner operational gates remain OPEN.
