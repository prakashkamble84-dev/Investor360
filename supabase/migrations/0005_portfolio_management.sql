-- INVESTOR360 Phase 8 Migration: Personal Portfolio Management
-- Preserves 0001_investor360_foundation.sql (including portfolio_holdings sync compatibility)
-- Enforces strict user-level isolation via auth.uid() = user_id on every operation.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table if not exists public.portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  description text,
  benchmark_symbol text not null default 'NIFTY 50',
  is_default boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint portfolios_name_length_check check (char_length(trim(name)) between 1 and 80),
  constraint portfolios_unique_user_name unique (user_id, name)
);

create index if not exists idx_portfolios_user_id on public.portfolios (user_id);

alter table public.portfolios enable row level security;

create policy "Users select own portfolios"
  on public.portfolios for select to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own portfolios"
  on public.portfolios for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users update own portfolios"
  on public.portfolios for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete own portfolios"
  on public.portfolios for delete to authenticated
  using (auth.uid() = user_id);

drop trigger if exists set_portfolios_updated_at on public.portfolios;
create trigger set_portfolios_updated_at
  before update on public.portfolios
  for each row execute function public.set_updated_at();

create table if not exists public.portfolio_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  exchange text not null check (exchange in ('NSE', 'BSE')),
  transaction_type text not null check (
    transaction_type in ('BUY', 'SELL', 'DIVIDEND', 'SPLIT', 'BONUS', 'RIGHTS')
  ),
  transaction_date date not null,
  quantity numeric(16,4) check (quantity is null or quantity >= 0),
  price_inr numeric(14,2) check (price_inr is null or price_inr >= 0),
  brokerage_inr numeric(12,2) not null default 0 check (brokerage_inr >= 0),
  taxes_and_charges_inr numeric(12,2) not null default 0 check (taxes_and_charges_inr >= 0),
  gross_amount_inr numeric(18,2) check (gross_amount_inr is null or gross_amount_inr >= 0),
  split_ratio_numerator numeric(10,4) check (split_ratio_numerator is null or split_ratio_numerator > 0),
  split_ratio_denominator numeric(10,4) check (split_ratio_denominator is null or split_ratio_denominator > 0),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_portfolio_tx_user_portfolio_date
  on public.portfolio_transactions (user_id, portfolio_id, transaction_date asc, created_at asc);

create index if not exists idx_portfolio_tx_company
  on public.portfolio_transactions (user_id, company_id);

alter table public.portfolio_transactions enable row level security;

create policy "Users select own portfolio_transactions"
  on public.portfolio_transactions for select to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own portfolio_transactions"
  on public.portfolio_transactions for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.portfolios p
      where p.id = portfolio_id and p.user_id = auth.uid()
    )
  );

create policy "Users update own portfolio_transactions"
  on public.portfolio_transactions for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.portfolios p
      where p.id = portfolio_id and p.user_id = auth.uid()
    )
  );

create policy "Users delete own portfolio_transactions"
  on public.portfolio_transactions for delete to authenticated
  using (auth.uid() = user_id);

drop trigger if exists set_portfolio_transactions_updated_at on public.portfolio_transactions;
create trigger set_portfolio_transactions_updated_at
  before update on public.portfolio_transactions
  for each row execute function public.set_updated_at();
