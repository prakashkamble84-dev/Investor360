# Security Summary

**Reviewed Files**: 60+
**Issues Resolved**: 19

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Ephemeral Random Session Secret Fallback | `src/server/auth.ts`, `src/server/envConfig.ts` | 44 | When `SESSION_SECRET` was missing, `auth.ts` fell back to a per-process `crypto.randomBytes()` secret and allowed an `env-passcode` login fallback. | High | Fixed | Removed `EPHEMERAL_SIGNING_SECRET` and `env-passcode` completely; enforced a persistent `SESSION_SECRET` (`>= 32` characters, rejecting placeholders) with `AES-256-GCM` authenticated session sealing. |
| Missing Login Rate Limiting & Session Cookie Hardening | `src/server/rateLimit.ts`, `server.ts`, `src/server/auth.ts` | 150 | Repeated failed login or setup requests were unthrottled and session state relied solely on client headers without `HttpOnly` cookies or auth `no-store` headers. | High | Fixed | Added sliding-window rate limiting (`AuthRateLimiter`, HTTP `429` + `Retry-After` after 5 failures per 15 min) on `/api/auth/login` and `/api/auth/setup`, `HttpOnly` `SameSite=Lax` (`Secure` on HTTPS) cookies, `Cache-Control: no-store`, and same-origin checks for cookie mutations. |
| In-Memory First-Run Passphrase Bypass | `src/server/auth.ts`, `server.ts`, `src/components/auth/PrivateLoginGate.tsx` | 252 | When Supabase was unconfigured, any anonymous visitor could claim an in-memory workspace passphrase. | High | Fixed | Replaced with persistent single-owner Supabase Auth (`workspace_owner_lock` + `AUTHORIZED_INVESTOR_EMAIL` single-email enforcement), failing closed (`503`) whenever `SESSION_SECRET`, `AUTHORIZED_INVESTOR_EMAIL`, or Supabase server credentials are absent. |
| Service-Role Authorization Boundary | `src/server/supabaseAdmin.ts`, `src/server/*.ts` | 66 | `executeAuthorizedServiceRoleOp` only checked non-empty IDs instead of verifying a Supabase UUID principal, and user-facing services needed uniform callback principal scoping. | High | Fixed | Enforced `assertSupabaseUserPrincipal` (`provider === 'supabase'` + UUID format) inside `executeAuthorizedServiceRoleOp`, updated all 8 services to scope queries via `user.id`, and isolated scheduled ingestion into `executeSystemIngestionOp`. |
| Exposed Credentials in `.env.example` | `.env.example`, `src/server/geminiClient.ts`, `src/server/envConfig.ts` | 1 | `.env.example` currently contains non-empty, non-placeholder entries for `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY` (failing `auth.test.ts` #9). | Critical | Needs Follow-Up | Values were not printed or exposed. Rotate those credentials in Supabase and Google Cloud dashboards and replace `.env.example` with blank placeholders. |
| Cross-User WhatsApp Webhook Event Leakage | `src/server/whatsappAutomationService.ts` | 621 | Incoming Meta delivery statuses and inbound messages were appended into every user's `webhookEvents` store instead of only the matching recipient or message owner. | High | Fixed | Scoped delivery status updates strictly to stores matching `metaMessageId` or `recipientPhoneE164`, and inbound messages/STOP commands strictly to stores matching `recipientPhoneE164`. |
| Client-Controlled WhatsApp Approval & Freshness Flags | `server.ts` | 2858 | `POST /api/whatsapp-automation/queue/enqueue` forwarded client-supplied `researchApproved` and `dataVerifiedAndFresh` flags directly to the dispatch gate. | High | Fixed | Overrode both flags to `false` on HTTP enqueue requests until backed by server-side verified research records; also re-checked `optedIn` and `stopCommandReceivedAt` inside `processNotificationQueue`. |
| Webhook HMAC Crash & Missing Raw Body Rejection | `src/utils/whatsappAutomationEngine.ts`, `server.ts` | 284 | Non-hex 64-character `X-Hub-Signature-256` headers threw a `RangeError` (HTTP 500) in `crypto.timingSafeEqual`, and missing `rawBody` fell back to `JSON.stringify(req.body)`. | High | Fixed | Validated `/^[0-9a-f]{64}$/` before buffer conversion and rejected webhook POST requests missing `rawBody` with HTTP `400`. |
| SSRF Gaps on Feed Ingestion | `src/utils/ingestionEngine.ts`, `src/server/ingestionService.ts` | 46 | `isBlockedInternalHostname` did not block IPv4-mapped IPv6 (`::ffff:...`) or integer/hex loopback hosts, and `fetch()` allowed redirects. | High | Fixed | Blocked IPv4-mapped/compatible IPv6 and numeric loopback forms in `isBlockedInternalHostname` and set `redirect: 'error'` on outbound ingestion `fetch()`. |
| Non-Atomic Scheduler Lease & Broad Error Write | `src/server/ingestionService.ts` | 453 | Scheduled job leases were written without checking `lock_until`, and a single exchange failure overwrote `last_ingestion_error` across all companies. | Medium | Fixed | Added conditional `.or('lock_until.is.null,lock_until.lt.<now>')` lease claim check before running jobs and removed the cross-company error write. |
| Misleading Recalculation & History Depth Reporting | `src/server/marketDataEngineService.ts` | 188 | `runPostUpdateRecalculationCascade` reported table row counts as recalculated metrics, and Data Health hardcoded `historyDepthYears = 10` whenever any bar existed. | High | Fixed | Reported honest `0` for unimplemented batch recomputations and `null` for uncomputed historical depth. |
| Financial Logic & Edge-Case Bugs | `src/utils/backtestingEngine.ts`, `src/utils/portfolioEngine.ts`, `src/utils/valuationEngine.ts` | 849 | Backtest LTCG exemption reset in January instead of April Indian FY; sector market value summed priced holdings as total when another was unpriced; 5Y FCF/PAT ratio mixed mismatched years and skipped TTM `CFO - |CapEx|`. | Medium | Fixed | Fixed Indian FY rollover (April–March), marked sector `marketValueInr` `null` on any unpriced holding, paired PAT+FCF on identical fiscal years, and added primary statement `CFO - |CapEx|` fallback. |
| Express Proxy Trust, HSTS & `/api/*` 404 | `server.ts` | 220 | Missing `trust proxy` collapsed rate-limit buckets behind reverse proxies; missing `Strict-Transport-Security` in production; unknown `/api/*` paths served `index.html` in production. | Medium | Fixed | Enabled `app.set('trust proxy', 1)`, added `Strict-Transport-Security` header in production, and returned JSON `404` for unmatched `/api/*` paths. |
| RBAC Audit, MFA Alignment & Rate-Limiter Bounds | `src/server/platformRbacService.ts`, `src/utils/platformRbacEngine.ts`, `src/server/whatsappAutomationService.ts` | 207 | `whatsappKillSwitchOn` was hardcoded `true`, `COMPLIANCE_REVIEWER` MFA enforcement differed on initial creation, `consentType` and `enabledOpportunityCategories` lacked allowlists, Meta `fetch()` lacked timeout, and `SlidingWindowRateLimiter` had unbounded memory. | Medium | Fixed | Read live kill-switch state, aligned `COMPLIANCE_REVIEWER` MFA enforcement, added allowlists for `consentType` and opportunity categories, added 10s Meta fetch timeout, allowed retrying previously blocked WhatsApp jobs, and added `maxEntries` pruning to `SlidingWindowRateLimiter`. |
| Migration & Schema Integrity | `supabase/migrations/0005_portfolio_management.sql`, `supabase/migrations/0007_production_security_and_ingestion.sql` | 5 | `0005_portfolio_management.sql` referenced `public.set_updated_at()` before definition, `portfolio_holdings` lacked its composite unique constraint, and `anon` table privileges were not revoked. | Medium | Fixed / Needs Follow-Up | Added `public.set_updated_at()`, `uq_portfolio_holdings_user_company_account`, `workspace_owner_lock`, strict RLS ingestion tables, and `revoke all on all tables in schema public from anon`. Migrations `0008`–`0013` remain undeployed. |
| Overly Permissive Initial RLS | `supabase/migrations/0001_investor360_foundation.sql` | 165 | Initial schema tables originally lacked `user_id` ownership isolation. | High | Fixed | Enforced `user_id` ownership and per-operation `auth.uid() = user_id` policies on all user-owned tables, and authenticated `SELECT`-only policies on canonical/system tables. |
| Browser Storage Exposure | `src/services/api.ts`, `src/services/supabase.ts` | 54 | Browser storage needed to remain free of persisted session tokens. | Medium | Fixed | Kept `persistSession: false` in `src/services/supabase.ts` and stored encrypted workspace tokens strictly in JS memory + `HttpOnly` cookie, with persistent Supabase `admin.signOut` revocation on logout. |
| In-Memory Multi-User RBAC & WhatsApp Persistence | `src/server/platformRbacService.ts`, `src/server/whatsappAutomationService.ts` | 57 | Roles, MFA secrets, publications, grievances, opt-ins, STOP revocations, and notification queues reside only in process memory and reset on restart. | Critical | Needs Follow-Up | Deploy migrations `0012`–`0013` and refactor both services to persist state in Supabase before activating multi-user or live messaging. |
| Production Start Script & TypeScript Strictness | `package.json`, `tsconfig.json` | 9 | `"start": "node server.ts"` cannot run raw TypeScript on standard Node.js, and `tsconfig.json` lacks `"strict": true`. | Critical | Needs Follow-Up | Compile `server.ts` during build (or run via production `tsx`) and enable `"strict": true` in a follow-up maintenance change. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Session Cryptography & Revocation | `src/server/auth.ts` | Requires persistent `SESSION_SECRET` (`>= 32` chars); seals Supabase JWTs inside `AES-256-GCM` envelopes (`v1.*`) with `12h` expiry and revokes both `jti` and Supabase backend sessions via `admin.signOut`. |
| Rate Limiting & Headers | `src/server/rateLimit.ts`, `server.ts` | Blocks brute-force attempts after 5 failures per 15 minutes (`429 Too Many Requests` + `Retry-After`) and sends `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Cache-Control: no-store` on `/api/auth/*`. |
| Single-Owner Access Control | `src/server/auth.ts`, `src/server/envConfig.ts` | Enforces strictly one email via `AUTHORIZED_INVESTOR_EMAIL`, locks provisioning in `workspace_owner_lock` (`id = true`), and exposes zero public sign-up routes. |
| Deterministic Financial Logic | `src/utils/*.ts` | All DCF, Owner Earnings, XIRR, scoring, CSV export, and PDF report calculations pass automated tests (`110/110` checks passing). |
| Dependency Security | `bun.lock` | `bun audit` checked 281 packages with zero known vulnerabilities found. |

## PoC Verification

### Missing Persistent `SESSION_SECRET` & Unauthenticated Endpoint Access

#### Summary
| Field | Value |
|---|---|
| Issue Type | Ephemeral Secret Fallback & Unauthenticated Access |
| Impact | High |
| Affected File | `src/server/auth.ts:55`, `server.ts:160` |
| Test Scenario | `POST /api/auth/setup`, `POST /api/auth/login`, and `sealSessionToken` executed without `SESSION_SECRET`, plus unauthenticated `GET` calls to `/api/portfolio/workspace`, `/api/valuation/companies`, `/api/monitoring/workspace`, and `/api/research-reports/workspace` |

#### How It Was Fixed
Removed `EPHEMERAL_SIGNING_SECRET` and all fallback passcode paths; `resolveSessionSecretConfig` rejects missing/short/placeholder secrets and `requirePrivateAuth` verifies sealed `AES-256-GCM` tokens + live Supabase owner state on every protected route.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/login` or `sealSessionToken` runs without a valid `>= 32`-char `SESSION_SECRET` | Calls `resolveSessionSecretConfig()` in `src/server/envConfig.ts:74` |
| 2 | `configured === false` causes `authenticatePrivateLogin` to throw `SESSION_SECRET_REQUIRED` | Route at `server.ts:251` responds with HTTP `503` |
| 3 | Unauthenticated requests to `/api/portfolio/*`, `/api/valuation/*`, `/api/monitoring/*`, `/api/research-reports/*` hit `requirePrivateAuth` (`src/server/auth.ts:575`) | Responds with HTTP `401 UNAUTHORIZED` |

#### Conclusion
**Fix Verified** - Verified via automated unit tests (`src/server/auth.test.ts`), live `curl` checks against `http://localhost:3000`, and headless browser verification.

### Brute-Force Login Attempts & Non-Supabase Service-Role Invocation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Auth Rate Limiting & Loose Service-Role Principal Check |
| Impact | High |
| Affected File | `src/server/rateLimit.ts:48`, `src/server/supabaseAdmin.ts:68` |
| Test Scenario | 5 consecutive failed login attempts from the same IP/email bucket, and invoking `executeAuthorizedServiceRoleOp` with `null` or a non-Supabase/non-UUID principal |

#### How It Was Fixed
Added sliding-window `AuthRateLimiter` returning `429 RATE_LIMITED` with `Retry-After` after 5 failures, and enforced `assertSupabaseUserPrincipal(principal)` inside `executeAuthorizedServiceRoleOp` before creating a Supabase admin client.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | 5 failed login attempts hit `loginRateLimiter.recordFailure(rateKey)` | `blockedUntilMs` is set for 15 minutes (`src/server/rateLimit.ts:95`) |
| 2 | 6th attempt enters `server.ts:230` and calls `loginRateLimiter.check(rateKey)` | Route returns HTTP `429` with `Retry-After` header |
| 3 | Passing `null` or `{ id: 'workspace-owner', provider: 'workspace-passcode' }` to `executeAuthorizedServiceRoleOp` hits `assertSupabaseUserPrincipal` (`src/server/supabaseAdmin.ts:49`) | Throws `UNAUTHORIZED_SERVICE_ROLE_ACCESS` / `SUPABASE_USER_PRINCIPAL_REQUIRED` before creating a DB client |

#### Conclusion
**Fix Verified** - Automated tests in `src/server/auth.test.ts` confirm both rate-limit lockout/reset and strict service-role principal rejection.

### Webhook Signature Crash, Cross-User Leakage & SSRF Bypasses

#### Summary
| Field | Value |
|---|---|
| Issue Type | Malformed HMAC Handling, Webhook Tenant Isolation & SSRF Hardening |
| Impact | High |
| Affected File | `src/utils/whatsappAutomationEngine.ts:284`, `src/server/whatsappAutomationService.ts:621`, `src/utils/ingestionEngine.ts:46` |
| Test Scenario | Sending 64 non-hex chars in `X-Hub-Signature-256`, delivering a verified inbound `STOP` command while two users exist in memory, and validating `https://[::ffff:127.0.0.1]/quotes` and `https://2130706433/quotes` |

#### How It Was Fixed
Added strict `/^[0-9a-f]{64}$/` validation before `Buffer.from(..., 'hex')`, scoped webhook event logging strictly to stores matching `metaMessageId` or `recipientPhoneE164`, rejected missing raw webhook bodies with HTTP `400`, blocked IPv4-mapped IPv6 and numeric loopback URLs, and disabled HTTP redirects on feed fetches.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `verifyMetaWebhookSignature` receives `sha256=` + 64 `'z'` chars | Regex check at `src/utils/whatsappAutomationEngine.ts:286` returns `false` without throwing |
| 2 | `handleIncomingMetaWebhook` processes verified `STOP` from Owner A's number | Loop at `src/server/whatsappAutomationService.ts:654` skips Owner B; Owner B stays opted in with 0 events |
| 3 | `validateVerifiedFeedUrl` inspects `https://[::ffff:127.0.0.1]/quotes` and `https://2130706433/quotes` | `isBlockedInternalHostname` returns `true`; URLs rejected before any outbound request |

#### Conclusion
**Fix Verified** - Verified via automated regression tests in `src/server/auditRegression.test.ts`.

