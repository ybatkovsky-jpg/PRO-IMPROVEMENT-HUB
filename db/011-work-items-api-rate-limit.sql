-- Add work-item create/transition routes to bounded proxy quotas.
BEGIN;
ALTER TABLE hub_request_window DROP CONSTRAINT IF EXISTS hub_request_window_route_check;
ALTER TABLE hub_request_window ADD CONSTRAINT hub_request_window_route_check
  CHECK (route IN ('login','access','owner','feedback','requests','workItems'));
ALTER TABLE hub_source_window DROP CONSTRAINT IF EXISTS hub_source_window_route_check;
ALTER TABLE hub_source_window ADD CONSTRAINT hub_source_window_route_check
  CHECK (route IN ('login','access','owner','feedback','requests','workItems'));
ALTER TABLE hub_denial DROP CONSTRAINT IF EXISTS hub_denial_route_check;
ALTER TABLE hub_denial ADD CONSTRAINT hub_denial_route_check
  CHECK (route IN ('login','access','owner','feedback','requests','workItems'));
COMMIT;
