# PH-02 — Logical Data Model (Draft)

Status: proposed conceptual model for the technical spike; not a migration specification.

## Modeling rules

- Every business record belongs to an organization and, where applicable, a product.
- Original feedback is immutable. Corrections/additional context are separate annotations.
- A request may link to many feedback items; a feedback item may be split into multiple requests.
- Each request pins an immutable product-profile version and an approved requirement version.
- Execution, review, owner acceptance, and release are separate aggregates.
- Material changes create audit events in the same database transaction.
- IDs are opaque UUIDs; timestamps are UTC.

## Core entities

### Organization
Organization(id, name, created_at, status)

MVP may seed one organization, but every tenant-owned query must include organization scope.

### Membership
Membership(id, organization_id, user_id, role, status, created_at)

Unique constraint: (organization_id, user_id). Product-specific grants may further restrict access.

### Product
Product(id, organization_id, key, name, description, status, current_profile_version_id, created_at, updated_at)

Unique constraint: (organization_id, key).

### ProductProfileVersion
ProductProfileVersion(id, product_id, version, schema_version, profile_json, content_sha256, created_by, created_at, approved_by, approved_at)

Unique constraint: (product_id, version). Published versions are immutable. Validate profile_json against a versioned schema.

### RepositoryConnection
RepositoryConnection(id, product_id, provider, external_repo_id, display_name, default_branch, permission_mode, secret_ref, status)

MVP permission_mode is READ_ONLY. Secret material is never stored in profile JSON or exposed to AI.

### Feedback
Feedback(id, organization_id, product_id, source_type, original_text, reporter_id, source_metadata_json, created_at)

Original text and source metadata immutable after creation.

### FeedbackAttachment
FeedbackAttachment(id, feedback_id, storage_key, filename, media_type, byte_size, sha256, scan_status, created_at)

Storage private by default. Attachment download checks access to parent feedback.

### FeedbackAnnotation
FeedbackAnnotation(id, feedback_id, author_id, body, created_at)

Additional context without changing original submission.

### FeedbackRequestLink
FeedbackRequestLink(id, feedback_id, request_id, link_type, created_by, created_at)

Link types: ORIGINATES, SUPPORTS, DUPLICATE_OF, CONTRADICTS, SPLIT_FROM. Validate incompatible/cyclic relationships where relevant. Do not delete source feedback when marking duplicate.

### ImprovementRequest
ImprovementRequest(id, organization_id, product_id, request_key, type, title, problem, desired_outcome, priority, status, profile_version_id, current_requirement_version_id, created_by, created_at, updated_at)

Unique constraint: (product_id, request_key). Status is request decision lifecycle only.

### RequirementVersion
RequirementVersion(id, request_id, version, scope_in_json, scope_out_json, assumptions_json, open_questions_json, risk_json, rationale, content_sha256, created_by, created_at, approved_by, approved_at)

Unique constraint: (request_id, version). Approved versions immutable.

### AcceptanceCriterion
AcceptanceCriterion(id, requirement_version_id, key, scenario, expected_result, verification_method, mandatory, sort_order)

Criteria belong to a specific immutable requirement version.

### WorkItem
WorkItem(id, request_id, requirement_version_id, title, description, role, assignee_id, status, branch_name, pull_request_url, created_at, updated_at)

A request may have multiple work items. Each work item references the approved requirement version it implements.

### WorkItemDependency
WorkItemDependency(id, predecessor_id, successor_id, dependency_type)

Unique constraint: (predecessor_id, successor_id). Reject self-dependency and cycles.

### AgentRun
AgentRun(id, work_item_id, agent_identity, role, input_digest, profile_version_id, capability_grant_id, status, started_at, finished_at, output_ref, limitations_json)

AgentRun is not an authority. It cannot approve requirements or owner acceptance.

### CapabilityGrant
CapabilityGrant(id, organization_id, product_id, repository_connection_id, subject_type, subject_id, allowed_operations_json, branch_pattern, environment, expires_at, approved_by, revoked_at, created_at)

Deny by default. MVP creates no write grants. Do not put bearer tokens in this row; reference secrets through a vault adapter.

### EvidenceRecord
EvidenceRecord(id, work_item_id, evidence_type, provenance_type, actor_id, tool_name, tool_version, source_uri, command_or_scenario, target_commit_sha, environment_id, started_at, finished_at, exit_code, artifact_storage_key, artifact_sha256, limitations_json, created_at)

provenance_type distinguishes MACHINE_VERIFIED from MANUAL_ASSERTION. Missing evidence fields remain null with explicit limitations.

### Review
Review(id, work_item_id, reviewer_id, verdict, findings_json, evidence_snapshot_json, reviewed_commit_sha, created_at)

Reviewer must differ from implementer/agent operator where independent review is required.

### OwnerDecision
OwnerDecision(id, request_id, requirement_version_id, decision_type, rationale, actor_id, created_at)

Decision types include APPROVE_SCOPE, ACCEPT, ACCEPT_WITH_CONDITIONS, RETURN, REJECT, DEFER.

### AuditEvent
AuditEvent(id, organization_id, product_id, actor_type, actor_id, action, target_type, target_id, before_digest, after_digest, reason, correlation_id, created_at)

Append-only through application and database permissions. Audit events do not store secrets or raw sensitive payloads.

### IdempotencyRecord
IdempotencyRecord(id, organization_id, actor_id, key, operation, response_status, response_ref, created_at, expires_at)

Unique constraint: (organization_id, actor_id, key, operation).

## Lifecycle ownership

- Feedback: intake/triage/linkage.
- ImprovementRequest: analysis and owner scope decision.
- WorkItem: implementation and verification progress.
- Review: independent quality verdict.
- OwnerDecision: explicit owner acceptance/return/defer.
- ReleaseRecord: future optional aggregate; not part of MVP.

Do not infer request ACCEPTED from work item DONE. Do not infer release from owner acceptance.

## Transaction invariants

1. State transition + corresponding AuditEvent are atomic.
2. Approval references exact RequirementVersion and ProductProfileVersion.
3. Updating a Product creates a new ProductProfileVersion; it does not mutate prior snapshots.
4. WorkItem cannot enter READY/IN_PROGRESS until request has an approved requirement version.
5. Review verdict references exact reviewed commit SHA and evidence snapshot.
6. Owner acceptance is blocked if mandatory criteria lack required evidence or review gate is unresolved, unless explicit owner-approved exception is recorded.
7. Duplicate feedback remains queryable and exportable.
8. Concurrent updates use version column/optimistic locking; stale writes return conflict.

## Index candidates

- (organization_id, product_id, status, updated_at) on ImprovementRequest.
- (product_id, created_at) on Feedback.
- (request_id, status) on WorkItem.
- (feedback_id, link_type) and (request_id, link_type) on FeedbackRequestLink.
- (work_item_id, created_at) on EvidenceRecord and Review.
- (organization_id, target_type, target_id, created_at) on AuditEvent.
- Unique idempotency key constraint.

Validate indexes with query plans after representative workload exists.
