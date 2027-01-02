-- SP-04I: append-only repository binding idempotency.
DO $$ BEGIN IF current_database()<>'hub_test' THEN RAISE EXCEPTION 'hub_test only' USING ERRCODE='42501'; END IF; END $$;
ALTER TABLE hub_repository_binding ADD COLUMN idempotency_key uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX hub_repository_binding_idempotency ON hub_repository_binding(org_id,product_id,idempotency_key);
COMMENT ON COLUMN hub_repository_binding.idempotency_key IS 'Caller-supplied stable UUID; unique per tenant/product to prevent replayed appends.';
