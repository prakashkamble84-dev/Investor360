import type { DashboardDataMode, ExchangeCode } from './market';
import type {
  InvestmentHorizon,
  OpportunityCategory,
  OpportunityStatus,
  WhatsAppPlatformConfigStatus,
} from './opportunityDesk';
import type { PriceDataTier } from './screener';

export type InvestorRiskTolerance = 'CONSERVATIVE' | 'MODERATE' | 'AGGRESSIVE';

export type AssistantDigestCadence = 'OFF' | 'DAILY' | 'WEEKLY' | 'CRITICAL_ONLY';

export type SmartFactLabel =
  | 'VERIFIED_FACT'
  | 'AI_INTERPRETATION'
  | 'ESTIMATE'
  | 'MISSING_DATA';

export type RiskRadarSignalType =
  | 'DECLINING_PROFITABILITY'
  | 'RISING_DEBT'
  | 'PROMOTER_PLEDGING'
  | 'GOVERNANCE_CONCERN'
  | 'DETERIORATING_CASH_FLOW';

export type RiskRadarSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type WatchlistTriggerType =
  | 'VALUATION'
  | 'QUARTERLY_RESULTS'
  | 'CORPORATE_ANNOUNCEMENT'
  | 'THESIS_DETERIORATION';

export type WhatsAppDigestMode = 'DAILY' | 'WEEKLY' | 'CRITICAL_ALERT';

export type WhatsAppDigestDispatchStatus =
  | 'SENT'
  | 'UNCONFIGURED'
  | 'BLOCKED_NO_CONSENT'
  | 'DEDUPLICATED'
  | 'THROTTLED'
  | 'FAILED';

export interface SmartAssistantWhatsAppModes {
  daily: boolean;
  weekly: boolean;
  criticalAlerts: boolean;
}

export interface SmartAssistantProfile {
  userId: string;
  onboardingCompleted: boolean;
  investmentHorizon: InvestmentHorizon;
  riskTolerance: InvestorRiskTolerance;
  preferredSectors: string[];
  digestCadence: AssistantDigestCadence;
  whatsappModes: SmartAssistantWhatsAppModes;
  maxAlertsPerDay: number;
  quietHoursStart: string;
  quietHoursEnd: string;
  complianceAcknowledged: boolean;
  complianceAcknowledgedAt: string | null;
  updatedAt: string;
}

export interface SaveSmartAssistantProfilePayload {
  onboardingCompleted?: boolean;
  investmentHorizon: InvestmentHorizon;
  riskTolerance: InvestorRiskTolerance;
  preferredSectors: string[];
  digestCadence: AssistantDigestCadence;
  whatsappModes: SmartAssistantWhatsAppModes;
  maxAlertsPerDay: number;
  quietHoursStart: string;
  quietHoursEnd: string;
  complianceAcknowledged: boolean;
}

export interface RiskRadarAlert {
  id: string;
  companyId: string;
  companyName: string;
  tickerLabel: string;
  exchange: ExchangeCode;
  sector: string;
  signalType: RiskRadarSignalType;
  signalLabel: string;
  severity: RiskRadarSeverity;
  currentValueLabel: string;
  priorValueLabel: string;
  changeLabel: string;
  dataSource: string;
  observedAt: string | null;
  explanation: string;
  factLabel: SmartFactLabel;
  isDemo: boolean;
}

export interface RiskRadarSummary {
  totalAlerts: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  missingDataChecks: number;
  bySignal: Record<RiskRadarSignalType, number>;
}

export interface SmartWatchlistTrigger {
  type: WatchlistTriggerType;
  label: string;
  severity: RiskRadarSeverity;
  detail: string;
  observedAt: string | null;
  factLabel: SmartFactLabel;
}

export interface SmartWatchlistItem {
  id: string;
  companyId: string;
  companyName: string;
  tickerLabel: string;
  exchange: ExchangeCode;
  sector: string;
  targetMarginOfSafetyPct: number;
  alertOnValuation: boolean;
  alertOnResults: boolean;
  alertOnAnnouncements: boolean;
  alertOnThesisDeterioration: boolean;
  currentPriceInr: number | null;
  priceDataTier: PriceDataTier;
  marketDataUpdatedAt: string | null;
  intrinsicValueBaseInr: number | null;
  marginOfSafetyPct: number | null;
  valuationVerdict: 'UNDERVALUED' | 'FAIRLY_VALUED' | 'OVERVALUED' | 'UNAVAILABLE';
  thesisStatus: OpportunityStatus | 'UNTRACKED';
  latestAnnouncementHeadline: string | null;
  latestAnnouncementDate: string | null;
  activeTriggers: SmartWatchlistTrigger[];
  missingDataNotes: string[];
  lastCheckedAt: string;
  createdAt: string;
}

export interface UpsertSmartWatchlistPayload {
  companyId: string;
  targetMarginOfSafetyPct: number;
  alertOnValuation: boolean;
  alertOnResults: boolean;
  alertOnAnnouncements: boolean;
  alertOnThesisDeterioration: boolean;
}

export interface PersonalizedOpportunityCard {
  opportunityId: string;
  companyId: string;
  companyName: string;
  tickerLabel: string;
  exchange: ExchangeCode;
  sector: string;
  category: OpportunityCategory;
  horizon: InvestmentHorizon;
  status: OpportunityStatus;
  isPublished: boolean;
  approvalRequired: boolean;
  lastPriceInr: number | null;
  priceDataTier: PriceDataTier;
  marketDataUpdatedAt: string | null;
  compositeScore: number | null;
  businessQualityScore: number | null;
  financialStrengthScore: number | null;
  valuationAttractivenessScore: number | null;
  marginOfSafetyPct: number | null;
  intrinsicValueBaseInr: number | null;
  personalFitScore: number;
  fitReasons: string[];
  dataGapCount: number;
  factLabel: SmartFactLabel;
}

export interface ValuationCandidateItem {
  companyId: string;
  companyName: string;
  tickerLabel: string;
  sector: string;
  currentPriceInr: number | null;
  intrinsicValueBaseInr: number | null;
  marginOfSafetyPct: number | null;
  methodology: string | null;
  priceDataTier: PriceDataTier;
  marketDataUpdatedAt: string | null;
  isPublishedIdea: boolean;
  factLabel: 'ESTIMATE' | 'MISSING_DATA';
}

export interface PortfolioDevelopmentItem {
  id: string;
  companyId: string;
  companyName: string;
  tickerLabel: string;
  category: 'HOLDING_PERFORMANCE' | 'CORPORATE_EVENT' | 'CONCENTRATION' | 'RISK_ALERT';
  headline: string;
  detail: string;
  observedAt: string | null;
  severity: RiskRadarSeverity;
  factLabel: SmartFactLabel;
}

export interface DailyMarketBriefing {
  headline: string;
  asOfDate: string;
  trackedCompaniesCount: number;
  verifiedPriceCount: number;
  staleOrUnavailablePriceCount: number;
  recentFilingsCount: number;
  activeRiskAlertsCount: number;
  pendingApprovalCount: number;
  keyObservations: string[];
  missingDataCaveats: string[];
  sourceLabel: string;
}

export interface DigestEntryLine {
  label: string;
  detail: string;
  factLabel: SmartFactLabel;
  timestamp: string | null;
}

export interface ResearchDigest {
  id: string;
  cadence: 'DAILY' | 'WEEKLY';
  title: string;
  generatedAt: string;
  dataAsOf: string;
  summaryBullets: DigestEntryLine[];
  topOpportunities: DigestEntryLine[];
  valuationCandidates: DigestEntryLine[];
  portfolioDevelopments: DigestEntryLine[];
  riskWarnings: DigestEntryLine[];
  marketBriefing: string;
  verifiedFactsCount: number;
  estimatesCount: number;
  missingDataNotes: string[];
  sourceLabel: string;
  factVsInterpretationNote: string;
  complianceNote: string;
}

export interface StockComparisonMetricRow {
  metricKey: string;
  label: string;
  unit: string;
  factLabel: SmartFactLabel;
  valuesByCompanyId: Record<string, string>;
}

export interface StockComparisonCompanyHeader {
  companyId: string;
  companyName: string;
  tickerLabel: string;
  sector: string;
  priceDataTier: PriceDataTier;
  marketDataUpdatedAt: string | null;
}

export interface StockComparisonRequest {
  companyIds: string[];
  focusQuestion?: string;
}

export interface StockComparisonResult {
  companies: StockComparisonCompanyHeader[];
  metrics: StockComparisonMetricRow[];
  missingFieldsByCompanyId: Record<string, string[]>;
  aiStatus: 'GENERATED' | 'GEMINI_UNCONFIGURED' | 'GEMINI_UNAVAILABLE';
  aiSummary: string | null;
  strengthsByCompany: Array<{ companyId: string; tickerLabel: string; points: string[] }>;
  risksByCompany: Array<{ companyId: string; tickerLabel: string; points: string[] }>;
  questionsToCheck: string[];
  modelUsed: string | null;
  generatedAt: string;
  factLabelNotice: string;
  disclaimer: string;
}

export interface PlainLanguageExplanationRequest {
  companyId?: string;
  question: string;
}

export interface PlainLanguageExplanation {
  topic: string;
  companyLabel: string | null;
  summary: string;
  keyFacts: string[];
  whatItMeans: string;
  whatIsMissing: string[];
  modelUsed: string;
  generatedAt: string;
  factLabel: 'AI_INTERPRETATION';
  disclaimer: string;
}

export interface WhatsAppDigestDispatchLog {
  id: string;
  dedupKey: string;
  mode: WhatsAppDigestMode;
  status: WhatsAppDigestDispatchStatus;
  reason: string;
  summaryPreview: string;
  recipientMasked: string | null;
  providerMessageId: string | null;
  attemptedAt: string;
}

export interface AssistantCompanyOption {
  companyId: string;
  companyName: string;
  tickerLabel: string;
  exchange: ExchangeCode;
  sector: string;
  priceDataTier: PriceDataTier;
  lastPriceInr: number | null;
}

export interface SmartAssistantWorkspaceResponse {
  mode: DashboardDataMode;
  persistenceMode: 'supabase' | 'workspace-session';
  databaseConnected: boolean;
  databaseNotice: string | null;
  geminiConfigured: boolean;
  profile: SmartAssistantProfile;
  availableSectors: string[];
  companyOptions: AssistantCompanyOption[];
  topOpportunities: PersonalizedOpportunityCard[];
  valuationCandidates: ValuationCandidateItem[];
  portfolioDevelopments: PortfolioDevelopmentItem[];
  riskRadarAlerts: RiskRadarAlert[];
  riskRadarSummary: RiskRadarSummary;
  watchlistItems: SmartWatchlistItem[];
  digests: ResearchDigest[];
  dailyMarketBriefing: DailyMarketBriefing;
  whatsappPlatformStatus: WhatsAppPlatformConfigStatus;
  whatsappOptedIn: boolean;
  whatsappRecipientMasked: string | null;
  dispatchLogs: WhatsAppDigestDispatchLog[];
  sentTodayCount: number;
  complianceBanner: string;
  dataProvenanceNotice: string;
  generatedAt: string;
}
