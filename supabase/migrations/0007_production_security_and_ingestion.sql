-- INVESTOR360 — Production Security, Single-Owner Lock & Verified Data Ingestion Migration
-- Purely additive migration: preserves all existing 0001-0006 tables and user data.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 1. Ensure portfolio_holdings has the composite unique constraint required by portfolio ledger sync
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'uq_portfolio_holdings_user_company_account'
      and conrelid = 'public.portfolio_holdings'::regclass
  ) then
    alter table public.portfolio_holdings
      add constraint uq_portfolio_holdings_user_company_account
      unique (user_id, company_id, account_label);
  end if;
end $$;

-- 2. Add ingestion diagnostics columns to equity_market_snapshots (non-destructive)
alter table public.equity_market_snapshots
  add column if not exists last_ingestion_attempt_at timestamptz,
  add column if not exists last_ingestion_error text;

-- 3. Persistent single-authorized-user lock (allows strictly one workspace owner)
create table if not exists public.workspace_owner_lock (
  id boolean primary key default true check (id = true),
  owner_user_id uuid not null unique references auth.users(id) on delete cascade,
  owner_email text not null unique,
  locked_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.workspace_owner_lock enable row level security;

create policy "Owner select own workspace_owner_lock"
  on public.workspace_owner_lock for select to authenticated
  using (auth.uid() = owner_user_id);

drop trigger if exists set_workspace_owner_lock_updated_at on public.workspace_owner_lock;
create trigger set_workspace_owner_lock_updated_at
  before update on public.workspace_owner_lock
  for each row execute function public.set_updated_at();

-- 4. Verified NSE/BSE Financial-Data Ingestion Runs Audit Log
create table if not exists public.data_ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  job_key text not null,
  feed_type text not null check (
    feed_type in ('MARKET_QUOTES', 'FINANCIAL_STATEMENTS', 'SHAREHOLDING', 'CORPORATE_DISCLOSURES')
  ),
  source_name text not null,
  exchange text not null check (exchange in ('NSE', 'BSE', 'ALL')),
  status text not null check (status in ('OK', 'PARTIAL', 'FAILED', 'UNCONFIGURED')),
  records_attempted integer not null default 0 check (records_attempted >= 0),
  records_updated integer not null default 0 check (records_updated >= 0),
  records_skipped integer not null default 0 check (records_skipped >= 0),
  records_failed integer not null default 0 check (records_failed >= 0),
  error_message text,
  started_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_data_ingestion_runs_started_at
  on public.data_ingestion_runs(started_at desc);

create index if not exists idx_data_ingestion_runs_job_key
  on public.data_ingestion_runs(job_key, started_at desc);

alter table public.data_ingestion_runs enable row level security;

create policy "Authenticated read on data_ingestion_runs"
  on public.data_ingestion_runs for select to authenticated
  using (auth.uid() is not null);

-- 5. Per-Source Freshness & Failure Tracking
create table if not exists public.data_source_freshness (
  source_key text primary key,
  source_name text not null,
  exchange text not null check (exchange in ('NSE', 'BSE', 'ALL')),
  data_domain text not null check (
    data_domain in ('MARKET_QUOTES', 'FINANCIAL_STATEMENTS', 'SHAREHOLDING', 'CORPORATE_DISCLOSURES')
  ),
  freshness_status text not null default 'UNCONFIGURED' check (
    freshness_status in ('FRESH', 'DELAYED', 'STALE', 'FAILED', 'UNAVAILABLE', 'UNCONFIGURED')
  ),
  stale_after_minutes integer not null default 1440 check (stale_after_minutes > 0),
  last_success_at timestamptz,
  last_attempt_at timestamptz,
  last_error text,
  records_fresh integer not null default 0 check (records_fresh >= 0),
  records_unavailable integer not null default 0 check (records_unavailable >= 0),
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.data_source_freshness enable row level security;

create policy "Authenticated read on data_source_freshness"
  on public.data_source_freshness for select to authenticated
  using (auth.uid() is not null);

drop trigger if exists set_data_source_freshness_updated_at on public.data_source_freshness;
create trigger set_data_source_freshness_updated_at
  before update on public.data_source_freshness
  for each row execute function public.set_updated_at();

-- 6. Persistent Scheduled Financial-Data Update Jobs
create table if not exists public.scheduled_jobs (
  job_key text primary key,
  description text not null,
  interval_minutes integer not null default 60 check (interval_minutes between 15 and 1440),
  enabled boolean not null default true,
  last_run_at timestamptz,
  next_run_at timestamptz not null default timezone('utc', now()),
  last_status text not null default 'PENDING' check (
    last_status in ('PENDING', 'RUNNING', 'OK', 'PARTIAL', 'FAILED', 'UNCONFIGURED')
  ),
  last_error text,
  lock_until timestamptz,
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.scheduled_jobs enable row level security;

create policy "Authenticated read on scheduled_jobs"
  on public.scheduled_jobs for select to authenticated
  using (auth.uid() is not null);

drop trigger if exists set_scheduled_jobs_updated_at on public.scheduled_jobs;
create trigger set_scheduled_jobs_updated_at
  before update on public.scheduled_jobs
  for each row execute function public.set_updated_at();

-- 7. Defense-in-depth: revoke anonymous role privileges on all public schema tables
revoke all on all tables in schema public from anon;
