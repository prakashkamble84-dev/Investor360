import type {
  CorporateAnnouncementItem,
  DashboardOverviewResponse,
  ExchangeScope,
  MarketIndexSummary,
  RecentResearchItem,
  WatchlistEntry,
} from '../types/market.ts';

export const MAJOR_INDEX_PLACEHOLDERS: ReadonlyArray<MarketIndexSummary> = [
  {
    id: 'nifty-50',
    name: 'NIFTY 50',
    exchange: 'NSE',
    lastLevel: null,
    dailyChangePoints: null,
    dailyChangePct: null,
    feedStatus: 'unavailable',
  },
  {
    id: 'sensex',
    name: 'BSE SENSEX',
    exchange: 'BSE',
    lastLevel: null,
    dailyChangePoints: null,
    dailyChangePct: null,
    feedStatus: 'unavailable',
  },
  {
    id: 'nifty-bank',
    name: 'NIFTY BANK',
    exchange: 'NSE',
    lastLevel: null,
    dailyChangePoints: null,
    dailyChangePct: null,
    feedStatus: 'unavailable',
  },
  {
    id: 'nifty-midcap-150',
    name: 'NIFTY MIDCAP 150',
    exchange: 'NSE',
    lastLevel: null,
    dailyChangePoints: null,
    dailyChangePct: null,
    feedStatus: 'unavailable',
  },
  {
    id: 'bse-500',
    name: 'BSE 500',
    exchange: 'BSE',
    lastLevel: null,
    dailyChangePoints: null,
    dailyChangePct: null,
    feedStatus: 'unavailable',
  },
];

export function filterByExchangeScope<T extends { exchange: 'NSE' | 'BSE' }>(
  items: ReadonlyArray<T>,
  scope: ExchangeScope,
): T[] {
  if (scope === 'ALL') {
    return [...items];
  }
  return items.filter((item) => item.exchange === scope);
}

export function formatIndexLevel(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatSignedPoints(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return formatted;
}

/**
 * Explicit DEMO dataset used ONLY when the user selects DEMO Preview mode.
 * Never returned in live mode.
 */
export function buildDemoDashboardOverview(): DashboardOverviewResponse {
  const indices: MarketIndexSummary[] = [
    {
      id: 'nifty-50',
      name: 'NIFTY 50',
      exchange: 'NSE',
      lastLevel: 24188.65,
      dailyChangePoints: 142.3,
      dailyChangePct: 0.59,
      feedStatus: 'demo',
    },
    {
      id: 'sensex',
      name: 'BSE SENSEX',
      exchange: 'BSE',
      lastLevel: 79842.1,
      dailyChangePoints: 418.75,
      dailyChangePct: 0.53,
      feedStatus: 'demo',
    },
    {
      id: 'nifty-bank',
      name: 'NIFTY BANK',
      exchange: 'NSE',
      lastLevel: 51924.4,
      dailyChangePoints: -116.2,
      dailyChangePct: -0.22,
      feedStatus: 'demo',
    },
    {
      id: 'nifty-midcap-150',
      name: 'NIFTY MIDCAP 150',
      exchange: 'NSE',
      lastLevel: 20412.85,
      dailyChangePoints: 184.9,
      dailyChangePct: 0.91,
      feedStatus: 'demo',
    },
    {
      id: 'bse-500',
      name: 'BSE 500',
      exchange: 'BSE',
      lastLevel: 35614.2,
      dailyChangePoints: 208.15,
      dailyChangePct: 0.59,
      feedStatus: 'demo',
    },
  ];

  const watchlist: WatchlistEntry[] = [
    {
      id: 'demo-tcs',
      symbol: 'TCS',
      companyName: 'Tata Consultancy Services Ltd.',
      exchange: 'NSE',
      sector: 'Information Technology',
      lastPriceInr: 4128.5,
      dailyChangePct: 1.14,
      priceStatus: 'demo',
    },
    {
      id: 'demo-hdfcbank',
      symbol: 'HDFCBANK',
      companyName: 'HDFC Bank Ltd.',
      exchange: 'NSE',
      sector: 'Financial Services',
      lastPriceInr: 1742.2,
      dailyChangePct: -0.38,
      priceStatus: 'demo',
    },
    {
      id: 'demo-pidilite',
      symbol: 'PIDILITIND',
      companyName: 'Pidilite Industries Ltd.',
      exchange: 'NSE',
      sector: 'Specialty Chemicals',
      lastPriceInr: 3064.75,
      dailyChangePct: 0.72,
      priceStatus: 'demo',
    },
    {
      id: 'demo-bse-itc',
      symbol: '500875',
      companyName: 'ITC Ltd.',
      exchange: 'BSE',
      sector: 'Consumer Staples',
      lastPriceInr: 482.6,
      dailyChangePct: 0.45,
      priceStatus: 'demo',
    },
  ];

  const corporateAnnouncements: CorporateAnnouncementItem[] = [
    {
      id: 'demo-evt-1',
      companyName: 'Tata Consultancy Services Ltd.',
      symbol: 'TCS',
      exchange: 'NSE',
      eventType: 'DIVIDEND',
      headline: 'Board approves interim dividend declaration and record date schedule.',
      eventDate: '2026-11-22',
      materiality: 'HIGH',
    },
    {
      id: 'demo-evt-2',
      companyName: 'HDFC Bank Ltd.',
      symbol: 'HDFCBANK',
      exchange: 'NSE',
      eventType: 'CONCALL',
      headline: 'Transcript filed for Q2 FY27 institutional analyst conference call.',
      eventDate: '2026-11-19',
      materiality: 'NORMAL',
    },
    {
      id: 'demo-evt-3',
      companyName: 'ITC Ltd.',
      symbol: '500875',
      exchange: 'BSE',
      eventType: 'REGULATORY_FILING',
      headline: 'Capacity expansion update submitted under Regulation 30.',
      eventDate: '2026-11-16',
      materiality: 'NORMAL',
    },
  ];

  const recentlyResearched: RecentResearchItem[] = [
    {
      id: 'demo-res-1',
      companyId: 'demo-pidilite',
      symbol: 'PIDILITIND',
      companyName: 'Pidilite Industries Ltd.',
      exchange: 'NSE',
      noteTitle: 'Distribution moat & waterproofing adjacency reinvestment runway',
      convictionHorizonYears: 8,
      updatedAt: '2026-11-21',
    },
    {
      id: 'demo-res-2',
      companyId: 'demo-hdfcbank',
      symbol: 'HDFCBANK',
      companyName: 'HDFC Bank Ltd.',
      exchange: 'NSE',
      noteTitle: 'Post-merger deposit mobilization and credit-deposit ratio normalization',
      convictionHorizonYears: 7,
      updatedAt: '2026-11-18',
    },
    {
      id: 'demo-res-3',
      companyId: 'demo-bse-itc',
      symbol: '500875',
      companyName: 'ITC Ltd.',
      exchange: 'BSE',
      noteTitle: 'FMCG margin progression & post-demerger capital allocation review',
      convictionHorizonYears: 5,
      updatedAt: '2026-11-14',
    },
  ];

  return {
    mode: 'demo',
    databaseConnected: false,
    databaseNotice: 'DEMO mode active — displaying sample illustrative records only.',
    indices,
    watchlist,
    portfolioSummary: {
      holdingsCount: 12,
      sleevesCount: 2,
      totalInvestedCostInr: 1845000,
      lastUpdatedAt: '2026-11-22',
      mode: 'demo',
    },
    corporateAnnouncements,
    recentlyResearched,
    fetchedAt: new Date().toISOString(),
  };
}
