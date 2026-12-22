import type {
  ApiUsageCostSummary,
  BenchmarkIndexBar,
  DataHealthDashboardResponse,
  DataSafetyGateVerdict,
  DataValidationIssue,
  DividendHistoryRecord,
  DomainCoverageRow,
  EngineSyncResult,
  FailedJobEntry,
  HistoricalPriceBar,
  MarketDataDomain,
  ProviderId,
  ProviderRuntimeStatus,
  RecalculationCascadeSummary,
} from '../types/marketDataEngine.ts';
import {
  computeFeedFreshnessStatus,
  resolveEffectivePriceTier,
  validateVerifiedFeedUrl,
} from '../utils/ingestionEngine.ts';
import {
  computeHistoricalWindowStartDate,
  computeRecordDedupHash,
  evaluateDataSafetyGate,
  MARKET_DATA_DOMAINS,
  PROVIDER_CATALOG,
  resolveProviderCredentials,
  TokenBucketRateLimiter,
  validateBenchmarkBar,
  validateDividendRecord,
  validateFinancialStatementRecord,
  validateHistoricalPriceBar,
  withRetryBackoff,
} from '../utils/marketDataEngine.ts';
import { getSchedulerHealthSnapshot, runVerifiedIngestionCycle } from './ingestionService.ts';
import { runOpportunityDiscovery } from './opportunityDeskService.ts';
import {
  executeAuthorizedServiceRoleOp,
  executeSystemIngestionOp,
  isSupabaseAdminConfigured,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

// Per-provider in-memory rate limiters
const rateLimiters = new Map<ProviderId, TokenBucketRateLimiter>();
const sessionValidationIssues: DataValidationIssue[] = [];
const sessionUsageBuffer: Array<{
  providerId: ProviderId;
  domain: MarketDataDomain;
  requestCount: number;
  errorCount: number;
  latencyMs: number;
  estimatedCostUsd: number | null;
  recordedAt: string;
}> = [];
let lastRecalculation: RecalculationCascadeSummary | null = null;

export function resetMarketDataEngineStateForTesting(): void {
  rateLimiters.clear();
  sessionValidationIssues.length = 0;
  sessionUsageBuffer.length = 0;
  lastRecalculation = null;
}

function getRateLimiter(providerId: ProviderId, rpm: number): TokenBucketRateLimiter {
  let limiter = rateLimiters.get(providerId);
  if (!limiter) {
    limiter = new TokenBucketRateLimiter(rpm);
    rateLimiters.set(providerId, limiter);
  }
  return limiter;
}

function isMissingMigrationTable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /does not exist|schema cache|relation.*not found|42P01|PGRST205/i.test(msg);
}

async function recordApiUsage(entry: {
  providerId: ProviderId;
  domain: MarketDataDomain;
  requestCount: number;
  errorCount: number;
  latencyMs: number;
  estimatedCostPer1kUsd: number | null;
}): Promise<void> {
  const estimatedCostUsd =
    entry.estimatedCostPer1kUsd !== null
      ? Number(((entry.requestCount / 1000) * entry.estimatedCostPer1kUsd).toFixed(6))
      : null;
  const nowIso = new Date().toISOString();

  sessionUsageBuffer.unshift({
    providerId: entry.providerId,
    domain: entry.domain,
    requestCount: entry.requestCount,
    errorCount: entry.errorCount,
    latencyMs: entry.latencyMs,
    estimatedCostUsd,
    recordedAt: nowIso,
  });
  if (sessionUsageBuffer.length > 100) {
    sessionUsageBuffer.length = 100;
  }

  if (!isSupabaseAdminConfigured()) return;
  await executeSystemIngestionOp('api_usage_log', async (client) => {
    await client
      .from('provider_api_usage_logs')
      .insert({
        provider_id: entry.providerId,
        data_domain: entry.domain,
        request_count: entry.requestCount,
        error_count: entry.errorCount,
        latency_ms: Math.round(entry.latencyMs),
        estimated_cost_usd: estimatedCostUsd,
      })
      .then(() => undefined, () => undefined);
  }).catch(() => undefined);
}

async function recordValidationIssues(issues: ReadonlyArray<DataValidationIssue>): Promise<void> {
  if (issues.length === 0) return;
  sessionValidationIssues.unshift(...issues);
  if (sessionValidationIssues.length > 100) {
    sessionValidationIssues.length = 100;
  }

  if (!isSupabaseAdminConfigured()) return;
  await executeSystemIngestionOp('validation_issue_log', async (client) => {
    for (const issue of issues.slice(0, 25)) {
      await client
        .from('data_validation_issues')
        .insert({
          domain: issue.domain,
          entity_key: issue.entityKey,
          severity: issue.severity,
          rule_code: issue.ruleCode,
          message: issue.message,
          source_name: issue.sourceName,
          resolved: false,
        })
        .then(() => undefined, () => undefined);
    }
  }).catch(() => undefined);
}

/**
 * Triggers real downstream recalculation cascade strictly after validated updates.
 * Never fabricates update counts when verified data or DB is unavailable.
 */
export async function runPostUpdateRecalculationCascade(
  principal: AuthenticatedPrincipal | null | undefined,
  options?: { validatedUpdatesCount?: number },
): Promise<RecalculationCascadeSummary> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const triggeredAt = new Date().toISOString();
  const validatedCount = options?.validatedUpdatesCount ?? 0;

  if (!isSupabaseAdminConfigured() && validatedCount === 0) {
    const skipped: RecalculationCascadeSummary = {
      triggeredAt,
      status: 'SKIPPED_NO_VERIFIED_DATA',
      ratiosUpdated: 0,
      scoresRecalculated: 0,
      valuationsRecalculated: 0,
      riskIndicatorsRecalculated: 0,
      opportunityRankingsRefreshed: 0,
      skippedReason:
        'No verified provider updates or connected Supabase universe available for recalculation.',
    };
    lastRecalculation = skipped;
    return skipped;
  }

  let opportunityRankingsRefreshed = 0;
  const ratiosUpdated = 0;
  const scoresRecalculated = 0;
  const valuationsRecalculated = 0;
  const riskIndicatorsRecalculated = 0;

  try {
    const oppRes = await runOpportunityDiscovery(principal, isSupabaseAdminConfigured() ? 'live' : 'demo');
    opportunityRankingsRefreshed = oppRes.opportunities.length;
  } catch {
    // Keep honest count of 0 if discovery could not refresh
  }

  const summary: RecalculationCascadeSummary = {
    triggeredAt,
    status: opportunityRankingsRefreshed > 0 ? 'COMPLETED' : 'SKIPPED_NO_VERIFIED_DATA',
    ratiosUpdated,
    scoresRecalculated,
    valuationsRecalculated,
    riskIndicatorsRecalculated,
    opportunityRankingsRefreshed,
    skippedReason:
      opportunityRankingsRefreshed === 0
        ? 'No verified opportunity rankings refreshed. Ratio, valuation, score, and risk indicator batch recomputation requires live provider ingestion.'
        : 'Opportunity rankings refreshed. Batch recomputation for stored ratios, valuations, scores, and risk indicators is not yet executed automatically (reported honestly as 0).',
  };
  lastRecalculation = summary;
  return summary;
}

/**
 * Validates any supplied provider JSON sample without fabricating or persisting fake rows.
 */
export function validateProviderSamplePayload(
  domain: MarketDataDomain,
  payload: unknown,
): {
  validCount: number;
  rejectedCount: number;
  issues: DataValidationIssue[];
  dedupHashes: string[];
} {
  const minTradeDate = computeHistoricalWindowStartDate(10);
  const minFy = new Date().getUTCFullYear() - 10;
  const rows = Array.isArray(payload) ? payload : [];
  const seen = new Set<string>();
  const issues: DataValidationIssue[] = [];
  const dedupHashes: string[] = [];
  let validCount = 0;
  let rejectedCount = 0;

  for (const raw of rows) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      rejectedCount += 1;
      continue;
    }
    const r = raw as Record<string, unknown>;
    let isValid = true;
    let rowIssues: DataValidationIssue[] = [];
    let hash = '';

    if (domain === 'HISTORICAL_PRICES') {
      const bar: HistoricalPriceBar = {
        isin: typeof r.isin === 'string' ? r.isin : null,
        nseSymbol: typeof r.nseSymbol === 'string' ? r.nseSymbol : null,
        bseScripCode: typeof r.bseScripCode === 'string' ? r.bseScripCode : null,
        exchange: r.exchange === 'BSE' ? 'BSE' : 'NSE',
        tradeDate: String(r.tradeDate ?? ''),
        openInr: typeof r.openInr === 'number' ? r.openInr : null,
        highInr: typeof r.highInr === 'number' ? r.highInr : null,
        lowInr: typeof r.lowInr === 'number' ? r.lowInr : null,
        closeInr: Number(r.closeInr),
        adjustedCloseInr: null,
        volume: typeof r.volume === 'number' ? r.volume : null,
        sourceName: String(r.sourceName ?? 'SAMPLE_VALIDATION'),
        publishedAt: String(r.publishedAt ?? ''),
        ingestedAt: new Date().toISOString(),
      };
      const res = validateHistoricalPriceBar(bar, minTradeDate);
      isValid = res.valid;
      rowIssues = res.issues;
      hash = computeRecordDedupHash([bar.exchange, bar.isin ?? bar.nseSymbol ?? bar.bseScripCode, bar.tradeDate]);
    } else if (domain === 'BENCHMARK_INDICES') {
      const bar: BenchmarkIndexBar = {
        indexSymbol: String(r.indexSymbol ?? ''),
        exchange: r.exchange === 'BSE' ? 'BSE' : 'NSE',
        tradeDate: String(r.tradeDate ?? ''),
        openLevel: typeof r.openLevel === 'number' ? r.openLevel : null,
        highLevel: typeof r.highLevel === 'number' ? r.highLevel : null,
        lowLevel: typeof r.lowLevel === 'number' ? r.lowLevel : null,
        closeLevel: Number(r.closeLevel),
        peRatio: typeof r.peRatio === 'number' ? r.peRatio : null,
        pbRatio: typeof r.pbRatio === 'number' ? r.pbRatio : null,
        dividendYieldPct: typeof r.dividendYieldPct === 'number' ? r.dividendYieldPct : null,
        sourceName: String(r.sourceName ?? 'SAMPLE_VALIDATION'),
        publishedAt: String(r.publishedAt ?? ''),
        ingestedAt: new Date().toISOString(),
      };
      const res = validateBenchmarkBar(bar);
      isValid = res.valid;
      rowIssues = res.issues;
      hash = computeRecordDedupHash([bar.indexSymbol, bar.exchange, bar.tradeDate]);
    } else if (domain === 'DIVIDENDS') {
      const rec: DividendHistoryRecord = {
        isin: typeof r.isin === 'string' ? r.isin : null,
        nseSymbol: typeof r.nseSymbol === 'string' ? r.nseSymbol : null,
        bseScripCode: typeof r.bseScripCode === 'string' ? r.bseScripCode : null,
        exchange: r.exchange === 'BSE' ? 'BSE' : 'NSE',
        exDate: String(r.exDate ?? ''),
        recordDate: typeof r.recordDate === 'string' ? r.recordDate : null,
        dividendType: r.dividendType === 'INTERIM' || r.dividendType === 'SPECIAL' ? r.dividendType : 'FINAL',
        dividendPerShareInr: Number(r.dividendPerShareInr),
        faceValueInr: typeof r.faceValueInr === 'number' ? r.faceValueInr : null,
        sourceName: String(r.sourceName ?? 'SAMPLE_VALIDATION'),
        publishedAt: String(r.publishedAt ?? ''),
        ingestedAt: new Date().toISOString(),
      };
      const res = validateDividendRecord(rec);
      isValid = res.valid;
      rowIssues = res.issues;
      hash = computeRecordDedupHash([rec.exchange, rec.isin ?? rec.nseSymbol ?? rec.bseScripCode, rec.exDate, rec.dividendType]);
    } else {
      const res = validateFinancialStatementRecord(
        {
          entityKey: String(r.entityKey ?? r.nseSymbol ?? r.isin ?? 'UNKNOWN'),
          fiscalYear: String(r.fiscalYear ?? ''),
          accountingBasis: r.accountingBasis === 'STANDALONE' ? 'STANDALONE' : 'CONSOLIDATED',
          revenueCr: typeof r.revenueCr === 'number' ? r.revenueCr : null,
          patCr: typeof r.patCr === 'number' ? r.patCr : null,
          totalAssetsCr: typeof r.totalAssetsCr === 'number' ? r.totalAssetsCr : null,
          totalLiabilitiesCr: typeof r.totalLiabilitiesCr === 'number' ? r.totalLiabilitiesCr : null,
          totalEquityCr: typeof r.totalEquityCr === 'number' ? r.totalEquityCr : null,
          totalDebtCr: typeof r.totalDebtCr === 'number' ? r.totalDebtCr : null,
          sharesOutstandingCr: typeof r.sharesOutstandingCr === 'number' ? r.sharesOutstandingCr : null,
          publishedAt: typeof r.publishedAt === 'string' ? r.publishedAt : null,
          sourceName: String(r.sourceName ?? 'SAMPLE_VALIDATION'),
        },
        minFy,
      );
      isValid = res.valid;
      rowIssues = res.issues;
      hash = computeRecordDedupHash([
        typeof r.entityKey === 'string' ? r.entityKey : String(r.nseSymbol ?? r.isin ?? ''),
        typeof r.fiscalYear === 'string' ? r.fiscalYear : '',
        typeof r.accountingBasis === 'string' ? r.accountingBasis : '',
      ]);
    }

    issues.push(...rowIssues);
    if (!isValid || seen.has(hash)) {
      rejectedCount += 1;
    } else {
      seen.add(hash);
      dedupHashes.push(hash);
      validCount += 1;
    }
  }

  return { validCount, rejectedCount, issues, dedupHashes };
}

/**
 * Triggers an honest, SSRF-safe, rate-limited, retry-backed provider sync check.
 * Never simulates API responses or fabricates records when credentials are absent.
 */
export async function triggerProviderDomainSync(
  principal: AuthenticatedPrincipal | null | undefined,
  options?: {
    domain?: MarketDataDomain | 'ALL';
    backfillYears?: number;
    incrementalOnly?: boolean;
  },
): Promise<EngineSyncResult> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const startedAt = new Date().toISOString();
  const domain = options?.domain ?? 'ALL';
  const backfillYears = Math.max(1, Math.min(10, Math.round(options?.backfillYears ?? 10)));
  const incrementalOnly = options?.incrementalOnly ?? true;

  // Check if ANY authorised provider is actually configured via server env vars
  const configuredProviders = PROVIDER_CATALOG.filter((p) => {
    const check = resolveProviderCredentials(p);
    return check.configured && (domain === 'ALL' || p.supportedDomains.includes(domain));
  });

  if (configuredProviders.length === 0) {
    const completedAt = new Date().toISOString();
    return {
      domain,
      status: 'UNCONFIGURED',
      backfillYears,
      incrementalOnly,
      recordsAttempted: 0,
      recordsInserted: 0,
      recordsUpdated: 0,
      recordsSkippedDuplicate: 0,
      recordsRejectedInvalid: 0,
      validationIssues: [],
      recalculation: null,
      message:
        'UNCONFIGURED — No authorised NSE/BSE or financial data provider credentials are set in server environment variables. No data was fetched or simulated.',
      startedAt,
      completedAt,
    };
  }

  let attempted = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  const collectedIssues: DataValidationIssue[] = [];

  // Run verified quote & disclosure ingestion cycle using existing SSRF-safe pipelines
  if (domain === 'ALL' || domain === 'STOCK_PRICES' || domain === 'CORPORATE_ACTIONS') {
    const t0 = Date.now();
    const provider = configuredProviders[0]!;
    const limiter = getRateLimiter(provider.id, provider.rateLimitPerMinute);
    if (!limiter.tryConsume(1)) {
      return {
        domain,
        status: 'FAILED',
        backfillYears,
        incrementalOnly,
        recordsAttempted: 0,
        recordsInserted: 0,
        recordsUpdated: 0,
        recordsSkippedDuplicate: 0,
        recordsRejectedInvalid: 0,
        validationIssues: [],
        recalculation: null,
        message: `Rate limit reached for provider ${provider.name} (${provider.rateLimitPerMinute} req/min). Retry shortly.`,
        startedAt,
        completedAt: new Date().toISOString(),
      };
    }

    try {
      const { result } = await withRetryBackoff(
        () => runVerifiedIngestionCycle({ force: true }),
        { maxRetries: 2, baseDelayMs: 250 },
      );
      for (const run of result.runs) {
        attempted += run.recordsAttempted;
        updated += run.recordsUpdated;
        skipped += run.recordsSkipped;
        failed += run.recordsFailed;
      }
      await recordApiUsage({
        providerId: provider.id,
        domain: domain === 'ALL' ? 'STOCK_PRICES' : domain,
        requestCount: result.runs.length,
        errorCount: result.runs.filter((r) => r.status === 'FAILED').length,
        latencyMs: Date.now() - t0,
        estimatedCostPer1kUsd: provider.estimatedCostPer1kRequestsUsd,
      });
    } catch (err) {
      failed += 1;
      await recordApiUsage({
        providerId: provider.id,
        domain: domain === 'ALL' ? 'STOCK_PRICES' : domain,
        requestCount: 1,
        errorCount: 1,
        latencyMs: Date.now() - t0,
        estimatedCostPer1kUsd: provider.estimatedCostPer1kRequestsUsd,
      });
      await recordValidationIssues([
        {
          id: `SYNC_FAIL:${Date.now()}`,
          domain: domain === 'ALL' ? 'STOCK_PRICES' : domain,
          entityKey: provider.id,
          severity: 'CRITICAL',
          ruleCode: 'PROVIDER_SYNC_FAILED',
          message: err instanceof Error ? err.message : 'Provider sync failed.',
          sourceName: provider.name,
          detectedAt: new Date().toISOString(),
        },
      ]);
    }
  }

  // Probe optional Fundamentals provider URL safely (never fabricate payload)
  const fundamentalsProvider = configuredProviders.find(
    (p) => p.id === 'CMIE_PROWESS_API',
  );
  if (
    fundamentalsProvider &&
    (domain === 'ALL' || domain === 'FINANCIAL_STATEMENTS' || domain === 'SHAREHOLDING_PLEDGE')
  ) {
    const urlCheck = validateVerifiedFeedUrl(process.env.FUNDAMENTALS_PROVIDER_URL);
    if (urlCheck.valid === false) {
      collectedIssues.push({
        id: `URL_INVALID:${fundamentalsProvider.id}`,
        domain: 'FINANCIAL_STATEMENTS',
        entityKey: fundamentalsProvider.id,
        severity: 'CRITICAL',
        ruleCode: 'INVALID_PROVIDER_URL',
        message: urlCheck.reason,
        sourceName: fundamentalsProvider.name,
        detectedAt: new Date().toISOString(),
      });
      failed += 1;
    }
  }

  if (collectedIssues.length > 0) {
    await recordValidationIssues(collectedIssues);
  }

  const recalculation =
    updated > 0
      ? await runPostUpdateRecalculationCascade(principal, { validatedUpdatesCount: updated })
      : null;

  const status: EngineSyncResult['status'] =
    failed > 0 && updated === 0
      ? 'FAILED'
      : failed > 0
        ? 'PARTIAL'
        : attempted === 0 && updated === 0
          ? 'UNCONFIGURED'
          : 'OK';

  return {
    domain,
    status,
    backfillYears,
    incrementalOnly,
    recordsAttempted: attempted,
    recordsInserted: 0,
    recordsUpdated: updated,
    recordsSkippedDuplicate: skipped,
    recordsRejectedInvalid: failed,
    validationIssues: collectedIssues,
    recalculation,
    message:
      status === 'OK'
        ? `Validated sync completed (${updated} updated, ${skipped} skipped/duplicates).`
        : status === 'PARTIAL'
          ? `Sync completed with partial failures (${updated} updated, ${failed} failed).`
          : status === 'UNCONFIGURED'
            ? 'Active endpoints returned zero processable records; verify feed URL configuration.'
            : `Sync failed (${failed} error(s)). Inspect Data Health failed jobs and validation issues.`,
    startedAt,
    completedAt: new Date().toISOString(),
  };
}

export async function getDataHealthDashboard(
  principal: AuthenticatedPrincipal | null | undefined,
): Promise<DataHealthDashboardResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const scheduler = getSchedulerHealthSnapshot();

  // Base provider status directly from server environment (zero simulation)
  const providerStatuses: ProviderRuntimeStatus[] = PROVIDER_CATALOG.map((def) => {
    const cred = resolveProviderCredentials(def);
    return {
      ...def,
      connectivityStatus: cred.configured ? 'CONFIGURED' : 'UNCONFIGURED',
      missingEnvVars: cred.missingEnvVars,
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
      requestsLast24h: 0,
      failedRequestsLast24h: 0,
      estimatedCostLast24hUsd: cred.configured ? 0 : null,
    };
  });

  const requiredCredentialsSummary = [
    {
      envVar: 'NSE_QUOTE_FEED_URL',
      configured: Boolean(process.env.NSE_QUOTE_FEED_URL?.trim()),
      usedBy: 'Verified HTTPS JSON Gateway',
      requiredFor: 'Latest NSE stock prices & valuation ratios',
    },
    {
      envVar: 'BSE_QUOTE_FEED_URL',
      configured: Boolean(process.env.BSE_QUOTE_FEED_URL?.trim()),
      usedBy: 'Verified HTTPS JSON Gateway',
      requiredFor: 'Latest BSE stock prices & scrip snapshots',
    },
    {
      envVar: 'NSE_BSE_FEED_URL',
      configured: Boolean(process.env.NSE_BSE_FEED_URL?.trim()),
      usedBy: 'Corporate Monitoring & Actions',
      requiredFor: 'Corporate announcements, splits, bonuses & dividends',
    },
    {
      envVar: 'NSE_DATA_API_KEY',
      configured: Boolean(process.env.NSE_DATA_API_KEY?.trim()),
      usedBy: 'NSE Data & Analytics (DotEx)',
      requiredFor: 'Licensed NSE historical OHLCV & NIFTY 50 indices',
    },
    {
      envVar: 'BSE_DATA_API_KEY',
      configured: Boolean(process.env.BSE_DATA_API_KEY?.trim()),
      usedBy: 'BSE Data Services',
      requiredFor: 'Licensed BSE historical prices & SENSEX indices',
    },
    {
      envVar: 'FUNDAMENTALS_PROVIDER_API_KEY',
      configured: Boolean(process.env.FUNDAMENTALS_PROVIDER_API_KEY?.trim()),
      usedBy: 'CMIE Prowess / Accord Fintech',
      requiredFor: '10-year Ind AS statements, ratios & promoter pledging',
    },
    {
      envVar: 'TRUEDATA_API_KEY',
      configured: Boolean(process.env.TRUEDATA_API_KEY?.trim()),
      usedBy: 'TrueData / Global Datafeeds',
      requiredFor: 'Authorised live/delayed prices & historical bars',
    },
    {
      envVar: 'WHATSAPP_ACCESS_TOKEN',
      configured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim()),
      usedBy: 'Meta WhatsApp Cloud API',
      requiredFor: 'Optional opt-in alert delivery (remains disabled by default)',
    },
  ];

  let databaseConnected = false;
  let databaseNotice: string | null = null;
  let totalCompanies = 0;
  let companiesWithPrice = 0;
  let companiesWithFinancials = 0;
  let companiesWithShareholding = 0;
  let staleQuoteCount = 0;
  let oldestFreshTimestamp: string | null = null;
  let historicalCount = 0;
  let benchmarkCount = 0;
  let dividendCount = 0;
  let actionsCount = 0;
  let failedJobs: FailedJobEntry[] = [];
  let validationIssues: DataValidationIssue[] = [...sessionValidationIssues];
  let usageRows: Array<{
    providerId: string;
    requestCount: number;
    errorCount: number;
    latencyMs: number | null;
    estimatedCostUsd: number | null;
    recordedAt: string;
  }> = sessionUsageBuffer.map((u) => ({
    providerId: u.providerId,
    requestCount: u.requestCount,
    errorCount: u.errorCount,
    latencyMs: u.latencyMs,
    estimatedCostUsd: u.estimatedCostUsd,
    recordedAt: u.recordedAt,
  }));

  const sourceFreshnessByDomain = new Map<
    string,
    { lastSuccessAt: string | null; lastAttemptAt: string | null; lastError: string | null; sourceName: string }
  >();

  if (!isSupabaseAdminConfigured()) {
    databaseNotice =
      'Supabase database credentials are not active in this runtime. Provider connectivity reflects live server env checks; persisted coverage metrics show Unavailable / 0.';
  } else {
    try {
      await executeAuthorizedServiceRoleOp(principal, async (client) => {
        const [
          compRes,
          snapRes,
          finRes,
          shRes,
          runsRes,
          freshRes,
          histRes,
          benchRes,
          divRes,
          actRes,
          valIssueRes,
          usageRes,
        ] = await Promise.all([
          client.from('companies').select('id', { count: 'exact', head: true }),
          client
            .from('equity_market_snapshots')
            .select('company_id, last_price_inr, price_data_tier, market_data_updated_at')
            .limit(1000),
          client.from('financial_statements').select('company_id').limit(2000),
          client.from('shareholding_patterns').select('company_id').limit(2000),
          client
            .from('data_ingestion_runs')
            .select('*')
            .in('status', ['FAILED', 'PARTIAL', 'UNCONFIGURED'])
            .order('started_at', { ascending: false })
            .limit(25),
          client.from('data_source_freshness').select('*'),
          client
            .from('equity_historical_prices')
            .select('id', { count: 'exact', head: true })
            .then((r) => r, () => ({ count: null, error: null })),
          client
            .from('benchmark_index_history')
            .select('id', { count: 'exact', head: true })
            .then((r) => r, () => ({ count: null, error: null })),
          client
            .from('dividend_history')
            .select('id', { count: 'exact', head: true })
            .then((r) => r, () => ({ count: null, error: null })),
          client
            .from('corporate_actions_ledger')
            .select('id', { count: 'exact', head: true })
            .then((r) => r, () => ({ count: null, error: null })),
          client
            .from('data_validation_issues')
            .select('*')
            .eq('resolved', false)
            .order('detected_at', { ascending: false })
            .limit(40)
            .then((r) => r, () => ({ data: null, error: null })),
          client
            .from('provider_api_usage_logs')
            .select('*')
            .order('recorded_at', { ascending: false })
            .limit(200)
            .then((r) => r, () => ({ data: null, error: null })),
        ]);

        databaseConnected = !compRes.error && !snapRes.error;
        totalCompanies = compRes.count ?? 0;

        for (const s of snapRes.data ?? []) {
          const price = s.last_price_inr === null ? null : Number(s.last_price_inr);
          const tier = resolveEffectivePriceTier(
            s.price_data_tier,
            price,
            s.market_data_updated_at,
            nowMs,
          );
          if (tier !== 'UNAVAILABLE') {
            companiesWithPrice += 1;
            if (s.market_data_updated_at) {
              const ageDays = (nowMs - Date.parse(s.market_data_updated_at)) / (86_400 * 1000);
              if (ageDays > 7) staleQuoteCount += 1;
              if (!oldestFreshTimestamp || s.market_data_updated_at < oldestFreshTimestamp) {
                oldestFreshTimestamp = s.market_data_updated_at;
              }
            }
          }
        }

        companiesWithFinancials = new Set((finRes.data ?? []).map((f) => f.company_id)).size;
        companiesWithShareholding = new Set((shRes.data ?? []).map((f) => f.company_id)).size;
        historicalCount = histRes.count ?? 0;
        benchmarkCount = benchRes.count ?? 0;
        dividendCount = divRes.count ?? 0;
        actionsCount = actRes.count ?? 0;

        failedJobs = (runsRes.data ?? []).map((r) => ({
          id: r.id,
          jobKey: r.job_key,
          domain: r.feed_type,
          sourceName: r.source_name,
          status: r.status as FailedJobEntry['status'],
          errorMessage: r.error_message,
          recordsFailed: r.records_failed,
          startedAt: r.started_at,
          completedAt: r.completed_at,
        }));

        for (const f of freshRes.data ?? []) {
          sourceFreshnessByDomain.set(f.data_domain, {
            lastSuccessAt: f.last_success_at,
            lastAttemptAt: f.last_attempt_at,
            lastError: f.last_error,
            sourceName: f.source_name,
          });
        }

        if (valIssueRes.data && Array.isArray(valIssueRes.data)) {
          validationIssues = valIssueRes.data.map((i) => ({
            id: i.id,
            domain: i.domain as MarketDataDomain,
            entityKey: i.entity_key,
            severity: i.severity as 'WARNING' | 'CRITICAL',
            ruleCode: i.rule_code,
            message: i.message,
            sourceName: i.source_name,
            detectedAt: i.detected_at,
          }));
        }

        if (usageRes.data && Array.isArray(usageRes.data) && usageRes.data.length > 0) {
          usageRows = usageRes.data.map((u) => ({
            providerId: u.provider_id,
            requestCount: u.request_count,
            errorCount: u.error_count,
            latencyMs: u.latency_ms,
            estimatedCostUsd: u.estimated_cost_usd === null ? null : Number(u.estimated_cost_usd),
            recordedAt: u.recorded_at,
          }));
        }
      });
    } catch (err) {
      if (isMissingMigrationTable(err)) {
        databaseNotice =
          'Migration 0010_market_data_engine.sql is not deployed yet. Apply migrations before relying on persisted historical/API-cost tables.';
      } else {
        databaseNotice = err instanceof Error ? err.message : 'Unable to query data health tables.';
      }
    }
  }

  const anyConfigured = providerStatuses.some((p) => p.connectivityStatus !== 'UNCONFIGURED');

  // Build per-domain coverage table
  const domainCoverage: DomainCoverageRow[] = MARKET_DATA_DOMAINS.map((meta) => {
    const mappedFreshKey =
      meta.domain === 'STOCK_PRICES' || meta.domain === 'HISTORICAL_PRICES'
        ? 'MARKET_QUOTES'
        : meta.domain === 'CORPORATE_ACTIONS' || meta.domain === 'DIVIDENDS'
          ? 'CORPORATE_DISCLOSURES'
          : meta.domain === 'FINANCIAL_RATIOS'
            ? 'FINANCIAL_STATEMENTS'
            : meta.domain === 'SHAREHOLDING_PLEDGE'
              ? 'SHAREHOLDING'
              : meta.domain;
    const freshInfo = sourceFreshnessByDomain.get(mappedFreshKey);
    const domainConfigured = providerStatuses.some(
      (p) =>
        p.connectivityStatus !== 'UNCONFIGURED' &&
        p.supportedDomains.includes(meta.domain),
    );
    const status = computeFeedFreshnessStatus({
      configured: domainConfigured,
      lastSuccessAtIso: freshInfo?.lastSuccessAt ?? null,
      lastAttemptAtIso: freshInfo?.lastAttemptAt ?? null,
      lastError: freshInfo?.lastError ?? null,
      staleAfterMinutes: meta.staleAfterMinutes,
      nowMs,
    });

    let totalRecords = 0;
    let missingRecordsCount = 0;
    let staleRecordsCount = 0;
    let historyDepthYears: number | null = null;

    if (meta.domain === 'STOCK_PRICES') {
      totalRecords = companiesWithPrice;
      missingRecordsCount = Math.max(0, totalCompanies - companiesWithPrice);
      staleRecordsCount = staleQuoteCount;
    } else if (meta.domain === 'HISTORICAL_PRICES') {
      totalRecords = historicalCount;
      missingRecordsCount = historicalCount === 0 ? totalCompanies : 0;
      historyDepthYears = null;
    } else if (meta.domain === 'FINANCIAL_STATEMENTS' || meta.domain === 'FINANCIAL_RATIOS') {
      totalRecords = companiesWithFinancials;
      missingRecordsCount = Math.max(0, totalCompanies - companiesWithFinancials);
      historyDepthYears = null;
    } else if (meta.domain === 'SHAREHOLDING_PLEDGE') {
      totalRecords = companiesWithShareholding;
      missingRecordsCount = Math.max(0, totalCompanies - companiesWithShareholding);
    } else if (meta.domain === 'CORPORATE_ACTIONS') {
      totalRecords = actionsCount;
    } else if (meta.domain === 'DIVIDENDS') {
      totalRecords = dividendCount;
    } else if (meta.domain === 'BENCHMARK_INDICES') {
      totalRecords = benchmarkCount;
      missingRecordsCount = benchmarkCount === 0 ? 2 : 0;
    }

    return {
      domain: meta.domain,
      label: meta.label,
      freshnessStatus: status,
      staleAfterMinutes: meta.staleAfterMinutes,
      totalRecords,
      missingRecordsCount,
      staleRecordsCount,
      validationIssueCount: validationIssues.filter((i) => i.domain === meta.domain).length,
      historyDepthYears,
      lastSuccessAt: freshInfo?.lastSuccessAt ?? null,
      lastAttemptAt: freshInfo?.lastAttemptAt ?? null,
      sourceName: freshInfo?.sourceName ?? (domainConfigured ? 'Configured Provider' : 'UNCONFIGURED'),
    };
  });

  // Aggregate API usage & cost per provider (zero fabricated numbers)
  const dayAgoMs = nowMs - 24 * 60 * 60 * 1000;
  const monthAgoMs = nowMs - 30 * 24 * 60 * 60 * 1000;

  const apiUsageCosts: ApiUsageCostSummary[] = providerStatuses.map((p) => {
    const matching = usageRows.filter((u) => u.providerId === p.id);
    const last24h = matching.filter((u) => Date.parse(u.recordedAt) >= dayAgoMs);
    const last30d = matching.filter((u) => Date.parse(u.recordedAt) >= monthAgoMs);
    const req24 = last24h.reduce((acc, u) => acc + u.requestCount, 0);
    const req30 = last30d.reduce((acc, u) => acc + u.requestCount, 0);
    const err24 = last24h.reduce((acc, u) => acc + u.errorCount, 0);
    const latencies = last24h
      .map((u) => u.latencyMs)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const avgLatencyMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : null;
    const cost24 =
      last24h.some((u) => u.estimatedCostUsd !== null)
        ? Number(last24h.reduce((a, u) => a + (u.estimatedCostUsd ?? 0), 0).toFixed(4))
        : null;
    const cost30 =
      last30d.some((u) => u.estimatedCostUsd !== null)
        ? Number(last30d.reduce((a, u) => a + (u.estimatedCostUsd ?? 0), 0).toFixed(4))
        : null;

    p.requestsLast24h = req24;
    p.failedRequestsLast24h = err24;
    p.estimatedCostLast24hUsd = cost24;

    return {
      providerId: p.id,
      providerName: p.name,
      requestsLast24h: req24,
      requestsLast30d: req30,
      errorsLast24h: err24,
      avgLatencyMs,
      estimatedCostLast24hUsd: cost24,
      estimatedCostLast30dUsd: cost30,
      billingStatus:
        p.connectivityStatus === 'UNCONFIGURED'
          ? 'UNCONFIGURED'
          : req30 === 0
            ? 'NO_USAGE_RECORDED'
            : 'TRACKED',
    };
  });

  const criticalIssuesCount = validationIssues.filter((i) => i.severity === 'CRITICAL').length;
  const coveragePct =
    totalCompanies > 0 ? Math.round((companiesWithPrice / totalCompanies) * 100) : null;

  const publicationSafetyGate: DataSafetyGateVerdict = evaluateDataSafetyGate({
    action: 'PUBLISH_OPPORTUNITY',
    price: companiesWithPrice > 0 ? 1 : null,
    priceDataTier:
      companiesWithPrice === 0
        ? 'UNAVAILABLE'
        : staleQuoteCount === companiesWithPrice
          ? 'HISTORICAL'
          : 'DELAYED',
    marketDataUpdatedAt: oldestFreshTimestamp,
    dataCoveragePct: coveragePct,
    criticalValidationIssuesCount: criticalIssuesCount,
    nowMs,
  });

  const whatsappSafetyGate: DataSafetyGateVerdict = evaluateDataSafetyGate({
    action: 'SEND_WHATSAPP_ALERT',
    price: companiesWithPrice > 0 ? 1 : null,
    priceDataTier:
      companiesWithPrice === 0
        ? 'UNAVAILABLE'
        : staleQuoteCount === companiesWithPrice
          ? 'HISTORICAL'
          : 'DELAYED',
    marketDataUpdatedAt: oldestFreshTimestamp,
    dataCoveragePct: coveragePct,
    criticalValidationIssuesCount: criticalIssuesCount,
    nowMs,
  });

  const staleDomainsCount = domainCoverage.filter(
    (d) => d.freshnessStatus === 'STALE' || d.freshnessStatus === 'FAILED',
  ).length;

  return {
    databaseConnected,
    databaseNotice,
    engineStatus: !anyConfigured
      ? 'UNCONFIGURED'
      : databaseConnected && staleDomainsCount === 0
        ? 'OPERATIONAL'
        : 'PARTIAL',
    scheduler,
    historyTargetYears: 10,
    providers: providerStatuses,
    domainCoverage,
    failedJobs,
    validationIssues,
    apiUsageCosts,
    missingRecordsSummary: {
      companiesWithoutPrice: Math.max(0, totalCompanies - companiesWithPrice),
      companiesWithoutFinancials: Math.max(0, totalCompanies - companiesWithFinancials),
      companiesWithoutShareholding: Math.max(0, totalCompanies - companiesWithShareholding),
      companiesWithoutBenchmark: benchmarkCount === 0 ? 2 : 0,
    },
    staleDataSummary: {
      staleQuoteCount,
      staleDomainsCount,
      oldestFreshTimestamp,
    },
    publicationSafetyGate,
    whatsappSafetyGate,
    lastRecalculation,
    requiredCredentialsSummary,
    fetchedAt: nowIso,
  };
}
