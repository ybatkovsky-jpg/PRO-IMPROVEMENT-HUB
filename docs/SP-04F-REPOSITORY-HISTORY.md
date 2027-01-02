# SP-04F — owner-only repository history

Status: implementation candidate; exact-head CI required. Draft stacked on SP-04E.

## Problem and scope
The owner can see the current local registration, but cannot inspect its immutable version history through a product-scoped API. Add a bounded offline read-only history endpoint. Historical confirmation is not current authorization. No UI, export, repair, execution or provider calls in this stage.

## Contract and acceptance criteria
1. GET /api/v1/products/:productId/repository/history requires existing MFA session, organization scope and owner-only profile:manage permission; recheck current owner membership and enabled account under a shared lock. Return 401 unauthenticated, 403 non-owner or demoted, 404 unknown/cross-tenant product. Active and archived same-tenant products are readable only by the owner; existing current registration and mutation endpoints unchanged.
2. Strict query: only unique limit (default 20, 1–50) and optional positive beforeVersion (signed PostgreSQL int max). Invalid/duplicate/unknown parameters return 400. Descending immutable version cursor, limit+1 lookahead and nextBeforeVersion null at end. A new append does not duplicate/shift older page entries. Empty history returns [] and null cursor.
3. Explicit projection: productId, historyOnly:true, items with version, CONFIRMED/REVOKED event, repository URL or null, exact allowed branches, confirmedBy, confirmedAt, liveAccess:false, executionAuthorized:false. No current state, secrets, credentials, provider existence claim or ability to execute. API uses no-store and existing request quota; no business writes (quota/denial accounting excepted).
4. Add unit validation cases and Chrome/PostgreSQL checks for archive, concurrent append between pages, scoped distinct products, all four non-owner roles, no session, demotion, invalid filters, exact field allowlist, no registry/audit/grant/idempotency/owner-event mutation. Full existing tests and restore checks remain unchanged.
5. No schema change, real registration, live GitHub access, owner approval bypass, agent execution, merge or deployment. Independent security review and owner/operational release gates OPEN; AUTH-01 external PENDING. UI/history export remain future work.
