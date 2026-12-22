import type { AccountingBasis, DashboardDataMode, ExchangeCode, ExchangeScope } from './market';
import type { PriceDataTier } from './screener';

export type OpportunityCategory =
  | 'SHORT_TERM'
  | 'SWING'
  | 'LONG_TERM_COMPOUNDERS'
  | 'MULTIBAGGER_WATCHLIST'
  | 'UNDERVALUED'
  | 'DIVIDEND'
  | 'TURNAROUND';

export type InvestmentHorizon =
  | '0_3_MONTHS'
  | '3_12_MONTHS'
  | '1_3_YEARS'
  | '3_5_YEARS'
  | '5_PLUS_YEARS';

export type OpportunityStatus =
  | 'NEW'
  | 'ACTIVE'
  | 'UNDER_REVIEW'
  | 'DOWNGRADED'
  | 'EXITED'
  | 'THESIS_BROKEN';

export type OpportunityRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'VERY_HIGH';

export type WhatsAppNotificationCategory =
  | 'NEW_OPPORTUNITY'
  | 'VALUATION_ALERT'
  | 'QUARTERLY_RESULT_CHANGE'
  | 'CORPORATE_RISK'
  | 'THESIS_CHANGE';

export type WhatsAppDeliveryStatus =
  | 'UNCONFIGURED'
  | 'BLOCKED_NO_CONSENT'
  | 'FAILED'
  | 'SENT';

export interface OpportunityCategoryMeta {
  id: OpportunityCategory;
  label: string;
  shortLabel: string;
  defaultHorizon: InvestmentHorizon;
  summary: string;
  beginnerNote: string;
}

export interface OpportunityCriterionCheck {
  key: string;
  label: string;
  actualValue: string;
  thresholdLabel: string;
  outcome: 'PASS' | 'FAIL' | 'UNAVAILABLE';
}

export interface OpportunityDataWarning {
  code: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  detail: string;
}

export interface OpportunityScoreSnapshot {
  businessQualityScore: number | null;
  financialStrengthScore: number | null;
  valuationAttractivenessScore: number | null;
  compositeScore: number | null;
  dataCoveragePct: number | null;
  totalPenaltyPoints: number;
  ratingLabel: string | null;
}

export interface OpportunityValuationSnapshot {
  methodology: string | null;
  intrinsicValueLowInr: number | null;
  intrinsicValueBaseInr: number | null;
  intrinsicValueHighInr: number | null;
  marginOfSafetyPct: number | null;
  verdict: 'UNDERVALUED' | 'FAIRLY_VALUED' | 'OVERVALUED' | 'UNAVAILABLE';
}

export interface OpportunityCorporateActionFactor {
  actionType: 'SPLIT' | 'BONUS';
  effectiveDate: string;
  ratioNumerator: number;
  ratioDenominator: number;
  note: string;
}

export interface OpportunityPerformanceSnapshot {
  entryPriceInr: number | null;
  adjustedEntryPriceInr: number | null;
  currentOrExitPriceInr: number | null;
  publishedAt: string | null;
  exitedAt: string | null;
  performanceType: 'REALIZED' | 'UNREALIZED' | 'UNPUBLISHED' | 'UNAVAILABLE';
  absoluteReturnPct: number | null;
  annualizedReturnPct: number | null;
  holdingDays: number | null;
  benchmarkSymbol: string;
  benchmarkEntryPrice: number | null;
  benchmarkCurrentOrExitPrice: number | null;
  benchmarkReturnPct: number | null;
  alphaVsBenchmarkPct: number | null;
  corporateActionsApplied: OpportunityCorporateActionFactor[];
  outcomeBucket: 'WINNER' | 'LOSER' | 'FLAT' | 'WITHDRAWN' | 'PENDING' | 'UNAVAILABLE';
  unavailableReason: string | null;
}

export interface OpportunityStatusHistoryEntry {
  id: string;
  opportunityId: string;
  fromStatus: OpportunityStatus | null;
  toStatus: OpportunityStatus;
  rationale: string;
  priceAtTransitionInr: number | null;
  benchmarkPriceAtTransition: number | null;
  changedByEmail: string | null;
  changedAt: string;
}

export interface OpportunityAiAssistantBrief {
  summary: string;
  verifiedHighlights: string[];
  questionsToInvestigate: string[];
  keyRisksAndWatchItems: string[];
  modelUsed: string;
  generatedAt: string;
  disclaimer: string;
}

export interface OpportunityRecord {
  id: string;
  companyId: string;
  isin: string;
  nseSymbol: string | null;
  bseScripCode: string | null;
  primaryExchange: ExchangeCode;
  companyName: string;
  sector: string;
  industry: string;
  marketCapCr: number | null;
  category: OpportunityCategory;
  horizon: InvestmentHorizon;
  status: OpportunityStatus;
  isPublished: boolean;
  riskLevel: OpportunityRiskLevel;
  riskReasons: string[];
  rankScore: number;
  rankPosition: number | null;
  lastPriceInr: number | null;
  priceDataTier: PriceDataTier;
  marketDataSource: string | null;
  marketDataUpdatedAt: string | null;
  fundamentalSource: string | null;
  fundamentalUpdatedAt: string | null;
  fiscalYear: string | null;
  accountingBasis: AccountingBasis | null;
  scores: OpportunityScoreSnapshot;
  valuation: OpportunityValuationSnapshot;
  thesisSummary: string;
  supportingEvidence: string[];
  growthTriggers: string[];
  keyRisks: string[];
  invalidationConditions: string[];
  criterionChecks: OpportunityCriterionCheck[];
  dataWarnings: OpportunityDataWarning[];
  missingFields: string[];
  originalEntryPriceInr: number | null;
  originalPublishedAt: string | null;
  originalBenchmarkPrice: number | null;
  originalResearchRationale: string | null;
  exitPriceInr: number | null;
  exitedAt: string | null;
  exitBenchmarkPrice: number | null;
  corporateActions: OpportunityCorporateActionFactor[];
  performance: OpportunityPerformanceSnapshot;
  statusHistory: OpportunityStatusHistoryEntry[];
  aiBrief: OpportunityAiAssistantBrief | null;
  lastResearchUpdatedAt: string;
  isDemo: boolean;
}

export interface OpportunityDiscoveryConfig {
  exchangeScope: ExchangeScope;
  minMarketCapCr: number;
  maxDebtToEquity: number;
  minDataCoveragePct: number;
  stalePriceAfterDays: number;
  minMarginOfSafetyPct: number;
  benchmarkSymbol: string;
  defaultHorizons: Record<OpportunityCategory, InvestmentHorizon>;
}

export interface OpportunityMonitoringUpdate {
  id: string;
  companyId: string;
  companyName: string;
  tickerLabel: string;
  exchange: ExchangeCode;
  categoryLabel: string;
  importance: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  headline: string;
  publishedDate: string;
  sourceName: string;
  filingUrl: string | null;
  isUpcoming: boolean;
}

export interface OpportunityPerformanceSummary {
  publishedCount: number;
  activeCount: number;
  realizedCount: number;
  unrealizedCount: number;
  winnersCount: number;
  losersCount: number;
  withdrawnOrBrokenCount: number;
  avgRealizedReturnPct: number | null;
  avgUnrealizedReturnPct: number | null;
  benchmarkSymbol: string;
  benchmarkStatus: 'AVAILABLE' | 'UNAVAILABLE';
  benchmarkNote: string;
}

export interface WhatsAppPlatformConfigStatus {
  configured: boolean;
  status: 'CONFIGURED' | 'UNCONFIGURED';
  provider: 'Meta WhatsApp Business Platform (Cloud API)';
  missingEnvVars: string[];
  graphApiVersion: string;
  approvedTemplates: Record<WhatsAppNotificationCategory, string>;
}

export interface WhatsAppConsentPreferences {
  optedIn: boolean;
  recipientPhoneMasked: string | null;
  recipientPhoneE164: string | null;
  enabledCategories: WhatsAppNotificationCategory[];
  consentText: string | null;
  consentRecordedAt: string | null;
  unsubscribedAt: string | null;
  templateOverrides: Partial<Record<WhatsAppNotificationCategory, string>>;
  updatedAt: string | null;
}

export interface WhatsAppDeliveryLogEntry {
  id: string;
  opportunityId: string | null;
  category: WhatsAppNotificationCategory;
  templateName: string;
  recipientMasked: string | null;
  status: WhatsAppDeliveryStatus;
  providerMessageId: string | null;
  errorMessage: string | null;
  attemptedAt: string;
}

export interface WhatsAppWorkspaceState {
  platformStatus: WhatsAppPlatformConfigStatus;
  preferences: WhatsAppConsentPreferences;
  deliveryLogs: WhatsAppDeliveryLogEntry[];
}

export interface OpportunityDeskWorkspaceResponse {
  mode: DashboardDataMode;
  persistenceMode: 'supabase' | 'workspace-session';
  databaseConnected: boolean;
  databaseNotice: string | null;
  geminiConfigured: boolean;
  config: OpportunityDiscoveryConfig;
  lastDiscoveryRunAt: string | null;
  opportunities: OpportunityRecord[];
  highlightedOpportunities: OpportunityRecord[];
  categoryCounts: Record<OpportunityCategory, number>;
  statusCounts: Record<OpportunityStatus, number>;
  performanceSummary: OpportunityPerformanceSummary;
  latestUpdates: OpportunityMonitoringUpdate[];
  upcomingEvents: OpportunityMonitoringUpdate[];
  whatsapp: WhatsAppWorkspaceState;
  dataProvenanceNotice: string;
  generatedAt: string;
}

export interface TransitionOpportunityPayload {
  toStatus: OpportunityStatus;
  rationale: string;
  entryPriceInr?: number | null;
  exitPriceInr?: number | null;
  benchmarkPrice?: number | null;
}

export interface UpdateOpportunityResearchPayload {
  thesisSummary?: string;
  supportingEvidence?: string[];
  growthTriggers?: string[];
  keyRisks?: string[];
  invalidationConditions?: string[];
  horizon?: InvestmentHorizon;
}

export interface UpdateWhatsAppConsentPayload {
  optedIn: boolean;
  phoneNumber: string;
  enabledCategories: WhatsAppNotificationCategory[];
  consentAccepted: boolean;
  templateOverrides?: Partial<Record<WhatsAppNotificationCategory, string>>;
}
