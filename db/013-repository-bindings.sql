-- SP-04C: immutable product-scoped repository registration history.
CREATE FUNCTION hub_valid_repository_branches(branches text[]) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE branch text;
BEGIN
 IF branches IS NULL OR cardinality(branches) NOT BETWEEN 1 AND 20
    OR array_ndims(branches) IS DISTINCT FROM 1 OR array_lower(branches,1) IS DISTINCT FROM 1 THEN RETURN false; END IF;
 FOREACH branch IN ARRAY branches LOOP
  IF branch IS NULL OR length(branch)>120 OR branch !~ '^feature/[A-Za-z0-9]([A-Za-z0-9_/-]*[A-Za-z0-9_-])?$'
     OR branch LIKE '%//%' THEN RETURN false; END IF;
 END LOOP;
 RETURN cardinality(branches)=(SELECT count(DISTINCT b) FROM unnest(branches) AS b);
END $$;
CREATE TABLE hub_repository_binding (
 org_id uuid NOT NULL, product_id uuid NOT NULL, version integer NOT NULL CHECK(version>0),
 repository_owner text, repository_name text, allowed_branches text[] NOT NULL,
 confirmed_by uuid NOT NULL, confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(org_id,product_id,version),
 FOREIGN KEY(org_id,product_id) REFERENCES hub_product(org_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(confirmed_by,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT,
 CHECK ((repository_owner IS NULL AND repository_name IS NULL AND cardinality(allowed_branches)=0)
 OR (repository_owner IS NOT NULL AND repository_name IS NOT NULL
 AND repository_owner ~ '^[a-z0-9]([a-z0-9-]{0,37}[a-z0-9])?$'
 AND repository_name ~ '^[a-z0-9]([a-z0-9._-]{0,98}[a-z0-9])?$'
 AND hub_valid_repository_branches(allowed_branches)))
);
CREATE FUNCTION hub_repository_binding_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE previous_version integer;
BEGIN
 IF current_database() <> 'hub_test' THEN
  RAISE EXCEPTION 'Repository registration not enabled outside disposable test database' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public.hub_product WHERE org_id=NEW.org_id AND id=NEW.product_id AND is_active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active product required' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM public.hub_membership m JOIN public.hub_account a ON a.id=m.account_id
 WHERE m.org_id=NEW.org_id AND m.account_id=NEW.confirmed_by AND m.is_owner AND NOT a.disabled
 FOR SHARE OF m,a;
 IF NOT FOUND THEN RAISE EXCEPTION 'Current owner required' USING ERRCODE='42501'; END IF;
 SELECT coalesce(max(version),0) INTO previous_version FROM public.hub_repository_binding
 WHERE org_id=NEW.org_id AND product_id=NEW.product_id;
 IF NEW.version<>previous_version+1 THEN RAISE EXCEPTION 'Stale binding version' USING ERRCODE='23514'; END IF;
 IF NEW.repository_owner IS NULL AND NOT EXISTS (
   SELECT 1 FROM public.hub_repository_binding WHERE org_id=NEW.org_id AND product_id=NEW.product_id
   AND version=previous_version AND repository_owner IS NOT NULL
 ) THEN RAISE EXCEPTION 'No binding to revoke' USING ERRCODE='23514'; END IF;
 NEW.confirmed_at=clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER hub_repository_binding_guard BEFORE INSERT ON hub_repository_binding
 FOR EACH ROW EXECUTE FUNCTION hub_repository_binding_guard();
CREATE TRIGGER hub_repository_binding_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_repository_binding
 FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
