# SP-03B.7 — audit API HTTP role and tenant hardening

Status: Draft implementation and exact-head acceptance pending. Child of PR #31.

## Scope

- Exercise the audit GET route with real HTTPS sessions for reviewer, analyst, implementer and contributor.
- Reviewer with an explicit product grant may read that product's audit feed.
- Analyst, implementer and contributor must receive 403 for the audit feed.
- Reviewer probing a product in another organization receives non-disclosing 404.
- Verify invalid limit boundaries, malformed action/target filters and cursor input are rejected.
- Verify repeated concurrent first-page reads with the same filter return the same first event.
- Verify response projection exposes metadata/digests only and excludes evidence snapshots, request bodies and raw payloads.

## Preserved controls

- Owner/reviewer read policy; no write/update/delete audit route.
- Product/organization scope derives from authenticated session and grant.
- Trusted-proxy signature, route rate limits, cursor validation and append-only database guards remain enabled.
- Full SP-03B.6 positive owner acceptance path and restore/MFA checks remain mandatory.

## Required exact-head CI

Dependency audit, lint, typecheck, unit tests, production build, HTTPS browser acceptance, PostgreSQL guards, restore 26/26 and restored-cluster MFA login/demotion/logout. Required new marker: `SP-03B.7 audit HTTP role matrix, cross-organization denial and bounded projection PASS`.

No main merge, production deployment, live credentials or pilot. External independent security review remains an owner gate.
