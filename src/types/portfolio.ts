import type { InvestmentRating } from './investmentScoring.ts';
import type { DashboardDataMode, ExchangeCode } from './market.ts';
import type { PriceDataTier } from './screener.ts';

export type PortfolioTransactionType =
  | 'BUY'
  | 'SELL'
  | 'DIVIDEND'
  | 'SPLIT'
  | 'BONUS'
  | 'RIGHTS';

export interface PortfolioRecord {
  id: string;
  name: string;
  description: string | null;
  benchmarkSymbol: string;
  isDefault: boolean;
  storageMode: 'supabase' | 'workspace-session' | 'demo-session';
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
}

export interface PortfolioTransactionRecord {
  id: string;
  portfolioId: string;
  portfolioName: string;
  companyId: string;
  companyName: string;
  tickerLabel: string;
  exchange: ExchangeCode;
  transactionType: PortfolioTransactionType;
  transactionDate: string; // YYYY-MM-DD
  quantity: number | null;
  priceInr: number | null;
  brokerageInr: number;
  taxesAndChargesInr: number;
  grossAmountInr: number | null;
  netCashFlowInr: number; // Negative = outflow (buy/rights), positive = inflow (sell/dividend), 0 = split/bonus
  splitRatioNumerator: number | null;
  splitRatioDenominator: number | null;
  notes: string | null;
  createdAt: string;
  isDemo: boolean;
}

export interface PortfolioCompanyOption {
  id: string;
  isin: string;
  nseSymbol: string | null;
  bseScripCode: string | null;
  primaryExchange: ExchangeCode;
  companyName: string;
  sector: string;
  industry: string;
  lastPriceInr: number | null;
  priceDataTier: PriceDataTier;
  marketDataSource: string | null;
  marketDataUpdatedAt: string | null;
  debtToEquity: number | null;
  isDemo: boolean;
}

export interface HoldingScoreSnapshot {
  compositeScore: number | null;
  rating: InvestmentRating | 'Unavailable';
  source: 'saved-score' | 'deterministic-live' | 'unavailable';
  scoredAt: string | null;
  dataCoveragePct: number | null;
}

export interface HoldingValuationPosition {
  companyId: string;
  companyName: string;
  tickerLabel: string;
  isin: string;
  primaryExchange: ExchangeCode;
  sector: string;
  industry: string;
  quantity: number;
  averageCostInr: number;
  investedCapitalInr: number;
  totalBrokerageAndChargesInr: number;
  realizedPlInr: number;
  dividendIncomeInr: number;
  // Verified market price (never fabricated; null when missing)
  currentPriceInr: number | null;
  priceDataTier: PriceDataTier;
  marketDataSource: string | null;
  marketDataUpdatedAt: string | null;
  isPriceAvailable: boolean;
  currentValueInr: number | null;
  unrealizedPlInr: number | null;
  unrealizedPlPct: number | null;
  totalReturnInr: number | null; // Unrealized + Realized + Dividends (null if currentValue unavailable)
  totalReturnPct: number | null;
  xirrPct: number | null;
  allocationPct: number | null; // Weight out of total priced portfolio market value
  costWeightPct: number | null; // Weight out of total invested capital
  firstAcquiredOn: string | null;
  holdingDays: number | null;
  taxBucketHint: 'LTCG (>=365d)' | 'STCG (<365d)' | null;
  investmentScore: HoldingScoreSnapshot;
  corporateActionsApplied: number;
  debtToEquity: number | null;
}

export interface PortfolioAllocationSlice {
  label: string;
  subLabel: string | null;
  marketValueInr: number | null;
  investedCapitalInr: number;
  allocationPct: number | null;
  costWeightPct: number;
  holdingsCount: number;
}

export interface PortfolioRiskFlag {
  code: string;
  severity: 'HIGH' | 'MODERATE' | 'INFO';
  title: string;
  detail: string;
}

export interface PortfolioRiskMetrics {
  concentrationLevel: 'Low' | 'Moderate' | 'High' | 'Concentrated' | 'Unavailable';
  herfindahlIndex: number | null; // 0 to 10,000 scale on priced market value
  effectiveHoldingsCount: number | null;
  topHoldingName: string | null;
  topHoldingWeightPct: number | null;
  top3WeightPct: number | null;
  topSectorName: string | null;
  topSectorWeightPct: number | null;
  pricedHoldingsCount: number;
  unpricedHoldingsCount: number;
  unpricedInvestedCapitalInr: number;
  riskFlags: PortfolioRiskFlag[];
}

export interface PerformerSummary {
  companyId: string;
  companyName: string;
  tickerLabel: string;
  unrealizedPlInr: number;
  unrealizedPlPct: number;
  currentValueInr: number;
}

export interface BenchmarkSeriesPoint {
  date: string;
  portfolioIndexBase100: number;
  benchmarkIndexBase100: number;
  portfolioValueInr: number;
  benchmarkEquivalentValueInr: number;
}

export interface Nifty50BenchmarkComparison {
  benchmarkName: 'NIFTY 50';
  status: 'available' | 'unavailable';
  isDemoSeries: boolean;
  sourceLabel: string;
  asOfDate: string | null;
  unavailableReason: string | null;
  portfolioXirrPct: number | null;
  benchmarkPmeXirrPct: number | null;
  alphaPct: number | null;
  portfolioTimeWeightedReturnPct: number | null;
  benchmarkReturnPct: number | null;
  latestNifty50Level: number | null;
  series: BenchmarkSeriesPoint[];
}

export interface PortfolioAnalyticsSummary {
  portfolioScopeId: string; // 'ALL' or specific portfolioId
  portfolioScopeLabel: string;
  asOfDate: string;
  activeHoldingsCount: number;
  closedPositionsCount: number;
  transactionsCount: number;
  totalInvestedCapitalInr: number;
  currentMarketValueInr: number | null;
  pricedInvestedCapitalInr: number;
  unrealizedPlInr: number | null;
  unrealizedPlPct: number | null;
  realizedPlInr: number;
  dividendIncomeInr: number;
  totalChargesPaidInr: number;
  totalNetReturnInr: number | null; // Unrealized + Realized + Dividends on priced book
  totalNetReturnPct: number | null;
  portfolioXirrPct: number | null;
  xirrStatusNote: string | null;
  hasUnpricedHoldings: boolean;
  holdings: HoldingValuationPosition[];
  closedPositions: Array<{
    companyId: string;
    companyName: string;
    tickerLabel: string;
    realizedPlInr: number;
    dividendIncomeInr: number;
  }>;
  stockAllocations: PortfolioAllocationSlice[];
  sectorAllocations: PortfolioAllocationSlice[];
  riskMetrics: PortfolioRiskMetrics;
  bestPerformers: PerformerSummary[];
  worstPerformers: PerformerSummary[];
  benchmarkComparison: Nifty50BenchmarkComparison;
}

export interface PortfolioWorkspaceResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  storageMode: 'supabase' | 'workspace-session' | 'demo-session';
  selectedPortfolioId: string; // 'ALL' or specific portfolio UUID/id
  portfolios: PortfolioRecord[];
  companies: PortfolioCompanyOption[];
  transactions: PortfolioTransactionRecord[];
  analytics: PortfolioAnalyticsSummary;
  fetchedAt: string;
}

export interface CreatePortfolioPayload {
  name: string;
  description?: string | null;
  isDefault?: boolean;
}

export interface CreateTransactionPayload {
  companyId: string;
  exchange: ExchangeCode;
  transactionType: PortfolioTransactionType;
  transactionDate: string;
  quantity?: number | null;
  priceInr?: number | null;
  brokerageInr?: number;
  taxesAndChargesInr?: number;
  grossAmountInr?: number | null;
  splitRatioNumerator?: number | null;
  splitRatioDenominator?: number | null;
  notes?: string | null;
}

export interface PortfolioCsvImportPreviewRow {
  rowNumber: number;
  rawTickerOrIsin: string;
  matchedCompanyId: string | null;
  matchedCompanyName: string | null;
  matchedTicker: string | null;
  exchange: ExchangeCode | null;
  transactionType: PortfolioTransactionType | null;
  transactionDate: string | null;
  quantity: number | null;
  priceInr: number | null;
  brokerageInr: number;
  taxesAndChargesInr: number;
  grossAmountInr: number | null;
  splitRatioNumerator: number | null;
  splitRatioDenominator: number | null;
  notes: string | null;
  valid: boolean;
  errors: string[];
}

export interface PortfolioCsvImportPreviewResponse {
  totalRows: number;
  validRowsCount: number;
  invalidRowsCount: number;
  rows: PortfolioCsvImportPreviewRow[];
}
