# Roadmap

This roadmap is a proposal. Each phase requires discovery, acceptance criteria, and a separate implementation plan before coding.

## Phase 0 — Foundation
- [x] Repository and product baseline.
- [x] Product vision, architecture direction, delivery protocol.
- [x] Independent architecture review (ACCEPT WITH REQUIRED CLARIFICATIONS; see review report).
- [x] Draft MVP threat model (hosting, identity, AI-provider, and retention decisions remain open).
- [x] Provisional technology ADR; implementation spike and owner approval still required.
- [x] MVP requirements and acceptance matrix drafted; owner approval still required.

## Phase 1 — Product registry and feedback
- Product registry and versioned product profiles.
- Repository metadata and canonical documentation references.
- Feedback intake with attachments and immutable original input.
- Manual classification, tags, priority, duplicate linking.
- Search, filters, audit history.

## Phase 2 — Requirements and approval
- AI-assisted analysis and structured request drafting.
- Clarification loop and owner approval.
- Versioned requirements and acceptance criteria.
- Explicit state machine and permissions.

## Phase 3 — Delivery orchestration
- Work breakdown, dependencies, logical role assignments.
- Agent task packages with product context and constraints.
- GitHub branch/issue/PR traceability.
- Human approval gates for sensitive operations.

## Phase 4 — Quality and acceptance
- Evidence registry and CI integration.
- Independent review workspace.
- Regression and acceptance matrix.
- Owner accept/return/defer decisions.

## Phase 5 — Portfolio intelligence
- Prioritization support using value, effort, risk, dependencies.
- Flow metrics, bottlenecks, rework, lead time.
- Benefit realization tracking.
- Cross-product portfolio roadmap.

## Phase 6 — Channels and scale
- Telegram intake and notifications.
- Additional Git providers and CI systems.
- Multi-user organizations and configurable roles.
- Extensible product-specific quality plugins.

## MVP exit criteria

A pilot product completes one request end-to-end: feedback → drafted/approved requirement → scoped work item → implementation in authorized branch → test evidence → independent review → owner acceptance. All steps are auditable; no production action occurs implicitly.

## Current implementation state — 2027-01-01

- SP-02L: ACCEPTED WITH CONDITIONS, isolated trusted-proxy reference implementation; PR #16.
- SP-02M: ACCEPTED WITH CONDITIONS, synthetic multiprocess quota verification; PR #18.
- SP-03A: ACCEPTED WITH CONDITIONS, schema/domain services; PR #17 synchronized head 8ff8fd0, CI #114 SUCCESS. PR #19 remediation is incorporated into PR #17 feature branch, not main.
- Next: SP-03B API/authorization, contract docs/SP-03B.md.
## Security engineering continuation — SP-02L

SP-02L closes the remaining implementation-level gap identified by the SP-02C–K review: the app verifies HMAC proxy assertions, but prior browser/restore tests generated them inside the test server rather than crossing a separately running trust boundary.

Scope: a fixed-upstream HTTPS edge proxy, removal of client-supplied forwarding/assertion headers, source-IP pseudonymization with a separate HMAC salt, bounded request bodies, current/previous signing-key overlap, and browser/restore integration through the proxy. This is a reference implementation and synthetic perimeter test, not a production deployment or independent security certification.


## SP-02M — multiprocess request-quota correctness

Verify that installation-wide and per-source quotas remain atomic across independent Node processes, distinct source peers and concurrent request bursts. Exercise exact boundary counts, persistent counters after worker restart, bounded denial records, and fail-closed behavior on database/configuration failure. This is a synthetic integration package; no production traffic or live credentials.


## Current implementation state — 2027-01-02

- SP-03C browser acceptance: PR #35 candidate `6c2c19daf2ef06c0ad29294506761dd18cf61c22`, verify run `53252232167` SUCCESS; documentation closure run `53252922434` SUCCESS. Technical verdict ACCEPTED WITH CONDITIONS; PR remains Draft.
- SP-03C.8 owner dependency authoring: implementation candidate `9c4da9362b647ef7525b01d884e4d28154169ade`, full CI `53254843246` SUCCESS. PR #38 documentation-only follow-up HEAD `aa1f458291c364aa978bad01c1f7b6fcc5e06646` is undergoing final exact-head CI `53255338575`; acceptance is conditional on that run completing SUCCESS.
- External release gates remain OPEN: independent security review, real public perimeter/WAF/DDoS and external-client boundary, approved hosting/data region, key custody/rotation, encrypted off-site backup with owner-approved RPO/RTO and restore drill, DBA retention/provisioning, owner operational approval. AUTH-01 PR #36 Windows/PostgreSQL local acceptance remains external PENDING.
- Next engineering stage SP-04A: deterministic read-only agent work-package snapshot. Draft PR branch `feature/sp04a-agent-work-packages`; scope and acceptance in `docs/SP-04A-AGENT-WORK-PACKAGE.md`. Initial GET endpoint and HTTPS browser acceptance are implemented; exact-head CI pending. No remote agent execution or GitHub writes are included.

- SP-04A initial implementation: PR #40; candidate `86877a7edf9eebf5e15130ecd8d2d190435179bf`, full CI `53256000408` SUCCESS. On-demand read-only package export is implemented and browser-verified. Follow-up refinement makes missing repository configuration explicit (`NOT_CONFIGURED`) and resolves v1 lifecycle/permissions/retention decisions; exact-head CI pending.

- SP-04A v1 refined candidate `66aefb7ca0a30910f185c50b4d74c5ad5d68e3b3` passed full CI `53256516954` SUCCESS, including explicit `repositoryContext=NOT_CONFIGURED` browser assertion. Verdict ACCEPTED WITH CONDITIONS for read-only on-demand package export; PR #40 remains Draft. Persisted package lifecycle and GitHub read/write orchestration are deferred to separate owner-reviewed stages.

- SP-04A final candidate `8a6c063999581d5f88a27e16c3e03296b08731e1` passed full CI `53258588213` SUCCESS. Product-read role matrix (all five roles), unauthenticated denial, no-write checks and untrusted-source boundary passed; 27-table restore and restored MFA passed. SP-04A v1 is ACCEPTED WITH CONDITIONS for on-demand read-only export. PR #40 remains Draft; next SP-04B GitHub read-only traceability requires separate design and owner approval.


- **SP-04A final acceptance:** exact HEAD `d8bc5a859d4f327b1cb6552c6e78ef6e8c1a3bf8`, full CI [53259163380](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53259163380) SUCCESS; previous candidate `8a6c063999581d5f88a27e16c3e03296b08731e1`, CI `53258588213` SUCCESS. ACCEPTED WITH CONDITIONS for read-only package export. Five-role read matrix, 401 denial, no-write and untrusted-source checks, 27-table restore and restored MFA all PASS. PR #40 stays Draft/unmerged. OPEN gates and AUTH-01 external PENDING are recorded in STATE.md.

- **Next stage SP-04B — owner-bound GitHub read-only traceability:** begin as a stacked Draft PR on top of SP-04A. First deliver the contract and isolated provider adapter only: explicitly configured repository identity, strict github.com owner/repo/ref/commit validation, public-read-only API access, bounded response/timeouts, redirect and host restrictions, no credentials/private repositories, no writes, and deterministic commit/PR metadata projection. Repository registration and any live repository binding remain blocked until explicit owner approval; no inferred repository identity. No agent execution.

- **SP-04B in progress:** owner-bound public GitHub read-only traceability adapter and synthetic security tests. Contract and initial implementation live in Draft PR #41, stacked on SP-04A PR #40. No live repository binding or API route until explicit owner approval; no GitHub writes or agent invocation.

- **SP-04B adapter checkpoint:** candidate `f81a913c9336687c8a64054862d9571c76fab436`, full CI `53260383134` SUCCESS. ACCEPTED WITH CONDITIONS for the isolated public read-only adapter and synthetic tests only. No live repo binding, route, DB change, GitHub write or agent execution; owner approval/security review required before live use. PR #41 remains Draft, stacked on SP-04A PR #40.


### SP-04B — final documentation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — isolated adapter and synthetic tests only.** Implementation `f81a913c9336687c8a64054862d9571c76fab436`, CI 53260383134 SUCCESS; documentation HEAD `b4e77f9f5b81a362b327fb94c3b8493e4e9b868e`, [CI 53260944672](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53260944672) SUCCESS (job 164939588132). Full audit/lint/typecheck/unit/build/Chrome/PostgreSQL/restore/fresh MFA regression passed. Draft PR #41 remains stacked on #40, unmerged. No real registration or live lookup, private access, credentials, agent execution, GitHub writes, merge or deployment. Independent security review and explicit owner approval remain mandatory before real registration/live use; public perimeter/WAF/DDoS, external-client boundary, hosting/data region, key custody/rotation, encrypted off-site backup/RPO/RTO/drill, DBA retention/provisioning and operational/release gates OPEN; AUTH-01 PR #36 external Windows/PostgreSQL PENDING.

- SP-04C implementation candidate: owner-confirmed, product-scoped local repository metadata registry and explicit feature branch allowlist. Synthetic only, no GitHub calls. Exact-head acceptance pending.


### SP-04C — exact implementation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only offline registry.** Exact implementation `28cc00ea863a5132e9048671e88ff5b67354cd9c`, [CI 53262466316](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53262466316) SUCCESS, verify job `164944388422`. Audit zero vulnerabilities; lint, typecheck, 121/121 unit tests (15 files), build, 3/3 workflow integration, full Chrome/PostgreSQL and cross-cluster restore including populated `hub_repository_binding`, restored HTTPS MFA/demotion/logout PASS. Exact marker: `SP-04C owner confirmation, tenant and role denial, exact branch list, replay, concurrency, revoke, immutable history, audit and package projection PASS`. SP-04A no-write/role/trust regression and SP-03A PostgreSQL invariants PASS. Earlier CI `53262234187` on `6440caf` failed TS2559; fix `4f4285d` retained the synthetic gate. CI `53262338718` on `4f4285d` failed browser harness duplicate binding declaration; block-scoped fixture correction `28cc00e` retained all assertions. Both failed runs excluded. PR #42 canonical Draft on #41; duplicate alternative #43 closed without merge, branch preserved. Registration is blocked in non-disposable DBs and without explicit test mode; no live GitHub access, agent execution, branch operations, main/production, merge or deployment. Owner security/operational gates, public perimeter, approved hosting/data region, key custody/rotation, off-site backup/RPO/RTO, DBA retention/provisioning remain OPEN; AUTH-01 PR #36 external PENDING. UI not delivered in this API-focused candidate; use only synthetic API until owner approves further scope. This acceptance is engineering evidence, not independent review or release approval.


### SP-04C — exact implementation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only managed product repository registry.** Candidate `d71e24abcd3fee694f67fec298773e6cea0aa877`; full [CI 53262466316](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53262466316) SUCCESS, job 164944388422; checked out merge ref 8aef86a of candidate into SP-04B base `1f334ea59b8bea6f61b1344fdf81ef1701290766`. Dependency audit zero vulnerabilities; lint, typecheck, 121/121 unit tests (15 files), production build, Chrome/PostgreSQL and 3/3 workflow integration tests PASS. Browser marker: SP-04C owner confirmation, tenant and role denial, exact branch list, replay, concurrency, revoke, immutable history, audit and package projection PASS. Three history versions and three audit events asserted; restore of all 27 enumerated tables including hub_repository_binding PASS; restored-cluster HTTPS MFA login, demotion and logout PASS; SP-04A no-write/role/trust checks and SP-03A DB invariants PASS.

Earlier failures preserved: CI 53262234187 (`6440caf175053863772448f62ecd6d4414699650`) TS2559 environment typing; fixed in `4f4285d7759bbfaef00c2fc5b72dbf6725579e63`. CI 53262338718 on that SHA failed browser syntax due to duplicated fixture binding identifier; fixed by lexical block in accepted candidate. No assertions, tests or runtime guards removed or weakened. PR #42 remains Draft stacked on #41 (duplicate #43 closed without merge). The delivered registry is API-only and synthetic-only; real registration remains disabled by runtime and PostgreSQL guards. No live GitHub access, provider authentication, private repos, inferred identity, agent execution, branch operations, merge, deployment, main or production modification. Explicit owner authorization and independent review remain required for real registration and live lookup; perimeter/WAF/DDoS, external-client boundary, hosting/data region, key custody/rotation, encrypted off-site backup/RPO/RTO/drill, DBA retention/provisioning and operational/release gates OPEN; AUTH-01 PR #36 external Windows/PostgreSQL PENDING.


### SP-04C — final documentation CI closure (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only registry.** Exact implementation `28cc00ea863a5132e9048671e88ff5b67354cd9c` / CI `53262466316` SUCCESS; exact documentation HEAD `c6218dc217fb51efa5aef3870a0b823f457ccf4e` / [full CI 53263020474](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53263020474) SUCCESS, job `164946123472`. Verified logs: zero dependency vulnerabilities; lint, typecheck, build; 121/121 unit tests (15 files); 3/3 workflow tests; SP-04C explicit owner/tenant/roles/branch/replay/concurrency/revoke/history/audit/package PASS; 27/27 restore incl. `hub_repository_binding`, restored HTTPS MFA/demotion/logout PASS. The earlier reference to `d71e24a` as candidate in the duplicate acceptance entry is a documentation-only commit, not implementation checkout; exact implementation and evidence above are authoritative. PR #42 remains open Draft, no merge/deployment. Real registration, provider access and execution remain disabled; all owner and independent/external release gates remain OPEN, AUTH-01 external PENDING. Next SP-04D: owner-panel UI using existing synthetic-only API, explicit preview/confirmation, stale conflict and disabled-state handling; separate Draft stacked on #42.


### SP-04D — owner repository management UI candidate (2027-01-02)

Stacked on SP-04C PR #42, explicit active product selection, versioned confirmation/revoke preview, cancel, stale reload, disabled-state read-only and existing synthetic-only API. Server capability is a UI hint; POST/DB guards unchanged. Contract and acceptance: `docs/SP-04D-REPOSITORY-OWNER-UI.md`. Implementation and additive unit/Chrome acceptance tests prepared; full exact-head CI pending. No actual provider call or registration outside synthetic mode; main/production/owner gates untouched.


### SP-04D — exact implementation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only owner management UI.** Exact implementation `f2300bc79698ab9f0da15480ee8f0013c6cfc8e3`, [CI 53264273909](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53264273909) SUCCESS, verify job `164950061223`. Zero dependency vulnerabilities; lint, typecheck, 125/125 unit (16 files), build, 3/3 workflow integration; exact Chrome marker `SP-04D owner repository panel explicit product, validation, cancel, confirm, stale refresh, revoke and server-disabled controls PASS`. Tested six immutable binding versions/six audit events, stale UI 409 with reload and fresh confirmation, revoked package v6 NOT_CONFIGURED, disabled controls and no implicit product selection. Prior SP-04C/SP-04A/SP-03A and owner role/revocation/audit/demotion markers PASS, 27/27 restored tables incl. registry, restored HTTPS MFA login/demotion/logout PASS. Prior CI 53263727262 on `1604334` passed new SP-04D marker but failed full regression on ambiguous legacy `select` locator; corrected to `select[name=role]` on `f2300bc` with unchanged assertions and strengthened audit/revoked package check. Excluded failed run. PR #44 remains open Draft stacked on #42 `df408bb`; no new migration or external provider calls. All operational owner/independent review gates remain OPEN; live GitHub access, real registration and agent execution disabled, AUTH-01 external PENDING. No merge/deployment, main/production unchanged. This is engineering evidence only, not release authorization.


### SP-04D — final documentation CI closure (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only owner management UI.** Exact implementation `f2300bc79698ab9f0da15480ee8f0013c6cfc8e3` / CI 53264273909 SUCCESS; exact documentation HEAD `24b0085552d94d6d7889c90f0e81f93d926104ac` / [full CI 53264866488](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53264866488) SUCCESS, verify job 164951915498. Checkout log merge acaf2b9 into SP-04C base `df408bbb31627dc6108e974c7bc9dbe4672d1173`. Logs verified: zero vulnerabilities; lint, typecheck, 125/125 unit (16 files), build, 3/3 workflow integration; SP-04D explicit product, validation, cancel, confirm, stale refresh, revoke and server-disabled controls PASS; SP-04C/04A/03A and owner role/revocation/audit/demotion PASS; 27/27 restore including registry, restored HTTPS MFA/demotion/logout PASS. Draft PR #44 remains unmerged; real registration, live access and execution disabled. Owner/independent/external release gates OPEN; AUTH-01 external PENDING. No main/production or deployment. Next SP-04E: lifecycle safety (archive revokes binding atomically, fresh owner confirmation after activation), separate stacked Draft.


### SP-04E — repository lifecycle safety candidate (2027-01-02)

Archive and repository revocation in one owner-authorized transaction; new migration 014 prohibits lifecycle transition with a confirmed current registry binding. Reactivation restores neither grants nor binding; stale commands cannot re-confirm. Existing owner/MFA, synthetic registry and immutable history guards preserved. Acceptance and additive browser/DB checks: `docs/SP-04E-REPOSITORY-LIFECYCLE.md`. Full exact-head CI pending. No live access, real registration, execution, main/production, merge or deployment; all owner/independent/external gates OPEN.


### SP-04E — exact implementation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only repository lifecycle safety.** Exact implementation `ac98ba8bc88be5fc11b437a6225e645f49e6f61c`, [CI 53265692360](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53265692360) SUCCESS, verify job 164954499277; checkout dfc417b merged exact candidate into SP-04D final evidence `5e7343383500b8e2aeab4aed71a67161e865cda2` (its separate CI 53265435307 SUCCESS). Zero dependency vulnerabilities; lint, typecheck, 125/125 unit (16 files), build, 3/3 workflow integration. Exact marker: `SP-04E lifecycle owner denial, SQL guard, atomic rollback, archive revoke, restore without resurrection, stale and fresh confirmation PASS`. Isolated fixture asserts non-owner and direct SQL denial, owner-event insert failure rolls back registry/audit/grants/product, two archive operations append immutable revoked versions, activate does not restore binding/grants, old expected version rejected, historical replay cannot restore binding, fresh expected version accepted. Four registry versions/four audit events/three owner events; original owner regression remains independently exact. SP-04A/C/D and SP-03A, scoped history, owner roles/revocation/demotion PASS; restore 27/27 including registry; restored HTTPS MFA/demotion/logout PASS.

Initial candidate `39d1e86f93181aeb4408c8818d5749dcf042d13e` CI 53265521692 failed 124/125 unit, SQLSTATE 42P01 because isolated legacy test schema stopped at migration 007. The accepted candidate applies all migrations through 014 in the existing isolated schema and resolves the guard against the safely quoted trigger relation schema with pinned search_path. Failed run excluded; no assertion removed or weakened. PR #45 remains open Draft stacked on #44. No real registration, live GitHub access, branch operations, agent execution, main/production changes, merge or deployment. Legacy inactive confirmed bindings fail closed; repair is out of scope and separately owner-gated. All independent review, owner and external operational/release gates OPEN; AUTH-01 external PENDING. Engineering acceptance only; not release authorization.


### SP-04E — final documentation CI closure (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only repository lifecycle safety.** Exact implementation `ac98ba8bc88be5fc11b437a6225e645f49e6f61c` / CI 53265692360 SUCCESS; exact documentation HEAD `26012fec02c8f5c6bfc890169fb61192923327f8` / [full CI 53266286516](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53266286516) SUCCESS, verify job 164956427734. Checkout abcea94 merged this exact head into SP-04D `5e7343383500b8e2aeab4aed71a67161e865cda2`. Logs verified: zero vulnerabilities; lint, typecheck, 125/125 unit (16 files), build, 3/3 workflow integration; SP-04E lifecycle owner denial, SQL guard, atomic rollback, archive revoke, restore without resurrection, stale and fresh confirmation PASS. SP-04A/C/D, SP-03A, owner role/revocation/demotion and scoped history PASS; 27/27 restore including registry, restored HTTPS MFA/demotion/logout PASS. PR #45 remains open Draft; no real registration, live access, branch operations, agent execution, main/production, merge or deployment. Legacy inactive confirmed bindings fail closed; repair outside scope, separate owner approval required. All independent review, owner and external operational/release gates OPEN; AUTH-01 external PENDING. Next SP-04F: bounded owner-only local repository version history for active/archived products, separate stacked Draft; no historical entry grants current authorization.


### SP-04F — bounded owner repository history candidate (2027-01-02)

Owner-only offline history GET, active and archived products, scoped immutable version cursor, strict limit and historical-only projection. Existing verified MFA/owner policy plus durable owner recheck, no registry or workflow mutation. Unit/Chrome acceptance criteria: `docs/SP-04F-REPOSITORY-HISTORY.md`; full exact-head CI pending. No UI, external calls, real registration, agent execution, branch operations, main/production, merge or deployment. Owner and independent/external gates remain OPEN.


### SP-04F — CI remediation checkpoint (2027-01-02)

Initial candidate `d3567ba997aa4900f73477e71e4acfd9cc0e8730`, CI `53266891354` failed the first owner history GET (403 vs expected 200). Remediation makes product/tenant validation and archived-product row locking atomic with the durable enabled-owner recheck; it retains all role/tenant/demotion/no-write checks. Exact-head full CI pending. PR #46 remains Draft; main/production and owner gates unchanged.


### SP-04E — documentation closure verified

Exact documentation HEAD `1695485192020c822825bea9a0c9274d719dc66d`; full CI [53266845121](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53266845121) SUCCESS. Zero dependency findings; lint/typecheck/unit/build; prior SP-03A/B/C and SP-04A/C/D/E browser/security markers; 27/27 restore and restored MFA/demotion/logout; PostgreSQL workflow invariants and 3/3 workflow integration PASS. PR #45 remains Draft/unmerged; owner/security/release gates stay OPEN.


### SP-04F — fresh owner login fixture correction

CI `53268875279` on `6d50e75aa8ab8081032d7e98880bfc5e83da2590` timed out during dedicated owner login. The fixture now supplies the exact synthetic organization ID and asserts `/api/session` success before history checks; all owner/tenant/demotion denials remain. Exact-head full CI pending.


### SP-04F — login fixture correction

CI `53269469017` on `c225bb2bc927de45fe77e931b4a01465c4068e7e` failed because the fresh owner login fixture omitted the required login identifier (401). The fixture now supplies login + organization + password + TOTP; no application auth changes. Full exact-head CI pending.


### SP-04F — final documentation CI closure (2027-01-02)

**ACCEPTED WITH CONDITIONS — offline synthetic-only owner history API.** Implementation `bdbeccc09231f35bb1037c2a7a306781f5b132ea`; exact documentation HEAD `943e5f584eb81ae8f9bfb749365b53930da404bc`; [full CI 53273487969](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53273487969) SUCCESS, verify job `164979400661`. Zero dependency vulnerabilities; lint/typecheck/build; 143/143 unit tests (16 files); 3/3 workflow integration; SP-04A/C/D/E regressions; SP-04F owner-only history/archived access/cursor/tenant/all-role denial/no-write/demotion PASS; 27/27 restore including repository bindings; restored MFA/demotion/logout PASS. Root cause was trusted-proxy route classification; exact history GET now receives signed `requests` assertion. No auth or quota checks weakened. PR #46 remains Draft; no merge, main/production, deployment, live provider, real registration or execution. Independent security, owner and release gates OPEN; AUTH-01 external PENDING.

**SP-04G accepted with conditions** at implementation HEAD `847a73a`; full CI `53276837742` SUCCESS. **SP-04H accepted with conditions** at implementation HEAD `43dbd90`; full CI `53278732295` SUCCESS. **Next: SP-04I — append-only history persistence boundary (offline).** Implement database-level append-only event storage, immutable provenance, uniqueness/idempotency and transactional version sequencing; prove update/delete denial and tenant isolation with PostgreSQL tests. No production writes, live provider, destructive purge, export or agent execution.


### SP-04F — documentation pointer correction CI closure (2027-01-02)

Documentation closure HEAD `44440681de5a95dd449b0d099f4937e6c0d2ee11`; full exact-head CI [53275374302](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53275374302) **SUCCESS**, verify job `164985490548`. This follow-up corrects the distinction between the implementation HEAD (`943e5f5`) and the earlier documentation commit (`63f4447`); the documentation pointer correction itself is also CI-verified. PR #46 remains Draft, open and unmerged. Engineering acceptance and release gates unchanged.


### SP-04G — read-only repository history UI accepted with conditions (2027-01-02)

Implementation HEAD `847a73af87a5bf3faf5e57cbbdc4c6fe469b9a60`; full exact-HEAD CI [53276837742 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53276837742), all jobs and steps completed successfully. Browser acceptance verified active/archived product context, history rendering and pagination; the active event assertion is the actual confirmed event label `Версия 4 · Подтверждение`. No test weakening. PR #47 remains Draft and unmerged, stacked on #46. Historical rows are read-only and do not confer current authorization. Independent security review, owner approval, external AUTH-01 Windows/PostgreSQL evidence and release gates remain OPEN/PENDING. No merge, main/production changes, deployment, live GitHub provider, registration or agent execution is authorized.


### SP-04H — offline history retention and integrity accepted with conditions (2027-01-02)

Implementation HEAD `43dbd90872709e1cb5a87e979bc71018ddd0569c`; full exact-HEAD CI [53278732295 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53278732295), all jobs completed successfully. Pure deterministic retention evaluator and canonical history integrity verifier; expiry only marks non-destructive archive eligibility, purge is always denied. Tests cover boundary/fail-closed timestamp and policy handling, future/duplicate/unordered records, immutable non-purge decisions and reordered/missing/tampered event detection. No live provider, export, scheduled cleanup, destructive mutation or agent execution. PR #48 remains Draft and unmerged. Independent security review, owner approval, AUTH-01 external Windows/PostgreSQL evidence and release gates remain OPEN/PENDING. No merge, main/production changes or deployment authorized.


### SP-04H documentation closure (2027-01-02)

Documentation HEAD `5a985426d5d5adc5b8a5971eda9d46be8dbe5dd7`; full exact-head CI [53279558255 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53279558255), all jobs completed successfully. SP-04H implementation accepted with conditions at `43dbd90872709e1cb5a87e979bc71018ddd0569c`, full CI `53278732295 SUCCESS`. PR #48 remains Draft/unmerged. OPEN: independent security review, owner approval, AUTH-01 external Windows/PostgreSQL evidence, release gates. No production writes, live provider, destructive purge, export or agent execution.

**Next: SP-04I — append-only history persistence boundary (offline).** Enforce idempotent append keys, tenant-scoped immutable provenance, transactionally serialized version sequencing and PostgreSQL denial of UPDATE/DELETE/TRUNCATE. Disposable loopback `hub_test` only; no production writes, live provider, purge, export or agent execution.


### SP-04I — append-only history persistence boundary accepted with conditions (2027-01-02)

Implementation HEAD `7a305b317421bc41cb041649c498682a32b4cc14`; full exact-HEAD CI [53281185894 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53281185894), including lint, typecheck, unit/build and Chrome/PostgreSQL/restore/fresh-MFA acceptance. PostgreSQL persistence fixture is run only after the duplicate-bootstrap invariant assertion; bootstrap still verifies exactly one organization before and after the duplicate attempt. PR #50 is the sole authoritative Draft; duplicate PR #49 is closed without merge. Coverage includes idempotency uniqueness, concurrent version claim, provenance, UPDATE/DELETE/TRUNCATE denial and tenant-isolation cases. Conditions/OPEN: independent security review, owner approval, AUTH-01 external Windows/PostgreSQL evidence, deeper transactional projection/history rollback and restore verification, and release gates. No production writes, live provider, destructive purge, export, merge, deployment or agent execution.

**Next: SP-04J — atomic history/projection transaction and recovery verification (offline).** Prove current binding projection and append-only history commit or roll back together, enforce idempotent retry semantics across transaction failure, and verify restore/recovery preserves event order, uniqueness and tenant boundaries. Disposable PostgreSQL only; no production writes or live provider.


### SP-04I final documentation CI closure — 2027-01-02

PR #50 exact documentation HEAD `38d7ffde3636bc0d313e732069a4649715bf8773`, [CI 53281890993 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53281890993), verify job 165006267225; implementation acceptance and external gates unchanged.

### SP-04J — atomic repository history/projection recovery acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — disposable offline PostgreSQL evidence only.** Implementation HEAD `56bfd2dabd4bc8f71984c0b8dd6aa9b1a65bbf93`, full [CI 53284116414 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53284116414), verify job 165013365236. Audit zero vulnerabilities; lint, typecheck, 159/159 units (18 files), build, 1/1 actual transaction and 1/1 scoped restore integration tests, 3/3 workflow integration, 27/27 cross-cluster full-table matches, restored HTTPS MFA/demotion/logout PASS. Markers: `SP-04J_TRANSACTION_ROLLBACK_REPLAY_PASS`, `SP-04J_SQL_FAULT_DISCONNECT_TENANT_CONCURRENCY_PASS`, `SP-04J_RESTORE_ORDER_UNIQUENESS_TENANT_AUDIT_RECEIPT_PARITY_PASS`. Tests exercise restricted runtime role SQL permission faults on history/audit/receipt, thrown failure, backend termination, no partial persisted rows, exact same-key concurrent retry, stale distinct-command conflict and corrected retry, payload mismatch, two tenant/owner boundaries, version order and unique keys, restored audit digest chain and receipt parity, revoke without resurrection, missing/duplicate/reordered/tampered observed history rejection. No separate mutable projection exists; it is derived from the latest persisted row. No schema or runtime changes. Initial CI 53282747043 (4911765) SUCCESS was incomplete coverage; CI 53283489711 (155e015) FAILURE due to teardown of the intentionally killed shared pool, excluded; isolated bounded disposal and accurate API operation scope in final candidate. All prior checks preserved.

PR #51 is the sole Draft and remains unmerged. Restore integrity is relative to the source snapshot, not an external trust anchor; DB default event UUID and API replay key/24h receipt remain distinct. Independent security review, owner approval, AUTH-01 external Windows/PostgreSQL evidence and release/operational gates OPEN/PENDING. No production writes, live provider, export, purge, agent execution, merge or deployment. Details: docs/SP-04J.md.

**Next SP-04K:** offline durable repository-event request-key linkage and replay boundary beyond receipt TTL; separate Draft on accepted SP-04J. Define legacy treatment and fail-closed key conflicts, preserve owner/tenant and append-only invariants; no live use or schema speculation.


### SP-04J — final documentation CI closure (2027-01-02)

Exact documentation HEAD `49ae7b9f7750b6eedca780401028372fc8d7d39e`, [full CI 53284738283 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53284738283), verify job 165015394533. All 159 unit tests, three SP-04J markers, 27 full-table restore comparisons, restored MFA and 3 workflow integration tests passed again. Implementation `56bfd2dabd4bc8f71984c0b8dd6aa9b1a65bbf93` / CI 53284116414 SUCCESS. PR #51 sole authoritative Draft, unmerged; engineering acceptance conditions and owner/external gates unchanged.

### SP-04K — durable event-to-request key linkage (offline; started)

Single stacked Draft on SP-04J. Contract and initial pure key derivation in `docs/SP-04K.md`, `src/domain/repository-event-key.ts` and its unit tests. No runtime wiring, migration, live provider, production writes, export, purge or execution. Initial local Node smoke passed; full exact-head CI and disposable PostgreSQL implementation acceptance pending.


### SP-04K — verified API/persistence semantics checkpoint (2027-01-02)

PR #52 exact starting HEAD 20f1d85 had full CI 53285457755 SUCCESS, but this was only the pure key-derivation candidate and does not constitute SP-04K implementation acceptance. Direct source inspection established the actual route → executeIdempotent → confirmRepositoryBinding → hub_repository_binding + hub_audit_event lineage. Generic receipt namespace is (org_id,actor_id,idempotency_key,operation), payload digest includes productId, operation is repository.confirm for both confirm/revoke, and receipt expires after 24h; expired receipts are deleted and the callback runs again. Migration 015 adds a separate random UUID unique only per org/product, not linked to the caller key. Therefore current behavior permits a second append after receipt expiry and cannot prove request-to-event lineage. Existing owner/MFA, active product, sequential version, audit digest and append-only triggers remain mandatory.

SP-04K semantics and test matrix are recorded in docs/SP-04K.md: preserve the existing namespace; add a separate append-only durable mapping with the same namespace dimensions and product/payload/event response lineage; replay identical payload without mutation after TTL; conflict on payload/product mismatch; legacy rows and expired receipts without mapping remain LEGACY_UNKNOWN and fail closed (no inferred provenance). Actor remains a namespace dimension and current owner/MFA checks remain required. No runtime/schema change has yet been made. Acceptance items for durable route integration, disposable PostgreSQL TTL/concurrency/rollback/restore and exact-head CI remain OPEN. PR #52 stays the sole Draft and unmerged. Main/production and owner gates unchanged.


### SP-04K — durable repository event/request-key linkage ACCEPTED WITH CONDITIONS (2027-01-02)

Implementation exact HEAD `bcc10d86d2c673432947e2f36d95220f40b48578`; full CI [53299837812 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53299837812), verify job `165062965446`. Dependency audit, lint, typecheck, unit tests, production build and the complete Chrome/disposable-PostgreSQL/cross-cluster-restore/fresh-MFA job all succeeded. Evidence includes restored `hub_repository_event_request` table parity, SP-04J rollback/replay and SQL-fault/concurrency markers, restored audit/history/receipt tables, owner-only fresh MFA, demotion/logout, and all prior SP-04I/J regression checks. PostgreSQL append-only trigger checks remain active; parent-table TRUNCATE checks explicitly assert FK SQLSTATE `0A000` without widening the shared denial oracle.

SP-04K durable request-to-event mapping, route/persistence linkage, TTL replay/conflict behavior, cross-product collision handling, legacy unknown fail-closed handling, rollback/concurrency and restore parity are accepted on the disposable offline test boundary. No production writes, live provider, export, purge or agent execution. PR #52 is the sole Draft and remains unmerged.

Conditions/OPEN: independent security review; owner approval; external AUTH-01 Windows/PostgreSQL evidence; separate operational/release gates; review of restore evidence against an independently trusted backup anchor. Acceptance does not authorize merge, deployment, live GitHub access or owner-gate bypass. Main and production unchanged.


### SP-04L — independent backup provenance and restore trust boundary (started 2027-01-02)

Single Draft workstream on branch feature/sp04l-restore-trust-boundary, based on SP-04K documentation closure HEAD e7ce3c23cdea97cd5adada286ef246425dd0f175 (CI 53300573951 SUCCESS). Scope and acceptance criteria: docs/SP-04L.md. Goal is to establish whether restore artifacts have an independently verifiable trust anchor beyond source-snapshot parity, with offline synthetic artifacts and disposable PostgreSQL only. Required evidence includes real backup/manifest/storage/restore lineage, owner-controlled authority, anti-tamper and anti-rollback verification, complete inventory/digest binding, preflight-before-mutation, tenant separation, interrupted-restore behavior and exact target-state checks. No schema/runtime change before source inspection. If independent provenance is unavailable, retain UNVERIFIED_SOURCE and leave criteria OPEN. No production access/writes, live provider, export, purge, agent execution, merge, deployment or owner-gate changes.


SP-04L source-inspection checkpoint: scripts/ci-restore.sh, .github/workflows/ci.yml and scripts/ci-restored-login.mjs inspected. Existing CI uses disposable PG16 source/restore clusters, pg_dump -Fc/pg_restore --single-transaction, then compares per-table row counts and MD5 of ordered row JSON, followed by restore integration and HTTPS MFA/demotion/logout. Inspected paths do not provide independently stored/signed manifest, external monotonic sequence or authenticated backup identity; current evidence proves parity against the live CI source snapshot only. Artifact authenticity and anti-rollback are therefore UNVERIFIED_SOURCE. No schema/runtime change. See docs/SP-04L.md; wider operational backup/key-custody inventory remains OPEN.


## SP-04L evidence checkpoint — 2027-01-02
Implementation 67d1e6dd050d7ec476c4fdeac2285f3889cf376a, CI [53302766052 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53302766052), job 165072116700: 170 tests passed, including seven manifest tests and one actual disposable PostgreSQL test; SP-04I/J markers and restored event-request parity passed. Offline candidate only: canonical manifest, SHA-256 artifact binding, pinned synthetic digest, rejection of altered bytes/truncation/substitution, altered manifest, source/schema/tenant mismatch and stale sequence relative to supplied policy. Missing/extra inventory mutations are rejected by pinned digest; expected inventory mismatch also tested. PostgreSQL sentinel rows unchanged after tampered-byte preflight and interrupted transactional update. This is not a real pg_restore preflight or a complete database snapshot comparison. Row-count/digest metadata is bound but not independently derived from artifact contents; explicit row-count drift, complete inventory extraction, valid actual artifact restore, and full target-state negative matrix remain OPEN. No independent operational anchor found in inspected repository paths; retention.mjs concerns rate/denial rows, not backups. Authenticity and operational anti-rollback remain UNVERIFIED_SOURCE. External key custody, owner/security/release gates and real restore preflight remain OPEN. Status: offline prototype verified, full SP-04L acceptance OPEN. Next independent offline work: SP-04M actual artifact inventory and restore verification, without claiming external provenance. No runtime/schema or production changes.


## SP-04M evidence checkpoint — 2027-01-02
Implementation exact HEAD `5ccc33023a225d37a67e46bb078ba918f72a0806`; full CI [53305212581 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53305212581), verify job 165079807537. Logs confirm real synthetic PostgreSQL 16 custom-format `pg_dump -Fc`, separate disposable restore service, restore into isolated staging, independent public-table enumeration with canonical row counts and SHA-256 row digests, pinned synthetic source/tenant/migration expectations, then target restore only after staging comparison. Negative archive-content cases emitted PASS for missing table, extra table, row-count drift, digest drift, source mismatch, tenant mismatch, migration mismatch and schema mismatch; manifest/byte tamper, truncation, substitution and stale sequence remain covered by SP-04L verifier tests. A deliberately interrupted real pg_restore into disposable DB asserted rollback and exact before/after state; valid restore compared expected inventory. Full SP-04I/J/K and Chrome/MFA restore regression passed in same CI. Scope is synthetic CI only; fixture expectations are test oracles, not independent provenance. OPEN: operational source-cluster identity proof, independent trust anchor/signature and anti-rollback, external key custody, real operational backup/restore integration, broader partial/corrupt archive matrix and release/security/owner gates. SP-04L UNVERIFIED_SOURCE remains. Status: ACCEPTED WITH CONDITIONS for offline synthetic artifact verification only; not production restore certification.


## SP-04N evidence checkpoint — 2027-01-02
Implementation exact HEAD `f25d8c3cc217b78d4466a88a19359d7accc3a587`; full CI [53307097181 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53307097181), job 165085731463. Audit, lint, typecheck, unit, build, Chrome/database guards, cross-cluster restore and fresh MFA all passed. New offline tests exercised canonical manifest + artifact SHA-256 payload, Ed25519 verification using an injected trust bundle, key rotation/overlap, revoked-key rejection, payload/artifact/key-id/signature substitution, stale sequence/replay rejection, and fail-closed behavior when trust bundle or sequence policy is absent/unavailable. Sidecar digest alone is not accepted as authentication: verifier requires an independently injected key bundle and valid signature. Scope is synthetic unit tests only; this does not establish a real external trust anchor. OPEN: explicit unknown-key negative fixture (distinct from revoked-key), concurrent/atomic sequence commit semantics, trusted timestamp/sequence service, external key custody and operational rotation, real trust-service outage integration, production/runtime integration, security review and owner/release approval. No production keys or live services used. Status: ACCEPTED WITH CONDITIONS for offline protocol behavior only; not provenance certification.


## SP-04O evidence checkpoint — 2027-01-02
Implementation exact HEAD `d35977175ff7b0bdba0282e30f5ac33c3a9b9c28`; full CI [53309627579 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53309627579). Full verify job passed: audit, lint, typecheck, 177/177 unit tests, build, Chrome/database guards, SP-04I/J/K/L/M regression, disposable PostgreSQL restore parity and fresh MFA. SP-04O tests verify distinct UNKNOWN_KEY and REVOKED_KEY outcomes; duplicate/malformed trust bundle returns MALFORMED_TRUST_BUNDLE fail-closed; verification does not advance sequence; shared synthetic atomic compare-and-advance allows exactly one concurrent same-sequence commit and one replay rejection; source identity isolation and commit failure behavior are covered. ACCEPTED WITH CONDITIONS for offline synthetic protocol only.

OPEN: in-memory policy is not durable/distributed anti-rollback; external trust anchor, external key custody and operational rotation, trusted timestamp/sequence service, production/runtime integration, security review, owner and release gates remain OPEN. Synthetic keys and in-memory policy are not provenance. No production keys/live service/runtime integration used.

## SP-04P evidence checkpoint — 2027-01-03 (Asia/Vladivostok)

**ACCEPTED WITH CONDITIONS — offline synthetic attestation binding only.** Implementation exact HEAD `dabab0f0daf4b3fa14ddb014e7e1fc92b70cb33d`; full [CI 53312977044 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53312977044), verify job 165104124540. All steps successful: zero dependency vulnerabilities, lint, typecheck, 185/185 unit tests (8 new SP-04P, 4 SP-04N, 3 SP-04O executed), production build, Chrome/database guards, SP-04I/J transaction/rollback/tenant/concurrency and restored history/receipt parity, restored hub_repository_event_request, SP-04L disposable PostgreSQL guard, all eight SP-04M content denials and actual artifact staging preflight, fresh MFA and 3 workflow integration tests. No workflow or existing test changed.

SP-04P verifies authenticated snapshot and captured policy method binding against post-verification and policy-callback mutation, genuine independent two-source advancement and replay rejection, key-ID alias substitution denial, legacy unbound signature denial, strict base64/Ed25519 lengths, all-entry public-key validation (including unrelated/revoked malformed/non-Ed25519/private/concatenated PEM), malformed signed source/sequence before policy reads, and sync/async false commit rejection. v2 synthetic signing input intentionally rejects legacy unbound signatures; not a compatibility claim.

PR #57 remains sole Draft/unmerged. OPEN: independent trust anchor/source provenance (SP-04L UNVERIFIED_SOURCE), external key custody and operational rotation, real trusted timestamp and durable/distributed sequence service, trust outage integration, key-to-source authorization, revocation between verification and commit, restore/sequence transactional coordination, production/runtime integration, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL. Synthetic keys/policy are not provenance. No merge, main/production change, deployment, live provider, or agent execution.

**Next SP-04Q:** offline durable sequence policy on a separate disposable PostgreSQL boundary; explicitly registered sources, atomic compare-and-advance with separate connections, stale/unknown sources, restart/reconnect persistence and rollback/failure behavior. Not an external anti-rollback service.

## SP-04Q evidence checkpoint — 2027-01-03 (Asia/Vladivostok)

**ACCEPTED WITH CONDITIONS — actual disposable PostgreSQL sequence policy only.** Implementation exact HEAD `22368612a4e5c29ee88228ca8bce0acd1c69b356`; full [CI 53314557095 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53314557095), verify job 165109052254. All steps passed: zero vulnerabilities, lint, typecheck, 188/188 unit/integration tests including 3 actual SP-04Q disposable PostgreSQL tests, full build, Chrome/database guards, SP-04I/J transactional/tenant/concurrency/restore parity, hub_repository_event_request restored, SP-04L preflight, all SP-04M content denial and actual staging preflight markers, SP-04N/O/P tests, fresh MFA, 3 workflow integration tests. No existing test or CI workflow altered.

Markers: SP-04Q_PG_ATOMIC_COMPARE_ADVANCE_PASS, SP-04Q_PG_RECONNECT_REPLAY_UNKNOWN_PASS, SP-04Q_PG_ROLLBACK_OUTAGE_RETRY_PASS. Actual distinct PostgreSQL backend sessions, two non-mutating verifications and concurrent same-sequence commit (one success, one rejection), independently advanced second source, stale/equal replay and unknown source denial, no implicit registration, floor persisted across client reconnect, post-verification mutation bound to original source/sequence, bad-signature denial, transaction rollback from deliberate interruption, closed-client read/commit fail closed with exact before/after fixture rows and successful retry. One conditional SQL UPDATE per source. Scope: randomly named disposable loopback hub_test schema; no deployed schema or runtime migration.

PR #58 sole Draft/unmerged. OPEN: server crash/restart/backup rollback and ambiguous commit outcome, external durable/distributed anti-rollback service, trusted timestamp, independent trust anchor/source provenance (SP-04L UNVERIFIED_SOURCE), external key custody and operational rotation, real trust-service outage integration, key-to-source/tenant authorization, revocation between verification/commit, restore/sequence transactional coordination, production/runtime integration, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL. Synthetic keys/DB policy are not provenance. No merge, main/production access/write/deployment, live provider, or agent execution.

**Next SP-04R:** offline scoped key/source/tenant authorization and observable revocation at commit boundary; no externally trusted authorization or atomic cross-service revocation claims.

## SP-04R evidence checkpoint — 2027-01-03 (Asia/Vladivostok)

**ACCEPTED WITH CONDITIONS — offline synthetic scoped policy and observed commit-time trust recheck only.** Implementation exact HEAD `7708b5f3145c0438611d5e48cc23f9c5252d5964`; full [CI 53316117731 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53316117731), verify job 165113981441. All steps passed, zero vulnerabilities, lint, typecheck, 194/194 tests (6 actual SP-04R tests, 8 SP-04P, all 3 real SP-04Q PostgreSQL tests and markers), build, Chrome/database guards, SP-04I/J transactional/tenant/concurrency/restore parity, hub_repository_event_request restored, SP-04L preflight, all SP-04M content denial/actual stage preflight, SP-04N/O tests, fresh MFA, 3 workflow integration tests. No existing tests or CI workflow changed.

Evidence: authenticated exact key/source/tenant scope and cross-scope signed denials before sequence reads; unavailable/malformed/duplicate/wildcard grants and malformed scope identity; observable revoked/removed signing key, removed grant, injected policy outage and policy-generation rollback before commit; immutable candidate and captured store methods despite mutation; newer generation retaining grant and replay recheck. The new scoped wrapper is a distinct offline prototype, not a mandatory live gate. Recheck is not atomic across services; races after final lookup remain.

PR #59 sole Draft/unmerged. OPEN: independent trust anchor/source provenance (SP-04L UNVERIFIED_SOURCE), owner-controlled authorization source, durable generation rollback prevention, atomic cross-service revoke/authorization, external key custody and operational rotation, real trusted timestamp and distributed sequence service, server crash/restore rollback and ambiguous commit, real trust-service outage integration, restore/sequence transactional coordination, production/runtime integration, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL evidence. Synthetic keys/policy/DB not provenance. No merge, main/production changes, deployment, live provider, or agent execution.

**Next SP-04S:** offline actual signed artifact staging and reserve-before-target restore orchestration. Denial/preflight/reservation failure must not invoke target; confirmed reservation stays consumed after target failure. Actual rollback evidence must be verified separately; no distributed atomicity claims.

## SP-04S evidence checkpoint — 2027-01-03 (Asia/Vladivostok)

**ACCEPTED WITH CONDITIONS — actual disposable signed artifact restore/reservation boundary only.** Implementation exact HEAD `96842d737c346f769f9bf18d7976c2c596f281bb`; full [CI 53317705910 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53317705910), verify job 165118998886. All steps passed, zero vulnerabilities, lint, typecheck, 198/198 tests (4 SP-04S offline coordinator tests, 6 SP-04R, 3 actual SP-04Q tests/markers), build, Chrome/database guards, SP-04I/J transactional/tenant/concurrency/restore parity, hub_repository_event_request restored, SP-04L preflight, all SP-04M negative/actual staging markers, SP-04N/O/P regression, fresh MFA, 3 workflow integration tests. CI workflow adds only the new mandatory real harness invocation; no prior check/test removed or weakened.

Actual CI markers: SP-04S_REAL_PREFLIGHT_ZERO_TARGET_MUTATION_PASS; SP-04S_REAL_COMPETING_RESTORE_SINGLE_TARGET_PASS; SP-04S_REAL_RESTORE_ROLLBACK_CONSUMED_RESERVATION_PASS. Separate disposable restore service generated a real signed pg_dump -Fc. Tampered bytes denied before stage; genuinely signed altered rows and signed wrong schema denied in isolated staging before sequence reservation or target invocation; exact prior fixture table inventory/row counts/SHA-256 unchanged. Two staged same-sequence attempts allowed exactly one target invocation and one unconfirmed-reservation denial. Valid target matches fixture plus sentinel. Deliberately conflicting actual pg_restore --single-transaction failed after confirmed reservation; independent fixture snapshot unchanged, reserved floor remained advanced, same-sequence replay denied before target, higher signed sequence restored a clean target. Synthetic unit tests additionally verify callback copy isolation, staging denial, ambiguous/explicit reserve failure and no target call, consumed reservation after target failure. Coordinator honestly reports target UNVERIFIED on failed callback; separate harness proves the actual fixture rollback, not a distributed transaction.

PR #60 sole Draft/unmerged. OPEN: independent trust anchor/source provenance (SP-04L UNVERIFIED_SOURCE), owner-controlled authorization source, durable generation rollback prevention, atomic cross-service revoke/authorization, external key custody and operational rotation, real trusted timestamp and distributed sequence service, server crash/restore rollback and ambiguous commit/restore reconciliation, actual trust-service outage integration, global restore/sequence transactional coordination and operational recovery, production/runtime integration, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL evidence. Synthetic keys/policy/DB not provenance. Reserve-before-target may consume sequence on restore failure; no automatic recovery or production restore certification. No merge, main/production changes, deployment, live provider, or agent execution.

**Next SP-04T:** offline atomic reservation receipt journal and exact operation/payload binding for reconciliation; never infer target restore completion from reservation.

## SP-04T evidence checkpoint — 2027-01-03 (Asia/Vladivostok)

**ACCEPTED WITH CONDITIONS — actual disposable PostgreSQL reservation receipt and exact read-only reconciliation only.** Original exact HEAD `3edc729f86b1e3767f445c60558f8e7c2d284361`, [full CI 53319373446 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53319373446), verify job 165124331077, 201/201 tests including all three original SP-04T tests and markers. Strengthened exact implementation/evidence HEAD `b6fe2bc248fa2a2fd804d1f79132748c7da7162a`, [full CI 53320136529 SUCCESS](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53320136529), verify job 165126763228: 201/201 including all three expanded real PostgreSQL tests, zero vulnerabilities, audit/lint/typecheck/build, Chrome/database guards, SP-04I/J transaction/tenant/recovery parity, SP-04L/M actual preflight/restore, SP-04N/O/P/Q/R regression and all three SP-04S real artifact restore markers, fresh MFA, three workflow integration tests. Only additive assertions in the original SP-04T test file; no adapter/workflow or prior checks weakened.

Markers: SP-04T_SQL_SESSION_BINDING_UNIQUE_PASS, SP-04T_DIRECT_CTE_RACE_UNKNOWN_SOURCE_PASS, SP-04T_ATOMIC_RESERVATION_RECEIPT_PASS, SP-04T_RECONNECT_EXACT_BINDING_CONFLICT_PASS, SP-04T_ROLLBACK_FLOOR_AND_JOURNAL_PASS.

Code and evidence: one data-modifying CTE (conditional floor UPDATE WHERE source_id and last_sequence<candidate, followed by receipt INSERT SELECT from the UPDATE RETURNING) in one SQL statement; no journal UPDATE/DELETE in adapter, only floor UPDATE and receipt INSERT/read. The fixture has PRIMARY KEY(operation_id) and UNIQUE(source_id,sequence); actual duplicate source/sequence INSERT and duplicate operation_id at higher sequence denied with SQLSTATE 23505; conflict leaves complete floor/journal fixture snapshot unchanged. Distinct pg_backend_pid values, two scoped non-mutating verifications, concurrent commands exactly one commit/receipt; direct competing CTE calls exactly one true and one false, no implicit unknown-source registration, separate source advancement. Receipt row matches original authenticated source/tenant/key/sequence and SHA-256 of signed payload after caller manifest/envelope mutation. **Operation ID is caller-supplied, captured and uniqueness-bound to the authenticated payload receipt; it is not itself a field signed by the attestation.** No assertion that the receipt itself has an independent signature, provenance, or arbitrary-admin immutability.

Reconciliation after actual successful local SQL commit, deliberately discarded acknowledgement and client reconnect: exact binding CONFIRMED, same-sequence changed signed payload or higher sequence CONFLICT, no matching row UNCONFIRMED, closed connection UNAVAILABLE; every receipt state explicitly target UNKNOWN. Actual interrupted local transaction rolls back both floor and journal, exact snapshot unchanged; transaction-local receipt visibility is not durable commit proof. No target restore invocation or automatic replay/recovery inferred. No actual ambiguous network commit was induced.

PR #61 sole Draft/unmerged. OPEN: external trust anchor/source provenance (SP-04L UNVERIFIED_SOURCE), owner authorization source, durable generation rollback prevention, external key custody and operational rotation, real trusted timestamp/distributed sequence service, server crash/restore rollback and actual ambiguous commit/reconciliation/outage recovery, immutable storage under arbitrary DB administrator access, cross-service revocation races, global restore/sequence transactional coordination and operational recovery, journal integration into restore/runtime or production, independent security/owner/release gates, and AUTH-01 Windows/PostgreSQL evidence. Synthetic keys/policy/DB not provenance. No main/production changes, merge, deployment, live application GitHub/provider access, or agent execution.

**Next SP-04U:** offline journaled restore coordination requiring both fresh acknowledged reservation and independently read exact receipt before target; simulated lost acknowledgement must not automatically invoke target even if receipt confirmed. Explicitly separate receipt evidence and target state, exercise actual disposable SQL target callbacks and preserve SP-04S real pg_restore regression.
