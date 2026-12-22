import crypto from 'node:crypto';
import type { DataFreshnessStatus } from './ingestionEngine.ts';
import type {
  BenchmarkIndexBar,
  CorporateActionRecord,
  DataSafetyGateVerdict,
  DataValidationIssue,
  DividendHistoryRecord,
  HistoricalPriceBar,
  MarketDataDomain,
  ProviderDefinition,
  ProviderId,
} from '../types/marketDataEngine.ts';

export const MARKET_DATA_DOMAINS: ReadonlyArray<{
  domain: MarketDataDomain;
  label: string;
  staleAfterMinutes: number;
}> = [
  { domain: 'STOCK_PRICES', label: 'Stock Prices (Latest)', staleAfterMinutes: 1440 },
  { domain: 'HISTORICAL_PRICES', label: 'Historical Prices (10Y)', staleAfterMinutes: 2880 },
  { domain: 'FINANCIAL_STATEMENTS', label: 'Annual & Quarterly Statements', staleAfterMinutes: 10080 },
  { domain: 'FINANCIAL_RATIOS', label: 'Derived Financial Ratios', staleAfterMinutes: 10080 },
  { domain: 'SHAREHOLDING_PLEDGE', label: 'Shareholding & Promoter Pledge', staleAfterMinutes: 14400 },
  { domain: 'CORPORATE_ACTIONS', label: 'Corporate Announcements & Actions', staleAfterMinutes: 1440 },
  { domain: 'DIVIDENDS', label: 'Dividend History', staleAfterMinutes: 10080 },
  { domain: 'BENCHMARK_INDICES', label: 'Benchmark Indices (NIFTY 50 / SENSEX)', staleAfterMinutes: 1440 },
];

export const PROVIDER_CATALOG: ReadonlyArray<ProviderDefinition> = [
  {
    id: 'NSE_DOTEX',
    name: 'NSE Data & Analytics (Authorised Feed)',
    exchangeCoverage: 'NSE',
    supportedDomains: [
      'STOCK_PRICES',
      'HISTORICAL_PRICES',
      'CORPORATE_ACTIONS',
      'DIVIDENDS',
      'BENCHMARK_INDICES',
    ],
    requiredEnvVars: ['NSE_DATA_API_URL', 'NSE_DATA_API_KEY'],
    optionalEnvVars: ['NSE_DATA_API_SECRET'],
    rateLimitPerMinute: 60,
    maxHistoryYears: 10,
    requiresPaidLicense: true,
    estimatedCostPer1kRequestsUsd: null,
    licensingNote:
      'Requires formal NSE Data & Analytics (DotEx / NSE Data Sharing) agreement for commercial/redistribution or automated API access.',
    supportsIncrementalSync: true,
  },
  {
    id: 'BSE_DATA_SERVICES',
    name: 'BSE Data Services (Authorised Feed)',
    exchangeCoverage: 'BSE',
    supportedDomains: [
      'STOCK_PRICES',
      'HISTORICAL_PRICES',
      'CORPORATE_ACTIONS',
      'DIVIDENDS',
      'BENCHMARK_INDICES',
    ],
    requiredEnvVars: ['BSE_DATA_API_URL', 'BSE_DATA_API_KEY'],
    optionalEnvVars: ['BSE_DATA_API_SECRET'],
    rateLimitPerMinute: 60,
    maxHistoryYears: 10,
    requiresPaidLicense: true,
    estimatedCostPer1kRequestsUsd: null,
    licensingNote:
      'Requires BSE India Data Services license agreement. Unauthorised scraping of bseindia.com is prohibited.',
    supportsIncrementalSync: true,
  },
  {
    id: 'VERIFIED_HTTPS_JSON',
    name: 'Verified HTTPS JSON Gateway (Custom Adapter)',
    exchangeCoverage: 'ALL',
    supportedDomains: [
      'STOCK_PRICES',
      'HISTORICAL_PRICES',
      'FINANCIAL_STATEMENTS',
      'SHAREHOLDING_PLEDGE',
      'CORPORATE_ACTIONS',
      'DIVIDENDS',
      'BENCHMARK_INDICES',
    ],
    requiredEnvVars: ['NSE_QUOTE_FEED_URL'],
    optionalEnvVars: ['BSE_QUOTE_FEED_URL', 'NSE_BSE_FEED_URL', 'MARKET_DATA_GATEWAY_TOKEN'],
    rateLimitPerMinute: 120,
    maxHistoryYears: 10,
    requiresPaidLicense: false,
    estimatedCostPer1kRequestsUsd: 0,
    licensingNote:
      'Bring-your-own licensed HTTPS endpoint returning structured JSON with explicit source timestamps. Enforces SSRF protection and schema validation.',
    supportsIncrementalSync: true,
  },
  {
    id: 'CMIE_PROWESS_API',
    name: 'CMIE Prowess / Accord Fintech Fundamentals',
    exchangeCoverage: 'ALL',
    supportedDomains: [
      'FINANCIAL_STATEMENTS',
      'FINANCIAL_RATIOS',
      'SHAREHOLDING_PLEDGE',
      'DIVIDENDS',
      'CORPORATE_ACTIONS',
    ],
    requiredEnvVars: ['FUNDAMENTALS_PROVIDER_URL', 'FUNDAMENTALS_PROVIDER_API_KEY'],
    optionalEnvVars: [],
    rateLimitPerMinute: 30,
    maxHistoryYears: 10,
    requiresPaidLicense: true,
    estimatedCostPer1kRequestsUsd: null,
    licensingNote:
      'Requires paid institutional subscription (e.g., CMIE Prowess, Accord Fintech, Capitaline, or Refinitiv/Bloomberg) for 10-year Ind AS statements & shareholding.',
    supportsIncrementalSync: true,
  },
  {
    id: 'TRUEDATA_FEED',
    name: 'TrueData / Global Datafeeds (Authorised Redistributor)',
    exchangeCoverage: 'ALL',
    supportedDomains: ['STOCK_PRICES', 'HISTORICAL_PRICES', 'BENCHMARK_INDICES'],
    requiredEnvVars: ['TRUEDATA_API_URL', 'TRUEDATA_API_KEY'],
    optionalEnvVars: ['TRUEDATA_API_USER'],
    rateLimitPerMinute: 60,
    maxHistoryYears: 10,
    requiresPaidLicense: true,
    estimatedCostPer1kRequestsUsd: null,
    licensingNote:
      'SEBI/exchange-authorised data redistributor. Requires active paid plan matching end-use (private research vs commercial display).',
    supportsIncrementalSync: true,
  },
];

export function getProviderDefinition(id: ProviderId): ProviderDefinition | undefined {
  return PROVIDER_CATALOG.find((p) => p.id === id);
}

export function resolveProviderCredentials(
  def: ProviderDefinition,
  env: Record<string, string | undefined> = process.env,
): { configured: boolean; missingEnvVars: string[] } {
  const missingEnvVars = def.requiredEnvVars.filter((envKey) => !env[envKey]?.trim());
  return {
    configured: missingEnvVars.length === 0,
    missingEnvVars,
  };
}

export function computeHistoricalWindowStartDate(
  years = 10,
  nowMs = Date.now(),
): string {
  const clamped = Math.max(1, Math.min(10, Math.round(years)));
  const d = new Date(nowMs);
  d.setUTCFullYear(d.getUTCFullYear() - clamped);
  return d.toISOString().slice(0, 10);
}

/**
 * In-memory token-bucket rate limiter per provider to prevent API throttling violations.
 */
export class TokenBucketRateLimiter {
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private tokens: number;
  private lastRefillMs: number;

  constructor(requestsPerMinute: number, nowMs = Date.now()) {
    this.capacity = Math.max(1, Math.floor(requestsPerMinute));
    this.refillPerMs = this.capacity / 60_000;
    this.tokens = this.capacity;
    this.lastRefillMs = nowMs;
  }

  tryConsume(cost = 1, nowMs = Date.now()): boolean {
    if (nowMs > this.lastRefillMs) {
      const elapsed = nowMs - this.lastRefillMs;
      this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerMs);
      this.lastRefillMs = nowMs;
    }
    if (this.tokens >= cost) {
      this.tokens -= cost;
      return true;
    }
    return false;
  }

  getAvailableTokens(): number {
    return Math.floor(this.tokens);
  }
}

export async function withRetryBackoff<T>(
  operation: (attempt: number) => Promise<T>,
  options?: {
    maxRetries?: number;
    baseDelayMs?: number;
    shouldRetry?: (err: unknown) => boolean;
    sleepFn?: (ms: number) => Promise<void>;
  },
): Promise<{ result: T; attempts: number }> {
  const maxRetries = Math.max(0, Math.min(5, options?.maxRetries ?? 3));
  const baseDelayMs = Math.max(1, options?.baseDelayMs ?? 150);
  const sleep =
    options?.sleepFn ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const shouldRetry =
    options?.shouldRetry ??
    ((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      return !/401|403|400|invalid url|blocked private/i.test(msg);
    });

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    try {
      const result = await operation(attempt);
      return { result, attempts: attempt };
    } catch (err) {
      lastError = err;
      if (attempt > maxRetries || !shouldRetry(err)) {
        throw err;
      }
      const jitter = Math.floor(baseDelayMs * 0.25);
      const delay = baseDelayMs * 2 ** (attempt - 1) + jitter;
      await sleep(delay);
    }
  }
  throw lastError;
}

export function computeRecordDedupHash(parts: ReadonlyArray<string | number | null | undefined>): string {
  const canonical = parts.map((p) => String(p ?? '').trim().toLowerCase()).join('|');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function makeIssue(
  domain: MarketDataDomain,
  entityKey: string,
  severity: 'WARNING' | 'CRITICAL',
  ruleCode: string,
  message: string,
  sourceName: string,
): DataValidationIssue {
  return {
    id: `${ruleCode}:${entityKey}:${crypto.createHash('sha1').update(message).digest('hex').slice(0, 8)}`,
    domain,
    entityKey,
    severity,
    ruleCode,
    message,
    sourceName,
    detectedAt: new Date().toISOString(),
  };
}

export interface FinancialStatementValidationInput {
  entityKey: string;
  fiscalYear: string;
  accountingBasis: 'CONSOLIDATED' | 'STANDALONE';
  revenueCr: number | null;
  patCr: number | null;
  totalAssetsCr: number | null;
  totalLiabilitiesCr: number | null;
  totalEquityCr: number | null;
  totalDebtCr: number | null;
  sharesOutstandingCr: number | null;
  publishedAt: string | null;
  sourceName: string;
}

export function validateFinancialStatementRecord(
  input: FinancialStatementValidationInput,
  minFiscalYear?: number,
): { valid: boolean; issues: DataValidationIssue[] } {
  const issues: DataValidationIssue[] = [];
  const label = `${input.entityKey}:${input.fiscalYear}:${input.accountingBasis}`;

  if (!input.publishedAt || Number.isNaN(Date.parse(input.publishedAt))) {
    issues.push(
      makeIssue(
        'FINANCIAL_STATEMENTS',
        label,
        'CRITICAL',
        'MISSING_PUBLICATION_DATE',
        'Statement is missing a valid publication date timestamp.',
        input.sourceName,
      ),
    );
  }

  const fyMatch = /^FY(20\d{2})$/.exec(input.fiscalYear.trim());
  if (!fyMatch) {
    issues.push(
      makeIssue(
        'FINANCIAL_STATEMENTS',
        label,
        'CRITICAL',
        'INVALID_FISCAL_YEAR',
        `Fiscal year "${input.fiscalYear}" does not match Indian FY20XX format.`,
        input.sourceName,
      ),
    );
  } else if (minFiscalYear && Number(fyMatch[1]) < minFiscalYear) {
    issues.push(
      makeIssue(
        'FINANCIAL_STATEMENTS',
        label,
        'WARNING',
        'OUTSIDE_10Y_WINDOW',
        `Fiscal year ${input.fiscalYear} is older than the configured 10-year backfill window.`,
        input.sourceName,
      ),
    );
  }

  if (input.revenueCr !== null && input.revenueCr < 0) {
    issues.push(
      makeIssue(
        'FINANCIAL_STATEMENTS',
        label,
        'CRITICAL',
        'NEGATIVE_REVENUE',
        `Revenue cannot be negative (received ₹${input.revenueCr} Cr).`,
        input.sourceName,
      ),
    );
  }

  if (input.totalDebtCr !== null && input.totalDebtCr < 0) {
    issues.push(
      makeIssue(
        'FINANCIAL_STATEMENTS',
        label,
        'CRITICAL',
        'NEGATIVE_DEBT',
        `Total debt cannot be negative (received ₹${input.totalDebtCr} Cr).`,
        input.sourceName,
      ),
    );
  }

  if (input.sharesOutstandingCr !== null && input.sharesOutstandingCr <= 0) {
    issues.push(
      makeIssue(
        'FINANCIAL_STATEMENTS',
        label,
        'CRITICAL',
        'INVALID_SHARE_COUNT',
        `Shares outstanding must be positive (received ${input.sharesOutstandingCr} Cr).`,
        input.sourceName,
      ),
    );
  }

  // Balance sheet identity check: Assets ≈ Liabilities + Equity (tolerance 2% or ₹5 Cr)
  if (
    input.totalAssetsCr !== null &&
    input.totalLiabilitiesCr !== null &&
    input.totalEquityCr !== null
  ) {
    const rhs = input.totalLiabilitiesCr + input.totalEquityCr;
    const diff = Math.abs(input.totalAssetsCr - rhs);
    const tolerance = Math.max(5, Math.abs(input.totalAssetsCr) * 0.02);
    if (diff > tolerance) {
      issues.push(
        makeIssue(
          'FINANCIAL_STATEMENTS',
          label,
          'CRITICAL',
          'BALANCE_SHEET_MISMATCH',
          `Balance sheet mismatch: Assets (₹${input.totalAssetsCr.toFixed(1)} Cr) vs Liabilities+Equity (₹${rhs.toFixed(1)} Cr), diff ₹${diff.toFixed(1)} Cr.`,
          input.sourceName,
        ),
      );
    }
  }

  // Unusual PAT > 2x Revenue warning (unless holding/investment income clearly disclosed)
  if (
    input.revenueCr !== null &&
    input.revenueCr > 0 &&
    input.patCr !== null &&
    input.patCr > input.revenueCr * 2
  ) {
    issues.push(
      makeIssue(
        'FINANCIAL_STATEMENTS',
        label,
        'WARNING',
        'PAT_EXCEEDS_REVENUE_ANOMALY',
        `PAT (₹${input.patCr.toFixed(1)} Cr) exceeds 2x operating revenue (₹${input.revenueCr.toFixed(1)} Cr); verify exceptional/other income.`,
        input.sourceName,
      ),
    );
  }

  const hasCritical = issues.some((i) => i.severity === 'CRITICAL');
  return { valid: !hasCritical, issues };
}

export function validateHistoricalPriceBar(
  bar: HistoricalPriceBar,
  minTradeDate: string,
): { valid: boolean; issues: DataValidationIssue[] } {
  const issues: DataValidationIssue[] = [];
  const key = `${bar.nseSymbol ?? bar.bseScripCode ?? bar.isin ?? 'UNKNOWN'}:${bar.tradeDate}`;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(bar.tradeDate)) {
    issues.push(
      makeIssue('HISTORICAL_PRICES', key, 'CRITICAL', 'INVALID_DATE', `Invalid tradeDate "${bar.tradeDate}".`, bar.sourceName),
    );
  } else if (bar.tradeDate < minTradeDate) {
    issues.push(
      makeIssue('HISTORICAL_PRICES', key, 'WARNING', 'OUTSIDE_10Y_WINDOW', `Trade date ${bar.tradeDate} precedes ${minTradeDate}.`, bar.sourceName),
    );
  }

  if (!Number.isFinite(bar.closeInr) || bar.closeInr <= 0) {
    issues.push(
      makeIssue('HISTORICAL_PRICES', key, 'CRITICAL', 'INVALID_CLOSE_PRICE', `Close price must be positive (got ${bar.closeInr}).`, bar.sourceName),
    );
  }
  if (bar.highInr !== null && bar.lowInr !== null && bar.highInr < bar.lowInr) {
    issues.push(
      makeIssue('HISTORICAL_PRICES', key, 'CRITICAL', 'OHLC_RANGE_ERROR', `High (${bar.highInr}) is below Low (${bar.lowInr}).`, bar.sourceName),
    );
  }
  if (bar.volume !== null && bar.volume < 0) {
    issues.push(
      makeIssue('HISTORICAL_PRICES', key, 'CRITICAL', 'NEGATIVE_VOLUME', `Volume cannot be negative (${bar.volume}).`, bar.sourceName),
    );
  }
  if (!bar.publishedAt || Number.isNaN(Date.parse(bar.publishedAt))) {
    issues.push(
      makeIssue('HISTORICAL_PRICES', key, 'CRITICAL', 'MISSING_TIMESTAMP', 'Historical bar lacks valid publication timestamp.', bar.sourceName),
    );
  }

  return { valid: !issues.some((i) => i.severity === 'CRITICAL'), issues };
}

export function validateBenchmarkBar(bar: BenchmarkIndexBar): { valid: boolean; issues: DataValidationIssue[] } {
  const issues: DataValidationIssue[] = [];
  const key = `${bar.indexSymbol}:${bar.tradeDate}`;
  if (!bar.indexSymbol.trim()) {
    issues.push(makeIssue('BENCHMARK_INDICES', key, 'CRITICAL', 'MISSING_INDEX_SYMBOL', 'Benchmark index symbol is required.', bar.sourceName));
  }
  if (!Number.isFinite(bar.closeLevel) || bar.closeLevel <= 0) {
    issues.push(makeIssue('BENCHMARK_INDICES', key, 'CRITICAL', 'INVALID_INDEX_LEVEL', `Index close level must be positive (got ${bar.closeLevel}).`, bar.sourceName));
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bar.tradeDate)) {
    issues.push(makeIssue('BENCHMARK_INDICES', key, 'CRITICAL', 'INVALID_DATE', `Invalid tradeDate "${bar.tradeDate}".`, bar.sourceName));
  }
  return { valid: !issues.some((i) => i.severity === 'CRITICAL'), issues };
}

export function validateDividendRecord(record: DividendHistoryRecord): { valid: boolean; issues: DataValidationIssue[] } {
  const issues: DataValidationIssue[] = [];
  const key = `${record.nseSymbol ?? record.bseScripCode ?? record.isin ?? 'UNKNOWN'}:${record.exDate}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(record.exDate)) {
    issues.push(makeIssue('DIVIDENDS', key, 'CRITICAL', 'INVALID_EX_DATE', `Invalid dividend exDate "${record.exDate}".`, record.sourceName));
  }
  if (!Number.isFinite(record.dividendPerShareInr) || record.dividendPerShareInr < 0) {
    issues.push(makeIssue('DIVIDENDS', key, 'CRITICAL', 'INVALID_DIVIDEND_AMOUNT', `Dividend per share must be non-negative.`, record.sourceName));
  }
  return { valid: !issues.some((i) => i.severity === 'CRITICAL'), issues };
}

/**
 * Adjusts pre-action historical prices for verified stock splits and bonus issues.
 * Example: 1:1 bonus -> ratioNumerator=2, ratioDenominator=1 -> factor=2 (prior price / 2).
 * Example: 10-to-2 split -> ratioNumerator=5, ratioDenominator=1 -> factor=5 (prior price / 5).
 */
export function applyCorporateActionsToPriceSeries(
  bars: ReadonlyArray<HistoricalPriceBar>,
  actions: ReadonlyArray<CorporateActionRecord>,
): HistoricalPriceBar[] {
  const relevant = actions
    .filter(
      (a) =>
        (a.actionType === 'SPLIT' || a.actionType === 'BONUS') &&
        a.ratioNumerator !== null &&
        a.ratioDenominator !== null &&
        a.ratioNumerator > 0 &&
        a.ratioDenominator > 0,
    )
    .sort((a, b) => a.exDate.localeCompare(b.exDate));

  return bars.map((bar) => {
    let divisor = 1;
    for (const action of relevant) {
      if (bar.tradeDate < action.exDate) {
        divisor *= action.ratioNumerator! / action.ratioDenominator!;
      }
    }
    const adjusted = bar.closeInr / divisor;
    return {
      ...bar,
      adjustedCloseInr: Number(adjusted.toFixed(2)),
    };
  });
}

export function detectUnexplainedPriceJumps(
  bars: ReadonlyArray<HistoricalPriceBar>,
  actions: ReadonlyArray<CorporateActionRecord>,
  jumpThresholdPct = 40,
): DataValidationIssue[] {
  const sorted = [...bars].sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
  const actionDates = new Set(actions.map((a) => a.exDate));
  const issues: DataValidationIssue[] = [];

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const prevVal = prev.adjustedCloseInr ?? prev.closeInr;
    const currVal = curr.adjustedCloseInr ?? curr.closeInr;
    if (prevVal <= 0) continue;

    const pctMove = Math.abs((currVal - prevVal) / prevVal) * 100;
    if (pctMove >= jumpThresholdPct && !actionDates.has(curr.tradeDate)) {
      issues.push(
        makeIssue(
          'HISTORICAL_PRICES',
          `${curr.nseSymbol ?? curr.bseScripCode ?? curr.isin ?? 'UNKNOWN'}:${curr.tradeDate}`,
          'WARNING',
          'UNEXPLAINED_PRICE_JUMP',
          `Single-session move of ${pctMove.toFixed(1)}% without matching split/bonus corporate action record.`,
          curr.sourceName,
        ),
      );
    }
  }

  return issues;
}

/**
 * Safety gate enforcing Requirement #8:
 * Prevent publication of opportunities and WhatsApp alerts when essential data
 * is missing, stale, or unreliable.
 */
export function evaluateDataSafetyGate(params: {
  action: 'PUBLISH_OPPORTUNITY' | 'SEND_WHATSAPP_ALERT';
  price: number | null;
  priceDataTier: 'LIVE' | 'DELAYED' | 'HISTORICAL' | 'UNAVAILABLE';
  marketDataUpdatedAt: string | null;
  dataCoveragePct: number | null;
  criticalValidationIssuesCount: number;
  maxPriceAgeDays?: number;
  minDataCoveragePct?: number;
  nowMs?: number;
}): DataSafetyGateVerdict {
  const nowMs = params.nowMs ?? Date.now();
  const maxAgeDays = params.maxPriceAgeDays ?? 7;
  const minCoverage = params.minDataCoveragePct ?? 40;
  const blockers: string[] = [];
  const warnings: string[] = [];
  let freshnessStatus: DataFreshnessStatus = 'FRESH';

  if (params.price === null || !Number.isFinite(params.price) || params.price <= 0) {
    blockers.push('Essential market price is missing or invalid.');
    freshnessStatus = 'UNAVAILABLE';
  }
  if (params.priceDataTier === 'UNAVAILABLE') {
    blockers.push('Market price data tier is UNAVAILABLE.');
    freshnessStatus = 'UNAVAILABLE';
  }
  if (!params.marketDataUpdatedAt || Number.isNaN(Date.parse(params.marketDataUpdatedAt))) {
    blockers.push('Market price timestamp is missing; freshness cannot be verified.');
    if (freshnessStatus !== 'UNAVAILABLE') freshnessStatus = 'STALE';
  } else {
    const ageDays = (nowMs - Date.parse(params.marketDataUpdatedAt)) / (86_400 * 1000);
    if (ageDays > maxAgeDays) {
      blockers.push(
        `Market price is stale (${ageDays.toFixed(1)} days old; max allowed is ${maxAgeDays} days).`,
      );
      freshnessStatus = 'STALE';
    } else if (ageDays > 1) {
      warnings.push(`Price is ${ageDays.toFixed(1)} days old (delayed/historical).`);
      freshnessStatus = 'DELAYED';
    }
  }

  if (params.dataCoveragePct === null || params.dataCoveragePct < minCoverage) {
    blockers.push(
      `Financial data coverage (${params.dataCoveragePct === null ? 'unavailable' : `${params.dataCoveragePct.toFixed(0)}%`}) is below the ${minCoverage}% reliability threshold.`,
    );
  }

  if (params.criticalValidationIssuesCount > 0) {
    blockers.push(
      `${params.criticalValidationIssuesCount} unresolved CRITICAL data validation issue(s) detected.`,
    );
    freshnessStatus = 'FAILED';
  }

  return {
    allowed: blockers.length === 0,
    action: params.action,
    blockers,
    warnings,
    evaluatedAt: new Date(nowMs).toISOString(),
    freshnessStatus,
  };
}
