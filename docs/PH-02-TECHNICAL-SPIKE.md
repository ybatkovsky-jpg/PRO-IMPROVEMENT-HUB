# PH-02 — Technical Spike Plan and Decision Record

- Status: DESIGN COMPLETE / EXECUTION BLOCKED ON OWNER APPROVAL
- Date: 2026-12-31
- Base: foundation/product-architecture @ 1ea5b6aaa3d0b15aa0077b5842223ffeddbf6932
- Scope: validate implementation choices with a disposable, isolated prototype. No production deployment or connected-product writes.

## Objective

Reduce the main technical uncertainties before building the MVP. The spike is not the MVP and must not become a parallel production application.

## Proposed implementation baseline

- TypeScript.
- Next.js App Router as a modular monolith.
- PostgreSQL.
- Prisma initially, subject to transaction/concurrency spike.
- Private S3-compatible object storage adapter; local filesystem adapter allowed only for development.
- AI provider interface with a deterministic fake provider for tests.
- GitHub read-only adapter for repository metadata and file/commit/PR reads.
- Vitest (unit/integration) and Playwright (browser acceptance) as candidate test tools.

These are proposed defaults, not approved production choices.

## Spike work packages

### SP-01 — Repository and application skeleton
Deliver: minimal app, health endpoint, environment validation, structured logging, typed error envelope.
Pass: clean install, typecheck, lint, production build; no secrets committed.

### SP-02 — Authentication and authorization
Deliver: authentication adapter, session handling, server-side authorization policy.
Pass: unauthenticated requests denied; product A user cannot read/write product B; API tests prove denials. Choose the identity provider only after owner approves hosting and identity requirements.

### SP-03 — Transactional workflow and audit
Deliver: feedback/request/work-item records, guarded state transitions, append-only audit events.
Pass: transition and audit event commit atomically; invalid transition denied; concurrent stale update receives conflict rather than overwriting newer state.

### SP-04 — Profile version pinning
Deliver: validated versioned ProductProfile and immutable request snapshot.
Pass: editing profile creates a new version; existing request remains bound to its original version; explicit migration creates a new audited decision.

### SP-05 — Attachment storage
Deliver: private storage interface, upload metadata, SHA-256 digest, signed short-lived retrieval.
Pass: no public object access; unauthorized user denied; digest verified; invalid type/oversized file rejected. Malware scanning provider remains an explicit deployment dependency.

### SP-06 — AI provider boundary
Deliver: provider-neutral interface, deterministic fake provider, context allowlist and redaction hook.
Pass: manual workflow succeeds with AI disabled; fake provider tests deterministic; prompt inputs include only selected profile sections and approved feedback; secret-like values redacted.

### SP-07 — GitHub read-only adapter
Deliver: read repository metadata and selected resources permitted by granted connection.
Pass: no write scopes or write methods exposed; failures/rate limits recorded; repository content treated as untrusted input.

### SP-08 — Backup/restore and operations
Deliver: documented database backup, restore, migration, and recovery procedure.
Pass: restore to disposable environment and verify referential integrity and attachment digests.

## Evidence required for each spike

- Exact commit SHA.
- Runtime/tool versions.
- Commands executed and exit codes.
- Test counts, skips, and artifacts.
- Environment assumptions and limitations.
- Security-negative test results.
- Independent review of the diff and evidence.

A source file or checklist is not proof that the spike was executed. Do not mark a work package PASS until its evidence exists.

## Exit criteria

1. All eight work packages have a recorded result: PASS, FAIL, BLOCKED, or NOT RUN.
2. SP-02, SP-03, SP-04, SP-05, and SP-08 pass before pilot implementation.
3. No unresolved critical/high security issue.
4. Owner approves final stack, identity, hosting region, data classification, and backup targets.
5. Independent reviewer checks spike evidence.
6. Only then create the MVP implementation plan and authorize implementation.

## Explicit non-goals

No production credentials, live CRM/customer data, production deployment, automatic PR merge, protected-branch writes, autonomous agent shell access, or connected-product mutation.
