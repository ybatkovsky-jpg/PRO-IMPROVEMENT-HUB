-- Run once as a database administrator after migrations 001–007.
-- This group role can purge telemetry only; it cannot change accounts or audit history.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'hub_retention_operator') THEN
    CREATE ROLE hub_retention_operator NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

GRANT SELECT, DELETE ON hub_source_window, hub_request_window, hub_denial
  TO hub_retention_operator;
