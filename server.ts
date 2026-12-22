import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  authenticatePrivateLogin,
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  getPrivateAuthStatus,
  provisionSingleSupabaseOwner,
  requirePrivateAuth,
  revokeSessionRequest,
  type AuthenticatedRequest,
} from './src/server/auth.ts';
import {
  buildSafeConfigDiagnosticsResponse,
  getSafeEnvironmentDiagnostics,
} from './src/server/envConfig.ts';
import { DEFAULT_GEMINI_MODEL, getGeminiClient } from './src/server/geminiClient.ts';
import {
  buildRateLimitKey,
  loginRateLimiter,
  setupRateLimiter,
} from './src/server/rateLimit.ts';
import {
  getIngestionStatus,
  getSchedulerHealthSnapshot,
  startPersistentDataScheduler,
  triggerManualIngestion,
} from './src/server/ingestionService.ts';
import {
  appendPublishedIdeaThesisRevision,
  BacktestGeminiNotConfiguredError,
  BacktestNotFoundError,
  BacktestValidationError,
  closePaperPortfolioPosition,
  createPaperPortfolioPosition,
  executeStrategyBacktest,
  explainBacktestWithGemini,
  getBacktestingWorkspace,
  transitionStrategyApproval,
} from './src/server/backtestingService.ts';
import type { BacktestStrategyConfig, StrategyApprovalStatus } from './src/types/backtesting.ts';
import type { OpportunityCategory } from './src/types/opportunityDesk.ts';
import {
  createScheduledCampaign,
  enqueueNotificationJob,
  getWhatsAppAutomationDashboard,
  handleIncomingMetaWebhook,
  handleWebhookChallenge,
  processNotificationQueue,
  revokeConsentAndCancelQueue,
  updateAutomationPreferences,
  updateAutomationSettings,
  WhatsAppAutomationValidationError,
} from './src/server/whatsappAutomationService.ts';
import type {
  NotificationEventType,
  NotificationFrequency,
  NotificationLanguage,
  ResearchSummaryPayload,
} from './src/types/whatsappAutomation.ts';
import {
  BetaProgramError,
  completeSimplifiedOnboarding,
  consumeServiceQuota,
  createBetaInvite,
  createConfigSnapshot,
  decideBetaAccessRequest,
  getBetaManagementDashboard,
  getOnboardingState,
  getPublicBetaStatus,
  isResearchPublicationSuspended,
  isWhatsAppSuspendedByEmergencyControl,
  recordAppLog,
  recordPrivacyAnalyticsEvent,
  registerActiveBetaUser,
  revokeBetaInvite,
  rollbackToConfigSnapshot,
  runAutomatedHealthChecks,
  submitBetaAccessRequest,
  submitBetaFeedback,
  submitSatisfactionSurvey,
  triageBetaFeedback,
  updateEmergencyControls,
  updateEnvironmentFlags,
  updateUsageQuotas,
  verifyInviteCodePublic,
} from './src/server/betaProgramService.ts';
import type {
  BetaAnalyticsEventType,
  BetaOnboardingState,
  DeploymentEnvironment,
  FeedbackSeverity,
  FeedbackStatus,
  FeedbackType,
} from './src/types/betaProgram.ts';
import {
  createResearchPublicationDraft,
  enrollAdminMfa,
  exportPersonalDataForUser,
  fileInvestorGrievance,
  getAdminControlCentreDashboard,
  getPublicPlatformStatus,
  handlePasswordRecoveryRequest,
  handlePublicRegistrationRequest,
  PlatformRbacError,
  recordUserConsent,
  requestAccountDeletion,
  revokeUserSession,
  transitionResearchPublication,
  updateInvestorGrievanceStatus,
  updatePlatformGovernance,
  updateUserRole,
  verifyAndActivateAdminMfa,
} from './src/server/platformRbacService.ts';
import type {
  GrievanceStatus,
  InvestorGrievanceRecord,
  PlatformRole,
  ResearchClassification,
  ResearchWorkflowStatus,
  UserConsentRecord,
} from './src/types/platformRbac.ts';
import { getDashboardOverview } from './src/server/dashboardService.ts';
import {
  createSavedScreen,
  deleteSavedScreen,
  exportScreenerCsv,
  listSavedScreens,
  runScreener,
  ScreenerNotFoundError,
  ScreenerValidationError,
  updateSavedScreen,
} from './src/server/screenerService.ts';
import {
  FinancialAnalysisNotFoundError,
  FinancialAnalysisValidationError,
  getCompanyFinancialAnalysis,
  listFinancialCompanies,
} from './src/server/financialAnalysisService.ts';
import {
  CompanyResearchNotFoundError,
  CompanyResearchValidationError,
  GeminiNotConfiguredError,
  GeminiUpstreamError,
  getCompanyResearchDossier,
  interpretCompanyResearchWithGemini,
  listResearchCompanies,
  saveCompanyResearchAssessment,
} from './src/server/companyResearchService.ts';
import {
  calculateValuationPreview,
  deleteValuationModel,
  getCompanyValuationWorkspace,
  listValuationCompanies,
  saveValuationModel,
  ValuationNotFoundError,
  ValuationValidationError,
} from './src/server/valuationService.ts';
import {
  deleteSavedInvestmentScore,
  evaluateCompanyScoreWithWeights,
  explainInvestmentScoreWithAi,
  getCompanyInvestmentScoringWorkspace,
  InvestmentScoringNotFoundError,
  InvestmentScoringValidationError,
  listScoringCompanies,
  saveCompanyInvestmentScore,
  ScoringGeminiNotConfiguredError,
  ScoringGeminiUpstreamError,
} from './src/server/investmentScoringService.ts';
import {
  addPortfolioTransaction,
  commitPortfolioCsvImport,
  createPortfolio,
  deletePortfolio,
  deletePortfolioTransaction,
  exportPortfolioCsv,
  getPortfolioWorkspace,
  PortfolioNotFoundError,
  PortfolioValidationError,
  previewPortfolioCsvImport,
  updatePortfolio,
} from './src/server/portfolioService.ts';
import {
  getMonitoringWorkspace,
  markAllAnnouncementsRead,
  MonitoringGeminiNotConfiguredError,
  MonitoringGeminiUpstreamError,
  MonitoringNotFoundError,
  MonitoringValidationError,
  runCorporateMonitoringScan,
  setAnnouncementReadStatus,
  summarizeAnnouncementWithAi,
  toggleWatchlistCompany,
  updateAlertPreferences,
} from './src/server/monitoringService.ts';
import {
  askResearchAssistant,
  deleteSavedResearchReport,
  generateAndSaveResearchReport,
  getResearchReportsWorkspace,
  getSavedReportPdf,
  ReportGeminiNotConfiguredError,
  ReportGeminiUpstreamError,
  ResearchReportNotFoundError,
  ResearchReportValidationError,
} from './src/server/researchReportService.ts';
import {
  askOpportunityAssistant,
  deleteUnpublishedOpportunity,
  getOpportunityDeskWorkspace,
  getWhatsAppState,
  OpportunityDeskNotFoundError,
  OpportunityDeskValidationError,
  OpportunityGeminiNotConfiguredError,
  OpportunityGeminiUpstreamError,
  runOpportunityDiscovery,
  sendWhatsAppOpportunityAlert,
  transitionOpportunityStatus,
  unsubscribeWhatsApp,
  updateOpportunityDeskSettings,
  updateOpportunityResearch,
  updateWhatsAppConsent,
} from './src/server/opportunityDeskService.ts';
import {
  compareStocksWithAi,
  explainResearchPlainLanguage,
  generateResearchDigest,
  getSmartAssistantWorkspace,
  queueSmartWhatsAppDigest,
  removeSmartWatchlistItem,
  saveSmartAssistantOnboarding,
  SmartAssistantGeminiNotConfiguredError,
  SmartAssistantGeminiUpstreamError,
  SmartAssistantNotFoundError,
  SmartAssistantValidationError,
  upsertSmartWatchlistItem,
} from './src/server/smartAssistantService.ts';
import {
  getDataHealthDashboard,
  runPostUpdateRecalculationCascade,
  triggerProviderDomainSync,
  validateProviderSamplePayload,
} from './src/server/marketDataEngineService.ts';
import type { MarketDataDomain } from './src/types/marketDataEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (IS_PRODUCTION) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (req.path.startsWith('/api/auth')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });
  app.use(
    express.json({
      limit: '256kb',
      verify: (req, _res, buf) => {
        if (req.url && req.url.startsWith('/api/webhooks/whatsapp')) {
          (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
        }
      },
    }),
  );
  startPersistentDataScheduler();

  // System readiness & architecture boundary check (returns booleans & safe diagnostics only, never secrets)
  app.get('/api/health', (_req: Request, res: Response) => {
    const diagnostics = getSafeEnvironmentDiagnostics();
    const scheduler = getSchedulerHealthSnapshot();

    res.json({
      status: 'operational',
      platform: 'INVESTOR360',
      accessModel: 'private-workspace',
      marketCoverage: ['NSE', 'BSE'],
      integrations: {
        geminiServerProxy: diagnostics.geminiServerProxy,
        supabaseServer: diagnostics.supabaseServer,
        supabaseClient: diagnostics.supabaseClient,
        nseBseFeedConfigured: diagnostics.nseBseFeedConfigured,
        authorizedInvestorConfigured: diagnostics.authorizedInvestorConfigured,
        sessionSecretConfigured: diagnostics.sessionSecretConfigured,
        appUrlValid: diagnostics.appUrlValid,
        whatsappConfigured: diagnostics.whatsappConfigured,
      },
      diagnostics: {
        geminiMisconfiguredReason: diagnostics.geminiMisconfiguredReason,
        supabaseUrlValid: diagnostics.supabaseUrlValid,
        supabaseKeyError: diagnostics.supabaseKeyError,
        appUrlConfigured: diagnostics.appUrlConfigured,
        appUrlValid: diagnostics.appUrlValid,
        appUrlError: diagnostics.appUrlError,
        sessionSecretConfigured: diagnostics.sessionSecretConfigured,
        sessionSecretError: diagnostics.sessionSecretError,
        authorizedInvestorEmailError: diagnostics.authorizedInvestorEmailError,
        whatsappConfigured: diagnostics.whatsappConfigured,
        whatsappMissingVars: diagnostics.whatsappMissingVars,
      },
      scheduler,
      checkedAt: new Date().toISOString(),
    });
  });

  // Lightweight unauthenticated liveness/readiness probe for monitoring & uptime checks
  app.get('/api/health/live', (_req: Request, res: Response) => {
    const beta = getPublicBetaStatus();
    res.status(beta.globalMaintenanceMode ? 503 : 200).json({
      status: beta.globalMaintenanceMode ? 'maintenance' : 'ok',
      environment: beta.environment,
      uptimeSeconds: Math.floor(process.uptime()),
      maintenanceMode: beta.globalMaintenanceMode,
      checkedAt: new Date().toISOString(),
    });
  });

  // Safe configuration diagnostics endpoint (returns PASS / FAIL / MISSING only, never secret values)
  app.get('/api/diagnostics/config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildSafeConfigDiagnosticsResponse());
  });

  // Private authentication status & session endpoints (no public registration routes)
  app.get('/api/auth/status', async (_req: Request, res: Response) => {
    try {
      const status = await getPrivateAuthStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to determine authentication status.',
      });
    }
  });

  app.post('/api/auth/setup', async (req: Request, res: Response) => {
    const body = req.body as { email?: unknown; password?: unknown } | null;
    const email = typeof body?.email === 'string' ? body.email : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const rateKey = buildRateLimitKey(req.ip || req.socket.remoteAddress, email);
    const rateCheck = setupRateLimiter.check(rateKey);
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      res.status(429).json({
        error: `Too many setup attempts. Retry in ${rateCheck.retryAfterSeconds} seconds.`,
        code: 'RATE_LIMITED',
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }

    try {
      const result = await provisionSingleSupabaseOwner({ email, password });
      setupRateLimiter.reset(rateKey);
      res.setHeader('Set-Cookie', buildSessionCookieHeader(result.token, req));
      res.status(201).json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'SETUP_FAILED';
      if (
        code === 'AUTH_NOT_CONFIGURED' ||
        code === 'AUTH_MISCONFIGURED' ||
        code === 'SESSION_SECRET_REQUIRED' ||
        code === 'OWNER_STATE_UNAVAILABLE'
      ) {
        res.status(503).json({
          error:
            code === 'SESSION_SECRET_REQUIRED'
              ? 'Persistent SESSION_SECRET (>= 32 characters) is required on the server.'
              : code === 'OWNER_STATE_UNAVAILABLE'
                ? 'Unable to verify workspace owner lock state with Supabase.'
                : 'Persistent Supabase authentication is not properly configured on the server.',
          code,
        });
        return;
      }
      if (
        code === 'OWNER_LOCK_FAILED' ||
        code === 'OWNER_LOCK_ROLLBACK_FAILED' ||
        code === 'OWNER_CREATED_SIGNIN_FAILED'
      ) {
        res.status(500).json({
          error:
            code === 'OWNER_LOCK_ROLLBACK_FAILED'
              ? 'Workspace owner lock failed and automatic cleanup could not be confirmed. Verify Supabase Auth users before retrying.'
              : code === 'OWNER_CREATED_SIGNIN_FAILED'
                ? 'Owner provisioning did not complete sign-in and was rolled back.'
                : 'Unable to lock the sole workspace owner account. Provisioning was rolled back.',
          code,
        });
        return;
      }
      setupRateLimiter.recordFailure(rateKey);
      if (code === 'SETUP_ALREADY_LOCKED' || code === 'ACCESS_DENIED') {
        res.status(403).json({
          error:
            code === 'ACCESS_DENIED'
              ? 'Email does not match the authorized investor account.'
              : 'Private workspace access has already been initialized for the sole owner.',
          code,
        });
        return;
      }
      if (code === 'SETUP_IN_PROGRESS') {
        res.status(409).json({
          error: 'Owner provisioning is already in progress.',
          code,
        });
        return;
      }
      if (code === 'INVALID_EMAIL') {
        res.status(400).json({
          error: 'Provide a valid authorized investor email address.',
          code,
        });
        return;
      }
      if (code === 'INVALID_PASSWORD_LENGTH') {
        res.status(400).json({
          error: 'Password must be between 8 and 128 characters.',
          code,
        });
        return;
      }
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to provision owner account.',
        code: 'SETUP_FAILED',
      });
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const body = req.body as { email?: unknown; password?: unknown } | null;
    const email = typeof body?.email === 'string' ? body.email : undefined;
    const password = typeof body?.password === 'string' ? body.password : '';
    const rateKey = buildRateLimitKey(req.ip || req.socket.remoteAddress, email);
    const rateCheck = loginRateLimiter.check(rateKey);
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      res.status(429).json({
        error: `Too many authentication attempts. Retry in ${rateCheck.retryAfterSeconds} seconds.`,
        code: 'RATE_LIMITED',
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }

    try {
      const session = await authenticatePrivateLogin({ email, password });
      loginRateLimiter.reset(rateKey);
      res.setHeader('Set-Cookie', buildSessionCookieHeader(session.token, req));
      res.json(session);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'INVALID_CREDENTIALS';
      if (
        code === 'AUTH_NOT_CONFIGURED' ||
        code === 'AUTH_MISCONFIGURED' ||
        code === 'SESSION_SECRET_REQUIRED' ||
        code === 'OWNER_STATE_UNAVAILABLE'
      ) {
        res.status(503).json({
          error:
            code === 'SESSION_SECRET_REQUIRED'
              ? 'Persistent SESSION_SECRET (>= 32 characters) is required on the server.'
              : code === 'OWNER_STATE_UNAVAILABLE'
                ? 'Unable to verify workspace owner lock state with Supabase.'
                : 'Persistent private authentication is not configured. Configure Supabase credentials, SESSION_SECRET, and AUTHORIZED_INVESTOR_EMAIL.',
          code,
        });
        return;
      }
      if (code === 'SETUP_REQUIRED') {
        res.status(409).json({
          error: 'Initialize the sole authorized owner account first.',
          code,
        });
        return;
      }
      loginRateLimiter.recordFailure(rateKey);
      if (code === 'ACCESS_DENIED') {
        res.status(403).json({
          error: 'Account is not authorized for this private workspace.',
          code,
        });
        return;
      }
      if (code === 'MISSING_CREDENTIALS') {
        res.status(401).json({
          error: 'Email and password are required.',
          code,
        });
        return;
      }
      res.status(401).json({
        error: 'Invalid private workspace credentials.',
        code: 'INVALID_CREDENTIALS',
      });
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    revokeSessionRequest(req);
    res.setHeader('Set-Cookie', buildClearSessionCookieHeader(req));
    res.json({ signedOut: true });
  });

  app.get('/api/auth/session', requirePrivateAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  // Protected Dashboard Overview route (live Supabase data or explicit DEMO mode)
  app.get(
    '/api/dashboard/overview',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const modeParam = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const overview = await getDashboardOverview(req.authUser, modeParam);
        res.json(overview);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to load dashboard overview.';
        res.status(500).json({ error: message });
      }
    },
  );

  // Protected Stock Screener endpoints (server-side validation + live/demo separation)
  app.post(
    '/api/screener/run',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const body = (req.body ?? {}) as { mode?: unknown; filters?: unknown };
      const mode = body.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await runScreener(req.authUser, mode, body.filters);
        res.json(result);
      } catch (err) {
        if (err instanceof ScreenerValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to execute stock screener.',
        });
      }
    },
  );

  app.post(
    '/api/screener/export',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const body = (req.body ?? {}) as { mode?: unknown; filters?: unknown };
      const mode = body.mode === 'demo' ? 'demo' : 'live';
      try {
        const exported = await exportScreenerCsv(req.authUser, mode, body.filters);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${exported.filename}"`,
        );
        res.status(200).send(exported.csv);
      } catch (err) {
        if (err instanceof ScreenerValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to export screener CSV.',
        });
      }
    },
  );

  app.get(
    '/api/screener/screens',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      try {
        const screens = await listSavedScreens(req.authUser);
        res.json({ screens });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load saved screens.',
        });
      }
    },
  );

  app.post(
    '/api/screener/screens',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      try {
        const screen = await createSavedScreen(req.authUser, req.body);
        res.status(201).json({ screen });
      } catch (err) {
        if (err instanceof ScreenerValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to save screen.',
        });
      }
    },
  );

  app.put(
    '/api/screener/screens/:id',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      try {
        const screen = await updateSavedScreen(req.authUser, String(req.params.id ?? ''), req.body);
        res.json({ screen });
      } catch (err) {
        if (err instanceof ScreenerValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof ScreenerNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to update saved screen.',
        });
      }
    },
  );

  app.delete(
    '/api/screener/screens/:id',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      try {
        const deleted = await deleteSavedScreen(req.authUser, String(req.params.id ?? ''));
        res.json(deleted);
      } catch (err) {
        if (err instanceof ScreenerValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof ScreenerNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to delete saved screen.',
        });
      }
    },
  );

  // Protected Company Financial Analysis routes (live Supabase statements vs explicit DEMO)
  app.get(
    '/api/financial-analysis/companies',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await listFinancialCompanies(req.authUser, mode);
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load financial companies.',
        });
      }
    },
  );

  app.get(
    '/api/financial-analysis/:companyId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await getCompanyFinancialAnalysis(
          req.authUser,
          mode,
          req.params.companyId,
          req.query.basis,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof FinancialAnalysisValidationError) {
          res.status(400).json({ error: err.message });
          return;
        }
        if (err instanceof FinancialAnalysisNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load company financial analysis.',
        });
      }
    },
  );

  // Protected Company Research & Business/Management Quality routes (Phase 5)
  app.get(
    '/api/company-research/companies',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await listResearchCompanies(req.authUser, mode);
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load research companies.',
        });
      }
    },
  );

  app.get(
    '/api/company-research/:companyId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await getCompanyResearchDossier(req.authUser, mode, req.params.companyId);
        res.json(result);
      } catch (err) {
        if (err instanceof CompanyResearchValidationError) {
          res.status(400).json({ error: err.message });
          return;
        }
        if (err instanceof CompanyResearchNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load company research dossier.',
        });
      }
    },
  );

  app.put(
    '/api/company-research/:companyId/assessment',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const updated = await saveCompanyResearchAssessment(
          req.authUser,
          mode,
          req.params.companyId,
          req.body,
        );
        res.json(updated);
      } catch (err) {
        if (err instanceof CompanyResearchValidationError) {
          res.status(400).json({ error: err.message });
          return;
        }
        if (err instanceof CompanyResearchNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to save quality assessment.',
        });
      }
    },
  );

  app.post(
    '/api/company-research/:companyId/interpret',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as { focusQuestion?: unknown };
      try {
        const interpretation = await interpretCompanyResearchWithGemini(
          req.authUser,
          mode,
          req.params.companyId,
          body.focusQuestion,
        );
        res.json({ interpretation });
      } catch (err) {
        if (err instanceof CompanyResearchValidationError) {
          res.status(400).json({ error: err.message });
          return;
        }
        if (err instanceof CompanyResearchNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        if (err instanceof GeminiNotConfiguredError) {
          res.status(503).json({
            error: err.message,
            code: 'GEMINI_NOT_CONFIGURED',
          });
          return;
        }
        if (err instanceof GeminiUpstreamError) {
          res.status(502).json({
            error: err.message,
            code: 'GEMINI_UPSTREAM_ERROR',
          });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to generate research interpretation.',
        });
      }
    },
  );

  // Protected Phase 6 Intrinsic Valuation Engine endpoints
  app.get(
    '/api/valuation/companies',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await listValuationCompanies(req.authUser, mode);
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load valuation companies.',
        });
      }
    },
  );

  app.get(
    '/api/valuation/:companyId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await getCompanyValuationWorkspace(
          req.authUser,
          mode,
          req.params.companyId,
          req.query.basis,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof ValuationValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof ValuationNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load valuation workspace.',
        });
      }
    },
  );

  app.post(
    '/api/valuation/:companyId/calculate',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await calculateValuationPreview(
          req.authUser,
          mode,
          req.params.companyId,
          req.body,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof ValuationValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof ValuationNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to calculate intrinsic valuation.',
        });
      }
    },
  );

  app.post(
    '/api/valuation/:companyId/models',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await saveValuationModel(
          req.authUser,
          mode,
          req.params.companyId,
          req.body,
        );
        res.status(201).json(result);
      } catch (err) {
        if (err instanceof ValuationValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof ValuationNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to save valuation model.',
        });
      }
    },
  );

  app.delete(
    '/api/valuation/models/:modelId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await deleteValuationModel(req.authUser, mode, req.params.modelId);
        res.json(result);
      } catch (err) {
        if (err instanceof ValuationValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof ValuationNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to delete valuation model.',
        });
      }
    },
  );

  // Protected Phase 7: Integrated Investment Scoring Engine endpoints
  app.get(
    '/api/scoring/companies',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await listScoringCompanies(req.authUser, mode);
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load scoring companies.',
        });
      }
    },
  );

  app.get(
    '/api/scoring/:companyId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await getCompanyInvestmentScoringWorkspace(
          req.authUser,
          mode,
          req.params.companyId,
          req.query.basis,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof InvestmentScoringValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof InvestmentScoringNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to compute investment score.',
        });
      }
    },
  );

  app.post(
    '/api/scoring/:companyId/evaluate',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await evaluateCompanyScoreWithWeights(
          req.authUser,
          mode,
          req.params.companyId,
          req.body,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof InvestmentScoringValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof InvestmentScoringNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to evaluate custom weights.',
        });
      }
    },
  );

  app.post(
    '/api/scoring/:companyId/save',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await saveCompanyInvestmentScore(
          req.authUser,
          mode,
          req.params.companyId,
          req.body,
        );
        res.status(201).json(result);
      } catch (err) {
        if (err instanceof InvestmentScoringValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof InvestmentScoringNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to save investment score.',
        });
      }
    },
  );

  app.delete(
    '/api/scoring/records/:scoreId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await deleteSavedInvestmentScore(
          req.authUser,
          mode,
          req.params.scoreId,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof InvestmentScoringValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof InvestmentScoringNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to delete investment score.',
        });
      }
    },
  );

  app.post(
    '/api/scoring/:companyId/explain',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await explainInvestmentScoreWithAi(
          req.authUser,
          mode,
          req.params.companyId,
          req.body,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof ScoringGeminiNotConfiguredError) {
          res.status(503).json({
            error: err.message,
            code: 'GEMINI_NOT_CONFIGURED',
          });
          return;
        }
        if (err instanceof ScoringGeminiUpstreamError) {
          res.status(502).json({
            error: err.message,
            code: 'GEMINI_UPSTREAM_ERROR',
          });
          return;
        }
        if (err instanceof InvestmentScoringValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof InvestmentScoringNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to explain investment score.',
        });
      }
    },
  );

  // Protected Phase 8 Personal Portfolio Management routes (strict user isolation & CSV import/export)
  app.get(
    '/api/portfolio/workspace',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await getPortfolioWorkspace(
          req.authUser,
          mode,
          req.query.portfolioId,
        );
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load portfolio workspace.',
        });
      }
    },
  );

  app.post(
    '/api/portfolio/portfolios',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await createPortfolio(req.authUser, mode, req.body);
        res.status(201).json(result);
      } catch (err) {
        if (err instanceof PortfolioValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to create portfolio.',
        });
      }
    },
  );

  app.patch(
    '/api/portfolio/portfolios/:portfolioId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await updatePortfolio(
          req.authUser,
          mode,
          req.params.portfolioId,
          req.body,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof PortfolioValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof PortfolioNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to update portfolio.',
        });
      }
    },
  );

  app.delete(
    '/api/portfolio/portfolios/:portfolioId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await deletePortfolio(
          req.authUser,
          mode,
          req.params.portfolioId,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof PortfolioValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof PortfolioNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to delete portfolio.',
        });
      }
    },
  );

  app.post(
    '/api/portfolio/:portfolioId/transactions',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await addPortfolioTransaction(
          req.authUser,
          mode,
          req.params.portfolioId,
          req.body,
        );
        res.status(201).json(result);
      } catch (err) {
        if (err instanceof PortfolioValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof PortfolioNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to record transaction.',
        });
      }
    },
  );

  app.delete(
    '/api/portfolio/transactions/:transactionId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await deletePortfolioTransaction(
          req.authUser,
          mode,
          req.params.transactionId,
          req.query.portfolioId,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof PortfolioValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof PortfolioNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to delete transaction.',
        });
      }
    },
  );

  app.post(
    '/api/portfolio/:portfolioId/import-csv/preview',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as { csvText?: unknown };
      try {
        const preview = await previewPortfolioCsvImport(
          req.authUser,
          mode,
          req.params.portfolioId,
          body.csvText,
        );
        res.json(preview);
      } catch (err) {
        if (err instanceof PortfolioValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof PortfolioNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to preview CSV import.',
        });
      }
    },
  );

  app.post(
    '/api/portfolio/:portfolioId/import-csv/commit',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as { csvText?: unknown };
      try {
        const committed = await commitPortfolioCsvImport(
          req.authUser,
          mode,
          req.params.portfolioId,
          body.csvText,
        );
        res.status(201).json(committed);
      } catch (err) {
        if (err instanceof PortfolioValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof PortfolioNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to commit CSV import.',
        });
      }
    },
  );

  app.get(
    '/api/portfolio/export',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const exported = await exportPortfolioCsv(
          req.authUser,
          mode,
          req.query.portfolioId,
          req.query.type,
        );
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${exported.filename}"`,
        );
        res.status(200).send(exported.csv);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to export portfolio CSV.',
        });
      }
    },
  );

  // Protected Phase 9 Corporate Monitoring & Alerts routes
  app.get(
    '/api/monitoring/workspace',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const workspace = await getMonitoringWorkspace(req.authUser, mode);
        res.json(workspace);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load corporate monitoring workspace.',
        });
      }
    },
  );

  app.post(
    '/api/monitoring/scan',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await runCorporateMonitoringScan(req.authUser, mode);
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to run corporate monitoring scan.',
        });
      }
    },
  );

  app.patch(
    '/api/monitoring/announcements/:eventId/read',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as { isRead?: unknown };
      try {
        const workspace = await setAnnouncementReadStatus(
          req.authUser,
          mode,
          req.params.eventId,
          body.isRead,
        );
        res.json(workspace);
      } catch (err) {
        if (err instanceof MonitoringValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof MonitoringNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to update read status.',
        });
      }
    },
  );

  app.post(
    '/api/monitoring/announcements/mark-all-read',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const workspace = await markAllAnnouncementsRead(req.authUser, mode);
        res.json(workspace);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to mark announcements read.',
        });
      }
    },
  );

  app.put(
    '/api/monitoring/watchlist/:companyId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as { enabled?: unknown };
      try {
        const workspace = await toggleWatchlistCompany(
          req.authUser,
          mode,
          req.params.companyId,
          body.enabled,
        );
        res.json(workspace);
      } catch (err) {
        if (err instanceof MonitoringValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to update watchlist.',
        });
      }
    },
  );

  app.put(
    '/api/monitoring/preferences',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const workspace = await updateAlertPreferences(req.authUser, mode, req.body);
        res.json(workspace);
      } catch (err) {
        if (err instanceof MonitoringValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to update alert preferences.',
        });
      }
    },
  );

  app.post(
    '/api/monitoring/announcements/:eventId/ai-summary',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await summarizeAnnouncementWithAi(
          req.authUser,
          mode,
          req.params.eventId,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof MonitoringGeminiNotConfiguredError) {
          res.status(503).json({ error: err.message, code: 'GEMINI_NOT_CONFIGURED' });
          return;
        }
        if (err instanceof MonitoringGeminiUpstreamError) {
          res.status(502).json({ error: err.message, code: 'GEMINI_UPSTREAM_ERROR' });
          return;
        }
        if (err instanceof MonitoringValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof MonitoringNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to summarize filing.',
        });
      }
    },
  );

  // Protected Verified Data Ingestion & Freshness Monitoring endpoints
  app.get(
    '/api/ingestion/status',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      try {
        const status = await getIngestionStatus(req.authUser);
        res.json(status);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to fetch data ingestion status.',
        });
      }
    },
  );

  app.post(
    '/api/ingestion/run',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const body = (req.body ?? {}) as { jobKey?: unknown };
      const jobKey = typeof body.jobKey === 'string' ? body.jobKey : undefined;
      try {
        const result = await triggerManualIngestion(req.authUser, jobKey);
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to execute ingestion cycle.',
        });
      }
    },
  );

  // Protected Phase 10 AI Research Assistant & Institutional PDF Reports routes
  app.get(
    '/api/research-reports/workspace',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const workspace = await getResearchReportsWorkspace(
          req.authUser,
          mode,
          req.query.companyId,
          req.query.basis,
        );
        res.json(workspace);
      } catch (err) {
        if (err instanceof ResearchReportValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof ResearchReportNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load research reports workspace.',
        });
      }
    },
  );

  app.post(
    '/api/research-reports/assistant',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const turn = await askResearchAssistant(req.authUser, mode, req.body);
        res.json(turn);
      } catch (err) {
        if (err instanceof ReportGeminiNotConfiguredError) {
          res.status(503).json({ error: err.message, code: 'GEMINI_NOT_CONFIGURED' });
          return;
        }
        if (err instanceof ReportGeminiUpstreamError) {
          res.status(502).json({ error: err.message, code: 'GEMINI_UPSTREAM_ERROR' });
          return;
        }
        if (err instanceof ResearchReportValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof ResearchReportNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to run AI Research Assistant.',
        });
      }
    },
  );

  app.post(
    '/api/research-reports/generate',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await generateAndSaveResearchReport(req.authUser, mode, req.body);
        res.status(201).json(result);
      } catch (err) {
        if (err instanceof ReportGeminiNotConfiguredError) {
          res.status(503).json({ error: err.message, code: 'GEMINI_NOT_CONFIGURED' });
          return;
        }
        if (err instanceof ReportGeminiUpstreamError) {
          res.status(502).json({ error: err.message, code: 'GEMINI_UPSTREAM_ERROR' });
          return;
        }
        if (err instanceof ResearchReportValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof ResearchReportNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to generate research report.',
        });
      }
    },
  );

  app.get(
    '/api/research-reports/:reportId/pdf',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const { pdfBuffer, filename } = await getSavedReportPdf(
          req.authUser,
          mode,
          req.params.reportId,
        );
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.status(200).send(pdfBuffer);
      } catch (err) {
        if (err instanceof ResearchReportValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof ResearchReportNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to render report PDF.',
        });
      }
    },
  );

  app.delete(
    '/api/research-reports/:reportId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await deleteSavedResearchReport(
          req.authUser,
          mode,
          req.params.reportId,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof ResearchReportValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof ResearchReportNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to delete research report.',
        });
      }
    },
  );

  // Protected INVESTOR360 Opportunity Desk routes
  app.get(
    '/api/opportunity-desk/workspace',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const workspace = await getOpportunityDeskWorkspace(req.authUser, mode);
        res.json(workspace);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load Opportunity Desk workspace.',
        });
      }
    },
  );

  app.post(
    '/api/opportunity-desk/discover',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = req.body as { config?: unknown } | undefined;
      try {
        const workspace = await runOpportunityDiscovery(req.authUser, mode, body?.config);
        res.json(workspace);
      } catch (err) {
        if (err instanceof OpportunityDeskValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to run opportunity discovery.',
        });
      }
    },
  );

  app.put(
    '/api/opportunity-desk/settings',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const workspace = await updateOpportunityDeskSettings(req.authUser, mode, req.body);
        res.json(workspace);
      } catch (err) {
        if (err instanceof OpportunityDeskValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to update discovery settings.',
        });
      }
    },
  );

  app.post(
    '/api/opportunity-desk/ideas/:ideaId/status',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const workspace = await transitionOpportunityStatus(
          req.authUser,
          mode,
          req.params.ideaId,
          req.body,
        );
        res.json(workspace);
      } catch (err) {
        if (err instanceof OpportunityDeskValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof OpportunityDeskNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to transition opportunity status.',
        });
      }
    },
  );

  app.patch(
    '/api/opportunity-desk/ideas/:ideaId/research',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const workspace = await updateOpportunityResearch(
          req.authUser,
          mode,
          req.params.ideaId,
          req.body,
        );
        res.json(workspace);
      } catch (err) {
        if (err instanceof OpportunityDeskValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof OpportunityDeskNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to update opportunity research.',
        });
      }
    },
  );

  app.delete(
    '/api/opportunity-desk/ideas/:ideaId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const workspace = await deleteUnpublishedOpportunity(
          req.authUser,
          mode,
          req.params.ideaId,
        );
        res.json(workspace);
      } catch (err) {
        if (err instanceof OpportunityDeskValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof OpportunityDeskNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to discard unpublished draft.',
        });
      }
    },
  );

  app.post(
    '/api/opportunity-desk/ideas/:ideaId/assistant',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as { question?: unknown };
      try {
        const brief = await askOpportunityAssistant(
          req.authUser,
          mode,
          req.params.ideaId,
          body.question,
        );
        res.json({ brief });
      } catch (err) {
        if (err instanceof OpportunityGeminiNotConfiguredError) {
          res.status(503).json({ error: err.message, code: 'GEMINI_NOT_CONFIGURED' });
          return;
        }
        if (err instanceof OpportunityGeminiUpstreamError) {
          res.status(502).json({ error: err.message, code: 'GEMINI_UPSTREAM_ERROR' });
          return;
        }
        if (err instanceof OpportunityDeskValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof OpportunityDeskNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to run Opportunity Desk AI Assistant.',
        });
      }
    },
  );

  app.get(
    '/api/opportunity-desk/whatsapp',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const state = await getWhatsAppState(req.authUser, mode);
        res.json(state);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load WhatsApp notification state.',
        });
      }
    },
  );

  app.put(
    '/api/opportunity-desk/whatsapp/consent',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const state = await updateWhatsAppConsent(req.authUser, mode, req.body);
        res.json(state);
      } catch (err) {
        if (err instanceof OpportunityDeskValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to save WhatsApp consent.',
        });
      }
    },
  );

  app.post(
    '/api/opportunity-desk/whatsapp/unsubscribe',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const state = await unsubscribeWhatsApp(req.authUser, mode);
        res.json(state);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to unsubscribe WhatsApp alerts.',
        });
      }
    },
  );

  app.post(
    '/api/opportunity-desk/whatsapp/send-test',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as {
        opportunityId?: string | null;
        category?: string;
        summaryLine?: string;
      };
      try {
        const result = await sendWhatsAppOpportunityAlert(req.authUser, mode, {
          opportunityId: body.opportunityId ?? null,
          category: (body.category ?? 'NEW_OPPORTUNITY') as Parameters<
            typeof sendWhatsAppOpportunityAlert
          >[2]['category'],
          summaryLine: body.summaryLine,
        });
        res.json(result);
      } catch (err) {
        if (err instanceof OpportunityDeskValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to process WhatsApp alert request.',
        });
      }
    },
  );

  // Smart Investment Assistant (onboarding, daily/weekly digests, smart watchlists, Risk Radar, AI comparison, WhatsApp dedup preview)
  app.get(
    '/api/smart-assistant/workspace',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const workspace = await getSmartAssistantWorkspace(req.authUser, mode);
        res.json(workspace);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load Smart Assistant workspace.',
        });
      }
    },
  );

  app.put(
    '/api/smart-assistant/profile',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const profile = await saveSmartAssistantOnboarding(
          req.authUser,
          mode,
          req.body as Parameters<typeof saveSmartAssistantOnboarding>[2],
        );
        res.json(profile);
      } catch (err) {
        if (err instanceof SmartAssistantValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to save assistant preferences.',
        });
      }
    },
  );

  app.post(
    '/api/smart-assistant/watchlist',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const items = await upsertSmartWatchlistItem(
          req.authUser,
          mode,
          req.body as Parameters<typeof upsertSmartWatchlistItem>[2],
        );
        res.json({ items });
      } catch (err) {
        if (err instanceof SmartAssistantValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to save Smart Watchlist rule.',
        });
      }
    },
  );

  app.delete(
    '/api/smart-assistant/watchlist/:itemId',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const itemId = String(req.params.itemId ?? '');
      try {
        const items = await removeSmartWatchlistItem(req.authUser, mode, itemId);
        res.json({ items });
      } catch (err) {
        if (err instanceof SmartAssistantValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof SmartAssistantNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to remove Smart Watchlist rule.',
        });
      }
    },
  );

  app.post(
    '/api/smart-assistant/digests/generate',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as { cadence?: unknown };
      const cadence = body.cadence === 'WEEKLY' ? 'WEEKLY' : 'DAILY';
      try {
        const digest = await generateResearchDigest(req.authUser, mode, cadence);
        res.json(digest);
      } catch (err) {
        if (err instanceof SmartAssistantValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to generate research digest.',
        });
      }
    },
  );

  app.post(
    '/api/smart-assistant/compare',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await compareStocksWithAi(
          req.authUser,
          mode,
          req.body as Parameters<typeof compareStocksWithAi>[2],
        );
        res.json(result);
      } catch (err) {
        if (err instanceof SmartAssistantValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof SmartAssistantNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to compare stocks.',
        });
      }
    },
  );

  app.post(
    '/api/smart-assistant/explain',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await explainResearchPlainLanguage(
          req.authUser,
          mode,
          req.body as Parameters<typeof explainResearchPlainLanguage>[2],
        );
        res.json(result);
      } catch (err) {
        if (err instanceof SmartAssistantValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof SmartAssistantGeminiNotConfiguredError) {
          res.status(503).json({ error: err.message, code: 'GEMINI_NOT_CONFIGURED' });
          return;
        }
        if (err instanceof SmartAssistantGeminiUpstreamError) {
          res.status(502).json({ error: err.message, code: 'GEMINI_UPSTREAM_ERROR' });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to generate explanation.',
        });
      }
    },
  );

  app.post(
    '/api/smart-assistant/whatsapp/dispatch-preview',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await queueSmartWhatsAppDigest(
          req.authUser,
          mode,
          req.body as Parameters<typeof queueSmartWhatsAppDigest>[2],
        );
        res.json(result);
      } catch (err) {
        if (err instanceof SmartAssistantValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to process WhatsApp digest preview.',
        });
      }
    },
  );

  // Automated Market Data Engine & Admin Data Health Dashboard
  app.get(
    '/api/data-health/dashboard',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      try {
        const dashboard = await getDataHealthDashboard(req.authUser);
        res.json(dashboard);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load Data Health dashboard.',
        });
      }
    },
  );

  app.post(
    '/api/data-health/sync',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const body = (req.body ?? {}) as {
        domain?: MarketDataDomain | 'ALL';
        backfillYears?: number;
        incrementalOnly?: boolean;
      };
      try {
        const result = await triggerProviderDomainSync(req.authUser, {
          domain: body.domain ?? 'ALL',
          backfillYears: typeof body.backfillYears === 'number' ? body.backfillYears : 10,
          incrementalOnly: typeof body.incrementalOnly === 'boolean' ? body.incrementalOnly : true,
        });
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to execute provider sync.',
        });
      }
    },
  );

  app.post(
    '/api/data-health/recalculate',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      try {
        const summary = await runPostUpdateRecalculationCascade(req.authUser);
        res.json(summary);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to recalculate derived metrics.',
        });
      }
    },
  );

  app.post(
    '/api/data-health/validate-sample',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const body = (req.body ?? {}) as {
        domain?: MarketDataDomain;
        records?: unknown;
      };
      const domain: MarketDataDomain = body.domain ?? 'FINANCIAL_STATEMENTS';
      try {
        const report = validateProviderSamplePayload(domain, body.records);
        res.json(report);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to validate sample payload.',
        });
      }
    },
  );

  // Institutional Backtesting & Performance Validation Engine
  app.get(
    '/api/backtesting/workspace',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const workspace = await getBacktestingWorkspace(req.authUser, mode);
        res.json(workspace);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load Backtesting workspace.',
        });
      }
    },
  );

  app.post(
    '/api/backtesting/run',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      try {
        const result = await executeStrategyBacktest(
          req.authUser,
          mode,
          (req.body ?? {}) as Partial<BacktestStrategyConfig>,
        );
        res.json(result);
      } catch (err) {
        if (err instanceof BacktestValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Backtest execution failed.',
        });
      }
    },
  );

  app.post(
    '/api/backtesting/strategies/:category/approval',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const category = String(req.params.category ?? '') as OpportunityCategory;
      const body = (req.body ?? {}) as {
        status?: StrategyApprovalStatus;
        rationale?: string;
        overrideAccepted?: boolean;
      };
      try {
        const approval = await transitionStrategyApproval(req.authUser, mode, category, {
          status: body.status ?? 'PENDING_OWNER_APPROVAL',
          rationale: String(body.rationale ?? ''),
          overrideAccepted: Boolean(body.overrideAccepted),
        });
        res.json(approval);
      } catch (err) {
        if (err instanceof BacktestValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof BacktestNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Strategy approval update failed.',
        });
      }
    },
  );

  app.post(
    '/api/backtesting/paper-positions',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as {
        strategyCategory?: OpportunityCategory;
        symbol?: string;
        companyName?: string;
        entryPriceInr?: number;
        quantity?: number;
        stopLossInr?: number | null;
        targetPriceInr?: number | null;
        notes?: string;
      };
      try {
        const pos = createPaperPortfolioPosition(req.authUser, mode, {
          strategyCategory: body.strategyCategory ?? 'LONG_TERM_COMPOUNDERS',
          symbol: String(body.symbol ?? ''),
          companyName: String(body.companyName ?? ''),
          entryPriceInr: Number(body.entryPriceInr),
          quantity: Number(body.quantity),
          stopLossInr: body.stopLossInr ?? null,
          targetPriceInr: body.targetPriceInr ?? null,
          notes: body.notes,
        });
        res.status(201).json(pos);
      } catch (err) {
        if (err instanceof BacktestValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to create paper position.',
        });
      }
    },
  );

  app.post(
    '/api/backtesting/paper-positions/:positionId/close',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as { exitPriceInr?: number };
      try {
        const pos = closePaperPortfolioPosition(
          req.authUser,
          mode,
          String(req.params.positionId ?? ''),
          Number(body.exitPriceInr),
        );
        res.json(pos);
      } catch (err) {
        if (err instanceof BacktestValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        if (err instanceof BacktestNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to close paper position.',
        });
      }
    },
  );

  app.post(
    '/api/backtesting/published-ideas/:ideaId/revisions',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as { revisionNote?: string; newStatus?: string };
      try {
        const rev = appendPublishedIdeaThesisRevision(
          req.authUser,
          mode,
          String(req.params.ideaId ?? ''),
          {
            revisionNote: String(body.revisionNote ?? ''),
            newStatus: body.newStatus,
          },
        );
        res.status(201).json(rev);
      } catch (err) {
        if (err instanceof BacktestValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to append thesis revision.',
        });
      }
    },
  );

  app.post(
    '/api/backtesting/runs/:runId/explain',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const mode = req.query.mode === 'demo' ? 'demo' : 'live';
      const body = (req.body ?? {}) as { question?: string };
      try {
        const explanation = await explainBacktestWithGemini(
          req.authUser,
          mode,
          String(req.params.runId ?? ''),
          body.question,
        );
        res.json(explanation);
      } catch (err) {
        if (err instanceof BacktestGeminiNotConfiguredError) {
          res.status(503).json({ error: err.message });
          return;
        }
        if (err instanceof BacktestNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to generate AI explanation.',
        });
      }
    },
  );

  // Official Meta WhatsApp Business Cloud API Webhooks (HMAC-SHA256 verified)
  app.get('/api/webhooks/whatsapp', (req: Request, res: Response) => {
    const result = handleWebhookChallenge({
      mode: typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : undefined,
      verifyToken:
        typeof req.query['hub.verify_token'] === 'string'
          ? req.query['hub.verify_token']
          : undefined,
      challenge:
        typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : undefined,
    });
    if (result.ok === false) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(200).type('text/plain').send(result.challenge);
  });

  app.post('/api/webhooks/whatsapp', (req: Request, res: Response) => {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!rawBody) {
      res.status(400).json({ error: 'Raw webhook request body required for signature verification.' });
      return;
    }
    const signatureHeader =
      typeof req.headers['x-hub-signature-256'] === 'string'
        ? req.headers['x-hub-signature-256']
        : undefined;
    const result = handleIncomingMetaWebhook({
      rawBody,
      signatureHeader,
      payload: req.body,
    });
    if (result.ok === false) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(200).json(result);
  });

  // Protected WhatsApp Automation Admin & Notification Engine routes
  app.get(
    '/api/whatsapp-automation/dashboard',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      try {
        res.json(getWhatsAppAutomationDashboard(req.authUser));
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to load WhatsApp dashboard.',
        });
      }
    },
  );

  app.patch(
    '/api/whatsapp-automation/settings',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      try {
        res.json(updateAutomationSettings(req.authUser, req.body ?? {}));
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to update settings.',
        });
      }
    },
  );

  app.put(
    '/api/whatsapp-automation/preferences',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const b = (req.body ?? {}) as {
        optedIn?: boolean;
        consentAccepted?: boolean;
        phoneNumber?: string;
        preferredLanguage?: NotificationLanguage;
        frequency?: NotificationFrequency;
        enabledEventTypes?: NotificationEventType[];
        enabledOpportunityCategories?: OpportunityCategory[];
        quietHoursStartIst?: string;
        quietHoursEndIst?: string;
        allowCriticalDuringQuietHours?: boolean;
      };
      try {
        const prefs = updateAutomationPreferences(req.authUser, {
          optedIn: Boolean(b.optedIn),
          consentAccepted: Boolean(b.consentAccepted),
          phoneNumber: b.phoneNumber,
          preferredLanguage: b.preferredLanguage ?? 'en',
          frequency: b.frequency ?? 'DAILY',
          enabledEventTypes: Array.isArray(b.enabledEventTypes) ? b.enabledEventTypes : [],
          enabledOpportunityCategories: Array.isArray(b.enabledOpportunityCategories)
            ? b.enabledOpportunityCategories
            : [],
          quietHoursStartIst: b.quietHoursStartIst ?? '22:00',
          quietHoursEndIst: b.quietHoursEndIst ?? '07:30',
          allowCriticalDuringQuietHours: b.allowCriticalDuringQuietHours,
        });
        res.json(prefs);
      } catch (err) {
        if (err instanceof WhatsAppAutomationValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to save preferences.',
        });
      }
    },
  );

  app.post(
    '/api/whatsapp-automation/unsubscribe',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      res.json(revokeConsentAndCancelQueue(req.authUser, 'MANUAL_UNSUBSCRIBE'));
    },
  );

  app.post(
    '/api/whatsapp-automation/queue/enqueue',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (isWhatsAppSuspendedByEmergencyControl()) {
        res.status(503).json({
          error: 'WhatsApp notifications are suspended by administrator emergency control.',
          code: 'WHATSAPP_SUSPENDED',
        });
        return;
      }
      const b = (req.body ?? {}) as {
        summary?: ResearchSummaryPayload;
        scheduledForIso?: string;
        languageOverride?: NotificationLanguage;
      };
      if (!b.summary || !b.summary.eventType || !b.summary.headline) {
        res.status(400).json({ error: 'Notification summary eventType and headline are required.' });
        return;
      }
      try {
        // Never trust client-asserted approval or freshness flags on HTTP enqueue requests
        const safeSummary: ResearchSummaryPayload = {
          ...b.summary,
          researchApproved: false,
          dataVerifiedAndFresh: false,
        };
        res.status(201).json(
          enqueueNotificationJob(req.authUser, {
            summary: safeSummary,
            scheduledForIso: b.scheduledForIso,
            languageOverride: b.languageOverride,
          }),
        );
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to enqueue notification.',
        });
      }
    },
  );

  app.post(
    '/api/whatsapp-automation/queue/process',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (isWhatsAppSuspendedByEmergencyControl()) {
        res.status(503).json({
          error: 'WhatsApp notification queue processing is suspended by administrator emergency control.',
          code: 'WHATSAPP_SUSPENDED',
        });
        return;
      }
      const waQuota = consumeServiceQuota({
        service: 'WHATSAPP',
        userId: req.authUser.id,
        estimatedCostUsd: 0.005,
      });
      if (!waQuota.allowed) {
        res.status(429).json({ error: waQuota.reason, code: waQuota.code });
        return;
      }
      try {
        res.json(await processNotificationQueue(req.authUser));
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to process notification queue.',
        });
      }
    },
  );

  app.post(
    '/api/whatsapp-automation/campaigns',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const b = (req.body ?? {}) as {
        name?: string;
        eventType?: NotificationEventType;
        language?: NotificationLanguage;
        scheduledForIso?: string;
      };
      try {
        res.status(201).json(
          createScheduledCampaign(req.authUser, {
            name: String(b.name ?? ''),
            eventType: b.eventType ?? 'DAILY_MARKET_BRIEFING',
            language: b.language ?? 'en',
            scheduledForIso: b.scheduledForIso ?? new Date().toISOString(),
          }),
        );
      } catch (err) {
        if (err instanceof WhatsAppAutomationValidationError) {
          res.status(400).json({ error: err.message, errors: err.errors });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to schedule campaign.',
        });
      }
    },
  );

  // Multi-User Platform RBAC, Governance, Compliance, Privacy & Admin Control Centre routes
  app.get('/api/platform/status', (_req: Request, res: Response) => {
    res.json(getPublicPlatformStatus());
  });

  app.post('/api/platform/auth/register', (req: Request, res: Response) => {
    const b = (req.body ?? {}) as { email?: string; password?: string; displayName?: string };
    const result = handlePublicRegistrationRequest({
      email: b.email,
      password: b.password,
      displayName: b.displayName,
      ip: req.ip,
    });
    res.status(result.status).json({ error: result.error, code: result.code });
  });

  app.post('/api/platform/auth/recover-password', async (req: Request, res: Response) => {
    const b = (req.body ?? {}) as { email?: string };
    const result = await handlePasswordRecoveryRequest({ email: b.email, ip: req.ip });
    if (result.ok === false) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.status(200).json(result);
  });

  app.get(
    '/api/platform/admin/dashboard',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(getAdminControlCentreDashboard(req.authUser, req.ip));
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to load Admin Control Centre.' });
      }
    },
  );

  app.patch(
    '/api/platform/admin/users/:userId/role',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as { role?: PlatformRole };
      try {
        res.json(updateUserRole(req.authUser, String(req.params.userId ?? ''), b.role ?? 'INVESTOR'));
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to update user role.' });
      }
    },
  );

  app.patch(
    '/api/platform/admin/governance',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(updatePlatformGovernance(req.authUser, req.body ?? {}));
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to update governance settings.' });
      }
    },
  );

  app.post(
    '/api/platform/admin/mfa/enroll',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(enrollAdminMfa(req.authUser));
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to initiate MFA enrollment.' });
      }
    },
  );

  app.post(
    '/api/platform/admin/mfa/verify',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as { code?: string };
      try {
        res.json(verifyAndActivateAdminMfa(req.authUser, String(b.code ?? '')));
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to verify MFA code.' });
      }
    },
  );

  app.post(
    '/api/platform/sessions/:sessionId/revoke',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(revokeUserSession(req.authUser, String(req.params.sessionId ?? '')));
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to revoke session.' });
      }
    },
  );

  app.post(
    '/api/platform/research',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as {
        symbol?: string;
        companyName?: string;
        title?: string;
        summary?: string;
        classification?: ResearchClassification;
        methodologyDisclosure?: string;
        conflictOfInterestDisclosure?: string;
        riskDisclosure?: string;
        historicalPerformanceRef?: string | null;
      };
      try {
        res.status(201).json(
          createResearchPublicationDraft(req.authUser, {
            symbol: String(b.symbol ?? ''),
            companyName: String(b.companyName ?? ''),
            title: String(b.title ?? ''),
            summary: String(b.summary ?? ''),
            classification: b.classification,
            methodologyDisclosure: b.methodologyDisclosure,
            conflictOfInterestDisclosure: b.conflictOfInterestDisclosure,
            riskDisclosure: b.riskDisclosure,
            historicalPerformanceRef: b.historicalPerformanceRef,
          }),
        );
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to create research draft.' });
      }
    },
  );

  app.post(
    '/api/platform/research/:publicationId/transition',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as {
        toStatus?: ResearchWorkflowStatus;
        note?: string;
        withdrawnReason?: string | null;
      };
      if (b.toStatus === 'PUBLISHED' && isResearchPublicationSuspended()) {
        res.status(503).json({
          error: 'Research publication is suspended by administrator emergency control.',
          code: 'RESEARCH_PUBLICATION_SUSPENDED',
        });
        return;
      }
      try {
        res.json(
          transitionResearchPublication(req.authUser, String(req.params.publicationId ?? ''), {
            toStatus: b.toStatus ?? 'RESEARCH_REVIEW',
            note: b.note,
            withdrawnReason: b.withdrawnReason,
          }),
        );
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to transition research publication.' });
      }
    },
  );

  app.post(
    '/api/platform/grievances',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as {
        subject?: string;
        description?: string;
        category?: InvestorGrievanceRecord['category'];
      };
      try {
        res.status(201).json(
          fileInvestorGrievance(req.authUser, {
            subject: String(b.subject ?? ''),
            description: String(b.description ?? ''),
            category: b.category ?? 'OTHER',
          }),
        );
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to file investor grievance.' });
      }
    },
  );

  app.patch(
    '/api/platform/grievances/:grievanceId',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as { status?: GrievanceStatus; resolutionNote?: string };
      try {
        res.json(
          updateInvestorGrievanceStatus(req.authUser, String(req.params.grievanceId ?? ''), {
            status: b.status ?? 'UNDER_REVIEW',
            resolutionNote: b.resolutionNote,
          }),
        );
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to update grievance.' });
      }
    },
  );

  app.post(
    '/api/platform/privacy/consent',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as {
        consentType?: UserConsentRecord['consentType'];
        policyVersion?: string;
        granted?: boolean;
        consentText?: string;
      };
      try {
        res.status(201).json(
          recordUserConsent(req.authUser, {
            consentType: b.consentType ?? 'GENERAL_RESEARCH_DISCLAIMER',
            policyVersion: String(b.policyVersion ?? '1.0'),
            granted: Boolean(b.granted),
            consentText: String(b.consentText ?? ''),
          }),
        );
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to record consent.' });
      }
    },
  );

  app.get(
    '/api/platform/privacy/export',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const targetUserId =
        typeof req.query.userId === 'string' ? req.query.userId : undefined;
      try {
        res.json(exportPersonalDataForUser(req.authUser, targetUserId));
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to export personal data.' });
      }
    },
  );

  app.post(
    '/api/platform/privacy/delete-request',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as { confirmationText?: string };
      try {
        res.status(201).json(requestAccountDeletion(req.authUser, String(b.confirmationText ?? '')));
      } catch (err) {
        if (err instanceof PlatformRbacError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to submit account deletion request.' });
      }
    },
  );

  // Protected server-side Gemini AI research synthesis endpoint (foundation contract for Module 09)
  app.post(
    '/api/ai/research-brief',
    requirePrivateAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const aiQuota = consumeServiceQuota({
        service: 'GEMINI_API',
        userId: req.authUser.id,
        estimatedCostUsd: 0.005,
      });
      if (!aiQuota.allowed) {
        res.status(429).json({ error: aiQuota.reason, code: aiQuota.code });
        return;
      }
      const body = req.body as {
        symbol?: unknown;
        exchange?: unknown;
        thesisPrompt?: unknown;
      } | null;

      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Request body must be a JSON object.' });
        return;
      }

      const symbol = typeof body.symbol === 'string' ? body.symbol.trim().toUpperCase() : '';
      const exchange = body.exchange === 'NSE' || body.exchange === 'BSE' ? body.exchange : null;
      const thesisPrompt = typeof body.thesisPrompt === 'string' ? body.thesisPrompt.trim() : '';

      if (!symbol || symbol.length > 24 || !/^[A-Z0-9._-]+$/.test(symbol)) {
        res.status(400).json({ error: 'Provide a valid NSE or BSE ticker symbol.' });
        return;
      }

      if (!exchange) {
        res.status(400).json({ error: 'Exchange must be either NSE or BSE.' });
        return;
      }

      if (!thesisPrompt || thesisPrompt.length < 10 || thesisPrompt.length > 2000) {
        res.status(400).json({
          error: 'Research prompt must be between 10 and 2000 characters.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini server integration is not configured yet.',
          code: 'GEMINI_NOT_CONFIGURED',
        });
        return;
      }

      try {
        const response = await ai.models.generateContent({
          model: DEFAULT_GEMINI_MODEL,
          contents: [
            `Instrument: ${exchange}:${symbol}`,
            `Research Question: ${thesisPrompt}`,
            'Constraint: Provide an analytical research framework only. Do not invent or fabricate live share prices, market caps, or unpublished quarterly figures.',
          ].join('\n'),
          config: {
            systemInstruction:
              'You are an institutional Indian equity research analyst covering NSE and BSE listed companies for long-term fundamental investors. Structure responses concisely with Investment Thesis Pillars, Key Financial Metrics to Verify, and Governance/Capital Allocation Checks. Never fabricate live prices or financial figures.',
          },
        });

        res.json({
          symbol,
          exchange,
          model: DEFAULT_GEMINI_MODEL,
          brief: response.text ?? '',
          generatedAt: new Date().toISOString(),
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upstream Gemini request failed.';
        res.status(502).json({
          error: message,
          code: 'GEMINI_UPSTREAM_ERROR',
        });
      }
    },
  );

  // =========================================================================
  // Controlled Private Beta Program Routes
  // Public registration, regulated recommendations, personalised advice, and
  // paid services remain strictly LOCKED OFF.
  // =========================================================================
  app.get('/api/beta/status', (_req: Request, res: Response) => {
    res.json(getPublicBetaStatus());
  });

  app.post('/api/beta/invites/verify', (req: Request, res: Response) => {
    const b = (req.body ?? {}) as { inviteCode?: string; email?: string };
    try {
      res.json(
        verifyInviteCodePublic({
          inviteCode: String(b.inviteCode ?? ''),
          email: String(b.email ?? ''),
          ip: req.ip,
        }),
      );
    } catch (err) {
      if (err instanceof BetaProgramError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unable to verify invite code.' });
    }
  });

  app.post('/api/beta/request-access', (req: Request, res: Response) => {
    const b = (req.body ?? {}) as {
      email?: string;
      displayName?: string;
      investorNote?: string;
      inviteCode?: string;
    };
    try {
      res.status(201).json(
        submitBetaAccessRequest({
          email: String(b.email ?? ''),
          displayName: b.displayName,
          investorNote: b.investorNote,
          inviteCode: b.inviteCode,
          ip: req.ip,
        }),
      );
    } catch (err) {
      if (err instanceof BetaProgramError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unable to submit beta access request.' });
    }
  });

  app.get(
    '/api/beta/onboarding-state',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      registerActiveBetaUser(req.authUser);
      res.json(getOnboardingState(req.authUser));
    },
  );

  app.post(
    '/api/beta/onboarding-complete',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as {
        horizonPreference?: BetaOnboardingState['horizonPreference'];
        riskTolerance?: BetaOnboardingState['riskTolerance'];
        complianceAcknowledged?: boolean;
      };
      try {
        res.json(
          completeSimplifiedOnboarding(req.authUser, {
            horizonPreference: b.horizonPreference ?? 'LONG_TERM',
            riskTolerance: b.riskTolerance ?? 'MODERATE',
            complianceAcknowledged: Boolean(b.complianceAcknowledged),
          }),
        );
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to save onboarding preferences.' });
      }
    },
  );

  app.post(
    '/api/beta/feedback',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as {
        type?: FeedbackType;
        severity?: FeedbackSeverity;
        moduleId?: string;
        title?: string;
        description?: string;
        contactOptIn?: boolean;
      };
      try {
        res.status(201).json(
          submitBetaFeedback(req.authUser, {
            type: b.type ?? 'GENERAL_FEEDBACK',
            severity: b.severity,
            moduleId: b.moduleId,
            title: String(b.title ?? ''),
            description: String(b.description ?? ''),
            contactOptIn: Boolean(b.contactOptIn),
          }),
        );
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to submit feedback.' });
      }
    },
  );

  app.post(
    '/api/beta/survey',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as {
        csatScore?: number;
        npsScore?: number;
        easeOfUseScore?: number;
        mostValuableModule?: string;
        comment?: string;
      };
      try {
        res.status(201).json(
          submitSatisfactionSurvey(req.authUser, {
            csatScore: Number(b.csatScore),
            npsScore: Number(b.npsScore),
            easeOfUseScore: Number(b.easeOfUseScore),
            mostValuableModule: b.mostValuableModule,
            comment: b.comment,
          }),
        );
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to submit survey.' });
      }
    },
  );

  app.post(
    '/api/beta/analytics/event',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as {
        eventType?: BetaAnalyticsEventType;
        moduleId?: string;
        metadataSafe?: Record<string, unknown>;
      };
      try {
        const record = recordPrivacyAnalyticsEvent(req.authUser, {
          eventType: b.eventType ?? 'SESSION_ACTIVE',
          moduleId: b.moduleId,
          metadataSafe: b.metadataSafe,
        });
        res.status(202).json({ recorded: Boolean(record) });
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to record analytics event.' });
      }
    },
  );

  app.get(
    '/api/beta/admin/dashboard',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(getBetaManagementDashboard(req.authUser, req.ip));
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to load Beta Management Dashboard.' });
      }
    },
  );

  app.patch(
    '/api/beta/admin/environment',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as Record<string, unknown> & {
        environment?: DeploymentEnvironment;
      };
      try {
        res.json(updateEnvironmentFlags(req.authUser, b, req.ip));
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to update environment flags.' });
      }
    },
  );

  app.patch(
    '/api/beta/admin/limits',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(updateUsageQuotas(req.authUser, req.body ?? {}, req.ip));
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to update usage quotas.' });
      }
    },
  );

  app.patch(
    '/api/beta/admin/emergency',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(updateEmergencyControls(req.authUser, req.body ?? {}, req.ip));
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to update emergency controls.' });
      }
    },
  );

  app.post(
    '/api/beta/admin/invites',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as {
        emailRestriction?: string | null;
        note?: string;
        expiresInDays?: number;
      };
      try {
        res.status(201).json(createBetaInvite(req.authUser, b, req.ip));
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to generate beta invite.' });
      }
    },
  );

  app.post(
    '/api/beta/admin/invites/:inviteId/revoke',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(revokeBetaInvite(req.authUser, String(req.params.inviteId ?? ''), req.ip));
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to revoke beta invite.' });
      }
    },
  );

  app.post(
    '/api/beta/admin/requests/:requestId/decision',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as {
        decision?: 'APPROVE' | 'REJECT' | 'REVOKE';
        reviewNote?: string;
      };
      try {
        res.json(
          decideBetaAccessRequest(
            req.authUser,
            String(req.params.requestId ?? ''),
            {
              decision: b.decision === 'APPROVE' || b.decision === 'REVOKE' ? b.decision : 'REJECT',
              reviewNote: b.reviewNote,
            },
            req.ip,
          ),
        );
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to process beta access request.' });
      }
    },
  );

  app.patch(
    '/api/beta/admin/feedback/:feedbackId',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as { status?: FeedbackStatus; adminNote?: string };
      try {
        res.json(
          triageBetaFeedback(
            req.authUser,
            String(req.params.feedbackId ?? ''),
            { status: b.status ?? 'TRIAGED', adminNote: b.adminNote },
            req.ip,
          ),
        );
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to update feedback status.' });
      }
    },
  );

  app.post(
    '/api/beta/admin/health/run',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        // Ensure admin access before exposing diagnostics
        getBetaManagementDashboard(req.authUser, req.ip);
        res.json(runAutomatedHealthChecks());
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to run automated health checks.' });
      }
    },
  );

  app.post(
    '/api/beta/admin/backups/snapshot',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const b = (req.body ?? {}) as { label?: string };
      try {
        res.status(201).json(createConfigSnapshot(req.authUser, String(b.label ?? ''), req.ip));
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to create configuration snapshot.' });
      }
    },
  );

  app.post(
    '/api/beta/admin/backups/:snapshotId/rollback',
    requirePrivateAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(
          rollbackToConfigSnapshot(req.authUser, String(req.params.snapshotId ?? ''), req.ip),
        );
      } catch (err) {
        if (err instanceof BetaProgramError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Unable to rollback configuration snapshot.' });
      }
    },
  );

  // Redacted global error logger for unexpected API exceptions
  app.use((err: Error, req: Request, res: Response, _next: express.NextFunction) => {
    const correlationId = String(req.headers['x-request-id'] || `err-${Date.now()}`);
    recordAppLog({
      level: 'ERROR',
      source: req.path,
      correlationId,
      message: err.message || 'Unhandled server error',
      statusCode: 500,
    });
    if (!res.headersSent) {
      res.status(500).json({
        error: 'An unexpected server error occurred.',
        correlationId,
      });
    }
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use('/api', (_req: Request, res: Response) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Application build artifacts not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`INVESTOR360 server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start INVESTOR360 server:', err);
  process.exit(1);
});
