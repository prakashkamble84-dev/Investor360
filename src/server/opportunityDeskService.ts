import crypto from 'node:crypto';
import type { DashboardDataMode } from '../types/market.ts';
import type {
  InvestmentHorizon,
  OpportunityAiAssistantBrief,
  OpportunityCategory,
  OpportunityCorporateActionFactor,
  OpportunityDeskWorkspaceResponse,
  OpportunityDiscoveryConfig,
  OpportunityMonitoringUpdate,
  OpportunityRecord,
  OpportunityStatus,
  OpportunityStatusHistoryEntry,
  TransitionOpportunityPayload,
  UpdateOpportunityResearchPayload,
  UpdateWhatsAppConsentPayload,
  WhatsAppConsentPreferences,
  WhatsAppDeliveryLogEntry,
  WhatsAppNotificationCategory,
  WhatsAppWorkspaceState,
} from '../types/opportunityDesk.ts';
import type { ScreenerStockRow } from '../types/screener.ts';
import {
  canDeleteOpportunity,
  computeOpportunityPerformance,
  DEFAULT_DISCOVERY_CONFIG,
  discoverAndRankOpportunities,
  getCategoryMeta,
  OPPORTUNITY_CATEGORIES,
  summarizeOpportunityPerformance,
  validateDiscoveryConfig,
  validateOpportunityTransition,
  type OpportunityCandidateInput,
} from '../utils/opportunityDeskEngine.ts';
import {
  buildWhatsAppTemplatePayload,
  canSendWhatsAppNotification,
  DEFAULT_WHATSAPP_CONSENT_TEXT,
  getWhatsAppPlatformConfigStatus,
  maskPhoneNumber,
  normalizeE164Phone,
  resolveTemplateName,
  WHATSAPP_NOTIFICATION_CATEGORIES,
} from '../utils/whatsappEngine.ts';
import { evaluateDataSafetyGate } from '../utils/marketDataEngine.ts';
import { getCompanyResearchDossier } from './companyResearchService.ts';
import { getCompanyFinancialAnalysis } from './financialAnalysisService.ts';
import { getGeminiClient, isGeminiConfigured } from './geminiClient.ts';
import { getCompanyInvestmentScoringWorkspace } from './investmentScoringService.ts';
import { getMonitoringWorkspace } from './monitoringService.ts';
import { runScreener } from './screenerService.ts';
import {
  executeAuthorizedServiceRoleOp,
  isSupabaseAdminConfigured,
  isUuid,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';
import { getCompanyValuationWorkspace } from './valuationService.ts';

export const OPPORTUNITY_GEMINI_MODEL = 'gemini-helium' as const;

export class OpportunityDeskValidationError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(errors[0] ?? 'Invalid Opportunity Desk request.');
    this.name = 'OpportunityDeskValidationError';
    this.errors = errors;
  }
}

export class OpportunityDeskNotFoundError extends Error {
  constructor(message = 'Opportunity record not found.') {
    super(message);
    this.name = 'OpportunityDeskNotFoundError';
  }
}

export class OpportunityGeminiNotConfiguredError extends Error {
  constructor(message = 'Gemini server integration is not configured yet.') {
    super(message);
    this.name = 'OpportunityGeminiNotConfiguredError';
  }
}

export class OpportunityGeminiUpstreamError extends Error {
  constructor(message = 'Upstream Gemini research assistant request failed.') {
    super(message);
    this.name = 'OpportunityGeminiUpstreamError';
  }
}

interface WorkspaceSessionState {
  config: OpportunityDiscoveryConfig;
  lastDiscoveryRunAt: string | null;
  records: OpportunityRecord[];
  whatsappPrefs: WhatsAppConsentPreferences;
  whatsappLogs: WhatsAppDeliveryLogEntry[];
}

const workspaceStore = new Map<string, WorkspaceSessionState>();

export function resetOpportunityDeskStoreForTesting(): void {
  workspaceStore.clear();
}

function storeKey(principalId: string, mode: DashboardDataMode): string {
  return `${principalId}:${mode}`;
}

function defaultWhatsAppPrefs(): WhatsAppConsentPreferences {
  return {
    optedIn: false,
    recipientPhoneMasked: null,
    recipientPhoneE164: null,
    enabledCategories: [],
    consentText: null,
    consentRecordedAt: null,
    unsubscribedAt: null,
    templateOverrides: {},
    updatedAt: null,
  };
}

function ensureSessionState(principalId: string, mode: DashboardDataMode): WorkspaceSessionState {
  const key = storeKey(principalId, mode);
  const existing = workspaceStore.get(key);
  if (existing) return existing;
  const fresh: WorkspaceSessionState = {
    config: { ...DEFAULT_DISCOVERY_CONFIG, defaultHorizons: { ...DEFAULT_DISCOVERY_CONFIG.defaultHorizons } },
    lastDiscoveryRunAt: null,
    records: [],
    whatsappPrefs: defaultWhatsAppPrefs(),
    whatsappLogs: [],
  };
  workspaceStore.set(key, fresh);
  return fresh;
}

function canUseSupabasePersistence(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
): boolean {
  return (
    mode === 'live' &&
    isSupabaseAdminConfigured() &&
    principal.provider === 'supabase' &&
    isUuid(principal.id)
  );
}

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /does not exist|schema cache|opportunity_records|whatsapp_notification_preferences/i.test(
      error.message ?? '',
    )
  );
}

function parseOptionalNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : null;
}

function parseStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((s) => s.length > 0);
}

function validateId(raw: unknown, label = 'Opportunity identifier'): string {
  if (typeof raw !== 'string') {
    throw new OpportunityDeskValidationError([`${label} is required.`]);
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    throw new OpportunityDeskValidationError([`Invalid ${label.toLowerCase()}.`]);
  }
  return trimmed;
}

function emptyCategoryCounts(): Record<OpportunityCategory, number> {
  return {
    SHORT_TERM: 0,
    SWING: 0,
    LONG_TERM_COMPOUNDERS: 0,
    MULTIBAGGER_WATCHLIST: 0,
    UNDERVALUED: 0,
    DIVIDEND: 0,
    TURNAROUND: 0,
  };
}

function emptyStatusCounts(): Record<OpportunityStatus, number> {
  return {
    NEW: 0,
    ACTIVE: 0,
    UNDER_REVIEW: 0,
    DOWNGRADED: 0,
    EXITED: 0,
    THESIS_BROKEN: 0,
  };
}

function recomputeRecordsRankAndPerformance(
  records: OpportunityRecord[],
  benchmarkSymbol: string,
  livePricesByCompany: Map<string, { price: number | null; tier: OpportunityRecord['priceDataTier']; source: string | null; updatedAt: string | null }>,
): OpportunityRecord[] {
  const updated = records.map((rec) => {
    const live = livePricesByCompany.get(rec.companyId);
    const lastPriceInr = live ? live.price : rec.lastPriceInr;
    const priceDataTier = live ? live.tier : rec.priceDataTier;
    const marketDataSource = live ? live.source : rec.marketDataSource;
    const marketDataUpdatedAt = live ? live.updatedAt : rec.marketDataUpdatedAt;

    const perf = computeOpportunityPerformance(
      {
        status: rec.status,
        isPublished: rec.isPublished,
        originalEntryPriceInr: rec.originalEntryPriceInr,
        originalPublishedAt: rec.originalPublishedAt,
        originalBenchmarkPrice: rec.originalBenchmarkPrice,
        lastPriceInr,
        exitPriceInr: rec.exitPriceInr,
        exitedAt: rec.exitedAt,
        exitBenchmarkPrice: rec.exitBenchmarkPrice,
        corporateActions: rec.corporateActions,
      },
      benchmarkSymbol,
      null,
    );

    return {
      ...rec,
      lastPriceInr,
      priceDataTier,
      marketDataSource,
      marketDataUpdatedAt,
      performance: perf,
    };
  });

  updated.sort((a, b) => {
    if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
    return a.companyName.localeCompare(b.companyName);
  });

  return updated.map((rec, idx) => ({
    ...rec,
    rankPosition: idx + 1,
  }));
}

async function gatherEnrichedCandidateInputs(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
  config: OpportunityDiscoveryConfig,
): Promise<{
  candidates: OpportunityCandidateInput[];
  latestUpdates: OpportunityMonitoringUpdate[];
  upcomingEvents: OpportunityMonitoringUpdate[];
  stockRowsByCompany: Map<string, ScreenerStockRow>;
}> {
  const screener = await runScreener(principal, mode, {
    search: '',
    exchangeScope: config.exchangeScope,
    sector: 'ALL',
    marketCapCategory: 'ALL',
    dataTier: 'ALL',
    marketCapMinCr: null,
    marketCapMaxCr: null,
    peMin: null,
    peMax: null,
    pbMin: null,
    pbMax: null,
    roeMinPct: null,
    roeMaxPct: null,
    roceMinPct: null,
    roceMaxPct: null,
    debtToEquityMin: null,
    debtToEquityMax: null,
    revenueGrowthMinPct: null,
    revenueGrowthMaxPct: null,
    profitGrowthMinPct: null,
    profitGrowthMaxPct: null,
    customCriteria: [],
    sortBy: 'marketCapCr',
    sortDir: 'desc',
  });

  const stockRowsByCompany = new Map(screener.rows.map((row) => [row.id, row]));

  let monitoringAnnouncements: Awaited<ReturnType<typeof getMonitoringWorkspace>>['announcements'] = [];
  try {
    const mon = await getMonitoringWorkspace(principal, mode);
    monitoringAnnouncements = mon.announcements;
  } catch {
    monitoringAnnouncements = [];
  }

  const eventsByCompany = new Map<string, typeof monitoringAnnouncements>();
  const nowIso = new Date().toISOString().slice(0, 10);
  const latestUpdates: OpportunityMonitoringUpdate[] = [];
  const upcomingEvents: OpportunityMonitoringUpdate[] = [];

  for (const ann of monitoringAnnouncements) {
    const arr = eventsByCompany.get(ann.companyId) ?? [];
    arr.push(ann);
    eventsByCompany.set(ann.companyId, arr);

    const isUpcoming = ann.publishedDate > nowIso || /agm|egm|results.*date|board meeting/i.test(ann.headline);
    const mapped: OpportunityMonitoringUpdate = {
      id: ann.id,
      companyId: ann.companyId,
      companyName: ann.companyName,
      tickerLabel: ann.tickerLabel,
      exchange: ann.exchange,
      categoryLabel: ann.category.replace(/_/g, ' '),
      importance: ann.importance,
      headline: ann.headline,
      publishedDate: ann.publishedDate,
      sourceName: ann.sourceName,
      filingUrl: ann.filingUrl,
      isUpcoming,
    };
    if (isUpcoming && upcomingEvents.length < 8) {
      upcomingEvents.push(mapped);
    } else if (latestUpdates.length < 10) {
      latestUpdates.push(mapped);
    }
  }

  const selectedRows = screener.rows.slice(0, 20);
  const candidates: OpportunityCandidateInput[] = await Promise.all(
    selectedRows.map(async (row) => {
      const companyEvents = eventsByCompany.get(row.id) ?? [];
      const [finRes, dossierRes, valRes, scoreRes] = await Promise.allSettled([
        getCompanyFinancialAnalysis(principal, mode, row.id, 'CONSOLIDATED'),
        getCompanyResearchDossier(principal, mode, row.id),
        getCompanyValuationWorkspace(principal, mode, row.id, 'CONSOLIDATED'),
        getCompanyInvestmentScoringWorkspace(principal, mode, row.id, 'CONSOLIDATED'),
      ]);

      const fin = finRes.status === 'fulfilled' ? finRes.value : null;
      const dossier = dossierRes.status === 'fulfilled' ? dossierRes.value : null;
      const val = valRes.status === 'fulfilled' ? valRes.value : null;
      const score = scoreRes.status === 'fulfilled' ? scoreRes.value : null;

      const annualCount = fin?.annualStatements.length ?? 0;
      const latestAnnual = annualCount > 0 ? fin!.annualStatements[annualCount - 1] : null;
      const prevAnnual = annualCount > 1 ? fin!.annualStatements[annualCount - 2] : null;

      const latestFcf = latestAnnual?.freeCashFlowCr ?? null;
      const hasPositiveFcf = latestFcf === null ? null : latestFcf > 0;
      const latestPat = latestAnnual?.patCr ?? null;
      const fcfConversionPct =
        latestFcf !== null && latestPat !== null && latestPat > 0
          ? Math.round((latestFcf / latestPat) * 1000) / 10
          : null;

      const latestShareholding =
        fin && fin.shareholdingPatterns.length > 0
          ? fin.shareholdingPatterns[fin.shareholdingPatterns.length - 1]
          : null;

      const governanceRedFlags = (dossier?.governanceRedFlags ?? []).map((f) => f.title);

      const hasVerifiedDividendEvent = companyEvents.some(
        (e) => e.category === 'DIVIDEND' || /dividend/i.test(e.headline),
      );
      const hasRecentMaterialEvent = companyEvents.some(
        (e) => e.importance === 'CRITICAL' || e.importance === 'HIGH' || e.category === 'QUARTERLY_ANNUAL_RESULTS',
      );
      const turnaroundProfitRecovery =
        prevAnnual?.patCr !== null &&
        prevAnnual?.patCr !== undefined &&
        latestPat !== null &&
        latestPat > prevAnnual.patCr &&
        (prevAnnual.patCr <= 0 || ((latestPat - prevAnnual.patCr) / Math.abs(prevAnnual.patCr)) * 100 >= 25);
      const turnaroundDeleveraging =
        prevAnnual?.totalDebtCr !== null &&
        prevAnnual?.totalDebtCr !== undefined &&
        latestAnnual?.totalDebtCr !== null &&
        latestAnnual?.totalDebtCr !== undefined &&
        prevAnnual.totalDebtCr > 0 &&
        latestAnnual.totalDebtCr < prevAnnual.totalDebtCr * 0.85;
      const hasTurnaroundSignal = Boolean(
        turnaroundProfitRecovery ||
          turnaroundDeleveraging ||
          companyEvents.some((e) => e.category === 'MANAGEMENT_CHANGE' || /restructur|turnaround/i.test(e.headline)),
      );

      const corporateActions: OpportunityCorporateActionFactor[] = [];
      for (const ev of companyEvents) {
        if (ev.category === 'SPLIT_BONUS') {
          const match = ev.headline.match(/(\d+)\s*:\s*(\d+)/);
          if (match) {
            const num = Number(match[1]);
            const den = Number(match[2]);
            if (Number.isFinite(num) && Number.isFinite(den) && num > 0 && den > 0) {
              corporateActions.push({
                actionType: /bonus/i.test(ev.headline) ? 'BONUS' : 'SPLIT',
                effectiveDate: ev.publishedDate,
                ratioNumerator: num,
                ratioDenominator: den,
                note: ev.headline,
              });
            }
          }
        }
      }

      const activeCalc = val?.calculation ?? null;
      const activeEval = score?.evaluation ?? null;

      return {
        companyId: row.id,
        isin: row.isin,
        nseSymbol: row.nseSymbol,
        bseScripCode: row.bseScripCode,
        primaryExchange: row.primaryExchange,
        companyName: row.companyName,
        sector: row.sector,
        industry: row.industry,
        marketCapCr: row.marketCapCr,
        marketCapCategory: row.marketCapCategory,
        lastPriceInr: row.lastPriceInr,
        peRatio: row.peRatio,
        pbRatio: row.pbRatio,
        roePct: row.roePct,
        rocePct: row.rocePct,
        debtToEquity: row.debtToEquity,
        revenueGrowthPct: row.revenueGrowthPct,
        profitGrowthPct: row.profitGrowthPct,
        priceDataTier: row.priceDataTier,
        marketDataSource: row.marketDataSource,
        marketDataUpdatedAt: row.marketDataUpdatedAt,
        fundamentalSource: row.fundamentalSource,
        fundamentalUpdatedAt: row.fundamentalUpdatedAt,
        fiscalYear: row.fiscalYear,
        accountingBasis: row.accountingBasis,
        annualStatementsCount: annualCount,
        hasPositiveFcf,
        fcfConversionPct,
        promoterPledgedPct: latestShareholding?.promoterPledgedPct ?? null,
        governanceRedFlags,
        recentCatalystHeadlines: companyEvents.slice(0, 3).map((e) => e.headline),
        hasVerifiedDividendEvent,
        hasRecentMaterialEvent,
        hasTurnaroundSignal,
        scores: {
          businessQualityScore: activeEval?.businessQuality.score ?? null,
          financialStrengthScore: activeEval?.financialStrength.score ?? null,
          valuationAttractivenessScore: activeEval?.valuationAttractiveness.score ?? null,
          compositeScore: activeEval?.compositeScore ?? null,
          dataCoveragePct: activeEval?.overallDataCoveragePct ?? null,
          totalPenaltyPoints: activeEval?.totalPenaltyPoints ?? 0,
          ratingLabel: activeEval?.rating ?? null,
        },
        valuation: {
          methodology: activeCalc?.primaryMethodology ?? null,
          intrinsicValueLowInr: activeCalc?.scenarios.CONSERVATIVE.primaryIntrinsicValuePerShareInr ?? null,
          intrinsicValueBaseInr: activeCalc?.scenarios.BASE.primaryIntrinsicValuePerShareInr ?? null,
          intrinsicValueHighInr: activeCalc?.scenarios.OPTIMISTIC.primaryIntrinsicValuePerShareInr ?? null,
          marginOfSafetyPct: activeCalc?.scenarios.BASE.primaryMarginOfSafetyPct ?? null,
          verdict: activeCalc?.scenarios.BASE.primaryVerdict ?? 'UNAVAILABLE',
        },
        corporateActions,
        isDemo: row.isDemo,
      };
    }),
  );

  return { candidates, latestUpdates, upcomingEvents, stockRowsByCompany };
}

function buildRecordFromDiscovered(
  input: OpportunityCandidateInput,
  discovered: ReturnType<typeof discoverAndRankOpportunities>[number],
  benchmarkSymbol: string,
  nowIso: string,
): OpportunityRecord {
  const id = `opp_${crypto.randomUUID().slice(0, 12)}`;
  const performance = computeOpportunityPerformance(
    {
      status: 'NEW',
      isPublished: false,
      originalEntryPriceInr: null,
      originalPublishedAt: null,
      originalBenchmarkPrice: null,
      lastPriceInr: input.lastPriceInr,
      exitPriceInr: null,
      exitedAt: null,
      exitBenchmarkPrice: null,
      corporateActions: input.corporateActions,
    },
    benchmarkSymbol,
    null,
  );

  return {
    id,
    companyId: input.companyId,
    isin: input.isin,
    nseSymbol: input.nseSymbol,
    bseScripCode: input.bseScripCode,
    primaryExchange: input.primaryExchange,
    companyName: input.companyName,
    sector: input.sector,
    industry: input.industry,
    marketCapCr: input.marketCapCr,
    category: discovered.category,
    horizon: discovered.horizon,
    status: 'NEW',
    isPublished: false,
    riskLevel: discovered.riskLevel,
    riskReasons: discovered.riskReasons,
    rankScore: discovered.rankScore,
    rankPosition: null,
    lastPriceInr: input.lastPriceInr,
    priceDataTier: input.priceDataTier,
    marketDataSource: input.marketDataSource,
    marketDataUpdatedAt: input.marketDataUpdatedAt,
    fundamentalSource: input.fundamentalSource,
    fundamentalUpdatedAt: input.fundamentalUpdatedAt,
    fiscalYear: input.fiscalYear,
    accountingBasis: input.accountingBasis,
    scores: input.scores,
    valuation: input.valuation,
    thesisSummary: discovered.thesisSummary,
    supportingEvidence: discovered.supportingEvidence,
    growthTriggers: discovered.growthTriggers,
    keyRisks: discovered.keyRisks,
    invalidationConditions: discovered.invalidationConditions,
    criterionChecks: discovered.criterionChecks,
    dataWarnings: discovered.dataWarnings,
    missingFields: discovered.missingFields,
    originalEntryPriceInr: null,
    originalPublishedAt: null,
    originalBenchmarkPrice: null,
    originalResearchRationale: null,
    exitPriceInr: null,
    exitedAt: null,
    exitBenchmarkPrice: null,
    corporateActions: input.corporateActions,
    performance,
    statusHistory: [
      {
        id: `hist_${crypto.randomUUID().slice(0, 10)}`,
        opportunityId: id,
        fromStatus: null,
        toStatus: 'NEW',
        rationale: `Discovered under ${getCategoryMeta(discovered.category).label} via deterministic screening; held unpublished awaiting workspace owner approval.`,
        priceAtTransitionInr: input.lastPriceInr,
        benchmarkPriceAtTransition: null,
        changedByEmail: 'system:discovery-engine',
        changedAt: nowIso,
      },
    ],
    aiBrief: null,
    lastResearchUpdatedAt: nowIso,
    isDemo: input.isDemo,
  };
}

async function loadStateFromPersistence(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
): Promise<{
  persistenceMode: 'supabase' | 'workspace-session';
  databaseConnected: boolean;
  databaseNotice: string | null;
  state: WorkspaceSessionState;
}> {
  if (!canUseSupabasePersistence(principal, mode)) {
    const state = ensureSessionState(principal.id, mode);
    return {
      persistenceMode: 'workspace-session',
      databaseConnected: false,
      databaseNotice:
        mode === 'demo'
          ? 'DEMO Sample mode uses isolated workspace-session storage and illustrative sample data. Never treat DEMO figures as live exchange quotes.'
          : 'Supabase persistent credentials are not active for this session. Live Opportunity Desk state is isolated to the current server session.',
      state,
    };
  }

  try {
    return await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const [settingsRes, recordsRes, historyRes, companiesRes, waPrefsRes, waLogsRes] =
        await Promise.all([
          client.from('opportunity_desk_settings').select('*').eq('user_id', user.id).maybeSingle(),
          client
            .from('opportunity_records')
            .select('*')
            .eq('user_id', user.id)
            .order('rank_score', { ascending: false })
            .limit(250),
          client
            .from('opportunity_status_history')
            .select('*')
            .eq('user_id', user.id)
            .order('changed_at', { ascending: false })
            .limit(500),
          client
            .from('companies')
            .select('id, isin, nse_symbol, bse_scrip_code, primary_exchange, company_name, sector, industry')
            .limit(500),
          client
            .from('whatsapp_notification_preferences')
            .select('*')
            .eq('user_id', user.id)
            .maybeSingle(),
          client
            .from('whatsapp_delivery_logs')
            .select('*')
            .eq('user_id', user.id)
            .order('attempted_at', { ascending: false })
            .limit(100),
        ]);

      const firstErr =
        settingsRes.error || recordsRes.error || historyRes.error || waPrefsRes.error || waLogsRes.error;
      if (isMissingTableError(firstErr)) {
        const fallback = ensureSessionState(principal.id, mode);
        return {
          persistenceMode: 'workspace-session' as const,
          databaseConnected: true,
          databaseNotice:
            'Migration 0008 (Opportunity Desk tables) has not been applied to Supabase yet. Using temporary session storage until migration 0008 is deployed.',
          state: fallback,
        };
      }
      if (firstErr) {
        throw new Error(`Failed to load Opportunity Desk state: ${firstErr.message}`);
      }

      const companyMap = new Map((companiesRes.data ?? []).map((c) => [c.id, c]));
      const historyByOpp = new Map<string, OpportunityStatusHistoryEntry[]>();
      for (const h of historyRes.data ?? []) {
        const list = historyByOpp.get(h.opportunity_id) ?? [];
        list.push({
          id: h.id,
          opportunityId: h.opportunity_id,
          fromStatus: (h.from_status as OpportunityStatus | null) ?? null,
          toStatus: h.to_status,
          rationale: h.rationale,
          priceAtTransitionInr: parseOptionalNumber(h.price_at_transition_inr),
          benchmarkPriceAtTransition: parseOptionalNumber(h.benchmark_price_at_transition),
          changedByEmail: h.changed_by_email,
          changedAt: h.changed_at,
        });
        historyByOpp.set(h.opportunity_id, list);
      }

      const config: OpportunityDiscoveryConfig = settingsRes.data
        ? {
            exchangeScope: settingsRes.data.exchange_scope,
            minMarketCapCr: Number(settingsRes.data.min_market_cap_cr),
            maxDebtToEquity: Number(settingsRes.data.max_debt_to_equity),
            minDataCoveragePct: Number(settingsRes.data.min_data_coverage_pct),
            stalePriceAfterDays: Number(settingsRes.data.stale_price_after_days),
            minMarginOfSafetyPct: Number(settingsRes.data.min_margin_of_safety_pct),
            benchmarkSymbol: settingsRes.data.benchmark_symbol,
            defaultHorizons: {
              ...DEFAULT_DISCOVERY_CONFIG.defaultHorizons,
              ...((settingsRes.data.default_horizons as Partial<Record<OpportunityCategory, InvestmentHorizon>>) ?? {}),
            },
          }
        : { ...DEFAULT_DISCOVERY_CONFIG, defaultHorizons: { ...DEFAULT_DISCOVERY_CONFIG.defaultHorizons } };

      const records: OpportunityRecord[] = (recordsRes.data ?? []).map((row) => {
        const comp = companyMap.get(row.company_id);
        const corporateActions = (Array.isArray(row.corporate_actions)
          ? row.corporate_actions
          : []) as OpportunityCorporateActionFactor[];
        const perf = computeOpportunityPerformance(
          {
            status: row.status,
            isPublished: row.is_published,
            originalEntryPriceInr: parseOptionalNumber(row.original_entry_price_inr),
            originalPublishedAt: row.original_published_at,
            originalBenchmarkPrice: parseOptionalNumber(row.original_benchmark_price),
            lastPriceInr: parseOptionalNumber(row.market_price_at_scan_inr),
            exitPriceInr: parseOptionalNumber(row.exit_price_inr),
            exitedAt: row.exited_at,
            exitBenchmarkPrice: parseOptionalNumber(row.exit_benchmark_price),
            corporateActions,
          },
          config.benchmarkSymbol,
          null,
        );

        return {
          id: row.id,
          companyId: row.company_id,
          isin: comp?.isin ?? '',
          nseSymbol: comp?.nse_symbol ?? null,
          bseScripCode: comp?.bse_scrip_code ?? null,
          primaryExchange: comp?.primary_exchange ?? 'NSE',
          companyName: comp?.company_name ?? 'Unknown Company',
          sector: comp?.sector ?? 'Unknown',
          industry: comp?.industry ?? 'Unknown',
          marketCapCr: null,
          category: row.category,
          horizon: row.horizon,
          status: row.status,
          isPublished: row.is_published,
          riskLevel: row.risk_level,
          riskReasons: parseStringArray(row.risk_reasons),
          rankScore: Number(row.rank_score),
          rankPosition: row.rank_position,
          lastPriceInr: parseOptionalNumber(row.market_price_at_scan_inr),
          priceDataTier: row.price_data_tier,
          marketDataSource: row.market_data_source,
          marketDataUpdatedAt: row.market_data_updated_at,
          fundamentalSource: row.fundamental_source,
          fundamentalUpdatedAt: row.fundamental_updated_at,
          fiscalYear: row.fiscal_year,
          accountingBasis: row.accounting_basis,
          scores: row.scores_snapshot as unknown as OpportunityRecord['scores'],
          valuation: row.valuation_snapshot as unknown as OpportunityRecord['valuation'],
          thesisSummary: row.thesis_summary,
          supportingEvidence: parseStringArray(row.supporting_evidence),
          growthTriggers: parseStringArray(row.growth_triggers),
          keyRisks: parseStringArray(row.key_risks),
          invalidationConditions: parseStringArray(row.invalidation_conditions),
          criterionChecks: (Array.isArray(row.criterion_checks)
            ? row.criterion_checks
            : []) as OpportunityRecord['criterionChecks'],
          dataWarnings: (Array.isArray(row.data_warnings)
            ? row.data_warnings
            : []) as OpportunityRecord['dataWarnings'],
          missingFields: parseStringArray(row.missing_fields),
          originalEntryPriceInr: parseOptionalNumber(row.original_entry_price_inr),
          originalPublishedAt: row.original_published_at,
          originalBenchmarkPrice: parseOptionalNumber(row.original_benchmark_price),
          originalResearchRationale: row.original_research_rationale,
          exitPriceInr: parseOptionalNumber(row.exit_price_inr),
          exitedAt: row.exited_at,
          exitBenchmarkPrice: parseOptionalNumber(row.exit_benchmark_price),
          corporateActions,
          performance: perf,
          statusHistory: historyByOpp.get(row.id) ?? [],
          aiBrief: (row.ai_brief as unknown as OpportunityAiAssistantBrief | null) ?? null,
          lastResearchUpdatedAt: row.last_research_updated_at,
          isDemo: false,
        };
      });

      const waPrefs: WhatsAppConsentPreferences = waPrefsRes.data
        ? {
            optedIn: waPrefsRes.data.opted_in,
            recipientPhoneE164: waPrefsRes.data.recipient_phone_e164,
            recipientPhoneMasked: maskPhoneNumber(waPrefsRes.data.recipient_phone_e164),
            enabledCategories: parseStringArray(
              waPrefsRes.data.enabled_categories,
            ) as WhatsAppNotificationCategory[],
            consentText: waPrefsRes.data.consent_text,
            consentRecordedAt: waPrefsRes.data.consent_recorded_at,
            unsubscribedAt: waPrefsRes.data.unsubscribed_at,
            templateOverrides:
              (waPrefsRes.data.template_overrides as Partial<
                Record<WhatsAppNotificationCategory, string>
              >) ?? {},
            updatedAt: waPrefsRes.data.updated_at,
          }
        : defaultWhatsAppPrefs();

      const waLogs: WhatsAppDeliveryLogEntry[] = (waLogsRes.data ?? []).map((log) => ({
        id: log.id,
        opportunityId: log.opportunity_id,
        category: log.category,
        templateName: log.template_name,
        recipientMasked: log.recipient_masked,
        status: log.status,
        providerMessageId: log.provider_message_id,
        errorMessage: log.error_message,
        attemptedAt: log.attempted_at,
      }));

      return {
        persistenceMode: 'supabase' as const,
        databaseConnected: true,
        databaseNotice: null,
        state: {
          config,
          lastDiscoveryRunAt: records[0]?.lastResearchUpdatedAt ?? null,
          records,
          whatsappPrefs: waPrefs,
          whatsappLogs: waLogs,
        },
      };
    });
  } catch (err) {
    const fallback = ensureSessionState(principal.id, mode);
    return {
      persistenceMode: 'workspace-session',
      databaseConnected: false,
      databaseNotice:
        err instanceof Error
          ? `${err.message} — using isolated session fallback.`
          : 'Unable to reach Supabase Opportunity Desk tables; using isolated session fallback.',
      state: fallback,
    };
  }
}

function buildWorkspaceResponse(params: {
  mode: DashboardDataMode;
  persistenceMode: 'supabase' | 'workspace-session';
  databaseConnected: boolean;
  databaseNotice: string | null;
  state: WorkspaceSessionState;
  latestUpdates: OpportunityMonitoringUpdate[];
  upcomingEvents: OpportunityMonitoringUpdate[];
}): OpportunityDeskWorkspaceResponse {
  const categoryCounts = emptyCategoryCounts();
  const statusCounts = emptyStatusCounts();

  for (const rec of params.state.records) {
    categoryCounts[rec.category] += 1;
    statusCounts[rec.status] += 1;
  }

  const highlightedOpportunities = params.state.records
    .filter((r) => r.status !== 'EXITED' && r.status !== 'THESIS_BROKEN')
    .slice(0, 4);

  const whatsapp: WhatsAppWorkspaceState = {
    platformStatus: getWhatsAppPlatformConfigStatus(),
    preferences: params.state.whatsappPrefs,
    deliveryLogs: params.state.whatsappLogs,
  };

  return {
    mode: params.mode,
    persistenceMode: params.persistenceMode,
    databaseConnected: params.databaseConnected,
    databaseNotice: params.databaseNotice,
    geminiConfigured: isGeminiConfigured(),
    config: params.state.config,
    lastDiscoveryRunAt: params.state.lastDiscoveryRunAt,
    opportunities: params.state.records,
    highlightedOpportunities,
    categoryCounts,
    statusCounts,
    performanceSummary: summarizeOpportunityPerformance(
      params.state.records,
      params.state.config.benchmarkSymbol,
    ),
    latestUpdates: params.latestUpdates,
    upcomingEvents: params.upcomingEvents,
    whatsapp,
    dataProvenanceNotice:
      params.mode === 'demo'
        ? 'DEMO Sample Data — illustrative NSE/BSE figures for workflow verification. Candidates remain unpublished until approved.'
        : 'Live NSE/BSE Universe — only verified stored data is evaluated; missing figures are never estimated or coerced to zero.',
    generatedAt: new Date().toISOString(),
  };
}

export async function runOpportunityDiscovery(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawConfig?: unknown,
): Promise<OpportunityDeskWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const loaded = await loadStateFromPersistence(principal, mode);
  let activeConfig = loaded.state.config;

  if (rawConfig !== undefined) {
    const validated = validateDiscoveryConfig(rawConfig);
    if (validated.valid === false) {
      throw new OpportunityDeskValidationError(validated.errors);
    }
    activeConfig = validated.config;
  }

  const { candidates, latestUpdates, upcomingEvents, stockRowsByCompany } =
    await gatherEnrichedCandidateInputs(principal, mode, activeConfig);

  const discovered = discoverAndRankOpportunities(candidates, activeConfig);
  const inputByCompany = new Map(candidates.map((c) => [c.companyId, c]));
  const nowIso = new Date().toISOString();

  const existingByKey = new Map(
    loaded.state.records.map((r) => [`${r.companyId}:${r.category}`, r]),
  );

  const mergedRecords: OpportunityRecord[] = [...loaded.state.records];

  for (const cand of discovered) {
    const input = inputByCompany.get(cand.companyId);
    if (!input) continue;
    const key = `${cand.companyId}:${cand.category}`;
    const existing = existingByKey.get(key);

    if (existing) {
      // Preserve owner approval status, historical entry price, rationale, and statusHistory!
      existing.lastPriceInr = input.lastPriceInr;
      existing.priceDataTier = input.priceDataTier;
      existing.marketDataSource = input.marketDataSource;
      existing.marketDataUpdatedAt = input.marketDataUpdatedAt;
      existing.fundamentalSource = input.fundamentalSource;
      existing.fundamentalUpdatedAt = input.fundamentalUpdatedAt;
      existing.fiscalYear = input.fiscalYear;
      existing.accountingBasis = input.accountingBasis;
      existing.marketCapCr = input.marketCapCr;
      existing.scores = input.scores;
      existing.valuation = input.valuation;
      existing.riskLevel = cand.riskLevel;
      existing.riskReasons = cand.riskReasons;
      existing.rankScore = cand.rankScore;
      existing.criterionChecks = cand.criterionChecks;
      existing.dataWarnings = cand.dataWarnings;
      existing.missingFields = cand.missingFields;
      existing.corporateActions = input.corporateActions;
      if (!existing.isPublished) {
        existing.thesisSummary = cand.thesisSummary;
        existing.supportingEvidence = cand.supportingEvidence;
        existing.growthTriggers = cand.growthTriggers;
        existing.keyRisks = cand.keyRisks;
        existing.invalidationConditions = cand.invalidationConditions;
      }
      existing.lastResearchUpdatedAt = nowIso;
    } else {
      mergedRecords.push(
        buildRecordFromDiscovered(input, cand, activeConfig.benchmarkSymbol, nowIso),
      );
    }
  }

  const livePricesByCompany = new Map(
    Array.from(stockRowsByCompany.entries()).map(([id, row]) => [
      id,
      {
        price: row.lastPriceInr,
        tier: row.priceDataTier,
        source: row.marketDataSource,
        updatedAt: row.marketDataUpdatedAt,
      },
    ]),
  );

  const ranked = recomputeRecordsRankAndPerformance(
    mergedRecords,
    activeConfig.benchmarkSymbol,
    livePricesByCompany,
  );

  if (loaded.persistenceMode === 'supabase') {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      await client.from('opportunity_desk_settings').upsert(
        {
          user_id: user.id,
          exchange_scope: activeConfig.exchangeScope,
          min_market_cap_cr: activeConfig.minMarketCapCr,
          max_debt_to_equity: activeConfig.maxDebtToEquity,
          min_data_coverage_pct: activeConfig.minDataCoveragePct,
          stale_price_after_days: activeConfig.stalePriceAfterDays,
          min_margin_of_safety_pct: activeConfig.minMarginOfSafetyPct,
          benchmark_symbol: activeConfig.benchmarkSymbol,
          default_horizons: activeConfig.defaultHorizons,
        },
        { onConflict: 'user_id' },
      );

      for (const rec of ranked) {
        const upRes = await client
          .from('opportunity_records')
          .upsert(
            {
              user_id: user.id,
              company_id: rec.companyId,
              category: rec.category,
              horizon: rec.horizon,
              status: rec.status,
              is_published: rec.isPublished,
              risk_level: rec.riskLevel,
              risk_reasons: rec.riskReasons,
              rank_score: rec.rankScore,
              rank_position: rec.rankPosition,
              market_price_at_scan_inr: rec.lastPriceInr,
              price_data_tier: rec.priceDataTier,
              market_data_source: rec.marketDataSource,
              market_data_updated_at: rec.marketDataUpdatedAt,
              fundamental_source: rec.fundamentalSource,
              fundamental_updated_at: rec.fundamentalUpdatedAt,
              fiscal_year: rec.fiscalYear,
              accounting_basis: rec.accountingBasis,
              scores_snapshot: rec.scores as unknown as Record<string, unknown>,
              valuation_snapshot: rec.valuation as unknown as Record<string, unknown>,
              thesis_summary: rec.thesisSummary,
              supporting_evidence: rec.supportingEvidence,
              growth_triggers: rec.growthTriggers,
              key_risks: rec.keyRisks,
              invalidation_conditions: rec.invalidationConditions,
              criterion_checks: rec.criterionChecks,
              data_warnings: rec.dataWarnings,
              missing_fields: rec.missingFields,
              original_entry_price_inr: rec.originalEntryPriceInr,
              original_published_at: rec.originalPublishedAt,
              original_benchmark_price: rec.originalBenchmarkPrice,
              original_research_rationale: rec.originalResearchRationale,
              exit_price_inr: rec.exitPriceInr,
              exited_at: rec.exitedAt,
              exit_benchmark_price: rec.exitBenchmarkPrice,
              corporate_actions: rec.corporateActions,
              ai_brief: (rec.aiBrief as unknown as Record<string, unknown>) ?? null,
              last_research_updated_at: rec.lastResearchUpdatedAt,
            },
            { onConflict: 'user_id,company_id,category' },
          )
          .select('id')
          .single();

        if (!upRes.error && upRes.data && !existingByKey.has(`${rec.companyId}:${rec.category}`)) {
          rec.id = upRes.data.id;
          await client.from('opportunity_status_history').insert({
            user_id: user.id,
            opportunity_id: upRes.data.id,
            from_status: null,
            to_status: 'NEW',
            rationale: rec.statusHistory[0]?.rationale ?? 'Discovered via deterministic engine.',
            price_at_transition_inr: rec.lastPriceInr,
            benchmark_price_at_transition: null,
            changed_by_email: 'system:discovery-engine',
          });
        }
      }
    });
  } else {
    const state = ensureSessionState(principal.id, mode);
    state.config = activeConfig;
    state.records = ranked;
    state.lastDiscoveryRunAt = nowIso;
  }

  const finalLoaded =
    loaded.persistenceMode === 'supabase'
      ? await loadStateFromPersistence(principal, mode)
      : { ...loaded, state: ensureSessionState(principal.id, mode) };

  return buildWorkspaceResponse({
    mode,
    persistenceMode: finalLoaded.persistenceMode,
    databaseConnected: finalLoaded.databaseConnected,
    databaseNotice: finalLoaded.databaseNotice,
    state: finalLoaded.state,
    latestUpdates,
    upcomingEvents,
  });
}

export async function getOpportunityDeskWorkspace(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<OpportunityDeskWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const loaded = await loadStateFromPersistence(principal, mode);
  // Seed initial unpublished discovery candidates on first visit so dashboard is immediately actionable
  if (loaded.state.records.length === 0 && !loaded.state.lastDiscoveryRunAt) {
    return runOpportunityDiscovery(principal, mode);
  }

  const { latestUpdates, upcomingEvents, stockRowsByCompany } =
    await gatherEnrichedCandidateInputs(principal, mode, loaded.state.config);

  const livePricesByCompany = new Map(
    Array.from(stockRowsByCompany.entries()).map(([id, row]) => [
      id,
      {
        price: row.lastPriceInr,
        tier: row.priceDataTier,
        source: row.marketDataSource,
        updatedAt: row.marketDataUpdatedAt,
      },
    ]),
  );

  loaded.state.records = recomputeRecordsRankAndPerformance(
    loaded.state.records.map((rec) => {
      const row = stockRowsByCompany.get(rec.companyId);
      return row ? { ...rec, marketCapCr: row.marketCapCr } : rec;
    }),
    loaded.state.config.benchmarkSymbol,
    livePricesByCompany,
  );

  return buildWorkspaceResponse({
    mode,
    persistenceMode: loaded.persistenceMode,
    databaseConnected: loaded.databaseConnected,
    databaseNotice: loaded.databaseNotice,
    state: loaded.state,
    latestUpdates,
    upcomingEvents,
  });
}

export async function updateOpportunityDeskSettings(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawConfig: unknown,
): Promise<OpportunityDeskWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const validated = validateDiscoveryConfig(rawConfig);
  if (validated.valid === false) {
    throw new OpportunityDeskValidationError(validated.errors);
  }
  return runOpportunityDiscovery(principal, mode, validated.config);
}

export async function transitionOpportunityStatus(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawIdeaId: unknown,
  rawPayload: unknown,
): Promise<OpportunityDeskWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const ideaId = validateId(rawIdeaId);
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    throw new OpportunityDeskValidationError(['Status transition payload must be a JSON object.']);
  }
  const payload = rawPayload as TransitionOpportunityPayload;
  const rationale = typeof payload.rationale === 'string' ? payload.rationale.trim() : '';
  const validStatuses: OpportunityStatus[] = [
    'NEW',
    'ACTIVE',
    'UNDER_REVIEW',
    'DOWNGRADED',
    'EXITED',
    'THESIS_BROKEN',
  ];
  if (!validStatuses.includes(payload.toStatus)) {
    throw new OpportunityDeskValidationError(['Invalid target opportunity status.']);
  }

  const loaded = await loadStateFromPersistence(principal, mode);
  const record = loaded.state.records.find((r) => r.id === ideaId);
  if (!record) {
    throw new OpportunityDeskNotFoundError();
  }

  const transitionCheck = validateOpportunityTransition(record.status, payload.toStatus, rationale);
  if (transitionCheck.valid === false) {
    throw new OpportunityDeskValidationError([transitionCheck.error]);
  }

  const nowIso = new Date().toISOString();
  const prevStatus = record.status;
  record.status = payload.toStatus;
  record.lastResearchUpdatedAt = nowIso;

  const explicitEntryPrice = parseOptionalNumber(payload.entryPriceInr);
  const explicitExitPrice = parseOptionalNumber(payload.exitPriceInr);
  const explicitBenchmark = parseOptionalNumber(payload.benchmarkPrice);

  let priceAtTransition: number | null = record.lastPriceInr;

  // Explicit owner approval publishes the idea and permanently locks original entry price/rationale
  if (payload.toStatus === 'ACTIVE' && !record.isPublished) {
    const entryPrice = explicitEntryPrice !== null && explicitEntryPrice > 0 ? explicitEntryPrice : record.lastPriceInr;
    const criticalWarnings = record.dataWarnings.filter((w) => w.severity === 'CRITICAL').length;
    const gate = evaluateDataSafetyGate({
      action: 'PUBLISH_OPPORTUNITY',
      price: entryPrice,
      priceDataTier: explicitEntryPrice !== null && explicitEntryPrice > 0 ? 'HISTORICAL' : record.priceDataTier,
      marketDataUpdatedAt: record.marketDataUpdatedAt ?? (mode === 'demo' ? nowIso : null),
      dataCoveragePct: record.scores.dataCoveragePct,
      criticalValidationIssuesCount: criticalWarnings,
      maxPriceAgeDays: mode === 'demo' ? 3650 : 7,
      minDataCoveragePct: 40,
    });
    if (!gate.allowed) {
      throw new OpportunityDeskValidationError([
        `Publication blocked by data reliability gate: ${gate.blockers.join(' ')}`,
      ]);
    }
    record.isPublished = true;
    record.originalEntryPriceInr = entryPrice;
    record.originalPublishedAt = nowIso;
    record.originalBenchmarkPrice = explicitBenchmark !== null && explicitBenchmark > 0 ? explicitBenchmark : null;
    record.originalResearchRationale = rationale;
    priceAtTransition = entryPrice;
  }

  if (payload.toStatus === 'EXITED') {
    const exitPrice = explicitExitPrice !== null && explicitExitPrice > 0 ? explicitExitPrice : record.lastPriceInr;
    record.exitPriceInr = exitPrice;
    record.exitedAt = nowIso;
    if (explicitBenchmark !== null && explicitBenchmark > 0) {
      record.exitBenchmarkPrice = explicitBenchmark;
    }
    priceAtTransition = exitPrice;
  }

  const historyEntry: OpportunityStatusHistoryEntry = {
    id: `hist_${crypto.randomUUID().slice(0, 10)}`,
    opportunityId: record.id,
    fromStatus: prevStatus,
    toStatus: payload.toStatus,
    rationale,
    priceAtTransitionInr: priceAtTransition,
    benchmarkPriceAtTransition: explicitBenchmark,
    changedByEmail: principal.email ?? 'workspace-owner',
    changedAt: nowIso,
  };
  record.statusHistory = [historyEntry, ...record.statusHistory];

  if (loaded.persistenceMode === 'supabase') {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { error: updErr } = await client
        .from('opportunity_records')
        .update({
          status: record.status,
          is_published: record.isPublished,
          original_entry_price_inr: record.originalEntryPriceInr,
          original_published_at: record.originalPublishedAt,
          original_benchmark_price: record.originalBenchmarkPrice,
          original_research_rationale: record.originalResearchRationale,
          exit_price_inr: record.exitPriceInr,
          exited_at: record.exitedAt,
          exit_benchmark_price: record.exitBenchmarkPrice,
          last_research_updated_at: nowIso,
        })
        .eq('id', record.id)
        .eq('user_id', user.id);

      if (updErr) {
        throw new Error(`Unable to update opportunity status: ${updErr.message}`);
      }

      const { error: histErr } = await client.from('opportunity_status_history').insert({
        user_id: user.id,
        opportunity_id: record.id,
        from_status: prevStatus,
        to_status: record.status,
        rationale,
        price_at_transition_inr: priceAtTransition,
        benchmark_price_at_transition: explicitBenchmark,
        changed_by_email: principal.email ?? 'workspace-owner',
      });
      if (histErr) {
        throw new Error(`Unable to record status audit trail: ${histErr.message}`);
      }
    });
  } else {
    const state = ensureSessionState(principal.id, mode);
    state.records = loaded.state.records;
  }

  return getOpportunityDeskWorkspace(principal, mode);
}

/**
 * Guarded deletion strictly permits discarding unpublished NEW drafts only.
 * Published ideas can NEVER be silently deleted — transition to DOWNGRADED / EXITED / THESIS_BROKEN instead.
 */
export async function deleteUnpublishedOpportunity(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawIdeaId: unknown,
): Promise<OpportunityDeskWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const ideaId = validateId(rawIdeaId);
  const loaded = await loadStateFromPersistence(principal, mode);
  const record = loaded.state.records.find((r) => r.id === ideaId);
  if (!record) {
    throw new OpportunityDeskNotFoundError();
  }
  if (!canDeleteOpportunity(record)) {
    throw new OpportunityDeskValidationError([
      'Published opportunities cannot be deleted so unsuccessful ideas remain preserved. Transition to Downgraded, Exited, or Thesis Broken instead.',
    ]);
  }

  if (loaded.persistenceMode === 'supabase') {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { error } = await client
        .from('opportunity_records')
        .delete()
        .eq('id', ideaId)
        .eq('user_id', user.id)
        .eq('is_published', false);
      if (error) {
        throw new Error(`Unable to delete draft opportunity: ${error.message}`);
      }
    });
  } else {
    const state = ensureSessionState(principal.id, mode);
    state.records = state.records.filter((r) => r.id !== ideaId);
  }

  return getOpportunityDeskWorkspace(principal, mode);
}

export async function updateOpportunityResearch(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawIdeaId: unknown,
  rawPayload: unknown,
): Promise<OpportunityDeskWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const ideaId = validateId(rawIdeaId);
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    throw new OpportunityDeskValidationError(['Research update payload must be a JSON object.']);
  }
  const payload = rawPayload as UpdateOpportunityResearchPayload;
  const loaded = await loadStateFromPersistence(principal, mode);
  const record = loaded.state.records.find((r) => r.id === ideaId);
  if (!record) {
    throw new OpportunityDeskNotFoundError();
  }

  if (typeof payload.thesisSummary === 'string' && payload.thesisSummary.trim().length > 0) {
    record.thesisSummary = payload.thesisSummary.trim().slice(0, 1200);
  }
  if (Array.isArray(payload.supportingEvidence)) {
    record.supportingEvidence = parseStringArray(payload.supportingEvidence).slice(0, 12);
  }
  if (Array.isArray(payload.growthTriggers)) {
    record.growthTriggers = parseStringArray(payload.growthTriggers).slice(0, 12);
  }
  if (Array.isArray(payload.keyRisks)) {
    record.keyRisks = parseStringArray(payload.keyRisks).slice(0, 12);
  }
  if (Array.isArray(payload.invalidationConditions)) {
    record.invalidationConditions = parseStringArray(payload.invalidationConditions).slice(0, 12);
  }
  if (
    payload.horizon &&
    ['0_3_MONTHS', '3_12_MONTHS', '1_3_YEARS', '3_5_YEARS', '5_PLUS_YEARS'].includes(payload.horizon)
  ) {
    record.horizon = payload.horizon;
  }
  const nowIso = new Date().toISOString();
  record.lastResearchUpdatedAt = nowIso;

  if (loaded.persistenceMode === 'supabase') {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { error } = await client
        .from('opportunity_records')
        .update({
          thesis_summary: record.thesisSummary,
          supporting_evidence: record.supportingEvidence,
          growth_triggers: record.growthTriggers,
          key_risks: record.keyRisks,
          invalidation_conditions: record.invalidationConditions,
          horizon: record.horizon,
          last_research_updated_at: nowIso,
        })
        .eq('id', record.id)
        .eq('user_id', user.id);
      if (error) {
        throw new Error(`Unable to update opportunity research: ${error.message}`);
      }
    });
  } else {
    ensureSessionState(principal.id, mode).records = loaded.state.records;
  }

  return getOpportunityDeskWorkspace(principal, mode);
}

/**
 * Server-side Gemini AI Research Assistant via Interactions API (`gemini-helium`).
 * Explains verified data, summarizes research, and lists investigation questions.
 * Never invents missing figures, guarantees returns, or auto-publishes recommendations.
 */
export async function askOpportunityAssistant(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawIdeaId: unknown,
  question?: unknown,
): Promise<OpportunityAiAssistantBrief> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const ideaId = validateId(rawIdeaId);
  const loaded = await loadStateFromPersistence(principal, mode);
  const record = loaded.state.records.find((r) => r.id === ideaId);
  if (!record) {
    throw new OpportunityDeskNotFoundError();
  }

  const ai = getGeminiClient();
  if (!ai) {
    throw new OpportunityGeminiNotConfiguredError(
      'Gemini server integration is not configured yet. Configure GEMINI_API_KEY in server secrets to run the AI Research Assistant.',
    );
  }

  const userQuestion =
    typeof question === 'string' && question.trim().length > 0
      ? question.trim().slice(0, 600)
      : 'Summarize the verified research evidence, key strengths/weaknesses, and priority questions requiring human investigation before approving or rejecting this opportunity.';

  const groundedContext = {
    company: record.companyName,
    nseSymbol: record.nseSymbol,
    bseScripCode: record.bseScripCode,
    category: getCategoryMeta(record.category).label,
    horizon: record.horizon,
    status: record.status,
    riskLevel: record.riskLevel,
    priceInr: record.lastPriceInr,
    priceDataTier: record.priceDataTier,
    marketDataUpdatedAt: record.marketDataUpdatedAt,
    scores: record.scores,
    valuation: record.valuation,
    supportingEvidence: record.supportingEvidence,
    growthTriggers: record.growthTriggers,
    keyRisks: record.keyRisks,
    invalidationConditions: record.invalidationConditions,
    missingFields: record.missingFields,
    dataWarnings: record.dataWarnings.map((w) => w.title),
  };

  try {
    const interaction = await ai.interactions.create({
      model: OPPORTUNITY_GEMINI_MODEL,
      system_instruction:
        'You are an institutional Indian equity research assistant inside INVESTOR360 Opportunity Desk. STRICT RULES: (1) Reference ONLY facts and metrics present in the provided JSON context. (2) NEVER invent prices, ratios, earnings, or citations for any missing field. (3) NEVER issue buy/sell commands or guarantee future returns. (4) Separate verified highlights from open questions requiring investigation.',
      input: `Verified Record JSON:\n${JSON.stringify(groundedContext, null, 2)}\n\nResearch Request: ${userQuestion}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            verifiedHighlights: { type: 'array', items: { type: 'string' } },
            questionsToInvestigate: { type: 'array', items: { type: 'string' } },
            keyRisksAndWatchItems: { type: 'array', items: { type: 'string' } },
          },
          required: ['summary', 'verifiedHighlights', 'questionsToInvestigate', 'keyRisksAndWatchItems'],
        },
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new OpportunityGeminiUpstreamError('Gemini returned an empty response.');
    }

    const parsed = JSON.parse(rawText) as {
      summary?: string;
      verifiedHighlights?: string[];
      questionsToInvestigate?: string[];
      keyRisksAndWatchItems?: string[];
    };

    const brief: OpportunityAiAssistantBrief = {
      summary: typeof parsed.summary === 'string' ? parsed.summary : 'Summary unavailable.',
      verifiedHighlights: parseStringArray(parsed.verifiedHighlights).slice(0, 6),
      questionsToInvestigate: parseStringArray(parsed.questionsToInvestigate).slice(0, 6),
      keyRisksAndWatchItems: parseStringArray(parsed.keyRisksAndWatchItems).slice(0, 6),
      modelUsed: OPPORTUNITY_GEMINI_MODEL,
      generatedAt: new Date().toISOString(),
      disclaimer:
        'AI interpretation strictly summarizes supplied verified data and does not calculate scores, guarantee returns, or publish buy recommendations.',
    };

    record.aiBrief = brief;
    if (loaded.persistenceMode === 'supabase') {
      await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
        await client
          .from('opportunity_records')
          .update({ ai_brief: brief as unknown as Record<string, unknown> })
          .eq('id', record.id)
          .eq('user_id', user.id);
      });
    } else {
      ensureSessionState(principal.id, mode).records = loaded.state.records;
    }

    return brief;
  } catch (err) {
    if (err instanceof OpportunityGeminiUpstreamError) throw err;
    throw new OpportunityGeminiUpstreamError(
      err instanceof Error ? err.message : 'Unable to generate AI research brief.',
    );
  }
}

export async function getWhatsAppState(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<WhatsAppWorkspaceState> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const loaded = await loadStateFromPersistence(principal, mode);
  return {
    platformStatus: getWhatsAppPlatformConfigStatus(),
    preferences: loaded.state.whatsappPrefs,
    deliveryLogs: loaded.state.whatsappLogs,
  };
}

export async function updateWhatsAppConsent(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawPayload: unknown,
): Promise<WhatsAppWorkspaceState> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    throw new OpportunityDeskValidationError(['WhatsApp consent payload must be a JSON object.']);
  }
  const payload = rawPayload as UpdateWhatsAppConsentPayload;
  const normalizedPhone = normalizeE164Phone(payload.phoneNumber);

  const validCats = new Set(WHATSAPP_NOTIFICATION_CATEGORIES.map((c) => c.id));
  const enabledCategories = (Array.isArray(payload.enabledCategories) ? payload.enabledCategories : []).filter(
    (c): c is WhatsAppNotificationCategory => typeof c === 'string' && validCats.has(c as WhatsAppNotificationCategory),
  );

  if (payload.optedIn) {
    if (!payload.consentAccepted) {
      throw new OpportunityDeskValidationError([
        'Explicit opt-in consent checkbox must be accepted before enabling WhatsApp alerts.',
      ]);
    }
    if (!normalizedPhone) {
      throw new OpportunityDeskValidationError([
        'Provide a valid international E.164 phone number (e.g. +919876543210).',
      ]);
    }
    if (enabledCategories.length === 0) {
      throw new OpportunityDeskValidationError([
        'Select at least one notification category before opting in.',
      ]);
    }
  }

  const nowIso = new Date().toISOString();
  const templateOverrides: Partial<Record<WhatsAppNotificationCategory, string>> = {};
  if (payload.templateOverrides && typeof payload.templateOverrides === 'object') {
    for (const [k, v] of Object.entries(payload.templateOverrides)) {
      if (validCats.has(k as WhatsAppNotificationCategory) && typeof v === 'string' && /^[a-z0-9_]{3,64}$/.test(v.trim())) {
        templateOverrides[k as WhatsAppNotificationCategory] = v.trim();
      }
    }
  }

  const nextPrefs: WhatsAppConsentPreferences = {
    optedIn: Boolean(payload.optedIn),
    recipientPhoneE164: payload.optedIn ? normalizedPhone : null,
    recipientPhoneMasked: payload.optedIn ? maskPhoneNumber(normalizedPhone) : null,
    enabledCategories: payload.optedIn ? enabledCategories : [],
    consentText: payload.optedIn ? DEFAULT_WHATSAPP_CONSENT_TEXT : null,
    consentRecordedAt: payload.optedIn ? nowIso : null,
    unsubscribedAt: payload.optedIn ? null : nowIso,
    templateOverrides,
    updatedAt: nowIso,
  };

  const loaded = await loadStateFromPersistence(principal, mode);
  if (loaded.persistenceMode === 'supabase') {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { error } = await client.from('whatsapp_notification_preferences').upsert(
        {
          user_id: user.id,
          opted_in: nextPrefs.optedIn,
          recipient_phone_e164: nextPrefs.recipientPhoneE164,
          enabled_categories: nextPrefs.enabledCategories,
          consent_text: nextPrefs.consentText,
          consent_recorded_at: nextPrefs.consentRecordedAt,
          unsubscribed_at: nextPrefs.unsubscribedAt,
          template_overrides: nextPrefs.templateOverrides,
        },
        { onConflict: 'user_id' },
      );
      if (error) {
        throw new Error(`Unable to save WhatsApp consent preferences: ${error.message}`);
      }
    });
  } else {
    ensureSessionState(principal.id, mode).whatsappPrefs = nextPrefs;
  }

  return getWhatsAppState(principal, mode);
}

export async function unsubscribeWhatsApp(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<WhatsAppWorkspaceState> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const nowIso = new Date().toISOString();
  const loaded = await loadStateFromPersistence(principal, mode);
  const nextPrefs: WhatsAppConsentPreferences = {
    ...loaded.state.whatsappPrefs,
    optedIn: false,
    enabledCategories: [],
    unsubscribedAt: nowIso,
    updatedAt: nowIso,
  };

  if (loaded.persistenceMode === 'supabase') {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { error } = await client.from('whatsapp_notification_preferences').upsert(
        {
          user_id: user.id,
          opted_in: false,
          recipient_phone_e164: nextPrefs.recipientPhoneE164,
          enabled_categories: [],
          consent_text: nextPrefs.consentText,
          consent_recorded_at: nextPrefs.consentRecordedAt,
          unsubscribed_at: nowIso,
          template_overrides: nextPrefs.templateOverrides,
        },
        { onConflict: 'user_id' },
      );
      if (error) {
        throw new Error(`Unable to unsubscribe WhatsApp alerts: ${error.message}`);
      }
    });
  } else {
    ensureSessionState(principal.id, mode).whatsappPrefs = nextPrefs;
  }

  return getWhatsAppState(principal, mode);
}

/**
 * Attempts official Meta WhatsApp Business Platform Cloud API delivery.
 * NEVER sends without valid explicit consent.
 * NEVER simulates delivery when credentials are missing — logs UNCONFIGURED honestly.
 */
export async function sendWhatsAppOpportunityAlert(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  input: {
    opportunityId?: string | null;
    category: WhatsAppNotificationCategory;
    summaryLine?: string;
  },
): Promise<{
  log: WhatsAppDeliveryLogEntry;
  state: WhatsAppWorkspaceState;
}> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const validCats = new Set(WHATSAPP_NOTIFICATION_CATEGORIES.map((c) => c.id));
  if (!validCats.has(input.category)) {
    throw new OpportunityDeskValidationError(['Invalid WhatsApp notification category.']);
  }

  const loaded = await loadStateFromPersistence(principal, mode);
  const platformStatus = getWhatsAppPlatformConfigStatus();
  const prefs = loaded.state.whatsappPrefs;
  const templateName = resolveTemplateName(platformStatus, prefs, input.category);
  const consentCheck = canSendWhatsAppNotification(prefs, input.category);
  const nowIso = new Date().toISOString();

  let log: WhatsAppDeliveryLogEntry;

  const targetOpp = input.opportunityId
    ? loaded.state.records.find((r) => r.id === input.opportunityId) ?? null
    : null;
  const gateBlock = targetOpp
    ? evaluateDataSafetyGate({
        action: 'SEND_WHATSAPP_ALERT',
        price: targetOpp.lastPriceInr,
        priceDataTier: targetOpp.priceDataTier,
        marketDataUpdatedAt: targetOpp.marketDataUpdatedAt,
        dataCoveragePct: targetOpp.scores.dataCoveragePct,
        criticalValidationIssuesCount: targetOpp.dataWarnings.filter((w) => w.severity === 'CRITICAL').length,
        maxPriceAgeDays: mode === 'demo' ? 3650 : 7,
        minDataCoveragePct: 40,
      })
    : null;

  if (gateBlock && !gateBlock.allowed) {
    log = {
      id: `walog_${crypto.randomUUID().slice(0, 10)}`,
      opportunityId: input.opportunityId ?? null,
      category: input.category,
      templateName,
      recipientMasked: prefs.recipientPhoneMasked,
      status: 'FAILED',
      providerMessageId: null,
      errorMessage: `Blocked by data reliability gate: ${gateBlock.blockers.join(' ')}`,
      attemptedAt: nowIso,
    };
  } else if (consentCheck.allowed === false) {
    log = {
      id: `walog_${crypto.randomUUID().slice(0, 10)}`,
      opportunityId: input.opportunityId ?? null,
      category: input.category,
      templateName,
      recipientMasked: prefs.recipientPhoneMasked,
      status: 'BLOCKED_NO_CONSENT',
      providerMessageId: null,
      errorMessage: consentCheck.reason,
      attemptedAt: nowIso,
    };
  } else if (!platformStatus.configured) {
    log = {
      id: `walog_${crypto.randomUUID().slice(0, 10)}`,
      opportunityId: input.opportunityId ?? null,
      category: input.category,
      templateName,
      recipientMasked: prefs.recipientPhoneMasked,
      status: 'UNCONFIGURED',
      providerMessageId: null,
      errorMessage: `Official WhatsApp Business Platform is UNCONFIGURED. Missing server env var(s): ${platformStatus.missingEnvVars.join(', ')}. Delivery was NOT simulated.`,
      attemptedAt: nowIso,
    };
  } else {
    const token = process.env.WHATSAPP_ACCESS_TOKEN!.trim();
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
    const endpoint = `https://graph.facebook.com/${platformStatus.graphApiVersion}/${encodeURIComponent(phoneId)}/messages`;
    const body = buildWhatsAppTemplatePayload({
      recipientE164: prefs.recipientPhoneE164!,
      templateName,
      bodyParameters: [
        input.summaryLine?.trim() || `INVESTOR360 ${input.category.replace(/_/g, ' ')} update`,
      ],
    });

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      const responseJson = (await response.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };

      if (!response.ok) {
        log = {
          id: `walog_${crypto.randomUUID().slice(0, 10)}`,
          opportunityId: input.opportunityId ?? null,
          category: input.category,
          templateName,
          recipientMasked: prefs.recipientPhoneMasked,
          status: 'FAILED',
          providerMessageId: null,
          errorMessage: responseJson.error?.message || `WhatsApp Graph API returned ${response.status}.`,
          attemptedAt: nowIso,
        };
      } else {
        log = {
          id: `walog_${crypto.randomUUID().slice(0, 10)}`,
          opportunityId: input.opportunityId ?? null,
          category: input.category,
          templateName,
          recipientMasked: prefs.recipientPhoneMasked,
          status: 'SENT',
          providerMessageId: responseJson.messages?.[0]?.id ?? null,
          errorMessage: null,
          attemptedAt: nowIso,
        };
      }
    } catch (err) {
      log = {
        id: `walog_${crypto.randomUUID().slice(0, 10)}`,
        opportunityId: input.opportunityId ?? null,
        category: input.category,
        templateName,
        recipientMasked: prefs.recipientPhoneMasked,
        status: 'FAILED',
        providerMessageId: null,
        errorMessage: err instanceof Error ? err.message : 'Network error calling WhatsApp Cloud API.',
        attemptedAt: nowIso,
      };
    }
  }

  if (loaded.persistenceMode === 'supabase') {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { data, error } = await client
        .from('whatsapp_delivery_logs')
        .insert({
          user_id: user.id,
          opportunity_id: log.opportunityId,
          category: log.category,
          template_name: log.templateName,
          recipient_masked: log.recipientMasked,
          status: log.status,
          provider_message_id: log.providerMessageId,
          error_message: log.errorMessage,
        })
        .select('id')
        .single();
      if (!error && data) {
        log.id = data.id;
      }
    });
  } else {
    const state = ensureSessionState(principal.id, mode);
    state.whatsappLogs = [log, ...state.whatsappLogs].slice(0, 100);
  }

  const nextState = await getWhatsAppState(principal, mode);
  return { log, state: nextState };
}

export { OPPORTUNITY_CATEGORIES };
