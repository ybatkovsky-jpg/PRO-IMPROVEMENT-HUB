# SP-03C.8 — owner dependency authoring

Status: ACCEPTED WITH CONDITIONS — synthetic owner dependency workflow only. Candidate `9c4da9362b647ef7525b01d884e4d28154169ade`; CI run `53254843246` SUCCESS. This package is based on main and does not authorize merge, deployment, live pilot or owner-gate bypass.

## Goal
Expose the existing work-item dependency API in the request dossier so an owner can record predecessor relationships without leaving the browser workflow.

## Contract
- Only the organization owner may create a dependency. The UI must not render authoring controls for implementer, reviewer, analyst or contributor roles.
- The owner selects a predecessor from another work item in the same request and chooses BLOCKS or RELATES_TO.
- The current work item is the successor. The API remains authoritative for product/organization scope, duplicate edges, self-dependency and cycle prevention.
- Submit through the existing idempotent API. Report success only after HTTP success.
- Existing dependency records remain immutable/read-only; no edit/delete controls are introduced.

## Acceptance
1. Owner sees a dependency form only when at least two work items exist.
2. Owner creates a BLOCKS edge through HTTPS browser UI; HTTP 201 and exact persisted predecessor/successor/type are verified in PostgreSQL.
3. Non-owner implementer can read the dossier but receives no dependency authoring form.
4. Existing API cycle, duplicate, scope, authorization and idempotency tests remain enabled and unchanged.
5. Full CI: dependency audit, lint, typecheck, unit, production build, Chrome/PostgreSQL/restore/fresh MFA.

## Boundaries
Synthetic disposable database and isolated HTTPS proxy only. External security review, production perimeter, hosting/data region, key custody, off-site backup/RPO/RTO, DBA retention/provisioning and owner release gates remain separate.

## Evidence
- Exact-head full CI `53254843246` SUCCESS: dependency audit, lint, typecheck, unit, production build and Chrome/PostgreSQL/restore/fresh MFA.
- Browser verified no form for one work item; owner form appears with two; POST returns 201; exact predecessor/successor/BLOCKS row is persisted; implementer receives no authoring controls.
- Existing API cycle, duplicate, scope, authorization and idempotency coverage passed unchanged.
- External security, production perimeter, hosting/data region, key custody, off-site backup/RPO/RTO, DBA retention/provisioning and owner release gates remain OPEN. AUTH-01 Windows/PostgreSQL local acceptance remains PENDING.
