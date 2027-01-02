# SP-04G — owner-only repository history UI

Status: Draft implementation stage, stacked on SP-04F documentation-closure head. Synthetic/offline only.

## Objective
Expose the already accepted `GET /api/v1/products/:productId/repository/history` in the existing authenticated owner repository panel. The UI is strictly read-only and does not change current repository registration state.

## Scope
- Add an explicit per-product history disclosure/action in the existing `RepositoryEditor`. No history request before the user explicitly selects a product and opens history.
- Read pages from the accepted history endpoint with `cache: "no-store"`, bounded page size (default 20, maximum 50), and opaque UI handling of `nextBeforeVersion`. Do not synthesize cursors or sort/merge pages client-side.
- Present each row as historical evidence only: event, immutable version, repository URL as plain text, allowed branches, actor and timestamp; show permanent notice that historical confirmation is not current authorization and cannot enable access, execution, restore or replay.
- Support loading, empty, loaded, loading-more, and retryable error states. Preserve already loaded rows on load-more failure; prevent duplicate in-flight requests and stale responses after product change/unmount.
- Support archived products for owner history browsing, but do not expose registration/mutation controls for archived products. Keep current registration state separate from historical list.
- Map HTTP outcomes distinctly and safely: 401 session ended; 403 owner access denied; 404 product unavailable in current organization; 429 rate limited/retry later; 503 service unavailable; all other unexpected statuses fail closed. Never render response internals or provider-derived links.
- Use semantic buttons, status/alert regions, keyboard operability, visible focus, responsive layout and Russian UI copy consistent with the existing owner panel.

## Explicit non-goals
No API or schema changes; no new roles/grants; no provider/GitHub access; no live registration; no external links; no branch listing or branch actions; no export/download; no restore/replay; no execution; no write requests; no owner-gate or proxy/quota changes; no main/production, merge or deployment.

## Acceptance criteria
1. No history GET on initial page load, product list load, or before explicit user action. A selected product's history request is always scoped to its exact product ID.
2. Owner MFA session can load history for active and archived same-tenant products. Product switching aborts or safely ignores stale requests and resets cursor/data.
3. Non-owner, expired session and demoted owner see no history data. UI renders safe 401/403/404 states; API remains authoritative.
4. Pagination follows server `nextBeforeVersion` exactly; no duplicate versions, no client-generated cursor, no request when cursor is null, page size never exceeds 50. Load-more failure retains prior rows.
5. Empty history, malformed payload, invalid event, unknown status, network error and 429/503 are handled fail-closed without exposing internal details.
6. Every item visibly says historical-only / not current authorization; no row enables current registration controls or is treated as active binding.
7. Browser network evidence proves only GET requests to history endpoint, no POST/PUT/PATCH/DELETE; no hidden request for unselected products; no provider calls.
8. Tests cover payload decoding, status mapping, cursor validation, duplicate prevention, stale product response, retry, archived view, and accessibility semantics. Existing SP-04A/B/C/D/E/F, owner, proxy, quota, restore and MFA regression suite remains unchanged and green.
9. Full exact-head CI: audit, lint, typecheck, unit, build, Chrome/HTTPS/PostgreSQL and restore checks. No assertion weakened to obtain green.

## Implementation plan
- SP-04G.1: history API response decoder and view-state model with unit tests.
- SP-04G.2: integrate read-only history section into `repository-panel.tsx`; ensure no implicit fetch and no mutation coupling.
- SP-04G.3: browser acceptance for explicit fetch, active/archive, pagination, status errors, stale response, no writes/network scope and non-owner denial.
- SP-04G.4: full regression, documentation evidence and exact-head CI closure.

## Risks and controls
- Historical data may be mistaken for current authorization: persistent explicit label, no action controls, separate UI section.
- Race conditions between product switches and page requests: AbortController, request generation guard and cursor-state reset.
- Accidental hidden provider navigation: plain text only, no anchors or fetches to provider.
- Access-control confusion: UI is not a gate; server authorization remains mandatory for every request.
- Rate-limit retries: user-triggered retry only; no automatic polling or retry loop.

All owner, independent security and operational/release gates remain open. Engineering acceptance is not release authorization.
