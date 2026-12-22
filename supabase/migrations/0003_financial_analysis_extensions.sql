-- INVESTOR360 — Phase 4 Company Financial Analysis Extensions
-- Adds per-share earnings, working capital, share count (dilution tracking), and reporting period
-- columns to financial_statements, plus canonical shareholding_patterns (including promoter pledging).
-- Enforces authenticated read-only RLS consistent with foundation canonical reference tables.

alter table public.financial_statements
  add column if not exists eps_inr numeric(12, 2),
  add column if not exists working_capital_cr numeric(18, 2),
  add column if not exists shares_outstanding_cr numeric(14, 4),
  add column if not exists reporting_period_end date,
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.shareholding_patterns (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  quarter_label text not null, -- e.g. 'Q2 FY2026'
  quarter_end_date date not null,
  promoter_pct numeric(6, 2),
  promoter_pledged_pct numeric(6, 2), -- % of promoter holding pledged/encumbered
  fii_pct numeric(6, 2),
  dii_pct numeric(6, 2),
  public_pct numeric(6, 2),
  total_shares_cr numeric(14, 4),
  source_filing_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, quarter_label)
);

create index if not exists idx_shareholding_patterns_company_id
  on public.shareholding_patterns(company_id);

create index if not exists idx_shareholding_patterns_quarter_end
  on public.shareholding_patterns(company_id, quarter_end_date desc);

alter table public.shareholding_patterns enable row level security;

create policy "Authenticated read on shareholding_patterns"
  on public.shareholding_patterns for select to authenticated
  using (auth.uid() is not null);
