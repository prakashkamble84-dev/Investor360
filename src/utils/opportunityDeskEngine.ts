import type {
  InvestmentHorizon,
  OpportunityCategory,
  OpportunityCategoryMeta,
  OpportunityCorporateActionFactor,
  OpportunityCriterionCheck,
  OpportunityDataWarning,
  OpportunityDiscoveryConfig,
  OpportunityPerformanceSnapshot,
  OpportunityPerformanceSummary,
  OpportunityRecord,
  OpportunityRiskLevel,
  OpportunityScoreSnapshot,
  OpportunityStatus,
  OpportunityValuationSnapshot,
} from '../types/opportunityDesk.ts';
import type { ExchangeCode } from '../types/market.ts';
import type { PriceDataTier } from '../types/screener.ts';

export const OPPORTUNITY_CATEGORIES: ReadonlyArray<OpportunityCategoryMeta> = [
  {
    id: 'SHORT_TERM',
    label: 'Short-Term Opportunities',
    shortLabel: 'Short-Term',
    defaultHorizon: '0_3_MONTHS',
    summary: 'Event-driven liquid equities with recent verified catalysts and fresh exchange disclosures.',
    beginnerNote: 'Shorter timelines carry higher volatility. Only consider ideas with verified catalyst disclosures.',
  },
  {
    id: 'SWING',
    label: 'Swing Opportunities',
    shortLabel: 'Swing',
    defaultHorizon: '3_12_MONTHS',
    summary: '3-to-12 month earnings momentum, valuation catch-up, or corporate-action setups.',
    beginnerNote: 'Relies on quarterly earnings trajectory and valuation discipline; intraday technical feeds are flagged when unavailable.',
  },
  {
    id: 'LONG_TERM_COMPOUNDERS',
    label: 'Long-Term Compounders',
    shortLabel: 'Compounders',
    defaultHorizon: '5_PLUS_YEARS',
    summary: 'High-ROCE, strong cash-conversion businesses with durable competitive moats and conservative debt.',
    beginnerNote: 'Designed for patient multi-year holding where business reinvestment drives returns.',
  },
  {
    id: 'MULTIBAGGER_WATCHLIST',
    label: 'Multibagger Watchlist',
    shortLabel: 'Multibagger',
    defaultHorizon: '5_PLUS_YEARS',
    summary: 'High-growth, scalable small/mid-cap candidates with strong unit economics and long runway.',
    beginnerNote: 'Higher upside potential comes with higher execution risk and drawdowns; size positions cautiously.',
  },
  {
    id: 'UNDERVALUED',
    label: 'Undervalued Stocks',
    shortLabel: 'Undervalued',
    defaultHorizon: '1_3_YEARS',
    summary: 'Companies trading meaningfully below conservative deterministic intrinsic value estimates.',
    beginnerNote: 'Margin of safety is only shown when verified price and sufficient financial statements exist.',
  },
  {
    id: 'DIVIDEND',
    label: 'Dividend Opportunities',
    shortLabel: 'Dividends',
    defaultHorizon: '3_5_YEARS',
    summary: 'Cash-generative businesses with verified exchange dividend disclosures and low leverage.',
    beginnerNote: 'Checks real recorded dividend announcements and balance-sheet safety without inventing dividend yields.',
  },
  {
    id: 'TURNAROUND',
    label: 'Turnaround Opportunities',
    shortLabel: 'Turnaround',
    defaultHorizon: '1_3_YEARS',
    summary: 'Battered or transitioning companies showing verifiable debt reduction, governance cleanup, or profit recovery.',
    beginnerNote: 'Turnarounds fail frequently. Review invalidation conditions and governance flags closely before approving.',
  },
];

export const HORIZON_LABELS: Record<InvestmentHorizon, string> = {
  '0_3_MONTHS': '0–3 Months',
  '3_12_MONTHS': '3–12 Months',
  '1_3_YEARS': '1–3 Years',
  '3_5_YEARS': '3–5 Years',
  '5_PLUS_YEARS': '5+ Years',
};

export const STATUS_LABELS: Record<OpportunityStatus, string> = {
  NEW: 'New (Unpublished)',
  ACTIVE: 'Active',
  UNDER_REVIEW: 'Under Review',
  DOWNGRADED: 'Downgraded',
  EXITED: 'Exited',
  THESIS_BROKEN: 'Thesis Broken',
};

export const RISK_LABELS: Record<OpportunityRiskLevel, string> = {
  LOW: 'Low Risk',
  MEDIUM: 'Medium Risk',
  HIGH: 'High Risk',
  VERY_HIGH: 'Very High Risk',
};

export const DEFAULT_DISCOVERY_CONFIG: OpportunityDiscoveryConfig = {
  exchangeScope: 'ALL',
  minMarketCapCr: 500,
  maxDebtToEquity: 1.5,
  minDataCoveragePct: 40,
  stalePriceAfterDays: 7,
  minMarginOfSafetyPct: 10,
  benchmarkSymbol: 'NIFTY 50',
  defaultHorizons: {
    SHORT_TERM: '0_3_MONTHS',
    SWING: '3_12_MONTHS',
    LONG_TERM_COMPOUNDERS: '5_PLUS_YEARS',
    MULTIBAGGER_WATCHLIST: '5_PLUS_YEARS',
    UNDERVALUED: '1_3_YEARS',
    DIVIDEND: '3_5_YEARS',
    TURNAROUND: '1_3_YEARS',
  },
};

export const ALLOWED_STATUS_TRANSITIONS: Record<OpportunityStatus, ReadonlyArray<OpportunityStatus>> = {
  NEW: ['ACTIVE', 'UNDER_REVIEW', 'DOWNGRADED', 'THESIS_BROKEN'],
  ACTIVE: ['UNDER_REVIEW', 'DOWNGRADED', 'EXITED', 'THESIS_BROKEN'],
  UNDER_REVIEW: ['ACTIVE', 'DOWNGRADED', 'EXITED', 'THESIS_BROKEN'],
  DOWNGRADED: ['ACTIVE', 'UNDER_REVIEW', 'EXITED', 'THESIS_BROKEN'],
  EXITED: ['UNDER_REVIEW'],
  THESIS_BROKEN: ['UNDER_REVIEW'],
};

export function getCategoryMeta(category: OpportunityCategory): OpportunityCategoryMeta {
  return OPPORTUNITY_CATEGORIES.find((c) => c.id === category) ?? OPPORTUNITY_CATEGORIES[0];
}

export function validateDiscoveryConfig(raw: unknown): {
  valid: true;
  config: OpportunityDiscoveryConfig;
} | {
  valid: false;
  errors: string[];
} {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Discovery configuration must be a JSON object.'] };
  }
  const body = raw as Record<string, unknown>;
  const exchangeScope =
    body.exchangeScope === 'NSE' || body.exchangeScope === 'BSE' || body.exchangeScope === 'ALL'
      ? body.exchangeScope
      : DEFAULT_DISCOVERY_CONFIG.exchangeScope;

  const num = (val: unknown, fallback: number, min: number, max: number, label: string): number => {
    if (val === undefined || val === null || val === '') return fallback;
    const parsed = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
      errors.push(`${label} must be a number between ${min} and ${max}.`);
      return fallback;
    }
    return parsed;
  };

  const minMarketCapCr = num(body.minMarketCapCr, DEFAULT_DISCOVERY_CONFIG.minMarketCapCr, 0, 5_000_000, 'Minimum market cap (Cr)');
  const maxDebtToEquity = num(body.maxDebtToEquity, DEFAULT_DISCOVERY_CONFIG.maxDebtToEquity, 0, 20, 'Maximum Debt-to-Equity');
  const minDataCoveragePct = num(body.minDataCoveragePct, DEFAULT_DISCOVERY_CONFIG.minDataCoveragePct, 0, 100, 'Minimum data coverage (%)');
  const stalePriceAfterDays = Math.round(num(body.stalePriceAfterDays, DEFAULT_DISCOVERY_CONFIG.stalePriceAfterDays, 1, 365, 'Stale price threshold (days)'));
  const minMarginOfSafetyPct = num(body.minMarginOfSafetyPct, DEFAULT_DISCOVERY_CONFIG.minMarginOfSafetyPct, -50, 90, 'Minimum margin of safety (%)');

  const benchmarkSymbol =
    typeof body.benchmarkSymbol === 'string' && body.benchmarkSymbol.trim().length > 0
      ? body.benchmarkSymbol.trim().slice(0, 32).toUpperCase()
      : DEFAULT_DISCOVERY_CONFIG.benchmarkSymbol;

  const validHorizons = new Set<InvestmentHorizon>([
    '0_3_MONTHS',
    '3_12_MONTHS',
    '1_3_YEARS',
    '3_5_YEARS',
    '5_PLUS_YEARS',
  ]);
  const defaultHorizons: Record<OpportunityCategory, InvestmentHorizon> = {
    ...DEFAULT_DISCOVERY_CONFIG.defaultHorizons,
  };
  if (body.defaultHorizons && typeof body.defaultHorizons === 'object' && !Array.isArray(body.defaultHorizons)) {
    const incoming = body.defaultHorizons as Record<string, unknown>;
    for (const cat of OPPORTUNITY_CATEGORIES) {
      const candidate = incoming[cat.id];
      if (typeof candidate === 'string' && validHorizons.has(candidate as InvestmentHorizon)) {
        defaultHorizons[cat.id] = candidate as InvestmentHorizon;
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    config: {
      exchangeScope,
      minMarketCapCr,
      maxDebtToEquity,
      minDataCoveragePct,
      stalePriceAfterDays,
      minMarginOfSafetyPct,
      benchmarkSymbol,
      defaultHorizons,
    },
  };
}

export interface OpportunityCandidateInput {
  companyId: string;
  isin: string;
  nseSymbol: string | null;
  bseScripCode: string | null;
  primaryExchange: ExchangeCode;
  companyName: string;
  sector: string;
  industry: string;
  marketCapCr: number | null;
  marketCapCategory: string | null;
  lastPriceInr: number | null;
  peRatio: number | null;
  pbRatio: number | null;
  roePct: number | null;
  rocePct: number | null;
  debtToEquity: number | null;
  revenueGrowthPct: number | null;
  profitGrowthPct: number | null;
  priceDataTier: PriceDataTier;
  marketDataSource: string | null;
  marketDataUpdatedAt: string | null;
  fundamentalSource: string | null;
  fundamentalUpdatedAt: string | null;
  fiscalYear: string | null;
  accountingBasis: 'CONSOLIDATED' | 'STANDALONE' | null;
  annualStatementsCount: number;
  hasPositiveFcf: boolean | null;
  fcfConversionPct: number | null;
  promoterPledgedPct: number | null;
  governanceRedFlags: string[];
  recentCatalystHeadlines: string[];
  hasVerifiedDividendEvent: boolean;
  hasRecentMaterialEvent: boolean;
  hasTurnaroundSignal: boolean;
  scores: OpportunityScoreSnapshot;
  valuation: OpportunityValuationSnapshot;
  corporateActions: OpportunityCorporateActionFactor[];
  isDemo: boolean;
}

export interface DiscoveredCandidateOutput {
  companyId: string;
  category: OpportunityCategory;
  horizon: InvestmentHorizon;
  riskLevel: OpportunityRiskLevel;
  riskReasons: string[];
  rankScore: number;
  thesisSummary: string;
  supportingEvidence: string[];
  growthTriggers: string[];
  keyRisks: string[];
  invalidationConditions: string[];
  criterionChecks: OpportunityCriterionCheck[];
  dataWarnings: OpportunityDataWarning[];
  missingFields: string[];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function daysOld(isoDate: string | null | undefined, nowMs: number): number | null {
  if (!isoDate) return null;
  const parsed = Date.parse(isoDate);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, Math.floor((nowMs - parsed) / (1000 * 60 * 60 * 24)));
}

function fmtPct(v: number | null): string {
  return v === null || !Number.isFinite(v) ? 'Unavailable' : `${v.toFixed(1)}%`;
}

function fmtNum(v: number | null, suffix = ''): string {
  return v === null || !Number.isFinite(v) ? 'Unavailable' : `${v.toFixed(2)}${suffix}`;
}

export function collectDataWarningsAndMissing(
  input: OpportunityCandidateInput,
  config: OpportunityDiscoveryConfig,
  category: OpportunityCategory,
  now: Date = new Date(),
): { warnings: OpportunityDataWarning[]; missingFields: string[] } {
  const warnings: OpportunityDataWarning[] = [];
  const missingFields: string[] = [];
  const nowMs = now.getTime();

  if (input.lastPriceInr === null || input.priceDataTier === 'UNAVAILABLE') {
    missingFields.push('Market Price');
    warnings.push({
      code: 'PRICE_UNAVAILABLE',
      severity: 'CRITICAL',
      title: 'Verified market price unavailable',
      detail: 'Price-dependent ratios, valuation upside, and return tracking cannot be computed until a verified NSE/BSE quote is ingested.',
    });
  } else {
    const age = daysOld(input.marketDataUpdatedAt, nowMs);
    if (input.priceDataTier !== 'LIVE' || (age !== null && age > config.stalePriceAfterDays)) {
      warnings.push({
        code: 'STALE_PRICE',
        severity: 'WARNING',
        title: `Price data is ${input.priceDataTier}${age !== null ? ` (${age}d old)` : ''}`,
        detail: `Configured freshness threshold is ${config.stalePriceAfterDays} days. Verify current exchange quote before approving.`,
      });
    }
  }

  if (input.marketCapCr === null) missingFields.push('Market Cap');
  if (input.rocePct === null) missingFields.push('ROCE');
  if (input.roePct === null) missingFields.push('ROE');
  if (input.debtToEquity === null) missingFields.push('Debt/Equity');
  if (input.revenueGrowthPct === null) missingFields.push('Revenue Growth');
  if (input.profitGrowthPct === null) missingFields.push('Profit Growth');
  if (input.peRatio === null) missingFields.push('P/E Ratio');
  if (input.valuation.intrinsicValueBaseInr === null) {
    missingFields.push('Intrinsic Valuation');
  }

  if (input.scores.dataCoveragePct !== null && input.scores.dataCoveragePct < config.minDataCoveragePct) {
    warnings.push({
      code: 'LOW_DATA_COVERAGE',
      severity: 'WARNING',
      title: `Limited fundamental coverage (${input.scores.dataCoveragePct.toFixed(0)}%)`,
      detail: `Below minimum discovery target of ${config.minDataCoveragePct}%. Missing metrics are never estimated or coerced to zero.`,
    });
  }

  if (input.annualStatementsCount < 5) {
    warnings.push({
      code: 'SHORT_HISTORY',
      severity: 'INFO',
      title: `Limited statement history (${input.annualStatementsCount} yrs)`,
      detail: 'Multi-year compounding consistency cannot be fully verified with fewer than 5 annual statements.',
    });
  }

  if (input.governanceRedFlags.length > 0) {
    warnings.push({
      code: 'GOVERNANCE_FLAG',
      severity: 'CRITICAL',
      title: `${input.governanceRedFlags.length} governance flag(s) recorded`,
      detail: input.governanceRedFlags.slice(0, 2).join('; '),
    });
  }

  if (input.promoterPledgedPct !== null && input.promoterPledgedPct > 15) {
    warnings.push({
      code: 'ELEVATED_PLEDGE',
      severity: 'WARNING',
      title: `Promoter pledge at ${input.promoterPledgedPct.toFixed(1)}%`,
      detail: 'High promoter share pledging raises forced-selling risk during market drawdowns.',
    });
  }

  if (category === 'SHORT_TERM' || category === 'SWING') {
    warnings.push({
      code: 'NO_INTRADAY_TECHNICALS',
      severity: 'INFO',
      title: 'Technical price-action feed not connected',
      detail: 'Short-term and swing discovery uses verified disclosures, liquidity proxy, and fundamentals only. RSI/moving averages are not fabricated.',
    });
  }

  if (input.isDemo) {
    warnings.push({
      code: 'DEMO_MODE',
      severity: 'INFO',
      title: 'DEMO sample dataset',
      detail: 'Showing illustrative sample figures strictly for workflow testing—never treat as live exchange quotes.',
    });
  }

  return { warnings, missingFields };
}

export function classifyOpportunityRisk(
  input: OpportunityCandidateInput,
  category: OpportunityCategory,
  missingFieldsCount: number,
): { riskLevel: OpportunityRiskLevel; riskReasons: string[] } {
  let points = 0;
  const reasons: string[] = [];

  if (category === 'TURNAROUND' || category === 'SHORT_TERM') {
    points += 2;
    reasons.push(`${getCategoryMeta(category).shortLabel} setups carry elevated timing/execution risk`);
  } else if (category === 'MULTIBAGGER_WATCHLIST' || category === 'SWING') {
    points += 1;
    reasons.push(`${getCategoryMeta(category).shortLabel} strategies experience higher drawdowns`);
  }

  if (input.debtToEquity !== null && input.debtToEquity > 1.5) {
    points += 2;
    reasons.push(`High leverage (D/E ${input.debtToEquity.toFixed(2)}x)`);
  } else if (input.debtToEquity !== null && input.debtToEquity > 0.75) {
    points += 1;
    reasons.push(`Moderate leverage (D/E ${input.debtToEquity.toFixed(2)}x)`);
  }

  if (input.governanceRedFlags.length > 0) {
    points += 2;
    reasons.push(`${input.governanceRedFlags.length} governance red flag(s)`);
  }

  if (input.promoterPledgedPct !== null && input.promoterPledgedPct > 20) {
    points += 2;
    reasons.push(`Elevated promoter pledge (${input.promoterPledgedPct.toFixed(1)}%)`);
  }

  if (input.marketCapCategory === 'Small Cap' || input.marketCapCategory === 'Micro Cap') {
    points += 1;
    reasons.push(`${input.marketCapCategory} liquidity and volatility profile`);
  }

  if (missingFieldsCount >= 4 || input.priceDataTier === 'UNAVAILABLE') {
    points += 1;
    reasons.push('Incomplete verified data reduces analytical conviction');
  }

  if (
    input.valuation.marginOfSafetyPct !== null &&
    input.valuation.marginOfSafetyPct < -15
  ) {
    points += 1;
    reasons.push(`Valuation stretched (${input.valuation.marginOfSafetyPct.toFixed(1)}% MoS)`);
  }

  let riskLevel: OpportunityRiskLevel = 'LOW';
  if (points >= 5) riskLevel = 'VERY_HIGH';
  else if (points >= 3) riskLevel = 'HIGH';
  else if (points >= 1) riskLevel = 'MEDIUM';

  if (reasons.length === 0) {
    reasons.push('Low leverage, strong financial coverage, and zero flagged governance issues');
  }

  return { riskLevel, riskReasons: reasons };
}

function evaluateCategoryChecks(
  input: OpportunityCandidateInput,
  category: OpportunityCategory,
  config: OpportunityDiscoveryConfig,
  nowMs: number,
): OpportunityCriterionCheck[] {
  const checks: OpportunityCriterionCheck[] = [];
  const priceAge = daysOld(input.marketDataUpdatedAt, nowMs);

  const checkNum = (
    key: string,
    label: string,
    value: number | null,
    display: string,
    thresholdLabel: string,
    predicate: (v: number) => boolean,
  ) => {
    checks.push({
      key,
      label,
      actualValue: display,
      thresholdLabel,
      outcome: value === null || !Number.isFinite(value) ? 'UNAVAILABLE' : predicate(value) ? 'PASS' : 'FAIL',
    });
  };

  // Universal liquidity baseline
  checkNum(
    'marketCap',
    'Market Cap (Liquidity)',
    input.marketCapCr,
    input.marketCapCr === null ? 'Unavailable' : `₹${Math.round(input.marketCapCr).toLocaleString('en-IN')} Cr`,
    `≥ ₹${config.minMarketCapCr.toLocaleString('en-IN')} Cr`,
    (v) => v >= config.minMarketCapCr,
  );

  switch (category) {
    case 'SHORT_TERM':
      checks.push({
        key: 'catalyst',
        label: 'Verified Recent Catalyst',
        actualValue: input.hasRecentMaterialEvent ? 'Material filing logged' : 'No recent filing',
        thresholdLabel: 'Recent NSE/BSE material event',
        outcome: input.hasRecentMaterialEvent ? 'PASS' : 'FAIL',
      });
      checks.push({
        key: 'priceFreshness',
        label: 'Price Freshness',
        actualValue:
          input.lastPriceInr === null
            ? 'Unavailable'
            : `${input.priceDataTier}${priceAge !== null ? ` (${priceAge}d)` : ''}`,
        thresholdLabel: `Verified quote ≤ ${config.stalePriceAfterDays}d`,
        outcome:
          input.lastPriceInr === null
            ? 'UNAVAILABLE'
            : priceAge !== null && priceAge <= config.stalePriceAfterDays
              ? 'PASS'
              : 'FAIL',
      });
      checkNum('profitGrowth', 'Profit Growth YoY', input.profitGrowthPct, fmtPct(input.profitGrowthPct), '≥ 8%', (v) => v >= 8);
      break;

    case 'SWING':
      checkNum('revenueGrowth', 'Revenue Growth YoY', input.revenueGrowthPct, fmtPct(input.revenueGrowthPct), '≥ 8%', (v) => v >= 8);
      checkNum('profitGrowth', 'Profit Growth YoY', input.profitGrowthPct, fmtPct(input.profitGrowthPct), '≥ 12%', (v) => v >= 12);
      checkNum('mos', 'Margin of Safety', input.valuation.marginOfSafetyPct, fmtPct(input.valuation.marginOfSafetyPct), '≥ 0%', (v) => v >= 0);
      break;

    case 'LONG_TERM_COMPOUNDERS':
      checkNum('roce', 'ROCE', input.rocePct, fmtPct(input.rocePct), '≥ 18%', (v) => v >= 18);
      checkNum('roe', 'ROE', input.roePct, fmtPct(input.roePct), '≥ 15%', (v) => v >= 15);
      checkNum('debtToEquity', 'Debt / Equity', input.debtToEquity, fmtNum(input.debtToEquity, 'x'), `≤ ${Math.min(0.6, config.maxDebtToEquity).toFixed(2)}x`, (v) => v <= Math.min(0.6, config.maxDebtToEquity));
      checkNum('businessQuality', 'Business Quality Score', input.scores.businessQualityScore, fmtNum(input.scores.businessQualityScore, '/100'), '≥ 65/100', (v) => v >= 65);
      break;

    case 'MULTIBAGGER_WATCHLIST':
      checkNum('revenueGrowth', 'Revenue Growth YoY', input.revenueGrowthPct, fmtPct(input.revenueGrowthPct), '≥ 15%', (v) => v >= 15);
      checkNum('profitGrowth', 'Profit Growth YoY', input.profitGrowthPct, fmtPct(input.profitGrowthPct), '≥ 18%', (v) => v >= 18);
      checkNum('roce', 'ROCE', input.rocePct, fmtPct(input.rocePct), '≥ 15%', (v) => v >= 15);
      checks.push({
        key: 'fcf',
        label: 'Free Cash Flow Status',
        actualValue: input.hasPositiveFcf === null ? 'Unavailable' : input.hasPositiveFcf ? 'Positive FCF' : 'Negative FCF',
        thresholdLabel: 'Positive FCF preferred',
        outcome: input.hasPositiveFcf === null ? 'UNAVAILABLE' : input.hasPositiveFcf ? 'PASS' : 'FAIL',
      });
      break;

    case 'UNDERVALUED':
      checkNum(
        'mos',
        'Margin of Safety',
        input.valuation.marginOfSafetyPct,
        fmtPct(input.valuation.marginOfSafetyPct),
        `≥ ${config.minMarginOfSafetyPct.toFixed(0)}%`,
        (v) => v >= config.minMarginOfSafetyPct,
      );
      checkNum('valuationScore', 'Valuation Score', input.scores.valuationAttractivenessScore, fmtNum(input.scores.valuationAttractivenessScore, '/100'), '≥ 60/100', (v) => v >= 60);
      checkNum('debtToEquity', 'Debt / Equity', input.debtToEquity, fmtNum(input.debtToEquity, 'x'), `≤ ${config.maxDebtToEquity.toFixed(2)}x`, (v) => v <= config.maxDebtToEquity);
      break;

    case 'DIVIDEND':
      checks.push({
        key: 'dividendEvent',
        label: 'Verified Dividend Disclosure',
        actualValue: input.hasVerifiedDividendEvent ? 'Exchange disclosure found' : 'No dividend filing found',
        thresholdLabel: 'Verified NSE/BSE dividend record',
        outcome: input.hasVerifiedDividendEvent ? 'PASS' : 'FAIL',
      });
      checks.push({
        key: 'fcf',
        label: 'Cash Flow Backing',
        actualValue: input.hasPositiveFcf === null ? 'Unavailable' : input.hasPositiveFcf ? 'Positive FCF' : 'Negative FCF',
        thresholdLabel: 'Positive FCF',
        outcome: input.hasPositiveFcf === null ? 'UNAVAILABLE' : input.hasPositiveFcf ? 'PASS' : 'FAIL',
      });
      checkNum('debtToEquity', 'Debt / Equity', input.debtToEquity, fmtNum(input.debtToEquity, 'x'), '≤ 0.80x', (v) => v <= 0.8);
      break;

    case 'TURNAROUND':
      checks.push({
        key: 'turnaroundSignal',
        label: 'Recovery / Transition Signal',
        actualValue: input.hasTurnaroundSignal ? 'Recovery or cleanup detected' : 'No clear recovery signal',
        thresholdLabel: 'Improving profit, deleveraging, or governance action',
        outcome: input.hasTurnaroundSignal ? 'PASS' : 'FAIL',
      });
      checkNum('debtToEquity', 'Debt / Equity', input.debtToEquity, fmtNum(input.debtToEquity, 'x'), `≤ ${Math.max(2.0, config.maxDebtToEquity).toFixed(2)}x`, (v) => v <= Math.max(2.0, config.maxDebtToEquity));
      checkNum('financialStrength', 'Financial Strength Score', input.scores.financialStrengthScore, fmtNum(input.scores.financialStrengthScore, '/100'), '≥ 40/100', (v) => v >= 40);
      break;
  }

  return checks;
}

export function computeCandidateRankScore(
  input: OpportunityCandidateInput,
  checks: OpportunityCriterionCheck[],
  warnings: OpportunityDataWarning[],
): number {
  const passCount = checks.filter((c) => c.outcome === 'PASS').length;
  const checkRatio = checks.length > 0 ? passCount / checks.length : 0;

  // Transparent deterministic composite (0–100 scale)
  const criteriaComponent = checkRatio * 40;
  const compositeComponent = ((input.scores.compositeScore ?? 35) / 100) * 35;

  let mosBonus = 0;
  if (input.valuation.marginOfSafetyPct !== null && Number.isFinite(input.valuation.marginOfSafetyPct)) {
    const clampedMos = Math.max(-20, Math.min(40, input.valuation.marginOfSafetyPct));
    mosBonus = ((clampedMos + 20) / 60) * 15;
  }

  const coverageBonus = ((input.scores.dataCoveragePct ?? 30) / 100) * 10;

  const warningPenalty = warnings.reduce((acc, w) => {
    if (w.severity === 'CRITICAL') return acc + 12;
    if (w.severity === 'WARNING') return acc + 4;
    return acc;
  }, 0);

  return round2(Math.max(0, Math.min(100, criteriaComponent + compositeComponent + mosBonus + coverageBonus - warningPenalty)));
}

function buildResearchNarrative(
  input: OpportunityCandidateInput,
  category: OpportunityCategory,
  checks: OpportunityCriterionCheck[],
): {
  thesisSummary: string;
  supportingEvidence: string[];
  growthTriggers: string[];
  keyRisks: string[];
  invalidationConditions: string[];
} {
  const meta = getCategoryMeta(category);
  const passed = checks.filter((c) => c.outcome === 'PASS');
  const ticker = input.nseSymbol ?? input.bseScripCode ?? input.isin;

  const thesisSummary = `${input.companyName} (${ticker}) qualified for review under ${meta.label} with ${passed.length}/${checks.length} deterministic checks passed${
    input.scores.compositeScore !== null ? ` and a ${input.scores.compositeScore.toFixed(1)}/100 composite score` : ''
  }. Remains unpublished until workspace owner review.`;

  const supportingEvidence: string[] = [];
  if (input.rocePct !== null) supportingEvidence.push(`ROCE at ${input.rocePct.toFixed(1)}% (${input.fiscalYear ?? 'latest stored FY'})`);
  if (input.roePct !== null) supportingEvidence.push(`ROE at ${input.roePct.toFixed(1)}%`);
  if (input.debtToEquity !== null) supportingEvidence.push(`Debt-to-Equity of ${input.debtToEquity.toFixed(2)}x`);
  if (input.valuation.marginOfSafetyPct !== null) {
    supportingEvidence.push(
      `Intrinsic value margin of safety: ${input.valuation.marginOfSafetyPct.toFixed(1)}% (${input.valuation.methodology ?? 'DCF'})`,
    );
  }
  if (input.hasVerifiedDividendEvent) {
    supportingEvidence.push('Verified dividend disclosure recorded in Corporate Monitoring');
  }
  if (input.recentCatalystHeadlines.length > 0) {
    supportingEvidence.push(`Recent filing: ${input.recentCatalystHeadlines[0]}`);
  }
  if (supportingEvidence.length === 0) {
    supportingEvidence.push('Insufficient verified evidence ingested — complete company dossier before approving.');
  }

  const growthTriggers: string[] = [];
  if (input.revenueGrowthPct !== null && input.revenueGrowthPct > 0) {
    growthTriggers.push(`Sustaining YoY revenue growth above ${Math.max(5, Math.floor(input.revenueGrowthPct * 0.8))}%`);
  }
  if (input.profitGrowthPct !== null && input.profitGrowthPct > 0) {
    growthTriggers.push(`Earnings expansion maintaining ${input.profitGrowthPct.toFixed(1)}% YoY trajectory`);
  }
  if (input.valuation.marginOfSafetyPct !== null && input.valuation.marginOfSafetyPct > 5) {
    growthTriggers.push('Market price converging toward deterministic base intrinsic value');
  }
  if (input.recentCatalystHeadlines.length > 0) {
    growthTriggers.push('Execution against recently announced exchange disclosures');
  }
  if (growthTriggers.length === 0) {
    growthTriggers.push('Verify upcoming quarterly results and management commentary');
  }

  const keyRisks: string[] = [...input.governanceRedFlags];
  if (input.debtToEquity !== null && input.debtToEquity > 1.0) {
    keyRisks.push(`Leverage risk with Debt-to-Equity at ${input.debtToEquity.toFixed(2)}x`);
  }
  if (input.promoterPledgedPct !== null && input.promoterPledgedPct > 10) {
    keyRisks.push(`Promoter pledging at ${input.promoterPledgedPct.toFixed(1)}%`);
  }
  if (input.lastPriceInr === null || input.priceDataTier !== 'LIVE') {
    keyRisks.push(`Market price is ${input.priceDataTier}; verify live exchange quote prior to execution`);
  }
  if (keyRisks.length === 0) {
    keyRisks.push('Valuation compression or sector-wide earnings slowdown risk');
  }

  const invalidationConditions: string[] = [
    'ROCE falls materially below cost of capital for two consecutive annual periods',
    'Unexplained auditor resignation, qualified opinion, or material related-party concern',
  ];
  if (input.debtToEquity !== null && input.debtToEquity <= 0.8) {
    invalidationConditions.push('Debt-to-Equity expands sustainably above 1.2x without commensurate cash flow');
  } else {
    invalidationConditions.push('Failure to reduce leverage or stabilize operating cash conversion over next 4 quarters');
  }
  if (category === 'DIVIDEND') {
    invalidationConditions.push('Dividend cut or payout exceeding free cash flow across two consecutive years');
  }

  return {
    thesisSummary,
    supportingEvidence,
    growthTriggers,
    keyRisks,
    invalidationConditions,
  };
}

/**
 * Discovers and deterministically ranks NSE/BSE opportunity candidates across all 7 categories.
 * Never fabricates missing financial/price figures; always surfaces missingFields and stale warnings.
 */
export function discoverAndRankOpportunities(
  inputs: ReadonlyArray<OpportunityCandidateInput>,
  config: OpportunityDiscoveryConfig = DEFAULT_DISCOVERY_CONFIG,
  now: Date = new Date(),
): DiscoveredCandidateOutput[] {
  const nowMs = now.getTime();
  const discovered: DiscoveredCandidateOutput[] = [];

  for (const input of inputs) {
    // Respect configured exchange scope
    if (config.exchangeScope === 'NSE' && !input.nseSymbol) continue;
    if (config.exchangeScope === 'BSE' && !input.bseScripCode) continue;

    for (const categoryMeta of OPPORTUNITY_CATEGORIES) {
      const category = categoryMeta.id;
      const checks = evaluateCategoryChecks(input, category, config, nowMs);
      const passedCount = checks.filter((c) => c.outcome === 'PASS').length;
      const unavailableCount = checks.filter((c) => c.outcome === 'UNAVAILABLE').length;
      const failedCount = checks.filter((c) => c.outcome === 'FAIL').length;

      // Require majority of available checks to pass and at least 2 real PASS checks
      // so missing data NEVER fakes qualification.
      const requiredPasses = Math.min(2, Math.max(1, checks.length - unavailableCount));
      const passesQualification =
        passedCount >= requiredPasses &&
        passedCount >= failedCount &&
        (category !== 'DIVIDEND' || checks.find((c) => c.key === 'dividendEvent')?.outcome === 'PASS') &&
        (category !== 'SHORT_TERM' || checks.find((c) => c.key === 'catalyst')?.outcome === 'PASS') &&
        (category !== 'TURNAROUND' || checks.find((c) => c.key === 'turnaroundSignal')?.outcome === 'PASS');

      if (!passesQualification) continue;

      const { warnings, missingFields } = collectDataWarningsAndMissing(input, config, category, now);
      const { riskLevel, riskReasons } = classifyOpportunityRisk(input, category, missingFields.length);
      const rankScore = computeCandidateRankScore(input, checks, warnings);
      const narrative = buildResearchNarrative(input, category, checks);

      discovered.push({
        companyId: input.companyId,
        category,
        horizon: config.defaultHorizons[category] ?? categoryMeta.defaultHorizon,
        riskLevel,
        riskReasons,
        rankScore,
        ...narrative,
        criterionChecks: checks,
        dataWarnings: warnings,
        missingFields,
      });
    }
  }

  return discovered.sort((a, b) => {
    if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
    if (a.category !== b.category) return a.category.localeCompare(b.category);
    return a.companyId.localeCompare(b.companyId);
  });
}

export function validateOpportunityTransition(
  fromStatus: OpportunityStatus,
  toStatus: OpportunityStatus,
  rationale: string,
): { valid: true } | { valid: false; error: string } {
  if (!rationale || rationale.trim().length < 5) {
    return {
      valid: false,
      error: 'A concise research rationale (at least 5 characters) is required for every status transition.',
    };
  }
  if (fromStatus === toStatus) {
    return {
      valid: false,
      error: `Opportunity is already in ${STATUS_LABELS[toStatus]} status.`,
    };
  }
  const allowed = ALLOWED_STATUS_TRANSITIONS[fromStatus];
  if (!allowed.includes(toStatus)) {
    return {
      valid: false,
      error: `Transition from ${STATUS_LABELS[fromStatus]} to ${STATUS_LABELS[toStatus]} is not permitted.`,
    };
  }
  return { valid: true };
}

/**
 * Adjusts historical entry price for recorded splits/bonuses occurring on or after publication.
 * Example: 2:1 split divides entry price by 2; 1:1 bonus (2 total shares per 1 held) divides by 2.
 */
export function adjustEntryPriceForCorporateActions(
  entryPriceInr: number,
  publishedAtIso: string | null,
  actions: ReadonlyArray<OpportunityCorporateActionFactor>,
): { adjustedEntryPriceInr: number; applied: OpportunityCorporateActionFactor[] } {
  if (!Number.isFinite(entryPriceInr) || entryPriceInr <= 0) {
    return { adjustedEntryPriceInr: entryPriceInr, applied: [] };
  }
  const publishedMs = publishedAtIso ? Date.parse(publishedAtIso) : null;
  let adjusted = entryPriceInr;
  const applied: OpportunityCorporateActionFactor[] = [];

  for (const action of actions) {
    if (action.ratioNumerator <= 0 || action.ratioDenominator <= 0) continue;
    const actionMs = Date.parse(action.effectiveDate);
    if (publishedMs !== null && Number.isFinite(publishedMs) && Number.isFinite(actionMs) && actionMs < publishedMs) {
      continue;
    }
    const factor =
      action.actionType === 'SPLIT'
        ? action.ratioNumerator / action.ratioDenominator
        : (action.ratioNumerator + action.ratioDenominator) / action.ratioDenominator;
    if (Number.isFinite(factor) && factor > 0) {
      adjusted = adjusted / factor;
      applied.push(action);
    }
  }

  return {
    adjustedEntryPriceInr: round2(adjusted),
    applied,
  };
}

export function computeOpportunityPerformance(
  record: {
    status: OpportunityStatus;
    isPublished: boolean;
    originalEntryPriceInr: number | null;
    originalPublishedAt: string | null;
    originalBenchmarkPrice: number | null;
    lastPriceInr: number | null;
    exitPriceInr: number | null;
    exitedAt: string | null;
    exitBenchmarkPrice: number | null;
    corporateActions: ReadonlyArray<OpportunityCorporateActionFactor>;
  },
  benchmarkSymbol: string,
  currentBenchmarkPrice: number | null,
  now: Date = new Date(),
): OpportunityPerformanceSnapshot {
  if (!record.isPublished || record.originalEntryPriceInr === null || record.originalEntryPriceInr <= 0) {
    return {
      entryPriceInr: null,
      adjustedEntryPriceInr: null,
      currentOrExitPriceInr: record.lastPriceInr,
      publishedAt: record.originalPublishedAt,
      exitedAt: record.exitedAt,
      performanceType: 'UNPUBLISHED',
      absoluteReturnPct: null,
      annualizedReturnPct: null,
      holdingDays: null,
      benchmarkSymbol,
      benchmarkEntryPrice: record.originalBenchmarkPrice,
      benchmarkCurrentOrExitPrice: currentBenchmarkPrice,
      benchmarkReturnPct: null,
      alphaVsBenchmarkPct: null,
      corporateActionsApplied: [],
      outcomeBucket: 'PENDING',
      unavailableReason: 'Pending workspace owner approval before tracking begins.',
    };
  }

  const isRealized =
    record.status === 'EXITED' &&
    record.exitPriceInr !== null &&
    record.exitPriceInr > 0;
  const endPrice = isRealized ? record.exitPriceInr : record.lastPriceInr;
  const endDateIso = isRealized ? record.exitedAt ?? now.toISOString() : now.toISOString();

  const { adjustedEntryPriceInr, applied } = adjustEntryPriceForCorporateActions(
    record.originalEntryPriceInr,
    record.originalPublishedAt,
    record.corporateActions,
  );

  if (endPrice === null || endPrice <= 0) {
    return {
      entryPriceInr: record.originalEntryPriceInr,
      adjustedEntryPriceInr,
      currentOrExitPriceInr: null,
      publishedAt: record.originalPublishedAt,
      exitedAt: record.exitedAt,
      performanceType: 'UNAVAILABLE',
      absoluteReturnPct: null,
      annualizedReturnPct: null,
      holdingDays: null,
      benchmarkSymbol,
      benchmarkEntryPrice: record.originalBenchmarkPrice,
      benchmarkCurrentOrExitPrice: isRealized ? record.exitBenchmarkPrice : currentBenchmarkPrice,
      benchmarkReturnPct: null,
      alphaVsBenchmarkPct: null,
      corporateActionsApplied: applied,
      outcomeBucket:
        record.status === 'THESIS_BROKEN' || record.status === 'DOWNGRADED'
          ? 'WITHDRAWN'
          : 'UNAVAILABLE',
      unavailableReason: 'Latest verified market price unavailable for return calculation.',
    };
  }

  const absoluteReturnPct = round2(((endPrice - adjustedEntryPriceInr) / adjustedEntryPriceInr) * 100);

  let holdingDays: number | null = null;
  let annualizedReturnPct: number | null = null;
  if (record.originalPublishedAt) {
    const startMs = Date.parse(record.originalPublishedAt);
    const endMs = Date.parse(endDateIso);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      holdingDays = Math.floor((endMs - startMs) / (1000 * 60 * 60 * 24));
      if (holdingDays >= 30) {
        const years = holdingDays / 365;
        annualizedReturnPct = round2((Math.pow(endPrice / adjustedEntryPriceInr, 1 / years) - 1) * 100);
      }
    }
  }

  const endBenchmark = isRealized ? record.exitBenchmarkPrice : currentBenchmarkPrice;
  let benchmarkReturnPct: number | null = null;
  let alphaVsBenchmarkPct: number | null = null;
  if (
    record.originalBenchmarkPrice !== null &&
    record.originalBenchmarkPrice > 0 &&
    endBenchmark !== null &&
    endBenchmark > 0
  ) {
    benchmarkReturnPct = round2(
      ((endBenchmark - record.originalBenchmarkPrice) / record.originalBenchmarkPrice) * 100,
    );
    alphaVsBenchmarkPct = round2(absoluteReturnPct - benchmarkReturnPct);
  }

  let outcomeBucket: OpportunityPerformanceSnapshot['outcomeBucket'] = 'FLAT';
  if (record.status === 'THESIS_BROKEN' || record.status === 'DOWNGRADED') {
    outcomeBucket = absoluteReturnPct < -1 ? 'LOSER' : 'WITHDRAWN';
  } else if (absoluteReturnPct > 1) {
    outcomeBucket = 'WINNER';
  } else if (absoluteReturnPct < -1) {
    outcomeBucket = 'LOSER';
  }

  return {
    entryPriceInr: record.originalEntryPriceInr,
    adjustedEntryPriceInr,
    currentOrExitPriceInr: endPrice,
    publishedAt: record.originalPublishedAt,
    exitedAt: record.exitedAt,
    performanceType: isRealized ? 'REALIZED' : 'UNREALIZED',
    absoluteReturnPct,
    annualizedReturnPct,
    holdingDays,
    benchmarkSymbol,
    benchmarkEntryPrice: record.originalBenchmarkPrice,
    benchmarkCurrentOrExitPrice: endBenchmark,
    benchmarkReturnPct,
    alphaVsBenchmarkPct,
    corporateActionsApplied: applied,
    outcomeBucket,
    unavailableReason: null,
  };
}

export function summarizeOpportunityPerformance(
  records: ReadonlyArray<OpportunityRecord>,
  benchmarkSymbol: string,
): OpportunityPerformanceSummary {
  const published = records.filter((r) => r.isPublished);
  const realizedReturns: number[] = [];
  const unrealizedReturns: number[] = [];
  let winnersCount = 0;
  let losersCount = 0;
  let withdrawnOrBrokenCount = 0;
  let hasBenchmarkData = false;

  for (const rec of published) {
    if (rec.status === 'THESIS_BROKEN' || rec.status === 'DOWNGRADED') {
      withdrawnOrBrokenCount += 1;
    }
    if (rec.performance.benchmarkReturnPct !== null) {
      hasBenchmarkData = true;
    }
    if (rec.performance.absoluteReturnPct !== null) {
      if (rec.performance.performanceType === 'REALIZED') {
        realizedReturns.push(rec.performance.absoluteReturnPct);
      } else if (rec.performance.performanceType === 'UNREALIZED') {
        unrealizedReturns.push(rec.performance.absoluteReturnPct);
      }
      if (rec.performance.absoluteReturnPct > 1) winnersCount += 1;
      else if (rec.performance.absoluteReturnPct < -1) losersCount += 1;
    }
  }

  const avg = (arr: number[]): number | null =>
    arr.length === 0 ? null : round2(arr.reduce((sum, n) => sum + n, 0) / arr.length);

  return {
    publishedCount: published.length,
    activeCount: published.filter((r) => r.status === 'ACTIVE').length,
    realizedCount: realizedReturns.length,
    unrealizedCount: unrealizedReturns.length,
    winnersCount,
    losersCount,
    withdrawnOrBrokenCount,
    avgRealizedReturnPct: avg(realizedReturns),
    avgUnrealizedReturnPct: avg(unrealizedReturns),
    benchmarkSymbol,
    benchmarkStatus: hasBenchmarkData ? 'AVAILABLE' : 'UNAVAILABLE',
    benchmarkNote: hasBenchmarkData
      ? `Alpha computed against owner-recorded or verified ${benchmarkSymbol} index levels.`
      : `Live ${benchmarkSymbol} historical benchmark feed is not configured; enter verified index levels during publish/exit to compute alpha.`,
  };
}

export function canDeleteOpportunity(record: Pick<OpportunityRecord, 'isPublished'>): boolean {
  return !record.isPublished;
}
