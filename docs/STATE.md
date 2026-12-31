# Project State

**As of:** 2026-12-31  
**Status:** SP-01 ACCEPTED; SP-02A AUTHORIZATION POLICY CORE ACCEPTED; SP-02B AUTHENTICATION BOUNDARY CONTRACT ACCEPTED.

## Repository
- Repository: ybatkovsky-jpg/PRO-IMPROVEMENT-HUB
- Default branch: main
- Foundation branch: foundation/product-architecture
- PH-01 PR: #1 (draft; open; not merged)
- PH-02 design branch: phase/ph-02-technical-spike
- PH-02 PR: #2 (draft; open; not merged)
- SP-01 implementation branch: spike/sp-01-app-skeleton
- SP-01 PR: #3 (draft; open; not merged)
- SP-02A implementation branch: spike/sp-02-authorization-core
- SP-02A PR: #4 (draft; open; not merged)
- SP-02B implementation branch: spike/sp-02b-auth-boundary
- SP-02B PR: #5 (draft; open; not merged)

## Completed design
- Product vision, standalone control-plane architecture, delivery protocol and phased roadmap.
- PH-01 independent architecture review and MVP requirements/security drafts.
- PH-02 technical spike plan, logical data model and API contract.

## SP-01 — accepted
- Next.js App Router + TypeScript skeleton and responsive landing page.
- Runtime configuration validation.
- Health endpoint and intentionally-not-ready readiness endpoint.
- Structured JSON logger with sensitive-key redaction.
- ESLint flat configuration, strict TypeScript and CI.
- GitHub Actions run 52904057977 — SUCCESS.
- npm audit: 0 vulnerabilities; tests 6/6; lint/typecheck/build PASS.
- Evidence: docs/PH-02-SP-01-REPORT.md.

## SP-02A — accepted (policy core only)
- Typed principal, product grants, action/context, allow/deny decisions.
- Organization and product isolation; deny-by-default role matrix.
- Owner-only decisions, exact work-item assignment and self-review prevention.
- GitHub Actions run 52904301833 — SUCCESS.
- npm audit: 0 vulnerabilities; tests 15/15; lint/typecheck/build PASS.
- Evidence: docs/PH-02-SP-02-AUTHZ-REPORT.md.

## SP-02B — accepted (provider-neutral boundary only)
- Provider adapter contract for verified external identity.
- Issuer/subject-to-internal-user identity link abstraction.
- Server-side membership repository contract.
- HubPrincipal created only from verified identity and server-side membership data.
- GitHub Actions run 52904596899 — SUCCESS.
- npm audit: 0 vulnerabilities; tests 20/20; lint/typecheck/build PASS.
- Evidence: docs/PH-02-SP-02B-AUTH-BOUNDARY.md.

## SP-02C — isolated prototype, review pending

- SP-02B follow-up e362e1a, run 52907064212 passed 24 tests. Unknown actions and self-acceptance are denied. Review and acceptance require a server-supplied implementer.
- Draft #6 tests local credentials and revocable PostgreSQL sessions. See docs/SP-02C.md.
- Public deployment, application-wide route enforcement, attachment storage, AI and agent runtime, live GitHub write integration and production security review remain open.

## SP-02D — draft #7

- Operator-issued invites and recovery, encrypted MFA setup, sign-in and logout at /login.
- New database migration 002 and independent HUB_MFA_KEY required. See docs/SP-02D.md.
- Pilot approval remains open.

## SP-02E — owner panel prototype

Apply db/003-owner.sql after 002. Existing grants seed hub_product. Operators must populate names and new (org_id,id,name) rows in the test catalog. Open /owner from /login with a fixture owner. The panel lists members and active sessions, assigns or removes individual product roles and revokes a selected employee session. Owner accounts are read-only. Invitation and recovery remain operator-only per SP-02D.

The latest 50 successful panel changes are shown per organization. Events share a transaction with the change. This is not a tamper-proof system-wide audit log. Add retention, export, denied-action logging and catalog management before wider rollout.

## Next gate

Confirm hosting/data region, identity sources, recovery, session policy and pilot membership before live use. Commit a verified dependency lock and switch to npm ci before pilot.
