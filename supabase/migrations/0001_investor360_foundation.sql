-- INVESTOR360 — Foundation Database Schema (PostgreSQL / Supabase)
-- Private institutional equity research workspace for NSE & BSE long-term investors.
-- Enforces strict user-level RLS isolation (auth.uid() = user_id) on all user-authored tables
-- and read-only authenticated access on canonical NSE/BSE reference tables.
-- No public registration or subscription tables by design.

create extension if not exists "pgcrypto";

-- 1. Core Security Master (NSE & BSE Listed Instruments — Canonical Reference)
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  isin text not null unique,
  nse_symbol text unique,
  bse_scrip_code text unique,
  company_name text not null,
  sector text not null,
  industry text not null,
  primary_exchange text not null check (primary_exchange in ('NSE', 'BSE')),
  market_cap_category text check (market_cap_category in ('Large Cap', 'Mid Cap', 'Small Cap', 'Micro Cap')),
  fiscal_year_end_month smallint not null default 3 check (fiscal_year_end_month between 1 and 12),
  is_tracked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_at_least_one_ticker check (nse_symbol is not null or bse_scrip_code is not null)
);

-- 2. Historical & TTM Financial Statements (INR Crores — Canonical Ind AS Reference)
create table if not exists public.financial_statements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  fiscal_year text not null, -- e.g. 'FY2025'
  period_type text not null check (period_type in ('ANNUAL', 'Q1', 'Q2', 'Q3', 'Q4', 'TTM')),
  accounting_basis text not null check (accounting_basis in ('CONSOLIDATED', 'STANDALONE')),
  revenue_cr numeric(18, 2),
  ebitda_cr numeric(18, 2),
  ebit_cr numeric(18, 2),
  pat_cr numeric(18, 2),
  cfo_cr numeric(18, 2),
  capex_cr numeric(18, 2),
  free_cash_flow_cr numeric(18, 2),
  total_debt_cr numeric(18, 2),
  cash_and_equivalents_cr numeric(18, 2),
  shareholders_equity_cr numeric(18, 2),
  roce_pct numeric(8, 2),
  roe_pct numeric(8, 2),
  source_filing_ref text,
  created_at timestamptz not null default now(),
  unique (company_id, fiscal_year, period_type, accounting_basis)
);

-- 3. Saved Screener Definitions (User-Isolated)
create table if not exists public.screener_queries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  description text,
  exchange_scope text not null default 'ALL' check (exchange_scope in ('ALL', 'NSE', 'BSE')),
  filter_criteria jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Company Research Notes & Thesis Dossiers (User-Isolated)
create table if not exists public.research_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  title text not null,
  moat_assessment text,
  governance_notes text,
  thesis_body text not null,
  conviction_horizon_years smallint not null default 5,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Intrinsic Valuation Models (DCF / Owner Earnings / Multiples — User-Isolated)
create table if not exists public.valuation_models (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  model_name text not null,
  methodology text not null check (methodology in ('DCF', 'REVERSE_DCF', 'OWNER_EARNINGS', 'SOTP')),
  wacc_pct numeric(6, 2) not null,
  terminal_growth_pct numeric(6, 2) not null,
  margin_of_safety_pct numeric(6, 2) not null default 25.00,
  assumptions jsonb not null default '{}'::jsonb,
  intrinsic_value_per_share_inr numeric(14, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Fundamental Investment Scoring Matrix (User-Isolated)
create table if not exists public.investment_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  business_quality_score numeric(5, 2) check (business_quality_score between 0 and 100),
  capital_allocation_score numeric(5, 2) check (capital_allocation_score between 0 and 100),
  balance_sheet_score numeric(5, 2) check (balance_sheet_score between 0 and 100),
  governance_score numeric(5, 2) check (governance_score between 0 and 100),
  valuation_comfort_score numeric(5, 2) check (valuation_comfort_score between 0 and 100),
  composite_score numeric(5, 2) check (composite_score between 0 and 100),
  rubric_notes jsonb not null default '{}'::jsonb,
  scored_at timestamptz not null default now()
);

-- 7. Long-Term Portfolio Holdings & Ledger (User-Isolated)
create table if not exists public.portfolio_holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  account_label text not null default 'Core Long-Term',
  quantity numeric(16, 4) not null check (quantity >= 0),
  average_cost_inr numeric(14, 2) not null check (average_cost_inr >= 0),
  target_allocation_pct numeric(5, 2),
  first_acquired_on date,
  notes text,
  updated_at timestamptz not null default now()
);

-- 8. Corporate Announcements & Monitoring Events (NSE/BSE Filings — Canonical Reference)
create table if not exists public.corporate_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  exchange text not null check (exchange in ('NSE', 'BSE')),
  event_type text not null check (event_type in ('EARNINGS', 'DIVIDEND', 'AGM_EGM', 'INSIDER_TRADE', 'PLEDGE_CHANGE', 'REGULATORY_FILING', 'CONCALL')),
  headline text not null,
  event_date date not null,
  filing_url text,
  materiality text not null default 'NORMAL' check (materiality in ('HIGH', 'NORMAL', 'LOW')),
  reviewed boolean not null default false,
  created_at timestamptz not null default now()
);

-- 9. AI-Synthesized Research Reports (Gemini API Outputs — User-Isolated)
create table if not exists public.ai_research_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  model_used text not null,
  prompt_context text not null,
  report_markdown text not null,
  structured_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Performance indexes for RLS user-isolation checks and foreign key joins
create index if not exists idx_financial_statements_company_id on public.financial_statements(company_id);
create index if not exists idx_screener_queries_user_id on public.screener_queries(user_id);
create index if not exists idx_research_notes_user_id on public.research_notes(user_id);
create index if not exists idx_research_notes_company_id on public.research_notes(company_id);
create index if not exists idx_valuation_models_user_id on public.valuation_models(user_id);
create index if not exists idx_valuation_models_company_id on public.valuation_models(company_id);
create index if not exists idx_investment_scores_user_id on public.investment_scores(user_id);
create index if not exists idx_investment_scores_company_id on public.investment_scores(company_id);
create index if not exists idx_portfolio_holdings_user_id on public.portfolio_holdings(user_id);
create index if not exists idx_portfolio_holdings_company_id on public.portfolio_holdings(company_id);
create index if not exists idx_corporate_events_company_id on public.corporate_events(company_id);
create index if not exists idx_ai_research_reports_user_id on public.ai_research_reports(user_id);
create index if not exists idx_ai_research_reports_company_id on public.ai_research_reports(company_id);

-- Enable Row-Level Security across all tables
alter table public.companies enable row level security;
alter table public.financial_statements enable row level security;
alter table public.screener_queries enable row level security;
alter table public.research_notes enable row level security;
alter table public.valuation_models enable row level security;
alter table public.investment_scores enable row level security;
alter table public.portfolio_holdings enable row level security;
alter table public.corporate_events enable row level security;
alter table public.ai_research_reports enable row level security;

-- Canonical reference tables: authenticated read-only; mutations reserved for authorized service_role ingestion
create policy "Authenticated read on companies"
  on public.companies for select to authenticated
  using (auth.uid() is not null);

create policy "Authenticated read on financial_statements"
  on public.financial_statements for select to authenticated
  using (auth.uid() is not null);

create policy "Authenticated read on corporate_events"
  on public.corporate_events for select to authenticated
  using (auth.uid() is not null);

-- User-isolated private workspace tables: strict ownership enforcement (auth.uid() = user_id)
create policy "User select own screener_queries"
  on public.screener_queries for select to authenticated
  using (auth.uid() = user_id);
create policy "User insert own screener_queries"
  on public.screener_queries for insert to authenticated
  with check (auth.uid() = user_id);
create policy "User update own screener_queries"
  on public.screener_queries for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "User delete own screener_queries"
  on public.screener_queries for delete to authenticated
  using (auth.uid() = user_id);

create policy "User select own research_notes"
  on public.research_notes for select to authenticated
  using (auth.uid() = user_id);
create policy "User insert own research_notes"
  on public.research_notes for insert to authenticated
  with check (auth.uid() = user_id);
create policy "User update own research_notes"
  on public.research_notes for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "User delete own research_notes"
  on public.research_notes for delete to authenticated
  using (auth.uid() = user_id);

create policy "User select own valuation_models"
  on public.valuation_models for select to authenticated
  using (auth.uid() = user_id);
create policy "User insert own valuation_models"
  on public.valuation_models for insert to authenticated
  with check (auth.uid() = user_id);
create policy "User update own valuation_models"
  on public.valuation_models for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "User delete own valuation_models"
  on public.valuation_models for delete to authenticated
  using (auth.uid() = user_id);

create policy "User select own investment_scores"
  on public.investment_scores for select to authenticated
  using (auth.uid() = user_id);
create policy "User insert own investment_scores"
  on public.investment_scores for insert to authenticated
  with check (auth.uid() = user_id);
create policy "User update own investment_scores"
  on public.investment_scores for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "User delete own investment_scores"
  on public.investment_scores for delete to authenticated
  using (auth.uid() = user_id);

create policy "User select own portfolio_holdings"
  on public.portfolio_holdings for select to authenticated
  using (auth.uid() = user_id);
create policy "User insert own portfolio_holdings"
  on public.portfolio_holdings for insert to authenticated
  with check (auth.uid() = user_id);
create policy "User update own portfolio_holdings"
  on public.portfolio_holdings for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "User delete own portfolio_holdings"
  on public.portfolio_holdings for delete to authenticated
  using (auth.uid() = user_id);

create policy "User select own ai_research_reports"
  on public.ai_research_reports for select to authenticated
  using (auth.uid() = user_id);
create policy "User insert own ai_research_reports"
  on public.ai_research_reports for insert to authenticated
  with check (auth.uid() = user_id);
create policy "User update own ai_research_reports"
  on public.ai_research_reports for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "User delete own ai_research_reports"
  on public.ai_research_reports for delete to authenticated
  using (auth.uid() = user_id);
