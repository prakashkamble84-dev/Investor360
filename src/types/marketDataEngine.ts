import type { ExchangeCode, ExchangeScope } from './market.ts';
import type { DataFreshnessStatus } from '../utils/ingestionEngine.ts';

export type MarketDataDomain =
  | 'STOCK_PRICES'
  | 'HISTORICAL_PRICES'
  | 'FINANCIAL_STATEMENTS'
  | 'FINANCIAL_RATIOS'
  | 'SHAREHOLDING_PLEDGE'
  | 'CORPORATE_ACTIONS'
  | 'DIVIDENDS'
  | 'BENCHMARK_INDICES';

export type ProviderId =
  | 'NSE_DOTEX'
  | 'BSE_DATA_SERVICES'
  | 'VERIFIED_HTTPS_JSON'
  | 'CMIE_PROWESS_API'
  | 'TRUEDATA_FEED';

export type ProviderConnectivityStatus =
  | 'UNCONFIGURED'
  | 'CONFIGURED'
  | 'CONNECTED'
  | 'DEGRADED'
  | 'ERROR';

export interface ProviderDefinition {
  id: ProviderId;
  name: string;
  exchangeCoverage: ExchangeScope;
  supportedDomains: MarketDataDomain[];
  requiredEnvVars: string[];
  optionalEnvVars: string[];
  rateLimitPerMinute: number;
  maxHistoryYears: number;
  requiresPaidLicense: boolean;
  estimatedCostPer1kRequestsUsd: number | null;
  licensingNote: string;
  supportsIncrementalSync: boolean;
}

export interface ProviderRuntimeStatus extends ProviderDefinition {
  connectivityStatus: ProviderConnectivityStatus;
  missingEnvVars: string[];
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  requestsLast24h: number;
  failedRequestsLast24h: number;
  estimatedCostLast24hUsd: number | null;
}

export interface HistoricalPriceBar {
  isin: string | null;
  nseSymbol: string | null;
  bseScripCode: string | null;
  exchange: ExchangeCode;
  tradeDate: string; // YYYY-MM-DD
  openInr: number | null;
  highInr: number | null;
  lowInr: number | null;
  closeInr: number;
  adjustedCloseInr: number | null;
  volume: number | null;
  sourceName: string;
  publishedAt: string;
  ingestedAt: string;
}

export interface BenchmarkIndexBar {
  indexSymbol: string; // e.g. 'NIFTY 50', 'SENSEX'
  exchange: ExchangeCode;
  tradeDate: string;
  openLevel: number | null;
  highLevel: number | null;
  lowLevel: number | null;
  closeLevel: number;
  peRatio: number | null;
  pbRatio: number | null;
  dividendYieldPct: number | null;
  sourceName: string;
  publishedAt: string;
  ingestedAt: string;
}

export interface DividendHistoryRecord {
  isin: string | null;
  nseSymbol: string | null;
  bseScripCode: string | null;
  exchange: ExchangeCode;
  exDate: string;
  recordDate: string | null;
  dividendType: 'INTERIM' | 'FINAL' | 'SPECIAL';
  dividendPerShareInr: number;
  faceValueInr: number | null;
  sourceName: string;
  publishedAt: string;
  ingestedAt: string;
}

export interface CorporateActionRecord {
  isin: string | null;
  nseSymbol: string | null;
  bseScripCode: string | null;
  exchange: ExchangeCode;
  actionType: 'SPLIT' | 'BONUS' | 'RIGHTS' | 'MERGER' | 'DEMERGER' | 'BUYBACK';
  exDate: string;
  ratioNumerator: number | null;
  ratioDenominator: number | null;
  description: string;
  sourceName: string;
  publishedAt: string;
  ingestedAt: string;
}

export interface DataValidationIssue {
  id: string;
  domain: MarketDataDomain;
  entityKey: string;
  severity: 'WARNING' | 'CRITICAL';
  ruleCode: string;
  message: string;
  sourceName: string;
  detectedAt: string;
}

export interface DomainCoverageRow {
  domain: MarketDataDomain;
  label: string;
  freshnessStatus: DataFreshnessStatus;
  staleAfterMinutes: number;
  totalRecords: number;
  missingRecordsCount: number;
  staleRecordsCount: number;
  validationIssueCount: number;
  historyDepthYears: number | null;
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  sourceName: string;
}

export interface ApiUsageCostSummary {
  providerId: ProviderId;
  providerName: string;
  requestsLast24h: number;
  requestsLast30d: number;
  errorsLast24h: number;
  avgLatencyMs: number | null;
  estimatedCostLast24hUsd: number | null;
  estimatedCostLast30dUsd: number | null;
  billingStatus: 'UNCONFIGURED' | 'NO_USAGE_RECORDED' | 'TRACKED';
}

export interface FailedJobEntry {
  id: string;
  jobKey: string;
  domain: string;
  sourceName: string;
  status: 'FAILED' | 'PARTIAL' | 'UNCONFIGURED';
  errorMessage: string | null;
  recordsFailed: number;
  startedAt: string;
  completedAt: string;
}

export interface RecalculationCascadeSummary {
  triggeredAt: string;
  status: 'COMPLETED' | 'SKIPPED_NO_VERIFIED_DATA' | 'PARTIAL';
  ratiosUpdated: number;
  scoresRecalculated: number;
  valuationsRecalculated: number;
  riskIndicatorsRecalculated: number;
  opportunityRankingsRefreshed: number;
  skippedReason: string | null;
}

export interface DataSafetyGateVerdict {
  allowed: boolean;
  action: 'PUBLISH_OPPORTUNITY' | 'SEND_WHATSAPP_ALERT';
  blockers: string[];
  warnings: string[];
  evaluatedAt: string;
  freshnessStatus: DataFreshnessStatus;
}

export interface DataHealthDashboardResponse {
  databaseConnected: boolean;
  databaseNotice: string | null;
  engineStatus: 'OPERATIONAL' | 'PARTIAL' | 'UNCONFIGURED';
  scheduler: {
    running: boolean;
    intervalMinutes: number;
    lastTickAt: string | null;
  };
  historyTargetYears: 10;
  providers: ProviderRuntimeStatus[];
  domainCoverage: DomainCoverageRow[];
  failedJobs: FailedJobEntry[];
  validationIssues: DataValidationIssue[];
  apiUsageCosts: ApiUsageCostSummary[];
  missingRecordsSummary: {
    companiesWithoutPrice: number;
    companiesWithoutFinancials: number;
    companiesWithoutShareholding: number;
    companiesWithoutBenchmark: number;
  };
  staleDataSummary: {
    staleQuoteCount: number;
    staleDomainsCount: number;
    oldestFreshTimestamp: string | null;
  };
  publicationSafetyGate: DataSafetyGateVerdict;
  whatsappSafetyGate: DataSafetyGateVerdict;
  lastRecalculation: RecalculationCascadeSummary | null;
  requiredCredentialsSummary: Array<{
    envVar: string;
    configured: boolean;
    usedBy: string;
    requiredFor: string;
  }>;
  fetchedAt: string;
}

export interface EngineSyncResult {
  domain: MarketDataDomain | 'ALL';
  status: 'OK' | 'PARTIAL' | 'FAILED' | 'UNCONFIGURED';
  backfillYears: number;
  incrementalOnly: boolean;
  recordsAttempted: number;
  recordsInserted: number;
  recordsUpdated: number;
  recordsSkippedDuplicate: number;
  recordsRejectedInvalid: number;
  validationIssues: DataValidationIssue[];
  recalculation: RecalculationCascadeSummary | null;
  message: string;
  startedAt: string;
  completedAt: string;
}
