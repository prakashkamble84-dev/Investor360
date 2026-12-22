export type ExchangeCode = 'NSE' | 'BSE';

export type ExchangeScope = 'ALL' | ExchangeCode;

export type MarketCapCategory = 'Large Cap' | 'Mid Cap' | 'Small Cap' | 'Micro Cap';

export type AccountingBasis = 'CONSOLIDATED' | 'STANDALONE';

export type StatementPeriod = 'ANNUAL' | 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'TTM';

export type DashboardDataMode = 'live' | 'demo';

export interface EquityInstrument {
  id: string;
  isin: string;
  nseSymbol: string | null;
  bseScripCode: string | null;
  companyName: string;
  sector: string;
  industry: string;
  primaryExchange: ExchangeCode;
  marketCapCategory: MarketCapCategory | null;
  fiscalYearEndMonth: number;
  isTracked: boolean;
}

export interface MarketIndexSummary {
  id: string;
  name: string;
  exchange: ExchangeCode;
  lastLevel: number | null;
  dailyChangePoints: number | null;
  dailyChangePct: number | null;
  feedStatus: 'unavailable' | 'demo';
}

export interface WatchlistEntry {
  id: string;
  symbol: string;
  companyName: string;
  exchange: ExchangeCode;
  sector: string;
  lastPriceInr: number | null;
  dailyChangePct: number | null;
  priceStatus: 'live' | 'delayed' | 'historical' | 'unavailable' | 'demo';
  marketDataSource?: string | null;
  marketDataUpdatedAt?: string | null;
}

export interface PortfolioSummarySnapshot {
  holdingsCount: number;
  sleevesCount: number;
  totalInvestedCostInr: number | null;
  lastUpdatedAt: string | null;
  mode: DashboardDataMode;
}

export interface CorporateAnnouncementItem {
  id: string;
  companyName: string;
  symbol: string;
  exchange: ExchangeCode;
  eventType: string;
  headline: string;
  eventDate: string;
  materiality: 'HIGH' | 'NORMAL' | 'LOW';
}

export interface RecentResearchItem {
  id: string;
  companyId: string;
  symbol: string;
  companyName: string;
  exchange: ExchangeCode;
  noteTitle: string;
  convictionHorizonYears: number;
  updatedAt: string;
}

export interface DashboardOverviewResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  indices: MarketIndexSummary[];
  watchlist: WatchlistEntry[];
  portfolioSummary: PortfolioSummarySnapshot;
  corporateAnnouncements: CorporateAnnouncementItem[];
  recentlyResearched: RecentResearchItem[];
  fetchedAt: string;
}

export interface SystemHealthStatus {
  status: 'operational' | 'degraded';
  platform: string;
  accessModel: 'private-workspace';
  marketCoverage: ExchangeCode[];
  integrations: {
    geminiServerProxy: boolean;
    supabaseServer: boolean;
    supabaseClient: boolean;
    nseBseFeedConfigured?: boolean;
    authorizedInvestorConfigured?: boolean;
    sessionSecretConfigured?: boolean;
    appUrlValid?: boolean;
    whatsappConfigured?: boolean;
  };
  diagnostics?: {
    geminiMisconfiguredReason: string | null;
    authorizedInvestorEmailError: string | null;
    supabaseUrlValid: boolean;
    supabaseKeyError?: string | null;
    appUrlConfigured?: boolean;
    appUrlValid?: boolean;
    appUrlError?: string | null;
    sessionSecretConfigured?: boolean;
    sessionSecretError?: string | null;
    whatsappConfigured?: boolean;
    whatsappMissingVars?: string[];
  };
  scheduler?: {
    running: boolean;
    intervalMinutes: number;
    lastTickAt: string | null;
  };
  checkedAt: string;
}
