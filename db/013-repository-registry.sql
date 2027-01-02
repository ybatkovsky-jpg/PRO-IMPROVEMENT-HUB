-- SP-04C: immutable, owner-confirmed metadata revisions; no network or credentials.
CREATE FUNCTION hub_valid_repository_branches(branches text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT cardinality(branches) BETWEEN 1 AND 20
    AND cardinality(branches) = (SELECT count(DISTINCT b) FROM unnest(branches) b)
    AND NOT EXISTS (SELECT 1 FROM unnest(branches) b WHERE b IS NULL OR length(b)>120
      OR b !~ '^[A-Za-z0-9][A-Za-z0-9_-]*(/[A-Za-z0-9][A-Za-z0-9_-]*)*$'
      OR b ~* '(^|/)(main|master|production|prod|release|stable|trunk)(/|$)')
$$;
CREATE TABLE hub_repository_revision (
  org_id uuid NOT NULL,
  product_id uuid NOT NULL,
  version integer NOT NULL CHECK (version>0),
  status text NOT NULL CHECK (status IN ('CONFIRMED','REVOKED')),
  owner text,
  repository text,
  allowed_branches text[] NOT NULL,
  actor_id uuid NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (org_id,product_id,version),
  FOREIGN KEY (org_id,product_id) REFERENCES hub_product(org_id,id) ON DELETE RESTRICT,
  CHECK ((status='CONFIRMED' AND owner IS NOT NULL AND repository IS NOT NULL
    AND owner ~ '^[a-z0-9]([a-z0-9-]{0,37}[a-z0-9])?$'
    AND repository ~ '^[a-z0-9]([a-z0-9._-]{0,98}[a-z0-9])?$'
    AND hub_valid_repository_branches(allowed_branches))
    OR (status='REVOKED' AND owner IS NULL AND repository IS NULL AND cardinality(allowed_branches)=0))
);
CREATE FUNCTION hub_repository_revision_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE previous_version integer; previous_status text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM hub_membership m JOIN hub_account a ON a.id=m.account_id
      WHERE m.org_id=NEW.org_id AND m.account_id=NEW.actor_id AND m.is_owner AND NOT a.disabled
      FOR SHARE OF m,a) THEN
    RAISE EXCEPTION 'Owner required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM hub_product WHERE org_id=NEW.org_id AND id=NEW.product_id AND is_active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active product required' USING ERRCODE='23514'; END IF;
  SELECT version,status INTO previous_version,previous_status FROM hub_repository_revision
    WHERE org_id=NEW.org_id AND product_id=NEW.product_id ORDER BY version DESC LIMIT 1;
  IF NEW.version<>coalesce(previous_version,0)+1 OR
    (NEW.status='REVOKED' AND previous_status IS DISTINCT FROM 'CONFIRMED') THEN
    RAISE EXCEPTION 'Stale or invalid repository revision' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hub_repository_insert_guard BEFORE INSERT ON hub_repository_revision
  FOR EACH ROW EXECUTE FUNCTION hub_repository_revision_guard();
CREATE TRIGGER hub_repository_history_guard BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_repository_revision
  FOR EACH STATEMENT EXECUTE FUNCTION hub_guard_history();
