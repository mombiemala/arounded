-- 0011: Resident impact reports — anonymous, moderated reports of what it's
-- like to live near data centers (noise, air, water, light, dust, traffic,
-- health). Residents submit without an account; nothing is public until an
-- admin approves it, matching the "your name and address are never published"
-- promise. No personal data is stored — only the thing being reported and an
-- approximate location.
--
-- Access model: the table is fully locked down with RLS and NO policies, so the
-- anon/authenticated keys can neither read nor write it. Every read and write
-- goes through server routes that use the service-role key (which bypasses RLS)
-- and return only safe columns. This keeps the salted submitter ip_hash — kept
-- solely for rate-limiting — out of every client response.

create table if not exists public.impact_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  lat double precision not null,
  lng double precision not null,
  category text not null,            -- noise|air|water|light|dust|traffic|health|other
  severity int not null default 2,   -- 1 minor | 2 moderate | 3 severe
  description text,
  address_label text,                -- approximate place the resident chose (not their home)
  status text not null default 'pending',  -- pending|approved|rejected
  ip_hash text,                      -- salted hash, rate-limiting only; never exposed
  moderated_at timestamptz,
  constraint impact_reports_category_chk check (
    category in ('noise','air','water','light','dust','traffic','health','other')
  ),
  constraint impact_reports_severity_chk check (severity between 1 and 3),
  constraint impact_reports_status_chk check (status in ('pending','approved','rejected'))
);

create index if not exists impact_reports_geo_idx on public.impact_reports (lat, lng);
create index if not exists impact_reports_status_idx on public.impact_reports (status);
create index if not exists impact_reports_iphash_idx on public.impact_reports (ip_hash, created_at);

alter table public.impact_reports enable row level security;
-- Intentionally no policies: only the service_role key (server routes) may touch
-- this table. anon/authenticated are denied all access by default under RLS.
