-- Only the operator (writer of the operator log) may change owner membership.
-- Web transactions still need UPDATE privilege for SELECT ... FOR UPDATE.
CREATE FUNCTION hub_guard_membership() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog AS $$
BEGIN
  IF (TG_OP = 'UPDATE' OR (TG_OP = 'INSERT' AND NEW.is_owner)
      OR (TG_OP = 'DELETE' AND OLD.is_owner))
     AND NOT has_table_privilege(format('%I.hub_operator_event',TG_TABLE_SCHEMA),'INSERT') THEN
    RAISE EXCEPTION 'Operator required' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hub_membership_guard BEFORE INSERT OR UPDATE OR DELETE ON hub_membership
  FOR EACH ROW EXECUTE FUNCTION hub_guard_membership();

CREATE FUNCTION hub_guard_history() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'History is append-only' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER hub_owner_history_guard BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_owner_event
  FOR EACH STATEMENT EXECUTE FUNCTION hub_guard_history();
CREATE TRIGGER hub_operator_history_guard BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_operator_event
  FOR EACH STATEMENT EXECUTE FUNCTION hub_guard_history();
