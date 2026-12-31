# SP-03C — Browser workspace and end-to-end acceptance

Status: Draft; implementation starts from accepted-with-conditions SP-03B.7 exact base `702a61ec29fbe84322d22ff46e5466e03ae62300`.

## Objective

Provide an authenticated browser workspace for the existing SP-03B APIs. This phase consumes the actual API contracts; it must not invent endpoints, state transitions or role permissions.

## Work packages

1. **SP-03C.1 workspace shell** — authenticated product context, navigation, responsive layout, session expiry and role-aware entry points.
2. **SP-03C.2 feedback intake** — list/create feedback, annotations and request links; preserve source type and original text.
3. **SP-03C.3 request dossier** — request list/detail, immutable requirement versions, owner approval and visible request lifecycle.
4. **SP-03C.4 work board** — aggregate request work items, distinguish request state from work-item state, expose permitted transitions only, show dependencies and stale-version conflicts.
5. **SP-03C.5 evidence and review** — append-only evidence, provenance, independent reviewer separation, review decision and owner decision references.
6. **SP-03C.6 audit/history** — product-scoped GET-only audit feed with validated filters/cursor and metadata-only projection.
7. **SP-03C.7 browser acceptance** — real HTTPS role matrix and critical path feedback → request → requirement draft → owner approval → work item → evidence → independent review → owner decision.

## UX and reliability

- Dark design system inherits existing visual language; add compact data-dense desktop layout and mobile navigation.
- Explicit loading, empty, error, offline, validation, conflict, forbidden and success states.
- Mutations use server-issued permissions, idempotency keys and existing API contracts; never claim success before HTTP success.
- Request status and work-item status remain separate.
- No local-only fabricated workflow state, mock API, hard-coded actors, or direct database access from UI.

## Mandatory verification

- Lint, TypeScript, unit tests and production build.
- HTTPS Playwright browser tests on disposable PostgreSQL for owner, analyst, implementer, reviewer and contributor.
- Critical path plus negative action/role tests, cross-org/product denial, replay/conflict, stale version and session expiry.
- PostgreSQL guards, append-only audit/evidence, rollback/idempotency and 26/26 restore; restored-cluster MFA login/demotion/logout.
- Exact HEAD SHA, CI run, markers, test counts and artifacts recorded before acceptance.

## Gates

No merge to `main`, production migration/deployment, live credentials or pilot. External independent security review and owner operational gates remain OPEN. PR remains Draft until owner authorization.
