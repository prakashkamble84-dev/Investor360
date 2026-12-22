import type {
  AccountingBasis,
  DashboardDataMode,
  ExchangeCode,
  ExchangeScope,
  MarketCapCategory,
} from './market';

export type PriceDataTier = 'LIVE' | 'DELAYED' | 'HISTORICAL' | 'UNAVAILABLE';
export type FundamentalDataTier = 'TTM' | 'HISTORICAL' | 'UNAVAILABLE';
export type DataTierFilter = 'ALL' | 'LIVE' | 'DELAYED' | 'HISTORICAL';

export type ScreenerMetricKey =
  | 'marketCapCr'
  | 'peRatio'
  | 'pbRatio'
  | 'roePct'
  | 'rocePct'
  | 'debtToEquity'
  | 'revenueGrowthPct'
  | 'profitGrowthPct';

export type ScreenerOperator = 'gt' | 'gte' | 'lt' | 'lte' | 'between';

export type ScreenerSortField =
  | 'companyName'
  | 'marketCapCr'
  | 'lastPriceInr'
  | 'peRatio'
  | 'pbRatio'
  | 'roePct'
  | 'rocePct'
  | 'debtToEquity'
  | 'revenueGrowthPct'
  | 'profitGrowthPct'
  | 'marketDataUpdatedAt';

export type SortDirection = 'asc' | 'desc';

export interface CustomCriterion {
  id: string;
  metric: ScreenerMetricKey;
  operator: ScreenerOperator;
  value: number;
  valueTo?: number | null;
}

export interface ScreenerFilterState {
  search: string;
  exchangeScope: ExchangeScope;
  sector: string; // 'ALL' or exact sector name
  marketCapCategory: 'ALL' | MarketCapCategory;
  dataTier: DataTierFilter;
  marketCapMinCr: number | null;
  marketCapMaxCr: number | null;
  peMin: number | null;
  peMax: number | null;
  pbMin: number | null;
  pbMax: number | null;
  roeMinPct: number | null;
  roeMaxPct: number | null;
  roceMinPct: number | null;
  roceMaxPct: number | null;
  debtToEquityMin: number | null;
  debtToEquityMax: number | null;
  revenueGrowthMinPct: number | null;
  revenueGrowthMaxPct: number | null;
  profitGrowthMinPct: number | null;
  profitGrowthMaxPct: number | null;
  customCriteria: CustomCriterion[];
  sortBy: ScreenerSortField;
  sortDir: SortDirection;
}

export interface ScreenerStockRow {
  id: string;
  isin: string;
  nseSymbol: string | null;
  bseScripCode: string | null;
  primaryExchange: ExchangeCode;
  companyName: string;
  sector: string;
  industry: string;
  marketCapCategory: MarketCapCategory | null;
  // Market & valuation snapshot metrics (null when missing — never coerced to 0)
  lastPriceInr: number | null;
  marketCapCr: number | null;
  peRatio: number | null;
  pbRatio: number | null;
  // Fundamental & growth metrics (null when missing — never coerced to 0)
  roePct: number | null;
  rocePct: number | null;
  debtToEquity: number | null;
  revenueGrowthPct: number | null;
  profitGrowthPct: number | null;
  // Provenance & explicit separation of live / delayed / historical data
  priceDataTier: PriceDataTier;
  marketDataSource: string | null;
  marketDataUpdatedAt: string | null;
  fundamentalDataTier: FundamentalDataTier;
  fiscalYear: string | null;
  accountingBasis: AccountingBasis | null;
  fundamentalSource: string | null;
  fundamentalUpdatedAt: string | null;
  isDemo: boolean;
}

export interface ScreenerTierBreakdown {
  live: number;
  delayed: number;
  historical: number;
  unavailable: number;
}

export interface ScreenerRunResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  totalUniverseCount: number;
  matchedCount: number;
  availableSectors: string[];
  tierBreakdown: ScreenerTierBreakdown;
  rows: ScreenerStockRow[];
  appliedFilters: ScreenerFilterState;
  lastUpdatedAt: string | null;
  executedAt: string;
}

export interface SavedScreenRecord {
  id: string;
  name: string;
  description: string | null;
  exchangeScope: ExchangeScope;
  filterCriteria: ScreenerFilterState;
  storageMode: 'supabase' | 'workspace-session';
  createdAt: string;
  updatedAt: string;
}

export interface SaveScreenInput {
  name: string;
  description?: string | null;
  filterCriteria: ScreenerFilterState;
}
