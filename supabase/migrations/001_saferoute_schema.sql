-- Raasta SafeRoute Connected Provider Schema (Supabase / PostgreSQL)
-- Keeps public infrastructure reports strictly separated from private records
-- and enforces least-privilege Row-Level Security (RLS).

create extension if not exists pgcrypto;

create table if not exists public.institutional_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  org_type text not null check (org_type in ('campus', 'employer', 'municipal', 'transit_operator', 'civic')),
  created_at timestamptz not null default now()
);

create table if not exists public.institutional_memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.institutional_organizations(id) on delete cascade,
  role text not null check (role in ('moderator', 'operator', 'admin')),
  created_at timestamptz not null default now(),
  primary key (user_id, org_id)
);

create table if not exists public.public_infrastructure_reports (
  id text primary key,
  category text not null,
  area_id text not null,
  area_label text not null,
  -- Coarse area name only for sensitive categories (no exact victim coordinates)
  place_name text not null,
  bus_route text,
  description text not null default '' check (char_length(description) <= 500),
  status text not null default 'AWAITING_REVIEW' check (
    status in ('SUBMITTED','AWAITING_REVIEW','CORROBORATION_REQUESTED','MODERATED','REJECTED','ASSIGNED','IN_PROGRESS','RESOLVED','EXPIRED')
  ),
  corroborations integer not null default 1 check (corroborations >= 1),
  duplicate_of_id text references public.public_infrastructure_reports(id),
  assigned_org_id uuid references public.institutional_organizations(id),
  assigned_org_label text,
  action_note text,
  resolution_note text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  first_action_at timestamptz,
  resolved_at timestamptz
);

create table if not exists public.report_corroborations (
  id uuid primary key default gen_random_uuid(),
  report_id text not null references public.public_infrastructure_reports(id) on delete cascade,
  session_hash text not null,
  created_at timestamptz not null default now(),
  unique (report_id, session_hash)
);

create table if not exists public.moderation_and_resolution_events (
  id uuid primary key default gen_random_uuid(),
  report_id text not null references public.public_infrastructure_reports(id) on delete cascade,
  actor_user_id uuid references auth.users(id),
  actor_role text not null check (actor_role in ('moderator', 'institution', 'system')),
  from_status text,
  to_status text not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.journey_confidence_feedback (
  id text primary key,
  journey_label text not null,
  rating text check (rating in ('Good', 'Okay', 'Poor')),
  confidence_score integer check (confidence_score between 1 and 5),
  created_at timestamptz not null default now()
);

-- Expiring, revocable trusted-contact trip shares (never publicly enumerable)
create table if not exists public.trusted_trip_shares (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  payload jsonb not null,
  expires_at timestamptz not null,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);

-- RLS Policies
alter table public.institutional_organizations enable row level security;
alter table public.institutional_memberships enable row level security;
alter table public.public_infrastructure_reports enable row level security;
alter table public.report_corroborations enable row level security;
alter table public.moderation_and_resolution_events enable row level security;
alter table public.journey_confidence_feedback enable row level security;
alter table public.trusted_trip_shares enable row level security;

-- Public reports: passengers can read non-rejected/moderated or own active summary,
-- and submit ONLY unmoderated initial reports (never self-moderate or self-resolve).
create policy "public_read_non_rejected_reports"
  on public.public_infrastructure_reports for select
  using (status <> 'REJECTED');

create policy "passenger_submit_initial_report"
  on public.public_infrastructure_reports for insert
  with check (status in ('SUBMITTED', 'AWAITING_REVIEW', 'CORROBORATION_REQUESTED') and first_action_at is null and resolved_at is null);

create policy "authorized_institution_update_report"
  on public.public_infrastructure_reports for update
  using (
    exists (
      select 1 from public.institutional_memberships m
      where m.user_id = auth.uid()
        and (assigned_org_id is null or m.org_id = assigned_org_id or m.role in ('moderator', 'admin'))
    )
  )
  with check (
    exists (
      select 1 from public.institutional_memberships m
      where m.user_id = auth.uid()
    )
  );

create policy "member_read_own_org"
  on public.institutional_memberships for select
  using (user_id = auth.uid());

create policy "institution_insert_audit_event"
  on public.moderation_and_resolution_events for insert
  with check (
    exists (select 1 from public.institutional_memberships m where m.user_id = auth.uid())
  );

create policy "public_read_audit_events"
  on public.moderation_and_resolution_events for select
  using (true);

create policy "passenger_insert_feedback"
  on public.journey_confidence_feedback for insert
  with check (true);
