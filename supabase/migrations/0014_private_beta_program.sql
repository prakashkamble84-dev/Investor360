-- 0014_private_beta_program.sql
-- Controlled Private Beta Infrastructure (LOCAL MIGRATION — DO NOT AUTO-DEPLOY)
-- Preserves all existing tables, single-owner lock, and RLS guarantees.
-- Public registration, regulated recommendations, personalised advice, and paid services
-- are strictly constrained to FALSE at the schema level until formal legal/launch approval.

create table if not exists public.beta_environment_config (
  id text primary key default 'singleton',
  environment text not null default 'BETA' check (environment in ('PRIVATE', 'BETA', 'PRODUCTION')),
  invite_only_registration_enabled boolean not null default false,
  public_registration_enabled boolean not null default false check (public_registration_enabled = false),
  opportunity_desk_primary boolean not null default true,
  simplified_onboarding_enabled boolean not null default true,
  feedback_widget_enabled boolean not null default true,
  privacy_analytics_enabled boolean not null default true,
  ai_assistant_enabled boolean not null default true,
  market_data_auto_sync_enabled boolean not null default false,
  whatsapp_sandbox_only boolean not null default true,
  regulated_recommendations_enabled boolean not null default false check (regulated_recommendations_enabled = false),
  personalised_advice_enabled boolean not null default false check (personalised_advice_enabled = false),
  paid_services_enabled boolean not null default false check (paid_services_enabled = false),
  registration_suspended boolean not null default false,
  research_publication_suspended boolean not null default false,
  whatsapp_suspended boolean not null default true,
  suspended_strategies jsonb not null default '[]'::jsonb,
  global_maintenance_mode boolean not null default false,
  maintenance_message text not null default 'Scheduled maintenance in progress.',
  max_beta_users integer not null default 25 check (max_beta_users between 1 and 500),
  gemini_daily_calls_limit integer not null default 150 check (gemini_daily_calls_limit >= 0),
  per_user_daily_gemini_calls_limit integer not null default 20 check (per_user_daily_gemini_calls_limit >= 0),
  gemini_monthly_budget_usd numeric(10,2) not null default 25.00 check (gemini_monthly_budget_usd >= 0),
  market_data_daily_calls_limit integer not null default 500 check (market_data_daily_calls_limit >= 0),
  market_data_monthly_budget_usd numeric(10,2) not null default 50.00 check (market_data_monthly_budget_usd >= 0),
  whatsapp_daily_messages_limit integer not null default 100 check (whatsapp_daily_messages_limit >= 0),
  whatsapp_monthly_budget_usd numeric(10,2) not null default 20.00 check (whatsapp_monthly_budget_usd >= 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.beta_invites (
  id uuid primary key default gen_random_uuid(),
  code_hint text not null,
  code_hash text not null unique check (length(code_hash) = 64),
  email_restriction text,
  note text not null default '',
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'REDEEMED', 'REVOKED', 'EXPIRED')),
  created_by uuid not null references auth.users(id) on delete restrict,
  redeemed_by_email text,
  redeemed_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.beta_access_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  display_name text not null default '',
  investor_note text not null default '',
  invite_code_verified boolean not null default false,
  matched_invite_id uuid references public.beta_invites(id) on delete set null,
  status text not null default 'PENDING_APPROVAL' check (status in ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVOKED')),
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text,
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create unique index if not exists idx_beta_access_requests_active_email
  on public.beta_access_requests (lower(email))
  where status in ('PENDING_APPROVAL', 'APPROVED');

create table if not exists public.beta_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  user_hash text not null,
  contact_opt_in_email text,
  feedback_type text not null check (feedback_type in ('BUG', 'FEATURE_REQUEST', 'GENERAL_FEEDBACK', 'UX_IMPROVEMENT')),
  severity text not null default 'MEDIUM' check (severity in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  module_id text not null default 'opportunity-desk',
  title text not null,
  description text not null,
  status text not null default 'NEW' check (status in ('NEW', 'TRIAGED', 'IN_PROGRESS', 'RESOLVED', 'WONT_FIX')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.beta_satisfaction_surveys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  user_hash text not null,
  csat_score integer not null check (csat_score between 1 and 5),
  nps_score integer not null check (nps_score between 0 and 10),
  ease_of_use_score integer not null check (ease_of_use_score between 1 and 5),
  most_valuable_module text not null default 'opportunity-desk',
  comment text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.beta_analytics_events (
  id uuid primary key default gen_random_uuid(),
  user_hash text not null,
  event_type text not null check (event_type in (
    'ONBOARDING_STARTED',
    'ONBOARDING_COMPLETED',
    'RESEARCH_VIEWED',
    'OPPORTUNITY_OPENED',
    'NOTIFICATION_OPT_IN',
    'NOTIFICATION_OPENED',
    'ERROR_BOUNDARY',
    'API_ERROR',
    'SESSION_ACTIVE'
  )),
  module_id text not null default 'opportunity-desk',
  metadata_safe jsonb not null default '{}'::jsonb,
  recorded_at timestamptz not null default now()
);

create table if not exists public.beta_error_logs (
  id uuid primary key default gen_random_uuid(),
  level text not null check (level in ('INFO', 'WARN', 'ERROR', 'CRITICAL')),
  source text not null,
  correlation_id text,
  message text not null,
  status_code integer,
  recorded_at timestamptz not null default now()
);

create table if not exists public.beta_config_snapshots (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  manifest_checksum text not null check (length(manifest_checksum) = 64),
  snapshot_payload jsonb not null,
  created_at timestamptz not null default now()
);

-- Enable Row Level Security on every beta table
alter table public.beta_environment_config enable row level security;
alter table public.beta_invites enable row level security;
alter table public.beta_access_requests enable row level security;
alter table public.beta_feedback enable row level security;
alter table public.beta_satisfaction_surveys enable row level security;
alter table public.beta_analytics_events enable row level security;
alter table public.beta_error_logs enable row level security;
alter table public.beta_config_snapshots enable row level security;

-- Owner/user-scoped policies (no self-escalation or cross-user reads)
create policy beta_feedback_owner_insert on public.beta_feedback
  for insert with check (auth.uid() = user_id);
create policy beta_feedback_owner_select on public.beta_feedback
  for select using (auth.uid() = user_id);

create policy beta_surveys_owner_insert on public.beta_satisfaction_surveys
  for insert with check (auth.uid() = user_id);
create policy beta_surveys_owner_select on public.beta_satisfaction_surveys
  for select using (auth.uid() = user_id);

-- Admin-only tables (beta_environment_config, beta_invites, beta_access_requests,
-- beta_analytics_events, beta_error_logs, beta_config_snapshots) intentionally deny direct
-- anon/authenticated PostgREST access and are mutated strictly via authenticated server service-role routes.
