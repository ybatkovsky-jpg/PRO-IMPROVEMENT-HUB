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
