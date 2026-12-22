import type { AccountingBasis, DashboardDataMode } from './market.ts';
import type { FinancialCompanySummary } from './financialAnalysis.ts';
import type { PriceDataTier } from './screener.ts';

export type ValuationMethodology = 'DCF' | 'OWNER_EARNINGS' | 'EARNINGS_BASED';
export type ValuationScenarioKey = 'CONSERVATIVE' | 'BASE' | 'OPTIMISTIC';
export type ValuationVerdict =
  | 'UNDERVALUED'
  | 'FAIRLY_VALUED'
  | 'OVERVALUED'
  | 'UNAVAILABLE';

export interface ValuationScenarioDrivers {
  revenueGrowthY1To5Pct: number;
  revenueGrowthY6To10Pct: number;
  operatingMarginPct: number;
  taxRatePct: number;
  reinvestmentPctOfRevenue: number;
  maintenanceCapexPctOfRevenue: number;
  discountRatePct: number;
  terminalGrowthPct: number;
  justifiedPeMultiple: number;
}

export interface ValuationInputAssumptions {
  primaryMethodology: ValuationMethodology;
  baseRevenueCr: number | null;
  basePatCr: number | null;
  baseDepreciationCr: number | null;
  sharesOutstandingCr: number | null;
  totalDebtCr: number;
  cashAndEquivalentsCr: number;
  targetMarginOfSafetyPct: number;
  overrideBaseMetrics: boolean;
  scenarios: Record<ValuationScenarioKey, ValuationScenarioDrivers>;
}

export interface ReportedValuationBenchmarks {
  accountingBasis: AccountingBasis | null;
  latestFiscalYear: string | null;
  reportingPeriodEnd: string | null;
  statementSource: string | null;
  statementUpdatedAt: string | null;
  reportedRevenueCr: number | null;
  reportedEbitdaCr: number | null;
  reportedEbitCr: number | null;
  reportedPatCr: number | null;
  reportedDepreciationCr: number | null;
  reportedCfoCr: number | null;
  reportedCapexCr: number | null;
  reportedFcfCr: number | null;
  reportedTotalDebtCr: number | null;
  reportedCashCr: number | null;
  reportedNetDebtCr: number | null;
  reportedSharesCr: number | null;
  historicalRevenueCagr5YPct: number | null;
  historicalMedianOperatingMargin5YPct: number | null;
  historicalCapexPctRevenue5YPct: number | null;
  historicalFcfConversion5YPct: number | null;
}

export interface FreeCashFlowYearRecord {
  fiscalYear: string;
  revenueCr: number | null;
  patCr: number | null;
  cfoCr: number | null;
  capexCr: number | null;
  freeCashFlowCr: number | null;
  fcfMarginPct: number | null;
  fcfToPatPct: number | null;
  ownerEarningsEstCr: number | null;
}

export type CashFlowFlagSeverity = 'POSITIVE' | 'WATCH' | 'RISK' | 'UNAVAILABLE';

export interface CashFlowReliabilityFlag {
  code: string;
  severity: CashFlowFlagSeverity;
  title: string;
  detail: string;
}

export interface FreeCashFlowAnalysisSummary {
  yearsAvailable: number;
  negativeFcfYears: number;
  latestFcfCr: number | null;
  averageFcf5YCr: number | null;
  cumulativeFcfToPat5YPct: number | null;
  isCashFlowUnreliable: boolean;
  history: FreeCashFlowYearRecord[];
  flags: CashFlowReliabilityFlag[];
}

export interface ValuationProjectionYear {
  yearNumber: number;
  fiscalLabel: string;
  revenueCr: number;
  ebitCr: number;
  nopatCr: number;
  reinvestmentCr: number;
  fcffCr: number;
  pvOfFcffCr: number;
  ownerEarningsCr: number;
  pvOfOwnerEarningsCr: number;
}

export interface MethodValuationOutcome {
  methodology: ValuationMethodology;
  label: string;
  intrinsicValuePerShareInr: number | null;
  enterpriseValueCr: number | null;
  equityValueCr: number | null;
  pvForecastFlowsCr: number | null;
  pvTerminalValueCr: number | null;
  terminalValueWeightPct: number | null;
  marginOfSafetyPct: number | null;
  verdict: ValuationVerdict;
  statusNote: string;
}

export interface ScenarioValuationResult {
  scenario: ValuationScenarioKey;
  label: string;
  drivers: ValuationScenarioDrivers;
  dcf: MethodValuationOutcome;
  ownerEarnings: MethodValuationOutcome;
  earningsBased: MethodValuationOutcome;
  primaryIntrinsicValuePerShareInr: number | null;
  primaryMarginOfSafetyPct: number | null;
  primaryVerdict: ValuationVerdict;
  projections: ValuationProjectionYear[];
}

export interface SensitivityCell {
  discountRatePct: number;
  terminalGrowthPct: number;
  isValid: boolean;
  isBaseCell: boolean;
  intrinsicValuePerShareInr: number | null;
  marginOfSafetyPct: number | null;
  verdict: ValuationVerdict;
}

export interface SensitivityMatrixResult {
  methodology: ValuationMethodology;
  discountRates: number[];
  terminalGrowthRates: number[];
  rows: SensitivityCell[][];
}

export interface HistoricalValuationPoint {
  horizonLabel: string;
  normalizedEpsInr: number | null;
  normalizedFcfPerShareInr: number | null;
  latestBookValuePerShareInr: number | null;
  impliedPeAtCurrentPrice: number | null;
  impliedFcfYieldAtCurrentPricePct: number | null;
  impliedPbAtCurrentPrice: number | null;
}

export interface HistoricalValuationComparison {
  currentPriceInr: number | null;
  priceDataTier: PriceDataTier;
  marketDataSource: string | null;
  marketDataUpdatedAt: string | null;
  currentTrailingPe: number | null;
  currentPb: number | null;
  currentEvToEbitda: number | null;
  currentFcfYieldPct: number | null;
  horizons: HistoricalValuationPoint[];
  methodologyNote: string;
}

export interface ValuationCalculationResult {
  valid: boolean;
  validationErrors: string[];
  calculatedAt: string;
  primaryMethodology: ValuationMethodology;
  currentPriceInr: number | null;
  priceDataTier: PriceDataTier;
  marketDataSource: string | null;
  marketDataUpdatedAt: string | null;
  netDebtCr: number | null;
  scenarios: Record<ValuationScenarioKey, ScenarioValuationResult>;
  sensitivity: SensitivityMatrixResult;
  historicalComparison: HistoricalValuationComparison;
}

export interface SavedValuationModelRecord {
  id: string;
  companyId: string;
  companyName: string;
  tickerLabel: string;
  modelName: string;
  primaryMethodology: ValuationMethodology;
  storageMethodology: 'DCF' | 'OWNER_EARNINGS';
  accountingBasis: AccountingBasis;
  waccPct: number;
  terminalGrowthPct: number;
  marginOfSafetyPct: number;
  intrinsicValuePerShareInr: number | null;
  conservativeValueInr: number | null;
  optimisticValueInr: number | null;
  marketPriceAtSaveInr: number | null;
  computedMarginOfSafetyPct: number | null;
  verdict: ValuationVerdict;
  assumptions: ValuationInputAssumptions;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
}

export interface SaveValuationModelPayload {
  modelName: string;
  accountingBasis: AccountingBasis;
  assumptions: ValuationInputAssumptions;
  notes?: string | null;
}

export interface ValuationCompaniesListResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  companies: FinancialCompanySummary[];
  fetchedAt: string;
}

export interface CompanyValuationWorkspaceResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  storageMode: 'supabase' | 'workspace-session' | 'demo-session';
  company: FinancialCompanySummary;
  requestedBasis: AccountingBasis;
  activeBasis: AccountingBasis;
  availableBases: AccountingBasis[];
  basisNotice: string | null;
  benchmarks: ReportedValuationBenchmarks;
  fcfAnalysis: FreeCashFlowAnalysisSummary;
  defaultAssumptions: ValuationInputAssumptions;
  calculation: ValuationCalculationResult;
  savedModels: SavedValuationModelRecord[];
  fetchedAt: string;
}
