# SP-03C.8 — owner dependency authoring

Status: Draft / implementation in progress. This package is stacked on SP-03C PR #35; it does not authorize merge, deployment, live pilot or owner-gate bypass.

## Goal
Expose the existing work-item dependency API in the request dossier so an owner can record predecessor relationships without leaving the browser workflow.

## Contract
- Only the organization owner may create a dependency. The UI must not render authoring controls for implementer, reviewer, analyst or contributor roles.
- The owner selects a predecessor from another work item in the same request and chooses BLOCKS or RELATES_TO.
- The current work item is the successor. The API remains authoritative for product/organization scope, duplicate edges, self-dependency and cycle prevention.
- Submit through the existing idempotent API using the shared dossier submit handler. Never claim success until the API returns success.
- Existing dependency records remain immutable/read-only in the dossier; no edit/delete controls are introduced.

## Acceptance
1. Owner sees a dependency form only when at least two work items exist.
2. Owner creates a BLOCKS edge from an existing predecessor to a second work item through HTTPS browser UI; HTTP 201 and exact persisted edge are verified in PostgreSQL.
3. Non-owner implementer can read the dossier but receives no dependency authoring form.
4. Existing API cycle, duplicate, authorization, idempotency and cross-product tests remain enabled and unchanged.
5. Full CI: dependency audit, lint, typecheck, unit, production build, Chrome/PostgreSQL/restore/fresh MFA.

## Boundaries
Synthetic disposable database and isolated HTTPS proxy only. External security review, production perimeter, hosting/data region, key custody, off-site backup/RPO/RTO, DBA retention/provisioning and owner release gates remain separate.
