# SP-04D — owner repository management UI (synthetic only)

## Purpose
Complete the SP-04C API-only scope with an explicit product selector and repository editor in the existing authenticated owner panel. No provider calls; no real registration, agent execution, branch operations, merge, or deployment. No new endpoint, migration or credential storage. Existing runtime/DB synthetic-only mutation guards, permissions, rate limits, origin and idempotency remain authoritative.

## Contract
- GET existing product repository endpoint adds server-derived managementEnabled (owner and syntheticRegistryEnabled). This is a presentation hint, never a permission check; unchanged POST checks enforce authority.
- No default product/repository/branch selection or extraction from task text. Selected active product only; states loading, unconfigured, configured, error/retry and read-only disabled. Data are text, not external links.
- Explicit preview displays product, expected version, canonical owner/repository and exact sorted feature branches or revoke. Cancel sends no mutation. Confirmation sends current expected version plus fresh idempotency key. No automatic mutation retry or fallback; reload on denial, stale version, uncertain outcome, or completed mutation; re-confirm any subsequent change. Disable controls during submission. 
- Keep existing SP-04C restrictive case-sensitive feature branch policy. Client validation is a UX convenience; server remains sole authority. No provider fetch, no repository existence claim, executionAuthorized/liveAccess false. No actual or test credentials embedded in UI.
- Owner and independent review, public perimeter, data region, key rotation/custody, backups/RPO/RTO, DBA and release gates OPEN; AUTH-01 external PENDING.

## Acceptance criteria
1. Explicit active product selection; initial no selection/no registry lookup. On scoped server result show version/state/allowlist; missing/malformed capability or unexpected live/execution flag fails closed.
2. Confirm/revoke preview and cancel; client input validation, exact expected version and fresh key; user cannot change fields during confirmation. Disabled capability renders read-only; non-owner GET signals false and POST remains denied.
3. Browser confirms version 4, competing API update creates v5, stale UI POST 409 creates no new version, reload and explicit revoke v6 succeeds; no automatic retry, audit/package metadata persists; existing SP-04C tests retained.
4. Unit tests for response decoding, input validation, disabled gate, revocation and no defaults. Full existing lint/typecheck/unit/build/Chrome/PostgreSQL/restore/fresh MFA regression unchanged.
5. No live GitHub access. Draft only; engineering acceptance conditional on exact implementation CI. Real registration and release require separate owner decision and independent security review.


### SP-04D — exact implementation acceptance (2027-01-02)

**ACCEPTED WITH CONDITIONS — synthetic-only owner management UI.** Exact implementation `f2300bc79698ab9f0da15480ee8f0013c6cfc8e3`, [CI 53264273909](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53264273909) SUCCESS, verify job `164950061223`. Zero dependency vulnerabilities; lint, typecheck, 125/125 unit (16 files), build, 3/3 workflow integration; exact Chrome marker `SP-04D owner repository panel explicit product, validation, cancel, confirm, stale refresh, revoke and server-disabled controls PASS`. Tested six immutable binding versions/six audit events, stale UI 409 with reload and fresh confirmation, revoked package v6 NOT_CONFIGURED, disabled controls and no implicit product selection. Prior SP-04C/SP-04A/SP-03A and owner role/revocation/audit/demotion markers PASS, 27/27 restored tables incl. registry, restored HTTPS MFA login/demotion/logout PASS. Prior CI 53263727262 on `1604334` passed new SP-04D marker but failed full regression on ambiguous legacy `select` locator; corrected to `select[name=role]` on `f2300bc` with unchanged assertions and strengthened audit/revoked package check. Excluded failed run. PR #44 remains open Draft stacked on #42 `df408bb`; no new migration or external provider calls. All operational owner/independent review gates remain OPEN; live GitHub access, real registration and agent execution disabled, AUTH-01 external PENDING. No merge/deployment, main/production unchanged. This is engineering evidence only, not release authorization.
