# SP-04C — managed repository binding

Stacked on PR #41. One current binding per product, append-only version history, scoped by organization and product. The registry is local metadata, not a proof of repository ownership or existence. No provider calls; no secrets, tokens, branch creation, agent invocation or execution authorization.

## Contract

GET /api/v1/products/:productId/repository: verified session, repository:read, active product. POST: same tenant, organization owner (profile:manage), current owner and active product rechecked in transaction, same-origin JSON, guarded proxy/owner rate limits, idempotency key. Body: { expectedVersion: 0, confirm: true, configuration: { owner: "fixture-org", repository: "synthetic-repo", allowedBranches: ["feature/example"] } }. To revoke use configuration:null and current version. Every replacement needs a new explicit confirmation; stale versions fail. No task text or URL inference. Only 1–20 exact feature/ branch names with conservative ASCII syntax, no wildcard/default branch, main/master/production excluded. Canonical lowercase repository identity and sorted branch list. Same product lock serializes changes. Immutable DB history and same-transaction audit digest record; no mutation on GET. Package context reads only explicit product binding; unconfigured/null on revoke, no default branch, liveAccess=false, executionAuthorized=false. The metadata is not authority for agent execution.

## Synthetic-only release gate

POST disabled unless explicit synthetic mode and disposable loopback hub_test runtime URL; DB trigger independently rejects registration outside hub_test. No real repository registration until separate owner permission and independent security review. No live GitHub access. Existing external security, perimeter, hosting, keys, backup, DBA and release gates remain OPEN; AUTH-01 external PENDING. No merge/deploy.

## Acceptance

- Strict explicit confirmation and input validation, reject unknown/forged scope, URLs, wildcard and protected branch names.
- Owner-only write, tenant isolation, authenticated scoped read, origin and proxy checks.
- Stale/concurrent version denial, idempotent retry, exact immutable history and atomic audit, revoke without deleting history.
- Package derives only from scoped binding; stable unconfigured default, metadata-only projection, no GitHub request.
- Full unchanged audit/lint/typecheck/unit/build/Chrome/PostgreSQL/restore/fresh MFA regression, with new table included in restore comparison. No acceptance until exact-head CI succeeds.


### SP-04C — exact implementation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only offline registry.** Exact implementation `28cc00ea863a5132e9048671e88ff5b67354cd9c`, [CI 53262466316](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53262466316) SUCCESS, verify job `164944388422`. Audit zero vulnerabilities; lint, typecheck, 121/121 unit tests (15 files), build, 3/3 workflow integration, full Chrome/PostgreSQL and cross-cluster restore including populated `hub_repository_binding`, restored HTTPS MFA/demotion/logout PASS. Exact marker: `SP-04C owner confirmation, tenant and role denial, exact branch list, replay, concurrency, revoke, immutable history, audit and package projection PASS`. SP-04A no-write/role/trust regression and SP-03A PostgreSQL invariants PASS. Earlier CI `53262234187` on `6440caf` failed TS2559; fix `4f4285d` retained the synthetic gate. CI `53262338718` on `4f4285d` failed browser harness duplicate binding declaration; block-scoped fixture correction `28cc00e` retained all assertions. Both failed runs excluded. PR #42 canonical Draft on #41; duplicate alternative #43 closed without merge, branch preserved. Registration is blocked in non-disposable DBs and without explicit test mode; no live GitHub access, agent execution, branch operations, main/production, merge or deployment. Owner security/operational gates, public perimeter, approved hosting/data region, key custody/rotation, off-site backup/RPO/RTO, DBA retention/provisioning remain OPEN; AUTH-01 PR #36 external PENDING. UI not delivered in this API-focused candidate; use only synthetic API until owner approves further scope. This acceptance is engineering evidence, not independent review or release approval.
