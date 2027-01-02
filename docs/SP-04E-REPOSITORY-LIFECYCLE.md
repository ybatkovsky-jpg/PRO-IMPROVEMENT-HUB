# SP-04E — repository lifecycle safety

Status: implementation candidate; exact-head CI required. Draft stacked on SP-04D.

## Problem
An archived product lost its role grants but retained a current owner-confirmed repository binding. On reactivation the old allowlist could become current again without fresh owner confirmation.

## Contract and acceptance criteria
1. Existing owner/MFA and organization gates remain authoritative. Archive an active bound product only inside the synthetic registry gate; append a revoked binding version and digest audit in the same transaction as product archive, grant deletion and owner event. Any failure rolls all four back.
2. Migration 014 guards product lifecycle state transitions at PostgreSQL level: confirmed current binding blocks direct archive and activation. Existing binding insert locks the same product row. Archive first revokes under lock; reactivation never modifies binding history.
3. Reactivated product has latest revoked version, empty allowlist, no repository URL, no restored grants. Stale new commands fail; only fresh owner-confirmed current version can register again. An idempotent replay of a historical receipt does not change current state or grant execution; GET is the current state authority.
4. Existing UI archive confirmation explicitly communicates the repository revoke. Archived binding mutation remains denied. Browser/DB fixture checks owner denial, direct SQL guard, rollback of binding/audit/grants on owner-event failure, archive, activate, fresh confirmation, exact four immutable versions/audits and three owner events. Existing role history assertions remain independently exact; all existing CI checks retained.
5. No live GitHub access, provider authentication, execution, real registration, merge or deployment. No repair of legacy inactive confirmed rows; activation fails closed, any remediation requires a separately approved synthetic migration. Operational, independent security review and owner release gates OPEN; AUTH-01 external PENDING.
