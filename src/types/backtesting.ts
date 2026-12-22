import type { DashboardDataMode } from './market.ts';
import type { InvestmentHorizon, OpportunityCategory } from './opportunityDesk.ts';

export type PerformanceTrackType =
  | 'HISTORICAL_BACKTEST'
  | 'PAPER_PORTFOLIO'
  | 'PUBLISHED_LIVE_IDEAS';

export type PositionSizingMode =
  | 'EQUAL_WEIGHT'
  | 'CONVICTION_WEIGHTED'
  | 'VOLATILITY_TARGET';

export type RebalanceFrequency =
  | 'NONE'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'SEMI_ANNUAL'
  | 'ANNUAL';

export type StrategyApprovalStatus =
  | 'DRAFT'
  | 'UNDER_VALIDATION'
  | 'FLAGGED'
  | 'PENDING_OWNER_APPROVAL'
  | 'APPROVED_ACTIVE'
  | 'REJECTED';

export type MarketRegimeType = 'BULLISH' | 'BEARISH' | 'SIDEWAYS';

export type ValidationFlagCode =
  | 'INSUFFICIENT_DATA'
  | 'EXCESSIVE_DRAWDOWN'
  | 'WEAK_PERFORMANCE'
  | 'NEGATIVE_ALPHA'
  | 'POTENTIAL_OVERFITTING'
  | 'HIGH_COST_DRAG'
  | 'SURVIVORSHIP_RISK'
  | 'UNVERIFIED_BENCHMARK_TRI'
  | 'DELISTING_DATA_MISSING';

export type BacktestBenchmarkSymbol =
  | 'NIFTY 50 TRI'
  | 'NIFTY 500 TRI'
  | 'NIFTY MIDCAP 150 TRI'
  | 'NIFTY SMALLCAP 250 TRI';

export interface TransactionCostConfig {
  brokerageBps: number; // one-way bps
  sttDeliveryBps: number; // Indian equity delivery STT bps (one-way)
  stampDutyBuyBps: number; // buy-side stamp duty bps
  exchangeAndSebiFeesBps: number; // NSE/BSE + SEBI charges
  gstOnBrokeragePct: number; // 18% GST on brokerage + exchange fees
  slippageBps: number; // estimated market impact/slippage bps
  stcgTaxPct: number; // short-term capital gains (<365d)
  ltcgTaxPct: number; // long-term capital gains (>=365d)
  ltcgExemptionInr: number; // annual LTCG exemption (INR 1,25,000)
}

export interface LiquidityConstraintConfig {
  minAvgDailyValueCr: number;
  maxAdtvParticipationPct: number;
}

export interface BacktestStrategyConfig {
  strategyCategory: OpportunityCategory;
  label: string;
  horizon: InvestmentHorizon;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  initialCapitalInr: number;
  rebalanceFrequency: RebalanceFrequency;
  positionSizing: PositionSizingMode;
  maxPositions: number;
  maxPositionWeightPct: number;
  maxSectorWeightPct: number;
  maxPortfolioDrawdownHaltPct: number;
  minCompositeScore: number;
  minMarginOfSafetyPct: number;
  maxDebtToEquity: number;
  stopLossPct: number | null;
  takeProfitPct: number | null;
  maxHoldingDays: number | null;
  benchmarkSymbol: BacktestBenchmarkSymbol;
  riskFreeRatePct: number;
  inSampleSplitPct: number; // e.g., 70 => 70% IS / 30% OOS
  walkForwardWindows: number; // e.g., 3 or 4 rolling folds
  reinvestDividends: boolean;
  includeCorporateActions: boolean;
  enforcePointInTime: boolean;
  includeDelisted: boolean;
  costs: TransactionCostConfig;
  liquidity: LiquidityConstraintConfig;
}

export interface StrategyPresetDefinition {
  category: OpportunityCategory;
  name: string;
  description: string;
  recommendedBenchmark: BacktestBenchmarkSymbol;
  recommendedHorizon: InvestmentHorizon;
  defaultConfig: BacktestStrategyConfig;
}

export interface HistoricalPricePoint {
  tradeDate: string; // YYYY-MM-DD
  closeInr: number;
  adjustedCloseInr: number | null;
  volumeValueCr: number | null;
  dividendPerShareInr?: number;
  splitFactor?: number; // e.g. 2 means 1 share becomes 2 shares
}

export interface PitFinancialSnapshot {
  fiscalYear: string;
  publishedAt: string; // YYYY-MM-DD (used strictly for PIT filtering!)
  compositeScore: number | null;
  marginOfSafetyPct: number | null;
  debtToEquity: number | null;
  roePct: number | null;
  dividendYieldPct: number | null;
  volatilityPct: number | null;
}

export interface PointInTimeUniverseSecurity {
  securityId: string;
  isin: string;
  symbol: string;
  companyName: string;
  sector: string;
  categoryTags: OpportunityCategory[];
  listingDate: string;
  delistedDate: string | null;
  delistingRecoveryPriceInr: number | null;
  prices: HistoricalPricePoint[];
  financialSnapshots: PitFinancialSnapshot[];
}

export interface BenchmarkSeriesPoint {
  tradeDate: string;
  totalReturnIndex: number;
  isTotalReturnBenchmark: boolean;
}

export interface BacktestEquityPoint {
  date: string;
  strategyEquityInr: number;
  strategyIndexed: number; // base 100
  benchmarkIndexed: number; // base 100
  strategyDrawdownPct: number;
  benchmarkDrawdownPct: number;
  cashWeightPct: number;
  regime: MarketRegimeType;
}

export interface AnnualReturnRow {
  year: string;
  strategyReturnPct: number;
  benchmarkReturnPct: number;
  excessReturnPct: number;
  maxDrawdownPct: number;
}

export interface BacktestTradeRecord {
  id: string;
  securityId: string;
  symbol: string;
  companyName: string;
  sector: string;
  entryDate: string;
  exitDate: string;
  entryPriceInr: number;
  exitPriceInr: number;
  quantity: number;
  holdingDays: number;
  grossReturnPct: number;
  netReturnPct: number;
  netPnlInr: number;
  costsInr: number;
  taxesInr: number;
  dividendsInr: number;
  exitReason:
    | 'STOP_LOSS'
    | 'TAKE_PROFIT'
    | 'MAX_HOLDING'
    | 'REBALANCE'
    | 'DELISTED'
    | 'DRAWDOWN_HALT'
    | 'END_OF_PERIOD';
  outcome: 'WINNER' | 'LOSER' | 'FLAT';
  pitFiscalYear: string | null;
  corporateActionsApplied: string[];
}

export interface BacktestPerformanceMetrics {
  cagrPct: number | null;
  totalReturnPct: number | null;
  benchmarkCagrPct: number | null;
  benchmarkTotalReturnPct: number | null;
  excessReturnPct: number | null;
  alphaPct: number | null;
  beta: number | null;
  winRatePct: number | null;
  maxDrawdownPct: number | null;
  benchmarkMaxDrawdownPct: number | null;
  sharpeRatio: number | null;
  sortinoRatio: number | null;
  profitFactor: number | null;
  avgWinPct: number | null;
  avgLossPct: number | null;
  tradeCount: number;
  winningTrades: number;
  losingTrades: number;
  delistedTradesCount: number;
  annualizedTurnoverPct: number | null;
  endingCapitalInr: number;
  totalCostsInr: number;
  totalTaxesInr: number;
  totalDividendsInr: number;
  costDragPct: number | null;
}

export interface OutOfSampleValidationResult {
  splitDate: string;
  inSampleRatioPct: number;
  inSampleMetrics: BacktestPerformanceMetrics;
  outOfSampleMetrics: BacktestPerformanceMetrics;
  cagrDegradationPct: number | null;
  sharpeDegradation: number | null;
  overfittingRisk: 'LOW' | 'MODERATE' | 'HIGH' | 'UNAVAILABLE';
}

export interface WalkForwardFoldResult {
  foldIndex: number;
  trainStart: string;
  trainEnd: string;
  testStart: string;
  testEnd: string;
  inSampleCagrPct: number | null;
  outOfSampleCagrPct: number | null;
  outOfSampleSharpe: number | null;
  outOfSampleDrawdownPct: number | null;
  benchmarkReturnPct: number | null;
  passed: boolean;
}

export interface MarketRegimeBreakdown {
  regime: MarketRegimeType;
  periodsCount: number;
  shareOfTimePct: number;
  strategyCumulativeReturnPct: number | null;
  benchmarkCumulativeReturnPct: number | null;
  excessReturnPct: number | null;
  strategyMaxDrawdownPct: number | null;
  winRatePct: number | null;
}

export interface StrategyValidationFlag {
  code: ValidationFlagCode;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  detail: string;
}

export interface BacktestAiExplanation {
  summary: string;
  strengths: string[];
  weaknessesAndRisks: string[];
  questionsForOwner: string[];
  modelUsed: string;
  generatedAt: string;
  disclaimer: string;
}

export interface BacktestRunResult {
  id: string;
  trackType: 'HISTORICAL_BACKTEST';
  dataMode: DashboardDataMode;
  dataStatus: 'VERIFIED_HISTORY' | 'DEMO_SAMPLE' | 'INSUFFICIENT_DATA';
  dataProvenanceLabel: string;
  config: BacktestStrategyConfig;
  metrics: BacktestPerformanceMetrics;
  equityCurve: BacktestEquityPoint[];
  annualReturns: AnnualReturnRow[];
  trades: BacktestTradeRecord[];
  failedOpportunities: BacktestTradeRecord[];
  outOfSample: OutOfSampleValidationResult | null;
  walkForwardFolds: WalkForwardFoldResult[];
  regimeAnalysis: MarketRegimeBreakdown[];
  validationFlags: StrategyValidationFlag[];
  unavailableReasons: string[];
  methodologyNotes: string[];
  aiExplanation: BacktestAiExplanation | null;
  createdAt: string;
}

export interface StrategyApprovalRecord {
  strategyCategory: OpportunityCategory;
  status: StrategyApprovalStatus;
  lastBacktestRunId: string | null;
  hasCriticalFlags: boolean;
  approvedByEmail: string | null;
  approvedAt: string | null;
  rationale: string;
  overrideAccepted: boolean;
  updatedAt: string;
}

export interface PaperPortfolioPosition {
  id: string;
  trackType: 'PAPER_PORTFOLIO';
  strategyCategory: OpportunityCategory;
  symbol: string;
  companyName: string;
  entryDate: string;
  entryPriceInr: number;
  currentPriceInr: number | null;
  quantity: number;
  stopLossInr: number | null;
  targetPriceInr: number | null;
  unrealizedPnlInr: number | null;
  unrealizedReturnPct: number | null;
  status: 'OPEN' | 'CLOSED';
  exitDate: string | null;
  exitPriceInr: number | null;
  realizedReturnPct: number | null;
  notes: string;
  createdAt: string;
}

export interface PublishedIdeaThesisRevision {
  id: string;
  ideaId: string;
  revisionNote: string;
  previousStatus: string | null;
  newStatus: string;
  recordedByEmail: string | null;
  recordedAt: string;
}

export interface ImmutablePublishedIdeaRecord {
  id: string;
  trackType: 'PUBLISHED_LIVE_IDEAS';
  symbol: string;
  companyName: string;
  category: OpportunityCategory;
  status: string;
  originalPublishedAt: string | null;
  originalEntryPriceInr: number | null;
  originalResearchRationale: string;
  currentOrExitPriceInr: number | null;
  absoluteReturnPct: number | null;
  benchmarkSymbol: string;
  benchmarkReturnPct: number | null;
  alphaVsBenchmarkPct: number | null;
  performanceType: 'REALIZED' | 'UNREALIZED' | 'UNPUBLISHED' | 'UNAVAILABLE';
  immutableHash: string;
  thesisRevisions: PublishedIdeaThesisRevision[];
}

export interface BacktestingWorkspaceResponse {
  mode: DashboardDataMode;
  persistenceMode: 'supabase' | 'workspace-session';
  databaseConnected: boolean;
  databaseNotice: string | null;
  liveHistoricalDataReady: boolean;
  liveDataStatusNote: string;
  geminiConfigured: boolean;
  presets: StrategyPresetDefinition[];
  backtestRuns: BacktestRunResult[];
  strategyApprovals: StrategyApprovalRecord[];
  paperPortfolio: PaperPortfolioPosition[];
  publishedIdeasLedger: ImmutablePublishedIdeaRecord[];
  dataDependencies: Array<{
    dataset: string;
    requiredFor: string;
    status: 'READY_DEMO_ONLY' | 'UNCONFIGURED';
    sourceTables: string;
  }>;
  knownLimitations: string[];
  generatedAt: string;
}
