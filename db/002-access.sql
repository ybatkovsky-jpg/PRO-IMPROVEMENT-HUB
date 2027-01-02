ALTER TABLE hub_account ADD COLUMN totp_box text;
CREATE TABLE hub_activation (
  account_id uuid PRIMARY KEY REFERENCES hub_account ON DELETE CASCADE,
  org_id uuid NOT NULL,
  version bigint NOT NULL,
  digest text UNIQUE NOT NULL,
  expires_at timestamptz NOT NULL,
  pending_box text,
  FOREIGN KEY (account_id, org_id) REFERENCES hub_membership ON DELETE CASCADE
);
