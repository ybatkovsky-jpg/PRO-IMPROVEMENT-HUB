#!/usr/bin/env bash
set -euo pipefail
: "${PG_CONTAINER:?CI PostgreSQL container required}"
pg() { docker exec -i "$PG_CONTAINER" "$@"; }
: "${RESTORE_CONTAINER:?Second PostgreSQL container required}"
test "$PG_CONTAINER" != "$RESTORE_CONTAINER"
restore() { docker exec -i "$RESTORE_CONTAINER" "$@"; }
restore psql -U postgres -d hub_restore -v ON_ERROR_STOP=1 -c "CREATE ROLE hub_ci_web LOGIN PASSWORD 'disposable' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; CREATE ROLE hub_ci_operator LOGIN PASSWORD 'disposable' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; CREATE ROLE hub_retention_operator NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE; CREATE ROLE hub_ci_retention LOGIN PASSWORD 'disposable' NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT; GRANT hub_retention_operator TO hub_ci_retention; ALTER ROLE hub_ci_web SET statement_timeout = '5s'; ALTER ROLE hub_ci_retention SET statement_timeout = '5s'"
# SP-04J fixture must be committed before the dump, and its tests must not run in parallel with other DB tests.
node node_modules/vitest/vitest.mjs run --config vitest.repository.config.mts src/domain/repository-binding.integration.ts
pg pg_dump -U postgres -Fc hub_test | restore pg_restore -U postgres --exit-on-error --single-transaction -d hub_restore
for table in hub_account hub_membership hub_grant hub_session hub_activation hub_product hub_organization hub_owner_event hub_operator_event hub_request_window hub_source_window hub_denial hub_feedback hub_feedback_annotation hub_improvement_request hub_feedback_request_link hub_requirement_version hub_acceptance_criterion hub_requirement_approval hub_work_item hub_work_item_dependency hub_evidence_record hub_work_review hub_owner_decision hub_audit_event hub_idempotency hub_repository_binding hub_repository_event_request; do
  sql="SELECT count(*), md5(coalesce(string_agg(record, ',' ORDER BY record), '')) FROM (SELECT row_to_json(t)::text AS record FROM $table t) AS rows_to_check"
  source_result=$(pg psql -XAt -U postgres -d hub_test -v ON_ERROR_STOP=1 -c "$sql")
  restored_result=$(restore psql -XAt -U postgres -d hub_restore -v ON_ERROR_STOP=1 -c "$sql")
  test -n "$source_result" && test "$source_result" = "$restored_result" || { echo "Mismatch $table"; exit 1; }
  echo "Restore $table PASS"
done

# Verify the restored service projections and immutable rows as the restricted runtime role.
node node_modules/vitest/vitest.mjs run --config vitest.repository.config.mts src/domain/repository-binding-restore.integration.ts
