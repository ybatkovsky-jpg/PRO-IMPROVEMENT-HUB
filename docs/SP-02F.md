# SP-02F · Organization, member and product administration

SP-02F extends the isolated SP-02E prototype. It is not a production deployment.

## Owner capabilities

- Rename the current organization only. Creating organizations and assigning the first owner remain trusted-operator operations.
- Create, rename, archive and reactivate products within the current organization. Products are archived, never hard-deleted; archived products cannot receive new role grants.
- Invite a new login to the current organization. The one-time activation token is returned once in the successful POST response and shown in the browser only until the page is left/refreshed. The owner must deliver it to the person over a separate trusted channel. It expires after 15 minutes, is stored only as SHA-256 digest, and grants no product roles or owner status.
- Cancel a still-pending invitation or remove a non-owner member from this organization. Removal cascades this organization's sessions and grants. If the account has memberships in other organizations, those memberships and credentials remain.
- View up to 100 recent successful owner actions, including actor, target, action and structured before/after details.

## Boundaries

- No owner can create another organization, appoint another owner, remove/change an owner, remove themselves, or manage another organization.
- A login is globally unique. Existing accounts cannot be re-invited through this flow; cross-organization membership changes remain operator-mediated to avoid resetting credentials across tenants.
- Invite token delivery is not integrated with email/SMS. Do not paste tokens into tickets, logs or public chat.
- The owner event log is transactional and organization-scoped, but not tamper-proof, immutable or a complete denied-action security log.
- The product catalog is soft-archived. No product data is hard-deleted.
- The migration backfills organization names as placeholders; owners should rename them before any pilot.

## Migration and verification

Apply migrations 001 through 004 in order to a fresh disposable PostgreSQL 16 database. CI uses synthetic identities only. No live database, production environment or real user account is modified.


## Verification evidence

- GitHub Actions run 52941955929 — SUCCESS on `bfd639cb6f8036c7ae1b3ba792b80a821ac1d91b`.
- PostgreSQL 16 disposable database: 42/42 tests across 5 test files.
- ESLint, TypeScript, production build — PASS.
- `npm audit --audit-level=high` — 0 vulnerabilities.
- HTTPS Chrome: invite, recovery, owner role changes, session revocation, audit history, owner demotion, logout and 390px mobile layout — PASS.
- This is synthetic-data CI evidence only; it is not production acceptance or a live deployment.
