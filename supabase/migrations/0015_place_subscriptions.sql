-- 0015: Email-only alert subscriptions. A visitor can get "something changed
-- near this address" digests without creating an account — the growth path that
-- actually lets the alert pipeline fire for anonymous readers.
--
-- Double opt-in: subscribe inserts a pending row and emails a confirm link;
-- confirm stamps confirmed_at. Delivery reuses the existing public.changes feed
-- (which logs every data-center and civic-event change regardless of accounts),
-- joined back to data_centers/civic_events for geo, so no saved_place and no
-- auth user is needed. Applied to prod.

create table if not exists public.place_subscriptions (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  label text not null,
  lat float8 not null,
  lng float8 not null,
  radius_miles int not null default 5,
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  last_emailed_at timestamptz,
  -- High-water mark: only changes newer than this have been sent. Set to the
  -- confirmation time so a new subscriber never gets a backlog blast.
  last_change_seen timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists place_subscriptions_email_idx
  on public.place_subscriptions (lower(email));
create index if not exists place_subscriptions_geo_idx
  on public.place_subscriptions (lat, lng);
create index if not exists place_subscriptions_active_idx
  on public.place_subscriptions (confirmed_at)
  where unsubscribed_at is null;

-- Holds email addresses. RLS on with NO policies = deny all to anon and
-- authenticated. Every read/write goes through service-role API routes.
alter table public.place_subscriptions enable row level security;

-- ---------------------------------------------------------------------------
-- Delivery query: for each confirmed, still-subscribed row, the data-center and
-- civic changes within its radius that are newer than what it has already seen.
-- Geo comes from joining changes back to the source tables (changes has no
-- lat/lng of its own). Returns at most 30 days of history as a safety bound.
--
-- Only the cron (service role) runs this; execute is revoked from anon/auth so
-- the email list can't leak through an rpc call.
-- ---------------------------------------------------------------------------
create or replace function public.pending_place_sub_changes()
returns table (
  subscription_id uuid,
  email text,
  label text,
  lat float8,
  lng float8,
  change_at timestamptz,
  summary text,
  dataset text
)
language sql
stable
security definer
set search_path = public
as $$
  with sub as (
    select * from public.place_subscriptions
    where confirmed_at is not null and unsubscribed_at is null
  ),
  geoed as (
    select c.summary, c.dataset, c.created_at,
           coalesce(d.lat, e.lat) as ilat,
           coalesce(d.lng, e.lng) as ilng
    from public.changes c
    left join public.data_centers d on c.dataset = 'data_centers' and c.item_id = d.id
    left join public.civic_events  e on c.dataset = 'civic_events'  and c.item_id = e.id
    where c.dataset in ('data_centers', 'civic_events')
      and c.created_at > now() - interval '30 days'
  )
  select s.id, s.email, s.label, s.lat, s.lng,
         g.created_at, g.summary, g.dataset
  from sub s
  join geoed g
    on g.ilat is not null
   and g.created_at > coalesce(s.last_change_seen, s.confirmed_at)
   and abs(s.lat - g.ilat) <= (s.radius_miles::float8 / 69.0)
   and abs(s.lng - g.ilng) <= (s.radius_miles::float8 / (69.0 * greatest(cos(radians(s.lat)), 0.01)))
  order by s.id, g.created_at;
$$;

revoke all on function public.pending_place_sub_changes() from public, anon, authenticated;
