-- INVESTOR360 Migration 0008: Opportunity Desk & WhatsApp Notification Infrastructure
-- Additive migration only. Preserves migrations 0001-0007 and all existing tables/data.
-- DO NOT auto-deploy from application code; apply explicitly in Supabase SQL editor / CLI.

-- 1. User-owned opportunity desk configuration (discovery filters, horizons, benchmark)
create table if not exists public.opportunity_desk_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  exchange_scope text not null default 'ALL' check (exchange_scope in ('ALL', 'NSE', 'BSE')),
  min_market_cap_cr numeric(14,2) not null default 500 check (min_market_cap_cr >= 0),
  max_debt_to_equity numeric(8,2) not null default 1.5 check (max_debt_to_equity >= 0),
  min_data_coverage_pct numeric(5,2) not null default 40 check (min_data_coverage_pct between 0 and 100),
  stale_price_after_days integer not null default 7 check (stale_price_after_days between 1 and 365),
  min_margin_of_safety_pct numeric(6,2) not null default 10 check (min_margin_of_safety_pct between -50 and 90),
  benchmark_symbol text not null default 'NIFTY 50',
  default_horizons jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.opportunity_desk_settings enable row level security;

create policy "Users select own opportunity_desk_settings"
  on public.opportunity_desk_settings for select to authenticated
  using (auth.uid() = user_id);
create policy "Users insert own opportunity_desk_settings"
  on public.opportunity_desk_settings for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users update own opportunity_desk_settings"
  on public.opportunity_desk_settings for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "Users delete own opportunity_desk_settings"
  on public.opportunity_desk_settings for delete to authenticated
  using (auth.uid() = user_id);

-- 2. User-owned opportunity records (candidates remain unpublished until explicit owner approval)
create table if not exists public.opportunity_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  category text not null check (category in (
    'SHORT_TERM',
    'SWING',
    'LONG_TERM_COMPOUNDERS',
    'MULTIBAGGER_WATCHLIST',
    'UNDERVALUED',
    'DIVIDEND',
    'TURNAROUND'
  )),
  horizon text not null check (horizon in (
    '0_3_MONTHS',
    '3_12_MONTHS',
    '1_3_YEARS',
    '3_5_YEARS',
    '5_PLUS_YEARS'
  )),
  status text not null default 'NEW' check (status in (
    'NEW',
    'ACTIVE',
    'UNDER_REVIEW',
    'DOWNGRADED',
    'EXITED',
    'THESIS_BROKEN'
  )),
  is_published boolean not null default false,
  risk_level text not null check (risk_level in ('LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH')),
  risk_reasons jsonb not null default '[]'::jsonb,
  rank_score numeric(6,2) not null default 0,
  rank_position integer,
  market_price_at_scan_inr numeric(14,2),
  price_data_tier text not null default 'UNAVAILABLE' check (price_data_tier in ('LIVE', 'DELAYED', 'HISTORICAL', 'UNAVAILABLE')),
  market_data_source text,
  market_data_updated_at timestamptz,
  fundamental_source text,
  fundamental_updated_at timestamptz,
  fiscal_year text,
  accounting_basis text check (accounting_basis is null or accounting_basis in ('CONSOLIDATED', 'STANDALONE')),
  scores_snapshot jsonb not null default '{}'::jsonb,
  valuation_snapshot jsonb not null default '{}'::jsonb,
  thesis_summary text not null default '',
  supporting_evidence jsonb not null default '[]'::jsonb,
  growth_triggers jsonb not null default '[]'::jsonb,
  key_risks jsonb not null default '[]'::jsonb,
  invalidation_conditions jsonb not null default '[]'::jsonb,
  criterion_checks jsonb not null default '[]'::jsonb,
  data_warnings jsonb not null default '[]'::jsonb,
  missing_fields jsonb not null default '[]'::jsonb,
  original_entry_price_inr numeric(14,2),
  original_published_at timestamptz,
  original_benchmark_price numeric(14,2),
  original_research_rationale text,
  exit_price_inr numeric(14,2),
  exited_at timestamptz,
  exit_benchmark_price numeric(14,2),
  corporate_actions jsonb not null default '[]'::jsonb,
  ai_brief jsonb,
  last_research_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, company_id, category)
);

create index if not exists idx_opportunity_records_user_status
  on public.opportunity_records (user_id, status, category);

-- Prevent silent deletion of published opportunities (preserve historical track record forever)
create or replace function public.prevent_delete_published_opportunity()
returns trigger
language plpgsql
as $$
begin
  if old.is_published = true then
    raise exception 'Published opportunity records cannot be deleted; transition to DOWNGRADED, EXITED, or THESIS_BROKEN to preserve track record.';
  end if;
  return old;
end;
$$;

drop trigger if exists trg_prevent_delete_published_opportunity on public.opportunity_records;
create trigger trg_prevent_delete_published_opportunity
  before delete on public.opportunity_records
  for each row execute function public.prevent_delete_published_opportunity();

alter table public.opportunity_records enable row level security;

create policy "Users select own opportunity_records"
  on public.opportunity_records for select to authenticated
  using (auth.uid() = user_id);
create policy "Users insert own opportunity_records"
  on public.opportunity_records for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users update own opportunity_records"
  on public.opportunity_records for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "Users delete own opportunity_records"
  on public.opportunity_records for delete to authenticated
  using (auth.uid() = user_id and is_published = false);

-- 3. Immutable audit trail of status transitions and historical rationales
create table if not exists public.opportunity_status_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  opportunity_id uuid not null references public.opportunity_records(id) on delete restrict,
  from_status text,
  to_status text not null check (to_status in (
    'NEW',
    'ACTIVE',
    'UNDER_REVIEW',
    'DOWNGRADED',
    'EXITED',
    'THESIS_BROKEN'
  )),
  rationale text not null,
  price_at_transition_inr numeric(14,2),
  benchmark_price_at_transition numeric(14,2),
  changed_by_email text,
  changed_at timestamptz not null default now()
);

create index if not exists idx_opportunity_status_history_opp
  on public.opportunity_status_history (user_id, opportunity_id, changed_at desc);

alter table public.opportunity_status_history enable row level security;

create policy "Users select own opportunity_status_history"
  on public.opportunity_status_history for select to authenticated
  using (auth.uid() = user_id);
create policy "Users insert own opportunity_status_history"
  on public.opportunity_status_history for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.opportunity_records o
      where o.id = opportunity_id and o.user_id = auth.uid()
    )
  );
create policy "Users update own opportunity_status_history"
  on public.opportunity_status_history for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "Users delete own opportunity_status_history"
  on public.opportunity_status_history for delete to authenticated
  using (auth.uid() = user_id);

-- 4. Official WhatsApp Business Platform explicit opt-in consent & category preferences
create table if not exists public.whatsapp_notification_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  opted_in boolean not null default false,
  recipient_phone_e164 text,
  enabled_categories jsonb not null default '[]'::jsonb,
  consent_text text,
  consent_recorded_at timestamptz,
  unsubscribed_at timestamptz,
  template_overrides jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_notification_preferences enable row level security;

create policy "Users select own whatsapp_notification_preferences"
  on public.whatsapp_notification_preferences for select to authenticated
  using (auth.uid() = user_id);
create policy "Users insert own whatsapp_notification_preferences"
  on public.whatsapp_notification_preferences for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users update own whatsapp_notification_preferences"
  on public.whatsapp_notification_preferences for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "Users delete own whatsapp_notification_preferences"
  on public.whatsapp_notification_preferences for delete to authenticated
  using (auth.uid() = user_id);

-- 5. WhatsApp delivery audit logs (honestly records UNCONFIGURED / BLOCKED_NO_CONSENT / FAILED / SENT)
create table if not exists public.whatsapp_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  opportunity_id uuid references public.opportunity_records(id) on delete set null,
  category text not null check (category in (
    'NEW_OPPORTUNITY',
    'VALUATION_ALERT',
    'QUARTERLY_RESULT_CHANGE',
    'CORPORATE_RISK',
    'THESIS_CHANGE'
  )),
  template_name text not null,
  recipient_masked text,
  status text not null check (status in ('UNCONFIGURED', 'BLOCKED_NO_CONSENT', 'FAILED', 'SENT')),
  provider_message_id text,
  error_message text,
  attempted_at timestamptz not null default now()
);

create index if not exists idx_whatsapp_delivery_logs_user_time
  on public.whatsapp_delivery_logs (user_id, attempted_at desc);

alter table public.whatsapp_delivery_logs enable row level security;

create policy "Users select own whatsapp_delivery_logs"
  on public.whatsapp_delivery_logs for select to authenticated
  using (auth.uid() = user_id);
create policy "Users insert own whatsapp_delivery_logs"
  on public.whatsapp_delivery_logs for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users update own whatsapp_delivery_logs"
  on public.whatsapp_delivery_logs for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "Users delete own whatsapp_delivery_logs"
  on public.whatsapp_delivery_logs for delete to authenticated
  using (auth.uid() = user_id);

-- 6. Updated-at triggers reusing existing public.set_updated_at()
drop trigger if exists trg_opportunity_desk_settings_updated_at on public.opportunity_desk_settings;
create trigger trg_opportunity_desk_settings_updated_at
  before update on public.opportunity_desk_settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_opportunity_records_updated_at on public.opportunity_records;
create trigger trg_opportunity_records_updated_at
  before update on public.opportunity_records
  for each row execute function public.set_updated_at();

drop trigger if exists trg_whatsapp_notification_preferences_updated_at on public.whatsapp_notification_preferences;
create trigger trg_whatsapp_notification_preferences_updated_at
  before update on public.whatsapp_notification_preferences
  for each row execute function public.set_updated_at();

-- 7. Defense-in-depth: ensure anon role has zero access to public tables
revoke all on all tables in schema public from anon;
