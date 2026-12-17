-- ---------------------------------------------------------------------------
-- Add Fairfax County to the decision-alerts jurisdictions, so Fairfax civic
-- events (admin-, community-, and ingest-sourced) carry proper jurisdiction
-- metadata and timezone. Fairfax joins Loudoun and Prince William in the
-- Virginia data-center corridor; its data centers are mostly by-right in
-- I-5/I-6, so hearing volume is lower than its neighbours'.
-- ---------------------------------------------------------------------------
insert into public.jurisdictions (name, state, level, timezone, centroid_lat, centroid_lng) values
  ('Fairfax County', 'VA', 'county', 'America/New_York', 38.8547, -77.3593)
on conflict (name, state) do nothing;
