# INVESTOR360 Ordered Database Setup Plan (`0001`–`0014`)

> **Safety Notice:** No SQL migrations were executed or deployed automatically. Apply them **in exact numerical order** in a staging or verified Supabase SQL Editor after taking a backup.

## Live Connectivity Summary (Verified Read-Only)
- Requested URL `https://rowgwhiekvtcqwienewy.supabase.co`: **UNREACHABLE** (`Request was cancelled` — paused, deleted, or mistyped project reference).
- Live project matching `.env`'s `SUPABASE_SERVICE_ROLE_KEY`: **REACHABLE** (`auth.admin.listUsers` returned `ok: true, userCount: 0`).
- **Migration Status on Live Reachable Project**: **ALL 14 migrations (`0001`–`0014`) are `MISSING` (`PGRST205` — tables not found in schema cache).**

## Ordered Migration Execution Plan

| Order | File | Tables Created | Current Status |
|---:|---|---|---|
| 1 | `supabase/migrations/0001_investor360_foundation.sql` | `companies`, `financial_statements`, `screener_queries`, `research_notes`, `valuation_models`, `investment_scores`, `portfolio_holdings`, `corporate_events`, `ai_research_reports` | MISSING |
| 2 | `supabase/migrations/0002_screener_market_metrics.sql` | `equity_market_snapshots` | MISSING |
| 3 | `supabase/migrations/0003_financial_analysis_extensions.sql` | `shareholding_patterns` | MISSING |
| 4 | `supabase/migrations/0004_business_quality_assessments.sql` | `company_research_evidence`, `business_quality_assessments` | MISSING |
| 5 | `supabase/migrations/0005_portfolio_management.sql` | `portfolios`, `portfolio_transactions` | MISSING |
| 6 | `supabase/migrations/0006_corporate_monitoring_and_reports.sql` | `watchlist_items`, `corporate_alert_preferences`, `corporate_alert_reads`, `monitoring_feed_runs` | MISSING |
| 7 | `supabase/migrations/0007_production_security_and_ingestion.sql` | `workspace_owner_lock`, `data_ingestion_runs`, `data_source_freshness`, `scheduled_jobs` | MISSING *(Required for login)* |
| 8 | `supabase/migrations/0008_opportunity_desk.sql` | `opportunity_desk_settings`, `opportunity_records`, `opportunity_status_history`, `whatsapp_notification_preferences`, `whatsapp_delivery_logs` | MISSING |
| 9 | `supabase/migrations/0009_smart_assistant.sql` | `smart_assistant_profiles`, `smart_watchlist_items`, `research_digests`, `assistant_notification_dedup` | MISSING |
| 10 | `supabase/migrations/0010_market_data_engine.sql` | `equity_historical_prices`, `benchmark_index_history`, `dividend_history`, `corporate_actions_ledger`, `provider_api_usage_logs`, `data_validation_issues` | MISSING |
| 11 | `supabase/migrations/0011_backtesting_engine.sql` | `historical_universe_members`, `backtest_runs`, `strategy_validation_approvals`, `paper_portfolio_positions`, `published_idea_immutable_ledger`, `published_idea_thesis_revisions` | MISSING |
| 12 | `supabase/migrations/0012_whatsapp_automation.sql` | `whatsapp_automation_settings`, `whatsapp_automation_preferences`, `whatsapp_notification_queue`, `whatsapp_campaigns`, `whatsapp_webhook_events`, `whatsapp_usage_cost_logs` | MISSING |
| 13 | `supabase/migrations/0013_multi_user_platform_rbac.sql` | `user_profiles`, `platform_governance_settings`, `research_publications`, `research_publication_revisions`, `compliance_disclosures`, `investor_grievances`, `user_consent_records`, `privacy_data_requests`, `user_sessions_audit`, `platform_audit_logs` | MISSING |
| 14 | `supabase/migrations/0014_private_beta_program.sql` | `beta_environment_config`, `beta_invites`, `beta_access_requests`, `beta_feedback`, `beta_satisfaction_surveys`, `beta_analytics_events`, `beta_error_logs`, `beta_config_snapshots` | MISSING |

## Pre-Launch RLS Hardening Notes (Review Before Applying `0011`–`0013`)
- `0012`: Restrict direct owner `INSERT`/`UPDATE`/`DELETE` policies on `whatsapp_webhook_events` if exposing PostgREST directly.
- `0013`: Restrict `user_profiles` self-update policy from altering `account_status`, `email_verified`, or `mfa_enforced`, and restrict `privacy_data_requests` direct owner `UPDATE`/`DELETE`.

## Verification After Applying Migrations
1. Confirm `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY` all come from the **same** live Supabase project.
2. Restart the app and verify `GET /api/diagnostics/config` shows `PASS` for all required variables.
3. Verify `GET /api/auth/status` returns `"authMode": "supabase"` and `"setupRequired": true` (for one-time owner provisioning).
4. Complete one-time owner setup using your `AUTHORIZED_INVESTOR_EMAIL`.
