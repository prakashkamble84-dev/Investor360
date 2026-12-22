import type { DashboardDataMode, ExchangeCode, ExchangeScope } from './market.ts';

export type MonitoringEventCategory =
  | 'QUARTERLY_ANNUAL_RESULTS'
  | 'SHAREHOLDING_PATTERN'
  | 'PROMOTER_PLEDGING'
  | 'INSIDER_TRANSACTION'
  | 'BULK_BLOCK_DEAL'
  | 'DIVIDEND'
  | 'SPLIT_BONUS'
  | 'MERGER_ACQUISITION'
  | 'FUNDRAISING_DEBT'
  | 'AUDITOR_GOVERNANCE'
  | 'LITIGATION_REGULATORY'
  | 'MANAGEMENT_CHANGE'
  | 'REGULATORY_FILING';

export type AlertImportance = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type MonitoringFeedStatus = 'OK' | 'DELAYED' | 'FAILED' | 'UNCONFIGURED';

export type MonitoringScopeFilter = 'ALL' | 'PORTFOLIO' | 'WATCHLIST' | 'UNREAD';

export interface MonitoringCategoryMetadata {
  key: MonitoringEventCategory;
  label: string;
  description: string;
}

export interface MonitoringCompanyOption {
  id: string;
  isin: string;
  nseSymbol: string | null;
  bseScripCode: string | null;
  primaryExchange: ExchangeCode;
  companyName: string;
  sector: string;
  isPortfolioHolding: boolean;
  isWatchlist: boolean;
  isDemo: boolean;
}

export interface CorporateAnnouncementRecord {
  id: string;
  companyId: string;
  companyName: string;
  tickerLabel: string;
  exchange: ExchangeCode;
  category: MonitoringEventCategory;
  importance: AlertImportance;
  headline: string;
  officialSummary: string;
  sourceName: string;
  publishedDate: string;
  publishedAt: string;
  filingUrl: string | null;
  dedupHash: string;
  isPortfolioHolding: boolean;
  isWatchlist: boolean;
  isRead: boolean;
  aiSummary: string | null;
  aiModel: string | null;
  aiGeneratedAt: string | null;
  isDemo: boolean;
}

export interface CorporateAlertPreferences {
  monitorPortfolioHoldings: boolean;
  monitorWatchlist: boolean;
  minImportance: AlertImportance;
  enabledCategories: MonitoringEventCategory[];
  notifyOnlyMaterialChanges: boolean;
  scanIntervalMinutes: number;
  updatedAt: string;
}

export interface MonitoringFeedRunSummary {
  id: string;
  feedName: string;
  exchange: ExchangeScope;
  status: MonitoringFeedStatus;
  checkedAt: string;
  newEventsCount: number;
  duplicatesSkipped: number;
  errorMessage: string | null;
}

export interface MonitoringWorkspaceSummary {
  totalAnnouncements: number;
  unreadCount: number;
  criticalOrHighUnreadCount: number;
  portfolioAlertsCount: number;
  watchlistAlertsCount: number;
  duplicatesPreventedTotal: number;
  lastScanAt: string | null;
}

export interface MonitoringWorkspaceResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  feedStatus: MonitoringFeedStatus;
  feedStatusNotice: string;
  companies: MonitoringCompanyOption[];
  announcements: CorporateAnnouncementRecord[];
  preferences: CorporateAlertPreferences;
  feedRuns: MonitoringFeedRunSummary[];
  summary: MonitoringWorkspaceSummary;
  fetchedAt: string;
}

export interface MonitoringScanResult {
  checkedAt: string;
  status: MonitoringFeedStatus;
  newEventsCount: number;
  duplicatesSkipped: number;
  message: string;
  workspace: MonitoringWorkspaceResponse;
}
