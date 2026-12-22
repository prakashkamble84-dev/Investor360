-- INVESTOR360 — Phase 9 & Phase 10 Migration
-- Adds Corporate Monitoring metadata, deduplication hash, user-isolated watchlists,
-- read-state tracking, alert preferences, feed health logs, and Phase 10 report columns.
-- Preserves all 0001-0005 tables and strict user_id RLS enforcement.

alter table public.corporate_events
  add column if not exists event_category text not null default 'REGULATORY_FILING'
    check (
      event_category in (
        'QUARTERLY_ANNUAL_RESULTS',
        'SHAREHOLDING_PATTERN',
        'PROMOTER_PLEDGING',
        'INSIDER_TRANSACTION',
        'BULK_BLOCK_DEAL',
        'DIVIDEND',
        'SPLIT_BONUS',
        'MERGER_ACQUISITION',
        'FUNDRAISING_DEBT',
        'AUDITOR_GOVERNANCE',
        'LITIGATION_REGULATORY',
        'MANAGEMENT_CHANGE',
        'REGULATORY_FILING'
      )
    ),
  add column if not exists importance text not null default 'MEDIUM'
    check (importance in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  add column if not exists source_name text not null default 'Exchange Filing',
  add column if not exists published_at timestamptz not null default now(),
  add column if not exists dedup_hash text,
  add column if not exists official_summary text,
  add column if not exists ai_summary text,
  add column if not exists ai_model text,
  add column if not exists ai_generated_at timestamptz;

create unique index if not exists idx_corporate_events_dedup_hash
  on public.corporate_events(company_id, dedup_hash)
  where dedup_hash is not null;

create index if not exists idx_corporate_events_published_at
  on public.corporate_events(published_at desc);

alter table public.ai_research_reports
  add column if not exists report_title text,
  add column if not exists accounting_basis text not null default 'CONSOLIDATED'
    check (accounting_basis in ('CONSOLIDATED', 'STANDALONE')),
  add column if not exists data_as_of text,
  add column if not exists completeness_status text not null default 'PARTIAL'
    check (completeness_status in ('COMPLETE', 'PARTIAL', 'LIMITED'));

-- User-isolated Watchlist Companies for Corporate Monitoring & Alerts
create table if not exists public.watchlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, company_id)
);

-- User-isolated Corporate Alert Preferences
create table if not exists public.corporate_alert_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  monitor_portfolio_holdings boolean not null default true,
  monitor_watchlist boolean not null default true,
  min_importance text not null default 'MEDIUM'
    check (min_importance in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  enabled_categories text[] not null default array[
    'QUARTERLY_ANNUAL_RESULTS',
    'SHAREHOLDING_PATTERN',
    'PROMOTER_PLEDGING',
    'INSIDER_TRANSACTION',
    'BULK_BLOCK_DEAL',
    'DIVIDEND',
    'SPLIT_BONUS',
    'MERGER_ACQUISITION',
    'FUNDRAISING_DEBT',
    'AUDITOR_GOVERNANCE',
    'LITIGATION_REGULATORY',
    'MANAGEMENT_CHANGE'
  ]::text[],
  notify_only_material_changes boolean not null default true,
  scan_interval_minutes integer not null default 60 check (scan_interval_minutes between 15 and 1440),
  updated_at timestamptz not null default now()
);

-- User-isolated Read / Unread state for Corporate Events
create table if not exists public.corporate_alert_reads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_id uuid not null references public.corporate_events(id) on delete cascade,
  is_read boolean not null default true,
  read_at timestamptz not null default now(),
  unique (user_id, event_id)
);

-- Scheduled Backend Feed Monitor Run Logs (canonical audit trail)
create table if not exists public.monitoring_feed_runs (
  id uuid primary key default gen_random_uuid(),
  feed_name text not null,
  exchange text not null check (exchange in ('NSE', 'BSE', 'ALL')),
  status text not null check (status in ('OK', 'DELAYED', 'FAILED', 'UNCONFIGURED')),
  checked_at timestamptz not null default now(),
  new_events_count integer not null default 0 check (new_events_count >= 0),
  duplicates_skipped integer not null default 0 check (duplicates_skipped >= 0),
  error_message text
);

create index if not exists idx_watchlist_items_user_id on public.watchlist_items(user_id);
create index if not exists idx_corporate_alert_reads_user_id on public.corporate_alert_reads(user_id);
create index if not exists idx_monitoring_feed_runs_checked_at on public.monitoring_feed_runs(checked_at desc);

alter table public.watchlist_items enable row level security;
alter table public.corporate_alert_preferences enable row level security;
alter table public.corporate_alert_reads enable row level security;
alter table public.monitoring_feed_runs enable row level security;

-- Authenticated read on feed run logs; service_role manages writes
create policy "Authenticated read on monitoring_feed_runs"
  on public.monitoring_feed_runs for select to authenticated
  using (auth.uid() is not null);

-- Strict per-operation RLS on user-owned tables
create policy "User select own watchlist_items"
  on public.watchlist_items for select to authenticated
  using (auth.uid() = user_id);
create policy "User insert own watchlist_items"
  on public.watchlist_items for insert to authenticated
  with check (auth.uid() = user_id);
create policy "User update own watchlist_items"
  on public.watchlist_items for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "User delete own watchlist_items"
  on public.watchlist_items for delete to authenticated
  using (auth.uid() = user_id);

create policy "User select own corporate_alert_preferences"
  on public.corporate_alert_preferences for select to authenticated
  using (auth.uid() = user_id);
create policy "User insert own corporate_alert_preferences"
  on public.corporate_alert_preferences for insert to authenticated
  with check (auth.uid() = user_id);
create policy "User update own corporate_alert_preferences"
  on public.corporate_alert_preferences for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "User delete own corporate_alert_preferences"
  on public.corporate_alert_preferences for delete to authenticated
  using (auth.uid() = user_id);

create policy "User select own corporate_alert_reads"
  on public.corporate_alert_reads for select to authenticated
  using (auth.uid() = user_id);
create policy "User insert own corporate_alert_reads"
  on public.corporate_alert_reads for insert to authenticated
  with check (auth.uid() = user_id);
create policy "User update own corporate_alert_reads"
  on public.corporate_alert_reads for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "User delete own corporate_alert_reads"
  on public.corporate_alert_reads for delete to authenticated
  using (auth.uid() = user_id);
