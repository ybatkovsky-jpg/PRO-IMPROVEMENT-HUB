CREATE TABLE hub_account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login text UNIQUE NOT NULL CHECK (login = lower(trim(login)) AND login <> ''),
  password_hash text NOT NULL,
  disabled boolean NOT NULL DEFAULT false,
  auth_version bigint NOT NULL DEFAULT 1,
  last_totp_step bigint,
  failures integer NOT NULL DEFAULT 0,
  locked_until timestamptz
);

CREATE TABLE hub_membership (
  account_id uuid REFERENCES hub_account ON DELETE CASCADE,
  org_id uuid NOT NULL,
  is_owner boolean NOT NULL DEFAULT false,
  PRIMARY KEY (account_id, org_id)
);

CREATE TABLE hub_grant (
  account_id uuid NOT NULL,
  org_id uuid NOT NULL,
  product_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('analyst','implementer','reviewer','contributor')),
  PRIMARY KEY (account_id, org_id, product_id),
  FOREIGN KEY (account_id, org_id) REFERENCES hub_membership ON DELETE CASCADE
);

CREATE TABLE hub_session (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  org_id uuid NOT NULL,
  version bigint NOT NULL,
  mfa boolean NOT NULL,
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (account_id, org_id) REFERENCES hub_membership ON DELETE CASCADE
);
CREATE INDEX hub_session_account ON hub_session(account_id, org_id);
CREATE INDEX hub_session_expiry ON hub_session(expires_at);

-- Invalidate existing credentials even if the account is later re-enabled.
CREATE FUNCTION hub_bump_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.auth_version := OLD.auth_version + 1;
  RETURN NEW;
END $$;
CREATE TRIGGER hub_credentials_changed BEFORE UPDATE OF password_hash, disabled ON hub_account
FOR EACH ROW EXECUTE FUNCTION hub_bump_version();
