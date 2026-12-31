CREATE TABLE hub_organization (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO hub_organization(id,name)
SELECT DISTINCT org_id, 'Организация ' || left(org_id::text,8) FROM hub_membership;

ALTER TABLE hub_membership ADD CONSTRAINT hub_membership_organization_fk
  FOREIGN KEY (org_id) REFERENCES hub_organization(id) ON DELETE RESTRICT;
ALTER TABLE hub_product ADD COLUMN is_active boolean NOT NULL DEFAULT true;
ALTER TABLE hub_product ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp();
ALTER TABLE hub_product ADD CONSTRAINT hub_product_organization_fk
  FOREIGN KEY (org_id) REFERENCES hub_organization(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX hub_product_name_unique ON hub_product(org_id, lower(trim(name)));

ALTER TABLE hub_owner_event DROP CONSTRAINT hub_owner_event_action_check;
ALTER TABLE hub_owner_event ADD CONSTRAINT hub_owner_event_action_check
  CHECK (action IN (
    'role','revoke','org_update','product_create','product_update',
    'product_archive','product_activate','invite','invite_cancel','member_remove'
  ));
ALTER TABLE hub_owner_event ADD COLUMN details jsonb NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(details)='object');
