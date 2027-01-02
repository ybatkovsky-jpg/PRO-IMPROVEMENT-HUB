# SP-04M — actual artifact inventory and restore verification (OPEN)

Base SP-04L documentation 912106f32c7b9fabb90ec9eeb101740fa9dd8ac9, CI 53303620767 SUCCESS. SP-04L external authenticity and anti-rollback remain UNVERIFIED_SOURCE; external key custody and production restore preflight remain OPEN.

Acceptance: actual pg_dump custom-format synthetic artifact, restore to isolated disposable staging DB before target mutation; independently enumerate all fixture tables, compare canonical row counts and SHA-256 digests, schema/migration and synthetic source/tenant identity against pinned fixture expectations. Reject byte/manifest tamper, truncation, substitution, missing/extra tables, count/digest drift, schema/source/tenant mismatch and stale sequence. Assert exact target state on each denial and transactional rollback on interrupted restore; valid restore must match expected state. Preserve full existing SP-04I/J/K CI. No production reads/writes, live provider, export, purge, merge, agent execution or owner gate changes. No claim that fixture anchor is operational provenance.

Implementation must use only CI disposable databases and fail closed on missing isolation configuration. No runtime integration.
