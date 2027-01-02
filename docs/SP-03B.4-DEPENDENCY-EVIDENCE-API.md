# SP-03B.4 — Dependency and evidence API contract

Status: Draft implementation slice; PR #25.
Base: PR #24 work-item API; synthetic PostgreSQL/HTTPS only.

## Routes

| Method | Route | Action | Purpose |
|---|---|---|---|
| GET/POST | /api/v1/work-items/[workItemId]/dependencies | product:read / work:create | List and owner-add dependencies |
| GET/POST | /api/v1/work-items/[workItemId]/evidence | evidence:attach | List and append evidence records |

## Invariants

- Work item lookup scoped by organization and product before authorization.
- Dependency addition is owner-only; DB cycle/self-edge guards remain authoritative.
- Evidence recording requires role/assignment policy; principal, org, product and actor are server-derived.
- Evidence is append-only. No update/delete; provenance type distinguishes machine-verified from manual assertion.
- Mutations require same-origin JSON, strict allowlists, bounded body/arrays, idempotency key and bounded trusted-proxy quota.
- Each mutation writes domain row and audit event in one transaction with idempotency response.
- Evidence SHA-256 must be 64 hex chars when present; machine-verified evidence requires tool/command/environment provenance.

## Acceptance

- List only returns dependencies/evidence in scoped work-item context.
- Same-key replay returns same row; changed payload with same key returns 409; one row and one audit event.
- Self dependency, cycle, cross-tenant and guessed IDs are denied.
- Evidence type/provenance/hash validation enforced; append-only DB grants/guards remain.
- Assigned implementer/reviewer/owner role tests; rollback leaves no domain/audit/idempotency partial state.
- Audit/lint/typecheck/unit/build, PostgreSQL, HTTPS Chrome, 26/26 restore and MFA restore tests pass.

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
