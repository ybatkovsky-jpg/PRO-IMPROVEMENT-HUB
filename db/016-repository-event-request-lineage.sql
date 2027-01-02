-- SP-04K: durable request-key lineage for immutable repository binding events.
DO $$ BEGIN IF current_database()<>'hub_test' THEN RAISE EXCEPTION 'hub_test only' USING ERRCODE='42501'; END IF; END $$;
CREATE TABLE hub_repository_event_request (
 org_id uuid NOT NULL, actor_id uuid NOT NULL, idempotency_key text NOT NULL
   CHECK(idempotency_key ~ '^[A-Za-z0-9._:-]{16,128}$'),
 operation text NOT NULL CHECK(operation='repository.confirm'),
 product_id uuid NOT NULL, request_sha256 text NOT NULL CHECK(request_sha256 ~ '^[0-9a-f]{64}$'),
 command_kind text NOT NULL CHECK(command_kind IN ('CONFIRM','REVOKE')),
 binding_version integer NOT NULL CHECK(binding_version>0),
 event_key uuid NOT NULL UNIQUE, audit_event_id bigint NOT NULL UNIQUE,
 response_status integer NOT NULL CHECK(response_status BETWEEN 100 AND 599),
 response_body jsonb NOT NULL CHECK(jsonb_typeof(response_body)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(org_id,actor_id,idempotency_key,operation),
 FOREIGN KEY(actor_id,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT,
 FOREIGN KEY(org_id,product_id) REFERENCES hub_product(org_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(org_id,product_id,binding_version) REFERENCES hub_repository_binding(org_id,product_id,version) ON DELETE RESTRICT,
 FOREIGN KEY(audit_event_id) REFERENCES hub_audit_event(id) ON DELETE RESTRICT
);
CREATE INDEX hub_repository_event_request_product ON hub_repository_event_request(org_id,product_id,created_at);
CREATE TRIGGER hub_repository_event_request_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_repository_event_request
 FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
COMMENT ON TABLE hub_repository_event_request IS 'SP-04K durable request namespace to immutable binding/audit event. Legacy rows without mapping are LEGACY_UNKNOWN.';
COMMENT ON COLUMN hub_repository_event_request.idempotency_key IS 'Caller supplied request key; unique namespace is org/actor/key/operation, intentionally not product scoped.';
COMMENT ON COLUMN hub_repository_event_request.event_key IS 'Deterministic versioned event identity for new API-created events only; never inferred for legacy rows.';
