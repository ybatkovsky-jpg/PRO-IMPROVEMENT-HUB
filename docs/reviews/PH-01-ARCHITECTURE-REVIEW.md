# PH-01 — Independent Architecture Review

Date: 2026-12-31
Scope: Initial product vision, architecture, delivery protocol, roadmap, ADR-0001.
Reviewer: Independent document-based architecture pass.
Verdict: ACCEPT WITH REQUIRED CLARIFICATIONS before implementation.

## Executive assessment

The standalone control-plane direction is sound. Separating universal workflow invariants from product-specific profiles is the correct foundation. Owner approval, traceability, evidence provenance, independent review, least privilege, and no implicit production writes are appropriate principles.

The documents are not yet implementation-ready. The following gaps must be resolved in the MVP specification.

## Findings

### PH01-01 — Feedback and change requests are incorrectly coupled (HIGH)
The conceptual model gives ImprovementRequest a single feedback_id. Several reports may describe one issue; one report may contain multiple requests; duplicates may be discovered after triage.
Required: preserve Feedback as immutable source observations. Add explicit links between feedback and requests with link types such as originates, duplicate-of, supports, and contradicts. Never silently discard source submissions.

### PH01-02 — Request and delivery lifecycles are conflated (HIGH)
One lifecycle combines owner decisions, engineering execution, independent review, and closure. This breaks down when one request decomposes into multiple work items or PRs.
Required: separate state machines for feedback intake, improvement request, work item execution, review gate, owner acceptance, and (later) release. A request may have multiple work items.

### PH01-03 — Product profiles need validated, versioned contracts (HIGH)
A free-form configuration blob is insufficient for safe agent execution.
Required: define versioned sections for product/domain, canonical sources, repositories/branches, environments, architecture constraints, data classification, allowed actions, test strategy, approval gates, and retention. Pin exact profile version to each request and work item.

### PH01-04 — Agent permissions are not operationalized (CRITICAL)
Separate read/propose/write/approve/deploy capabilities are stated but no executable permission model exists.
Required: capability grants scoped by product, repository, branch, operation, environment, and expiry. Deny by default. Use task-scoped grants. Never expose raw provider tokens to agent prompts. GitHub stays read-only in MVP.

### PH01-05 — Evidence needs provenance and integrity metadata (HIGH)
A file reference and timestamp do not prove which actor, tool, version, commit, environment, or command produced evidence.
Required: record actor/agent identity, tool/version, source, exact command or scenario, timestamps, exit status, target commit SHA, environment, artifact digest, and limitations. Distinguish machine evidence from manually asserted evidence.

### PH01-06 — Security and tenancy are underspecified (HIGH)
"Multi-tenant-ready" is not a security design.
Required: MVP threat model, organization/product authorization, secure authentication, audit access controls, encrypted secret references, attachment validation, prompt-injection defenses, rate limits, backup/restore, and deletion/export policy.

### PH01-07 — Prioritization risks false precision (MEDIUM)
Required: show value, effort, risk, urgency, dependencies, and confidence separately. Expose rationale, allow owner override, and never present an opaque composite score as objective truth.

### PH01-08 — Non-functional targets are missing (MEDIUM)
Required: define availability, latency, recovery, accessibility, browser support, and operational limits after hosting and usage assumptions are known. Do not invent targets prematurely.

### PH01-09 — Initial integration scope is too broad (MEDIUM)
Agent orchestration, GitHub writes, CI, Telegram, portfolio analytics, and multi-user tenancy are too much for the first release.
Required: first prove intake → specification → owner approval → manually assigned work → evidence → independent review → owner acceptance. GitHub is read-only in MVP.

### PH01-10 — Profile changes must not silently alter in-flight work (HIGH)
Required: pin profile version on each request/work item. Updating a profile must not mutate existing approved criteria. Migration requires an explicit audited decision.

## Required changes before implementation

1. Feedback-to-request lineage and duplicate handling.
2. Separate state machines by lifecycle aggregate.
3. Versioned profile schema and profile pinning.
4. Capability-based agent authorization and explicit approval gates.
5. Evidence provenance and artifact integrity metadata.
6. MVP security/threat model.
7. Narrow MVP and read-only GitHub.
8. Functional requirements and acceptance matrix.
9. NFR discovery after deployment assumptions are known.

## Not reviewed / not claimed

No source code, database schema, authentication, deployment, CI, or running application was available. No live GitHub write integration or agent execution was tested. This review does not certify security or production readiness.

## Final verdict

ACCEPT WITH REQUIRED CLARIFICATIONS. Product direction is accepted as a foundation. Implementation should not start until high/critical findings are reflected in the MVP specification and the owner approves the technology/deployment decision.
