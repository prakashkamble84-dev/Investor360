-- INVESTOR360 — Multi-User Platform RBAC, Compliance, Workflow & Immutable Audit Migration
-- Purely additive migration (DO NOT DEPLOY AUTOMATICALLY).
-- Preserves all existing 0001-0012 tables, records, and workspace_owner_lock.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 1. User Profiles & Role-Based Access Control (4 institutional roles)
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null,
  role text not null default 'INVESTOR' check (
    role in ('SUPER_ADMIN', 'RESEARCH_ANALYST', 'COMPLIANCE_REVIEWER', 'INVESTOR')
  ),
  account_status text not null default 'PENDING_VERIFICATION' check (
    account_status in ('ACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION', 'DELETION_REQUESTED')
  ),
  email_verified boolean not null default false,
  mfa_enabled boolean not null default false,
  mfa_enforced boolean not null default false,
  migrated_from_owner_lock boolean not null default false,
  data_retention_days integer not null default 2555 check (data_retention_days between 30 and 3650),
  last_login_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_user_profiles_role on public.user_profiles(role);

-- Safe, idempotent migration of the existing single workspace owner to SUPER_ADMIN
insert into public.user_profiles (
  id,
  email,
  display_name,
  role,
  account_status,
  email_verified,
  mfa_enabled,
  mfa_enforced,
  migrated_from_owner_lock
)
select
  wol.owner_user_id,
  wol.owner_email,
  split_part(wol.owner_email, '@', 1),
  'SUPER_ADMIN',
  'ACTIVE',
  true,
  false,
  true,
  true
from public.workspace_owner_lock wol
where wol.id = true
on conflict (id) do nothing;

-- Security definer helper for RLS role checks without recursive table scans
create or replace function public.has_platform_role(allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_profiles up
    where up.id = auth.uid()
      and up.account_status = 'ACTIVE'
      and up.role = any(allowed_roles)
  );
$$;

alter table public.user_profiles enable row level security;

create policy "Users select own profile or admins read all"
  on public.user_profiles for select to authenticated
  using (auth.uid() = id or public.has_platform_role(array['SUPER_ADMIN', 'COMPLIANCE_REVIEWER']));

create policy "Super Admin inserts user_profiles"
  on public.user_profiles for insert to authenticated
  with check (public.has_platform_role(array['SUPER_ADMIN']));

create policy "Users update own profile or Super Admin updates roles"
  on public.user_profiles for update to authenticated
  using (auth.uid() = id or public.has_platform_role(array['SUPER_ADMIN']))
  with check (
    (auth.uid() = id and role = (select up.role from public.user_profiles up where up.id = auth.uid()))
    or public.has_platform_role(array['SUPER_ADMIN'])
  );

create policy "Super Admin deletes user_profiles"
  on public.user_profiles for delete to authenticated
  using (public.has_platform_role(array['SUPER_ADMIN']));

drop trigger if exists set_user_profiles_updated_at on public.user_profiles;
create trigger set_user_profiles_updated_at
  before update on public.user_profiles
  for each row execute function public.set_updated_at();

-- 2. Platform Governance Settings (regulated services disabled by default)
create table if not exists public.platform_governance_settings (
  id boolean primary key default true check (id = true),
  public_registration_enabled boolean not null default false,
  personalised_advice_enabled boolean not null default false,
  paid_services_enabled boolean not null default false,
  live_automated_alerts_enabled boolean not null default false,
  enforce_admin_mfa boolean not null default true,
  emergency_lockdown boolean not null default false,
  publication_freeze boolean not null default false,
  retention_policy_days integer not null default 2555 check (retention_policy_days between 30 and 3650),
  sebi_ra_registration_number text,
  sebi_ia_registration_number text,
  sebi_compliance_status text not null default 'PENDING_LEGAL_AND_REGULATORY_APPROVAL' check (
    sebi_compliance_status in ('PENDING_LEGAL_AND_REGULATORY_APPROVAL', 'LEGAL_COUNSEL_REVIEW', 'APPROVED_BY_COUNSEL')
  ),
  legal_approval_reference text,
  updated_by_user_id uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default timezone('utc', now())
);

insert into public.platform_governance_settings (id)
values (true)
on conflict (id) do nothing;

alter table public.platform_governance_settings enable row level security;

create policy "Authenticated read platform_governance_settings"
  on public.platform_governance_settings for select to authenticated
  using (auth.uid() is not null);

create policy "Super Admin update platform_governance_settings"
  on public.platform_governance_settings for update to authenticated
  using (public.has_platform_role(array['SUPER_ADMIN']))
  with check (public.has_platform_role(array['SUPER_ADMIN']));

-- 3. Research Publications Workflow Table
create table if not exists public.research_publications (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  company_name text not null,
  title text not null,
  summary text not null,
  classification text not null default 'GENERAL_RESEARCH' check (
    classification in ('GENERAL_RESEARCH', 'PERSONALISED_ADVICE')
  ),
  status text not null default 'DRAFT' check (
    status in ('DRAFT', 'RESEARCH_REVIEW', 'COMPLIANCE_REVIEW', 'APPROVED', 'PUBLISHED', 'UPDATED', 'WITHDRAWN')
  ),
  author_user_id uuid not null references auth.users(id) on delete restrict,
  research_reviewer_user_id uuid references auth.users(id) on delete set null,
  compliance_reviewer_user_id uuid references auth.users(id) on delete set null,
  methodology_disclosure text not null,
  conflict_of_interest_disclosure text not null,
  risk_disclosure text not null,
  registration_disclosure text not null,
  historical_performance_ref text,
  published_at timestamptz,
  withdrawn_reason text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_research_publications_status on public.research_publications(status, updated_at desc);

alter table public.research_publications enable row level security;

create policy "Investors read published; staff read all research_publications"
  on public.research_publications for select to authenticated
  using (
    status in ('PUBLISHED', 'WITHDRAWN')
    or author_user_id = auth.uid()
    or public.has_platform_role(array['SUPER_ADMIN', 'RESEARCH_ANALYST', 'COMPLIANCE_REVIEWER'])
  );

create policy "Analysts and Super Admin insert research_publications"
  on public.research_publications for insert to authenticated
  with check (
    author_user_id = auth.uid()
    and public.has_platform_role(array['SUPER_ADMIN', 'RESEARCH_ANALYST'])
  );

create policy "Authorized staff update research_publications"
  on public.research_publications for update to authenticated
  using (public.has_platform_role(array['SUPER_ADMIN', 'RESEARCH_ANALYST', 'COMPLIANCE_REVIEWER']))
  with check (public.has_platform_role(array['SUPER_ADMIN', 'RESEARCH_ANALYST', 'COMPLIANCE_REVIEWER']));

create policy "Super Admin delete unpublished drafts only"
  on public.research_publications for delete to authenticated
  using (
    status = 'DRAFT'
    and published_at is null
    and public.has_platform_role(array['SUPER_ADMIN'])
  );

drop trigger if exists set_research_publications_updated_at on public.research_publications;
create trigger set_research_publications_updated_at
  before update on public.research_publications
  for each row execute function public.set_updated_at();

-- 4. Append-only Research Publication Revisions
create table if not exists public.research_publication_revisions (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references public.research_publications(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  actor_role text not null,
  note text not null,
  recorded_at timestamptz not null default timezone('utc', now())
);

alter table public.research_publication_revisions enable row level security;

create policy "Staff read research_publication_revisions"
  on public.research_publication_revisions for select to authenticated
  using (public.has_platform_role(array['SUPER_ADMIN', 'RESEARCH_ANALYST', 'COMPLIANCE_REVIEWER']));

create policy "Staff insert research_publication_revisions"
  on public.research_publication_revisions for insert to authenticated
  with check (
    actor_user_id = auth.uid()
    and public.has_platform_role(array['SUPER_ADMIN', 'RESEARCH_ANALYST', 'COMPLIANCE_REVIEWER'])
  );

create or replace function public.prevent_immutable_modification()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Immutable record table cannot be updated or deleted: %', tg_table_name;
end;
$$;

drop trigger if exists trg_immutable_research_revisions on public.research_publication_revisions;
create trigger trg_immutable_research_revisions
  before update or delete on public.research_publication_revisions
  for each row execute function public.prevent_immutable_modification();

-- 5. Versioned Compliance Disclosures
create table if not exists public.compliance_disclosures (
  id uuid primary key default gen_random_uuid(),
  disclosure_type text not null check (
    disclosure_type in ('RESEARCH_METHODOLOGY', 'CONFLICT_OF_INTEREST', 'RISK_DISCLOSURE', 'GENERAL_VS_ADVICE', 'REGISTRATION_STATUS')
  ),
  version text not null,
  title text not null,
  content text not null,
  is_active boolean not null default true,
  effective_from timestamptz not null default timezone('utc', now())
);

alter table public.compliance_disclosures enable row level security;

create policy "Authenticated read compliance_disclosures"
  on public.compliance_disclosures for select to authenticated
  using (auth.uid() is not null);

create policy "Compliance and Super Admin manage compliance_disclosures"
  on public.compliance_disclosures for insert to authenticated
  with check (public.has_platform_role(array['SUPER_ADMIN', 'COMPLIANCE_REVIEWER']));

create policy "Compliance and Super Admin update compliance_disclosures"
  on public.compliance_disclosures for update to authenticated
  using (public.has_platform_role(array['SUPER_ADMIN', 'COMPLIANCE_REVIEWER']))
  with check (public.has_platform_role(array['SUPER_ADMIN', 'COMPLIANCE_REVIEWER']));

-- 6. Investor Grievances (owner-scoped + Compliance/Super Admin management)
create table if not exists public.investor_grievances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  description text not null,
  category text not null check (
    category in ('RESEARCH_ACCURACY', 'DISCLOSURE', 'PRIVACY', 'NOTIFICATION_CONSENT', 'ACCESS', 'OTHER')
  ),
  status text not null default 'OPEN' check (
    status in ('OPEN', 'UNDER_REVIEW', 'ESCALATED', 'RESOLVED', 'CLOSED')
  ),
  sla_due_at timestamptz not null,
  assigned_to_user_id uuid references auth.users(id) on delete set null,
  resolution_note text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.investor_grievances enable row level security;

create policy "Owner or compliance select investor_grievances"
  on public.investor_grievances for select to authenticated
  using (auth.uid() = user_id or public.has_platform_role(array['SUPER_ADMIN', 'COMPLIANCE_REVIEWER']));

create policy "Owner insert investor_grievances"
  on public.investor_grievances for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner or compliance update investor_grievances"
  on public.investor_grievances for update to authenticated
  using (auth.uid() = user_id or public.has_platform_role(array['SUPER_ADMIN', 'COMPLIANCE_REVIEWER']))
  with check (auth.uid() = user_id or public.has_platform_role(array['SUPER_ADMIN', 'COMPLIANCE_REVIEWER']));

create policy "Owner delete own open investor_grievances"
  on public.investor_grievances for delete to authenticated
  using (auth.uid() = user_id and status = 'OPEN');

drop trigger if exists set_investor_grievances_updated_at on public.investor_grievances;
create trigger set_investor_grievances_updated_at
  before update on public.investor_grievances
  for each row execute function public.set_updated_at();

-- 7. User Consent Records (strict owner isolation)
create table if not exists public.user_consent_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  consent_type text not null check (
    consent_type in ('GENERAL_RESEARCH_DISCLAIMER', 'PRIVACY_POLICY', 'DATA_RETENTION', 'WHATSAPP_ALERTS')
  ),
  policy_version text not null,
  granted boolean not null,
  consent_text text not null,
  recorded_at timestamptz not null default timezone('utc', now())
);

alter table public.user_consent_records enable row level security;

create policy "Owner select user_consent_records"
  on public.user_consent_records for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert user_consent_records"
  on public.user_consent_records for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update user_consent_records"
  on public.user_consent_records for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete user_consent_records"
  on public.user_consent_records for delete to authenticated
  using (auth.uid() = user_id);

-- 8. Privacy Data Export & Account Deletion Requests (strict owner isolation)
create table if not exists public.privacy_data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_type text not null check (request_type in ('DATA_EXPORT', 'ACCOUNT_DELETION')),
  status text not null default 'PENDING_REVIEW' check (
    status in ('COMPLETED', 'PENDING_REVIEW', 'REJECTED')
  ),
  confirmation_text text,
  created_at timestamptz not null default timezone('utc', now()),
  processed_at timestamptz
);

alter table public.privacy_data_requests enable row level security;

create policy "Owner select privacy_data_requests"
  on public.privacy_data_requests for select to authenticated
  using (auth.uid() = user_id or public.has_platform_role(array['SUPER_ADMIN']));

create policy "Owner insert privacy_data_requests"
  on public.privacy_data_requests for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update privacy_data_requests"
  on public.privacy_data_requests for update to authenticated
  using (auth.uid() = user_id or public.has_platform_role(array['SUPER_ADMIN']))
  with check (auth.uid() = user_id or public.has_platform_role(array['SUPER_ADMIN']));

create policy "Owner delete privacy_data_requests"
  on public.privacy_data_requests for delete to authenticated
  using (auth.uid() = user_id);

-- 9. User Sessions Audit (strict owner isolation)
create table if not exists public.user_sessions_audit (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_label text not null,
  ip_masked text not null,
  created_at timestamptz not null default timezone('utc', now()),
  last_active_at timestamptz not null default timezone('utc', now()),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

alter table public.user_sessions_audit enable row level security;

create policy "Owner select user_sessions_audit"
  on public.user_sessions_audit for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert user_sessions_audit"
  on public.user_sessions_audit for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update user_sessions_audit"
  on public.user_sessions_audit for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete user_sessions_audit"
  on public.user_sessions_audit for delete to authenticated
  using (auth.uid() = user_id);

-- 10. Immutable Hash-Chained Platform Audit Logs
create table if not exists public.platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  seq bigserial not null unique,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_role text not null,
  action text not null,
  resource_type text not null,
  resource_id text,
  outcome text not null check (outcome in ('ALLOWED', 'DENIED', 'ERROR')),
  summary text not null,
  prev_hash text not null,
  entry_hash text not null,
  recorded_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_platform_audit_logs_seq on public.platform_audit_logs(seq desc);

alter table public.platform_audit_logs enable row level security;

create policy "Admins and Compliance select platform_audit_logs"
  on public.platform_audit_logs for select to authenticated
  using (public.has_platform_role(array['SUPER_ADMIN', 'COMPLIANCE_REVIEWER']));

drop trigger if exists trg_immutable_platform_audit_logs on public.platform_audit_logs;
create trigger trg_immutable_platform_audit_logs
  before update or delete on public.platform_audit_logs
  for each row execute function public.prevent_immutable_modification();

-- Defense-in-depth: revoke anonymous role privileges on all public schema tables
revoke all on all tables in schema public from anon;
