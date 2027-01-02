# Architecture

## Direction

PRO Improvement Hub is a standalone, product-agnostic control plane. It coordinates improvement work; it does not host connected products' source code or replace their runtime.

Start as a modular monolith with explicit boundaries. Split services only when operational evidence justifies it.

## Logical components

1. Web application: portfolio, product workspaces, intake, request details, planning, review, acceptance, reporting.
2. API/application layer: authorization, domain workflows, validation, transactions.
3. Core domain: products, feedback, requests, requirements, decisions, work items, approvals, evidence, audit.
4. Workflow engine: state transitions, gates, assignments, retries, deadlines, escalation.
5. Agent orchestration: role-based task envelopes, context packaging, run status, outputs, evidence references.
6. Integration adapters: GitHub first; later CI, messaging, and development agents.
7. Evidence service: immutable references and metadata for screenshots, logs, reports, commits, PRs, acceptance.
8. Notifications and reporting.

## Universal core vs product configuration

Core invariants: original feedback retention, traceability, explicit transitions, authorization, approvals, audit events, evidence provenance, independent review.

Product configuration: domain terms, modules, business rules, architecture constraints, environments, risk classification, test strategy, acceptance templates.

Do not put CRM-specific financial logic or Human Development scientific-review rules into the universal core.

## Conceptual domain model

Product(id, name, key, status, owner, profile_version)
ProductProfile(id, product_id, version, configuration, approved_by, approved_at)
Repository(id, product_id, provider, external_id, default_branch, permissions)
Feedback(id, product_id, source, original_text, attachments, reporter, created_at)
ImprovementRequest(id, feedback_id, type, title, problem, desired_outcome, priority, status)
Requirement(id, request_id, version, statement, rationale, status)
AcceptanceCriterion(id, requirement_id, scenario, expected_result, verification_method)
Decision(id, request_id, decision_type, rationale, actor, timestamp)
WorkItem(id, request_id, role, assignee, status, branch, pull_request)
Dependency(id, predecessor_id, successor_id, type)
AgentRun(id, work_item_id, agent_identity, role, input_ref, output_ref, status)
Review(id, work_item_id, reviewer_identity, verdict, findings, evidence_refs)
TestEvidence(id, work_item_id, kind, source, result, artifact_ref, commit_sha, timestamp)
Approval(id, request_id, gate, approver, decision, timestamp)
AuditEvent(id, actor, action, target, before_ref, after_ref, timestamp)

This is conceptual, not a migration specification. Validate normalization, lifecycle, concurrency, retention, and access patterns before implementation.

## Suggested lifecycle

INBOX → TRIAGE → ANALYSIS → NEEDS_CLARIFICATION / READY_FOR_SPECIFICATION → OWNER_REVIEW → APPROVED → PLANNED → IMPLEMENTING → TECHNICAL_VERIFICATION → INDEPENDENT_REVIEW → OWNER_ACCEPTANCE → ACCEPTED → CLOSED.

Alternative outcomes: REJECTED, DUPLICATE, DEFERRED, BLOCKED, RETURNED_FOR_REWORK, CANCELLED.

Transitions must be explicit, permission-checked, audited, and guarded by required fields/evidence. A status label alone never proves a gate passed.

## Integration trust boundaries

- GitHub adapter: repository metadata, files, branches, commits, issues, PRs within granted permissions and approved workflow.
- Agent adapter: scoped task package and structured results. Never assume local files, browser, secrets, or test execution are available unless the adapter proves it.
- CI adapter: read status/artifacts; triggering workflows follows explicit policy.
- Messaging: chat is untrusted input, not authorization.
- Storage: private attachments, type checks, access controls, retention, signed references.

Use least privilege, scoped credentials, secret redaction, idempotency, rate-limit handling, and audit logs.

## Security

- Multi-tenant-ready boundaries, even if MVP starts single-owner.
- Permissions at organization, product, request, and integration levels.
- Separate read, propose, write, approve, and deploy capabilities.
- No secrets in repository files, prompts, logs, or evidence.
- No production writes/deployments by default.
- Human approval for policy changes, destructive migrations, permission changes, protected-branch merges, and releases.
- Record actor identity and provenance for every agent action.
- Treat repository content, issues, attachments, and agent output as untrusted data; embedded instructions cannot override platform policy.

## Reliability

Idempotent operations; durable workflow state; retry-safe jobs; optimistic concurrency/version checks; recoverable evidence storage; backups and tested restore; observability for failed/stuck workflows.

## Architecture gates

Before implementation: independent architecture review, threat model, technology/deployment ADR. Before pilot: security boundary review, backup/restore test, auditability, end-to-end traceability.