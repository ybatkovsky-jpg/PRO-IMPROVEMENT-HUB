# ADR-0002: MVP technology and deployment decision

- Status: PROPOSED — pending implementation spike and owner approval
- Date: 2026-12-31

## Context

The Hub needs a maintainable web application, durable relational workflow state, secure attachment storage, and integration adapters. The first release is a single-organization pilot and should avoid operational complexity.

## Candidate

- TypeScript end-to-end.
- Next.js App Router for web UI and server endpoints; separate typed API only if a spike proves necessary.
- PostgreSQL for durable relational state and transactionally guarded transitions.
- Prisma or equivalent typed data-access layer, selected after migration/concurrency spike.
- Private S3-compatible object storage for attachments/evidence.
- Add background jobs only when asynchronous work exists; do not add RabbitMQ pre-emptively.
- GitHub integration read-only in MVP.
- AI behind provider-neutral interface; manual workflow works with AI disabled.

## Rationale

The owner already operates a TypeScript/Next.js/PostgreSQL application in Unified CRM Finance. Reusing familiar technologies reduces operational burden. This is a pragmatic candidate, not an instruction to copy the CRM implementation wholesale.

## Alternatives

1. Python FastAPI + PostgreSQL: viable, but introduces a second primary stack.
2. SQLite: useful for local prototypes; PostgreSQL is preferable for concurrent workflows and growth.
3. Microservices: rejected for MVP due to deployment/debugging overhead.
4. Full autonomous agent runtime: deferred until permission and evidence boundaries are proven.

## Required spike

- Authentication/session and server-side authorization.
- Transactional state transition and audit write.
- Profile version pinning.
- Attachment upload/download with private storage and digest.
- AI provider interface with redaction and disable switch.
- Read-only GitHub metadata fetch.
- Backup/restore and migration workflow.

## Deployment

Do not choose hosting provider/region until data classification, residency, backup, access, and cost requirements are approved. Secrets remain outside source control. This ADR does not authorize production deployment.

## Consequences

Familiar stack and modular monolith reduce initial complexity. PostgreSQL and private object storage require operational backup/monitoring. Final technology decision remains provisional until spike evidence is reviewed.
