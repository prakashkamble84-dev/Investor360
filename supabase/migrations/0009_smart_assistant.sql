-- INVESTOR360 Migration 0009: Smart Investment Assistant
-- Additive migration only. Preserves migrations 0001-0008 and all existing tables/data.
-- DO NOT auto-deploy from application code; apply explicitly in Supabase SQL editor / CLI.

-- 1. User-owned Smart Investment Assistant onboarding & notification profile
create table if not exists public.smart_assistant_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  onboarding_completed boolean not null default false,
  investment_horizon text not null default '3_5_YEARS' check (investment_horizon in (
    '0_3_MONTHS',
    '3_12_MONTHS',
    '1_3_YEARS',
    '3_5_YEARS',
    '5_PLUS_YEARS'
  )),
  risk_tolerance text not null default 'MODERATE' check (risk_tolerance in (
    'CONSERVATIVE',
    'MODERATE',
    'AGGRESSIVE'
  )),
  preferred_sectors jsonb not null default '[]'::jsonb,
  digest_cadence text not null default 'DAILY' check (digest_cadence in (
    'OFF',
    'DAILY',
    'WEEKLY',
    'CRITICAL_ONLY'
  )),
  whatsapp_modes jsonb not null default '{"daily":false,"weekly":false,"criticalAlerts":true}'::jsonb,
  max_alerts_per_day integer not null default 3 check (max_alerts_per_day between 1 and 20),
  quiet_hours_start text not null default '21:00',
  quiet_hours_end text not null default '07:30',
  compliance_acknowledged boolean not null default false,
  compliance_acknowledged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.smart_assistant_profiles enable row level security;

create policy "Users select own smart_assistant_profiles"
  on public.smart_assistant_profiles for select to authenticated
  using (auth.uid() = user_id);
create policy "Users insert own smart_assistant_profiles"
  on public.smart_assistant_profiles for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users update own smart_assistant_profiles"
  on public.smart_assistant_profiles for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "Users delete own smart_assistant_profiles"
  on public.smart_assistant_profiles for delete to authenticated
  using (auth.uid() = user_id);

-- 2. User-owned Smart Watchlist automated monitoring rules
create table if not exists public.smart_watchlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  target_margin_of_safety_pct numeric(6,2) not null default 15 check (target_margin_of_safety_pct between -50 and 90),
  alert_on_valuation boolean not null default true,
  alert_on_results boolean not null default true,
  alert_on_announcements boolean not null default true,
  alert_on_thesis_deterioration boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, company_id)
);

create index if not exists idx_smart_watchlist_items_user_company
  on public.smart_watchlist_items (user_id, company_id);

alter table public.smart_watchlist_items enable row level security;

create policy "Users select own smart_watchlist_items"
  on public.smart_watchlist_items for select to authenticated
  using (auth.uid() = user_id);
create policy "Users insert own smart_watchlist_items"
  on public.smart_watchlist_items for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users update own smart_watchlist_items"
  on public.smart_watchlist_items for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "Users delete own smart_watchlist_items"
  on public.smart_watchlist_items for delete to authenticated
  using (auth.uid() = user_id);

-- 3. User-owned automated daily & weekly research digests (fact-separated)
create table if not exists public.research_digests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cadence text not null check (cadence in ('DAILY', 'WEEKLY')),
  title text not null,
  data_as_of timestamptz not null,
  payload jsonb not null default '{}'::jsonb,
  source_label text not null,
  generated_at timestamptz not null default now()
);

create index if not exists idx_research_digests_user_generated
  on public.research_digests (user_id, generated_at desc);

alter table public.research_digests enable row level security;

create policy "Users select own research_digests"
  on public.research_digests for select to authenticated
  using (auth.uid() = user_id);
create policy "Users insert own research_digests"
  on public.research_digests for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users update own research_digests"
  on public.research_digests for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "Users delete own research_digests"
  on public.research_digests for delete to authenticated
  using (auth.uid() = user_id);

-- 4. User-owned notification deduplication & overload throttle ledger
create table if not exists public.assistant_notification_dedup (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dedup_key text not null,
  mode text not null check (mode in ('DAILY', 'WEEKLY', 'CRITICAL_ALERT')),
  status text not null check (status in (
    'SENT',
    'UNCONFIGURED',
    'BLOCKED_NO_CONSENT',
    'DEDUPLICATED',
    'THROTTLED',
    'FAILED'
  )),
  reason text not null default '',
  summary_preview text not null default '',
  recipient_masked text,
  provider_message_id text,
  attempted_at timestamptz not null default now()
);

create index if not exists idx_assistant_notification_dedup_user_key
  on public.assistant_notification_dedup (user_id, dedup_key);
create index if not exists idx_assistant_notification_dedup_user_attempted
  on public.assistant_notification_dedup (user_id, attempted_at desc);

alter table public.assistant_notification_dedup enable row level security;

create policy "Users select own assistant_notification_dedup"
  on public.assistant_notification_dedup for select to authenticated
  using (auth.uid() = user_id);
create policy "Users insert own assistant_notification_dedup"
  on public.assistant_notification_dedup for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users update own assistant_notification_dedup"
  on public.assistant_notification_dedup for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "Users delete own assistant_notification_dedup"
  on public.assistant_notification_dedup for delete to authenticated
  using (auth.uid() = user_id);

-- Explicit updated_at triggers (reusing public.set_updated_at from migration 0001)
drop trigger if exists trg_smart_assistant_profiles_updated_at on public.smart_assistant_profiles;
create trigger trg_smart_assistant_profiles_updated_at
  before update on public.smart_assistant_profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_smart_watchlist_items_updated_at on public.smart_watchlist_items;
create trigger trg_smart_watchlist_items_updated_at
  before update on public.smart_watchlist_items
  for each row execute function public.set_updated_at();

-- Explicitly deny anonymous role access across all public schema tables
revoke all on all tables in schema public from anon;
