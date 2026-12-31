-- Extend the existing bounded request-window counters to the versioned feedback API.
-- This migration is safe to reapply: drop and recreate only the named CHECK constraints.
BEGIN;
ALTER TABLE hub_request_window DROP CONSTRAINT IF EXISTS hub_request_window_route_check;
ALTER TABLE hub_request_window ADD CONSTRAINT hub_request_window_route_check
  CHECK (route IN ('login','access','owner','feedback'));

ALTER TABLE hub_source_window DROP CONSTRAINT IF EXISTS hub_source_window_route_check;
ALTER TABLE hub_source_window ADD CONSTRAINT hub_source_window_route_check
  CHECK (route IN ('login','access','owner','feedback'));

ALTER TABLE hub_denial DROP CONSTRAINT IF EXISTS hub_denial_route_check;
ALTER TABLE hub_denial ADD CONSTRAINT hub_denial_route_check
  CHECK (route IN ('login','access','owner','feedback'));
COMMIT;
