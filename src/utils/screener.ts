import type { ExchangeScope, MarketCapCategory } from '../types/market.ts';
import type {
  CustomCriterion,
  DataTierFilter,
  ScreenerFilterState,
  ScreenerMetricKey,
  ScreenerOperator,
  ScreenerRunResponse,
  ScreenerSortField,
  ScreenerStockRow,
  ScreenerTierBreakdown,
  SortDirection,
} from '../types/screener.ts';

export const MARKET_CAP_CATEGORIES: ReadonlyArray<MarketCapCategory> = [
  'Large Cap',
  'Mid Cap',
  'Small Cap',
  'Micro Cap',
];

export const DATA_TIER_FILTERS: ReadonlyArray<{ value: DataTierFilter; label: string }> = [
  { value: 'ALL', label: 'All Tiers' },
  { value: 'LIVE', label: 'Live Only' },
  { value: 'DELAYED', label: 'Delayed Only' },
  { value: 'HISTORICAL', label: 'Historical Only' },
];

export interface ScreenerMetricDefinition {
  key: ScreenerMetricKey;
  label: string;
  shortLabel: string;
  unit: string;
}

export const SCREENER_METRIC_DEFINITIONS: ReadonlyArray<ScreenerMetricDefinition> = [
  { key: 'marketCapCr', label: 'Market Cap (INR Cr)', shortLabel: 'Mkt Cap', unit: 'INR Cr' },
  { key: 'peRatio', label: 'P/E Ratio', shortLabel: 'P/E', unit: 'x' },
  { key: 'pbRatio', label: 'P/B Ratio', shortLabel: 'P/B', unit: 'x' },
  { key: 'roePct', label: 'Return on Equity (ROE %)', shortLabel: 'ROE', unit: '%' },
  { key: 'rocePct', label: 'Return on Capital Employed (ROCE %)', shortLabel: 'ROCE', unit: '%' },
  { key: 'debtToEquity', label: 'Debt / Equity', shortLabel: 'D/E', unit: 'x' },
  { key: 'revenueGrowthPct', label: 'Revenue Growth YoY (%)', shortLabel: 'Rev Growth', unit: '%' },
  { key: 'profitGrowthPct', label: 'Profit Growth YoY (%)', shortLabel: 'PAT Growth', unit: '%' },
];

export const SCREENER_OPERATORS: ReadonlyArray<{ value: ScreenerOperator; label: string }> = [
  { value: 'gte', label: '>=' },
  { value: 'gt', label: '>' },
  { value: 'lte', label: '<=' },
  { value: 'lt', label: '<' },
  { value: 'between', label: 'Between' },
];

const VALID_METRICS = new Set<ScreenerMetricKey>(
  SCREENER_METRIC_DEFINITIONS.map((m) => m.key),
);
const VALID_OPERATORS = new Set<ScreenerOperator>(['gt', 'gte', 'lt', 'lte', 'between']);
const VALID_EXCHANGES = new Set<ExchangeScope>(['ALL', 'NSE', 'BSE']);
const VALID_CAP_CATEGORIES = new Set<'ALL' | MarketCapCategory>([
  'ALL',
  'Large Cap',
  'Mid Cap',
  'Small Cap',
  'Micro Cap',
]);
const VALID_DATA_TIERS = new Set<DataTierFilter>(['ALL', 'LIVE', 'DELAYED', 'HISTORICAL']);
const VALID_SORT_FIELDS = new Set<ScreenerSortField>([
  'companyName',
  'marketCapCr',
  'lastPriceInr',
  'peRatio',
  'pbRatio',
  'roePct',
  'rocePct',
  'debtToEquity',
  'revenueGrowthPct',
  'profitGrowthPct',
  'marketDataUpdatedAt',
]);

export function createDefaultScreenerFilters(
  exchangeScope: ExchangeScope = 'ALL',
): ScreenerFilterState {
  return {
    search: '',
    exchangeScope,
    sector: 'ALL',
    marketCapCategory: 'ALL',
    dataTier: 'ALL',
    marketCapMinCr: null,
    marketCapMaxCr: null,
    peMin: null,
    peMax: null,
    pbMin: null,
    pbMax: null,
    roeMinPct: null,
    roeMaxPct: null,
    roceMinPct: null,
    roceMaxPct: null,
    debtToEquityMin: null,
    debtToEquityMax: null,
    revenueGrowthMinPct: null,
    revenueGrowthMaxPct: null,
    profitGrowthMinPct: null,
    profitGrowthMaxPct: null,
    customCriteria: [],
    sortBy: 'marketCapCr',
    sortDir: 'desc',
  };
}

function parseOptionalFiniteNumber(
  raw: unknown,
  fieldLabel: string,
  errors: string[],
): number | null {
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    errors.push(`${fieldLabel} must be a valid finite number.`);
    return null;
  }
  return raw;
}

function validateRangePair(
  minVal: number | null,
  maxVal: number | null,
  label: string,
  errors: string[],
): void {
  if (minVal !== null && maxVal !== null && minVal > maxVal) {
    errors.push(`${label} minimum (${minVal}) cannot exceed maximum (${maxVal}).`);
  }
}

export type ScreenerValidationResult =
  | { valid: true; query: ScreenerFilterState }
  | { valid: false; errors: string[] };

/**
 * Strictly validates and normalizes incoming screener filters on both server and client.
 */
export function validateScreenerQuery(raw: unknown): ScreenerValidationResult {
  if (raw !== undefined && raw !== null && (typeof raw !== 'object' || Array.isArray(raw))) {
    return { valid: false, errors: ['Screener query payload must be a JSON object.'] };
  }

  const input = (raw ?? {}) as Record<string, unknown>;
  const defaults = createDefaultScreenerFilters();
  const errors: string[] = [];

  const search =
    typeof input.search === 'string'
      ? input.search.trim()
      : input.search === undefined
        ? defaults.search
        : (errors.push('Search query must be a string.'), '');
  if (search.length > 80) {
    errors.push('Search query cannot exceed 80 characters.');
  }

  const exchangeScope =
    input.exchangeScope === undefined
      ? defaults.exchangeScope
      : VALID_EXCHANGES.has(input.exchangeScope as ExchangeScope)
        ? (input.exchangeScope as ExchangeScope)
        : (errors.push('Exchange scope must be ALL, NSE, or BSE.'), defaults.exchangeScope);

  const sector =
    input.sector === undefined
      ? defaults.sector
      : typeof input.sector === 'string' && input.sector.trim().length > 0 && input.sector.trim().length <= 80
        ? input.sector.trim()
        : (errors.push('Sector filter must be a non-empty string under 80 characters.'), defaults.sector);

  const marketCapCategory =
    input.marketCapCategory === undefined
      ? defaults.marketCapCategory
      : VALID_CAP_CATEGORIES.has(input.marketCapCategory as 'ALL' | MarketCapCategory)
        ? (input.marketCapCategory as 'ALL' | MarketCapCategory)
        : (errors.push('Invalid market cap category.'), defaults.marketCapCategory);

  const dataTier =
    input.dataTier === undefined
      ? defaults.dataTier
      : VALID_DATA_TIERS.has(input.dataTier as DataTierFilter)
        ? (input.dataTier as DataTierFilter)
        : (errors.push('Data tier filter must be ALL, LIVE, DELAYED, or HISTORICAL.'), defaults.dataTier);

  const marketCapMinCr = parseOptionalFiniteNumber(input.marketCapMinCr, 'Market Cap Min', errors);
  const marketCapMaxCr = parseOptionalFiniteNumber(input.marketCapMaxCr, 'Market Cap Max', errors);
  if (marketCapMinCr !== null && marketCapMinCr < 0) {
    errors.push('Market Cap Min cannot be negative.');
  }
  if (marketCapMaxCr !== null && marketCapMaxCr < 0) {
    errors.push('Market Cap Max cannot be negative.');
  }
  validateRangePair(marketCapMinCr, marketCapMaxCr, 'Market Cap', errors);

  const peMin = parseOptionalFiniteNumber(input.peMin, 'P/E Min', errors);
  const peMax = parseOptionalFiniteNumber(input.peMax, 'P/E Max', errors);
  validateRangePair(peMin, peMax, 'P/E', errors);

  const pbMin = parseOptionalFiniteNumber(input.pbMin, 'P/B Min', errors);
  const pbMax = parseOptionalFiniteNumber(input.pbMax, 'P/B Max', errors);
  validateRangePair(pbMin, pbMax, 'P/B', errors);

  const roeMinPct = parseOptionalFiniteNumber(input.roeMinPct, 'ROE Min', errors);
  const roeMaxPct = parseOptionalFiniteNumber(input.roeMaxPct, 'ROE Max', errors);
  validateRangePair(roeMinPct, roeMaxPct, 'ROE', errors);

  const roceMinPct = parseOptionalFiniteNumber(input.roceMinPct, 'ROCE Min', errors);
  const roceMaxPct = parseOptionalFiniteNumber(input.roceMaxPct, 'ROCE Max', errors);
  validateRangePair(roceMinPct, roceMaxPct, 'ROCE', errors);

  const debtToEquityMin = parseOptionalFiniteNumber(input.debtToEquityMin, 'Debt/Equity Min', errors);
  const debtToEquityMax = parseOptionalFiniteNumber(input.debtToEquityMax, 'Debt/Equity Max', errors);
  if (debtToEquityMin !== null && debtToEquityMin < 0) {
    errors.push('Debt/Equity Min cannot be negative.');
  }
  if (debtToEquityMax !== null && debtToEquityMax < 0) {
    errors.push('Debt/Equity Max cannot be negative.');
  }
  validateRangePair(debtToEquityMin, debtToEquityMax, 'Debt/Equity', errors);

  const revenueGrowthMinPct = parseOptionalFiniteNumber(
    input.revenueGrowthMinPct,
    'Revenue Growth Min',
    errors,
  );
  const revenueGrowthMaxPct = parseOptionalFiniteNumber(
    input.revenueGrowthMaxPct,
    'Revenue Growth Max',
    errors,
  );
  validateRangePair(revenueGrowthMinPct, revenueGrowthMaxPct, 'Revenue Growth', errors);

  const profitGrowthMinPct = parseOptionalFiniteNumber(
    input.profitGrowthMinPct,
    'Profit Growth Min',
    errors,
  );
  const profitGrowthMaxPct = parseOptionalFiniteNumber(
    input.profitGrowthMaxPct,
    'Profit Growth Max',
    errors,
  );
  validateRangePair(profitGrowthMinPct, profitGrowthMaxPct, 'Profit Growth', errors);

  const sortBy =
    input.sortBy === undefined
      ? defaults.sortBy
      : VALID_SORT_FIELDS.has(input.sortBy as ScreenerSortField)
        ? (input.sortBy as ScreenerSortField)
        : (errors.push('Unsupported sort field.'), defaults.sortBy);

  const sortDir: SortDirection =
    input.sortDir === undefined
      ? defaults.sortDir
      : input.sortDir === 'asc' || input.sortDir === 'desc'
        ? input.sortDir
        : (errors.push('Sort direction must be asc or desc.'), defaults.sortDir);

  const customCriteria: CustomCriterion[] = [];
  if (input.customCriteria !== undefined) {
    if (!Array.isArray(input.customCriteria)) {
      errors.push('Custom criteria must be an array.');
    } else if (input.customCriteria.length > 10) {
      errors.push('A maximum of 10 custom criteria rules is permitted per query.');
    } else {
      input.customCriteria.forEach((item, idx) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          errors.push(`Custom rule #${idx + 1} is malformed.`);
          return;
        }
        const rec = item as Record<string, unknown>;
        const metric = rec.metric as ScreenerMetricKey;
        const operator = rec.operator as ScreenerOperator;
        if (!VALID_METRICS.has(metric)) {
          errors.push(`Custom rule #${idx + 1} references an invalid metric.`);
          return;
        }
        if (!VALID_OPERATORS.has(operator)) {
          errors.push(`Custom rule #${idx + 1} uses an unsupported operator.`);
          return;
        }
        if (typeof rec.value !== 'number' || !Number.isFinite(rec.value)) {
          errors.push(`Custom rule #${idx + 1} threshold must be a finite number.`);
          return;
        }
        let valueTo: number | null = null;
        if (operator === 'between') {
          if (typeof rec.valueTo !== 'number' || !Number.isFinite(rec.valueTo)) {
            errors.push(`Custom rule #${idx + 1} requires an upper bound for "Between".`);
            return;
          }
          if (rec.value > rec.valueTo) {
            errors.push(
              `Custom rule #${idx + 1} lower bound (${rec.value}) cannot exceed upper bound (${rec.valueTo}).`,
            );
            return;
          }
          valueTo = rec.valueTo;
        }
        const id =
          typeof rec.id === 'string' && rec.id.trim().length > 0 && rec.id.length <= 64
            ? rec.id.trim()
            : `rule-${idx + 1}`;
        customCriteria.push({
          id,
          metric,
          operator,
          value: rec.value,
          valueTo,
        });
      });
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    query: {
      search,
      exchangeScope,
      sector,
      marketCapCategory,
      dataTier,
      marketCapMinCr,
      marketCapMaxCr,
      peMin,
      peMax,
      pbMin,
      pbMax,
      roeMinPct,
      roeMaxPct,
      roceMinPct,
      roceMaxPct,
      debtToEquityMin,
      debtToEquityMax,
      revenueGrowthMinPct,
      revenueGrowthMaxPct,
      profitGrowthMinPct,
      profitGrowthMaxPct,
      customCriteria,
      sortBy,
      sortDir,
    },
  };
}

/**
 * Computes Debt/Equity safely. Never treats missing inputs as zero.
 */
export function computeDebtToEquity(
  totalDebtCr: number | null | undefined,
  shareholdersEquityCr: number | null | undefined,
): number | null {
  if (
    totalDebtCr === null ||
    totalDebtCr === undefined ||
    shareholdersEquityCr === null ||
    shareholdersEquityCr === undefined ||
    !Number.isFinite(totalDebtCr) ||
    !Number.isFinite(shareholdersEquityCr) ||
    shareholdersEquityCr <= 0
  ) {
    return null;
  }
  return Number((totalDebtCr / shareholdersEquityCr).toFixed(2));
}

/**
 * Computes YoY growth percentage safely. Never treats missing inputs or zero base as valid.
 */
export function computeYoYGrowthPct(
  currentVal: number | null | undefined,
  priorVal: number | null | undefined,
): number | null {
  if (
    currentVal === null ||
    currentVal === undefined ||
    priorVal === null ||
    priorVal === undefined ||
    !Number.isFinite(currentVal) ||
    !Number.isFinite(priorVal) ||
    priorVal <= 0
  ) {
    return null;
  }
  return Number((((currentVal - priorVal) / priorVal) * 100).toFixed(2));
}

function matchesNumericBounds(
  metricValue: number | null,
  minVal: number | null,
  maxVal: number | null,
): boolean {
  if (minVal === null && maxVal === null) {
    return true;
  }
  // Missing financial metrics are NEVER treated as zero
  if (metricValue === null || !Number.isFinite(metricValue)) {
    return false;
  }
  if (minVal !== null && metricValue < minVal) {
    return false;
  }
  if (maxVal !== null && metricValue > maxVal) {
    return false;
  }
  return true;
}

function matchesCustomCriterion(row: ScreenerStockRow, criterion: CustomCriterion): boolean {
  const metricValue = row[criterion.metric];
  // Missing metrics never match custom numeric filters
  if (metricValue === null || !Number.isFinite(metricValue)) {
    return false;
  }
  switch (criterion.operator) {
    case 'gt':
      return metricValue > criterion.value;
    case 'gte':
      return metricValue >= criterion.value;
    case 'lt':
      return metricValue < criterion.value;
    case 'lte':
      return metricValue <= criterion.value;
    case 'between':
      return (
        criterion.valueTo !== null &&
        criterion.valueTo !== undefined &&
        metricValue >= criterion.value &&
        metricValue <= criterion.valueTo
      );
  }
}

export function matchesExchangeCoverage(
  row: Pick<ScreenerStockRow, 'primaryExchange' | 'nseSymbol' | 'bseScripCode'>,
  scope: ExchangeScope,
): boolean {
  if (scope === 'ALL') {
    return true;
  }
  if (scope === 'NSE') {
    return row.primaryExchange === 'NSE' || Boolean(row.nseSymbol);
  }
  return row.primaryExchange === 'BSE' || Boolean(row.bseScripCode);
}

export function filterScreenerStocks(
  rows: ReadonlyArray<ScreenerStockRow>,
  filters: ScreenerFilterState,
): ScreenerStockRow[] {
  const needle = filters.search.trim().toLowerCase();

  return rows.filter((row) => {
    if (!matchesExchangeCoverage(row, filters.exchangeScope)) {
      return false;
    }

    if (needle) {
      const haystacks = [
        row.companyName,
        row.nseSymbol ?? '',
        row.bseScripCode ?? '',
        row.isin,
        row.sector,
      ];
      const hit = haystacks.some((h) => h.toLowerCase().includes(needle));
      if (!hit) {
        return false;
      }
    }

    if (filters.sector !== 'ALL' && row.sector !== filters.sector) {
      return false;
    }

    if (
      filters.marketCapCategory !== 'ALL' &&
      row.marketCapCategory !== filters.marketCapCategory
    ) {
      return false;
    }

    if (filters.dataTier !== 'ALL' && row.priceDataTier !== filters.dataTier) {
      return false;
    }

    if (!matchesNumericBounds(row.marketCapCr, filters.marketCapMinCr, filters.marketCapMaxCr)) {
      return false;
    }
    if (!matchesNumericBounds(row.peRatio, filters.peMin, filters.peMax)) {
      return false;
    }
    if (!matchesNumericBounds(row.pbRatio, filters.pbMin, filters.pbMax)) {
      return false;
    }
    if (!matchesNumericBounds(row.roePct, filters.roeMinPct, filters.roeMaxPct)) {
      return false;
    }
    if (!matchesNumericBounds(row.rocePct, filters.roceMinPct, filters.roceMaxPct)) {
      return false;
    }
    if (!matchesNumericBounds(row.debtToEquity, filters.debtToEquityMin, filters.debtToEquityMax)) {
      return false;
    }
    if (
      !matchesNumericBounds(
        row.revenueGrowthPct,
        filters.revenueGrowthMinPct,
        filters.revenueGrowthMaxPct,
      )
    ) {
      return false;
    }
    if (
      !matchesNumericBounds(
        row.profitGrowthPct,
        filters.profitGrowthMinPct,
        filters.profitGrowthMaxPct,
      )
    ) {
      return false;
    }

    for (const rule of filters.customCriteria) {
      if (!matchesCustomCriterion(row, rule)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Sorts screener rows deterministically while always pushing missing (null) values to the bottom.
 */
export function sortScreenerStocks(
  rows: ReadonlyArray<ScreenerStockRow>,
  sortBy: ScreenerSortField,
  sortDir: SortDirection,
): ScreenerStockRow[] {
  const dirMultiplier = sortDir === 'asc' ? 1 : -1;

  return [...rows].sort((a, b) => {
    if (sortBy === 'companyName') {
      return a.companyName.localeCompare(b.companyName) * dirMultiplier;
    }

    if (sortBy === 'marketDataUpdatedAt') {
      const valA = a.marketDataUpdatedAt ?? a.fundamentalUpdatedAt;
      const valB = b.marketDataUpdatedAt ?? b.fundamentalUpdatedAt;
      if (valA === null && valB === null) return a.companyName.localeCompare(b.companyName);
      if (valA === null) return 1;
      if (valB === null) return -1;
      return valA.localeCompare(valB) * dirMultiplier;
    }

    const numA = a[sortBy];
    const numB = b[sortBy];
    const validA = numA !== null && Number.isFinite(numA);
    const validB = numB !== null && Number.isFinite(numB);

    if (!validA && !validB) {
      return a.companyName.localeCompare(b.companyName);
    }
    if (!validA) return 1;
    if (!validB) return -1;

    if (numA === numB) {
      return a.companyName.localeCompare(b.companyName);
    }
    return ((numA as number) - (numB as number)) * dirMultiplier;
  });
}

export function computeTierBreakdown(
  rows: ReadonlyArray<ScreenerStockRow>,
): ScreenerTierBreakdown {
  const breakdown: ScreenerTierBreakdown = {
    live: 0,
    delayed: 0,
    historical: 0,
    unavailable: 0,
  };
  for (const row of rows) {
    if (row.priceDataTier === 'LIVE') breakdown.live += 1;
    else if (row.priceDataTier === 'DELAYED') breakdown.delayed += 1;
    else if (row.priceDataTier === 'HISTORICAL') breakdown.historical += 1;
    else breakdown.unavailable += 1;
  }
  return breakdown;
}

export function formatRatioMultiple(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${value.toFixed(2)}x`;
}

export function formatMarketCapCrores(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value)} Cr`;
}

export function buildExchangeQuoteUrl(row: Pick<ScreenerStockRow, 'primaryExchange' | 'nseSymbol' | 'bseScripCode'>): string | null {
  if (row.primaryExchange === 'NSE' && row.nseSymbol && /^[A-Z0-9._-]+$/i.test(row.nseSymbol)) {
    return `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(row.nseSymbol.toUpperCase())}`;
  }
  if (row.bseScripCode && /^[0-9]{5,7}$/.test(row.bseScripCode)) {
    return `https://www.bseindia.com/stock-share-price/-/-/${encodeURIComponent(row.bseScripCode)}/`;
  }
  if (row.nseSymbol && /^[A-Z0-9._-]+$/i.test(row.nseSymbol)) {
    return `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(row.nseSymbol.toUpperCase())}`;
  }
  return null;
}

function escapeCsvCell(value: string | number | null | undefined, isNumeric = false): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (isNumeric) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return '';
    }
    return String(value);
  }
  let text = String(value);
  // Neutralize spreadsheet formula injection on text fields
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Generates RFC-4180 CSV with explicit provenance columns and formula-injection protection.
 * Missing metrics remain blank rather than coerced to zero.
 */
export function formatScreenerCsv(rows: ReadonlyArray<ScreenerStockRow>): string {
  const headers = [
    'Company Name',
    'ISIN',
    'NSE Symbol',
    'BSE Scrip Code',
    'Primary Exchange',
    'Sector',
    'Industry',
    'Market Cap Tier',
    'Price (INR)',
    'Market Cap (INR Cr)',
    'P/E',
    'P/B',
    'ROE (%)',
    'ROCE (%)',
    'Debt/Equity',
    'Revenue Growth YoY (%)',
    'Profit Growth YoY (%)',
    'Price Data Tier',
    'Market Data Source',
    'Market Data Updated At',
    'Fundamental Data Tier',
    'Fiscal Year',
    'Accounting Basis',
    'Fundamental Source',
    'Fundamental Updated At',
    'Dataset Mode',
  ];

  const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];

  for (const row of rows) {
    const cells = [
      escapeCsvCell(row.companyName),
      escapeCsvCell(row.isin),
      escapeCsvCell(row.nseSymbol),
      escapeCsvCell(row.bseScripCode),
      escapeCsvCell(row.primaryExchange),
      escapeCsvCell(row.sector),
      escapeCsvCell(row.industry),
      escapeCsvCell(row.marketCapCategory),
      escapeCsvCell(row.lastPriceInr, true),
      escapeCsvCell(row.marketCapCr, true),
      escapeCsvCell(row.peRatio, true),
      escapeCsvCell(row.pbRatio, true),
      escapeCsvCell(row.roePct, true),
      escapeCsvCell(row.rocePct, true),
      escapeCsvCell(row.debtToEquity, true),
      escapeCsvCell(row.revenueGrowthPct, true),
      escapeCsvCell(row.profitGrowthPct, true),
      escapeCsvCell(row.priceDataTier),
      escapeCsvCell(row.marketDataSource),
      escapeCsvCell(row.marketDataUpdatedAt),
      escapeCsvCell(row.fundamentalDataTier),
      escapeCsvCell(row.fiscalYear),
      escapeCsvCell(row.accountingBasis),
      escapeCsvCell(row.fundamentalSource),
      escapeCsvCell(row.fundamentalUpdatedAt),
      escapeCsvCell(row.isDemo ? 'DEMO' : 'LIVE'),
    ];
    lines.push(cells.join(','));
  }

  return lines.join('\r\n');
}

/**
 * Explicit DEMO dataset used ONLY when mode === 'demo'.
 * Intentionally mixes DELAYED, HISTORICAL, and UNAVAILABLE tiers and includes realistic
 * missing (null) metrics so non-zero-coercion and provenance UI can be verified.
 */
export function buildDemoScreenerUniverse(): ScreenerStockRow[] {
  return [
    {
      id: 'demo-tcs',
      isin: 'INE467B01029',
      nseSymbol: 'TCS',
      bseScripCode: '532540',
      primaryExchange: 'NSE',
      companyName: 'Tata Consultancy Services Ltd.',
      sector: 'Information Technology',
      industry: 'IT Consulting & Software',
      marketCapCategory: 'Large Cap',
      lastPriceInr: 4128.5,
      marketCapCr: 1493720,
      peRatio: 30.8,
      pbRatio: 14.9,
      roePct: 51.4,
      rocePct: 63.8,
      debtToEquity: 0.08,
      revenueGrowthPct: 6.4,
      profitGrowthPct: 9.1,
      priceDataTier: 'DELAYED',
      marketDataSource: 'DEMO NSE Delayed Feed (15m)',
      marketDataUpdatedAt: '2026-11-25T15:15:00+05:30',
      fundamentalDataTier: 'TTM',
      fiscalYear: 'FY2026',
      accountingBasis: 'CONSOLIDATED',
      fundamentalSource: 'DEMO Ind AS Filing',
      fundamentalUpdatedAt: '2026-10-18T18:30:00+05:30',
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
      industry: 'Private Sector Bank',
      marketCapCategory: 'Large Cap',
      lastPriceInr: 1742.2,
      marketCapCr: 1328400,
      peRatio: 19.6,
      pbRatio: 2.8,
      roePct: 16.4,
      rocePct: null, // Banks do not report standard non-financial ROCE
      debtToEquity: null, // Banking leverage not directly comparable via corporate D/E
      revenueGrowthPct: 14.2,
      profitGrowthPct: 12.8,
      priceDataTier: 'DELAYED',
      marketDataSource: 'DEMO NSE Delayed Feed (15m)',
      marketDataUpdatedAt: '2026-11-25T15:15:00+05:30',
      fundamentalDataTier: 'TTM',
      fiscalYear: 'FY2026',
      accountingBasis: 'CONSOLIDATED',
      fundamentalSource: 'DEMO Ind AS Filing',
      fundamentalUpdatedAt: '2026-10-22T17:45:00+05:30',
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
      industry: 'Adhesives & Sealants',
      marketCapCategory: 'Large Cap',
      lastPriceInr: 3064.75,
      marketCapCr: 155860,
      peRatio: 78.4,
      pbRatio: 17.6,
      roePct: 23.8,
      rocePct: 30.2,
      debtToEquity: 0.04,
      revenueGrowthPct: 8.7,
      profitGrowthPct: 18.4,
      priceDataTier: 'DELAYED',
      marketDataSource: 'DEMO NSE Delayed Feed (15m)',
      marketDataUpdatedAt: '2026-11-25T15:15:00+05:30',
      fundamentalDataTier: 'HISTORICAL',
      fiscalYear: 'FY2026',
      accountingBasis: 'CONSOLIDATED',
      fundamentalSource: 'DEMO Ind AS Annual Report',
      fundamentalUpdatedAt: '2026-08-14T12:00:00+05:30',
      isDemo: true,
    },
    {
      id: 'demo-itc',
      isin: 'INE154A01025',
      nseSymbol: 'ITC',
      bseScripCode: '500875',
      primaryExchange: 'BSE',
      companyName: 'ITC Ltd.',
      sector: 'Consumer Staples',
      industry: 'Diversified FMCG',
      marketCapCategory: 'Large Cap',
      lastPriceInr: 482.6,
      marketCapCr: 603210,
      peRatio: 28.9,
      pbRatio: 8.1,
      roePct: 28.4,
      rocePct: 36.7,
      debtToEquity: 0.01,
      revenueGrowthPct: 9.2,
      profitGrowthPct: 7.5,
      priceDataTier: 'DELAYED',
      marketDataSource: 'DEMO BSE Delayed Feed (15m)',
      marketDataUpdatedAt: '2026-11-25T15:14:00+05:30',
      fundamentalDataTier: 'TTM',
      fiscalYear: 'FY2026',
      accountingBasis: 'CONSOLIDATED',
      fundamentalSource: 'DEMO Ind AS Filing',
      fundamentalUpdatedAt: '2026-11-04T19:10:00+05:30',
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
      industry: 'Industrial Engines & Powergen',
      marketCapCategory: 'Mid Cap',
      lastPriceInr: 3425.0,
      marketCapCr: 94940,
      peRatio: 48.2,
      pbRatio: 14.1,
      roePct: 29.4,
      rocePct: 37.5,
      debtToEquity: 0.02,
      revenueGrowthPct: 19.6,
      profitGrowthPct: 24.3,
      priceDataTier: 'HISTORICAL',
      marketDataSource: 'DEMO NSE EOD Bhavcopy',
      marketDataUpdatedAt: '2026-11-24T18:00:00+05:30',
      fundamentalDataTier: 'HISTORICAL',
      fiscalYear: 'FY2026',
      accountingBasis: 'STANDALONE',
      fundamentalSource: 'DEMO Ind AS Filing',
      fundamentalUpdatedAt: '2026-11-07T16:20:00+05:30',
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
      industry: 'Digital Engineering Services',
      marketCapCategory: 'Mid Cap',
      lastPriceInr: 5640.0,
      marketCapCr: 87420,
      peRatio: 61.5,
      pbRatio: 15.8,
      roePct: 26.8,
      rocePct: 33.1,
      debtToEquity: 0.07,
      revenueGrowthPct: 18.9,
      profitGrowthPct: 23.4,
      priceDataTier: 'LIVE',
      marketDataSource: 'DEMO Simulated Live Quote',
      marketDataUpdatedAt: '2026-11-25T15:29:00+05:30',
      fundamentalDataTier: 'TTM',
      fiscalYear: 'FY2026',
      accountingBasis: 'CONSOLIDATED',
      fundamentalSource: 'DEMO Ind AS Filing',
      fundamentalUpdatedAt: '2026-10-24T17:15:00+05:30',
      isDemo: true,
    },
    {
      id: 'demo-alkem',
      isin: 'INE540L01014',
      nseSymbol: 'ALKEM',
      bseScripCode: '539523',
      primaryExchange: 'NSE',
      companyName: 'Alkem Laboratories Ltd.',
      sector: 'Healthcare & Pharma',
      industry: 'Pharmaceuticals',
      marketCapCategory: 'Mid Cap',
      lastPriceInr: 5412.3,
      marketCapCr: 64710,
      peRatio: 31.2,
      pbRatio: 5.9,
      roePct: 19.8,
      rocePct: 23.4,
      debtToEquity: 0.12,
      revenueGrowthPct: 10.5,
      profitGrowthPct: 16.9,
      priceDataTier: 'HISTORICAL',
      marketDataSource: 'DEMO NSE EOD Bhavcopy',
      marketDataUpdatedAt: '2026-11-24T18:00:00+05:30',
      fundamentalDataTier: 'HISTORICAL',
      fiscalYear: 'FY2026',
      accountingBasis: 'CONSOLIDATED',
      fundamentalSource: 'DEMO Ind AS Annual Report',
      fundamentalUpdatedAt: '2026-09-12T11:30:00+05:30',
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
      industry: 'Power T&D & Civil EPC',
      marketCapCategory: 'Mid Cap',
      lastPriceInr: 1218.4,
      marketCapCr: 19790,
      peRatio: 32.6,
      pbRatio: 3.7,
      roePct: 12.1,
      rocePct: 15.8,
      debtToEquity: 0.74,
      revenueGrowthPct: 15.1,
      profitGrowthPct: 19.7,
      priceDataTier: 'DELAYED',
      marketDataSource: 'DEMO BSE Delayed Feed (15m)',
      marketDataUpdatedAt: '2026-11-25T15:14:00+05:30',
      fundamentalDataTier: 'TTM',
      fiscalYear: 'FY2026',
      accountingBasis: 'CONSOLIDATED',
      fundamentalSource: 'DEMO Ind AS Filing',
      fundamentalUpdatedAt: '2026-11-02T14:50:00+05:30',
      isDemo: true,
    },
    {
      id: 'demo-kfin',
      isin: 'INE138Y01010',
      nseSymbol: 'KFINTECH',
      bseScripCode: null,
      primaryExchange: 'NSE',
      companyName: 'KFin Technologies Ltd.',
      sector: 'Financial Services',
      industry: 'Capital Market Infrastructure',
      marketCapCategory: 'Small Cap',
      lastPriceInr: 1094.0,
      marketCapCr: 18780,
      peRatio: 56.4,
      pbRatio: 15.2,
      roePct: 27.6,
      rocePct: 35.4,
      debtToEquity: 0.0,
      revenueGrowthPct: 24.8,
      profitGrowthPct: 31.2,
      priceDataTier: 'LIVE',
      marketDataSource: 'DEMO Simulated Live Quote',
      marketDataUpdatedAt: '2026-11-25T15:29:00+05:30',
      fundamentalDataTier: 'TTM',
      fiscalYear: 'FY2026',
      accountingBasis: 'CONSOLIDATED',
      fundamentalSource: 'DEMO Ind AS Filing',
      fundamentalUpdatedAt: '2026-10-29T18:05:00+05:30',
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
      industry: 'Aviation Software Platforms',
      marketCapCategory: 'Micro Cap',
      lastPriceInr: 1542.0,
      marketCapCr: 2302,
      peRatio: 18.7,
      pbRatio: 7.4,
      roePct: 40.2,
      rocePct: 52.1,
      debtToEquity: 0.02,
      revenueGrowthPct: 7.3,
      profitGrowthPct: 11.4,
      priceDataTier: 'HISTORICAL',
      marketDataSource: 'DEMO BSE EOD Bhavcopy',
      marketDataUpdatedAt: '2026-11-24T18:00:00+05:30',
      fundamentalDataTier: 'HISTORICAL',
      fiscalYear: 'FY2026',
      accountingBasis: 'CONSOLIDATED',
      fundamentalSource: 'DEMO Ind AS Annual Report',
      fundamentalUpdatedAt: '2026-08-29T16:00:00+05:30',
      isDemo: true,
    },
    {
      id: 'demo-neuland',
      isin: 'INE794A01010',
      nseSymbol: 'NEULANDLAB',
      bseScripCode: '524558',
      primaryExchange: 'NSE',
      companyName: 'Neuland Laboratories Ltd.',
      sector: 'Healthcare & Pharma',
      industry: 'API & Custom Synthesis (CDMO)',
      marketCapCategory: 'Small Cap',
      lastPriceInr: 13890.0,
      marketCapCr: 17820,
      peRatio: 54.1,
      pbRatio: 12.6,
      roePct: 24.1,
      rocePct: 29.8,
      debtToEquity: 0.09,
      revenueGrowthPct: 21.4,
      profitGrowthPct: 28.9,
      priceDataTier: 'DELAYED',
      marketDataSource: 'DEMO NSE Delayed Feed (15m)',
      marketDataUpdatedAt: '2026-11-25T15:15:00+05:30',
      fundamentalDataTier: 'TTM',
      fiscalYear: 'FY2026',
      accountingBasis: 'STANDALONE',
      fundamentalSource: 'DEMO Ind AS Filing',
      fundamentalUpdatedAt: '2026-11-08T17:30:00+05:30',
      isDemo: true,
    },
    {
      id: 'demo-missing-metrics',
      isin: 'INE000D01099',
      nseSymbol: null,
      bseScripCode: '543990',
      primaryExchange: 'BSE',
      companyName: 'Bharat Precision Forgings Ltd.',
      sector: 'Capital Goods',
      industry: 'Industrial Castings & Forgings',
      marketCapCategory: 'Micro Cap',
      lastPriceInr: null, // Intentionally unavailable to verify missing-data handling
      marketCapCr: null,
      peRatio: null,
      pbRatio: null,
      roePct: 16.2,
      rocePct: 21.5,
      debtToEquity: null, // Missing debt figure must NOT be treated as 0.00
      revenueGrowthPct: 13.8,
      profitGrowthPct: null,
      priceDataTier: 'UNAVAILABLE',
      marketDataSource: null,
      marketDataUpdatedAt: null,
      fundamentalDataTier: 'HISTORICAL',
      fiscalYear: 'FY2025',
      accountingBasis: 'STANDALONE',
      fundamentalSource: 'DEMO Ind AS Annual Report',
      fundamentalUpdatedAt: '2026-05-28T10:15:00+05:30',
      isDemo: true,
    },
  ];
}

export function runDemoScreenerQuery(filters: ScreenerFilterState): ScreenerRunResponse {
  const universe = buildDemoScreenerUniverse();
  const availableSectors = Array.from(new Set(universe.map((r) => r.sector))).sort();
  const filtered = filterScreenerStocks(universe, filters);
  const sorted = sortScreenerStocks(filtered, filters.sortBy, filters.sortDir);
  const tierBreakdown = computeTierBreakdown(sorted);

  const latestTimestamp =
    sorted
      .map((r) => r.marketDataUpdatedAt ?? r.fundamentalUpdatedAt)
      .filter((v): v is string => Boolean(v))
      .sort()
      .at(-1) ?? null;

  return {
    mode: 'demo',
    databaseConnected: false,
    databaseNotice: 'DEMO mode active — displaying illustrative NSE & BSE sample data only.',
    totalUniverseCount: universe.length,
    matchedCount: sorted.length,
    availableSectors,
    tierBreakdown,
    rows: sorted,
    appliedFilters: filters,
    lastUpdatedAt: latestTimestamp,
    executedAt: new Date().toISOString(),
  };
}
