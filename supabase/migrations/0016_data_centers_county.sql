-- 0016: Tag data centers with their U.S. county, so county landing pages can
-- show honest, exact counts (data_centers previously held only lat/lng). The
-- columns are backfilled by reverse-geocoding every point to its county via
-- Census TIGER boundaries (point-in-polygon), and kept current on ingest by
-- /api/data-centers/tag-counties (FCC Census Area API) in the daily cron.
-- Applied to prod.

alter table public.data_centers
  add column if not exists county text,
  add column if not exists state text,
  add column if not exists county_fips text;

create index if not exists data_centers_county_idx
  on public.data_centers (state, county);
