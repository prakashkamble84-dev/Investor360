import type { DashboardDataMode, ExchangeCode, MarketCapCategory } from './market.ts';

export type QualityPillar = 'BUSINESS_QUALITY' | 'MANAGEMENT_GOVERNANCE';

export type ResearchCriterionKey =
  | 'competitive_moat'
  | 'industry_position'
  | 'pricing_power'
  | 'revenue_scalability'
  | 'capital_allocation'
  | 'promoter_holding_pledging'
  | 'management_credibility'
  | 'related_party_transactions'
  | 'auditor_integrity'
  | 'governance_controversies'
  | 'subsidiary_risks'
  | 'industry_disruption';

export type CriterionRating =
  | 'STRONG'
  | 'ADEQUATE'
  | 'MIXED'
  | 'WEAK'
  | 'RED_FLAG'
  | 'UNAVAILABLE';

export type EvidenceConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export interface CriterionDefinition {
  key: ResearchCriterionKey;
  order: number;
  pillar: QualityPillar;
  weightPct: number;
  title: string;
  shortTitle: string;
  description: string;
  governanceSensitive: boolean;
}

export interface EvidenceRecord {
  id: string;
  criterionKey: ResearchCriterionKey;
  factSummary: string;
  sourceName: string;
  sourceDate: string; // YYYY-MM-DD
  sourceUrl: string | null;
  confidenceLevel: EvidenceConfidenceLevel;
  isGovernanceRedFlag: boolean;
  isVerifiedFact: boolean;
  origin: 'CANONICAL_FILING' | 'FINANCIAL_DERIVED' | 'ANALYST_LOGGED' | 'DEMO_FILING';
}

export interface QuantitativeSignal {
  label: string;
  value: string;
  tone: 'POSITIVE' | 'NEUTRAL' | 'WATCH' | 'RISK' | 'UNAVAILABLE';
  sourcePeriod: string | null;
}

export interface CriterionEvaluation {
  key: ResearchCriterionKey;
  order: number;
  pillar: QualityPillar;
  weightPct: number;
  title: string;
  shortTitle: string;
  description: string;
  rating: CriterionRating;
  rawScore: number | null; // 0-100 or null when UNAVAILABLE
  confidenceLevel: EvidenceConfidenceLevel | 'UNAVAILABLE';
  analystNote: string | null;
  evidence: EvidenceRecord[];
  quantitativeSignals: QuantitativeSignal[];
  hasRedFlag: boolean;
}

export interface GovernancePenaltyItem {
  code: string;
  criterionKey: ResearchCriterionKey;
  label: string;
  pointsDeducted: number;
  basis: string;
  sourceDate: string | null;
}

export interface PillarScoreResult {
  pillar: QualityPillar;
  label: string;
  score: number | null; // null when insufficient evidence; NEVER coerced to 0
  rawWeightedScore: number | null;
  penaltyDeducted: number;
  status: 'SCORED' | 'INSUFFICIENT_EVIDENCE';
  coveredWeightPct: number;
  totalWeightPct: number;
  minimumCoverageRequiredPct: number;
  scoredCriteriaCount: number;
  totalCriteriaCount: number;
  confidenceLevel: EvidenceConfidenceLevel | 'UNAVAILABLE';
  statusReason: string;
}

export interface ResearchFindingItem {
  id: string;
  category: 'STRENGTH' | 'WEAKNESS' | 'GROWTH_DRIVER' | 'KEY_RISK' | 'GOVERNANCE_RED_FLAG';
  title: string;
  detail: string;
  criterionKey: ResearchCriterionKey | null;
  sourceName: string;
  sourceDate: string | null;
  confidenceLevel: EvidenceConfidenceLevel | 'UNAVAILABLE';
  isVerifiedFact: boolean;
}

export interface AiResearchInterpretation {
  modelUsed: string;
  interpretedAt: string;
  focusQuestion: string | null;
  executiveInterpretation: string;
  moatDurabilityView: string;
  governanceInterpretation: string;
  bullCaseDrivers: string[];
  bearCaseRisks: string[];
  questionsForManagement: string[];
  insufficientDataWarnings: string[];
  disclaimer: string;
}

export interface ResearchCompanySummary {
  id: string;
  isin: string;
  nseSymbol: string | null;
  bseScripCode: string | null;
  primaryExchange: ExchangeCode;
  companyName: string;
  sector: string;
  industry: string;
  marketCapCategory: MarketCapCategory | null;
  evidenceCount: number;
  hasSavedAssessment: boolean;
  isDemo: boolean;
}

export interface ResearchCompaniesListResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  companies: ResearchCompanySummary[];
  fetchedAt: string;
}

export interface SaveCriterionInput {
  key: ResearchCriterionKey;
  rating: CriterionRating;
  analystNote: string | null;
  customEvidence: Array<{
    id?: string;
    factSummary: string;
    sourceName: string;
    sourceDate: string;
    sourceUrl: string | null;
    confidenceLevel: EvidenceConfidenceLevel;
    isGovernanceRedFlag: boolean;
  }>;
}

export interface SaveCompanyResearchAssessmentPayload {
  criteria: SaveCriterionInput[];
  thesisNotes?: {
    strengths?: string[];
    weaknesses?: string[];
    growthDrivers?: string[];
    keyRisks?: string[];
  };
}

export interface CompanyResearchDossierResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  storageMode: 'supabase' | 'workspace-session' | 'demo-session';
  company: ResearchCompanySummary;
  businessQuality: PillarScoreResult;
  managementQuality: PillarScoreResult;
  penaltiesApplied: GovernancePenaltyItem[];
  criteria: CriterionEvaluation[];
  strengths: ResearchFindingItem[];
  weaknesses: ResearchFindingItem[];
  growthDrivers: ResearchFindingItem[];
  keyRisks: ResearchFindingItem[];
  governanceRedFlags: ResearchFindingItem[];
  aiInterpretation: AiResearchInterpretation | null;
  latestFilingDate: string | null;
  lastAssessedAt: string | null;
  fetchedAt: string;
}
