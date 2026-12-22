import crypto from 'node:crypto';
import type { DashboardDataMode } from '../types/market.ts';
import type {
  AssistantCompanyOption,
  DailyMarketBriefing,
  PlainLanguageExplanation,
  PlainLanguageExplanationRequest,
  PortfolioDevelopmentItem,
  ResearchDigest,
  RiskRadarAlert,
  SaveSmartAssistantProfilePayload,
  SmartAssistantProfile,
  SmartAssistantWorkspaceResponse,
  SmartWatchlistItem,
  StockComparisonCompanyHeader,
  StockComparisonMetricRow,
  StockComparisonRequest,
  StockComparisonResult,
  UpsertSmartWatchlistPayload,
  ValuationCandidateItem,
  WhatsAppDigestDispatchLog,
  WhatsAppDigestMode,
} from '../types/smartAssistant.ts';
import {
  ASSISTANT_COMPLIANCE_BANNER,
  buildPersonalizedDigest,
  computeNotificationDedupKey,
  createDefaultAssistantProfile,
  detectRiskRadarAlerts,
  evaluateSmartWatchlistTriggers,
  FACT_VS_INTERPRETATION_NOTE,
  rankPersonalizedOpportunities,
  shouldAllowNotificationDispatch,
  validateAssistantProfile,
  type RiskRadarCompanyInput,
} from '../utils/smartAssistantEngine.ts';
import {
  getWhatsAppPlatformConfigStatus,
  maskPhoneNumber,
  normalizeE164Phone,
} from '../utils/whatsappEngine.ts';
import { getCompanyResearchDossier } from './companyResearchService.ts';
import { getCompanyFinancialAnalysis } from './financialAnalysisService.ts';
import { getGeminiClient, isGeminiConfigured } from './geminiClient.ts';
import { getCompanyInvestmentScoringWorkspace } from './investmentScoringService.ts';
import { getMonitoringWorkspace } from './monitoringService.ts';
import { getOpportunityDeskWorkspace } from './opportunityDeskService.ts';
import { getPortfolioWorkspace } from './portfolioService.ts';
import { runScreener } from './screenerService.ts';
import {
  executeAuthorizedServiceRoleOp,
  isSupabaseAdminConfigured,
  isUuid,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';
import { getCompanyValuationWorkspace } from './valuationService.ts';

export const ASSISTANT_GEMINI_MODEL = 'gemini-helium' as const;

export class SmartAssistantValidationError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(errors[0] ?? 'Invalid Smart Assistant request.');
    this.name = 'SmartAssistantValidationError';
    this.errors = errors;
  }
}

export class SmartAssistantNotFoundError extends Error {
  constructor(message = 'Requested Smart Assistant record not found.') {
    super(message);
    this.name = 'SmartAssistantNotFoundError';
  }
}

export class SmartAssistantGeminiNotConfiguredError extends Error {
  constructor(message = 'Server-side Gemini API key is not configured.') {
    super(message);
    this.name = 'SmartAssistantGeminiNotConfiguredError';
  }
}

export class SmartAssistantGeminiUpstreamError extends Error {
  constructor(message = 'Upstream Gemini request failed.') {
    super(message);
    this.name = 'SmartAssistantGeminiUpstreamError';
  }
}

interface StoredWatchlistRule {
  id: string;
  companyId: string;
  targetMarginOfSafetyPct: number;
  alertOnValuation: boolean;
  alertOnResults: boolean;
  alertOnAnnouncements: boolean;
  alertOnThesisDeterioration: boolean;
  createdAt: string;
  updatedAt: string;
}

interface WorkspaceAssistantState {
  profile: SmartAssistantProfile;
  watchlistRules: StoredWatchlistRule[];
  digests: ResearchDigest[];
  dispatchLogs: WhatsAppDigestDispatchLog[];
}

// Isolated per `${principalId}:${mode}` for DEMO and pre-migration sessions
const assistantStore = new Map<string, WorkspaceAssistantState>();

export function resetSmartAssistantStoreForTesting(): void {
  assistantStore.clear();
}

function storeKey(principalId: string, mode: DashboardDataMode): string {
  return `${principalId}:${mode}`;
}

function canPersistToSupabase(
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

function ensureState(principalId: string, mode: DashboardDataMode): WorkspaceAssistantState {
  const key = storeKey(principalId, mode);
  let state = assistantStore.get(key);
  if (!state) {
    state = {
      profile: createDefaultAssistantProfile(principalId),
      watchlistRules: [],
      digests: [],
      dispatchLogs: [],
    };
    assistantStore.set(key, state);
  }
  return state;
}

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function parseNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : null;
}

function formatInrCompact(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'Unavailable';
  return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function formatPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'Unavailable';
  return `${val.toFixed(1)}%`;
}

function isMissingMigrationTable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /does not exist|schema cache|relation.*not found|42P01|PGRST205/i.test(msg);
}

async function loadPersistedState(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
): Promise<{
  persistenceMode: 'supabase' | 'workspace-session';
  databaseNotice: string | null;
  state: WorkspaceAssistantState;
}> {
  const fallback = ensureState(principal.id, mode);

  if (mode === 'demo') {
    return {
      persistenceMode: 'workspace-session',
      databaseNotice:
        'DEMO mode active — displaying illustrative NSE/BSE workspace data. Preferences and digests are isolated to this session.',
      state: fallback,
    };
  }

  if (!canPersistToSupabase(principal, mode)) {
    return {
      persistenceMode: 'workspace-session',
      databaseNotice:
        'Supabase session persistence is inactive in this environment. Smart Assistant preferences are isolated to this private session.',
      state: fallback,
    };
  }

  try {
    return await executeAuthorizedServiceRoleOp(
      principal,
      async (admin) => {
        const [profileRes, watchlistRes, digestsRes, logsRes] = await Promise.all([
          admin
            .from('smart_assistant_profiles')
            .select('*')
            .eq('user_id', principal.id)
            .maybeSingle(),
          admin
            .from('smart_watchlist_items')
            .select('*')
            .eq('user_id', principal.id)
            .order('created_at', { ascending: false }),
          admin
            .from('research_digests')
            .select('*')
            .eq('user_id', principal.id)
            .order('generated_at', { ascending: false })
            .limit(12),
          admin
            .from('assistant_notification_dedup')
            .select('*')
            .eq('user_id', principal.id)
            .order('attempted_at', { ascending: false })
            .limit(30),
        ]);

        if (profileRes.error && isMissingMigrationTable(profileRes.error)) {
          throw profileRes.error;
        }
        if (watchlistRes.error && isMissingMigrationTable(watchlistRes.error)) {
          throw watchlistRes.error;
        }
        if (digestsRes.error && isMissingMigrationTable(digestsRes.error)) {
          throw digestsRes.error;
        }
        if (logsRes.error && isMissingMigrationTable(logsRes.error)) {
          throw logsRes.error;
        }

        const profileRow = profileRes.data;
        const profile: SmartAssistantProfile = profileRow
          ? {
              userId: principal.id,
              onboardingCompleted: Boolean(profileRow.onboarding_completed),
              investmentHorizon: profileRow.investment_horizon,
              riskTolerance: profileRow.risk_tolerance,
              preferredSectors: parseStringArray(profileRow.preferred_sectors),
              digestCadence: profileRow.digest_cadence,
              whatsappModes: {
                daily: Boolean(profileRow.whatsapp_modes?.daily),
                weekly: Boolean(profileRow.whatsapp_modes?.weekly),
                criticalAlerts: Boolean(profileRow.whatsapp_modes?.criticalAlerts ?? true),
              },
              maxAlertsPerDay: Number(profileRow.max_alerts_per_day) || 3,
              quietHoursStart: String(profileRow.quiet_hours_start || '21:00'),
              quietHoursEnd: String(profileRow.quiet_hours_end || '07:30'),
              complianceAcknowledged: Boolean(profileRow.compliance_acknowledged),
              complianceAcknowledgedAt: profileRow.compliance_acknowledged_at,
              updatedAt: profileRow.updated_at,
            }
          : createDefaultAssistantProfile(principal.id);

        const watchlistRules: StoredWatchlistRule[] = (watchlistRes.data ?? []).map((row) => ({
          id: row.id,
          companyId: row.company_id,
          targetMarginOfSafetyPct: Number(row.target_margin_of_safety_pct) || 15,
          alertOnValuation: Boolean(row.alert_on_valuation),
          alertOnResults: Boolean(row.alert_on_results),
          alertOnAnnouncements: Boolean(row.alert_on_announcements),
          alertOnThesisDeterioration: Boolean(row.alert_on_thesis_deterioration),
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        }));

        const digests: ResearchDigest[] = (digestsRes.data ?? []).map((row) => {
          const payload = row.payload as Partial<ResearchDigest>;
          return {
            id: row.id,
            cadence: row.cadence,
            title: row.title,
            generatedAt: row.generated_at,
            dataAsOf: row.data_as_of,
            summaryBullets: Array.isArray(payload.summaryBullets) ? payload.summaryBullets : [],
            topOpportunities: Array.isArray(payload.topOpportunities)
              ? payload.topOpportunities
              : [],
            valuationCandidates: Array.isArray(payload.valuationCandidates)
              ? payload.valuationCandidates
              : [],
            portfolioDevelopments: Array.isArray(payload.portfolioDevelopments)
              ? payload.portfolioDevelopments
              : [],
            riskWarnings: Array.isArray(payload.riskWarnings) ? payload.riskWarnings : [],
            marketBriefing:
              typeof payload.marketBriefing === 'string'
                ? payload.marketBriefing
                : 'Briefing unavailable.',
            verifiedFactsCount: Number(payload.verifiedFactsCount) || 0,
            estimatesCount: Number(payload.estimatesCount) || 0,
            missingDataNotes: parseStringArray(payload.missingDataNotes),
            sourceLabel: row.source_label,
            factVsInterpretationNote:
              typeof payload.factVsInterpretationNote === 'string'
                ? payload.factVsInterpretationNote
                : FACT_VS_INTERPRETATION_NOTE,
            complianceNote:
              typeof payload.complianceNote === 'string'
                ? payload.complianceNote
                : ASSISTANT_COMPLIANCE_BANNER,
          };
        });

        const dispatchLogs: WhatsAppDigestDispatchLog[] = (logsRes.data ?? []).map((row) => ({
          id: row.id,
          dedupKey: row.dedup_key,
          mode: row.mode,
          status: row.status,
          reason: row.reason,
          summaryPreview: row.summary_preview,
          recipientMasked: row.recipient_masked,
          providerMessageId: row.provider_message_id,
          attemptedAt: row.attempted_at,
        }));

        return {
          persistenceMode: 'supabase' as const,
          databaseNotice: null,
          state: { profile, watchlistRules, digests, dispatchLogs },
        };
      },
    );
  } catch (err) {
    if (isMissingMigrationTable(err)) {
      return {
        persistenceMode: 'workspace-session',
        databaseNotice:
          'Migration 0009_smart_assistant.sql is not deployed in Supabase yet. Using isolated workspace-session storage until applied.',
        state: fallback,
      };
    }
    throw err;
  }
}

async function gatherCompanyRiskInputs(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
  companyRows: ReadonlyArray<{
    id: string;
    companyName: string;
    nseSymbol: string | null;
    bseScripCode: string | null;
    isin: string;
    primaryExchange: 'NSE' | 'BSE';
    sector: string;
    fundamentalSource?: string | null;
  }>,
): Promise<RiskRadarCompanyInput[]> {
  // Inspect up to 12 tracked companies cleanly in parallel batches
  const targetRows = companyRows.slice(0, 12);
  const results = await Promise.all(
    targetRows.map(async (row) => {
      const [finRes, researchRes] = await Promise.allSettled([
        getCompanyFinancialAnalysis(principal, mode, row.id, 'CONSOLIDATED'),
        getCompanyResearchDossier(principal, mode, row.id),
      ]);

      const annual =
        finRes.status === 'fulfilled'
          ? [...finRes.value.annualStatements].sort((a, b) =>
              b.fiscalYear.localeCompare(a.fiscalYear),
            )
          : [];
      const latest = annual[0] ?? null;
      const prior = annual[1] ?? null;

      const shareholding =
        finRes.status === 'fulfilled'
          ? [...finRes.value.shareholdingPatterns].sort((a, b) =>
              b.quarterEndDate.localeCompare(a.quarterEndDate),
            )
          : [];
      const latestSh = shareholding[0] ?? null;
      const priorSh = shareholding[1] ?? null;

      const redFlags =
        researchRes.status === 'fulfilled'
          ? researchRes.value.governanceRedFlags.map((flag) => ({
              title: `${flag.title}: ${flag.detail}`,
              severity: (flag.confidenceLevel === 'HIGH' ? 'HIGH' : 'MEDIUM') as
                | 'LOW'
                | 'MEDIUM'
                | 'HIGH'
                | 'CRITICAL',
              observedAt: flag.sourceDate,
              source: flag.sourceName,
            }))
          : [];

      const input: RiskRadarCompanyInput = {
        companyId: row.id,
        companyName: row.companyName,
        tickerLabel: row.nseSymbol ?? row.bseScripCode ?? row.isin,
        exchange: row.primaryExchange,
        sector: row.sector,
        dataSource:
          mode === 'demo'
            ? 'DEMO illustrative Ind AS statements'
            : row.fundamentalSource ?? 'Stored exchange filings',
        observedAt: latest?.updatedAt ?? latestSh?.quarterEndDate ?? null,
        isDemo: mode === 'demo',
        currentPatCr: latest?.patCr ?? null,
        priorPatCr: prior?.patCr ?? null,
        currentOperatingMarginPct: latest?.ebitdaMarginPct ?? null,
        priorOperatingMarginPct: prior?.ebitdaMarginPct ?? null,
        currentDebtToEquity: latest?.debtToEquity ?? null,
        priorDebtToEquity: prior?.debtToEquity ?? null,
        currentTotalDebtCr: latest?.totalDebtCr ?? null,
        priorTotalDebtCr: prior?.totalDebtCr ?? null,
        currentPromoterPledgePct: latestSh?.promoterPledgedPct ?? null,
        priorPromoterPledgePct: priorSh?.promoterPledgedPct ?? null,
        currentCfoCr: latest?.cfoCr ?? null,
        priorCfoCr: prior?.cfoCr ?? null,
        currentFcfCr: latest?.freeCashFlowCr ?? null,
        priorFcfCr: prior?.freeCashFlowCr ?? null,
        governanceRedFlags: redFlags,
      };
      return input;
    }),
  );

  return results;
}

export async function getSmartAssistantWorkspace(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<SmartAssistantWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const [persisted, screenerRes, oppDeskRes, portfolioRes, monitoringRes] = await Promise.all([
    loadPersistedState(principal, mode),
    runScreener(principal, mode, { exchangeScope: 'ALL', page: 1, pageSize: 25 }),
    getOpportunityDeskWorkspace(principal, mode),
    getPortfolioWorkspace(principal, mode),
    getMonitoringWorkspace(principal, mode),
  ]);

  const { state, persistenceMode, databaseNotice } = persisted;
  const companyRows = screenerRes.rows;
  const availableSectors = Array.from(
    new Set(companyRows.map((r) => r.sector).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  const companyOptions: AssistantCompanyOption[] = companyRows.map((r) => ({
    companyId: r.id,
    companyName: r.companyName,
    tickerLabel: r.nseSymbol ?? r.bseScripCode ?? r.isin,
    exchange: r.primaryExchange,
    sector: r.sector,
    priceDataTier: r.priceDataTier,
    lastPriceInr: r.lastPriceInr,
  }));

  // Personalized Top 5 opportunities (strictly preserves unpublished approval guardrail)
  const topOpportunities = rankPersonalizedOpportunities(
    oppDeskRes.opportunities,
    state.profile,
    5,
  );

  // Attractive valuation candidates from verified Opportunity Desk records
  const valuationCandidates: ValuationCandidateItem[] = [...oppDeskRes.opportunities]
    .filter((o) => o.valuation.marginOfSafetyPct !== null)
    .sort(
      (a, b) =>
        (b.valuation.marginOfSafetyPct ?? -999) - (a.valuation.marginOfSafetyPct ?? -999),
    )
    .slice(0, 6)
    .map((o) => ({
      companyId: o.companyId,
      companyName: o.companyName,
      tickerLabel: o.nseSymbol ?? o.bseScripCode ?? o.isin,
      sector: o.sector,
      currentPriceInr: o.lastPriceInr,
      intrinsicValueBaseInr: o.valuation.intrinsicValueBaseInr,
      marginOfSafetyPct: o.valuation.marginOfSafetyPct,
      methodology: o.valuation.methodology,
      priceDataTier: o.priceDataTier,
      marketDataUpdatedAt: o.marketDataUpdatedAt,
      isPublishedIdea: o.isPublished,
      factLabel:
        o.valuation.intrinsicValueBaseInr !== null && o.lastPriceInr !== null
          ? 'ESTIMATE'
          : 'MISSING_DATA',
    }));

  // Risk Radar across tracked companies
  const riskInputs = await gatherCompanyRiskInputs(principal, mode, companyRows);
  const { alerts: riskRadarAlerts, summary: riskRadarSummary } = detectRiskRadarAlerts(riskInputs);

  const alertsByCompanyId = new Map<string, RiskRadarAlert[]>();
  for (const alert of riskRadarAlerts) {
    const existing = alertsByCompanyId.get(alert.companyId) ?? [];
    existing.push(alert);
    alertsByCompanyId.set(alert.companyId, existing);
  }

  // Portfolio developments (holdings, concentration, material filings & risk alerts)
  const portfolioDevelopments: PortfolioDevelopmentItem[] = [];
  const holdingIds = new Set(portfolioRes.analytics.holdings.map((h) => h.companyId));

  for (const holding of portfolioRes.analytics.bestPerformers.slice(0, 2)) {
    portfolioDevelopments.push({
      id: `perf:best:${holding.companyId}`,
      companyId: holding.companyId,
      companyName: holding.companyName,
      tickerLabel: holding.tickerLabel,
      category: 'HOLDING_PERFORMANCE',
      headline: `Top Unrealized Contributor (${holding.unrealizedPlPct >= 0 ? '+' : ''}${holding.unrealizedPlPct.toFixed(1)}%)`,
      detail: `Current holding value ${formatInrCompact(holding.currentValueInr)} with unrealized P&L ${formatInrCompact(holding.unrealizedPlInr)}.`,
      observedAt: portfolioRes.analytics.asOfDate,
      severity: 'LOW',
      factLabel: 'VERIFIED_FACT',
    });
  }

  for (const holding of portfolioRes.analytics.worstPerformers.slice(0, 2)) {
    if (holding.unrealizedPlPct < 0) {
      portfolioDevelopments.push({
        id: `perf:worst:${holding.companyId}`,
        companyId: holding.companyId,
        companyName: holding.companyName,
        tickerLabel: holding.tickerLabel,
        category: 'HOLDING_PERFORMANCE',
        headline: `Drawdown Watch (${holding.unrealizedPlPct.toFixed(1)}%)`,
        detail: `Current holding value ${formatInrCompact(holding.currentValueInr)}; unrealized P&L ${formatInrCompact(holding.unrealizedPlInr)}.`,
        observedAt: portfolioRes.analytics.asOfDate,
        severity: holding.unrealizedPlPct <= -15 ? 'HIGH' : 'MEDIUM',
        factLabel: 'VERIFIED_FACT',
      });
    }
  }

  for (const ann of monitoringRes.announcements.slice(0, 5)) {
    if (holdingIds.has(ann.companyId) || ann.importance === 'CRITICAL' || ann.importance === 'HIGH') {
      portfolioDevelopments.push({
        id: `ann:${ann.id}`,
        companyId: ann.companyId,
        companyName: ann.companyName,
        tickerLabel: ann.tickerLabel,
        category: 'CORPORATE_EVENT',
        headline: `${ann.category.replace(/_/g, ' ')} · ${ann.importance}`,
        detail: ann.headline,
        observedAt: ann.publishedDate,
        severity: ann.importance,
        factLabel: 'VERIFIED_FACT',
      });
    }
  }

  for (const alert of riskRadarAlerts.filter((a) => holdingIds.has(a.companyId)).slice(0, 3)) {
    portfolioDevelopments.push({
      id: `risk:${alert.id}`,
      companyId: alert.companyId,
      companyName: alert.companyName,
      tickerLabel: alert.tickerLabel,
      category: 'RISK_ALERT',
      headline: `Holding Risk Flag: ${alert.signalLabel}`,
      detail: alert.explanation,
      observedAt: alert.observedAt,
      severity: alert.severity,
      factLabel: alert.factLabel,
    });
  }

  // Seed 2 starter Smart Watchlist rules in DEMO mode ONLY when empty so users see automation immediately
  let effectiveRules = state.watchlistRules;
  if (mode === 'demo' && effectiveRules.length === 0 && companyRows.length > 0) {
    effectiveRules = companyRows.slice(0, 2).map((row, idx) => ({
      id: `demo-wl-${idx + 1}`,
      companyId: row.id,
      targetMarginOfSafetyPct: idx === 0 ? 10 : 15,
      alertOnValuation: true,
      alertOnResults: true,
      alertOnAnnouncements: true,
      alertOnThesisDeterioration: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }));
    state.watchlistRules = effectiveRules;
  }

  // Evaluate Smart Watchlists against live/demo opportunity, announcement, and Risk Radar data
  const oppByCompany = new Map(oppDeskRes.opportunities.map((o) => [o.companyId, o]));
  const rowByCompany = new Map(companyRows.map((r) => [r.id, r]));
  const nowIso = new Date().toISOString();

  const watchlistItems: SmartWatchlistItem[] = effectiveRules.map((rule) => {
    const company = rowByCompany.get(rule.companyId);
    const opp = oppByCompany.get(rule.companyId);
    const companyAnns = monitoringRes.announcements
      .filter((a) => a.companyId === rule.companyId)
      .sort((a, b) => b.publishedDate.localeCompare(a.publishedDate));
    const latestAnn = companyAnns[0] ?? null;
    const latestResult =
      companyAnns.find((a) => /RESULT|EARNINGS/i.test(a.category)) ?? null;
    const companyAlerts = alertsByCompanyId.get(rule.companyId) ?? [];

    const evaluation = evaluateSmartWatchlistTriggers(rule, {
      marginOfSafetyPct: opp?.valuation.marginOfSafetyPct ?? null,
      valuationVerdict: opp?.valuation.verdict ?? 'UNAVAILABLE',
      hasRecentQuarterlyResult: Boolean(latestResult),
      latestResultHeadline: latestResult?.headline ?? null,
      latestResultDate: latestResult?.publishedDate ?? null,
      latestAnnouncementHeadline: latestAnn?.headline ?? null,
      latestAnnouncementDate: latestAnn?.publishedDate ?? null,
      latestAnnouncementImportance: latestAnn?.importance ?? null,
      thesisStatus: opp?.status ?? 'UNTRACKED',
      riskAlerts: companyAlerts,
    });

    return {
      id: rule.id,
      companyId: rule.companyId,
      companyName: company?.companyName ?? opp?.companyName ?? 'Tracked Company',
      tickerLabel:
        company?.nseSymbol ??
        company?.bseScripCode ??
        opp?.nseSymbol ??
        opp?.bseScripCode ??
        rule.companyId.slice(0, 8),
      exchange: company?.primaryExchange ?? opp?.primaryExchange ?? 'NSE',
      sector: company?.sector ?? opp?.sector ?? 'Unknown',
      targetMarginOfSafetyPct: rule.targetMarginOfSafetyPct,
      alertOnValuation: rule.alertOnValuation,
      alertOnResults: rule.alertOnResults,
      alertOnAnnouncements: rule.alertOnAnnouncements,
      alertOnThesisDeterioration: rule.alertOnThesisDeterioration,
      currentPriceInr: company?.lastPriceInr ?? opp?.lastPriceInr ?? null,
      priceDataTier: company?.priceDataTier ?? opp?.priceDataTier ?? 'UNAVAILABLE',
      marketDataUpdatedAt: company?.marketDataUpdatedAt ?? opp?.marketDataUpdatedAt ?? null,
      intrinsicValueBaseInr: opp?.valuation.intrinsicValueBaseInr ?? null,
      marginOfSafetyPct: opp?.valuation.marginOfSafetyPct ?? null,
      valuationVerdict: opp?.valuation.verdict ?? 'UNAVAILABLE',
      thesisStatus: opp?.status ?? 'UNTRACKED',
      latestAnnouncementHeadline: latestAnn?.headline ?? null,
      latestAnnouncementDate: latestAnn?.publishedDate ?? null,
      activeTriggers: evaluation.triggers,
      missingDataNotes: evaluation.missingDataNotes,
      lastCheckedAt: nowIso,
      createdAt: rule.createdAt,
    };
  });

  // Daily market briefing (purely factual counts & missing-data caveats)
  const verifiedPriceCount = companyRows.filter((r) => r.priceDataTier !== 'UNAVAILABLE').length;
  const staleOrUnavailablePriceCount = companyRows.length - verifiedPriceCount;
  const pendingApprovalCount = oppDeskRes.opportunities.filter((o) => !o.isPublished).length;
  const missingDataCaveats: string[] = [];
  if (staleOrUnavailablePriceCount > 0) {
    missingDataCaveats.push(
      `${staleOrUnavailablePriceCount} tracked company price(s) are currently unavailable in this scope.`,
    );
  }
  if (riskRadarSummary.missingDataChecks > 0) {
    missingDataCaveats.push(
      `${riskRadarSummary.missingDataChecks} Risk Radar metric pair(s) lacked prior/current verified disclosures and were skipped without fabricating values.`,
    );
  }
  if (companyRows.length === 0) {
    missingDataCaveats.push(
      'No verified NSE/BSE companies loaded yet. Switch to DEMO preview or connect Supabase ingestion.',
    );
  }

  const dailyMarketBriefing: DailyMarketBriefing = {
    headline:
      companyRows.length === 0
        ? 'Awaiting verified NSE/BSE ingestion feed before generating market briefing.'
        : `Monitoring ${companyRows.length} NSE/BSE equities · ${riskRadarSummary.criticalCount + riskRadarSummary.highCount} priority risk signal(s) · ${pendingApprovalCount} idea(s) pending owner approval.`,
    asOfDate: nowIso.slice(0, 10),
    trackedCompaniesCount: companyRows.length,
    verifiedPriceCount,
    staleOrUnavailablePriceCount,
    recentFilingsCount: monitoringRes.announcements.length,
    activeRiskAlertsCount: riskRadarAlerts.length,
    pendingApprovalCount,
    keyObservations: [
      `${valuationCandidates.length} candidate(s) have computed DCF/valuation margin-of-safety estimates.`,
      `${monitoringRes.announcements.length} corporate filing(s) tracked in Corporate Monitoring.`,
      `${watchlistItems.reduce((acc, item) => acc + item.activeTriggers.length, 0)} automated Smart Watchlist trigger(s) active right now.`,
    ],
    missingDataCaveats,
    sourceLabel:
      mode === 'demo'
        ? 'DEMO illustrative NSE/BSE dataset'
        : 'INVESTOR360 verified backend & Supabase workspace',
  };

  // Auto-generate an initial DAILY digest if none exists yet and data is available
  let digests = state.digests;
  if (digests.length === 0 && companyRows.length > 0) {
    const starterDigest = buildPersonalizedDigest({
      cadence: state.profile.digestCadence === 'WEEKLY' ? 'WEEKLY' : 'DAILY',
      dataAsOf: nowIso,
      topOpportunities,
      valuationCandidates,
      portfolioDevelopments,
      riskAlerts: riskRadarAlerts,
      briefing: dailyMarketBriefing,
      sourceLabel: dailyMarketBriefing.sourceLabel,
    });
    state.digests = [starterDigest];
    digests = state.digests;
  }

  const todayUtc = nowIso.slice(0, 10);
  const sentTodayCount = state.dispatchLogs.filter(
    (l) =>
      l.attemptedAt.slice(0, 10) === todayUtc &&
      (l.status === 'SENT' || l.status === 'UNCONFIGURED'),
  ).length;

  return {
    mode,
    persistenceMode,
    databaseConnected: persistenceMode === 'supabase',
    databaseNotice,
    geminiConfigured: isGeminiConfigured(),
    profile: state.profile,
    availableSectors: Array.from(new Set([...availableSectors, ...state.profile.preferredSectors])),
    companyOptions,
    topOpportunities,
    valuationCandidates,
    portfolioDevelopments: portfolioDevelopments.slice(0, 8),
    riskRadarAlerts,
    riskRadarSummary,
    watchlistItems,
    digests,
    dailyMarketBriefing,
    whatsappPlatformStatus: getWhatsAppPlatformConfigStatus(),
    whatsappOptedIn: oppDeskRes.whatsapp.preferences.optedIn,
    whatsappRecipientMasked: oppDeskRes.whatsapp.preferences.recipientPhoneMasked,
    dispatchLogs: state.dispatchLogs,
    sentTodayCount,
    complianceBanner: ASSISTANT_COMPLIANCE_BANNER,
    dataProvenanceNotice: FACT_VS_INTERPRETATION_NOTE,
    generatedAt: nowIso,
  };
}

export async function saveSmartAssistantOnboarding(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  payload: SaveSmartAssistantProfilePayload,
): Promise<SmartAssistantProfile> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const validation = validateAssistantProfile(payload);
  if (!validation.valid) {
    throw new SmartAssistantValidationError(validation.errors);
  }

  const nowIso = new Date().toISOString();
  const norm = validation.normalized;
  const saved: SmartAssistantProfile = {
    userId: principal.id,
    onboardingCompleted: Boolean(norm.onboardingCompleted),
    investmentHorizon: norm.investmentHorizon,
    riskTolerance: norm.riskTolerance,
    preferredSectors: norm.preferredSectors,
    digestCadence: norm.digestCadence,
    whatsappModes: norm.whatsappModes,
    maxAlertsPerDay: norm.maxAlertsPerDay,
    quietHoursStart: norm.quietHoursStart,
    quietHoursEnd: norm.quietHoursEnd,
    complianceAcknowledged: norm.complianceAcknowledged,
    complianceAcknowledgedAt: norm.complianceAcknowledged ? nowIso : null,
    updatedAt: nowIso,
  };

  if (canPersistToSupabase(principal, mode)) {
    try {
      await executeAuthorizedServiceRoleOp(
        principal,
        async (admin) => {
          const { error } = await admin.from('smart_assistant_profiles').upsert(
            {
              user_id: principal.id,
              onboarding_completed: saved.onboardingCompleted,
              investment_horizon: saved.investmentHorizon,
              risk_tolerance: saved.riskTolerance,
              preferred_sectors: saved.preferredSectors,
              digest_cadence: saved.digestCadence,
              whatsapp_modes: { ...saved.whatsappModes },
              max_alerts_per_day: saved.maxAlertsPerDay,
              quiet_hours_start: saved.quietHoursStart,
              quiet_hours_end: saved.quietHoursEnd,
              compliance_acknowledged: saved.complianceAcknowledged,
              compliance_acknowledged_at: saved.complianceAcknowledgedAt,
            },
            { onConflict: 'user_id' },
          );
          if (error) throw error;
        },
      );
      return saved;
    } catch (err) {
      if (!isMissingMigrationTable(err)) throw err;
    }
  }

  const state = ensureState(principal.id, mode);
  state.profile = saved;
  return saved;
}

export async function upsertSmartWatchlistItem(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  payload: UpsertSmartWatchlistPayload,
): Promise<SmartWatchlistItem[]> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const companyId = typeof payload.companyId === 'string' ? payload.companyId.trim() : '';
  if (!companyId) {
    throw new SmartAssistantValidationError(['Select a company to monitor.']);
  }
  const targetMos = Number(payload.targetMarginOfSafetyPct);
  if (!Number.isFinite(targetMos) || targetMos < -50 || targetMos > 90) {
    throw new SmartAssistantValidationError([
      'Target margin of safety must be between -50% and 90%.',
    ]);
  }

  const nowIso = new Date().toISOString();
  const rule: StoredWatchlistRule = {
    id: crypto.randomUUID(),
    companyId,
    targetMarginOfSafetyPct: Math.round(targetMos * 10) / 10,
    alertOnValuation: Boolean(payload.alertOnValuation),
    alertOnResults: Boolean(payload.alertOnResults),
    alertOnAnnouncements: Boolean(payload.alertOnAnnouncements),
    alertOnThesisDeterioration: Boolean(payload.alertOnThesisDeterioration),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  let persisted = false;
  if (canPersistToSupabase(principal, mode) && isUuid(companyId)) {
    try {
      await executeAuthorizedServiceRoleOp(
        principal,
        async (admin) => {
          const { error } = await admin.from('smart_watchlist_items').upsert(
            {
              user_id: principal.id,
              company_id: rule.companyId,
              target_margin_of_safety_pct: rule.targetMarginOfSafetyPct,
              alert_on_valuation: rule.alertOnValuation,
              alert_on_results: rule.alertOnResults,
              alert_on_announcements: rule.alertOnAnnouncements,
              alert_on_thesis_deterioration: rule.alertOnThesisDeterioration,
            },
            { onConflict: 'user_id,company_id' },
          );
          if (error) throw error;
        },
      );
      persisted = true;
    } catch (err) {
      if (!isMissingMigrationTable(err)) throw err;
    }
  }

  if (!persisted) {
    const state = ensureState(principal.id, mode);
    const existingIdx = state.watchlistRules.findIndex((r) => r.companyId === companyId);
    if (existingIdx >= 0) {
      state.watchlistRules[existingIdx] = {
        ...rule,
        id: state.watchlistRules[existingIdx].id,
        createdAt: state.watchlistRules[existingIdx].createdAt,
      };
    } else {
      state.watchlistRules.unshift(rule);
    }
  }

  const ws = await getSmartAssistantWorkspace(principal, mode);
  return ws.watchlistItems;
}

export async function removeSmartWatchlistItem(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  itemId: string,
): Promise<SmartWatchlistItem[]> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const cleanId = itemId.trim();
  if (!cleanId) {
    throw new SmartAssistantValidationError(['Watchlist item ID is required.']);
  }

  let deletedInDb = false;
  if (canPersistToSupabase(principal, mode) && isUuid(cleanId)) {
    try {
      await executeAuthorizedServiceRoleOp(
        principal,
        async (admin) => {
          const { error } = await admin
            .from('smart_watchlist_items')
            .delete()
            .eq('user_id', principal.id)
            .eq('id', cleanId);
          if (error) throw error;
        },
      );
      deletedInDb = true;
    } catch (err) {
      if (!isMissingMigrationTable(err)) throw err;
    }
  }

  if (!deletedInDb) {
    const state = ensureState(principal.id, mode);
    const before = state.watchlistRules.length;
    state.watchlistRules = state.watchlistRules.filter((r) => r.id !== cleanId);
    if (state.watchlistRules.length === before) {
      throw new SmartAssistantNotFoundError('Watchlist item not found.');
    }
  }

  const ws = await getSmartAssistantWorkspace(principal, mode);
  return ws.watchlistItems;
}

export async function generateResearchDigest(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  cadence: 'DAILY' | 'WEEKLY',
): Promise<ResearchDigest> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (cadence !== 'DAILY' && cadence !== 'WEEKLY') {
    throw new SmartAssistantValidationError(['Digest cadence must be DAILY or WEEKLY.']);
  }

  const ws = await getSmartAssistantWorkspace(principal, mode);
  const digest = buildPersonalizedDigest({
    cadence,
    dataAsOf: ws.generatedAt,
    topOpportunities: ws.topOpportunities,
    valuationCandidates: ws.valuationCandidates,
    portfolioDevelopments: ws.portfolioDevelopments,
    riskAlerts: ws.riskRadarAlerts,
    briefing: ws.dailyMarketBriefing,
    sourceLabel: ws.dailyMarketBriefing.sourceLabel,
  });

  let persisted = false;
  if (canPersistToSupabase(principal, mode)) {
    try {
      await executeAuthorizedServiceRoleOp(
        principal,
        async (admin) => {
          const { error } = await admin.from('research_digests').insert({
            id: digest.id,
            user_id: principal.id,
            cadence: digest.cadence,
            title: digest.title,
            data_as_of: digest.dataAsOf,
            payload: {
              summaryBullets: digest.summaryBullets,
              topOpportunities: digest.topOpportunities,
              valuationCandidates: digest.valuationCandidates,
              portfolioDevelopments: digest.portfolioDevelopments,
              riskWarnings: digest.riskWarnings,
              marketBriefing: digest.marketBriefing,
              verifiedFactsCount: digest.verifiedFactsCount,
              estimatesCount: digest.estimatesCount,
              missingDataNotes: digest.missingDataNotes,
              factVsInterpretationNote: digest.factVsInterpretationNote,
              complianceNote: digest.complianceNote,
            },
            source_label: digest.sourceLabel,
          });
          if (error) throw error;
        },
      );
      persisted = true;
    } catch (err) {
      if (!isMissingMigrationTable(err)) throw err;
    }
  }

  if (!persisted) {
    const state = ensureState(principal.id, mode);
    state.digests = [digest, ...state.digests].slice(0, 12);
  }

  return digest;
}

export async function compareStocksWithAi(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  request: StockComparisonRequest,
): Promise<StockComparisonResult> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const uniqueIds = Array.from(
    new Set((request.companyIds ?? []).map((id) => String(id).trim()).filter(Boolean)),
  );
  if (uniqueIds.length < 2 || uniqueIds.length > 3) {
    throw new SmartAssistantValidationError(['Select 2 or 3 companies to compare.']);
  }

  const screener = await runScreener(principal, mode, {
    exchangeScope: 'ALL',
    page: 1,
    pageSize: 50,
  });
  const byId = new Map(screener.rows.map((r) => [r.id, r]));

  const loaded = await Promise.all(
    uniqueIds.map(async (id) => {
      const row = byId.get(id);
      if (!row) {
        throw new SmartAssistantNotFoundError(`Company ${id} not found in workspace universe.`);
      }
      const [finRes, valRes, scoreRes] = await Promise.allSettled([
        getCompanyFinancialAnalysis(principal, mode, id, 'CONSOLIDATED'),
        getCompanyValuationWorkspace(principal, mode, id, 'CONSOLIDATED'),
        getCompanyInvestmentScoringWorkspace(principal, mode, id, 'CONSOLIDATED'),
      ]);
      return { row, finRes, valRes, scoreRes };
    }),
  );

  const companies: StockComparisonCompanyHeader[] = loaded.map(({ row }) => ({
    companyId: row.id,
    companyName: row.companyName,
    tickerLabel: row.nseSymbol ?? row.bseScripCode ?? row.isin,
    sector: row.sector,
    priceDataTier: row.priceDataTier,
    marketDataUpdatedAt: row.marketDataUpdatedAt,
  }));

  const missingFieldsByCompanyId: Record<string, string[]> = {};
  const metricBuilders: Array<{
    key: string;
    label: string;
    unit: string;
    factLabel: StockComparisonMetricRow['factLabel'];
    extract: (entry: (typeof loaded)[number]) => string;
  }> = [
    {
      key: 'price',
      label: 'Latest Price',
      unit: 'INR',
      factLabel: 'VERIFIED_FACT',
      extract: (e) => formatInrCompact(e.row.lastPriceInr),
    },
    {
      key: 'marketCap',
      label: 'Market Cap',
      unit: 'INR Cr',
      factLabel: 'VERIFIED_FACT',
      extract: (e) =>
        e.row.marketCapCr !== null ? `₹${e.row.marketCapCr.toLocaleString('en-IN')}` : 'Unavailable',
    },
    {
      key: 'pe',
      label: 'P/E Ratio',
      unit: 'x',
      factLabel: 'VERIFIED_FACT',
      extract: (e) => (e.row.peRatio !== null ? `${e.row.peRatio.toFixed(1)}x` : 'Unavailable'),
    },
    {
      key: 'roce',
      label: 'ROCE',
      unit: '%',
      factLabel: 'VERIFIED_FACT',
      extract: (e) => formatPct(e.row.rocePct),
    },
    {
      key: 'roe',
      label: 'ROE',
      unit: '%',
      factLabel: 'VERIFIED_FACT',
      extract: (e) => formatPct(e.row.roePct),
    },
    {
      key: 'de',
      label: 'Debt / Equity',
      unit: 'x',
      factLabel: 'VERIFIED_FACT',
      extract: (e) =>
        e.row.debtToEquity !== null ? `${e.row.debtToEquity.toFixed(2)}x` : 'Unavailable',
    },
    {
      key: 'compositeScore',
      label: 'Composite Score',
      unit: '/100',
      factLabel: 'ESTIMATE',
      extract: (e) =>
        e.scoreRes.status === 'fulfilled' && e.scoreRes.value.evaluation.compositeScore !== null
          ? `${e.scoreRes.value.evaluation.compositeScore.toFixed(1)}/100`
          : 'Unavailable',
    },
    {
      key: 'intrinsicBase',
      label: 'Base Intrinsic Value',
      unit: 'INR',
      factLabel: 'ESTIMATE',
      extract: (e) =>
        e.valRes.status === 'fulfilled' &&
        e.valRes.value.calculation.scenarios.BASE.primaryIntrinsicValuePerShareInr !== null
          ? formatInrCompact(
              e.valRes.value.calculation.scenarios.BASE.primaryIntrinsicValuePerShareInr,
            )
          : 'Unavailable',
    },
    {
      key: 'mos',
      label: 'Margin of Safety',
      unit: '%',
      factLabel: 'ESTIMATE',
      extract: (e) =>
        e.valRes.status === 'fulfilled' &&
        e.valRes.value.calculation.scenarios.BASE.primaryMarginOfSafetyPct !== null
          ? formatPct(e.valRes.value.calculation.scenarios.BASE.primaryMarginOfSafetyPct)
          : 'Unavailable',
    },
    {
      key: 'pledge',
      label: 'Promoter Pledge',
      unit: '%',
      factLabel: 'VERIFIED_FACT',
      extract: (e) => {
        if (e.finRes.status !== 'fulfilled' || e.finRes.value.shareholdingPatterns.length === 0) {
          return 'Unavailable';
        }
        const sorted = [...e.finRes.value.shareholdingPatterns].sort((a, b) =>
          b.quarterEndDate.localeCompare(a.quarterEndDate),
        );
        return formatPct(sorted[0].promoterPledgedPct);
      },
    },
  ];

  const metrics: StockComparisonMetricRow[] = metricBuilders.map((def) => {
    const valuesByCompanyId: Record<string, string> = {};
    for (const entry of loaded) {
      const value = def.extract(entry);
      valuesByCompanyId[entry.row.id] = value;
      if (value === 'Unavailable') {
        const list = missingFieldsByCompanyId[entry.row.id] ?? [];
        list.push(def.label);
        missingFieldsByCompanyId[entry.row.id] = list;
      }
    }
    return {
      metricKey: def.key,
      label: def.label,
      unit: def.unit,
      factLabel: def.factLabel,
      valuesByCompanyId,
    };
  });

  const nowIso = new Date().toISOString();
  const baseResult: StockComparisonResult = {
    companies,
    metrics,
    missingFieldsByCompanyId,
    aiStatus: 'GEMINI_UNCONFIGURED',
    aiSummary: null,
    strengthsByCompany: [],
    risksByCompany: [],
    questionsToCheck: [],
    modelUsed: null,
    generatedAt: nowIso,
    factLabelNotice:
      'Metric table rows above are deterministic verified facts or valuation estimates. Any AI narrative below is strictly labelled as AI Interpretation.',
    disclaimer: ASSISTANT_COMPLIANCE_BANNER,
  };

  if (!isGeminiConfigured()) {
    return baseResult;
  }

  const ai = getGeminiClient();
  if (!ai) {
    return baseResult;
  }
  const focus = request.focusQuestion?.trim() || 'Compare business quality, balance sheet resilience, cash generation, and valuation safety margin.';

  try {
    const interaction = await ai.interactions.create({
      model: ASSISTANT_GEMINI_MODEL,
      system_instruction:
        'You are an institutional Indian equity research explainer inside INVESTOR360. STRICT RULES: (1) Reference ONLY facts and numbers in the supplied JSON table. (2) NEVER invent missing figures. (3) Explicitly mention Unavailable metrics. (4) NEVER recommend buying or selling any stock; provide balanced analytical observations and plain-language explanations.',
      input: JSON.stringify({
        companies,
        metrics,
        missingFieldsByCompanyId,
        focusQuestion: focus,
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            aiSummary: { type: 'string' },
            strengthsByCompany: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  tickerLabel: { type: 'string' },
                  points: { type: 'array', items: { type: 'string' } },
                },
                required: ['tickerLabel', 'points'],
              },
            },
            risksByCompany: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  tickerLabel: { type: 'string' },
                  points: { type: 'array', items: { type: 'string' } },
                },
                required: ['tickerLabel', 'points'],
              },
            },
            questionsToCheck: { type: 'array', items: { type: 'string' } },
          },
          required: ['aiSummary', 'strengthsByCompany', 'risksByCompany', 'questionsToCheck'],
        },
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return { ...baseResult, aiStatus: 'GEMINI_UNAVAILABLE' };
    }

    const parsed = JSON.parse(rawText) as {
      aiSummary?: string;
      strengthsByCompany?: Array<{ tickerLabel?: string; points?: string[] }>;
      risksByCompany?: Array<{ tickerLabel?: string; points?: string[] }>;
      questionsToCheck?: string[];
    };

    const companyByTicker = new Map(companies.map((c) => [c.tickerLabel.toLowerCase(), c.companyId]));
    return {
      ...baseResult,
      aiStatus: 'GENERATED',
      aiSummary: typeof parsed.aiSummary === 'string' ? parsed.aiSummary : null,
      strengthsByCompany: (parsed.strengthsByCompany ?? []).map((item) => ({
        companyId: companyByTicker.get((item.tickerLabel ?? '').toLowerCase()) ?? '',
        tickerLabel: String(item.tickerLabel ?? ''),
        points: parseStringArray(item.points).slice(0, 4),
      })),
      risksByCompany: (parsed.risksByCompany ?? []).map((item) => ({
        companyId: companyByTicker.get((item.tickerLabel ?? '').toLowerCase()) ?? '',
        tickerLabel: String(item.tickerLabel ?? ''),
        points: parseStringArray(item.points).slice(0, 4),
      })),
      questionsToCheck: parseStringArray(parsed.questionsToCheck).slice(0, 5),
      modelUsed: ASSISTANT_GEMINI_MODEL,
    };
  } catch {
    return { ...baseResult, aiStatus: 'GEMINI_UNAVAILABLE' };
  }
}

export async function explainResearchPlainLanguage(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  request: PlainLanguageExplanationRequest,
): Promise<PlainLanguageExplanation> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const question = typeof request.question === 'string' ? request.question.trim() : '';
  if (question.length < 4 || question.length > 500) {
    throw new SmartAssistantValidationError([
      'Enter a research question between 4 and 500 characters.',
    ]);
  }
  if (!isGeminiConfigured()) {
    throw new SmartAssistantGeminiNotConfiguredError(
      'Server-side GEMINI_API_KEY is not configured. Plain-language AI explanations remain disabled until configured.',
    );
  }

  let companyLabel: string | null = null;
  let groundedContext: Record<string, unknown> = { mode, question };

  if (request.companyId) {
    const [finRes, valRes, scoreRes] = await Promise.allSettled([
      getCompanyFinancialAnalysis(principal, mode, request.companyId, 'CONSOLIDATED'),
      getCompanyValuationWorkspace(principal, mode, request.companyId, 'CONSOLIDATED'),
      getCompanyInvestmentScoringWorkspace(principal, mode, request.companyId, 'CONSOLIDATED'),
    ]);
    if (finRes.status === 'fulfilled') {
      companyLabel = `${finRes.value.company.nseSymbol ?? finRes.value.company.bseScripCode ?? ''} (${finRes.value.company.companyName})`.trim();
      const latest = [...finRes.value.annualStatements].sort((a, b) =>
        b.fiscalYear.localeCompare(a.fiscalYear),
      )[0];
      groundedContext = {
        ...groundedContext,
        company: companyLabel,
        latestFiscalYear: latest?.fiscalYear ?? null,
        revenueCr: latest?.revenueCr ?? null,
        patCr: latest?.patCr ?? null,
        ebitdaMarginPct: latest?.ebitdaMarginPct ?? null,
        debtToEquity: latest?.debtToEquity ?? null,
        cfoCr: latest?.cfoCr ?? null,
        freeCashFlowCr: latest?.freeCashFlowCr ?? null,
      };
    }
    if (valRes.status === 'fulfilled') {
      groundedContext.valuationBaseInr =
        valRes.value.calculation.scenarios.BASE.primaryIntrinsicValuePerShareInr;
      groundedContext.marginOfSafetyPct =
        valRes.value.calculation.scenarios.BASE.primaryMarginOfSafetyPct;
    }
    if (scoreRes.status === 'fulfilled') {
      groundedContext.scores = {
        businessQuality: scoreRes.value.evaluation.businessQuality.score,
        financialStrength: scoreRes.value.evaluation.financialStrength.score,
        valuation: scoreRes.value.evaluation.valuationAttractiveness.score,
        composite: scoreRes.value.evaluation.compositeScore,
      };
    }
  }

  const ai = getGeminiClient();
  if (!ai) {
    throw new SmartAssistantGeminiNotConfiguredError(
      'Server-side GEMINI_API_KEY is not configured. Plain-language AI explanations remain disabled until configured.',
    );
  }
  try {
    const interaction = await ai.interactions.create({
      model: ASSISTANT_GEMINI_MODEL,
      system_instruction:
        'You explain Indian equity research concepts and verified company metrics in clear, simple English for long-term investors. STRICT RULES: (1) Only reference facts inside the provided JSON; never invent missing numbers. (2) Clearly list missing data items. (3) Never issue buy/sell advice or guarantee returns.',
      input: JSON.stringify(groundedContext),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
            summary: { type: 'string' },
            keyFacts: { type: 'array', items: { type: 'string' } },
            whatItMeans: { type: 'string' },
            whatIsMissing: { type: 'array', items: { type: 'string' } },
          },
          required: ['topic', 'summary', 'keyFacts', 'whatItMeans', 'whatIsMissing'],
        },
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new SmartAssistantGeminiUpstreamError('Gemini returned an empty explanation.');
    }
    const parsed = JSON.parse(rawText) as {
      topic?: string;
      summary?: string;
      keyFacts?: string[];
      whatItMeans?: string;
      whatIsMissing?: string[];
    };

    return {
      topic: typeof parsed.topic === 'string' ? parsed.topic : 'Research Explanation',
      companyLabel,
      summary: typeof parsed.summary === 'string' ? parsed.summary : 'Explanation unavailable.',
      keyFacts: parseStringArray(parsed.keyFacts).slice(0, 6),
      whatItMeans: typeof parsed.whatItMeans === 'string' ? parsed.whatItMeans : '',
      whatIsMissing: parseStringArray(parsed.whatIsMissing).slice(0, 6),
      modelUsed: ASSISTANT_GEMINI_MODEL,
      generatedAt: new Date().toISOString(),
      factLabel: 'AI_INTERPRETATION',
      disclaimer: ASSISTANT_COMPLIANCE_BANNER,
    };
  } catch (err) {
    if (err instanceof SmartAssistantGeminiUpstreamError) throw err;
    throw new SmartAssistantGeminiUpstreamError(
      err instanceof Error ? err.message : 'Gemini explanation failed.',
    );
  }
}

export async function queueSmartWhatsAppDigest(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  payload: {
    digestMode: WhatsAppDigestMode;
    entityKey?: string;
    summaryLine?: string;
    recipientPhoneE164?: string | null;
  },
): Promise<{
  log: WhatsAppDigestDispatchLog;
  dispatchLogs: WhatsAppDigestDispatchLog[];
}> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const digestMode = payload.digestMode;
  if (digestMode !== 'DAILY' && digestMode !== 'WEEKLY' && digestMode !== 'CRITICAL_ALERT') {
    throw new SmartAssistantValidationError(['Invalid WhatsApp digest mode.']);
  }

  const ws = await getSmartAssistantWorkspace(principal, mode);
  const nowIso = new Date().toISOString();
  const dateBucket = digestMode === 'WEEKLY' ? nowIso.slice(0, 7) + '-W' + Math.ceil(Number(nowIso.slice(8, 10)) / 7) : nowIso.slice(0, 10);
  const entityKey = (payload.entityKey?.trim() || digestMode.toLowerCase()).slice(0, 64);
  const dedupKey = computeNotificationDedupKey(principal.id, digestMode, dateBucket, entityKey);
  const summaryPreview = (
    payload.summaryLine?.trim() || ws.dailyMarketBriefing.headline
  ).slice(0, 220);

  const normalizedPhone = payload.recipientPhoneE164
    ? normalizeE164Phone(payload.recipientPhoneE164)
    : null;
  const recipientMasked = normalizedPhone
    ? maskPhoneNumber(normalizedPhone)
    : ws.whatsappRecipientMasked;

  // Step 1: Check dedup / overload cap / quiet hours / mode toggle
  const gate = shouldAllowNotificationDispatch({
    profile: ws.profile,
    mode: digestMode,
    dedupKey,
    recentLogs: ws.dispatchLogs,
    nowIso,
  });

  let log: WhatsAppDigestDispatchLog;
  if (!gate.allowed) {
    log = {
      id: crypto.randomUUID(),
      dedupKey,
      mode: digestMode,
      status: gate.status,
      reason: gate.reason,
      summaryPreview,
      recipientMasked,
      providerMessageId: null,
      attemptedAt: nowIso,
    };
  } else if (!ws.whatsappOptedIn) {
    log = {
      id: crypto.randomUUID(),
      dedupKey,
      mode: digestMode,
      status: 'BLOCKED_NO_CONSENT',
      reason: 'Explicit WhatsApp opt-in consent is not active in Opportunity Desk.',
      summaryPreview,
      recipientMasked,
      providerMessageId: null,
      attemptedAt: nowIso,
    };
  } else if (!ws.whatsappPlatformStatus.configured) {
    log = {
      id: crypto.randomUUID(),
      dedupKey,
      mode: digestMode,
      status: 'UNCONFIGURED',
      reason: `Live messaging is disabled. Missing server env vars: ${ws.whatsappPlatformStatus.missingEnvVars.join(', ')}.`,
      summaryPreview,
      recipientMasked,
      providerMessageId: null,
      attemptedAt: nowIso,
    };
  } else {
    // Live dispatch intentionally remains gated behind explicit activation in this release
    log = {
      id: crypto.randomUUID(),
      dedupKey,
      mode: digestMode,
      status: 'UNCONFIGURED',
      reason: 'Preview logged only — live WhatsApp message dispatch is intentionally disabled in this build.',
      summaryPreview,
      recipientMasked,
      providerMessageId: null,
      attemptedAt: nowIso,
    };
  }

  let persisted = false;
  if (canPersistToSupabase(principal, mode)) {
    try {
      await executeAuthorizedServiceRoleOp(
        principal,
        async (admin) => {
          const { error } = await admin.from('assistant_notification_dedup').insert({
            id: log.id,
            user_id: principal.id,
            dedup_key: log.dedupKey,
            mode: log.mode,
            status: log.status,
            reason: log.reason,
            summary_preview: log.summaryPreview,
            recipient_masked: log.recipientMasked,
            provider_message_id: log.providerMessageId,
          });
          if (error) throw error;
        },
      );
      persisted = true;
    } catch (err) {
      if (!isMissingMigrationTable(err)) throw err;
    }
  }

  if (!persisted) {
    const state = ensureState(principal.id, mode);
    state.dispatchLogs = [log, ...state.dispatchLogs].slice(0, 30);
    return { log, dispatchLogs: state.dispatchLogs };
  }

  const refreshed = await getSmartAssistantWorkspace(principal, mode);
  return { log, dispatchLogs: refreshed.dispatchLogs };
}
