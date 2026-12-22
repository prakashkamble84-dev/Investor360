# INVESTOR360 — Controlled Private Beta Guide, Checklist & GO/NO-GO Report

> **Safety Status:** Public registration, regulated stock recommendations, personalised investment advice, paid subscriptions, and live Meta WhatsApp dispatch remain **LOCKED OFF**. Migration `0014_private_beta_program.sql` is local only and has **not** been deployed.

---

## 1. Beta Launch Checklist

### A. Security & Credentials *(Mandatory Before Inviting External Testers)*
- [ ] **Rotate any non-placeholder keys found in `.env.example`** and restore safe placeholder values (`src/server/auth.test.ts:308` must pass).
- [ ] Set strong runtime environment variables (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SESSION_SECRET` ≥ 32 chars, `AUTHORIZED_INVESTOR_EMAIL`, `APP_URL`, `GEMINI_API_KEY`).
- [ ] Confirm `INVESTOR360_ENV=BETA` in staging/beta hosting.
- [ ] Verify public registration remains disabled (`publicRegistrationEnabled === false`).
- [ ] Verify regulated recommendations & personalised investment advice remain disabled (`regulatedRecommendationsEnabled === false`, `personalisedAdviceEnabled === false`).
- [ ] Enable Admin TOTP MFA in **Admin Control Centre → Users, Roles & MFA**.

### B. Database & Persistence Readiness
- [ ] Review and test migrations `0008`–`0014` in a **staging** Supabase project first.
- [ ] Tighten RLS policies noted in the production-readiness audit (`user_profiles`, `whatsapp_webhook_events`, `privacy_data_requests`, `research_publications`) prior to granting multi-user direct PostgREST access.
- [ ] Take a full Supabase database backup snapshot (`pg_dump` / PITR checkpoint) before applying migrations.
- [ ] Migrate beta store state (`betaProgramService.ts`, `platformRbacService.ts`, `whatsappAutomationService.ts`) from process memory to Supabase tables before running more than one server replica.

### C. Operational Controls & Cost Caps
- [ ] Confirm initial beta limits in **Admin Control Centre → Beta Management**:
  - `maxBetaUsers`: 10–25 testers (Wave 1)
  - `geminiDailyCallsLimit` / `perUserDailyGeminiCallsLimit` / `geminiMonthlyBudgetUsd`
  - `marketDataDailyCallsLimit` / `marketDataMonthlyBudgetUsd`
  - `whatsappDailyMessagesLimit` / `whatsappMonthlyBudgetUsd`
- [ ] Confirm `whatsappSuspended = true` (sandbox/paused) until Meta Cloud API credentials and legal consent templates are verified.
- [ ] Create an initial baseline configuration snapshot (**Beta Management → Create Snapshot**) for instant rollback.

### D. Legal & Regulatory Gate *(Required Before Public / Paid / Advisory Launch)*
- [ ] Obtain independent Indian securities counsel review for general equity research disclosures, beta terms, privacy policy, and grievance handling.
- [ ] Keep **Personalised Advice** and **Regulated Recommendations** disabled until written approval is recorded.

---

## 2. Controlled Beta Operating Guide

### Invite-Only Onboarding Workflow
1. Navigate to **Admin Control Centre → Beta Management**.
2. Issue a single-use invite code (optionally locked to an email address and expiry window). Copy the code immediately — **only the SHA-256 hash is stored**.
3. Share the invite code privately with the tester. The tester opens **Sign-In → Request Private Beta Access**, submits their email + invite code, and enters `PENDING_APPROVAL`.
4. The Super Admin reviews the pending request and clicks **Approve** (consumes the single-use invite and counts against `maxBetaUsers`), **Reject**, or **Revoke**.
5. Once authenticated, testers land directly on **Opportunity Desk** and complete the 2-step simplified onboarding (horizon, risk tolerance, general-research acknowledgement).

### Daily Monitoring Routine
- Check **GET `/api/health/live`** (liveness probe) and run **Automated Health Checks** inside **Beta Management**.
- Review **Privacy-Conscious Analytics** (anonymized user hashes — zero raw emails/IPs stored): onboarding completion rate, research views, opportunity opens, notification engagement, 24h errors, D1/D7 retention.
- Triage incoming **Bug Reports, Feature Requests & Satisfaction Surveys** (`NEW → TRIAGED → IN_PROGRESS → RESOLVED`).
- Watch **Usage Quota Utilization** bars — alerts trigger automatically at **80%**, and hard stops block calls at **100%** to prevent runaway Gemini/market-data/WhatsApp bills.

### Emergency Response Controls
From **Admin Control Centre → Beta Management → Emergency Controls**, a Super Admin can instantly toggle:
- **Suspend Registration** — halts all new beta access requests immediately.
- **Suspend Research Publication** — blocks research transitions to `PUBLISHED`.
- **Suspend WhatsApp Notifications** — stops queue enqueue/dispatch globally.
- **Suspend Individual Strategies** — pauses any of the 7 Opportunity Desk categories without taking down the rest of the workspace.
- **Global Maintenance Mode** — displays a controlled maintenance message while keeping admin recovery routes accessible.

---

## 3. Database Backup & Rollback Procedures

### Application Configuration Rollback (Instant)
1. Open **Admin Control Centre → Beta Management → Backup Snapshots & Rollback**.
2. Select a prior verified snapshot (SHA-256 manifest checksum is re-verified automatically before applying).
3. Click **Rollback** to restore `environmentFlags`, `emergencyControls`, and `usageQuotas`. Locked compliance flags remain forced `false`.

### PostgreSQL / Supabase Backup & Restore Runbook
```bash
# 1. Pre-migration logical backup (run from a trusted operator terminal, NEVER commit dumps)
pg_dump "$STAGING_DATABASE_URL" --format=custom --no-owner --no-acl -f "investor360_backup_$(date +%Y%m%d_%H%M).dump"

# 2. Verify archive readability
pg_restore --list "investor360_backup_YYYYMMDD_HHMM.dump" | head -n 40

# 3. Restore to a clean staging recovery database if rollback is required
pg_restore --clean --if-exists --no-owner --no-acl --dbname="$RECOVERY_DATABASE_URL" "investor360_backup_YYYYMMDD_HHMM.dump"
```
- **RPO / RTO Targets (Beta)**: Enable Supabase daily automated backups (Pro plan enables Point-in-Time Recovery) for ≤24h RPO (≤5m with PITR) and ≤60m RTO.
- **Application Rollback**: Re-deploy the previous immutable container image revision on Cloud Run / hosting provider and verify `GET /api/health/live` returns `200 OK`.

---

## 4. Deployment Instructions (Staging / Controlled Private Beta)

1. Install dependencies & verify checks locally:
   ```bash
   bun install
   npx tsc --noEmit
   npm run build
   npx --yes tsx --test src/config/schemaConsistency.test.ts src/utils/*.test.ts src/server/*.test.ts
   ```
2. Provision staging secrets in the host secret manager (never commit `.env`):
   - Required: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SESSION_SECRET`, `AUTHORIZED_INVESTOR_EMAIL`, `APP_URL`, `GEMINI_API_KEY`, `INVESTOR360_ENV=BETA`.
   - Optional (keep paused during initial beta): `WHATSAPP_*`, `NSE_QUOTE_FEED_URL`, `BSE_QUOTE_FEED_URL`, `NSE_BSE_FEED_URL`.
3. Note on `package.json` `"start"` script: compile `server.ts` during build or run via `npx tsx server.ts` inside your container entrypoint before production hosting.
4. Keep `publicRegistrationEnabled=false`, `paidServicesEnabled=false`, and live WhatsApp dispatch suspended throughout Wave 1.

---

## 5. Controlled Private Beta GO / NO-GO Report

| Area | Status | Notes |
|---|---|---|
| Invite-only intake, single-use hashed invites & admin approval | **PASS (in-app)** | Enforces `maxBetaUsers`, expiry, revocation & rate limiting. Needs DB persistence before multi-replica beta. |
| Environment flags (`PRIVATE` / `BETA` / `PRODUCTION`) | **PASS** | Hard-locks public registration, regulated advice, personalised advice, and paid services OFF. |
| Simplified onboarding & Opportunity Desk priority | **PASS** | Investors land on Opportunity Desk with a 2-step quick onboarding flow. |
| In-app feedback, bug reporting, feature requests & surveys | **PASS** | Accessible via subtle Feedback button across all modules; triaged in Beta Management. |
| Privacy-conscious analytics | **PASS** | One-way SHA-256 hashed user IDs; strips email/phone/token/IP metadata. |
| Usage limits & API cost controls | **PASS** | Daily, per-user, and monthly USD caps with 80% warning & 100% hard block. |
| Emergency kill switches | **PASS** | Covers registration, publication, WhatsApp, per-strategy pause, and maintenance mode. |
| Monitoring, redacted logs, health checks & config rollback | **PASS** | `GET /api/health/live`, automated check suite, redacted ring buffer, SHA-256 snapshot rollback. |
| Credential hygiene (`.env.example`) | **BLOCKER** | Rotate existing non-placeholder entries and restore clean placeholders before external beta. |
| Database migration deployment & multi-replica persistence | **BLOCKER** | Migrations `0008`–`0014` remain local; beta/RBAC/WhatsApp services still use in-memory stores. |
| Legal / SEBI regulatory review | **PENDING** | Regulated recommendations and personalised advice remain strictly OFF. |

### Final Verdict: **CONDITIONAL GO for Single-Owner Internal Pilot · NO-GO for External Multi-User Beta Until Credential Rotation & DB Persistence Are Complete**
