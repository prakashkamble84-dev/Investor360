-- INVESTOR360 Migration 0012: WhatsApp Automation & Intelligent Notification Engine
-- Additive migration only. Preserves migrations 0001-0011 and all existing tables/data.
-- DO NOT auto-deploy from application code; apply explicitly in Supabase SQL editor / CLI.

-- 1. Owner-scoped master kill switch & sandbox mode settings (safe defaults: kill switch ON, sandbox ON)
create table if not exists public.whatsapp_automation_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade unique,
  master_kill_switch boolean not null default true,
  sandbox_mode boolean not null default true,
  max_messages_per_day integer not null default 5 check (max_messages_per_day between 1 and 50),
  max_retries integer not null default 3 check (max_retries between 0 and 5),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.whatsapp_automation_settings enable row level security;

create policy "Owner select on whatsapp_automation_settings"
  on public.whatsapp_automation_settings for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert on whatsapp_automation_settings"
  on public.whatsapp_automation_settings for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update on whatsapp_automation_settings"
  on public.whatsapp_automation_settings for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete on whatsapp_automation_settings"
  on public.whatsapp_automation_settings for delete to authenticated
  using (auth.uid() = user_id);

-- 2. Owner-scoped notification preferences, language (en/hi/mr), quiet hours & explicit consent record
create table if not exists public.whatsapp_automation_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade unique,
  opted_in boolean not null default false,
  recipient_phone_e164 text,
  recipient_phone_masked text,
  preferred_language text not null default 'en' check (preferred_language in ('en', 'hi', 'mr')),
  frequency text not null default 'DAILY' check (frequency in ('REALTIME', 'DAILY', 'WEEKLY', 'CRITICAL_ONLY')),
  enabled_event_types jsonb not null default '[]'::jsonb,
  enabled_opportunity_categories jsonb not null default '[]'::jsonb,
  quiet_hours_start_ist text not null default '22:00',
  quiet_hours_end_ist text not null default '07:30',
  allow_critical_during_quiet_hours boolean not null default true,
  consent_text text,
  consent_recorded_at timestamptz,
  unsubscribed_at timestamptz,
  stop_command_received_at timestamptz,
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.whatsapp_automation_preferences enable row level security;

create policy "Owner select on whatsapp_automation_preferences"
  on public.whatsapp_automation_preferences for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert on whatsapp_automation_preferences"
  on public.whatsapp_automation_preferences for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update on whatsapp_automation_preferences"
  on public.whatsapp_automation_preferences for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete on whatsapp_automation_preferences"
  on public.whatsapp_automation_preferences for delete to authenticated
  using (auth.uid() = user_id);

-- 3. Event-driven notification queue with deduplication, retries & status tracking
create table if not exists public.whatsapp_notification_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  dedup_key text not null,
  event_type text not null,
  priority text not null check (priority in ('CRITICAL', 'HIGH', 'NORMAL', 'LOW')),
  language text not null default 'en' check (language in ('en', 'hi', 'mr')),
  template_name text not null,
  recipient_masked text,
  status text not null,
  summary_text text not null,
  research_url text,
  scheduled_for timestamptz not null default timezone('utc', now()),
  retry_count integer not null default 0 check (retry_count >= 0),
  max_retries integer not null default 3 check (max_retries >= 0),
  next_retry_at timestamptz,
  meta_message_id text,
  failure_reason text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, dedup_key)
);

create index if not exists idx_whatsapp_queue_user_status
  on public.whatsapp_notification_queue (user_id, status, scheduled_for asc);

alter table public.whatsapp_notification_queue enable row level security;

create policy "Owner select on whatsapp_notification_queue"
  on public.whatsapp_notification_queue for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert on whatsapp_notification_queue"
  on public.whatsapp_notification_queue for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update on whatsapp_notification_queue"
  on public.whatsapp_notification_queue for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete on whatsapp_notification_queue"
  on public.whatsapp_notification_queue for delete to authenticated
  using (auth.uid() = user_id);

-- 4. Scheduled campaigns (briefings, weekly digests, approved opportunity alerts)
create table if not exists public.whatsapp_campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  event_type text not null,
  language text not null default 'en' check (language in ('en', 'hi', 'mr')),
  scheduled_for timestamptz not null,
  status text not null check (status in ('SCHEDULED', 'PAUSED_KILL_SWITCH', 'SANDBOX_HELD', 'COMPLETED', 'CANCELLED')),
  recipient_count integer not null default 0 check (recipient_count >= 0),
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.whatsapp_campaigns enable row level security;

create policy "Owner select on whatsapp_campaigns"
  on public.whatsapp_campaigns for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert on whatsapp_campaigns"
  on public.whatsapp_campaigns for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update on whatsapp_campaigns"
  on public.whatsapp_campaigns for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete on whatsapp_campaigns"
  on public.whatsapp_campaigns for delete to authenticated
  using (auth.uid() = user_id);

-- 5. Verified webhook callback & inbound STOP audit log
create table if not exists public.whatsapp_webhook_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_kind text not null check (event_kind in ('DELIVERY_STATUS', 'INBOUND_STOP', 'INBOUND_MESSAGE', 'VERIFICATION_FAILED')),
  meta_message_id text,
  sender_masked text,
  status_or_command text not null,
  signature_verified boolean not null default false,
  summary text not null,
  received_at timestamptz not null default timezone('utc', now())
);

alter table public.whatsapp_webhook_events enable row level security;

create policy "Owner select on whatsapp_webhook_events"
  on public.whatsapp_webhook_events for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert on whatsapp_webhook_events"
  on public.whatsapp_webhook_events for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update on whatsapp_webhook_events"
  on public.whatsapp_webhook_events for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete on whatsapp_webhook_events"
  on public.whatsapp_webhook_events for delete to authenticated
  using (auth.uid() = user_id);

-- 6. Meta WhatsApp Cloud API usage & messaging cost ledger (zero fabricated spend)
create table if not exists public.whatsapp_usage_cost_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  meta_category text not null check (meta_category in ('UTILITY', 'MARKETING')),
  status text not null,
  estimated_cost_usd numeric(10,6),
  recorded_at timestamptz not null default timezone('utc', now())
);

alter table public.whatsapp_usage_cost_logs enable row level security;

create policy "Owner select on whatsapp_usage_cost_logs"
  on public.whatsapp_usage_cost_logs for select to authenticated
  using (auth.uid() = user_id);

create policy "Owner insert on whatsapp_usage_cost_logs"
  on public.whatsapp_usage_cost_logs for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owner update on whatsapp_usage_cost_logs"
  on public.whatsapp_usage_cost_logs for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owner delete on whatsapp_usage_cost_logs"
  on public.whatsapp_usage_cost_logs for delete to authenticated
  using (auth.uid() = user_id);

-- Defense-in-depth: deny anonymous access across all public tables
revoke all on all tables in schema public from anon;
