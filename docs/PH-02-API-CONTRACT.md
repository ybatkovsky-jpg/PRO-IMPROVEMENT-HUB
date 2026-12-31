# PH-02 — API Contract Draft

Status: proposed REST contract for the MVP spike. Names and payloads may change after the implementation spike.

## Conventions

- JSON over HTTPS.
- Versioned prefix: /api/v1.
- Opaque UUID identifiers.
- UTC ISO-8601 timestamps.
- Authentication required except health/readiness endpoints.
- Server-side organization/product authorization on every operation.
- State transitions are commands, not arbitrary status PATCH operations.
- Mutations accept Idempotency-Key where retry is possible.
- Optimistic concurrency uses If-Match/ETag or an explicit version field.
- Errors use an error envelope with code, safe message, details, and requestId.
- Never expose stack traces, secrets, storage keys, or provider tokens.

## Health
- GET /api/health — process health.
- GET /api/ready — dependency readiness; no sensitive configuration returned.

## Products and profiles
- GET /api/v1/products
- POST /api/v1/products
- GET /api/v1/products/{productId}
- PATCH /api/v1/products/{productId} — metadata only.
- GET /api/v1/products/{productId}/profiles
- POST /api/v1/products/{productId}/profiles — create a new draft version.
- POST /api/v1/products/{productId}/profiles/{versionId}/publish — owner approval required.
- GET /api/v1/products/{productId}/profiles/{versionId}

Published profile versions are immutable.

## Feedback
- GET /api/v1/products/{productId}/feedback
- POST /api/v1/products/{productId}/feedback
- GET /api/v1/feedback/{feedbackId}
- POST /api/v1/feedback/{feedbackId}/annotations
- POST /api/v1/feedback/{feedbackId}/attachments — private upload flow.
- POST /api/v1/feedback/{feedbackId}/links — link feedback to request with explicit relation type.

Original feedback is never updated by annotation or duplicate linking.

## Improvement requests
- GET /api/v1/products/{productId}/requests
- POST /api/v1/products/{productId}/requests
- GET /api/v1/requests/{requestId}
- POST /api/v1/requests/{requestId}/requirement-versions
- POST /api/v1/requests/{requestId}/submit-for-approval
- POST /api/v1/requests/{requestId}/decisions — owner decision command.
- GET /api/v1/requests/{requestId}/history
- GET /api/v1/requests/{requestId}/dossier

## Work items
- GET /api/v1/requests/{requestId}/work-items
- POST /api/v1/requests/{requestId}/work-items
- GET /api/v1/work-items/{workItemId}
- POST /api/v1/work-items/{workItemId}/transitions
- POST /api/v1/work-items/{workItemId}/dependencies
- POST /api/v1/work-items/{workItemId}/evidence

Transition body example: { "command": "START", "expectedVersion": 3, "reason": "..." }

Server validates current state, role, request approval, dependency gates, and expected version.

## Reviews and owner acceptance
- POST /api/v1/work-items/{workItemId}/reviews
- GET /api/v1/work-items/{workItemId}/reviews
- POST /api/v1/requests/{requestId}/owner-decisions

Review body references exact commit SHA and evidence IDs inspected. Owner acceptance is a separate command.

## GitHub (read-only MVP)
- GET /api/v1/products/{productId}/repositories
- POST /api/v1/products/{productId}/repositories — register a repository connection in READ_ONLY mode.
- GET /api/v1/repositories/{repositoryId}/metadata
- GET /api/v1/repositories/{repositoryId}/pull-requests
- GET /api/v1/repositories/{repositoryId}/commits

No API routes for branch creation, file writes, commit creation, merge, or deployment exist in MVP.

## Authorization matrix (summary)

| Operation | Owner | Analyst | Implementer | Reviewer | Contributor |
|---|---:|---:|---:|---:|---:|
| Read assigned product | Yes | Yes | Yes | Yes | Granted |
| Submit feedback | Yes | Yes | Yes | Yes | Yes |
| Draft request/criteria | Yes | Yes | No | No | No |
| Approve requirement | Yes | No | No | No | No |
| Create/update assigned work | Yes | No | Yes | No | No |
| Attach evidence | Yes | No | Yes | Yes | No |
| Record independent review | Yes* | No | No | Yes | No |
| Owner acceptance | Yes | No | No | No | No |
| Manage product profile | Yes | No | No | No | No |
| GitHub write | No MVP capability | No | No | No | No |

*Owner may record acceptance but must not be treated as independent review of their own implementation. If no independent reviewer exists, the review gate remains NOT_VERIFIABLE or BLOCKED.

## Required API tests

- Authentication and product isolation for every resource family.
- Unauthorized and premature state transitions.
- Stale expectedVersion conflict.
- Idempotent replay of create/transition requests.
- Immutable original feedback and published profile versions.
- Request/work-item lifecycle independence.
- Reviewer/implementer separation.
- GitHub adapter exposes no write operation.
- AI provider unavailable/disabled does not break manual workflow.
