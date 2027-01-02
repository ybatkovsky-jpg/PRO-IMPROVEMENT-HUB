# SP-04C — owner-confirmed offline repository registry

Stacked Draft on SP-04B #41. One current binding per tenant/product, represented by immutable revisions; explicit replacement/revocation with expected version. New migration 013. No existing product is automatically bound.

## Contract
Owner panel /api/owner POST, authenticated current MFA session, owner role, exact Origin, bounded JSON and existing owner quota/trusted-proxy path. Explicit product UUID, owner/repository segments, exact branch list (1–20), expected version (0 for first), and confirmation literal CONFIRM_REPOSITORY_BINDING. Revoke uses REVOKE_REPOSITORY_BINDING and current version. Invalid/stale/cross-tenant/unauthorized commands are denied without registry writes. Owner panel renders the current version and explicit confirmation; immutable revisions record actor, time, identity, branches and status. Product archive revokes a confirmed binding in the same transaction. No credential fields, URL input, free-text inference, default/current branch discovery, wildcard, or protected branch segments. Branch names are conservative ASCII exact case-sensitive identifiers; dot-containing branches intentionally unsupported.

Package projection is read-only and tenant/product scoped, includes confirmed identity, exact sorted branch allowlist, revision and liveAccess=false. Default branch remains null. Unbound/revoked/inactive is NOT_CONFIGURED. No branch selected or work authorized by package export; separate explicit branch selection and owner approval/security review required before any external operation. No call to SP-04B fetcher or GitHub, no invocation, writes, merges or deployment.

## Acceptance criteria
- Unit validation: explicit identity, confirmation, bounded branch set, protected/path/URL injection, version, unknown fields, exact branch membership, fail closed for absent/revoked/inactive.
- HTTPS existing owner route: non-owner and cross-tenant denial; no writes for missing confirmation/protected branches; confirmed revision, stale replay denial, package digest change and scoped read; revocation disables context; immutable history.
- PostgreSQL composite tenant/product FK, owner and active-product guard, append-only history, runtime SELECT/INSERT only; cross-cluster restore including populated revision table; existing MFA and regression unchanged.
- No live provider request in code or tests. Real registration and live access remain external gates until explicit owner operational approval and independent security review.

Status: implementation candidate — CI must pass on exact HEAD before acceptance. Main/production unchanged.
