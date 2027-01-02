# SP-04I — append-only history persistence boundary (offline)

## Acceptance criteria
1. Caller-supplied idempotency UUID unique per org/product; replay rejected.
2. Version sequencing serialized on the parent product row; concurrent appends cannot create duplicate/skipped versions.
3. Provenance requires active owner membership in the same org; timestamp database-authored.
4. UPDATE, DELETE and TRUNCATE denied at database boundary.
5. Composite tenant FKs prevent cross-org product and actor references.
6. Revoke follows a confirmed binding and preserves append-only order.
7. Disposable PostgreSQL tests cover idempotency, concurrent sequence allocation, immutable provenance, mutation denial and tenant isolation.
8. Tests only against loopback hub_test. No production writes, live provider, purge, export or agent execution.
