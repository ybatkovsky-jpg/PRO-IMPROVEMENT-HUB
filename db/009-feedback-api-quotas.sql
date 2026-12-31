-- SP-03B: allow the versioned feedback API to use the existing bounded
-- request/source windows and denial telemetry. Limits and retention semantics
-- remain unchanged; only the route allowlist is extended.
ALTER TABLE hub_request_window
  DROP CONSTRAINT hub_request_window_route_check;
ALTER TABLE hub_request_window
  ADD CONSTRAINT hub_request_window_route_check
  CHECK (route IN ('login','access','owner','feedback'));

ALTER TABLE hub_source_window
  DROP CONSTRAINT hub_source_window_route_check;
ALTER TABLE hub_source_window
  ADD CONSTRAINT hub_source_window_route_check
  CHECK (route IN ('login','access','owner','feedback'));

ALTER TABLE hub_denial
  DROP CONSTRAINT hub_denial_route_check;
ALTER TABLE hub_denial
  ADD CONSTRAINT hub_denial_route_check
  CHECK (route IN ('login','access','owner','feedback'));
