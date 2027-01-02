# SP-04A — Deterministic agent task packages

Status: Draft specification / discovery. Stacked on SP-03C.8 PR #38. No agent execution, GitHub writes, merge or deployment.

## Objective
Turn an owner-approved work item into a self-contained, immutable, version-pinned task package that can be handed to a human or external coding agent without transferring authority or secrets.

## Problem and boundary
The Hub already stores requests, approved requirement versions, acceptance criteria, work items, dependency edges, evidence and owner decisions. It does not yet provide a canonical, deterministic handoff artifact that binds these records together. SP-04A adds that artifact only; it does not run an agent or create branches/PRs.

## Proposed package contents
1. Identity: package schema version, package ID, organization/product/work-item/request IDs, generated-at, actor and content digest.
2. Scope: work-item title/description/role, request problem/outcome, exact approved requirement-version ID and digest.
3. Acceptance: immutable criteria for that approved version, mandatory flags, scenario, expected result and verification method.
4. Dependencies: predecessor/successor edges and dependency type; include only same-request/product records.
5. Repository context: canonical repository URL and default branch only when an owner-approved product profile already supplies them. No inferred repository or guessed branch.
6. Execution contract: expected deliverables, verification commands only when explicitly supplied/approved, evidence requirements and reporting format.
7. Constraints: no production/main writes, no secrets/credentials, no deployment, no live data, no bypass of owner approval/review gates, no self-approval.
8. Provenance: source record IDs, versions, content hashes and a manifest of included sections.

## Invariants
- A package is pinned to one approved requirement version; later drafts cannot mutate an existing package.
- Package content is deterministic for the same source snapshot; ordering and canonical serialization are stable.
- Generation is read-only with respect to request/work-item state; it never advances lifecycle.
- No secrets, session material, MFA data, proxy keys, raw audit payloads or unrelated tenant data are included.
- All source records are fetched server-side with organization/product scope checks. Browser-supplied actor or scope is never trusted.
- A package cannot claim owner approval unless the referenced requirement version has a persisted approval record.
- Dependencies cannot cross request/product boundaries. Missing or blocked dependencies are explicit, not silently omitted.
- Re-generation creates a new immutable package snapshot or returns the same package under an explicit idempotency contract; this choice must be decided before implementation.
- Package creation, if persisted, and its audit event are atomic. Package retrieval is read-only and auditable without exposing sensitive data.
- The package is advisory input. It grants no permission to mutate GitHub, main, production, credentials or owner gates.

## Discovery decisions required before implementation
1. Persisted snapshot table versus deterministic on-demand export. Prefer immutable persisted snapshots if audit/replay requires exact historical handoff; quantify retention and storage impact.
2. Who may generate, retrieve and revoke packages: organization owner, assigned implementer, reviewer, analyst. Proposed default: owner creates; assigned implementer retrieves; reviewer read-only after submission. Confirm against existing authorization model.
3. Package lifecycle: draft/ready/consumed/expired/revoked, or immutable snapshot with status stored separately. Do not overload work-item lifecycle.
4. Repository identity source: product profile field, explicit owner configuration, or repository registration resource. Never infer from title/URL text.
5. Whether multiple packages per work item are allowed and how package supersession is represented.
6. Canonical JSON schema and human-readable Markdown rendering from one canonical data model.

## Proposed API shape — not approved contract
Candidate resource family: `/api/v1/work-items/{workItemId}/task-packages`.
Potential operations: create snapshot, list snapshots, retrieve one snapshot. Exact methods, roles, request body, status codes, idempotency and retention remain OPEN until contract review. No route is implemented by this specification.

## Acceptance plan
- Unit tests: canonical serialization, deterministic digest, stable ordering, schema validation, secret-field deny-list.
- PostgreSQL tests: tenant/product scoping, approved-version pinning, immutable snapshot, atomic audit, idempotent retry, stale/conflicting regeneration, dependency snapshot.
- Negative tests: unapproved requirement, foreign work item, cross-product dependency, missing repository configuration, unauthorized actor, attempted scope override, secret injection and malformed source records.
- Browser tests: owner creates package from approved work item; assigned implementer reads exact package; reviewer/analyst/contributor cannot exceed grants; no lifecycle mutation occurs.
- Restore tests: persisted package and provenance survive backup/restore if persistence is selected.
- Evidence: exact SHA, CI run, test counts, artifacts, and explicit OPEN decisions.

## Out of scope
Agent runtime, model/provider selection, prompts that execute code, local filesystem access, branch creation, GitHub issue/PR writes, deployment, production identity, live customer data and automatic owner decisions. GitHub read-only traceability is a separate SP-04B package.

## Safety and release gates
Synthetic data and disposable CI only. No credentials in package. Main/production remain protected. Independent security review and all owner operational release gates remain separate.
