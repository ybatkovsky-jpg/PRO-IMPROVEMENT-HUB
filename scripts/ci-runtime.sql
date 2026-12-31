-- Disposable hub_test only. Never provision this fixture outside CI.
DO $$
BEGIN
  IF current_database() <> 'hub_test' THEN RAISE EXCEPTION 'Expected hub_test'; END IF;
END $$;
CREATE ROLE hub_ci_web LOGIN PASSWORD 'disposable' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
ALTER ROLE hub_ci_web SET statement_timeout = '5s';
GRANT USAGE ON SCHEMA public TO hub_ci_web;
GRANT SELECT, INSERT, DELETE ON hub_account, hub_session TO hub_ci_web;
GRANT UPDATE (password_hash,totp_box,last_totp_step,failures,locked_until) ON hub_account TO hub_ci_web;
GRANT UPDATE (expires_at) ON hub_session TO hub_ci_web;
GRANT SELECT, INSERT, UPDATE, DELETE ON hub_activation, hub_grant TO hub_ci_web;
GRANT SELECT, INSERT, UPDATE, DELETE ON hub_membership TO hub_ci_web;
GRANT SELECT, INSERT, UPDATE ON hub_product, hub_request_window TO hub_ci_web;
GRANT SELECT, UPDATE ON hub_organization TO hub_ci_web;
GRANT SELECT, INSERT ON hub_owner_event TO hub_ci_web;

GRANT SELECT, INSERT, UPDATE ON hub_source_window TO hub_ci_web;
GRANT INSERT (route,status,reason,source_tag) ON hub_denial TO hub_ci_web;
