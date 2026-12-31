#!/usr/bin/env bash
set -euo pipefail
: "${PG_CONTAINER:?CI PostgreSQL container required}"
pg() { docker exec -i "$PG_CONTAINER" "$@"; }
pg createdb -U postgres hub_restore
pg pg_dump -U postgres -Fc hub_test | pg pg_restore -U postgres --exit-on-error --single-transaction -d hub_restore
for table in hub_account hub_membership hub_grant hub_session hub_activation hub_product hub_organization hub_owner_event hub_operator_event hub_request_window; do
  sql="SELECT count(*), md5(coalesce(string_agg(record, ',' ORDER BY record), '')) FROM (SELECT row_to_json(t)::text AS record FROM $table t) AS rows_to_check"
  source_result=$(pg psql -XAt -U postgres -d hub_test -v ON_ERROR_STOP=1 -c "$sql")
  restored_result=$(pg psql -XAt -U postgres -d hub_restore -v ON_ERROR_STOP=1 -c "$sql")
  test -n "$source_result" && test "$source_result" = "$restored_result" || { echo "Mismatch $table"; exit 1; }
  echo "Restore $table PASS"
done
