-- 0019: Per-county capacity + footprint aggregates for the /data-centers pages.
-- Separate from county_data_center_stats so we don't alter that function's
-- return type. Sums the sourced capacity_mw / size_sqft across the sites that
-- report them, excluding cancelled sites. Reads only public, anon-readable
-- data, so invoker rights are fine. New function (plain create).

create or replace function public.county_data_center_capacity()
returns table (
  state text,
  county text,
  total_mw numeric,
  mw_sites bigint,
  total_sqft bigint,
  sqft_sites bigint
)
language sql
stable
set search_path = public
as $$
  select state, county,
         coalesce(sum(capacity_mw), 0) as total_mw,
         count(*) filter (where capacity_mw is not null and capacity_mw > 0) as mw_sites,
         coalesce(sum(size_sqft), 0)::bigint as total_sqft,
         count(*) filter (where size_sqft is not null and size_sqft > 0) as sqft_sites
  from public.data_centers
  where county is not null and state is not null
    and coalesce(status, '') <> 'cancelled'
  group by state, county;
$$;
