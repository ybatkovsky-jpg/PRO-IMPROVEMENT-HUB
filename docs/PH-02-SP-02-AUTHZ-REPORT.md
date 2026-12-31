# SP-02A — Authorization Policy Core Report

- Status: IMPLEMENTED IN BRANCH; CI PENDING
- Branch: spike/sp-02-authorization-core
- Scope: pure authorization policy only; no identity provider or session implementation.

## Implemented

- Typed principal, product grant, action, context, and denial contracts.
- Organization boundary check before product/role evaluation.
- Explicit product grants; no implicit product access.
- Role-to-action allowlists for analyst, implementer, reviewer, and contributor.
- Organization owner capability for owner-only decisions.
- Assigned-work-item checks for implementer updates and evidence.
- Self-review prevention for implementers and organization owners.
- Deny-by-default policy behavior.
- 9 policy tests covering organization isolation, product isolation, role boundaries, assignment, owner-only actions, and separation of duties.

## Security boundary

The policy function assumes its principal is created by a future trusted server-side authentication/session and membership layer. Never accept userId, organizationRole, productGrants, or assignedWorkItemIds from a browser request body. SP-02A does not authenticate a person and is not sufficient as a production authorization boundary until wired into every server route and backed by trusted membership data.

## Not implemented

- Identity provider, login, MFA, session cookies, CSRF protection.
- Database-backed memberships or grants.
- Route middleware/API integration.
- Capability tokens for autonomous agents.
- Audit persistence or revocation propagation.
- UI for membership administration.

## Acceptance

SP-02A is accepted only after CI passes lint, typecheck, unit tests, dependency audit, and build. Then proceed to identity/session adapter selection and integration. The identity provider remains a separate owner decision.
