# SP-02D · Account access prototype

This branch extends #6. It is isolated from live users. Use a fresh PostgreSQL 16 database with both db/001-local-auth.sql and db/002-access.sql applied in order. Set DATABASE_URL and HUB_ORIGIN (exact HTTPS origin). Supply two independent random 32-byte keys encoded as lowercase hex via HUB_SESSION_KEY and HUB_MFA_KEY. Legacy HUB_TOTP_SECRETS is optional for accounts without an encrypted seed. Keep keys out of Git and logs.

## Operator procedure

1. Confirm the user's identity and organization through a trusted channel. Recovery replaces credentials for the entire account across organizations. Restrict execution to trusted system operators with database access.
2. In an interactive terminal run `node scripts/issue-access.mjs invite LOGIN ORG_UUID` for a new account. Use `recover` for verified recovery or reissue. Invites create a member with no product grants or owner role. Supply an existing organization identifier from the test fixture. This prototype has no organization directory.
3. Deliver the single-use token privately. Never place it in a URL, ticket, shell argument or chat log. Issuance invalidates previous sessions and blocks password sign-in immediately. An expired or interrupted activation requires a new recover operation.
4. Open /login, choose «Первый вход или восстановление» and enter the token. Record the organization ID. Add the displayed Base32 key to a time-based authenticator, enter a password of 15–512 characters and the current six-digit code. The original 15-minute deadline covers both steps. Sign in with the next code.
5. The first exchange replaces the token digest with a new ticket digest. Confirmation replaces both factors and consumes the ticket in a transaction. The encrypted seed is bound to the account UUID. Use the same MFA key across instances. Key rotation and backup recovery require a separate procedure before live use.

## Verification and limits

CI exercises disposable PostgreSQL and a Next production build over loopback HTTPS using Chrome with a temporary self-signed certificate. Browser tests use synthetic accounts only. No public registration, email delivery, self-service reset, role editor, device management or production migration. Before pilot, establish operator audit, identity verification, key custody, request limits, lockfile, and approval of the deployment environment.
