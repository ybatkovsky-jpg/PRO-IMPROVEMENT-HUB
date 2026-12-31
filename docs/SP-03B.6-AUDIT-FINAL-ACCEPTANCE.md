# SP-03B.6 — Audit read API and final owner acceptance

Status: ACCEPTED WITH CONDITIONS for the tested synthetic API slice; Draft PR #31.
Exact PR HEAD: `3aac564bd32f15cdf478f5573b05b46f3a01108e`.
CI #241 / run `53042563539`: SUCCESS on exact PR HEAD.

## Implemented

- GET-only `/api/v1/audit-events`, product-scoped and read-only.
- Authorization: organization owner and product reviewer may read; analyst, implementer and contributor denied by policy tests.
- Opaque validated cursor pagination ordered by `created_at DESC, id DESC`; default 50, maximum 100.
- Optional paired `targetType` + `targetId` and action filter. Invalid cursor/filter denied.
- Returns actor/action/target/digest/reason/timestamp metadata only; no raw request bodies or evidence payloads.
- Added migration `012-audit-product-cursor.sql` with product/time/id index.
- Full synthetic HTTP acceptance path: request approval → assigned implementer → machine evidence → independent accepted review → work item DONE → OWNER_ACCEPTANCE → owner ACCEPT_WITH_CONDITIONS → request ACCEPTED.

## Exact-head evidence

- Dependency audit 0 vulnerabilities; lint, TypeScript, build PASS.
- Unit tests 86/86 across 12 files.
- HTTPS markers: `SP-03B.6 positive owner acceptance HTTP path through DONE, OWNER_ACCEPTANCE and ACCEPTED PASS`; `SP-03B.6 scoped audit read, filter, stable cursor and validation PASS`.
- Independent review, self-review denial, DONE gate and owner decision API PASS.
- PostgreSQL restore 26/26, including audit/review/owner-decision tables; restored-cluster HTTPS MFA login/demotion/logout PASS.
- SP-03A PostgreSQL workflow invariants PASS; workflow integration tests 3/3.
- Earlier failed typecheck and authorization/browser attempts are retained in CI history; fixes were made without weakening owner gates, role policy, DB guards or tests.

## Conditions and remaining gates

- Acceptance is limited to the synthetic owner/reviewer audit read and final owner acceptance API slice. Audit export, advanced retention workflows, external independent security review and production operational gates remain OPEN.
- No audit write/update/delete API exists; audit rows remain append-only.
- PR #31 remains Draft. No main merge, production migration/deployment, live credentials or pilot. Owner operational gates remain OPEN.
