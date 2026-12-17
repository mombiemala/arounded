-- ---------------------------------------------------------------------------
-- Source health snapshots. The daily cron writes one row per external data
-- source (ArcGIS/HIFLD/EPA/PEC/DEQ routes, Granicus feeds, the data_centers
-- cache) so we can (a) show current status on an admin page and (b) only alert
-- on state transitions (ok -> broken) instead of every day while broken.
--
-- Locked down: RLS on with NO policies, so only the service role (server-side,
-- admin-guarded routes) can read or write it. Nothing here is user data.
-- ---------------------------------------------------------------------------
create table if not exists public.source_health (
  source     text primary key,
  label      text not null,
  status     text not null,          -- ok | empty | error | stale
  count      integer,
  detail     text,
  checked_at timestamptz not null default now(),
  ok_at      timestamptz             -- last time this source was healthy
);

alter table public.source_health enable row level security;
-- Intentionally no policies: service-role access only.
