# SP-03B.7 — audit API HTTP role and tenant hardening

Status: **ACCEPTED WITH CONDITIONS**.

- Implementation SHA: `7554381c0b84768f833cbf81966a1a922a2ae7a2`
- Draft PR: #32 (stacked on accepted SP-03B.6 / PR #31)
- CI: #259 / run `53046187956` — **SUCCESS** on the exact HEAD
- Verify job: `164257307853`

## Exact-head evidence

- Dependency audit: 0 vulnerabilities.
- Lint, TypeScript, production build: PASS.
- Unit tests: 86/86 across 12 files.
- HTTPS acceptance markers:
  - `SP-03B.7 audit HTTP role matrix, cross-organization denial and bounded projection PASS`
  - `SP-03B.6 scoped audit read, filter, stable cursor and validation PASS`
  - `SP-03B.6 positive owner acceptance HTTP path through DONE, OWNER_ACCEPTANCE and ACCEPTED PASS`
  - SP-03B feedback, request lifecycle, work-item transitions, dependency cycle and evidence provenance, independent review, owner decision, role revocation/demotion, logout and MFA rotation markers all PASS.
- Audit HTTP role matrix: reviewer with explicit product grant reads the feed; analyst, implementer and contributor are denied; reviewer cross-organization product probe returns non-disclosing 404.
- Feed projection is metadata/digests only; evidence snapshots, request bodies and raw payloads are absent. Limit boundaries and malformed action/target filters are rejected; parallel repeated first-page reads are stable.
- PostgreSQL restore: 26/26 tables PASS.
- Restored-cluster HTTPS MFA login, demotion and logout: PASS.
- SP-03A PostgreSQL workflow invariants: PASS; workflow integration tests: 1/1.
- The four synthetic role-invite fixtures produce four additional operator events; the history assertion explicitly accounts for these while retaining the exact expected count of seven.

## Conditions remaining OPEN

- Independent external security review.
- Broader cursor-tampering and high-volume/concurrent pagination testing beyond the exact CI scenarios.
- Audit export and advanced retention remain separate follow-up scope.
- Owner operational gates remain OPEN.

No merge to `main`, production deployment, live credentials or pilot is authorized by this acceptance. PR #32 remains Draft.
