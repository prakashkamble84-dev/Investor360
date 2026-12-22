-- INVESTOR360 Migration 0011: Institutional Backtesting & Performance Validation Engine
-- Additive migration only. Preserves migrations 0001-0010 and all existing tables/data.
-- DO NOT auto-deploy from application code; apply explicitly in Supabase SQL editor / CLI.

-- 1. Canonical read-only historical universe membership (listing/delisting dates for survivorship-bias-free backtests)
create table if not exists public.historical_universe_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  index_code text not null default 'NSE_BSE_BROAD',
  listing_date date not null,
  delisted_date date,
  delisting_recovery_price_inr numeric(14,2) check (
    delisting_recovery_price_inr is null or delisting_recovery_price_inr >= 0
  ),
  source_name text not null,
  verified_at timestamptz not null default timezone('utc', now()),
  unique (company_id, index_code, listing_date)
);

create index if not exists idx_historical_universe_dates
  on public.historical_universe_members (index_code, listing_date, delisted_date);

alter table public.historical_universe_members enable row level security;

create policy "Authenticated read on historical_universe_members"
  on public.historical_universe_members for select to authenticated
  using (auth.uid() is not null);

-- 2. Owner-scoped persisted backtest runs (STRICTLY separated from paper & live published ledgers)
create table if not exists public.backtest_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_category text not null,
  data_mode text not null check (data_mode in ('live', 'demo')),
  data_status text not null check (data_status in ('VERIFIED_HISTORY', 'DEMO_SAMPLE', 'INSUFFICIENT_DATA')),
  config_json jsonb not null,
  metrics_json jsonb not null,
  validation_flags_json jsonb not null default '[]'::jsonb,
  result_payload jsonb not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_backtest_runs_user_strategy
  on public.backtest_runs (user_id, strategy_category, created_at desc);

alter table public.backtest_runs enable row level security;

create policy "Owner select on backtest_runs"
  on public.backtest_runs for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert on backtest_runs"
  on public.backtest_runs for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update on backtest_runs"
  on public.backtest_runs for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete on backtest_runs"
  on public.backtest_runs for delete to authenticated
  using (auth.uid() = user_id);

-- 3. Owner approval & activation gate per strategy category
create table if not exists public.strategy_validation_approvals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_category text not null,
  status text not null check (
    status in ('DRAFT', 'UNDER_VALIDATION', 'FLAGGED', 'PENDING_OWNER_APPROVAL', 'APPROVED_ACTIVE', 'REJECTED')
  ),
  last_backtest_run_id uuid references public.backtest_runs(id) on delete set null,
  has_critical_flags boolean not null default false,
  override_accepted boolean not null default false,
  rationale text not null,
  approved_by_email text,
  approved_at timestamptz,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, strategy_category)
);

alter table public.strategy_validation_approvals enable row level security;

create policy "Owner select on strategy_validation_approvals"
  on public.strategy_validation_approvals for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert on strategy_validation_approvals"
  on public.strategy_validation_approvals for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update on strategy_validation_approvals"
  on public.strategy_validation_approvals for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete on strategy_validation_approvals"
  on public.strategy_validation_approvals for delete to authenticated
  using (auth.uid() = user_id);

-- 4. Paper Portfolio positions (explicitly isolated simulated forward track)
create table if not exists public.paper_portfolio_positions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_category text not null,
  symbol text not null,
  company_name text not null,
  entry_date date not null,
  entry_price_inr numeric(14,2) not null check (entry_price_inr > 0),
  quantity numeric(16,4) not null check (quantity > 0),
  stop_loss_inr numeric(14,2),
  target_price_inr numeric(14,2),
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  exit_date date,
  exit_price_inr numeric(14,2),
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.paper_portfolio_positions enable row level security;

create policy "Owner select on paper_portfolio_positions"
  on public.paper_portfolio_positions for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert on paper_portfolio_positions"
  on public.paper_portfolio_positions for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update on paper_portfolio_positions"
  on public.paper_portfolio_positions for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete on paper_portfolio_positions"
  on public.paper_portfolio_positions for delete to authenticated
  using (auth.uid() = user_id);

-- 5. Immutable published investment ideas ledger (original research/entry price cannot be deleted)
create table if not exists public.published_idea_immutable_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  opportunity_id text not null,
  symbol text not null,
  company_name text not null,
  strategy_category text not null,
  original_published_at timestamptz not null,
  original_entry_price_inr numeric(14,2) not null check (original_entry_price_inr > 0),
  original_research_rationale text not null,
  benchmark_symbol text not null,
  immutable_hash text not null,
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, opportunity_id)
);

create or replace function public.prevent_immutable_ledger_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Published idea ledger records are immutable and cannot be altered or deleted.';
end;
$$;

drop trigger if exists trg_prevent_immutable_ledger_delete on public.published_idea_immutable_ledger;
create trigger trg_prevent_immutable_ledger_delete
  before delete on public.published_idea_immutable_ledger
  for each row execute function public.prevent_immutable_ledger_mutation();

drop trigger if exists trg_prevent_immutable_ledger_update on public.published_idea_immutable_ledger;
create trigger trg_prevent_immutable_ledger_update
  before update on public.published_idea_immutable_ledger
  for each row execute function public.prevent_immutable_ledger_mutation();

alter table public.published_idea_immutable_ledger enable row level security;

create policy "Owner select on published_idea_immutable_ledger"
  on public.published_idea_immutable_ledger for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert on published_idea_immutable_ledger"
  on public.published_idea_immutable_ledger for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update on published_idea_immutable_ledger"
  on public.published_idea_immutable_ledger for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete on published_idea_immutable_ledger"
  on public.published_idea_immutable_ledger for delete to authenticated
  using (auth.uid() = user_id);

-- 6. Append-only thesis change revisions linked to immutable published ideas
create table if not exists public.published_idea_thesis_revisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  opportunity_id text not null,
  previous_status text,
  new_status text not null,
  revision_note text not null,
  recorded_by_email text,
  recorded_at timestamptz not null default timezone('utc', now())
);

alter table public.published_idea_thesis_revisions enable row level security;

create policy "Owner select on published_idea_thesis_revisions"
  on public.published_idea_thesis_revisions for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert on published_idea_thesis_revisions"
  on public.published_idea_thesis_revisions for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update on published_idea_thesis_revisions"
  on public.published_idea_thesis_revisions for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete on published_idea_thesis_revisions"
  on public.published_idea_thesis_revisions for delete to authenticated
  using (auth.uid() = user_id);

-- Defense-in-depth: deny anonymous access across all public tables
revoke all on all tables in schema public from anon;
