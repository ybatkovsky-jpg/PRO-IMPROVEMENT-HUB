-- SP-03B.6: stable, bounded product audit feed pagination.
CREATE INDEX IF NOT EXISTS hub_audit_product_cursor
  ON hub_audit_event(org_id,product_id,created_at DESC,id DESC);
