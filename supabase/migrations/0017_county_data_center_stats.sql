-- 0017: Per-county data-center aggregates for the /data-centers landing pages.
-- Groups the (county-tagged) data_centers by state + county with status
-- breakdowns and an average centroid for map links. Reads only public data
-- (data_centers is anon-readable), so invoker rights are fine. Applied to prod.

create or replace function public.county_data_center_stats()
returns table (
  state text,
  county text,
  county_fips text,
  total bigint,
  proposed bigint,
  construction bigint,
  operating bigint,
  avg_lat float8,
  avg_lng float8
)
language sql
stable
set search_path = public
as $$
  select state, county, max(county_fips) as county_fips,
         count(*) as total,
         count(*) filter (where status = 'proposed') as proposed,
         count(*) filter (where status in ('construction', 'expanding')) as construction,
         count(*) filter (where status = 'operational') as operating,
         avg(lat) as avg_lat, avg(lng) as avg_lng
  from public.data_centers
  where county is not null and state is not null
  group by state, county
  order by total desc, state, county;
$$;
