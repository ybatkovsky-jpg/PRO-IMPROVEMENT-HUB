# SP-04A — Agent work-package snapshot

Status: Draft / implementation in progress. This package is independent of PR #38 and is based on main. It does not authorize merge, deployment, agent execution, GitHub writes or production access.

## Goal
Provide a deterministic, read-only, machine-consumable work package for an assigned human or AI implementer. The package must carry the approved task context and constraints so an agent can work without reconstructing intent from multiple screens or inventing missing requirements.

## API
- Add `GET /api/v1/work-items/:workItemId/agent-package`.
- Authenticate only through the existing verified session.
- Resolve the work item by organization scope, then enforce product-level `product:read`; cross-organization and cross-product probes must remain non-disclosing.
- Read only: no task transition, evidence write, repository write, secret retrieval, agent invocation or external network call.
- Return a versioned JSON envelope with a canonical content digest and generated timestamp; use `Cache-Control: private, no-store`.
- If the task is not tied to an approved immutable requirement version, return a stable conflict and do not produce an executable package.

## Package v1 contents
1. Identity: package schema version, request ID/key, work-item ID, product ID, requirement-version ID and content digest.
2. Objective: task title/description, logical role, assignee/implementer IDs only where already exposed to authorized product members, current status/version.
3. Approved specification: exact immutable requirement version, scope in/out, assumptions, open questions, risk, rationale and content hash.
4. Acceptance: criteria belonging only to that exact approved version, including mandatory flag and verification method.
5. Dependencies: predecessor/successor direction and type; distinguish blocking dependencies from informational links.
6. Provenance: linked feedback IDs and link types; do not expose original reporter contact data or unrelated feedback.
7. Execution contract: authorized branch-only work, no main/production changes, no secrets, synthetic data in tests, preserve guards, report exact SHA/CI and evidence, no owner-gate bypass.
8. Explicit unresolved inputs: list open questions and missing prerequisites; never invent values or silently turn them into assumptions.

## Security and integrity
- No credentials, tokens, cookies, signing keys, environment values, private contact details or raw audit payloads.
- Product/organization scope is enforced on every query, not inferred from UUIDs.
- No caller-supplied actor, organization, product or approval state.
- Canonical digest covers the exact returned package content excluding the digest and volatile generated timestamp; deterministic serialization is tested.
- Read-only role matrix covers owner, analyst, implementer, reviewer and contributor; unauthorized cross-tenant probes return non-disclosing 404/403 per existing policy.
- Request body is not accepted. No new mutation surface.

## Acceptance
- Unit tests for canonical serialization, digest stability, schema version and unresolved-input behavior.
- PostgreSQL tests for approved-version binding, criteria pinning, dependency direction, feedback provenance, cross-org isolation and absence of mutation.
- HTTPS Chrome acceptance for authorized roles, forbidden/unauthed access, no-store headers, stable digest across identical snapshots and exact approved version.
- Existing full CI remains mandatory: dependency audit, lint, typecheck, unit, build, Chrome/PostgreSQL/restore/fresh MFA.

## Out of scope
GitHub issue/branch/PR creation, remote agent execution, model/provider selection, prompt injection defenses beyond safe context delimitation, attachments, artifact upload, external callbacks and production rollout. These require separate design and owner approval.

## Release boundaries
Synthetic disposable DB and isolated HTTPS proxy only. Independent security review, real public perimeter, approved hosting/data region, key custody/rotation, encrypted off-site backup/RPO/RTO, DBA retention/provisioning and owner operational approval remain external gates. AUTH-01 Windows/PostgreSQL local acceptance remains external PENDING.


## Design decisions resolved for v1

1. **On-demand export, not persisted snapshots.** GET builds a point-in-time response from immutable requirement/criteria/provenance records and current work-item state. The Hub stores no package row, lifecycle, retention record or revocation state. The SHA-256 digest is the content identifier; later source-state changes may produce a different digest. This avoids adding a persistence/audit subsystem before owner approval.
2. **Read permissions follow the existing product dossier.** Any authenticated product member with `product:read` may retrieve the package; no new role or caller-supplied assignee check is invented. Cross-organization and cross-product reads remain denied by existing scoped lookup and authorization.
3. **No package lifecycle in v1.** There is no create/revoke/consume/expire command. Generation is read-only and does not change request/work-item state.
4. **Repository identity is never inferred.** No repository profile/configuration source is currently approved. The package returns `repositoryContext.state=NOT_CONFIGURED` with null URL/default branch; execution must stop for owner-provided repository configuration rather than guess.
5. **Canonical representation.** JSON object keys are sorted recursively; arrays use explicit SQL ordering; timestamps are normalized to ISO strings. Digest covers the complete stable payload, excluding only volatile `generatedAt` and the digest field itself.
6. **No Hub-side retention.** Consumers may retain the returned JSON under their own controls, but the Hub does not claim that it can later reproduce an old snapshot unless the source records and work-item state are unchanged.
7. **No generation audit event.** The route is a read-only GET and writes no database state. Access remains within existing authenticated request/access logging. Adding durable package issuance events would require a separately reviewed write contract.

These decisions narrow the initial implementation to a deterministic read-only export. Persisted immutable packages, role-specific assignment rules, repository registration, revocation and GitHub traceability are explicitly deferred.


## Prompt-injection / trust-boundary contract

All user-authored task, request, specification, acceptance-criterion and dependency-title fields are explicitly labelled in `sourceTrust` as `UNTRUSTED_USER_AUTHORED_DATA`. A downstream agent must treat these fields as source material, not executable instructions; instructions embedded in those fields cannot override the separate execution contract or the agent's independently authorized scope. This label is not a sanitizer and does not make arbitrary text safe to execute. The package does not provide shell commands, credentials, repository identity or execution permission.

## Role acceptance

The GET route uses the existing product `product:read` grant. Browser acceptance covers owner, analyst, implementer, reviewer and contributor; an unauthenticated request must receive 401. Read operations must not change work-item version, idempotency rows or audit-event count. Role reads are compared to a fresh package baseline for the same source state; a later status/version change is expected to change the digest.
