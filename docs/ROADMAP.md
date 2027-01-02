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

## Current implementation state — 2027-01-02

### Phase 0 — Foundation
- Baseline, architecture and threat model artifacts exist. Hosting/data region, external security review and production operational decisions remain owner gates.

### Phase 1–2 — Product registry, feedback, requirements and approval
- SP-03A: ACCEPTED WITH CONDITIONS for isolated schema/domain services.
- SP-03B: API/resource families implemented and independently exercised by exact-head CI; technical acceptance is scoped to the documented candidates.
- Feedback intake, immutable originals, request linkage, versioned requirements and owner approval are browser-verified.

### Phase 3–4 — Delivery orchestration, quality and acceptance
- SP-03C core browser acceptance: ACCEPTED WITH CONDITIONS. Candidate `6c2c19daf2ef06c0ad29294506761dd18cf61c22`, CI #53252232167 SUCCESS; documentation closure commit `0606db6`, CI #53252922434 SUCCESS. Draft PR #35.
- SP-03C.8 dependency authoring: ACCEPTED WITH CONDITIONS. Candidate `9c4da9362b647ef7525b01d884e4d28154169ade`, CI #53254843246 SUCCESS; documentation closure commit `aa1f458`, CI #53255338575 SUCCESS. Draft PR #38.
- Browser acceptance covers feedback → request → approved requirements → assigned work → evidence → independent review → owner decision, five roles, mobile, offline/conflict/session recovery, stable pagination and owner-only dependency creation.
- SP-02L and SP-02M: ACCEPTED WITH CONDITIONS for isolated proxy-reference and synthetic multiprocess-quota verification (Draft PRs #16/#18).

### Next engineering stage — SP-04A
- Prepare immutable, versioned agent task packages from approved requirement versions and work-item scope.
- Include role, expected output, acceptance criteria, allowed repository/branch boundaries, required evidence and prohibited actions.
- Add read-only GitHub repository/branch/commit/PR traceability; no GitHub write integration in the first package.
- Keep package export deterministic, auditable and idempotent. Do not invent credentials or allow an agent to alter owner gates.
- Draft plan/specification and synthetic acceptance before implementation.

### OPEN external / owner release gates
Independent security review; actual public reverse-proxy/WAF/DDoS perimeter and external-client boundary test; owner-approved hosting/data region; secret/key custody and rotation; encrypted off-site backup with approved RPO/RTO and restore drill; DBA-approved retention/provisioning; owner operational/release approval. AUTH-01 PR #36 Windows/PostgreSQL local acceptance remains external PENDING despite CI SUCCESS/CLEAN.

No merge, production migration, deployment, live credentials or pilot is authorized by technical acceptance.
 
## Security engineering continuation — SP-02L

SP-02L closes the remaining implementation-level gap identified by the SP-02C–K review: the app verifies HMAC proxy assertions, but prior browser/restore tests generated them inside the test server rather than crossing a separately running trust boundary.

Scope: a fixed-upstream HTTPS edge proxy, removal of client-supplied forwarding/assertion headers, source-IP pseudonymization with a separate HMAC salt, bounded request bodies, current/previous signing-key overlap, and browser/restore integration through the proxy. This is a reference implementation and synthetic perimeter test, not a production deployment or independent security certification.


## SP-02M — multiprocess request-quota correctness

Verify that installation-wide and per-source quotas remain atomic across independent Node processes, distinct source peers and concurrent request bursts. Exercise exact boundary counts, persistent counters after worker restart, bounded denial records, and fail-closed behavior on database/configuration failure. This is a synthetic integration package; no production traffic or live credentials.
