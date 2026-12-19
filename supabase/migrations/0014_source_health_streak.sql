-- ---------------------------------------------------------------------------
-- Flap-dampening for source health alerts. A single transient timeout from a
-- slow county/federal server shouldn't page the admin, so the sweep now only
-- alerts after a source fails on consecutive runs:
--   fail_streak = count of consecutive non-ok sweeps (reset to 0 on ok)
--   alerted     = whether a "down" alert has already been sent for this streak
-- The admin dashboard still shows real-time status; only alerting is dampened.
-- ---------------------------------------------------------------------------
alter table public.source_health
  add column if not exists fail_streak integer not null default 0,
  add column if not exists alerted     boolean not null default false;
