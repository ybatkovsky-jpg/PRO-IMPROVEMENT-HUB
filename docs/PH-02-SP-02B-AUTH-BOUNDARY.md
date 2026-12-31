# SP-02B — Provider-Neutral Authentication Boundary

- Status: ACCEPTED — CI PASS
- Verified source commit: 789bf39b73d503efd343d3bd84169c0fae9e344c
- GitHub Actions run: 52904596899
- Branch: spike/sp-02b-auth-boundary
- Scope: trusted identity-to-internal-principal boundary; no vendor-specific provider or session implementation.
- Verified source commit: 789bf39b73d503efd343d3bd84169c0fae9e344c
- GitHub Actions run: 52904596899 — SUCCESS

## Verification

- npm audit --audit-level=high: PASS; 0 vulnerabilities.
- ESLint: PASS.
- TypeScript: PASS.
- Unit tests: 20/20 passed across 4 test files.
- Next.js 16.5.3 production build: PASS.



## Implemented

- IdentityProviderAdapter contract returning only provider-verified external identity.
- UserIdentityLinkRepository mapping issuer + subject to internal user ID.
- MembershipRepository loading organization role and product grants server-side.
- AuthenticationBoundary composing these trusted sources into HubPrincipal.
- Typed failure codes for invalid input, invalid credential, unlinked identity, and missing organization membership.
- 5 tests for invalid input, provider rejection, unlinked identity, missing membership, and server-derived principal.

## Exact verification evidence

GitHub Actions run 52904596899 on source commit 789bf39b73d503efd343d3bd84169c0fae9e344c completed with conclusion SUCCESS.

- npm install — PASS.
- npm audit --audit-level=high — PASS; 0 vulnerabilities reported.
- npm run lint — PASS.
- npm run typecheck — PASS.
- npm test — PASS; 4 test files, 20 tests passed, 0 failed.
- npm run build — PASS; Next.js 16.5.3 production build completed.

## Trust requirements

A concrete provider adapter must validate token signature, issuer, audience, expiration, and relevant protocol claims. It must not treat a decoded JWT as verified. Internal user ID, organization role, and product grants are resolved from server-side records only. No client-supplied role or product grant is accepted. Access tokens must never be logged or persisted by this boundary.

## Not implemented

- Concrete OIDC/OAuth provider.
- Login/callback endpoints, MFA policy, session cookie issuance/rotation/revocation.
- CSRF protection and browser session handling.
- Database repositories, identity-link administration, or route middleware.
- Production secrets, live identity-provider credentials, or deployment.

## Owner decision still required

Before selecting a concrete provider, approve hosting/data region, MFA requirements, allowed identity sources, account recovery policy, session lifetime/revocation policy, and whether the Hub is single-owner or multi-user for the pilot.

## Acceptance

SP-02B is ACCEPTED for its provider-neutral trust-boundary contract and fake-adapter test scope. This is not production authentication until a concrete provider adapter, persistent identity links, membership repositories, session lifecycle, and route integration are implemented and independently reviewed.
