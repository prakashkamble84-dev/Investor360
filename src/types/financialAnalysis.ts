import type {
  AccountingBasis,
  DashboardDataMode,
  ExchangeCode,
  MarketCapCategory,
  StatementPeriod,
} from './market.ts';
import type { PriceDataTier } from './screener.ts';

export interface FinancialCompanySummary {
  id: string;
  isin: string;
  nseSymbol: string | null;
  bseScripCode: string | null;
  primaryExchange: ExchangeCode;
  companyName: string;
  sector: string;
  industry: string;
  marketCapCategory: MarketCapCategory | null;
  fiscalYearEndMonth: number;
  lastPriceInr: number | null;
  marketCapCr: number | null;
  peRatio: number | null;
  pbRatio: number | null;
  priceDataTier: PriceDataTier;
  marketDataSource: string | null;
  marketDataUpdatedAt: string | null;
  availableBases: AccountingBasis[];
  annualYearsCount: number;
  quarterlyPeriodsCount: number;
  isDemo: boolean;
}

export interface FinancialStatementRecord {
  id: string;
  companyId: string;
  fiscalYear: string; // e.g. 'FY2026'
  periodType: StatementPeriod; // 'ANNUAL' | 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'TTM'
  periodLabel: string; // e.g. 'FY2026' or 'Q2 FY2026' or 'TTM (FY2026)'
  accountingBasis: AccountingBasis;
  reportingPeriodEnd: string | null;
  revenueCr: number | null;
  ebitdaCr: number | null;
  ebitCr: number | null;
  patCr: number | null;
  epsInr: number | null;
  cfoCr: number | null;
  capexCr: number | null;
  freeCashFlowCr: number | null;
  totalDebtCr: number | null;
  cashAndEquivalentsCr: number | null;
  netDebtCr: number | null;
  shareholdersEquityCr: number | null;
  workingCapitalCr: number | null;
  sharesOutstandingCr: number | null;
  roePct: number | null;
  rocePct: number | null;
  ebitdaMarginPct: number | null;
  ebitMarginPct: number | null;
  netMarginPct: number | null;
  debtToEquity: number | null;
  cfoToPatRatio: number | null;
  workingCapitalPctOfRevenue: number | null;
  revenueYoYPct: number | null;
  ebitdaYoYPct: number | null;
  patYoYPct: number | null;
  epsYoYPct: number | null;
  sourceFilingRef: string | null;
  updatedAt: string;
}

export interface RawFinancialStatementInput {
  id: string;
  companyId: string;
  fiscalYear: string;
  periodType: StatementPeriod;
  accountingBasis: AccountingBasis;
  reportingPeriodEnd: string | null;
  revenueCr: number | null;
  ebitdaCr: number | null;
  ebitCr: number | null;
  patCr: number | null;
  epsInr: number | null;
  cfoCr: number | null;
  capexCr: number | null;
  freeCashFlowCr: number | null;
  totalDebtCr: number | null;
  cashAndEquivalentsCr: number | null;
  shareholdersEquityCr: number | null;
  workingCapitalCr: number | null;
  sharesOutstandingCr: number | null;
  roePct: number | null;
  rocePct: number | null;
  sourceFilingRef: string | null;
  updatedAt: string;
}

export interface ShareholdingQuarterRecord {
  id: string;
  companyId: string;
  quarterLabel: string;
  quarterEndDate: string;
  promoterPct: number | null;
  promoterPledgedPct: number | null;
  fiiPct: number | null;
  diiPct: number | null;
  publicPct: number | null;
  totalSharesCr: number | null;
  sourceFilingRef: string | null;
  updatedAt: string;
}

export type DiagnosticCategory =
  | 'GROWTH_PROFITABILITY'
  | 'DEBT_MARGINS'
  | 'EARNINGS_CASH_FLOW'
  | 'DILUTION_PLEDGE'
  | 'CYCLICALITY_CONSISTENCY';

export type DiagnosticSeverity = 'POSITIVE' | 'WATCH' | 'RISK' | 'UNAVAILABLE';

export interface FinancialDiagnosticFlag {
  category: DiagnosticCategory;
  title: string;
  statusLabel: string;
  severity: DiagnosticSeverity;
  summary: string;
  deterministicBasis: string;
}

export interface SectorPeerRow {
  companyId: string;
  isin: string;
  nseSymbol: string | null;
  bseScripCode: string | null;
  companyName: string;
  primaryExchange: ExchangeCode;
  industry: string;
  marketCapCategory: MarketCapCategory | null;
  isCurrentCompany: boolean;
  lastPriceInr: number | null;
  priceDataTier: PriceDataTier;
  marketCapCr: number | null;
  peRatio: number | null;
  latestPeriodLabel: string | null;
  accountingBasis: AccountingBasis | null;
  revenueCr: number | null;
  ebitdaMarginPct: number | null;
  netMarginPct: number | null;
  roePct: number | null;
  rocePct: number | null;
  debtToEquity: number | null;
  cfoToPatRatio: number | null;
  promoterPledgedPct: number | null;
  sourceLabel: string | null;
  updatedAt: string | null;
  isDemo: boolean;
}

export interface MultiYearSummaryMetrics {
  annualYearsAvailable: number;
  maxAnnualHorizonYears: 10;
  revenueCagr3YrPct: number | null;
  revenueCagr5YrPct: number | null;
  revenueCagr10YrPct: number | null;
  patCagr3YrPct: number | null;
  patCagr5YrPct: number | null;
  patCagr10YrPct: number | null;
  cumulativeCfoCr: number | null;
  cumulativePatCr: number | null;
  cumulativeCfoToPat: number | null;
  cumulativeCapexCr: number | null;
  cumulativeFcfCr: number | null;
  averageRoePct: number | null;
  averageRocePct: number | null;
  shareDilutionSpanPct: number | null;
}

export interface FinancialCompaniesListResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  companies: FinancialCompanySummary[];
  fetchedAt: string;
}

export interface CompanyFinancialAnalysisResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  company: FinancialCompanySummary;
  requestedBasis: AccountingBasis;
  activeBasis: AccountingBasis;
  availableBases: AccountingBasis[];
  basisNotice: string | null;
  annualStatements: FinancialStatementRecord[];
  quarterlyStatements: FinancialStatementRecord[];
  ttmStatement: FinancialStatementRecord | null;
  shareholdingPatterns: ShareholdingQuarterRecord[];
  summaryMetrics: MultiYearSummaryMetrics;
  diagnostics: FinancialDiagnosticFlag[];
  peers: SectorPeerRow[];
  statementSource: string | null;
  latestReportingPeriodEnd: string | null;
  latestUpdatedAt: string | null;
  shareholdingSource: string | null;
  shareholdingUpdatedAt: string | null;
  fetchedAt: string;
}
