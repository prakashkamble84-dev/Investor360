import type { AccountingBasis, DashboardDataMode } from './market.ts';
import type { FinancialCompanySummary } from './financialAnalysis.ts';
import type { PriceDataTier } from './screener.ts';
import type { ValuationMethodology, ValuationVerdict } from './valuation.ts';

export type ScorePillarKey =
  | 'BUSINESS_QUALITY'
  | 'FINANCIAL_STRENGTH'
  | 'VALUATION_ATTRACTIVENESS';

export type InvestmentRating = 'Strong' | 'Good' | 'Average' | 'Weak' | 'Avoid';

export type ComponentDataStatus = 'VERIFIED' | 'PARTIAL' | 'MISSING' | 'OUTDATED';

export type ScoringPenaltyCategory = 'GOVERNANCE' | 'FINANCIAL_RISK' | 'DATA_QUALITY';

export interface ScoringWeightsConfig {
  businessQualityPct: number;
  financialStrengthPct: number;
  valuationAttractivenessPct: number;
}

export interface ScoreComponentDetail {
  key: string;
  pillar: ScorePillarKey;
  title: string;
  weightWithinPillarPct: number;
  rawMetricDisplay: string;
  score: number | null; // null when unavailable/missing; contributes 0 to weighted pillar sum
  weightedContribution: number;
  dataStatus: ComponentDataStatus;
  sourceRef: string | null;
  sourceDate: string | null;
  rationale: string;
  evidenceItems: string[];
}

export interface PillarScoreSummary {
  pillar: ScorePillarKey;
  title: string;
  score: number; // 0 to 100 deterministic score
  maxPossibleScore: 100;
  overallWeightPct: number;
  weightedContribution: number;
  availableWeightPct: number; // % of pillar criteria that had verified data
  missingWeightPct: number;
  components: ScoreComponentDetail[];
  summaryNote: string;
}

export interface ScoringPenaltyItem {
  code: string;
  category: ScoringPenaltyCategory;
  severity: 'HIGH' | 'MODERATE';
  title: string;
  pointsDeducted: number;
  rationale: string;
}

export interface DataQualityFlag {
  code: string;
  severity: 'RISK' | 'WATCH' | 'INFO';
  title: string;
  detail: string;
}

export interface ScoreFindingBullet {
  category: 'STRENGTH' | 'WEAKNESS' | 'RISK';
  pillar: ScorePillarKey | 'GOVERNANCE';
  title: string;
  evidence: string;
}

export interface ScoringValuationContext {
  primaryMethodology: ValuationMethodology;
  baseIntrinsicValuePerShareInr: number | null;
  conservativeIntrinsicValuePerShareInr: number | null;
  optimisticIntrinsicValuePerShareInr: number | null;
  currentPriceInr: number | null;
  priceDataTier: PriceDataTier;
  marketDataSource: string | null;
  marketDataUpdatedAt: string | null;
  baseMarginOfSafetyPct: number | null;
  conservativeMarginOfSafetyPct: number | null;
  verdict: ValuationVerdict;
  currentFcfYieldPct: number | null;
  impliedPe5YNormalized: number | null;
  trailingPe: number | null;
}

export interface AiScoringExplanation {
  model: string;
  generatedAt: string;
  executiveSummary: string;
  pillarCommentary: {
    businessQuality: string;
    financialStrength: string;
    valuationAttractiveness: string;
  };
  keyRiskNarrative: string;
  verdictJustification: string;
  immutableScoreStamp: {
    compositeScore: number;
    rating: InvestmentRating;
  };
}

export interface InvestmentScoreEvaluation {
  evaluatedAt: string;
  accountingBasis: AccountingBasis;
  weights: ScoringWeightsConfig;
  businessQuality: PillarScoreSummary;
  financialStrength: PillarScoreSummary;
  valuationAttractiveness: PillarScoreSummary;
  governanceSubScore: number;
  capitalAllocationSubScore: number;
  balanceSheetSubScore: number;
  rawWeightedComposite: number;
  totalPenaltyPoints: number;
  compositeScore: number;
  rating: InvestmentRating;
  ratingCappedReason: string | null;
  overallDataCoveragePct: number;
  hasInsufficientOrOutdatedData: boolean;
  penalties: ScoringPenaltyItem[];
  dataQualityFlags: DataQualityFlag[];
  strengths: ScoreFindingBullet[];
  weaknesses: ScoreFindingBullet[];
  investmentRisks: ScoreFindingBullet[];
  valuationContext: ScoringValuationContext;
}

export interface SavedInvestmentScoreRecord {
  id: string;
  companyId: string;
  companyName: string;
  tickerLabel: string;
  accountingBasis: AccountingBasis;
  businessQualityScore: number;
  financialStrengthScore: number;
  valuationAttractivenessScore: number;
  governanceScore: number;
  capitalAllocationScore: number;
  balanceSheetScore: number;
  compositeScore: number;
  totalPenaltyPoints: number;
  rating: InvestmentRating;
  weights: ScoringWeightsConfig;
  overallDataCoveragePct: number;
  analystThesisNote: string | null;
  evaluationSnapshot: InvestmentScoreEvaluation;
  scoredAt: string;
  isDemo: boolean;
}

export interface ScoringCompaniesListResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  companies: FinancialCompanySummary[];
  fetchedAt: string;
}

export interface CompanyInvestmentScoringResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  storageMode: 'supabase' | 'workspace-session' | 'demo-session';
  company: FinancialCompanySummary;
  requestedBasis: AccountingBasis;
  activeBasis: AccountingBasis;
  availableBases: AccountingBasis[];
  basisNotice: string | null;
  evaluation: InvestmentScoreEvaluation;
  aiExplanation: AiScoringExplanation | null;
  savedScores: SavedInvestmentScoreRecord[];
  fetchedAt: string;
}
