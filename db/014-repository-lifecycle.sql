-- SP-04E: enforce revocation before changing product lifecycle state.
-- Binding INSERT and lifecycle UPDATE serialize on the same product row.
CREATE FUNCTION hub_repository_lifecycle_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE confirmed boolean;
BEGIN
 IF OLD.is_active IS NOT DISTINCT FROM NEW.is_active THEN RETURN NEW; END IF;
 -- Use trigger relation's schema, never the caller's search_path. Identifier is safely quoted.
 EXECUTE format('SELECT repository_owner IS NOT NULL FROM %I.hub_repository_binding WHERE org_id=$1 AND product_id=$2 ORDER BY version DESC LIMIT 1',TG_TABLE_SCHEMA)
 INTO confirmed USING OLD.org_id,OLD.id;
 IF confirmed IS TRUE THEN
  RAISE EXCEPTION 'Revoke repository binding before changing product lifecycle' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hub_repository_lifecycle_guard BEFORE UPDATE OF is_active ON hub_product
 FOR EACH ROW EXECUTE FUNCTION hub_repository_lifecycle_guard();
