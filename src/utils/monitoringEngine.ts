import crypto from 'node:crypto';
import type { ExchangeCode } from '../types/market.ts';
import type {
  AlertImportance,
  CorporateAlertPreferences,
  CorporateAnnouncementRecord,
  MonitoringCategoryMetadata,
  MonitoringCompanyOption,
  MonitoringEventCategory,
  MonitoringFeedRunSummary,
  MonitoringScopeFilter,
} from '../types/monitoring.ts';

export const MONITORING_CATEGORIES: ReadonlyArray<MonitoringCategoryMetadata> = [
  {
    key: 'QUARTERLY_ANNUAL_RESULTS',
    label: 'Quarterly & Annual Results',
    description: 'Ind AS quarterly financial results, audited annual numbers, and earnings releases.',
  },
  {
    key: 'SHAREHOLDING_PATTERN',
    label: 'Shareholding Pattern Changes',
    description: 'SEBI Reg 31 promoter, FII, DII, and public shareholding shifts.',
  },
  {
    key: 'PROMOTER_PLEDGING',
    label: 'Promoter Pledging',
    description: 'Creation, invocation, or release of promoter share encumbrances.',
  },
  {
    key: 'INSIDER_TRANSACTION',
    label: 'Insider Transactions',
    description: 'SEBI PIT Reg 7(2) promoter, KMP, and designated person trades.',
  },
  {
    key: 'BULK_BLOCK_DEAL',
    label: 'Bulk & Block Deals',
    description: 'Exchange-reported institutional bulk and block window transactions.',
  },
  {
    key: 'DIVIDEND',
    label: 'Dividend Announcements',
    description: 'Interim, final, and special dividend declarations with record dates.',
  },
  {
    key: 'SPLIT_BONUS',
    label: 'Splits & Bonus Issues',
    description: 'Sub-division of face value and bonus equity capitalization announcements.',
  },
  {
    key: 'MERGER_ACQUISITION',
    label: 'Mergers & Acquisitions',
    description: 'Schemes of arrangement, demergers, and strategic acquisitions under Reg 30.',
  },
  {
    key: 'FUNDRAISING_DEBT',
    label: 'Fundraising & Debt Issuance',
    description: 'QIPs, NCD issuances, preferential allotments, and credit rating changes.',
  },
  {
    key: 'AUDITOR_GOVERNANCE',
    label: 'Auditor & Governance',
    description: 'Statutory auditor resignations, qualifications, RPTs, and forensic reviews.',
  },
  {
    key: 'LITIGATION_REGULATORY',
    label: 'Litigation & Regulatory Actions',
    description: 'SEBI, CCI, GST/tax demands, and material court orders.',
  },
  {
    key: 'MANAGEMENT_CHANGE',
    label: 'Management Changes',
    description: 'CEO, CFO, MD, Independent Director, and Company Secretary transitions.',
  },
];

export const ALL_MONITORING_CATEGORY_KEYS: MonitoringEventCategory[] = MONITORING_CATEGORIES.map(
  (c) => c.key,
);

const IMPORTANCE_RANK: Record<AlertImportance, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export const DEFAULT_ALERT_PREFERENCES: CorporateAlertPreferences = {
  monitorPortfolioHoldings: true,
  monitorWatchlist: true,
  minImportance: 'LOW',
  enabledCategories: [...ALL_MONITORING_CATEGORY_KEYS],
  notifyOnlyMaterialChanges: true,
  scanIntervalMinutes: 60,
  updatedAt: '2026-11-26T00:00:00.000Z',
};

export function importanceRank(importance: AlertImportance): number {
  return IMPORTANCE_RANK[importance] ?? 1;
}

export function sanitizeExternalFilingUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1000) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function computeAnnouncementDedupHash(input: {
  companyId: string;
  exchange: ExchangeCode;
  category: MonitoringEventCategory;
  headline: string;
  publishedDate: string;
}): string {
  const normalized = [
    input.companyId.trim().toLowerCase(),
    input.exchange.trim().toUpperCase(),
    input.category.trim().toUpperCase(),
    input.publishedDate.trim().slice(0, 10),
    input.headline.trim().toLowerCase().replace(/\s+/g, ' '),
  ].join('|');
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 32);
}

export function classifyAnnouncementImportance(
  category: MonitoringEventCategory,
  headline: string,
  officialSummary: string = '',
): AlertImportance {
  const text = `${headline} ${officialSummary}`.toLowerCase();

  if (
    category === 'AUDITOR_GOVERNANCE' ||
    text.includes('auditor resign') ||
    text.includes('forensic') ||
    text.includes('sebi order') ||
    text.includes('invocation of pledge') ||
    text.includes('default')
  ) {
    return 'CRITICAL';
  }

  if (category === 'PROMOTER_PLEDGING') {
    if (text.includes('increase') || text.includes('created') || text.includes('invok')) {
      return 'CRITICAL';
    }
    return 'HIGH';
  }

  if (
    category === 'LITIGATION_REGULATORY' ||
    category === 'MERGER_ACQUISITION' ||
    category === 'MANAGEMENT_CHANGE'
  ) {
    if (
      text.includes('cfo resign') ||
      text.includes('ceo resign') ||
      text.includes('md resign') ||
      text.includes('penalty') ||
      text.includes('show cause')
    ) {
      return 'CRITICAL';
    }
    return 'HIGH';
  }

  if (
    category === 'QUARTERLY_ANNUAL_RESULTS' ||
    category === 'INSIDER_TRANSACTION' ||
    category === 'SPLIT_BONUS'
  ) {
    return 'HIGH';
  }

  if (
    category === 'BULK_BLOCK_DEAL' ||
    category === 'FUNDRAISING_DEBT' ||
    category === 'SHAREHOLDING_PATTERN' ||
    category === 'DIVIDEND'
  ) {
    if (text.includes('special dividend') || text.includes('downgrade') || text.includes('pledge')) {
      return 'HIGH';
    }
    return 'MEDIUM';
  }

  return 'LOW';
}

export function deduplicateAnnouncements(
  existing: ReadonlyArray<CorporateAnnouncementRecord>,
  incoming: ReadonlyArray<CorporateAnnouncementRecord>,
): {
  merged: CorporateAnnouncementRecord[];
  added: CorporateAnnouncementRecord[];
  duplicatesSkipped: number;
} {
  const seenHashes = new Set(existing.map((e) => e.dedupHash));
  const added: CorporateAnnouncementRecord[] = [];
  let duplicatesSkipped = 0;

  for (const item of incoming) {
    if (seenHashes.has(item.dedupHash)) {
      duplicatesSkipped += 1;
    } else {
      seenHashes.add(item.dedupHash);
      added.push(item);
    }
  }

  const merged = [...added, ...existing].sort((a, b) =>
    b.publishedAt.localeCompare(a.publishedAt),
  );

  return { merged, added, duplicatesSkipped };
}

export function filterAnnouncements(
  announcements: ReadonlyArray<CorporateAnnouncementRecord>,
  options: {
    scope: MonitoringScopeFilter;
    exchange: 'ALL' | 'NSE' | 'BSE';
    category: 'ALL' | MonitoringEventCategory;
    importance: 'ALL' | AlertImportance;
    companyId: string;
    search: string;
    preferences?: CorporateAlertPreferences;
    applyPreferenceFilter?: boolean;
  },
): CorporateAnnouncementRecord[] {
  const q = options.search.trim().toLowerCase();

  return announcements.filter((item) => {
    if (options.exchange !== 'ALL' && item.exchange !== options.exchange) {
      return false;
    }
    if (options.companyId !== 'ALL' && item.companyId !== options.companyId) {
      return false;
    }
    if (options.category !== 'ALL' && item.category !== options.category) {
      return false;
    }
    if (options.importance !== 'ALL' && item.importance !== options.importance) {
      return false;
    }
    if (options.scope === 'PORTFOLIO' && !item.isPortfolioHolding) {
      return false;
    }
    if (options.scope === 'WATCHLIST' && !item.isWatchlist) {
      return false;
    }
    if (options.scope === 'UNREAD' && item.isRead) {
      return false;
    }

    if (options.applyPreferenceFilter && options.preferences) {
      const prefs = options.preferences;
      if (
        importanceRank(item.importance) < importanceRank(prefs.minImportance)
      ) {
        return false;
      }
      if (
        prefs.enabledCategories.length > 0 &&
        !prefs.enabledCategories.includes(item.category)
      ) {
        return false;
      }
      if (prefs.notifyOnlyMaterialChanges && item.importance === 'LOW') {
        return false;
      }
      const hasCoverageScope = prefs.monitorPortfolioHoldings || prefs.monitorWatchlist;
      if (hasCoverageScope) {
        const matchesPortfolio = prefs.monitorPortfolioHoldings && item.isPortfolioHolding;
        const matchesWatchlist = prefs.monitorWatchlist && item.isWatchlist;
        // Only apply portfolio/watchlist filter when user explicitly restricts outside ALL view
        if (!matchesPortfolio && !matchesWatchlist && options.companyId === 'ALL') {
          return false;
        }
      }
    }

    if (q) {
      const haystack = [
        item.companyName,
        item.tickerLabel,
        item.headline,
        item.officialSummary,
        item.sourceName,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) {
        return false;
      }
    }

    return true;
  });
}

export function validateAlertPreferencesPayload(
  raw: unknown,
): { valid: true; value: Omit<CorporateAlertPreferences, 'updatedAt'> } | { valid: false; errors: string[] } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Preferences payload must be a JSON object.'] };
  }
  const body = raw as Record<string, unknown>;
  const errors: string[] = [];

  const monitorPortfolioHoldings =
    typeof body.monitorPortfolioHoldings === 'boolean'
      ? body.monitorPortfolioHoldings
      : true;
  const monitorWatchlist =
    typeof body.monitorWatchlist === 'boolean' ? body.monitorWatchlist : true;
  const notifyOnlyMaterialChanges =
    typeof body.notifyOnlyMaterialChanges === 'boolean'
      ? body.notifyOnlyMaterialChanges
      : true;

  const minImportance = body.minImportance;
  if (
    minImportance !== 'CRITICAL' &&
    minImportance !== 'HIGH' &&
    minImportance !== 'MEDIUM' &&
    minImportance !== 'LOW'
  ) {
    errors.push('minImportance must be CRITICAL, HIGH, MEDIUM, or LOW.');
  }

  const rawCategories = Array.isArray(body.enabledCategories) ? body.enabledCategories : [];
  const validCatSet = new Set<string>(ALL_MONITORING_CATEGORY_KEYS);
  const enabledCategories = rawCategories.filter(
    (c): c is MonitoringEventCategory => typeof c === 'string' && validCatSet.has(c),
  );
  if (enabledCategories.length === 0) {
    errors.push('Select at least one monitoring category.');
  }

  const scanInterval = Number(body.scanIntervalMinutes);
  if (!Number.isInteger(scanInterval) || scanInterval < 15 || scanInterval > 1440) {
    errors.push('Scan interval must be between 15 and 1440 minutes.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    value: {
      monitorPortfolioHoldings,
      monitorWatchlist,
      minImportance: minImportance as AlertImportance,
      enabledCategories: Array.from(new Set(enabledCategories)),
      notifyOnlyMaterialChanges,
      scanIntervalMinutes: scanInterval,
    },
  };
}

export function buildDemoMonitoringSeed(): {
  companies: MonitoringCompanyOption[];
  announcements: CorporateAnnouncementRecord[];
  feedRuns: MonitoringFeedRunSummary[];
  scanCandidateIncoming: CorporateAnnouncementRecord[];
} {
  const companies: MonitoringCompanyOption[] = [
    {
      id: 'demo-tcs',
      isin: 'INE467B01029',
      nseSymbol: 'TCS',
      bseScripCode: '532540',
      primaryExchange: 'NSE',
      companyName: 'Tata Consultancy Services Ltd.',
      sector: 'Information Technology',
      isPortfolioHolding: true,
      isWatchlist: true,
      isDemo: true,
    },
    {
      id: 'demo-kpil',
      isin: 'INE220B01022',
      nseSymbol: 'KPIL',
      bseScripCode: '522287',
      primaryExchange: 'BSE',
      companyName: 'Kalpataru Projects International Ltd.',
      sector: 'Infrastructure & EPC',
      isPortfolioHolding: true,
      isWatchlist: false,
      isDemo: true,
    },
    {
      id: 'demo-cummins',
      isin: 'INE298A01020',
      nseSymbol: 'CUMMINSIND',
      bseScripCode: '500480',
      primaryExchange: 'NSE',
      companyName: 'Cummins India Ltd.',
      sector: 'Capital Goods',
      isPortfolioHolding: true,
      isWatchlist: true,
      isDemo: true,
    },
    {
      id: 'demo-persistent',
      isin: 'INE262H01021',
      nseSymbol: 'PERSISTENT',
      bseScripCode: '533179',
      primaryExchange: 'NSE',
      companyName: 'Persistent Systems Ltd.',
      sector: 'Information Technology',
      isPortfolioHolding: true,
      isWatchlist: false,
      isDemo: true,
    },
    {
      id: 'demo-bse-accelya',
      isin: 'INE793A01012',
      nseSymbol: null,
      bseScripCode: '532268',
      primaryExchange: 'BSE',
      companyName: 'Accelya Solutions India Ltd.',
      sector: 'Information Technology',
      isPortfolioHolding: true,
      isWatchlist: true,
      isDemo: true,
    },
    {
      id: 'demo-hdfcbank',
      isin: 'INE040A01034',
      nseSymbol: 'HDFCBANK',
      bseScripCode: '500180',
      primaryExchange: 'NSE',
      companyName: 'HDFC Bank Ltd.',
      sector: 'Financial Services',
      isPortfolioHolding: false,
      isWatchlist: true,
      isDemo: true,
    },
    {
      id: 'demo-pidilite',
      isin: 'INE318A01026',
      nseSymbol: 'PIDILITIND',
      bseScripCode: '500331',
      primaryExchange: 'NSE',
      companyName: 'Pidilite Industries Ltd.',
      sector: 'Specialty Chemicals',
      isPortfolioHolding: false,
      isWatchlist: true,
      isDemo: true,
    },
    {
      id: 'demo-bse-itc',
      isin: 'INE154A01025',
      nseSymbol: 'ITC',
      bseScripCode: '500875',
      primaryExchange: 'BSE',
      companyName: 'ITC Ltd.',
      sector: 'Consumer Staples',
      isPortfolioHolding: false,
      isWatchlist: true,
      isDemo: true,
    },
  ];

  const companyMap = new Map(companies.map((c) => [c.id, c]));

  const makeAnnouncement = (
    id: string,
    companyId: string,
    exchange: ExchangeCode,
    category: MonitoringEventCategory,
    publishedDate: string,
    publishedAt: string,
    headline: string,
    officialSummary: string,
    sourceName: string,
    filingUrl: string,
    isRead = false,
    overrideImportance?: AlertImportance,
    aiSummary: string | null = null,
  ): CorporateAnnouncementRecord => {
    const comp = companyMap.get(companyId)!;
    const importance =
      overrideImportance ?? classifyAnnouncementImportance(category, headline, officialSummary);
    return {
      id,
      companyId,
      companyName: comp.companyName,
      tickerLabel: comp.nseSymbol ?? comp.bseScripCode ?? comp.id,
      exchange,
      category,
      importance,
      headline,
      officialSummary,
      sourceName,
      publishedDate,
      publishedAt,
      filingUrl: sanitizeExternalFilingUrl(filingUrl),
      dedupHash: computeAnnouncementDedupHash({
        companyId,
        exchange,
        category,
        headline,
        publishedDate,
      }),
      isPortfolioHolding: comp.isPortfolioHolding,
      isWatchlist: comp.isWatchlist,
      isRead,
      aiSummary,
      aiModel: aiSummary ? 'gemini-4-hydrogen' : null,
      aiGeneratedAt: aiSummary ? '2026-11-26T09:15:00.000Z' : null,
      isDemo: true,
    };
  };

  const announcements: CorporateAnnouncementRecord[] = [
    makeAnnouncement(
      'demo-mon-1',
      'demo-kpil',
      'BSE',
      'PROMOTER_PLEDGING',
      '2026-11-25',
      '2026-11-25T16:42:00.000Z',
      'SEBI SAST Reg 31(1) disclosure: Promoter encumbrance increased by 1.2% on working-capital facility renewal',
      'Kalpataru group promoter entities pledged an additional 18.4 lakh shares representing 1.2% of promoter holding as collateral top-up; total pledged share of promoter stake now stands at 24.8% (DEMO illustrative filing).',
      'BSE Corporate Announcements (SAST Reg 31)',
      'https://www.bseindia.com/corporates/ann.html',
      false,
      'CRITICAL',
      'AI Interpretation: Incremental promoter pledge creation raises margin-call sensitivity during market drawdowns; monitor alongside KPIL working-capital debt trends.',
    ),
    makeAnnouncement(
      'demo-mon-2',
      'demo-tcs',
      'NSE',
      'DIVIDEND',
      '2026-11-24',
      '2026-11-24T13:15:00.000Z',
      'Board approves Q2 interim dividend of INR 11 per equity share; record date fixed',
      'Board of Directors approved an interim dividend of INR 11.00 per Re 1 equity share with record date 2026-12-03 under SEBI LODR Reg 42 (DEMO illustrative filing).',
      'NSE Corporate Filings (LODR Reg 30/42)',
      'https://www.nseindia.com/companies-listing/corporate-filings-announcements',
      false,
      'MEDIUM',
    ),
    makeAnnouncement(
      'demo-mon-3',
      'demo-persistent',
      'NSE',
      'QUARTERLY_ANNUAL_RESULTS',
      '2026-11-22',
      '2026-11-22T14:05:00.000Z',
      'Audited Q2 FY27 consolidated financial results: Revenue +21.4% YoY, EBIT margin 14.9%',
      'Consolidated revenue reached INR 3,128 Cr with net profit of INR 382 Cr and net cash generation of INR 410 Cr; TCV bookings reported at $528M (DEMO illustrative filing).',
      'NSE Financial Results Filing (Reg 33)',
      'https://www.nseindia.com/companies-listing/corporate-filings-financial-results',
      false,
      'HIGH',
    ),
    makeAnnouncement(
      'demo-mon-4',
      'demo-cummins',
      'NSE',
      'MANAGEMENT_CHANGE',
      '2026-11-20',
      '2026-11-20T11:30:00.000Z',
      'Appointment of Chief Financial Officer approved by Audit Committee and Board under Reg 30',
      'Board approved transition of incoming CFO effective 2027-01-01 following internal succession from Cummins global finance leadership (DEMO illustrative filing).',
      'NSE Reg 30 Key Managerial Personnel Disclosure',
      'https://www.nseindia.com/companies-listing/corporate-filings-announcements',
      true,
      'HIGH',
    ),
    makeAnnouncement(
      'demo-mon-5',
      'demo-hdfcbank',
      'NSE',
      'SHAREHOLDING_PATTERN',
      '2026-11-18',
      '2026-11-18T17:10:00.000Z',
      'Reg 31 Shareholding Pattern: DII ownership rose +115 bps QoQ to 34.8%; FII holding at 47.2%',
      'Quarterly shareholding filing reflects domestic mutual fund accumulation of 1.15% with zero promoter entity (100% public institutionally held) (DEMO illustrative filing).',
      'NSE Shareholding Pattern Archive',
      'https://www.nseindia.com/companies-listing/corporate-filings-shareholding-pattern',
      false,
      'MEDIUM',
    ),
    makeAnnouncement(
      'demo-mon-6',
      'demo-bse-accelya',
      'BSE',
      'AUDITOR_GOVERNANCE',
      '2026-11-16',
      '2026-11-16T15:20:00.000Z',
      'Audit Committee review of related-party software R&D service agreement with parent entity',
      'Company filed half-yearly RPT disclosure under Reg 23(9) detailing INR 64 Cr arm’s-length offshore engineering billing with Accelya Group entities; statutory auditor report remains unmodified (DEMO illustrative filing).',
      'BSE Reg 23(9) RPT Disclosure',
      'https://www.bseindia.com/corporates/ann.html',
      false,
      'HIGH',
    ),
    makeAnnouncement(
      'demo-mon-7',
      'demo-pidilite',
      'NSE',
      'INSIDER_TRANSACTION',
      '2026-11-14',
      '2026-11-14T16:50:00.000Z',
      'SEBI PIT Reg 7(2): Promoter family trust acquired 42,000 equity shares via open market',
      'Disclosed Form C filing shows open-market purchase at average INR 3,048/share totaling INR 12.80 Cr by promoter group entity (DEMO illustrative filing).',
      'NSE Insider Trading Disclosures (PIT)',
      'https://www.nseindia.com/companies-listing/corporate-filings-insider-trading',
      false,
      'HIGH',
    ),
    makeAnnouncement(
      'demo-mon-8',
      'demo-bse-itc',
      'BSE',
      'MERGER_ACQUISITION',
      '2026-11-12',
      '2026-11-12T10:15:00.000Z',
      'NCLT sanctions ITC Hotels demerger scheme; allotment ratio 1:10 record date update',
      'Certified NCLT order received for demerger of hotels undertaking into ITC Hotels Ltd. with entitlement of 1 hotel share per 10 ITC shares held (DEMO illustrative filing).',
      'BSE Scheme of Arrangement Filing',
      'https://www.bseindia.com/corporates/ann.html',
      true,
      'HIGH',
    ),
    makeAnnouncement(
      'demo-mon-9',
      'demo-kpil',
      'BSE',
      'FUNDRAISING_DEBT',
      '2026-11-10',
      '2026-11-10T18:05:00.000Z',
      'Committee approves INR 600 Cr rated listed NCD issuance for working capital & debt refinancing',
      'Issue of 60,000 senior unsecured redeemable NCDs at 8.45% coupon on private placement basis listed on BSE Debt segment (DEMO illustrative filing).',
      'BSE Reg 30 Debt Issuance Filing',
      'https://www.bseindia.com/corporates/ann.html',
      false,
      'MEDIUM',
    ),
    makeAnnouncement(
      'demo-mon-10',
      'demo-hdfcbank',
      'NSE',
      'BULK_BLOCK_DEAL',
      '2026-11-08',
      '2026-11-08T17:45:00.000Z',
      'NSE Block Deal Window: Foreign institutional rebalancing trade of 0.42% equity',
      'Two sovereign and global index funds executed INR 5,480 Cr block window cross at INR 1,738.50/share (DEMO illustrative filing).',
      'NSE Bulk & Block Deal Tape',
      'https://www.nseindia.com/market-data/bulk-deals',
      true,
      'MEDIUM',
    ),
    makeAnnouncement(
      'demo-mon-11',
      'demo-kpil',
      'BSE',
      'LITIGATION_REGULATORY',
      '2026-11-05',
      '2026-11-05T12:40:00.000Z',
      'Reg 30 Schedule III notice: GST appellate demand order of INR 38.4 Cr; company to appeal',
      'Received order from state GST authority alleging input credit mismatch for FY20–21; management states no material operational impact and appellate stay petition is being filed (DEMO illustrative filing).',
      'BSE Reg 30 Litigation Disclosure',
      'https://www.bseindia.com/corporates/ann.html',
      false,
      'HIGH',
    ),
    makeAnnouncement(
      'demo-mon-12',
      'demo-persistent',
      'NSE',
      'SPLIT_BONUS',
      '2026-11-02',
      '2026-11-02T09:30:00.000Z',
      'Exchange circular confirms post-split ESOP adjustment & updated ISIN INE262H01021 compliance',
      'Clarification filing confirming post-2:1 stock split share count reconciliation across depositories NSDL/CDSL (DEMO illustrative filing).',
      'NSE Corporate Action Circular',
      'https://www.nseindia.com/companies-listing/corporate-filings-actions',
      true,
      'HIGH',
    ),
  ];

  // Candidate batch used when "Run Monitoring Scan" is clicked in DEMO mode:
  // Includes 1 duplicate (demo-mon-2) + 1 genuinely new announcement (on first scan) to prove deduplication!
  const scanCandidateIncoming: CorporateAnnouncementRecord[] = [
    announcements[1], // Exact duplicate of TCS interim dividend to exercise deduplication
    makeAnnouncement(
      'demo-mon-scan-new-1',
      'demo-tcs',
      'NSE',
      'QUARTERLY_ANNUAL_RESULTS',
      '2026-11-26',
      '2026-11-26T08:45:00.000Z',
      'Board meeting intimation: Q3 FY27 audited financial results scheduled for 2027-01-09',
      'Pursuant to SEBI LODR Reg 29, TCS notified exchanges that the Board will consider Q3 FY27 standalone & consolidated financial results and third interim dividend on 2027-01-09 (DEMO illustrative filing).',
      'NSE Board Meeting Intimation (Reg 29)',
      'https://www.nseindia.com/companies-listing/corporate-filings-announcements',
      false,
      'MEDIUM',
    ),
  ];

  const feedRuns: MonitoringFeedRunSummary[] = [
    {
      id: 'demo-run-1',
      feedName: 'DEMO NSE + BSE Disclosure Poller',
      exchange: 'ALL',
      status: 'OK',
      checkedAt: '2026-11-25T17:00:00.000Z',
      newEventsCount: 12,
      duplicatesSkipped: 3,
      errorMessage: null,
    },
  ];

  return {
    companies,
    announcements,
    feedRuns,
    scanCandidateIncoming,
  };
}
