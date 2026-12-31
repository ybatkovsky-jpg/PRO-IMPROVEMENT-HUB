-- Protect tickets of unknown provenance during upgrade.
ALTER TABLE hub_activation ADD COLUMN purpose text NOT NULL DEFAULT 'recover'
  CHECK (purpose IN ('invite','recover','bootstrap'));

CREATE TABLE hub_operator_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  operator_name text NOT NULL DEFAULT session_user,
  org_id uuid,
  account_id uuid,
  action text NOT NULL CHECK (action IN ('bootstrap','invite','recover','rotate'))
);

CREATE TABLE hub_request_window (
  minute timestamptz NOT NULL,
  route text NOT NULL CHECK (route IN ('login','access','owner')),
  attempts bigint NOT NULL DEFAULT 1,
  denied bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (minute,route)
);
