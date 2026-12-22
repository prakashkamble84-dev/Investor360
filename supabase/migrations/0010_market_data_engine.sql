-- INVESTOR360 Migration 0010: Automated Market Data Engine & Data Health Diagnostics
-- Additive migration only. Preserves migrations 0001-0009 and all existing tables/data.
-- DO NOT auto-deploy from application code; apply explicitly in Supabase SQL editor / CLI.

-- 1. Historical daily OHLCV prices (supports 10+ years of verified exchange history)
create table if not exists public.equity_historical_prices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  exchange text not null check (exchange in ('NSE', 'BSE')),
  trade_date date not null,
  open_inr numeric(14,2),
  high_inr numeric(14,2),
  low_inr numeric(14,2),
  close_inr numeric(14,2) not null check (close_inr > 0),
  adjusted_close_inr numeric(14,2),
  volume bigint check (volume is null or volume >= 0),
  source_name text not null,
  published_at timestamptz not null,
  ingested_at timestamptz not null default timezone('utc', now()),
  unique (company_id, exchange, trade_date)
);

create index if not exists idx_equity_historical_prices_lookup
  on public.equity_historical_prices (company_id, trade_date desc);

alter table public.equity_historical_prices enable row level security;

create policy "Authenticated read on equity_historical_prices"
  on public.equity_historical_prices for select to authenticated
  using (auth.uid() is not null);

-- 2. Benchmark index history (e.g. NIFTY 50, SENSEX)
create table if not exists public.benchmark_index_history (
  id uuid primary key default gen_random_uuid(),
  index_symbol text not null,
  exchange text not null check (exchange in ('NSE', 'BSE')),
  trade_date date not null,
  open_level numeric(14,2),
  high_level numeric(14,2),
  low_level numeric(14,2),
  close_level numeric(14,2) not null check (close_level > 0),
  pe_ratio numeric(8,2),
  pb_ratio numeric(8,2),
  dividend_yield_pct numeric(6,2),
  source_name text not null,
  published_at timestamptz not null,
  ingested_at timestamptz not null default timezone('utc', now()),
  unique (index_symbol, exchange, trade_date)
);

create index if not exists idx_benchmark_index_history_lookup
  on public.benchmark_index_history (index_symbol, trade_date desc);

alter table public.benchmark_index_history enable row level security;

create policy "Authenticated read on benchmark_index_history"
  on public.benchmark_index_history for select to authenticated
  using (auth.uid() is not null);

-- 3. Verified dividend history per company
create table if not exists public.dividend_history (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  exchange text not null check (exchange in ('NSE', 'BSE')),
  ex_date date not null,
  record_date date,
  dividend_type text not null check (dividend_type in ('INTERIM', 'FINAL', 'SPECIAL')),
  dividend_per_share_inr numeric(12,4) not null check (dividend_per_share_inr >= 0),
  face_value_inr numeric(10,2),
  source_name text not null,
  published_at timestamptz not null,
  ingested_at timestamptz not null default timezone('utc', now()),
  unique (company_id, exchange, ex_date, dividend_type)
);

alter table public.dividend_history enable row level security;

create policy "Authenticated read on dividend_history"
  on public.dividend_history for select to authenticated
  using (auth.uid() is not null);

-- 4. Verified corporate actions ledger (splits, bonuses, rights, mergers, buybacks)
create table if not exists public.corporate_actions_ledger (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  exchange text not null check (exchange in ('NSE', 'BSE')),
  action_type text not null check (
    action_type in ('SPLIT', 'BONUS', 'RIGHTS', 'MERGER', 'DEMERGER', 'BUYBACK')
  ),
  ex_date date not null,
  ratio_numerator numeric(12,4),
  ratio_denominator numeric(12,4),
  description text not null,
  dedup_hash text not null unique,
  source_name text not null,
  published_at timestamptz not null,
  ingested_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_corporate_actions_ledger_company
  on public.corporate_actions_ledger (company_id, ex_date desc);

alter table public.corporate_actions_ledger enable row level security;

create policy "Authenticated read on corporate_actions_ledger"
  on public.corporate_actions_ledger for select to authenticated
  using (auth.uid() is not null);

-- 5. Provider API usage & estimated cost ledger (never populated with fabricated usage)
create table if not exists public.provider_api_usage_logs (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null,
  data_domain text not null,
  request_count integer not null default 1 check (request_count >= 0),
  error_count integer not null default 0 check (error_count >= 0),
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  estimated_cost_usd numeric(12,6),
  recorded_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_provider_api_usage_logs_recorded
  on public.provider_api_usage_logs (provider_id, recorded_at desc);

alter table public.provider_api_usage_logs enable row level security;

create policy "Authenticated read on provider_api_usage_logs"
  on public.provider_api_usage_logs for select to authenticated
  using (auth.uid() is not null);

-- 6. Data validation & consistency issues log
create table if not exists public.data_validation_issues (
  id uuid primary key default gen_random_uuid(),
  domain text not null,
  entity_key text not null,
  severity text not null check (severity in ('WARNING', 'CRITICAL')),
  rule_code text not null,
  message text not null,
  source_name text not null,
  resolved boolean not null default false,
  detected_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_data_validation_issues_detected
  on public.data_validation_issues (detected_at desc);

alter table public.data_validation_issues enable row level security;

create policy "Authenticated read on data_validation_issues"
  on public.data_validation_issues for select to authenticated
  using (auth.uid() is not null);

-- Defense-in-depth: deny anonymous access across all public tables
revoke all on all tables in schema public from anon;
