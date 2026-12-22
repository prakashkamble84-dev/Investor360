import type { DashboardDataMode, ExchangeCode } from '../types/market.ts';
import type {
  BenchmarkSeriesPoint,
  CreatePortfolioPayload,
  CreateTransactionPayload,
  HoldingScoreSnapshot,
  HoldingValuationPosition,
  Nifty50BenchmarkComparison,
  PerformerSummary,
  PortfolioAllocationSlice,
  PortfolioAnalyticsSummary,
  PortfolioCompanyOption,
  PortfolioCsvImportPreviewResponse,
  PortfolioCsvImportPreviewRow,
  PortfolioRecord,
  PortfolioRiskFlag,
  PortfolioRiskMetrics,
  PortfolioTransactionRecord,
  PortfolioTransactionType,
} from '../types/portfolio.ts';
import type { ScreenerStockRow } from '../types/screener.ts';

const VALID_EXCHANGES = new Set<ExchangeCode>(['NSE', 'BSE']);
const VALID_TX_TYPES = new Set<PortfolioTransactionType>([
  'BUY',
  'SELL',
  'DIVIDEND',
  'SPLIT',
  'BONUS',
  'RIGHTS',
]);

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

export function isValidIsoDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return false;
  }
  return y >= 1990 && y <= 2035;
}

function daysBetweenIso(startIso: string, endIso: string): number {
  const start = Date.parse(`${startIso}T00:00:00Z`);
  const end = Date.parse(`${endIso}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

/**
 * Computes Annualized XIRR (%) using ACT/365 with damped Newton-Raphson
 * and a multi-interval bisection fallback. Returns null when cash flows
 * do not change sign, span 0 days, or cannot converge cleanly.
 */
export function calculateXirr(
  cashFlows: ReadonlyArray<{ date: string; amount: number }>,
): number | null {
  const cleaned = cashFlows
    .filter((cf) => Number.isFinite(cf.amount) && Math.abs(cf.amount) > 1e-6 && isValidIsoDateString(cf.date))
    .map((cf) => ({
      timeMs: Date.parse(`${cf.date}T00:00:00Z`),
      amount: cf.amount,
    }))
    .sort((a, b) => a.timeMs - b.timeMs);

  if (cleaned.length < 2) {
    return null;
  }

  let hasPositive = false;
  let hasNegative = false;
  for (const cf of cleaned) {
    if (cf.amount > 0) hasPositive = true;
    if (cf.amount < 0) hasNegative = true;
  }
  if (!hasPositive || !hasNegative) {
    return null;
  }

  const t0 = cleaned[0].timeMs;
  const maxTime = cleaned[cleaned.length - 1].timeMs;
  if (maxTime <= t0) {
    return null;
  }

  const periods = cleaned.map((cf) => ({
    years: (cf.timeMs - t0) / (365 * 86_400_000),
    amount: cf.amount,
  }));

  const npv = (rate: number): number => {
    if (rate <= -0.999999) return Number.NaN;
    const base = 1 + rate;
    let total = 0;
    for (const p of periods) {
      total += p.amount / Math.pow(base, p.years);
    }
    return total;
  };

  const dNpv = (rate: number): number => {
    if (rate <= -0.999999) return Number.NaN;
    const base = 1 + rate;
    let total = 0;
    for (const p of periods) {
      if (p.years === 0) continue;
      total -= (p.years * p.amount) / Math.pow(base, p.years + 1);
    }
    return total;
  };

  // Newton-Raphson across multiple initial guesses
  for (const initialGuess of [0.12, 0.0, -0.2, 0.35]) {
    let rate = initialGuess;
    let converged = false;
    for (let iter = 0; iter < 80; iter += 1) {
      const f = npv(rate);
      if (!Number.isFinite(f)) break;
      if (Math.abs(f) < 1e-5) {
        converged = true;
        break;
      }
      const df = dNpv(rate);
      if (!Number.isFinite(df) || Math.abs(df) < 1e-10) break;
      let next = rate - f / df;
      if (next <= -0.99) next = (rate - 0.99) / 2;
      if (next > 50) next = 50;
      if (Math.abs(next - rate) < 1e-7 && Math.abs(npv(next)) < 1e-3) {
        rate = next;
        converged = true;
        break;
      }
      rate = next;
    }
    if (converged && rate > -0.99 && rate < 50) {
      return round2(rate * 100);
    }
  }

  // Deterministic Bisection fallback across rate grid
  const brackets = [-0.95, -0.7, -0.4, -0.2, -0.05, 0.0, 0.1, 0.25, 0.5, 1.0, 2.5, 6.0, 15.0, 40.0];
  for (let i = 0; i < brackets.length - 1; i += 1) {
    let lo = brackets[i];
    let hi = brackets[i + 1];
    let fLo = npv(lo);
    const fHi = npv(hi);
    if (!Number.isFinite(fLo) || !Number.isFinite(fHi)) continue;
    if (fLo === 0) return round2(lo * 100);
    if (fHi === 0) return round2(hi * 100);
    if (fLo * fHi < 0) {
      for (let iter = 0; iter < 100; iter += 1) {
        const mid = (lo + hi) / 2;
        const fMid = npv(mid);
        if (!Number.isFinite(fMid)) break;
        if (Math.abs(fMid) < 1e-5 || Math.abs(hi - lo) < 1e-7) {
          return round2(mid * 100);
        }
        if (fLo * fMid <= 0) {
          hi = mid;
        } else {
          lo = mid;
          fLo = fMid;
        }
      }
      return round2(((lo + hi) / 2) * 100);
    }
  }

  return null;
}

export function validatePortfolioPayload(
  raw: unknown,
): { valid: true; payload: CreatePortfolioPayload } | { valid: false; errors: string[] } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Portfolio payload must be a JSON object.'] };
  }
  const input = raw as Record<string, unknown>;
  const errors: string[] = [];

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 80) {
    errors.push('Portfolio name must be between 1 and 80 characters.');
  }

  let description: string | null = null;
  if (input.description !== undefined && input.description !== null) {
    if (typeof input.description !== 'string') {
      errors.push('Portfolio description must be a string.');
    } else {
      const trimmed = input.description.trim();
      if (trimmed.length > 280) {
        errors.push('Portfolio description cannot exceed 280 characters.');
      }
      description = trimmed || null;
    }
  }

  const isDefault = input.isDefault === true;

  if (errors.length > 0) {
    return { valid: false, errors };
  }
  return {
    valid: true,
    payload: { name, description, isDefault },
  };
}

function parseFiniteNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : null;
}

export function validateTransactionPayload(
  raw: unknown,
): { valid: true; payload: CreateTransactionPayload } | { valid: false; errors: string[] } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Transaction payload must be a JSON object.'] };
  }
  const input = raw as Record<string, unknown>;
  const errors: string[] = [];

  const companyId = typeof input.companyId === 'string' ? input.companyId.trim() : '';
  if (!companyId || companyId.length > 80) {
    errors.push('Select a valid NSE/BSE company.');
  }

  const exchange = VALID_EXCHANGES.has(input.exchange as ExchangeCode)
    ? (input.exchange as ExchangeCode)
    : (errors.push('Exchange must be NSE or BSE.'), 'NSE');

  const transactionType = VALID_TX_TYPES.has(input.transactionType as PortfolioTransactionType)
    ? (input.transactionType as PortfolioTransactionType)
    : (errors.push('Transaction type must be BUY, SELL, DIVIDEND, SPLIT, BONUS, or RIGHTS.'), 'BUY');

  const transactionDate =
    typeof input.transactionDate === 'string' ? input.transactionDate.trim() : '';
  if (!isValidIsoDateString(transactionDate)) {
    errors.push('Transaction date must be a valid YYYY-MM-DD calendar date.');
  }

  const brokerageInr = parseFiniteNum(input.brokerageInr) ?? 0;
  const taxesAndChargesInr = parseFiniteNum(input.taxesAndChargesInr) ?? 0;
  if (brokerageInr < 0 || brokerageInr > 1_000_000) {
    errors.push('Brokerage must be 0 or greater.');
  }
  if (taxesAndChargesInr < 0 || taxesAndChargesInr > 1_000_000) {
    errors.push('Taxes and charges must be 0 or greater.');
  }

  let quantity = parseFiniteNum(input.quantity);
  let priceInr = parseFiniteNum(input.priceInr);
  let grossAmountInr = parseFiniteNum(input.grossAmountInr);
  let splitRatioNumerator = parseFiniteNum(input.splitRatioNumerator);
  let splitRatioDenominator = parseFiniteNum(input.splitRatioDenominator);

  if (transactionType === 'BUY' || transactionType === 'SELL' || transactionType === 'RIGHTS') {
    if (quantity === null || quantity <= 0) {
      errors.push(`${transactionType} requires a positive quantity greater than 0.`);
    }
    if (priceInr === null || (transactionType === 'RIGHTS' ? priceInr < 0 : priceInr <= 0)) {
      errors.push(
        `${transactionType} requires a valid ${transactionType === 'RIGHTS' ? 'non-negative' : 'positive'} price (INR).`,
      );
    }
    grossAmountInr =
      quantity !== null && priceInr !== null ? round2(quantity * priceInr) : null;
    splitRatioNumerator = null;
    splitRatioDenominator = null;
  } else if (transactionType === 'DIVIDEND') {
    if (grossAmountInr === null || grossAmountInr <= 0) {
      errors.push('DIVIDEND requires a positive gross dividend amount (INR).');
    }
    quantity = null;
    priceInr = null;
    splitRatioNumerator = null;
    splitRatioDenominator = null;
  } else if (transactionType === 'SPLIT' || transactionType === 'BONUS') {
    if (splitRatioNumerator === null || splitRatioNumerator <= 0) {
      errors.push(`${transactionType} requires a positive ratio numerator (e.g. 5 in 5:1).`);
    }
    if (splitRatioDenominator === null || splitRatioDenominator <= 0) {
      errors.push(`${transactionType} requires a positive ratio denominator (e.g. 1 in 5:1).`);
    }
    if (
      transactionType === 'SPLIT' &&
      splitRatioNumerator !== null &&
      splitRatioDenominator !== null &&
      Math.abs(splitRatioNumerator - splitRatioDenominator) < 1e-6
    ) {
      errors.push('SPLIT ratio numerator and denominator cannot be identical (1:1 has no effect).');
    }
    quantity = null;
    priceInr = null;
    grossAmountInr = null;
  }

  let notes: string | null = null;
  if (input.notes !== undefined && input.notes !== null) {
    if (typeof input.notes !== 'string') {
      errors.push('Transaction notes must be text.');
    } else {
      const trimmed = input.notes.trim();
      if (trimmed.length > 400) {
        errors.push('Transaction notes cannot exceed 400 characters.');
      }
      notes = trimmed || null;
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    payload: {
      companyId,
      exchange,
      transactionType,
      transactionDate,
      quantity: quantity !== null ? round4(quantity) : null,
      priceInr: priceInr !== null ? round2(priceInr) : null,
      brokerageInr: round2(brokerageInr),
      taxesAndChargesInr: round2(taxesAndChargesInr),
      grossAmountInr: grossAmountInr !== null ? round2(grossAmountInr) : null,
      splitRatioNumerator: splitRatioNumerator !== null ? round4(splitRatioNumerator) : null,
      splitRatioDenominator: splitRatioDenominator !== null ? round4(splitRatioDenominator) : null,
      notes,
    },
  };
}

export function computeNetCashFlowInr(tx: {
  transactionType: PortfolioTransactionType;
  quantity: number | null;
  priceInr: number | null;
  brokerageInr: number;
  taxesAndChargesInr: number;
  grossAmountInr: number | null;
}): number {
  if (tx.transactionType === 'BUY' || tx.transactionType === 'RIGHTS') {
    const gross = (tx.quantity ?? 0) * (tx.priceInr ?? 0);
    return round2(-(gross + tx.brokerageInr + tx.taxesAndChargesInr));
  }
  if (tx.transactionType === 'SELL') {
    const gross = (tx.quantity ?? 0) * (tx.priceInr ?? 0);
    return round2(gross - tx.brokerageInr - tx.taxesAndChargesInr);
  }
  if (tx.transactionType === 'DIVIDEND') {
    const gross = tx.grossAmountInr ?? 0;
    return round2(gross - tx.brokerageInr - tx.taxesAndChargesInr);
  }
  return 0;
}

/**
 * Validates that a company's chronological transaction sequence inside a single portfolio
 * never sells more shares than held and never applies a SPLIT/BONUS on zero shares.
 */
export function validateChronologicalLedgerSequence(
  transactions: ReadonlyArray<
    Pick<
      PortfolioTransactionRecord,
      | 'transactionType'
      | 'transactionDate'
      | 'createdAt'
      | 'quantity'
      | 'splitRatioNumerator'
      | 'splitRatioDenominator'
    >
  >,
): string | null {
  const ordered = [...transactions].sort((a, b) => {
    const dateCmp = a.transactionDate.localeCompare(b.transactionDate);
    if (dateCmp !== 0) return dateCmp;
    return a.createdAt.localeCompare(b.createdAt);
  });

  let held = 0;
  for (const tx of ordered) {
    if (tx.transactionType === 'BUY' || tx.transactionType === 'RIGHTS') {
      held += tx.quantity ?? 0;
    } else if (tx.transactionType === 'SELL') {
      const qty = tx.quantity ?? 0;
      if (qty > held + 1e-4) {
        return `Sell quantity (${round4(qty)}) on ${tx.transactionDate} exceeds available holding (${round4(held)} shares).`;
      }
      held = Math.max(0, held - qty);
    } else if (tx.transactionType === 'SPLIT') {
      if (held <= 1e-6) {
        return `Cannot apply SPLIT on ${tx.transactionDate} when 0 shares are held.`;
      }
      const num = tx.splitRatioNumerator ?? 1;
      const den = tx.splitRatioDenominator ?? 1;
      held *= num / den;
    } else if (tx.transactionType === 'BONUS') {
      if (held <= 1e-6) {
        return `Cannot apply BONUS on ${tx.transactionDate} when 0 shares are held.`;
      }
      const num = tx.splitRatioNumerator ?? 0;
      const den = tx.splitRatioDenominator ?? 1;
      held += held * (num / den);
    }
  }
  return null;
}

interface InternalLotState {
  portfolioId: string;
  portfolioName: string;
  companyId: string;
  quantity: number;
  investedCostPoolInr: number;
  totalChargesInr: number;
  realizedPlInr: number;
  dividendIncomeInr: number;
  firstAcquiredOn: string | null;
  corporateActionsApplied: number;
  cashFlows: Array<{ date: string; amount: number }>;
}

const TX_TYPE_SORT_PRIORITY: Record<PortfolioTransactionType, number> = {
  BUY: 1,
  RIGHTS: 2,
  SPLIT: 3,
  BONUS: 4,
  DIVIDEND: 5,
  SELL: 6,
};

function replaySinglePortfolioCompanyLedger(
  txs: ReadonlyArray<PortfolioTransactionRecord>,
): InternalLotState {
  const ordered = [...txs].sort((a, b) => {
    const dCmp = a.transactionDate.localeCompare(b.transactionDate);
    if (dCmp !== 0) return dCmp;
    const pCmp = TX_TYPE_SORT_PRIORITY[a.transactionType] - TX_TYPE_SORT_PRIORITY[b.transactionType];
    if (pCmp !== 0) return pCmp;
    return a.createdAt.localeCompare(b.createdAt);
  });

  const first = ordered[0];
  let shares = 0;
  let costPool = 0;
  let totalCharges = 0;
  let realizedPl = 0;
  let dividendIncome = 0;
  let firstAcquiredOn: string | null = null;
  let corporateActionsApplied = 0;
  const cashFlows: Array<{ date: string; amount: number }> = [];

  for (const tx of ordered) {
    totalCharges += (tx.brokerageInr ?? 0) + (tx.taxesAndChargesInr ?? 0);

    if (tx.transactionType === 'BUY' || tx.transactionType === 'RIGHTS') {
      const qty = tx.quantity ?? 0;
      const price = tx.priceInr ?? 0;
      const totalCost = qty * price + (tx.brokerageInr ?? 0) + (tx.taxesAndChargesInr ?? 0);
      if (shares <= 1e-6) {
        firstAcquiredOn = tx.transactionDate;
      }
      shares += qty;
      costPool += totalCost;
      cashFlows.push({ date: tx.transactionDate, amount: -round2(totalCost) });
    } else if (tx.transactionType === 'SELL') {
      const qty = Math.min(shares, tx.quantity ?? 0);
      const price = tx.priceInr ?? 0;
      const avgCost = shares > 1e-6 ? costPool / shares : 0;
      const costRemoved = avgCost * qty;
      const netProceeds = (tx.quantity ?? 0) * price - (tx.brokerageInr ?? 0) - (tx.taxesAndChargesInr ?? 0);
      realizedPl += netProceeds - costRemoved;
      shares = Math.max(0, shares - qty);
      costPool = shares <= 1e-6 ? 0 : Math.max(0, costPool - costRemoved);
      if (shares <= 1e-6) {
        firstAcquiredOn = null;
      }
      cashFlows.push({ date: tx.transactionDate, amount: round2(netProceeds) });
    } else if (tx.transactionType === 'DIVIDEND') {
      const netDiv = (tx.grossAmountInr ?? 0) - (tx.brokerageInr ?? 0) - (tx.taxesAndChargesInr ?? 0);
      dividendIncome += netDiv;
      cashFlows.push({ date: tx.transactionDate, amount: round2(netDiv) });
    } else if (tx.transactionType === 'SPLIT') {
      const num = tx.splitRatioNumerator ?? 1;
      const den = tx.splitRatioDenominator ?? 1;
      if (shares > 1e-6 && num > 0 && den > 0) {
        shares *= num / den;
        corporateActionsApplied += 1;
      }
    } else if (tx.transactionType === 'BONUS') {
      const num = tx.splitRatioNumerator ?? 0;
      const den = tx.splitRatioDenominator ?? 1;
      if (shares > 1e-6 && num > 0 && den > 0) {
        shares += shares * (num / den);
        corporateActionsApplied += 1;
      }
    }
  }

  return {
    portfolioId: first.portfolioId,
    portfolioName: first.portfolioName,
    companyId: first.companyId,
    quantity: round4(shares),
    investedCostPoolInr: round2(costPool),
    totalChargesInr: round2(totalCharges),
    realizedPlInr: round2(realizedPl),
    dividendIncomeInr: round2(dividendIncome),
    firstAcquiredOn,
    corporateActionsApplied,
    cashFlows,
  };
}

/**
 * Deterministic DEMO NIFTY 50 monthly index levels (Jan 2022 - Nov 2026) ending at 24,188.65,
 * strictly aligned with buildDemoDashboardOverview() in src/utils/dashboard.ts.
 */
const DEMO_NIFTY50_MONTHLY_LEVELS: ReadonlyArray<{ date: string; level: number }> = [
  { date: '2022-01-31', level: 17339.85 },
  { date: '2022-05-31', level: 16584.55 },
  { date: '2022-09-30', level: 17094.35 },
  { date: '2022-12-30', level: 18105.3 },
  { date: '2023-01-31', level: 17662.15 },
  { date: '2023-03-31', level: 17359.75 },
  { date: '2023-04-28', level: 18065.0 },
  { date: '2023-06-30', level: 19189.05 },
  { date: '2023-09-29', level: 19638.3 },
  { date: '2023-12-29', level: 21731.4 },
  { date: '2024-02-29', level: 21982.8 },
  { date: '2024-04-30', level: 22604.85 },
  { date: '2024-06-28', level: 24010.6 },
  { date: '2024-08-30', level: 25235.9 },
  { date: '2024-12-31', level: 23644.8 },
  { date: '2025-02-28', level: 22124.7 },
  { date: '2025-04-30', level: 24334.2 },
  { date: '2025-06-30', level: 25517.05 },
  { date: '2025-09-30', level: 24890.4 },
  { date: '2025-11-28', level: 24610.2 },
  { date: '2026-03-31', level: 23540.8 },
  { date: '2026-06-30', level: 23895.1 },
  { date: '2026-09-30', level: 24040.5 },
  { date: '2026-11-25', level: 24188.65 },
];

export function interpolateDemoNifty50Level(dateIso: string): number {
  const targetMs = Date.parse(`${dateIso}T00:00:00Z`);
  if (Number.isNaN(targetMs)) {
    return DEMO_NIFTY50_MONTHLY_LEVELS[DEMO_NIFTY50_MONTHLY_LEVELS.length - 1].level;
  }
  const first = DEMO_NIFTY50_MONTHLY_LEVELS[0];
  const firstMs = Date.parse(`${first.date}T00:00:00Z`);
  if (targetMs <= firstMs) return first.level;

  const last = DEMO_NIFTY50_MONTHLY_LEVELS[DEMO_NIFTY50_MONTHLY_LEVELS.length - 1];
  const lastMs = Date.parse(`${last.date}T00:00:00Z`);
  if (targetMs >= lastMs) return last.level;

  for (let i = 0; i < DEMO_NIFTY50_MONTHLY_LEVELS.length - 1; i += 1) {
    const a = DEMO_NIFTY50_MONTHLY_LEVELS[i];
    const b = DEMO_NIFTY50_MONTHLY_LEVELS[i + 1];
    const aMs = Date.parse(`${a.date}T00:00:00Z`);
    const bMs = Date.parse(`${b.date}T00:00:00Z`);
    if (targetMs >= aMs && targetMs <= bMs) {
      const ratio = bMs === aMs ? 0 : (targetMs - aMs) / (bMs - aMs);
      return round2(a.level + ratio * (b.level - a.level));
    }
  }
  return last.level;
}

export function buildNifty50BenchmarkComparison(params: {
  mode: DashboardDataMode;
  asOfDate: string;
  cashFlows: ReadonlyArray<{ date: string; amount: number }>;
  currentMarketValueInr: number | null;
  totalInvestedCapitalInr: number;
  portfolioXirrPct: number | null;
}): Nifty50BenchmarkComparison {
  if (params.mode === 'live') {
    return {
      benchmarkName: 'NIFTY 50',
      status: 'unavailable',
      isDemoSeries: false,
      sourceLabel: 'NIFTY 50 Historical Benchmark Feed Unavailable',
      asOfDate: null,
      unavailableReason:
        'Live NIFTY 50 historical index levels are not connected in this workspace. Switch to DEMO Sample to inspect illustrative PME benchmarking, or ingest an authorized NSE index feed.',
      portfolioXirrPct: params.portfolioXirrPct,
      benchmarkPmeXirrPct: null,
      alphaPct: null,
      portfolioTimeWeightedReturnPct: null,
      benchmarkReturnPct: null,
      latestNifty50Level: null,
      series: [],
    };
  }

  const orderedFlows = [...params.cashFlows].sort((a, b) => a.date.localeCompare(b.date));
  if (orderedFlows.length === 0 || params.currentMarketValueInr === null) {
    return {
      benchmarkName: 'NIFTY 50',
      status: 'unavailable',
      isDemoSeries: true,
      sourceLabel: 'DEMO NSE NIFTY 50 Index Series (Ends 24,188.65)',
      asOfDate: params.asOfDate,
      unavailableReason:
        orderedFlows.length === 0
          ? 'Add at least one priced transaction to compute NIFTY 50 PME comparison.'
          : 'Portfolio contains holdings without verified prices; complete pricing is required for PME comparison.',
      portfolioXirrPct: params.portfolioXirrPct,
      benchmarkPmeXirrPct: null,
      alphaPct: null,
      portfolioTimeWeightedReturnPct: null,
      benchmarkReturnPct: null,
      latestNifty50Level: 24188.65,
      series: [],
    };
  }

  const latestLevel = interpolateDemoNifty50Level(params.asOfDate);
  let niftyUnits = 0;
  for (const cf of orderedFlows) {
    const level = interpolateDemoNifty50Level(cf.date);
    // Negative cash flow = purchase/outflow -> buys index units
    // Positive cash flow = sale/dividend inflow -> redeems index units
    niftyUnits += -cf.amount / level;
  }

  const terminalBenchmarkValue = round2(niftyUnits * latestLevel);
  const benchmarkPmeXirrPct = calculateXirr([
    ...orderedFlows,
    { date: params.asOfDate, amount: terminalBenchmarkValue },
  ]);

  const alphaPct =
    params.portfolioXirrPct !== null && benchmarkPmeXirrPct !== null
      ? round2(params.portfolioXirrPct - benchmarkPmeXirrPct)
      : null;

  const firstDate = orderedFlows[0].date;
  const startLevel = interpolateDemoNifty50Level(firstDate);
  const benchmarkReturnPct = startLevel > 0 ? round2(((latestLevel - startLevel) / startLevel) * 100) : null;
  const portfolioReturnPct =
    params.totalInvestedCapitalInr > 0
      ? round2(
          ((params.currentMarketValueInr - params.totalInvestedCapitalInr) /
            params.totalInvestedCapitalInr) *
            100,
        )
      : null;

  // Build comparative path points from first transaction date to asOfDate
  const milestoneDates = Array.from(
    new Set([
      firstDate,
      ...DEMO_NIFTY50_MONTHLY_LEVELS.map((p) => p.date).filter(
        (d) => d > firstDate && d < params.asOfDate,
      ),
      params.asOfDate,
    ]),
  ).sort();

  const totalCostBase = Math.max(1, params.totalInvestedCapitalInr);
  const finalPortfolioRatio = params.currentMarketValueInr / totalCostBase;
  const finalBenchmarkRatio = startLevel > 0 ? latestLevel / startLevel : 1;

  const series: BenchmarkSeriesPoint[] = milestoneDates.map((d, idx) => {
    const niftyLvl = interpolateDemoNifty50Level(d);
    const benchRatio = startLevel > 0 ? niftyLvl / startLevel : 1;
    const progress = milestoneDates.length <= 1 ? 1 : idx / (milestoneDates.length - 1);

    // Track cumulative invested capital deployed up to date d
    let deployedUpToD = 0;
    let unitsUpToD = 0;
    for (const cf of orderedFlows) {
      if (cf.date <= d) {
        deployedUpToD += -cf.amount;
        unitsUpToD += -cf.amount / interpolateDemoNifty50Level(cf.date);
      }
    }
    const benchmarkEqValue = round2(Math.max(0, unitsUpToD * niftyLvl));

    // Smooth deterministic portfolio path interpolating from cost deployed toward verified terminal MV,
    // modulated modestly by broad market trajectory while landing strictly on exact currentMarketValueInr at final point.
    const benchmarkBlend = finalBenchmarkRatio > 1 ? benchRatio / finalBenchmarkRatio : 1;
    const estPortfolioValue =
      idx === milestoneDates.length - 1
        ? round2(params.currentMarketValueInr!)
        : round2(
            Math.max(
              0,
              deployedUpToD *
                (1 + (finalPortfolioRatio - 1) * Math.pow(progress, 0.92)) *
                (0.96 + 0.04 * benchmarkBlend),
            ),
          );

    const benchBase100 = round2(benchRatio * 100);
    const portBase100 =
      idx === milestoneDates.length - 1
        ? round2(finalPortfolioRatio * 100)
        : deployedUpToD > 0
          ? round2((estPortfolioValue / deployedUpToD) * 100)
          : 100;

    return {
      date: d,
      portfolioIndexBase100: portBase100,
      benchmarkIndexBase100: benchBase100,
      portfolioValueInr: estPortfolioValue,
      benchmarkEquivalentValueInr: benchmarkEqValue,
    };
  });

  return {
    benchmarkName: 'NIFTY 50',
    status: 'available',
    isDemoSeries: true,
    sourceLabel: 'DEMO NSE NIFTY 50 Index Series (PME Cashflow-Matched)',
    asOfDate: params.asOfDate,
    unavailableReason: null,
    portfolioXirrPct: params.portfolioXirrPct,
    benchmarkPmeXirrPct,
    alphaPct,
    portfolioTimeWeightedReturnPct: portfolioReturnPct,
    benchmarkReturnPct,
    latestNifty50Level: latestLevel,
    series,
  };
}

export function computePortfolioAnalytics(params: {
  mode: DashboardDataMode;
  portfolioScopeId: string;
  portfolioScopeLabel: string;
  transactions: ReadonlyArray<PortfolioTransactionRecord>;
  companiesById: ReadonlyMap<string, PortfolioCompanyOption>;
  scoresByCompanyId: ReadonlyMap<string, HoldingScoreSnapshot>;
  asOfDate?: string;
}): PortfolioAnalyticsSummary {
  const asOfDate = params.asOfDate ?? '2026-11-26';

  // Group transactions by (portfolioId :: companyId) so FIFO/avg-cost stays strictly per-portfolio
  const ledgerBuckets = new Map<string, PortfolioTransactionRecord[]>();
  for (const tx of params.transactions) {
    const key = `${tx.portfolioId}::${tx.companyId}`;
    const list = ledgerBuckets.get(key) ?? [];
    list.push(tx);
    ledgerBuckets.set(key, list);
  }

  // Aggregate per company across selected portfolios
  const byCompany = new Map<
    string,
    {
      companyId: string;
      quantity: number;
      investedCapitalInr: number;
      totalChargesInr: number;
      realizedPlInr: number;
      dividendIncomeInr: number;
      firstAcquiredOn: string | null;
      corporateActionsApplied: number;
      cashFlows: Array<{ date: string; amount: number }>;
    }
  >();

  for (const bucketTxs of ledgerBuckets.values()) {
    const lot = replaySinglePortfolioCompanyLedger(bucketTxs);
    const existing = byCompany.get(lot.companyId);
    if (!existing) {
      byCompany.set(lot.companyId, {
        companyId: lot.companyId,
        quantity: lot.quantity,
        investedCapitalInr: lot.investedCostPoolInr,
        totalChargesInr: lot.totalChargesInr,
        realizedPlInr: lot.realizedPlInr,
        dividendIncomeInr: lot.dividendIncomeInr,
        firstAcquiredOn: lot.firstAcquiredOn,
        corporateActionsApplied: lot.corporateActionsApplied,
        cashFlows: [...lot.cashFlows],
      });
    } else {
      existing.quantity = round4(existing.quantity + lot.quantity);
      existing.investedCapitalInr = round2(existing.investedCapitalInr + lot.investedCostPoolInr);
      existing.totalChargesInr = round2(existing.totalChargesInr + lot.totalChargesInr);
      existing.realizedPlInr = round2(existing.realizedPlInr + lot.realizedPlInr);
      existing.dividendIncomeInr = round2(existing.dividendIncomeInr + lot.dividendIncomeInr);
      if (
        lot.firstAcquiredOn &&
        (!existing.firstAcquiredOn || lot.firstAcquiredOn < existing.firstAcquiredOn)
      ) {
        existing.firstAcquiredOn = lot.firstAcquiredOn;
      }
      existing.corporateActionsApplied += lot.corporateActionsApplied;
      existing.cashFlows.push(...lot.cashFlows);
    }
  }

  const activePositionsRaw: HoldingValuationPosition[] = [];
  const closedPositions: PortfolioAnalyticsSummary['closedPositions'] = [];
  const allPortfolioCashFlows: Array<{ date: string; amount: number }> = [];

  let totalInvestedCapitalInr = 0;
  let pricedInvestedCapitalInr = 0;
  let totalPricedMarketValueInr = 0;
  let totalRealizedPlInr = 0;
  let totalDividendIncomeInr = 0;
  let totalChargesPaidInr = 0;
  let unpricedHoldingsCount = 0;
  let pricedHoldingsCount = 0;
  let unpricedInvestedCapitalInr = 0;
  const unpricedTickers: string[] = [];

  for (const agg of byCompany.values()) {
    const comp = params.companiesById.get(agg.companyId);
    const fallbackTx = params.transactions.find((t) => t.companyId === agg.companyId);
    const companyName = comp?.companyName ?? fallbackTx?.companyName ?? 'Unknown Company';
    const tickerLabel =
      comp?.nseSymbol ?? comp?.bseScripCode ?? fallbackTx?.tickerLabel ?? agg.companyId;

    totalRealizedPlInr = round2(totalRealizedPlInr + agg.realizedPlInr);
    totalDividendIncomeInr = round2(totalDividendIncomeInr + agg.dividendIncomeInr);
    totalChargesPaidInr = round2(totalChargesPaidInr + agg.totalChargesInr);
    allPortfolioCashFlows.push(...agg.cashFlows);

    if (agg.quantity <= 1e-6) {
      closedPositions.push({
        companyId: agg.companyId,
        companyName,
        tickerLabel,
        realizedPlInr: agg.realizedPlInr,
        dividendIncomeInr: agg.dividendIncomeInr,
      });
      continue;
    }

    const avgCost = round2(agg.investedCapitalInr / agg.quantity);
    totalInvestedCapitalInr = round2(totalInvestedCapitalInr + agg.investedCapitalInr);

    const currentPriceInr = comp?.lastPriceInr ?? null;
    const isPriceAvailable =
      currentPriceInr !== null &&
      Number.isFinite(currentPriceInr) &&
      comp?.priceDataTier !== 'UNAVAILABLE';

    let currentValueInr: number | null = null;
    let unrealizedPlInr: number | null = null;
    let unrealizedPlPct: number | null = null;
    let totalReturnInr: number | null = null;
    let totalReturnPct: number | null = null;
    let xirrPct: number | null = null;

    if (isPriceAvailable && currentPriceInr !== null) {
      pricedHoldingsCount += 1;
      pricedInvestedCapitalInr = round2(pricedInvestedCapitalInr + agg.investedCapitalInr);
      currentValueInr = round2(agg.quantity * currentPriceInr);
      totalPricedMarketValueInr = round2(totalPricedMarketValueInr + currentValueInr);
      unrealizedPlInr = round2(currentValueInr - agg.investedCapitalInr);
      unrealizedPlPct =
        agg.investedCapitalInr > 0
          ? round2((unrealizedPlInr / agg.investedCapitalInr) * 100)
          : null;
      totalReturnInr = round2(unrealizedPlInr + agg.realizedPlInr + agg.dividendIncomeInr);
      totalReturnPct =
        agg.investedCapitalInr > 0
          ? round2((totalReturnInr / agg.investedCapitalInr) * 100)
          : null;

      xirrPct = calculateXirr([
        ...agg.cashFlows,
        { date: asOfDate, amount: currentValueInr },
      ]);
    } else {
      unpricedHoldingsCount += 1;
      unpricedInvestedCapitalInr = round2(unpricedInvestedCapitalInr + agg.investedCapitalInr);
      unpricedTickers.push(tickerLabel);
    }

    const holdingDays = agg.firstAcquiredOn ? Math.max(0, daysBetweenIso(agg.firstAcquiredOn, asOfDate)) : null;
    const taxBucketHint =
      holdingDays === null ? null : holdingDays >= 365 ? 'LTCG (>=365d)' : 'STCG (<365d)';

    const scoreSnap = params.scoresByCompanyId.get(agg.companyId) ?? {
      compositeScore: null,
      rating: 'Unavailable' as const,
      source: 'unavailable' as const,
      scoredAt: null,
      dataCoveragePct: null,
    };

    activePositionsRaw.push({
      companyId: agg.companyId,
      companyName,
      tickerLabel,
      isin: comp?.isin ?? 'UNAVAILABLE',
      primaryExchange: comp?.primaryExchange ?? fallbackTx?.exchange ?? 'NSE',
      sector: comp?.sector ?? 'Unclassified',
      industry: comp?.industry ?? 'Unclassified',
      quantity: agg.quantity,
      averageCostInr: avgCost,
      investedCapitalInr: agg.investedCapitalInr,
      totalBrokerageAndChargesInr: agg.totalChargesInr,
      realizedPlInr: agg.realizedPlInr,
      dividendIncomeInr: agg.dividendIncomeInr,
      currentPriceInr: isPriceAvailable ? currentPriceInr : null,
      priceDataTier: isPriceAvailable ? (comp?.priceDataTier ?? 'UNAVAILABLE') : 'UNAVAILABLE',
      marketDataSource: comp?.marketDataSource ?? null,
      marketDataUpdatedAt: comp?.marketDataUpdatedAt ?? null,
      isPriceAvailable,
      currentValueInr,
      unrealizedPlInr,
      unrealizedPlPct,
      totalReturnInr,
      totalReturnPct,
      xirrPct,
      allocationPct: null,
      costWeightPct: null,
      firstAcquiredOn: agg.firstAcquiredOn,
      holdingDays,
      taxBucketHint,
      investmentScore: scoreSnap,
      corporateActionsApplied: agg.corporateActionsApplied,
      debtToEquity: comp?.debtToEquity ?? null,
    });
  }

  // Assign portfolio allocation weights
  const holdings: HoldingValuationPosition[] = activePositionsRaw
    .map((h) => ({
      ...h,
      allocationPct:
        h.currentValueInr !== null && totalPricedMarketValueInr > 0
          ? round2((h.currentValueInr / totalPricedMarketValueInr) * 100)
          : null,
      costWeightPct:
        totalInvestedCapitalInr > 0
          ? round2((h.investedCapitalInr / totalInvestedCapitalInr) * 100)
          : null,
    }))
    .sort((a, b) => {
      if (a.currentValueInr !== null && b.currentValueInr !== null) {
        return b.currentValueInr - a.currentValueInr;
      }
      if (a.currentValueInr !== null) return -1;
      if (b.currentValueInr !== null) return 1;
      return b.investedCapitalInr - a.investedCapitalInr;
    });

  const hasUnpricedHoldings = unpricedHoldingsCount > 0;
  // Portfolio market value is null if ALL active holdings lack prices;
  // if partially priced, mark unpriced holdings clearly while still showing priced book metrics ONLY if 100% priced,
  // OR strictly show null if any active holding is unpriced? Wait: showing partial current value could mislead if someone has 1 priced + 1 unpriced.
  // Actually, computing currentMarketValueInr as null ONLY when all active holdings are unpriced, OR computing over priced holdings with an explicit warning flag!
  // Wait: if someone adds 1 unpriced stock to an existing portfolio, users still want to see the priced portfolio value + clear "Excludes N unpriced holding(s)" badge!
  // Let's make sure: if active holdings > 0 and pricedHoldingsCount === 0 -> currentMarketValueInr = null. If pricedHoldingsCount > 0 -> sum of priced values, and unrealizedPlInr compares currentMarketValueInr vs pricedInvestedCapitalInr!
  // AND for XIRR, if hasUnpricedHoldings is true, terminal cash flow omits unpriced capital so XIRR would be understated -> set portfolioXirrPct = null with xirrStatusNote!
  const currentMarketValueInr =
    holdings.length === 0
      ? 0
      : pricedHoldingsCount === 0
        ? null
        : round2(totalPricedMarketValueInr);

  const unrealizedPlInr =
    currentMarketValueInr === null
      ? null
      : holdings.length === 0
        ? 0
        : round2(currentMarketValueInr - pricedInvestedCapitalInr);

  const unrealizedPlPct =
    unrealizedPlInr !== null && pricedInvestedCapitalInr > 0
      ? round2((unrealizedPlInr / pricedInvestedCapitalInr) * 100)
      : null;

  const totalNetReturnInr =
    unrealizedPlInr === null
      ? null
      : round2(unrealizedPlInr + totalRealizedPlInr + totalDividendIncomeInr);

  const totalNetReturnPct =
    totalNetReturnInr !== null && pricedInvestedCapitalInr > 0
      ? round2((totalNetReturnInr / pricedInvestedCapitalInr) * 100)
      : null;

  let portfolioXirrPct: number | null = null;
  let xirrStatusNote: string | null = null;
  if (holdings.length === 0 && closedPositions.length === 0) {
    xirrStatusNote = 'No transactions recorded in this portfolio yet.';
  } else if (hasUnpricedHoldings) {
    xirrStatusNote = `XIRR paused: verified market price unavailable for ${unpricedTickers.join(', ')}.`;
  } else if (currentMarketValueInr !== null) {
    const flowsForXirr =
      currentMarketValueInr > 0
        ? [...allPortfolioCashFlows, { date: asOfDate, amount: currentMarketValueInr }]
        : allPortfolioCashFlows;
    portfolioXirrPct = calculateXirr(flowsForXirr);
    if (portfolioXirrPct === null && params.transactions.length > 0) {
      xirrStatusNote = 'XIRR requires cash flows spanning at least 2 distinct dates.';
    }
  }

  // Stock & Sector allocations
  const stockAllocations: PortfolioAllocationSlice[] = holdings.map((h) => ({
    label: h.tickerLabel,
    subLabel: h.companyName,
    marketValueInr: h.currentValueInr,
    investedCapitalInr: h.investedCapitalInr,
    allocationPct: h.allocationPct,
    costWeightPct: h.costWeightPct ?? 0,
    holdingsCount: 1,
  }));

  const sectorMap = new Map<
    string,
    { marketValueInr: number | null; investedCapitalInr: number; holdingsCount: number }
  >();
  for (const h of holdings) {
    const sec = sectorMap.get(h.sector) ?? {
      marketValueInr: 0,
      investedCapitalInr: 0,
      holdingsCount: 0,
    };
    sec.investedCapitalInr = round2(sec.investedCapitalInr + h.investedCapitalInr);
    sec.holdingsCount += 1;
    if (h.currentValueInr !== null && sec.marketValueInr !== null) {
      sec.marketValueInr = round2(sec.marketValueInr + h.currentValueInr);
    } else if (h.currentValueInr === null) {
      sec.marketValueInr = null;
    }
    sectorMap.set(h.sector, sec);
  }

  const sectorAllocations: PortfolioAllocationSlice[] = Array.from(sectorMap.entries())
    .map(([sectorName, data]) => ({
      label: sectorName,
      subLabel: `${data.holdingsCount} holding${data.holdingsCount === 1 ? '' : 's'}`,
      marketValueInr: data.marketValueInr,
      investedCapitalInr: data.investedCapitalInr,
      allocationPct:
        data.marketValueInr !== null && totalPricedMarketValueInr > 0
          ? round2((data.marketValueInr / totalPricedMarketValueInr) * 100)
          : null,
      costWeightPct:
        totalInvestedCapitalInr > 0
          ? round2((data.investedCapitalInr / totalInvestedCapitalInr) * 100)
          : 0,
      holdingsCount: data.holdingsCount,
    }))
    .sort((a, b) => (b.allocationPct ?? b.costWeightPct) - (a.allocationPct ?? a.costWeightPct));

  // Concentration & Risk Diagnostics
  const pricedSorted = holdings.filter((h) => h.allocationPct !== null);
  const topHolding = pricedSorted[0] ?? null;
  const top3WeightPct =
    pricedSorted.length > 0
      ? round2(pricedSorted.slice(0, 3).reduce((acc, h) => acc + (h.allocationPct ?? 0), 0))
      : null;

  const herfindahlIndex =
    pricedSorted.length > 0
      ? round2(
          pricedSorted.reduce((acc, h) => {
            const w = h.allocationPct ?? 0;
            return acc + w * w;
          }, 0),
        )
      : null;
  const effectiveHoldingsCount =
    herfindahlIndex !== null && herfindahlIndex > 0 ? round2(10000 / herfindahlIndex) : null;

  const topSector = sectorAllocations[0] ?? null;
  let concentrationLevel: PortfolioRiskMetrics['concentrationLevel'] = 'Unavailable';
  if (herfindahlIndex !== null && topHolding?.allocationPct !== null) {
    if (topHolding.allocationPct >= 30 || herfindahlIndex >= 2800) {
      concentrationLevel = 'Concentrated';
    } else if (topHolding.allocationPct >= 20 || herfindahlIndex >= 1800) {
      concentrationLevel = 'High';
    } else if (herfindahlIndex >= 1100) {
      concentrationLevel = 'Moderate';
    } else {
      concentrationLevel = 'Low';
    }
  }

  const riskFlags: PortfolioRiskFlag[] = [];
  if (hasUnpricedHoldings) {
    riskFlags.push({
      code: 'UNPRICED_EXPOSURE',
      severity: 'HIGH',
      title: `${unpricedHoldingsCount} Holding(s) Missing Verified Market Price`,
      detail: `${unpricedTickers.join(', ')} (${round2(unpricedInvestedCapitalInr).toLocaleString('en-IN')} INR cost) cannot be marked to market without fabricated estimates.`,
    });
  }
  if (topHolding && topHolding.allocationPct !== null && topHolding.allocationPct > 25) {
    riskFlags.push({
      code: 'SINGLE_STOCK_CONCENTRATION',
      severity: 'HIGH',
      title: `Single-Stock Concentration in ${topHolding.tickerLabel}`,
      detail: `${topHolding.tickerLabel} represents ${topHolding.allocationPct.toFixed(1)}% of priced market value (>25% single-position guideline).`,
    });
  }
  if (topSector && topSector.allocationPct !== null && topSector.allocationPct > 40) {
    riskFlags.push({
      code: 'SECTOR_CONCENTRATION',
      severity: 'MODERATE',
      title: `Sector Overweight: ${topSector.label}`,
      detail: `${topSector.label} accounts for ${topSector.allocationPct.toFixed(1)}% of priced portfolio weight.`,
    });
  }
  const lowScoringHoldings = holdings.filter(
    (h) => h.investmentScore.compositeScore !== null && h.investmentScore.compositeScore < 50,
  );
  if (lowScoringHoldings.length > 0) {
    riskFlags.push({
      code: 'LOW_INVESTMENT_SCORE_HOLDINGS',
      severity: 'MODERATE',
      title: `${lowScoringHoldings.length} Holding(s) Scoring Below 50/100`,
      detail: `${lowScoringHoldings.map((h) => `${h.tickerLabel} (${h.investmentScore.compositeScore}/100)`).join(', ')} warrant thesis review.`,
    });
  }
  const highLeverageHoldings = holdings.filter(
    (h) => h.debtToEquity !== null && h.debtToEquity > 1.0,
  );
  if (highLeverageHoldings.length > 0) {
    riskFlags.push({
      code: 'ELEVATED_LEVERAGE_EXPOSURE',
      severity: 'MODERATE',
      title: `${highLeverageHoldings.length} Holding(s) with Debt/Equity > 1.0x`,
      detail: `${highLeverageHoldings.map((h) => `${h.tickerLabel} (${h.debtToEquity?.toFixed(2)}x)`).join(', ')} carry elevated balance-sheet leverage.`,
    });
  }

  // Best & Worst Performers (priced active holdings only)
  const pricedPerformers: PerformerSummary[] = holdings
    .filter(
      (h): h is HoldingValuationPosition & {
        unrealizedPlInr: number;
        unrealizedPlPct: number;
        currentValueInr: number;
      } =>
        h.unrealizedPlInr !== null &&
        h.unrealizedPlPct !== null &&
        h.currentValueInr !== null,
    )
    .map((h) => ({
      companyId: h.companyId,
      companyName: h.companyName,
      tickerLabel: h.tickerLabel,
      unrealizedPlInr: h.unrealizedPlInr,
      unrealizedPlPct: h.unrealizedPlPct,
      currentValueInr: h.currentValueInr,
    }));

  const bestPerformers = [...pricedPerformers]
    .sort((a, b) => b.unrealizedPlPct - a.unrealizedPlPct)
    .slice(0, 3);
  const worstPerformers = [...pricedPerformers]
    .sort((a, b) => a.unrealizedPlPct - b.unrealizedPlPct)
    .slice(0, 3);

  const benchmarkComparison = buildNifty50BenchmarkComparison({
    mode: params.mode,
    asOfDate,
    cashFlows: hasUnpricedHoldings ? [] : allPortfolioCashFlows,
    currentMarketValueInr: hasUnpricedHoldings ? null : currentMarketValueInr,
    totalInvestedCapitalInr,
    portfolioXirrPct,
  });

  return {
    portfolioScopeId: params.portfolioScopeId,
    portfolioScopeLabel: params.portfolioScopeLabel,
    asOfDate,
    activeHoldingsCount: holdings.length,
    closedPositionsCount: closedPositions.length,
    transactionsCount: params.transactions.length,
    totalInvestedCapitalInr,
    currentMarketValueInr,
    pricedInvestedCapitalInr,
    unrealizedPlInr,
    unrealizedPlPct,
    realizedPlInr: totalRealizedPlInr,
    dividendIncomeInr: totalDividendIncomeInr,
    totalChargesPaidInr,
    totalNetReturnInr,
    totalNetReturnPct,
    portfolioXirrPct,
    xirrStatusNote,
    hasUnpricedHoldings,
    holdings,
    closedPositions,
    stockAllocations,
    sectorAllocations,
    riskMetrics: {
      concentrationLevel,
      herfindahlIndex,
      effectiveHoldingsCount,
      topHoldingName: topHolding?.tickerLabel ?? null,
      topHoldingWeightPct: topHolding?.allocationPct ?? null,
      top3WeightPct,
      topSectorName: topSector?.label ?? null,
      topSectorWeightPct: topSector?.allocationPct ?? null,
      pricedHoldingsCount,
      unpricedHoldingsCount,
      unpricedInvestedCapitalInr,
      riskFlags,
    },
    bestPerformers,
    worstPerformers,
    benchmarkComparison,
  };
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) on text cells
 * while preserving numeric fields unquoted/clean and null fields strictly blank.
 */
export function sanitizePortfolioCsvCell(
  value: string | number | null | undefined,
  isNumeric = false,
): string {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  if (isNumeric && typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function formatPortfolioHoldingsCsv(
  analytics: PortfolioAnalyticsSummary,
  mode: DashboardDataMode,
): string {
  const headers = [
    'Portfolio Scope',
    'Company Name',
    'Ticker',
    'ISIN',
    'Exchange',
    'Sector',
    'Quantity',
    'Avg Cost (INR)',
    'Invested Capital (INR)',
    'Verified LTP (INR)',
    'Price Data Tier',
    'Market Data Source',
    'Price Timestamp',
    'Current Value (INR)',
    'Unrealized P/L (INR)',
    'Unrealized P/L (%)',
    'Realized P/L (INR)',
    'Dividend Income (INR)',
    'XIRR (%)',
    'Allocation (%)',
    'Investment Score (/100)',
    'Investment Rating',
    'Data Mode',
  ];

  const lines = [headers.join(',')];
  for (const h of analytics.holdings) {
    lines.push(
      [
        sanitizePortfolioCsvCell(analytics.portfolioScopeLabel),
        sanitizePortfolioCsvCell(h.companyName),
        sanitizePortfolioCsvCell(h.tickerLabel),
        sanitizePortfolioCsvCell(h.isin),
        sanitizePortfolioCsvCell(h.primaryExchange),
        sanitizePortfolioCsvCell(h.sector),
        sanitizePortfolioCsvCell(h.quantity, true),
        sanitizePortfolioCsvCell(h.averageCostInr, true),
        sanitizePortfolioCsvCell(h.investedCapitalInr, true),
        sanitizePortfolioCsvCell(h.currentPriceInr, true),
        sanitizePortfolioCsvCell(h.priceDataTier),
        sanitizePortfolioCsvCell(h.marketDataSource),
        sanitizePortfolioCsvCell(h.marketDataUpdatedAt),
        sanitizePortfolioCsvCell(h.currentValueInr, true),
        sanitizePortfolioCsvCell(h.unrealizedPlInr, true),
        sanitizePortfolioCsvCell(h.unrealizedPlPct, true),
        sanitizePortfolioCsvCell(h.realizedPlInr, true),
        sanitizePortfolioCsvCell(h.dividendIncomeInr, true),
        sanitizePortfolioCsvCell(h.xirrPct, true),
        sanitizePortfolioCsvCell(h.allocationPct, true),
        sanitizePortfolioCsvCell(h.investmentScore.compositeScore, true),
        sanitizePortfolioCsvCell(h.investmentScore.rating),
        sanitizePortfolioCsvCell(mode === 'demo' ? 'DEMO' : 'LIVE'),
      ].join(','),
    );
  }
  return lines.join('\r\n');
}

export function formatPortfolioTransactionsCsv(
  transactions: ReadonlyArray<PortfolioTransactionRecord>,
  mode: DashboardDataMode,
): string {
  const headers = [
    'Transaction Date',
    'Portfolio',
    'Company Name',
    'Ticker',
    'Exchange',
    'Type',
    'Quantity',
    'Price (INR)',
    'Brokerage (INR)',
    'Taxes & Charges (INR)',
    'Gross Amount (INR)',
    'Net Cash Flow (INR)',
    'Corporate Action Ratio',
    'Notes',
    'Data Mode',
  ];

  const lines = [headers.join(',')];
  for (const tx of transactions) {
    const ratioStr =
      tx.splitRatioNumerator !== null && tx.splitRatioDenominator !== null
        ? `${tx.splitRatioNumerator}:${tx.splitRatioDenominator}`
        : '';
    lines.push(
      [
        sanitizePortfolioCsvCell(tx.transactionDate),
        sanitizePortfolioCsvCell(tx.portfolioName),
        sanitizePortfolioCsvCell(tx.companyName),
        sanitizePortfolioCsvCell(tx.tickerLabel),
        sanitizePortfolioCsvCell(tx.exchange),
        sanitizePortfolioCsvCell(tx.transactionType),
        sanitizePortfolioCsvCell(tx.quantity, true),
        sanitizePortfolioCsvCell(tx.priceInr, true),
        sanitizePortfolioCsvCell(tx.brokerageInr, true),
        sanitizePortfolioCsvCell(tx.taxesAndChargesInr, true),
        sanitizePortfolioCsvCell(tx.grossAmountInr, true),
        sanitizePortfolioCsvCell(tx.netCashFlowInr, true),
        sanitizePortfolioCsvCell(ratioStr),
        sanitizePortfolioCsvCell(tx.notes),
        sanitizePortfolioCsvCell(mode === 'demo' ? 'DEMO' : 'LIVE'),
      ].join(','),
    );
  }
  return lines.join('\r\n');
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeHeaderKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function parsePortfolioCsvImport(
  csvText: string,
  companies: ReadonlyArray<PortfolioCompanyOption>,
): PortfolioCsvImportPreviewResponse {
  const rawLines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length < 2) {
    return {
      totalRows: 0,
      validRowsCount: 0,
      invalidRowsCount: 0,
      rows: [],
    };
  }

  const headers = splitCsvLine(rawLines[0]).map(normalizeHeaderKey);
  const findCol = (...candidates: string[]): number =>
    headers.findIndex((h) => candidates.includes(h));

  const idxTicker = findCol('ticker', 'symbol', 'nsesymbol', 'bsescripcode', 'isin', 'stock');
  const idxExchange = findCol('exchange');
  const idxType = findCol('type', 'transactiontype', 'txtype', 'action');
  const idxDate = findCol('date', 'transactiondate', 'txdate');
  const idxQty = findCol('quantity', 'qty', 'shares');
  const idxPrice = findCol('price', 'priceinr', 'rate');
  const idxBrokerage = findCol('brokerage', 'brokerageinr');
  const idxTaxes = findCol('charges', 'taxes', 'taxesandcharges', 'taxesandchargesinr');
  const idxGross = findCol('grossamount', 'grossamountinr', 'amount', 'dividend');
  const idxRatio = findCol('ratio', 'splitratio', 'corporateactionratio');
  const idxNotes = findCol('notes', 'note', 'remarks');

  const companyByKey = new Map<string, PortfolioCompanyOption>();
  for (const c of companies) {
    companyByKey.set(c.isin.toUpperCase(), c);
    if (c.nseSymbol) companyByKey.set(c.nseSymbol.toUpperCase(), c);
    if (c.bseScripCode) companyByKey.set(c.bseScripCode.toUpperCase(), c);
    companyByKey.set(c.id.toUpperCase(), c);
  }

  const rows: PortfolioCsvImportPreviewRow[] = [];
  const dataLines = rawLines.slice(1, 201); // bounded safety cap of 200 rows per import

  for (let i = 0; i < dataLines.length; i += 1) {
    const cells = splitCsvLine(dataLines[i]);
    const getCell = (idx: number): string => (idx >= 0 && idx < cells.length ? cells[idx] : '');

    const rawTicker = getCell(idxTicker).replace(/^'/, '').trim();
    const matched = rawTicker ? (companyByKey.get(rawTicker.toUpperCase()) ?? null) : null;

    const rawExchange = getCell(idxExchange).toUpperCase();
    const exchange: ExchangeCode | null =
      rawExchange === 'NSE' || rawExchange === 'BSE'
        ? rawExchange
        : matched?.primaryExchange ?? null;

    const rawType = getCell(idxType).toUpperCase() as PortfolioTransactionType;
    const transactionType = VALID_TX_TYPES.has(rawType) ? rawType : null;
    const transactionDate = getCell(idxDate);

    const quantity = parseFiniteNum(getCell(idxQty));
    const priceInr = parseFiniteNum(getCell(idxPrice));
    const brokerageInr = parseFiniteNum(getCell(idxBrokerage)) ?? 0;
    const taxesAndChargesInr = parseFiniteNum(getCell(idxTaxes)) ?? 0;
    const grossAmountInr = parseFiniteNum(getCell(idxGross));

    let splitRatioNumerator: number | null = null;
    let splitRatioDenominator: number | null = null;
    const ratioText = getCell(idxRatio);
    if (ratioText && ratioText.includes(':')) {
      const [nStr, dStr] = ratioText.split(':');
      splitRatioNumerator = parseFiniteNum(nStr);
      splitRatioDenominator = parseFiniteNum(dStr);
    }

    const rowErrors: string[] = [];
    if (!matched) {
      rowErrors.push(
        rawTicker
          ? `Unknown NSE/BSE ticker or ISIN "${rawTicker}".`
          : 'Missing ticker or ISIN column.',
      );
    }
    if (!transactionType) {
      rowErrors.push('Invalid transaction type (use BUY, SELL, DIVIDEND, SPLIT, BONUS, or RIGHTS).');
    }

    let validatedPayload: CreateTransactionPayload | null = null;
    if (matched && transactionType && exchange) {
      const validation = validateTransactionPayload({
        companyId: matched.id,
        exchange,
        transactionType,
        transactionDate,
        quantity,
        priceInr,
        brokerageInr,
        taxesAndChargesInr,
        grossAmountInr,
        splitRatioNumerator,
        splitRatioDenominator,
        notes: getCell(idxNotes) || null,
      });
      if (!validation.valid) {
        rowErrors.push(...validation.errors);
      } else {
        validatedPayload = validation.payload;
      }
    } else if (!isValidIsoDateString(transactionDate)) {
      rowErrors.push('Invalid date (expected YYYY-MM-DD).');
    }

    rows.push({
      rowNumber: i + 2,
      rawTickerOrIsin: rawTicker,
      matchedCompanyId: matched?.id ?? null,
      matchedCompanyName: matched?.companyName ?? null,
      matchedTicker: matched ? (matched.nseSymbol ?? matched.bseScripCode ?? matched.isin) : null,
      exchange,
      transactionType,
      transactionDate: transactionDate || null,
      quantity: validatedPayload?.quantity ?? quantity,
      priceInr: validatedPayload?.priceInr ?? priceInr,
      brokerageInr: validatedPayload?.brokerageInr ?? brokerageInr,
      taxesAndChargesInr: validatedPayload?.taxesAndChargesInr ?? taxesAndChargesInr,
      grossAmountInr: validatedPayload?.grossAmountInr ?? grossAmountInr,
      splitRatioNumerator: validatedPayload?.splitRatioNumerator ?? splitRatioNumerator,
      splitRatioDenominator: validatedPayload?.splitRatioDenominator ?? splitRatioDenominator,
      notes: validatedPayload?.notes ?? (getCell(idxNotes) || null),
      valid: rowErrors.length === 0,
      errors: rowErrors,
    });
  }

  const validRowsCount = rows.filter((r) => r.valid).length;
  return {
    totalRows: rows.length,
    validRowsCount,
    invalidRowsCount: rows.length - validRowsCount,
    rows,
  };
}

export function toPortfolioCompanyOption(row: ScreenerStockRow): PortfolioCompanyOption {
  return {
    id: row.id,
    isin: row.isin,
    nseSymbol: row.nseSymbol,
    bseScripCode: row.bseScripCode,
    primaryExchange: row.primaryExchange,
    companyName: row.companyName,
    sector: row.sector,
    industry: row.industry,
    lastPriceInr: row.lastPriceInr,
    priceDataTier: row.priceDataTier,
    marketDataSource: row.marketDataSource,
    marketDataUpdatedAt: row.marketDataUpdatedAt,
    debtToEquity: row.debtToEquity,
    isDemo: row.isDemo,
  };
}

export function buildDemoSeedPortfolios(): {
  portfolios: PortfolioRecord[];
  transactions: PortfolioTransactionRecord[];
} {
  const corePortfolio: PortfolioRecord = {
    id: 'demo-portfolio-core',
    name: 'Core Compounders',
    description: 'Long-term quality & cash-generative NSE/BSE core holdings (DEMO).',
    benchmarkSymbol: 'NIFTY 50',
    isDefault: true,
    storageMode: 'demo-session',
    createdAt: '2022-05-18T10:00:00+05:30',
    updatedAt: '2026-11-25T15:30:00+05:30',
    isDemo: true,
  };

  const satellitePortfolio: PortfolioRecord = {
    id: 'demo-portfolio-satellite',
    name: 'Midcap Satellite',
    description: 'High-growth mid/small-cap industrial and digital compounders (DEMO).',
    benchmarkSymbol: 'NIFTY 50',
    isDefault: false,
    storageMode: 'demo-session',
    createdAt: '2023-04-12T10:00:00+05:30',
    updatedAt: '2026-11-25T15:30:00+05:30',
    isDemo: true,
  };

  const makeTx = (
    id: string,
    portfolio: PortfolioRecord,
    companyId: string,
    companyName: string,
    tickerLabel: string,
    exchange: ExchangeCode,
    transactionType: PortfolioTransactionType,
    transactionDate: string,
    opts: {
      quantity?: number | null;
      priceInr?: number | null;
      brokerageInr?: number;
      taxesAndChargesInr?: number;
      grossAmountInr?: number | null;
      splitRatioNumerator?: number | null;
      splitRatioDenominator?: number | null;
      notes?: string | null;
    },
  ): PortfolioTransactionRecord => {
    const brokerageInr = opts.brokerageInr ?? 0;
    const taxesAndChargesInr = opts.taxesAndChargesInr ?? 0;
    const quantity = opts.quantity ?? null;
    const priceInr = opts.priceInr ?? null;
    const grossAmountInr =
      opts.grossAmountInr !== undefined
        ? opts.grossAmountInr
        : quantity !== null && priceInr !== null
          ? round2(quantity * priceInr)
          : null;

    return {
      id,
      portfolioId: portfolio.id,
      portfolioName: portfolio.name,
      companyId,
      companyName,
      tickerLabel,
      exchange,
      transactionType,
      transactionDate,
      quantity,
      priceInr,
      brokerageInr,
      taxesAndChargesInr,
      grossAmountInr,
      netCashFlowInr: computeNetCashFlowInr({
        transactionType,
        quantity,
        priceInr,
        brokerageInr,
        taxesAndChargesInr,
        grossAmountInr,
      }),
      splitRatioNumerator: opts.splitRatioNumerator ?? null,
      splitRatioDenominator: opts.splitRatioDenominator ?? null,
      notes: opts.notes ?? null,
      createdAt: `${transactionDate}T11:30:00+05:30`,
      isDemo: true,
    };
  };

  const transactions: PortfolioTransactionRecord[] = [
    // Core Compounders (TCS NSE, Cummins India NSE, Accelya Solutions BSE)
    makeTx('demo-tx-1', corePortfolio, 'demo-tcs', 'Tata Consultancy Services Ltd.', 'TCS', 'NSE', 'BUY', '2022-05-18', {
      quantity: 40,
      priceInr: 3120,
      brokerageInr: 62,
      taxesAndChargesInr: 148,
      notes: 'Initial core IT services tranche (DEMO)',
    }),
    makeTx('demo-tx-2', corePortfolio, 'demo-cummins', 'Cummins India Ltd.', 'CUMMINSIND', 'NSE', 'BUY', '2023-01-12', {
      quantity: 60,
      priceInr: 1580,
      brokerageInr: 45,
      taxesAndChargesInr: 120,
      notes: 'Industrial powergen & data-center backup entry (DEMO)',
    }),
    makeTx('demo-tx-3', corePortfolio, 'demo-tcs', 'Tata Consultancy Services Ltd.', 'TCS', 'NSE', 'DIVIDEND', '2024-07-15', {
      grossAmountInr: 3000,
      taxesAndChargesInr: 300,
      notes: 'Special + final dividend credit (DEMO)',
    }),
    makeTx('demo-tx-4', corePortfolio, 'demo-bse-accelya', 'Accelya Solutions India Ltd.', '532268', 'BSE', 'BUY', '2024-09-10', {
      quantity: 65,
      priceInr: 1685,
      brokerageInr: 48,
      taxesAndChargesInr: 118,
      notes: 'High-dividend aviation SaaS allocation on BSE (DEMO)',
    }),
    makeTx('demo-tx-5', corePortfolio, 'demo-tcs', 'Tata Consultancy Services Ltd.', 'TCS', 'NSE', 'BUY', '2025-02-10', {
      quantity: 15,
      priceInr: 3780,
      brokerageInr: 28,
      taxesAndChargesInr: 68,
      notes: 'Systematic tranche addition (DEMO)',
    }),
    makeTx('demo-tx-6', corePortfolio, 'demo-cummins', 'Cummins India Ltd.', 'CUMMINSIND', 'NSE', 'DIVIDEND', '2025-08-14', {
      grossAmountInr: 2280,
      taxesAndChargesInr: 228,
      notes: 'Final dividend payout (DEMO)',
    }),
    makeTx('demo-tx-7', corePortfolio, 'demo-cummins', 'Cummins India Ltd.', 'CUMMINSIND', 'NSE', 'SELL', '2025-11-18', {
      quantity: 15,
      priceInr: 3290,
      brokerageInr: 24,
      taxesAndChargesInr: 62,
      notes: 'Partial position trim after re-rating (DEMO)',
    }),
    makeTx('demo-tx-8', corePortfolio, 'demo-tcs', 'Tata Consultancy Services Ltd.', 'TCS', 'NSE', 'DIVIDEND', '2026-07-18', {
      grossAmountInr: 4200,
      taxesAndChargesInr: 420,
      notes: 'FY26 dividend credit (DEMO)',
    }),
    makeTx('demo-tx-9', corePortfolio, 'demo-bse-accelya', 'Accelya Solutions India Ltd.', '532268', 'BSE', 'DIVIDEND', '2026-09-10', {
      grossAmountInr: 2600,
      taxesAndChargesInr: 260,
      notes: 'High payout dividend received (DEMO)',
    }),

    // Midcap Satellite (Persistent Systems NSE with 2:1 Split, Kalpataru Projects BSE with 1:4 Bonus)
    makeTx('demo-tx-10', satellitePortfolio, 'demo-persistent', 'Persistent Systems Ltd.', 'PERSISTENT', 'NSE', 'BUY', '2023-04-12', {
      quantity: 20,
      priceInr: 4400,
      brokerageInr: 42,
      taxesAndChargesInr: 105,
      notes: 'Pre-split digital engineering entry (DEMO)',
    }),
    makeTx('demo-tx-11', satellitePortfolio, 'demo-kpil', 'Kalpataru Projects International Ltd.', 'KPIL', 'BSE', 'BUY', '2024-02-14', {
      quantity: 80,
      priceInr: 990,
      brokerageInr: 32,
      taxesAndChargesInr: 80,
      notes: 'Power T&D orderbook play on BSE (DEMO)',
    }),
    makeTx('demo-tx-12', satellitePortfolio, 'demo-persistent', 'Persistent Systems Ltd.', 'PERSISTENT', 'NSE', 'SPLIT', '2024-04-01', {
      splitRatioNumerator: 2,
      splitRatioDenominator: 1,
      notes: '2:1 stock split adjustment (FV Rs 10 to Rs 5) (DEMO)',
    }),
    makeTx('demo-tx-13', satellitePortfolio, 'demo-kpil', 'Kalpataru Projects International Ltd.', 'KPIL', 'BSE', 'BONUS', '2025-03-18', {
      splitRatioNumerator: 1,
      splitRatioDenominator: 4,
      notes: '1:4 bonus share allotment (DEMO)',
    }),
    makeTx('demo-tx-14', satellitePortfolio, 'demo-persistent', 'Persistent Systems Ltd.', 'PERSISTENT', 'NSE', 'SELL', '2025-06-18', {
      quantity: 10,
      priceInr: 5100,
      brokerageInr: 24,
      taxesAndChargesInr: 68,
      notes: 'Booked partial post-split profit (DEMO)',
    }),
    makeTx('demo-tx-15', satellitePortfolio, 'demo-persistent', 'Persistent Systems Ltd.', 'PERSISTENT', 'NSE', 'DIVIDEND', '2026-08-04', {
      grossAmountInr: 960,
      taxesAndChargesInr: 96,
      notes: 'Annual dividend payout (DEMO)',
    }),
  ];

  return {
    portfolios: [corePortfolio, satellitePortfolio],
    transactions,
  };
}
