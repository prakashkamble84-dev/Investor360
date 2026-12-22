-- INVESTOR360 — Phase 5 Business Quality & Management Assessment
-- Stores canonical filing-backed qualitative evidence (authenticated read-only)
-- and strictly user-isolated business/management quality assessments & AI interpretations.

create table if not exists public.company_research_evidence (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  criterion_key text not null check (
    criterion_key in (
      'competitive_moat',
      'industry_position',
      'pricing_power',
      'revenue_scalability',
      'capital_allocation',
      'promoter_holding_pledging',
      'management_credibility',
      'related_party_transactions',
      'auditor_integrity',
      'governance_controversies',
      'subsidiary_risks',
      'industry_disruption'
    )
  ),
  fact_summary text not null,
  source_name text not null,
  source_date date not null,
  source_url text,
  confidence_level text not null check (confidence_level in ('HIGH', 'MEDIUM', 'LOW')),
  is_governance_red_flag boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_company_research_evidence_company_id
  on public.company_research_evidence(company_id);

create index if not exists idx_company_research_evidence_criterion
  on public.company_research_evidence(company_id, criterion_key);

alter table public.company_research_evidence enable row level security;

create policy "Authenticated read on company_research_evidence"
  on public.company_research_evidence for select to authenticated
  using (auth.uid() is not null);

create table if not exists public.business_quality_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  criterion_assessments jsonb not null default '{}'::jsonb,
  business_quality_score numeric(5, 2) check (
    business_quality_score is null or (business_quality_score >= 0 and business_quality_score <= 100)
  ),
  management_quality_score numeric(5, 2) check (
    management_quality_score is null or (management_quality_score >= 0 and management_quality_score <= 100)
  ),
  governance_penalty_points numeric(5, 2) not null default 0 check (governance_penalty_points >= 0),
  strengths jsonb not null default '[]'::jsonb,
  weaknesses jsonb not null default '[]'::jsonb,
  growth_drivers jsonb not null default '[]'::jsonb,
  key_risks jsonb not null default '[]'::jsonb,
  governance_red_flags jsonb not null default '[]'::jsonb,
  ai_interpretation jsonb,
  assessed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, company_id)
);

create index if not exists idx_business_quality_assessments_user_company
  on public.business_quality_assessments(user_id, company_id);

alter table public.business_quality_assessments enable row level security;

create policy "Users select own business_quality_assessments"
  on public.business_quality_assessments for select to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own business_quality_assessments"
  on public.business_quality_assessments for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users update own business_quality_assessments"
  on public.business_quality_assessments for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete own business_quality_assessments"
  on public.business_quality_assessments for delete to authenticated
  using (auth.uid() = user_id);
