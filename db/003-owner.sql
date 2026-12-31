CREATE TABLE hub_product (
  org_id uuid NOT NULL,
  id uuid NOT NULL,
  name text NOT NULL,
  PRIMARY KEY (org_id,id)
);
INSERT INTO hub_product SELECT DISTINCT org_id, product_id, product_id::text FROM hub_grant;

CREATE TABLE hub_owner_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id uuid NOT NULL,
  happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor uuid NOT NULL,
  target uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('role','revoke')),
  product_id uuid,
  previous_role text,
  next_role text,
  session_ref uuid
);
CREATE INDEX hub_owner_history ON hub_owner_event(org_id,id DESC);
ALTER TABLE hub_session ADD COLUMN public_ref uuid UNIQUE NOT NULL DEFAULT gen_random_uuid();
