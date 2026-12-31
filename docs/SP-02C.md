# SP-02C local sign-in prototype

Draft stacked on #5. No production migration or credentials. The local path resolves an internal account directly. The external identity contract remains separate.

## Isolated verification

Use a fresh disposable PostgreSQL 16 database. Set HUB_TEST_DATABASE_URL only for tests. Run npm install, npm run lint, npm run typecheck, npm test and npm run build on Node 22. Integration tests create a random schema on one connection and drop it afterwards. Without the test URL they skip. CI supplies the URL only during tests.

## Contract

- Apply db/001-local-auth.sql once in a new test database. Set DATABASE_URL, HUB_ORIGIN (exact HTTPS origin without trailing slash), HUB_SESSION_KEY (32 random bytes as lowercase hex) and HUB_TOTP_SECRETS (private JSON map from account UUID to individual Base32 seed). Missing configuration returns 503.
- Test fixtures create accounts with an Argon2id digest and organization membership. No public registration, default credentials or privileged bootstrap. Every account requires TOTP, six digits in the current 30-second step. Only owner is currently defined as an organization role.
- POST /api/session takes JSON fields login, password, organizationId and code. POST and DELETE require the configured Origin. Five failed credential checks lock an account for 15 minutes.
- GET /api/session reads the secure host cookie and reloads current grants. DELETE revokes the current session. JWT contains a session reference, no authorization grants. Absolute lifetime is eight hours. Disabling an account or changing its password invalidates existing sessions. When rotating TOTP seeds, increment auth_version and clear last_totp_step.
- Business endpoints must load authoritative product and work context and call authorize separately. The public landing page and health endpoints remain public.

## Before pilot

Review provisioning, MFA enrollment/recovery, secret vault and rotation, distributed throttling, request size limits, audit retention, expired row cleanup and lockfile. Test in an HTTPS browser. Approve deployment region and operational policies. No deployment from this branch.

Initial CI run 52907254388 on 895e225 passed 31 tests, including seven PostgreSQL cases, before additional HTTP and lockout coverage.
