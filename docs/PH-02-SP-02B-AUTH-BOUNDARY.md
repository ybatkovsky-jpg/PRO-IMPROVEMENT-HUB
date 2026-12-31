# SP-02B — Provider-Neutral Authentication Boundary

- Status: IMPLEMENTED IN BRANCH; CI PENDING
- Branch: spike/sp-02b-auth-boundary
- Scope: trusted identity-to-internal-principal boundary; no vendor-specific provider or session implementation.

## Implemented

- IdentityProviderAdapter contract returning only provider-verified external identity.
- UserIdentityLinkRepository mapping issuer + subject to internal user ID.
- MembershipRepository loading organization role and product grants server-side.
- AuthenticationBoundary composing these trusted sources into HubPrincipal.
- Typed failure codes for invalid input, invalid credential, unlinked identity, and missing organization membership.
- 5 tests for invalid input, provider rejection, unlinked identity, missing membership, and server-derived principal.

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

SP-02B is accepted only after CI passes dependency audit, lint, typecheck, unit tests, and build. This boundary is not production authentication until a concrete provider adapter and persistent membership repositories are implemented and independently reviewed.
