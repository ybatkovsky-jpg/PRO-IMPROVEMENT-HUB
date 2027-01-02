CREATE TABLE hub_source_window (
  minute timestamptz NOT NULL,
  route text NOT NULL CHECK (route IN ('login','access','owner')),
  source_tag text NOT NULL CHECK (source_tag ~ '^[0-9a-f]{64}$'),
  attempts bigint NOT NULL DEFAULT 1,
  PRIMARY KEY (minute,route,source_tag)
);

CREATE TABLE hub_denial (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  route text NOT NULL CHECK (route IN ('login','access','owner')),
  status integer NOT NULL CHECK (status BETWEEN 400 AND 499),
  reason text NOT NULL CHECK (reason IN ('source_limit','global_limit','handler','proxy')),
  source_tag text CHECK (source_tag ~ '^[0-9a-f]{64}$')
);
CREATE INDEX hub_denial_age ON hub_denial(happened_at,id);
