-- Raasta Urban Safety Intelligence Schema (PostgreSQL / Supabase + optional PostGIS)
-- Extends 001_saferoute_schema.sql cleanly without modifying existing tables.
-- Keeps historical district crime statistics strictly separated from street-level estimates
-- and enforces privacy/RLS boundaries for community reporting.

create extension if not exists pgcrypto;

-- Enable PostGIS if available on the target PostgreSQL instance.
do $$
begin
  create extension if not exists postgis;
exception when others then
  raise notice 'PostGIS extension unavailable; spatial columns will be omitted or stored as lat/lon bounds.';
end $$;

-- 1. Data sources & provenance registry
create table if not exists public.safety_data_sources (
  id text primary key,
  title text not null,
  source_type text not null check (source_type in ('OFFICIAL_CRIME', 'OSM_INFRASTRUCTURE', 'NEWS_REPORT', 'COMMUNITY', 'SYNTHETIC_DEMO')),
  url text,
  license text,
  publication_year integer,
  granularity text not null check (granularity in ('STREET_SEGMENT', 'GRID_CELL', 'AREA', 'CITY_COMMISSIONERATE', 'DISTRICT')),
  retrieved_at timestamptz not null default now(),
  limitations text[] not null default '{}'
);

-- 2. Official crime incidents / aggregate statistics (never disaggregates district stats to streets)
create table if not exists public.crime_incidents (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.safety_data_sources(id) on delete restrict,
  city_id text not null default 'pune',
  jurisdiction text not null,
  granularity text not null check (granularity in ('CITY_COMMISSIONERATE', 'DISTRICT', 'POLICE_STATION_ZONE', 'AREA')),
  publication_year integer not null,
  category text not null check (category in ('crimes_against_women', 'assault', 'sexual_harassment', 'robbery_snatching', 'street_crime_other')),
  raw_category text,
  reported_cases integer,
  rate_per_lakh numeric(8, 2),
  chargesheeting_rate_pct numeric(5, 2),
  has_time_of_day boolean not null default false,
  time_bucket text check (time_bucket in ('DAY', 'NIGHT', 'EVENING', 'MORNING', 'UNKNOWN')),
  is_development_fixture boolean not null default false,
  created_at timestamptz not null default now()
);

-- 3. Infrastructure features (OSM police, hospitals, clinics, transit, lighting, pedestrian ways)
create table if not exists public.infrastructure_features (
  id text primary key,
  source_id text not null references public.safety_data_sources(id) on delete restrict,
  city_id text not null default 'pune',
  feature_kind text not null check (feature_kind in ('police', 'hospital', 'clinic', 'pharmacy', 'fuel', 'transit', 'street_lamp', 'camera', 'footway', 'park', 'commercial')),
  name text not null,
  lat double precision not null,
  lon double precision not null,
  is_24x7 boolean not null default false,
  tags jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists idx_infra_city_kind_coords on public.infrastructure_features (city_id, feature_kind, lat, lon);

-- 4. Geographical grid segments (spatial assessment units)
create table if not exists public.geographical_segments (
  id text primary key,
  city_id text not null default 'pune',
  area_id text not null,
  name text not null,
  corridor_tagged boolean not null default false,
  center_lat double precision not null,
  center_lon double precision not null,
  south_lat double precision not null,
  west_lon double precision not null,
  north_lat double precision not null,
  east_lon double precision not null,
  metrics jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_segments_city_bbox on public.geographical_segments (city_id, center_lat, center_lon);

-- 5. Explainable safety assessments (computed deterministically per segment & time bucket)
create table if not exists public.safety_assessments (
  id uuid primary key default gen_random_uuid(),
  segment_id text not null references public.geographical_segments(id) on delete cascade,
  time_bucket text not null check (time_bucket in ('ALL_DAY', 'DAY', 'NIGHT')),
  indicator_score numeric(5, 2),
  confidence_score numeric(5, 2) not null,
  confidence_label text not null check (confidence_label in ('HIGH', 'MODERATE', 'LOW', 'INSUFFICIENT')),
  assessment_label text not null check (assessment_label in (
    'Lower observed concern',
    'Moderate observed concern',
    'Elevated observed concern',
    'Higher observed concern',
    'Insufficient data'
  )),
  factor_breakdown jsonb not null,
  contributing_indicators text[] not null default '{}',
  weights_used jsonb not null,
  computed_at timestamptz not null default now(),
  unique (segment_id, time_bucket)
);

-- 6. Community safety observations (extended metadata while preserving 001_saferoute_schema.sql compatibility)
create table if not exists public.community_safety_observations (
  id text primary key,
  category text not null,
  area_id text not null,
  area_label text not null,
  approx_lat double precision,
  approx_lon double precision,
  observed_at timestamptz,
  is_anonymous boolean not null default true,
  has_photo_attachment boolean not null default false,
  photo_redacted_note text,
  description text not null default '' check (char_length(description) <= 500),
  verification_status text not null default 'UNVERIFIED' check (
    verification_status in ('UNVERIFIED', 'CORROBORATION_REQUESTED', 'MODERATED', 'OFFICIAL_DOCUMENTED', 'RESOLVED', 'REJECTED', 'EXPIRED')
  ),
  corroborations integer not null default 1 check (corroborations >= 1),
  duplicate_of_id text references public.community_safety_observations(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- 7. Moderation records for safety observations and news/OSINT review flags
create table if not exists public.safety_moderation_records (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('COMMUNITY_OBSERVATION', 'NEWS_EXTRACTION')),
  target_id text not null,
  reviewer_user_id uuid references auth.users(id),
  decision text not null check (decision in ('APPROVED', 'REJECTED', 'NEEDS_CORROBORATION', 'RESOLVED', 'GEO_FLAG_CLEARED')),
  note text,
  created_at timestamptz not null default now()
);

-- 8. Route safety assessments log (aggregated metrics only; no personal tracking)
create table if not exists public.route_assessments (
  id uuid primary key default gen_random_uuid(),
  city_id text not null default 'pune',
  origin_id text not null,
  destination_id text not null,
  departure_minute integer not null,
  recommended_strategy text not null check (recommended_strategy in ('FASTEST', 'LOWER_CONCERN', 'BALANCED')),
  comparison_summary jsonb not null,
  created_at timestamptz not null default now()
);

-- Conditional PostGIS geometry column & GiST index when PostGIS is installed
do $$
begin
  if exists (select 1 from pg_extension where extname = 'postgis') then
    execute 'alter table public.infrastructure_features add column if not exists geom geography(Point, 4326)';
    execute 'alter table public.geographical_segments add column if not exists center_geom geography(Point, 4326)';
    execute 'create index if not exists idx_infra_geom on public.infrastructure_features using gist (geom)';
    execute 'create index if not exists idx_segments_geom on public.geographical_segments using gist (center_geom)';
  end if;
end $$;

-- Row-Level Security
alter table public.safety_data_sources enable row level security;
alter table public.crime_incidents enable row level security;
alter table public.infrastructure_features enable row level security;
alter table public.geographical_segments enable row level security;
alter table public.safety_assessments enable row level security;
alter table public.community_safety_observations enable row level security;
alter table public.safety_moderation_records enable row level security;
alter table public.route_assessments enable row level security;

create policy "public_read_sources" on public.safety_data_sources for select using (true);
create policy "public_read_non_dev_crime" on public.crime_incidents for select using (is_development_fixture = false);
create policy "public_read_infra" on public.infrastructure_features for select using (true);
create policy "public_read_segments" on public.geographical_segments for select using (true);
create policy "public_read_assessments" on public.safety_assessments for select using (true);
create policy "public_read_non_rejected_observations" on public.community_safety_observations for select using (verification_status <> 'REJECTED');
create policy "public_insert_unverified_observation" on public.community_safety_observations for insert
  with check (verification_status in ('UNVERIFIED', 'CORROBORATION_REQUESTED'));
create policy "public_read_moderation_records" on public.safety_moderation_records for select using (true);
