-- Capacity + footprint columns for data_centers.
--
-- These are sourced facts, parsed from FracTracker site notes where reported:
--   capacity_mw  — rated power capacity, in megawatts (conservative low end of
--                  any reported range)
--   size_sqft    — building floor area, in square feet
-- Both are nullable: most sites do not report a figure.

alter table public.data_centers
  add column if not exists capacity_mw numeric,
  add column if not exists size_sqft integer;

comment on column public.data_centers.capacity_mw is
  'Rated power capacity in MW, parsed from source notes (low end of any range); null when unreported.';
comment on column public.data_centers.size_sqft is
  'Building floor area in square feet, parsed from source notes; null when unreported.';
