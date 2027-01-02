# SP-04F — owner-only repository history

Status: remediation candidate; exact-head CI required. Draft stacked on SP-04E.

## Problem and scope
The owner can see the current local registration, but cannot inspect its immutable version history through a product-scoped API. Add a bounded offline read-only history endpoint. Historical confirmation is not current authorization. No UI, export, repair, execution or provider calls in this stage.

## Contract and acceptance criteria
1. GET /api/v1/products/:productId/repository/history requires existing MFA session and organization scope; check product ownership and current enabled organization-owner membership in one read transaction under shared locks. The durable database membership check is authoritative, not a cached session-role projection. Return 401 unauthenticated, 403 non-owner or demoted, 404 unknown/cross-tenant product. Active and archived same-tenant products are readable only by the owner; existing current registration and mutation endpoints unchanged.
2. Strict query: only unique limit (default 20, 1–50) and optional positive beforeVersion (signed PostgreSQL int max). Invalid/duplicate/unknown parameters return 400. Descending immutable version cursor, limit+1 lookahead and nextBeforeVersion null at end. A new append does not duplicate/shift older page entries. Empty history returns [] and null cursor.
3. Explicit projection: productId, historyOnly:true, items with version, CONFIRMED/REVOKED event, repository URL or null, exact allowed branches, confirmedBy, confirmedAt, liveAccess:false, executionAuthorized:false. No current state, secrets, credentials, provider existence claim or ability to execute. API uses no-store and existing request quota; no business writes (quota/denial accounting excepted).
4. Add unit validation cases and Chrome/PostgreSQL checks for archive, concurrent append between pages, scoped distinct products, all four non-owner roles, no session, demotion, invalid filters, exact field allowlist, no registry/audit/grant/idempotency/owner-event mutation. Full existing tests and restore checks remain unchanged.
5. No schema change, real registration, live GitHub access, owner approval bypass, agent execution, merge or deployment. Independent security review and owner/operational release gates OPEN; AUTH-01 external PENDING. UI/history export remain future work.


## CI #369 failure and remediation

Initial exact-head CI `53266891354` on `d3567ba997aa4900f73477e71e4acfd9cc0e8730` failed at the first owner history GET with HTTP 403 (expected 200). Audit, lint, typecheck, unit and build passed; earlier regression markers passed. The route now performs tenant/product existence validation and archived-product row locking in the same transaction as the durable enabled-owner membership recheck, instead of relying on the session's organization-role projection for this owner-only endpoint. The browser test asserts the owner session before the empty-history case. All owner/non-owner, tenant, demotion, cursor, no-write and restore assertions remain required and unchanged. Full CI on the remediation HEAD is mandatory.


## CI #372 — fresh owner login fixture correction

CI `53268875279` on `6d50e75aa8ab8081032d7e98880bfc5e83da2590` failed waiting for the dedicated owner's login success message. The login fixture now explicitly selects the existing synthetic organization and asserts authenticated session status before running history tests. This is a browser fixture correction; runtime guards and expected denials are unchanged. Full exact-head CI required.


## CI #373 — login fixture correction

The fresh owner browser login returned 401 because the fixture filled organization, password and TOTP but omitted the required login field. It now fills the synthetic owner login explicitly. No runtime auth changes; exact-head full CI remains mandatory.


## CI #375 — same-connection owner diagnostics

The fresh MFA session and membership matched through the privileged test connection, but history still returned 403. That alone did not establish visibility under the application's restricted DB role. CI-only diagnostics now compare the durable owner query on the exact API DB connection and inside the history read transaction. These diagnostics do not affect authorization. Exact-head full CI remains mandatory.
