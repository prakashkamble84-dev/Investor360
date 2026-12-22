-- INVESTOR360 — Phase 3 Stock Screener Market & Growth Metrics Extension
-- Adds canonical equity market snapshots separated by data freshness tier (LIVE, DELAYED, HISTORICAL, UNAVAILABLE)
-- alongside source attribution and timestamps. Enforces authenticated read-only RLS.

create table if not exists public.equity_market_snapshots (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null unique references public.companies(id) on delete cascade,
  last_price_inr numeric(14, 2),
  market_cap_cr numeric(18, 2),
  pe_ratio numeric(10, 2),
  pb_ratio numeric(10, 2),
  revenue_growth_yoy_pct numeric(8, 2),
  profit_growth_yoy_pct numeric(8, 2),
  price_data_tier text not null default 'UNAVAILABLE' check (
    price_data_tier in ('LIVE', 'DELAYED', 'HISTORICAL', 'UNAVAILABLE')
  ),
  market_data_source text,
  market_data_updated_at timestamptz,
  fundamental_data_source text,
  fundamental_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_equity_market_snapshots_company_id
  on public.equity_market_snapshots(company_id);

alter table public.equity_market_snapshots enable row level security;

create policy "Authenticated read on equity_market_snapshots"
  on public.equity_market_snapshots for select to authenticated
  using (auth.uid() is not null);
