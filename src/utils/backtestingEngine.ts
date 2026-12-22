import crypto from 'node:crypto';
import type { DashboardDataMode } from '../types/market.ts';
import type { OpportunityCategory } from '../types/opportunityDesk.ts';
import type {
  AnnualReturnRow,
  BacktestBenchmarkSymbol,
  BacktestEquityPoint,
  BacktestPerformanceMetrics,
  BacktestRunResult,
  BacktestStrategyConfig,
  BacktestTradeRecord,
  BenchmarkSeriesPoint,
  LiquidityConstraintConfig,
  MarketRegimeBreakdown,
  MarketRegimeType,
  OutOfSampleValidationResult,
  PitFinancialSnapshot,
  PointInTimeUniverseSecurity,
  StrategyPresetDefinition,
  StrategyValidationFlag,
  TransactionCostConfig,
  WalkForwardFoldResult,
} from '../types/backtesting.ts';

export const DEFAULT_INDIAN_EQUITY_COSTS: TransactionCostConfig = {
  brokerageBps: 5, // 0.05% delivery brokerage assumption
  sttDeliveryBps: 10, // 0.10% STT on delivery buy & sell
  stampDutyBuyBps: 1.5, // 0.015% buy-side stamp duty
  exchangeAndSebiFeesBps: 0.35, // NSE/BSE + SEBI turnover fees
  gstOnBrokeragePct: 18, // 18% GST on brokerage + exchange charges
  slippageBps: 10, // 0.10% one-way estimated execution slippage
  stcgTaxPct: 20, // India equity STCG (<365 days)
  ltcgTaxPct: 12.5, // India equity LTCG (>=365 days)
  ltcgExemptionInr: 125_000,
};

export const DEFAULT_LIQUIDITY_CONSTRAINTS: LiquidityConstraintConfig = {
  minAvgDailyValueCr: 5,
  maxAdtvParticipationPct: 5,
};

function makeBaseConfig(
  category: OpportunityCategory,
  label: string,
  overrides: Partial<BacktestStrategyConfig>,
): BacktestStrategyConfig {
  return {
    strategyCategory: category,
    label,
    horizon: '3_5_YEARS',
    startDate: '2022-01-31',
    endDate: '2025-12-31',
    initialCapitalInr: 1_000_000,
    rebalanceFrequency: 'QUARTERLY',
    positionSizing: 'EQUAL_WEIGHT',
    maxPositions: 6,
    maxPositionWeightPct: 25,
    maxSectorWeightPct: 40,
    maxPortfolioDrawdownHaltPct: 30,
    minCompositeScore: 60,
    minMarginOfSafetyPct: 0,
    maxDebtToEquity: 1.0,
    stopLossPct: null,
    takeProfitPct: null,
    maxHoldingDays: null,
    benchmarkSymbol: 'NIFTY 500 TRI',
    riskFreeRatePct: 6.5,
    inSampleSplitPct: 70,
    walkForwardWindows: 3,
    reinvestDividends: true,
    includeCorporateActions: true,
    enforcePointInTime: true,
    includeDelisted: true,
    costs: { ...DEFAULT_INDIAN_EQUITY_COSTS },
    liquidity: { ...DEFAULT_LIQUIDITY_CONSTRAINTS },
    ...overrides,
  };
}

export const STRATEGY_PRESETS: ReadonlyArray<StrategyPresetDefinition> = [
  {
    category: 'SHORT_TERM',
    name: 'Short-Term Opportunities',
    description: 'Tactical 0–3 month catalysts with tight stop-loss, high liquidity filter, and monthly rebalance.',
    recommendedBenchmark: 'NIFTY 50 TRI',
    recommendedHorizon: '0_3_MONTHS',
    defaultConfig: makeBaseConfig('SHORT_TERM', 'Short-Term Opportunities', {
      horizon: '0_3_MONTHS',
      rebalanceFrequency: 'MONTHLY',
      stopLossPct: 10,
      takeProfitPct: 22,
      maxHoldingDays: 95,
      minCompositeScore: 58,
      benchmarkSymbol: 'NIFTY 50 TRI',
    }),
  },
  {
    category: 'SWING',
    name: 'Swing Opportunities',
    description: 'Medium-term 3–12 month momentum + quality setups with disciplined drawdown halts.',
    recommendedBenchmark: 'NIFTY MIDCAP 150 TRI',
    recommendedHorizon: '3_12_MONTHS',
    defaultConfig: makeBaseConfig('SWING', 'Swing Opportunities', {
      horizon: '3_12_MONTHS',
      rebalanceFrequency: 'MONTHLY',
      stopLossPct: 14,
      takeProfitPct: 32,
      maxHoldingDays: 240,
      minCompositeScore: 60,
      benchmarkSymbol: 'NIFTY MIDCAP 150 TRI',
    }),
  },
  {
    category: 'LONG_TERM_COMPOUNDERS',
    name: 'Long-Term Compounders',
    description: 'High-ROCE, low-leverage businesses held through cycles with semi-annual rebalancing.',
    recommendedBenchmark: 'NIFTY 50 TRI',
    recommendedHorizon: '5_PLUS_YEARS',
    defaultConfig: makeBaseConfig('LONG_TERM_COMPOUNDERS', 'Long-Term Compounders', {
      horizon: '5_PLUS_YEARS',
      rebalanceFrequency: 'SEMI_ANNUAL',
      positionSizing: 'CONVICTION_WEIGHTED',
      minCompositeScore: 70,
      maxDebtToEquity: 0.6,
      benchmarkSymbol: 'NIFTY 50 TRI',
    }),
  },
  {
    category: 'MULTIBAGGER_WATCHLIST',
    name: 'Multibagger Watchlist',
    description: 'Small/mid-cap high-growth compounders benchmarked against Nifty Smallcap 250 TRI.',
    recommendedBenchmark: 'NIFTY SMALLCAP 250 TRI',
    recommendedHorizon: '5_PLUS_YEARS',
    defaultConfig: makeBaseConfig('MULTIBAGGER_WATCHLIST', 'Multibagger Watchlist', {
      horizon: '5_PLUS_YEARS',
      rebalanceFrequency: 'QUARTERLY',
      positionSizing: 'VOLATILITY_TARGET',
      minCompositeScore: 65,
      maxDebtToEquity: 0.8,
      maxPositionWeightPct: 20,
      benchmarkSymbol: 'NIFTY SMALLCAP 250 TRI',
    }),
  },
  {
    category: 'UNDERVALUED',
    name: 'Undervalued Stocks',
    description: 'Margin-of-safety value screen requiring positive discount to intrinsic value.',
    recommendedBenchmark: 'NIFTY 500 TRI',
    recommendedHorizon: '3_5_YEARS',
    defaultConfig: makeBaseConfig('UNDERVALUED', 'Undervalued Stocks', {
      horizon: '3_5_YEARS',
      rebalanceFrequency: 'QUARTERLY',
      minCompositeScore: 62,
      minMarginOfSafetyPct: 12,
      maxDebtToEquity: 0.9,
      benchmarkSymbol: 'NIFTY 500 TRI',
    }),
  },
  {
    category: 'DIVIDEND',
    name: 'Dividend Opportunities',
    description: 'Cash-generative dividend payers modeling full dividend reinvestment.',
    recommendedBenchmark: 'NIFTY 50 TRI',
    recommendedHorizon: '3_5_YEARS',
    defaultConfig: makeBaseConfig('DIVIDEND', 'Dividend Opportunities', {
      horizon: '3_5_YEARS',
      rebalanceFrequency: 'ANNUAL',
      minCompositeScore: 60,
      maxDebtToEquity: 0.8,
      reinvestDividends: true,
      benchmarkSymbol: 'NIFTY 50 TRI',
    }),
  },
  {
    category: 'TURNAROUND',
    name: 'Turnaround Opportunities',
    description: 'Higher-risk recovery candidates explicitly testing delisting and stop-loss outcomes.',
    recommendedBenchmark: 'NIFTY MIDCAP 150 TRI',
    recommendedHorizon: '1_3_YEARS',
    defaultConfig: makeBaseConfig('TURNAROUND', 'Turnaround Opportunities', {
      horizon: '1_3_YEARS',
      rebalanceFrequency: 'QUARTERLY',
      stopLossPct: 22,
      minCompositeScore: 45,
      maxDebtToEquity: 1.8,
      maxPositionWeightPct: 18,
      benchmarkSymbol: 'NIFTY MIDCAP 150 TRI',
    }),
  },
];

export function getStrategyPreset(category: OpportunityCategory): StrategyPresetDefinition {
  return (
    STRATEGY_PRESETS.find((p) => p.category === category) ?? STRATEGY_PRESETS[2]!
  );
}

export function validateBacktestConfig(raw: Partial<BacktestStrategyConfig>): string[] {
  const errors: string[] = [];
  if (raw.initialCapitalInr !== undefined && (!Number.isFinite(raw.initialCapitalInr) || raw.initialCapitalInr < 10_000)) {
    errors.push('Initial capital must be at least ₹10,000.');
  }
  if (raw.startDate && raw.endDate && raw.startDate >= raw.endDate) {
    errors.push('Start date must precede end date.');
  }
  if (raw.maxPositions !== undefined && (raw.maxPositions < 1 || raw.maxPositions > 50)) {
    errors.push('Max positions must be between 1 and 50.');
  }
  if (raw.maxPositionWeightPct !== undefined && (raw.maxPositionWeightPct < 5 || raw.maxPositionWeightPct > 100)) {
    errors.push('Max position weight must be between 5% and 100%.');
  }
  if (raw.maxSectorWeightPct !== undefined && (raw.maxSectorWeightPct < 10 || raw.maxSectorWeightPct > 100)) {
    errors.push('Max sector weight must be between 10% and 100%.');
  }
  if (raw.inSampleSplitPct !== undefined && (raw.inSampleSplitPct < 40 || raw.inSampleSplitPct > 85)) {
    errors.push('In-sample split must be between 40% and 85%.');
  }
  if (raw.walkForwardWindows !== undefined && (raw.walkForwardWindows < 2 || raw.walkForwardWindows > 6)) {
    errors.push('Walk-forward windows must be between 2 and 6.');
  }
  if (raw.stopLossPct !== undefined && raw.stopLossPct !== null && (raw.stopLossPct <= 0 || raw.stopLossPct >= 95)) {
    errors.push('Stop loss must be between 0% and 95%.');
  }
  return errors;
}

export function computeImmutableIdeaHash(parts: ReadonlyArray<string | number | null | undefined>): string {
  const canonical = parts.map((p) => String(p ?? '').trim()).join('|');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * Strictly enforces point-in-time availability & survivorship-bias-free universe membership.
 * Zero look-ahead: only financial snapshots published ON OR BEFORE `asOfDate` are visible.
 */
export function filterPointInTimeUniverse(
  universe: ReadonlyArray<PointInTimeUniverseSecurity>,
  asOfDate: string,
  options: {
    enforcePointInTime: boolean;
    includeDelisted: boolean;
  },
): Array<{
  security: PointInTimeUniverseSecurity;
  pitSnapshot: PitFinancialSnapshot | null;
}> {
  const result: Array<{
    security: PointInTimeUniverseSecurity;
    pitSnapshot: PitFinancialSnapshot | null;
  }> = [];

  for (const sec of universe) {
    if (sec.listingDate > asOfDate) continue;
    if (!options.includeDelisted && sec.delistedDate !== null) continue;
    if (sec.delistedDate !== null && sec.delistedDate < asOfDate) continue;

    const eligibleSnapshots = options.enforcePointInTime
      ? sec.financialSnapshots.filter((s) => s.publishedAt <= asOfDate)
      : sec.financialSnapshots;

    eligibleSnapshots.sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
    const latest = eligibleSnapshots.length > 0 ? eligibleSnapshots[eligibleSnapshots.length - 1]! : null;
    result.push({ security: sec, pitSnapshot: latest });
  }
  return result;
}

export function computeTradeFrictionCosts(
  notionalInr: number,
  side: 'BUY' | 'SELL',
  costs: TransactionCostConfig,
): {
  totalCostInr: number;
  slippageInr: number;
  brokerageAndStatutoryInr: number;
} {
  if (!Number.isFinite(notionalInr) || notionalInr <= 0) {
    return { totalCostInr: 0, slippageInr: 0, brokerageAndStatutoryInr: 0 };
  }
  const brokerage = notionalInr * (costs.brokerageBps / 10_000);
  const stt = notionalInr * (costs.sttDeliveryBps / 10_000);
  const stampDuty = side === 'BUY' ? notionalInr * (costs.stampDutyBuyBps / 10_000) : 0;
  const exFees = notionalInr * (costs.exchangeAndSebiFeesBps / 10_000);
  const gst = (brokerage + exFees) * (costs.gstOnBrokeragePct / 100);
  const slippageInr = notionalInr * (costs.slippageBps / 10_000);
  const brokerageAndStatutoryInr = brokerage + stt + stampDuty + exFees + gst;
  return {
    totalCostInr: Number((brokerageAndStatutoryInr + slippageInr).toFixed(2)),
    slippageInr: Number(slippageInr.toFixed(2)),
    brokerageAndStatutoryInr: Number(brokerageAndStatutoryInr.toFixed(2)),
  };
}

function daysBetween(startIso: string, endIso: string): number {
  const diff = Date.parse(endIso) - Date.parse(startIso);
  return Math.max(0, Math.round(diff / 86_400_000));
}

function round2(n: number | null): number | null {
  if (n === null || !Number.isFinite(n)) return null;
  return Number(n.toFixed(2));
}

function stdDev(values: ReadonlyArray<number>): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function shouldRebalance(
  index: number,
  date: string,
  prevDate: string | null,
  freq: BacktestStrategyConfig['rebalanceFrequency'],
): boolean {
  if (index === 0) return true;
  if (freq === 'NONE' || !prevDate) return false;
  if (freq === 'MONTHLY') return date.slice(0, 7) !== prevDate.slice(0, 7);
  const month = Number(date.slice(5, 7));
  const prevMonth = Number(prevDate.slice(5, 7));
  if (month === prevMonth && date.slice(0, 4) === prevDate.slice(0, 4)) return false;
  if (freq === 'QUARTERLY') return Math.floor((month - 1) / 3) !== Math.floor((prevMonth - 1) / 3) || date.slice(0, 4) !== prevDate.slice(0, 4);
  if (freq === 'SEMI_ANNUAL') return (month <= 6 ? 1 : 2) !== (prevMonth <= 6 ? 1 : 2) || date.slice(0, 4) !== prevDate.slice(0, 4);
  return date.slice(0, 4) !== prevDate.slice(0, 4);
}

function classifyRegimes(benchmark: ReadonlyArray<BenchmarkSeriesPoint>): Map<string, MarketRegimeType> {
  const map = new Map<string, MarketRegimeType>();
  for (let i = 0; i < benchmark.length; i++) {
    const curr = benchmark[i]!;
    if (i < 3) {
      map.set(curr.tradeDate, 'SIDEWAYS');
      continue;
    }
    const lookback = benchmark[i - 3]!;
    const retPct =
      lookback.totalReturnIndex > 0
        ? ((curr.totalReturnIndex - lookback.totalReturnIndex) / lookback.totalReturnIndex) * 100
        : 0;
    if (retPct >= 5) {
      map.set(curr.tradeDate, 'BULLISH');
    } else if (retPct <= -5) {
      map.set(curr.tradeDate, 'BEARISH');
    } else {
      map.set(curr.tradeDate, 'SIDEWAYS');
    }
  }
  return map;
}

export function computePerformanceMetricsFromSeries(params: {
  equityCurve: ReadonlyArray<BacktestEquityPoint>;
  trades: ReadonlyArray<BacktestTradeRecord>;
  initialCapitalInr: number;
  riskFreeRatePct: number;
  totalCostsInr: number;
  totalTaxesInr: number;
  totalDividendsInr: number;
  tradedNotionalInr: number;
  periodsPerYear: number;
}): BacktestPerformanceMetrics {
  const { equityCurve, trades, initialCapitalInr, riskFreeRatePct, periodsPerYear } = params;
  if (equityCurve.length < 2) {
    return {
      cagrPct: null,
      totalReturnPct: null,
      benchmarkCagrPct: null,
      benchmarkTotalReturnPct: null,
      excessReturnPct: null,
      alphaPct: null,
      beta: null,
      winRatePct: null,
      maxDrawdownPct: null,
      benchmarkMaxDrawdownPct: null,
      sharpeRatio: null,
      sortinoRatio: null,
      profitFactor: null,
      avgWinPct: null,
      avgLossPct: null,
      tradeCount: trades.length,
      winningTrades: trades.filter((t) => t.outcome === 'WINNER').length,
      losingTrades: trades.filter((t) => t.outcome === 'LOSER').length,
      delistedTradesCount: trades.filter((t) => t.exitReason === 'DELISTED').length,
      annualizedTurnoverPct: null,
      endingCapitalInr: equityCurve[0]?.strategyEquityInr ?? initialCapitalInr,
      totalCostsInr: Number(params.totalCostsInr.toFixed(2)),
      totalTaxesInr: Number(params.totalTaxesInr.toFixed(2)),
      totalDividendsInr: Number(params.totalDividendsInr.toFixed(2)),
      costDragPct: null,
    };
  }

  const first = equityCurve[0]!;
  const last = equityCurve[equityCurve.length - 1]!;
  const elapsedDays = Math.max(1, daysBetween(first.date, last.date));
  const years = elapsedDays / 365.25;

  const totalReturnPct = ((last.strategyEquityInr - first.strategyEquityInr) / first.strategyEquityInr) * 100;
  const benchTotalReturnPct = ((last.benchmarkIndexed - first.benchmarkIndexed) / first.benchmarkIndexed) * 100;

  const cagrPct =
    years > 0 && last.strategyEquityInr > 0 && first.strategyEquityInr > 0
      ? (Math.pow(last.strategyEquityInr / first.strategyEquityInr, 1 / years) - 1) * 100
      : null;
  const benchCagrPct =
    years > 0 && last.benchmarkIndexed > 0 && first.benchmarkIndexed > 0
      ? (Math.pow(last.benchmarkIndexed / first.benchmarkIndexed, 1 / years) - 1) * 100
      : null;

  const stratRets: number[] = [];
  const benchRets: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const p = equityCurve[i - 1]!;
    const c = equityCurve[i]!;
    stratRets.push(p.strategyEquityInr > 0 ? (c.strategyEquityInr - p.strategyEquityInr) / p.strategyEquityInr : 0);
    benchRets.push(p.benchmarkIndexed > 0 ? (c.benchmarkIndexed - p.benchmarkIndexed) / p.benchmarkIndexed : 0);
  }

  const rfPerPeriod = Math.pow(1 + riskFreeRatePct / 100, 1 / periodsPerYear) - 1;
  const excessRets = stratRets.map((r) => r - rfPerPeriod);
  const avgExcess = excessRets.reduce((a, b) => a + b, 0) / excessRets.length;
  const vol = stdDev(stratRets);
  const sharpeRatio = vol > 0 ? (avgExcess / vol) * Math.sqrt(periodsPerYear) : null;

  const downsideDiffs = stratRets
    .map((r) => Math.min(0, r - rfPerPeriod))
    .map((d) => d * d);
  const downsideDev = Math.sqrt(downsideDiffs.reduce((a, b) => a + b, 0) / Math.max(1, downsideDiffs.length));
  const sortinoRatio = downsideDev > 0 ? (avgExcess / downsideDev) * Math.sqrt(periodsPerYear) : null;

  const meanBench = benchRets.reduce((a, b) => a + b, 0) / benchRets.length;
  const meanStrat = stratRets.reduce((a, b) => a + b, 0) / stratRets.length;
  let cov = 0;
  let varBench = 0;
  for (let i = 0; i < stratRets.length; i++) {
    cov += (stratRets[i]! - meanStrat) * (benchRets[i]! - meanBench);
    varBench += (benchRets[i]! - meanBench) ** 2;
  }
  const beta = varBench > 0 ? cov / varBench : null;
  const alphaPct =
    cagrPct !== null && benchCagrPct !== null && beta !== null
      ? cagrPct - (riskFreeRatePct + beta * (benchCagrPct - riskFreeRatePct))
      : null;

  const maxDrawdownPct = Math.min(...equityCurve.map((p) => p.strategyDrawdownPct));
  const benchmarkMaxDrawdownPct = Math.min(...equityCurve.map((p) => p.benchmarkDrawdownPct));

  const winners = trades.filter((t) => t.outcome === 'WINNER');
  const losers = trades.filter((t) => t.outcome === 'LOSER');
  const grossProfit = winners.reduce((a, t) => a + Math.max(0, t.netPnlInr), 0);
  const grossLoss = losers.reduce((a, t) => a + Math.abs(Math.min(0, t.netPnlInr)), 0);
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 9.99 : null;
  const winRatePct = trades.length > 0 ? (winners.length / trades.length) * 100 : null;
  const avgWinPct = winners.length > 0 ? winners.reduce((a, t) => a + t.netReturnPct, 0) / winners.length : null;
  const avgLossPct = losers.length > 0 ? losers.reduce((a, t) => a + t.netReturnPct, 0) / losers.length : null;
  const avgCapital =
    equityCurve.reduce((a, p) => a + p.strategyEquityInr, 0) / equityCurve.length;
  const annualizedTurnoverPct =
    years > 0 && avgCapital > 0 ? (params.tradedNotionalInr / 2 / avgCapital / years) * 100 : null;
  const costDragPct =
    initialCapitalInr > 0
      ? ((params.totalCostsInr + params.totalTaxesInr) / initialCapitalInr) * 100
      : null;

  return {
    cagrPct: round2(cagrPct),
    totalReturnPct: round2(totalReturnPct),
    benchmarkCagrPct: round2(benchCagrPct),
    benchmarkTotalReturnPct: round2(benchTotalReturnPct),
    excessReturnPct: round2(totalReturnPct - benchTotalReturnPct),
    alphaPct: round2(alphaPct),
    beta: round2(beta),
    winRatePct: round2(winRatePct),
    maxDrawdownPct: round2(maxDrawdownPct),
    benchmarkMaxDrawdownPct: round2(benchmarkMaxDrawdownPct),
    sharpeRatio: round2(sharpeRatio),
    sortinoRatio: round2(sortinoRatio),
    profitFactor: round2(profitFactor),
    avgWinPct: round2(avgWinPct),
    avgLossPct: round2(avgLossPct),
    tradeCount: trades.length,
    winningTrades: winners.length,
    losingTrades: losers.length,
    delistedTradesCount: trades.filter((t) => t.exitReason === 'DELISTED').length,
    annualizedTurnoverPct: round2(annualizedTurnoverPct),
    endingCapitalInr: Number(last.strategyEquityInr.toFixed(2)),
    totalCostsInr: Number(params.totalCostsInr.toFixed(2)),
    totalTaxesInr: Number(params.totalTaxesInr.toFixed(2)),
    totalDividendsInr: Number(params.totalDividendsInr.toFixed(2)),
    costDragPct: round2(costDragPct),
  };
}

export function analyzeMarketRegimes(
  equityCurve: ReadonlyArray<BacktestEquityPoint>,
): MarketRegimeBreakdown[] {
  const regimes: MarketRegimeType[] = ['BULLISH', 'BEARISH', 'SIDEWAYS'];
  const totalTransitions = Math.max(1, equityCurve.length - 1);

  return regimes.map((regime) => {
    const stratStepRets: number[] = [];
    const benchStepRets: number[] = [];
    let stratPeak = 1;
    let stratVal = 1;
    let benchVal = 1;
    let worstDd = 0;

    for (let i = 1; i < equityCurve.length; i++) {
      const prev = equityCurve[i - 1]!;
      const curr = equityCurve[i]!;
      if (curr.regime !== regime) continue;
      const sr = prev.strategyEquityInr > 0 ? (curr.strategyEquityInr - prev.strategyEquityInr) / prev.strategyEquityInr : 0;
      const br = prev.benchmarkIndexed > 0 ? (curr.benchmarkIndexed - prev.benchmarkIndexed) / prev.benchmarkIndexed : 0;
      stratStepRets.push(sr);
      benchStepRets.push(br);
      stratVal *= 1 + sr;
      benchVal *= 1 + br;
      stratPeak = Math.max(stratPeak, stratVal);
      const dd = ((stratVal - stratPeak) / stratPeak) * 100;
      if (dd < worstDd) worstDd = dd;
    }

    if (stratStepRets.length === 0) {
      return {
        regime,
        periodsCount: 0,
        shareOfTimePct: 0,
        strategyCumulativeReturnPct: null,
        benchmarkCumulativeReturnPct: null,
        excessReturnPct: null,
        strategyMaxDrawdownPct: null,
        winRatePct: null,
      };
    }

    const stratCum = (stratVal - 1) * 100;
    const benchCum = (benchVal - 1) * 100;
    const positivePeriods = stratStepRets.filter((r) => r > 0).length;

    return {
      regime,
      periodsCount: stratStepRets.length,
      shareOfTimePct: round2((stratStepRets.length / totalTransitions) * 100) ?? 0,
      strategyCumulativeReturnPct: round2(stratCum),
      benchmarkCumulativeReturnPct: round2(benchCum),
      excessReturnPct: round2(stratCum - benchCum),
      strategyMaxDrawdownPct: round2(worstDd),
      winRatePct: round2((positivePeriods / stratStepRets.length) * 100),
    };
  });
}

function buildAnnualReturns(equityCurve: ReadonlyArray<BacktestEquityPoint>): AnnualReturnRow[] {
  const byYear = new Map<string, BacktestEquityPoint[]>();
  for (const pt of equityCurve) {
    const year = pt.date.slice(0, 4);
    const list = byYear.get(year) ?? [];
    list.push(pt);
    byYear.set(year, list);
  }

  const rows: AnnualReturnRow[] = [];
  let prevYearEndStrat: number | null = null;
  let prevYearEndBench: number | null = null;

  for (const year of [...byYear.keys()].sort()) {
    const pts = byYear.get(year)!;
    const baseStrat = prevYearEndStrat ?? pts[0]!.strategyEquityInr;
    const baseBench = prevYearEndBench ?? pts[0]!.benchmarkIndexed;
    const endStrat = pts[pts.length - 1]!.strategyEquityInr;
    const endBench = pts[pts.length - 1]!.benchmarkIndexed;

    let peak = baseStrat;
    let worstDd = 0;
    for (const p of pts) {
      peak = Math.max(peak, p.strategyEquityInr);
      const dd = peak > 0 ? ((p.strategyEquityInr - peak) / peak) * 100 : 0;
      if (dd < worstDd) worstDd = dd;
    }

    const sRet = baseStrat > 0 ? ((endStrat - baseStrat) / baseStrat) * 100 : 0;
    const bRet = baseBench > 0 ? ((endBench - baseBench) / baseBench) * 100 : 0;
    rows.push({
      year,
      strategyReturnPct: round2(sRet) ?? 0,
      benchmarkReturnPct: round2(bRet) ?? 0,
      excessReturnPct: round2(sRet - bRet) ?? 0,
      maxDrawdownPct: round2(worstDd) ?? 0,
    });
    prevYearEndStrat = endStrat;
    prevYearEndBench = endBench;
  }
  return rows;
}

export function evaluateStrategyValidationFlags(params: {
  dataStatus: BacktestRunResult['dataStatus'];
  config: BacktestStrategyConfig;
  metrics: BacktestPerformanceMetrics;
  outOfSample: OutOfSampleValidationResult | null;
  hasTotalReturnBenchmark: boolean;
  universeHasDelisted: boolean;
  periodsCount: number;
}): StrategyValidationFlag[] {
  const flags: StrategyValidationFlag[] = [];

  if (params.dataStatus === 'INSUFFICIENT_DATA' || params.periodsCount < 12 || params.metrics.tradeCount < 3) {
    flags.push({
      code: 'INSUFFICIENT_DATA',
      severity: 'CRITICAL',
      title: 'Insufficient Verified History',
      detail: 'Requires at least 12 historical periods and 3 closed trades before statistical validation.',
    });
  }
  if (!params.hasTotalReturnBenchmark) {
    flags.push({
      code: 'UNVERIFIED_BENCHMARK_TRI',
      severity: 'WARNING',
      title: 'Price-Only Benchmark Used',
      detail: 'Total Return Index (TRI) history was unavailable; dividends may overstate apparent alpha.',
    });
  }
  if (!params.config.includeDelisted || !params.universeHasDelisted) {
    flags.push({
      code: 'SURVIVORSHIP_RISK',
      severity: 'WARNING',
      title: 'Survivorship Bias Exposure',
      detail: 'Historical universe excludes or lacks verified delisted constituents; returns may be overstated.',
    });
  }
  if (params.metrics.maxDrawdownPct !== null && params.metrics.maxDrawdownPct < -Math.abs(params.config.maxPortfolioDrawdownHaltPct)) {
    flags.push({
      code: 'EXCESSIVE_DRAWDOWN',
      severity: 'CRITICAL',
      title: 'Drawdown Limit Breached',
      detail: `Max drawdown (${params.metrics.maxDrawdownPct}%) exceeded configured limit (-${params.config.maxPortfolioDrawdownHaltPct}%).`,
    });
  }
  if (params.metrics.sharpeRatio !== null && params.metrics.sharpeRatio < 0.5) {
    flags.push({
      code: 'WEAK_PERFORMANCE',
      severity: 'WARNING',
      title: 'Weak Risk-Adjusted Return',
      detail: `Annualized Sharpe ratio (${params.metrics.sharpeRatio}) is below the 0.50 institutional threshold.`,
    });
  }
  if (params.metrics.alphaPct !== null && params.metrics.alphaPct < 0) {
    flags.push({
      code: 'NEGATIVE_ALPHA',
      severity: 'WARNING',
      title: 'Negative CAPM Alpha',
      detail: `Strategy generated ${params.metrics.alphaPct}% annualized alpha vs ${params.config.benchmarkSymbol}.`,
    });
  }
  if (params.outOfSample?.overfittingRisk === 'HIGH') {
    flags.push({
      code: 'POTENTIAL_OVERFITTING',
      severity: 'CRITICAL',
      title: 'Potential Overfitting Detected',
      detail: `Out-of-sample CAGR degraded by ${params.outOfSample.cagrDegradationPct ?? 'N/A'}% relative to in-sample performance.`,
    });
  }
  if (params.metrics.costDragPct !== null && params.metrics.costDragPct > 12) {
    flags.push({
      code: 'HIGH_COST_DRAG',
      severity: 'WARNING',
      title: 'Elevated Friction & Tax Drag',
      detail: `Brokerage, STT, slippage, and taxes consumed ${params.metrics.costDragPct}% of initial capital.`,
    });
  }

  return flags;
}

/**
 * Core deterministic simulation engine across point-in-time historical bars.
 */
export function runBacktestSimulation(params: {
  config: BacktestStrategyConfig;
  universe: ReadonlyArray<PointInTimeUniverseSecurity>;
  benchmark: ReadonlyArray<BenchmarkSeriesPoint>;
  dataMode: DashboardDataMode;
  dataStatus: BacktestRunResult['dataStatus'];
  dataProvenanceLabel: string;
}): BacktestRunResult {
  const { config, universe, benchmark } = params;
  const createdAt = new Date().toISOString();
  const runId = `bt_${crypto.randomUUID().slice(0, 10)}`;

  // Filter benchmark strictly to [startDate, endDate]
  const benchSeries = benchmark
    .filter((b) => b.tradeDate >= config.startDate && b.tradeDate <= config.endDate)
    .sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));

  if (benchSeries.length < 2 || universe.length === 0) {
    const emptyMetrics = computePerformanceMetricsFromSeries({
      equityCurve: [],
      trades: [],
      initialCapitalInr: config.initialCapitalInr,
      riskFreeRatePct: config.riskFreeRatePct,
      totalCostsInr: 0,
      totalTaxesInr: 0,
      totalDividendsInr: 0,
      tradedNotionalInr: 0,
      periodsPerYear: 12,
    });
    return {
      id: runId,
      trackType: 'HISTORICAL_BACKTEST',
      dataMode: params.dataMode,
      dataStatus: 'INSUFFICIENT_DATA',
      dataProvenanceLabel: params.dataProvenanceLabel,
      config,
      metrics: emptyMetrics,
      equityCurve: [],
      annualReturns: [],
      trades: [],
      failedOpportunities: [],
      outOfSample: null,
      walkForwardFolds: [],
      regimeAnalysis: [],
      validationFlags: evaluateStrategyValidationFlags({
        dataStatus: 'INSUFFICIENT_DATA',
        config,
        metrics: emptyMetrics,
        outOfSample: null,
        hasTotalReturnBenchmark: false,
        universeHasDelisted: false,
        periodsCount: benchSeries.length,
      }),
      unavailableReasons: [
        universe.length === 0
          ? 'No verified point-in-time historical securities available in the selected universe.'
          : 'Insufficient benchmark Total Return Index history in the configured date window.',
        'Connect an authorised NSE/BSE historical data provider and deploy migrations 0010–0011 to run verified live backtests.',
      ],
      methodologyNotes: [
        'INVESTOR360 refuses to fabricate historical prices or simulate live backtest results when verified records are unavailable.',
      ],
      aiExplanation: null,
      createdAt,
    };
  }

  // Estimate periodsPerYear from average spacing
  const totalDays = Math.max(1, daysBetween(benchSeries[0]!.tradeDate, benchSeries[benchSeries.length - 1]!.tradeDate));
  const periodsPerYear = Math.max(1, Math.min(252, Math.round(((benchSeries.length - 1) / totalDays) * 365.25)));
  const regimeByDate = classifyRegimes(benchSeries);

  // Price map per security for O(1) lookup
  const priceMaps = new Map<string, Map<string, PointInTimeUniverseSecurity['prices'][number]>>();
  for (const sec of universe) {
    const m = new Map<string, PointInTimeUniverseSecurity['prices'][number]>();
    for (const p of sec.prices) m.set(p.tradeDate, p);
    priceMaps.set(sec.securityId, m);
  }

  interface OpenPosition {
    security: PointInTimeUniverseSecurity;
    entryDate: string;
    entryPriceInr: number;
    effectiveAvgCostInr: number;
    quantity: number;
    entryCostsInr: number;
    dividendsInr: number;
    pitFiscalYear: string | null;
    corporateActionsApplied: string[];
  }

  let cashInr = config.initialCapitalInr;
  let totalCostsInr = 0;
  let totalTaxesInr = 0;
  let totalDividendsInr = 0;
  let tradedNotionalInr = 0;
  let ltcgExemptionRemaining = config.costs.ltcgExemptionInr;
  let drawdownHalted = false;
  let equityPeak = config.initialCapitalInr;
  let benchPeak = benchSeries[0]!.totalReturnIndex;

  const positions = new Map<string, OpenPosition>();
  const closedTrades: BacktestTradeRecord[] = [];
  const equityCurve: BacktestEquityPoint[] = [];

  const closePosition = (
    pos: OpenPosition,
    date: string,
    rawExitPrice: number,
    exitReason: BacktestTradeRecord['exitReason'],
  ) => {
    const grossExitNotional = pos.quantity * rawExitPrice;
    const sellCosts = computeTradeFrictionCosts(grossExitNotional, 'SELL', config.costs);
    const holdingDays = daysBetween(pos.entryDate, date);
    const grossBuyNotional = pos.quantity * pos.effectiveAvgCostInr;
    const rawGain = grossExitNotional - grossBuyNotional - pos.entryCostsInr - sellCosts.totalCostInr;

    let taxInr = 0;
    if (rawGain > 0) {
      if (holdingDays >= 365) {
        const taxable = Math.max(0, rawGain - ltcgExemptionRemaining);
        ltcgExemptionRemaining = Math.max(0, ltcgExemptionRemaining - rawGain);
        taxInr = taxable * (config.costs.ltcgTaxPct / 100);
      } else {
        taxInr = rawGain * (config.costs.stcgTaxPct / 100);
      }
    }

    const netPnlInr = rawGain + pos.dividendsInr - taxInr;
    const grossReturnPct = grossBuyNotional > 0 ? ((grossExitNotional - grossBuyNotional) / grossBuyNotional) * 100 : 0;
    const netReturnPct = grossBuyNotional > 0 ? (netPnlInr / grossBuyNotional) * 100 : 0;

    cashInr += grossExitNotional - sellCosts.totalCostInr - taxInr;
    totalCostsInr += sellCosts.totalCostInr;
    totalTaxesInr += taxInr;
    tradedNotionalInr += grossExitNotional;

    closedTrades.push({
      id: `tr_${closedTrades.length + 1}`,
      securityId: pos.security.securityId,
      symbol: pos.security.symbol,
      companyName: pos.security.companyName,
      sector: pos.security.sector,
      entryDate: pos.entryDate,
      exitDate: date,
      entryPriceInr: round2(pos.effectiveAvgCostInr) ?? rawExitPrice,
      exitPriceInr: round2(rawExitPrice) ?? rawExitPrice,
      quantity: Number(pos.quantity.toFixed(4)),
      holdingDays,
      grossReturnPct: round2(grossReturnPct) ?? 0,
      netReturnPct: round2(netReturnPct) ?? 0,
      netPnlInr: Number(netPnlInr.toFixed(2)),
      costsInr: Number((pos.entryCostsInr + sellCosts.totalCostInr).toFixed(2)),
      taxesInr: Number(taxInr.toFixed(2)),
      dividendsInr: Number(pos.dividendsInr.toFixed(2)),
      exitReason,
      outcome: netPnlInr > 1 ? 'WINNER' : netPnlInr < -1 ? 'LOSER' : 'FLAT',
      pitFiscalYear: pos.pitFiscalYear,
      corporateActionsApplied: [...pos.corporateActionsApplied],
    });
    positions.delete(pos.security.securityId);
  };

  for (let i = 0; i < benchSeries.length; i++) {
    const bPt = benchSeries[i]!;
    const date = bPt.tradeDate;
    const prevDate = i > 0 ? benchSeries[i - 1]!.tradeDate : null;

    // Reset annual LTCG exemption on Indian FY rollover (April–March)
    if (prevDate) {
      const prevYear = Number(prevDate.slice(0, 4));
      const prevMonth = Number(prevDate.slice(5, 7));
      const currYear = Number(date.slice(0, 4));
      const currMonth = Number(date.slice(5, 7));
      const prevFy = prevMonth >= 4 ? prevYear : prevYear - 1;
      const currFy = currMonth >= 4 ? currYear : currYear - 1;
      if (prevFy !== currFy) {
        ltcgExemptionRemaining = config.costs.ltcgExemptionInr;
      }
    }

    // 1. Process corporate actions (splits & dividends), delistings, and risk stops on held positions
    for (const pos of [...positions.values()]) {
      const bar = priceMaps.get(pos.security.securityId)?.get(date);
      if (config.includeCorporateActions && bar?.splitFactor && bar.splitFactor > 1) {
        pos.quantity *= bar.splitFactor;
        pos.effectiveAvgCostInr /= bar.splitFactor;
        pos.corporateActionsApplied.push(`SPLIT ${bar.splitFactor}:1 on ${date}`);
      }
      if (config.reinvestDividends && bar?.dividendPerShareInr && bar.dividendPerShareInr > 0) {
        const divCash = pos.quantity * bar.dividendPerShareInr;
        pos.dividendsInr += divCash;
        totalDividendsInr += divCash;
        cashInr += divCash;
        pos.corporateActionsApplied.push(`DIV ₹${bar.dividendPerShareInr} on ${date}`);
      }

      if (pos.security.delistedDate && date >= pos.security.delistedDate) {
        const recovery =
          pos.security.delistingRecoveryPriceInr !== null
            ? pos.security.delistingRecoveryPriceInr
            : (bar?.closeInr ?? 0);
        closePosition(pos, date, recovery, 'DELISTED');
        continue;
      }

      if (!bar) continue;
      const holdingDays = daysBetween(pos.entryDate, date);
      const pctChange = ((bar.closeInr - pos.effectiveAvgCostInr) / pos.effectiveAvgCostInr) * 100;

      if (config.stopLossPct !== null && pctChange <= -Math.abs(config.stopLossPct)) {
        closePosition(pos, date, bar.closeInr, 'STOP_LOSS');
      } else if (config.takeProfitPct !== null && pctChange >= Math.abs(config.takeProfitPct)) {
        closePosition(pos, date, bar.closeInr, 'TAKE_PROFIT');
      } else if (config.maxHoldingDays !== null && holdingDays >= config.maxHoldingDays) {
        closePosition(pos, date, bar.closeInr, 'MAX_HOLDING');
      }
    }

    // 2. Mark to market before rebalance check
    let investedNow = 0;
    for (const pos of positions.values()) {
      const bar = priceMaps.get(pos.security.securityId)?.get(date);
      const mark = bar?.closeInr ?? pos.effectiveAvgCostInr;
      investedNow += pos.quantity * mark;
    }
    const equityBeforeRebal = cashInr + investedNow;
    equityPeak = Math.max(equityPeak, equityBeforeRebal);
    const currentDdPct = equityPeak > 0 ? ((equityBeforeRebal - equityPeak) / equityPeak) * 100 : 0;

    if (!drawdownHalted && currentDdPct <= -Math.abs(config.maxPortfolioDrawdownHaltPct)) {
      drawdownHalted = true;
      for (const pos of [...positions.values()]) {
        const bar = priceMaps.get(pos.security.securityId)?.get(date);
        closePosition(pos, date, bar?.closeInr ?? pos.effectiveAvgCostInr, 'DRAWDOWN_HALT');
      }
    }

    // 3. Rebalance using strict PIT universe
    if (!drawdownHalted && shouldRebalance(i, date, prevDate, config.rebalanceFrequency)) {
      const pitUniverse = filterPointInTimeUniverse(universe, date, {
        enforcePointInTime: config.enforcePointInTime,
        includeDelisted: config.includeDelisted,
      });

      const candidates = pitUniverse
        .filter(({ security, pitSnapshot }) => {
          if (!security.categoryTags.includes(config.strategyCategory)) return false;
          const bar = priceMaps.get(security.securityId)?.get(date);
          if (!bar || bar.closeInr <= 0) return false;
          if (bar.volumeValueCr !== null && bar.volumeValueCr < config.liquidity.minAvgDailyValueCr) {
            return false;
          }
          if (!pitSnapshot) return false;
          if (pitSnapshot.compositeScore !== null && pitSnapshot.compositeScore < config.minCompositeScore) {
            return false;
          }
          if (pitSnapshot.marginOfSafetyPct !== null && pitSnapshot.marginOfSafetyPct < config.minMarginOfSafetyPct) {
            return false;
          }
          if (pitSnapshot.debtToEquity !== null && pitSnapshot.debtToEquity > config.maxDebtToEquity) {
            return false;
          }
          return true;
        })
        .sort((a, b) => (b.pitSnapshot?.compositeScore ?? 0) - (a.pitSnapshot?.compositeScore ?? 0))
        .slice(0, config.maxPositions);

      const selectedIds = new Set(candidates.map((c) => c.security.securityId));

      // Exit positions no longer in target set
      for (const pos of [...positions.values()]) {
        if (!selectedIds.has(pos.security.securityId)) {
          const bar = priceMaps.get(pos.security.securityId)?.get(date);
          closePosition(pos, date, bar?.closeInr ?? pos.effectiveAvgCostInr, 'REBALANCE');
        }
      }

      // Open new positions with sizing & sector cap
      const availableEquity =
        cashInr +
        [...positions.values()].reduce((acc, p) => {
          const b = priceMaps.get(p.security.securityId)?.get(date);
          return acc + p.quantity * (b?.closeInr ?? p.effectiveAvgCostInr);
        }, 0);

      const sectorExposure = new Map<string, number>();
      for (const p of positions.values()) {
        const b = priceMaps.get(p.security.securityId)?.get(date);
        const val = p.quantity * (b?.closeInr ?? p.effectiveAvgCostInr);
        sectorExposure.set(p.security.sector, (sectorExposure.get(p.security.sector) ?? 0) + val);
      }

      const rawWeights = candidates.map(({ pitSnapshot }) => {
        if (config.positionSizing === 'CONVICTION_WEIGHTED') {
          return Math.max(1, pitSnapshot?.compositeScore ?? 50);
        }
        if (config.positionSizing === 'VOLATILITY_TARGET') {
          return 1 / Math.max(10, pitSnapshot?.volatilityPct ?? 25);
        }
        return 1;
      });
      const weightSum = rawWeights.reduce((a, b) => a + b, 0) || 1;

      for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
        const { security, pitSnapshot } = candidates[cIdx]!;
        if (positions.has(security.securityId)) continue;
        const bar = priceMaps.get(security.securityId)?.get(date);
        if (!bar || bar.closeInr <= 0) continue;

        const targetWeight = Math.min(config.maxPositionWeightPct / 100, rawWeights[cIdx]! / weightSum);
        const sectorRoom = Math.max(
          0,
          availableEquity * (config.maxSectorWeightPct / 100) - (sectorExposure.get(security.sector) ?? 0),
        );
        const adtvCap =
          bar.volumeValueCr !== null
            ? bar.volumeValueCr * 10_000_000 * (config.liquidity.maxAdtvParticipationPct / 100)
            : Number.POSITIVE_INFINITY;

        const desiredNotional = Math.min(availableEquity * targetWeight, sectorRoom, adtvCap, cashInr * 0.98);
        if (desiredNotional < 5_000) continue;

        const buyCosts = computeTradeFrictionCosts(desiredNotional, 'BUY', config.costs);
        const netDeployable = desiredNotional - buyCosts.totalCostInr;
        const qty = netDeployable / bar.closeInr;
        if (qty <= 0) continue;

        cashInr -= desiredNotional;
        totalCostsInr += buyCosts.totalCostInr;
        tradedNotionalInr += netDeployable;
        sectorExposure.set(security.sector, (sectorExposure.get(security.sector) ?? 0) + netDeployable);

        positions.set(security.securityId, {
          security,
          entryDate: date,
          entryPriceInr: bar.closeInr,
          effectiveAvgCostInr: bar.closeInr,
          quantity: qty,
          entryCostsInr: buyCosts.totalCostInr,
          dividendsInr: 0,
          pitFiscalYear: pitSnapshot?.fiscalYear ?? null,
          corporateActionsApplied: [],
        });
      }
    }

    // 4. Close remaining positions on final date for accurate realized trade ledger
    if (i === benchSeries.length - 1) {
      for (const pos of [...positions.values()]) {
        const bar = priceMaps.get(pos.security.securityId)?.get(date);
        closePosition(pos, date, bar?.closeInr ?? pos.effectiveAvgCostInr, 'END_OF_PERIOD');
      }
    }

    let investedEnd = 0;
    for (const pos of positions.values()) {
      const bar = priceMaps.get(pos.security.securityId)?.get(date);
      investedEnd += pos.quantity * (bar?.closeInr ?? pos.effectiveAvgCostInr);
    }
    const totalEquity = cashInr + investedEnd;
    equityPeak = Math.max(equityPeak, totalEquity);
    benchPeak = Math.max(benchPeak, bPt.totalReturnIndex);

    equityCurve.push({
      date,
      strategyEquityInr: Number(totalEquity.toFixed(2)),
      strategyIndexed: Number(((totalEquity / config.initialCapitalInr) * 100).toFixed(2)),
      benchmarkIndexed: Number(((bPt.totalReturnIndex / benchSeries[0]!.totalReturnIndex) * 100).toFixed(2)),
      strategyDrawdownPct: round2(((totalEquity - equityPeak) / equityPeak) * 100) ?? 0,
      benchmarkDrawdownPct: round2(((bPt.totalReturnIndex - benchPeak) / benchPeak) * 100) ?? 0,
      cashWeightPct: round2(totalEquity > 0 ? (cashInr / totalEquity) * 100 : 100) ?? 100,
      regime: regimeByDate.get(date) ?? 'SIDEWAYS',
    });
  }

  const metrics = computePerformanceMetricsFromSeries({
    equityCurve,
    trades: closedTrades,
    initialCapitalInr: config.initialCapitalInr,
    riskFreeRatePct: config.riskFreeRatePct,
    totalCostsInr,
    totalTaxesInr,
    totalDividendsInr,
    tradedNotionalInr,
    periodsPerYear,
  });

  // Out-of-sample split analysis
  let outOfSample: OutOfSampleValidationResult | null = null;
  if (equityCurve.length >= 10) {
    const splitIdx = Math.max(4, Math.min(equityCurve.length - 4, Math.floor((equityCurve.length * config.inSampleSplitPct) / 100)));
    const splitDate = equityCurve[splitIdx]!.date;
    const isCurve = equityCurve.slice(0, splitIdx + 1);
    const oosCurve = equityCurve.slice(splitIdx);
    const isTrades = closedTrades.filter((t) => t.exitDate <= splitDate);
    const oosTrades = closedTrades.filter((t) => t.exitDate > splitDate);

    const isMetrics = computePerformanceMetricsFromSeries({
      equityCurve: isCurve,
      trades: isTrades,
      initialCapitalInr: isCurve[0]!.strategyEquityInr,
      riskFreeRatePct: config.riskFreeRatePct,
      totalCostsInr: isTrades.reduce((a, t) => a + t.costsInr, 0),
      totalTaxesInr: isTrades.reduce((a, t) => a + t.taxesInr, 0),
      totalDividendsInr: isTrades.reduce((a, t) => a + t.dividendsInr, 0),
      tradedNotionalInr: 0,
      periodsPerYear,
    });
    const oosMetrics = computePerformanceMetricsFromSeries({
      equityCurve: oosCurve,
      trades: oosTrades,
      initialCapitalInr: oosCurve[0]!.strategyEquityInr,
      riskFreeRatePct: config.riskFreeRatePct,
      totalCostsInr: oosTrades.reduce((a, t) => a + t.costsInr, 0),
      totalTaxesInr: oosTrades.reduce((a, t) => a + t.taxesInr, 0),
      totalDividendsInr: oosTrades.reduce((a, t) => a + t.dividendsInr, 0),
      tradedNotionalInr: 0,
      periodsPerYear,
    });

    const cagrDegradationPct =
      isMetrics.cagrPct !== null && oosMetrics.cagrPct !== null && isMetrics.cagrPct > 0
        ? round2(((isMetrics.cagrPct - oosMetrics.cagrPct) / isMetrics.cagrPct) * 100)
        : null;
    const sharpeDegradation =
      isMetrics.sharpeRatio !== null && oosMetrics.sharpeRatio !== null
        ? round2(isMetrics.sharpeRatio - oosMetrics.sharpeRatio)
        : null;

    const overfittingRisk: OutOfSampleValidationResult['overfittingRisk'] =
      cagrDegradationPct === null
        ? 'UNAVAILABLE'
        : cagrDegradationPct > 50 || (oosMetrics.sharpeRatio !== null && oosMetrics.sharpeRatio < 0)
          ? 'HIGH'
          : cagrDegradationPct > 25
            ? 'MODERATE'
            : 'LOW';

    outOfSample = {
      splitDate,
      inSampleRatioPct: config.inSampleSplitPct,
      inSampleMetrics: isMetrics,
      outOfSampleMetrics: oosMetrics,
      cagrDegradationPct,
      sharpeDegradation,
      overfittingRisk,
    };
  }

  // Walk-forward rolling validation
  const walkForwardFolds: WalkForwardFoldResult[] = [];
  const foldCount = Math.max(2, Math.min(6, config.walkForwardWindows));
  if (equityCurve.length >= foldCount * 4) {
    const windowSize = Math.floor(equityCurve.length / (foldCount + 1));
    for (let f = 0; f < foldCount; f++) {
      const trainStartIdx = f * Math.max(1, Math.floor(windowSize / 2));
      const trainEndIdx = Math.min(equityCurve.length - 3, trainStartIdx + windowSize);
      const testEndIdx = Math.min(equityCurve.length - 1, trainEndIdx + windowSize);
      if (trainEndIdx <= trainStartIdx + 1 || testEndIdx <= trainEndIdx + 1) continue;

      const trainSlice = equityCurve.slice(trainStartIdx, trainEndIdx + 1);
      const testSlice = equityCurve.slice(trainEndIdx, testEndIdx + 1);
      const trainM = computePerformanceMetricsFromSeries({
        equityCurve: trainSlice,
        trades: closedTrades.filter((t) => t.exitDate >= trainSlice[0]!.date && t.exitDate <= trainSlice[trainSlice.length - 1]!.date),
        initialCapitalInr: trainSlice[0]!.strategyEquityInr,
        riskFreeRatePct: config.riskFreeRatePct,
        totalCostsInr: 0,
        totalTaxesInr: 0,
        totalDividendsInr: 0,
        tradedNotionalInr: 0,
        periodsPerYear,
      });
      const testM = computePerformanceMetricsFromSeries({
        equityCurve: testSlice,
        trades: closedTrades.filter((t) => t.exitDate >= testSlice[0]!.date && t.exitDate <= testSlice[testSlice.length - 1]!.date),
        initialCapitalInr: testSlice[0]!.strategyEquityInr,
        riskFreeRatePct: config.riskFreeRatePct,
        totalCostsInr: 0,
        totalTaxesInr: 0,
        totalDividendsInr: 0,
        tradedNotionalInr: 0,
        periodsPerYear,
      });

      walkForwardFolds.push({
        foldIndex: f + 1,
        trainStart: trainSlice[0]!.date,
        trainEnd: trainSlice[trainSlice.length - 1]!.date,
        testStart: testSlice[0]!.date,
        testEnd: testSlice[testSlice.length - 1]!.date,
        inSampleCagrPct: trainM.cagrPct,
        outOfSampleCagrPct: testM.cagrPct,
        outOfSampleSharpe: testM.sharpeRatio,
        outOfSampleDrawdownPct: testM.maxDrawdownPct,
        benchmarkReturnPct: testM.benchmarkTotalReturnPct,
        passed: (testM.cagrPct ?? -999) > 0 && (testM.maxDrawdownPct ?? -100) > -35,
      });
    }
  }

  const regimeAnalysis = analyzeMarketRegimes(equityCurve);
  const annualReturns = buildAnnualReturns(equityCurve);
  const failedOpportunities = closedTrades
    .filter((t) => t.outcome === 'LOSER' || t.exitReason === 'DELISTED' || t.exitReason === 'STOP_LOSS')
    .sort((a, b) => a.netReturnPct - b.netReturnPct);

  const hasTotalReturnBenchmark = benchSeries.every((b) => b.isTotalReturnBenchmark);
  const universeHasDelisted = universe.some((u) => u.delistedDate !== null);

  const validationFlags = evaluateStrategyValidationFlags({
    dataStatus: params.dataStatus,
    config,
    metrics,
    outOfSample,
    hasTotalReturnBenchmark,
    universeHasDelisted,
    periodsCount: benchSeries.length,
  });

  return {
    id: runId,
    trackType: 'HISTORICAL_BACKTEST',
    dataMode: params.dataMode,
    dataStatus: params.dataStatus,
    dataProvenanceLabel: params.dataProvenanceLabel,
    config,
    metrics,
    equityCurve,
    annualReturns,
    trades: closedTrades,
    failedOpportunities,
    outOfSample,
    walkForwardFolds,
    regimeAnalysis,
    validationFlags,
    unavailableReasons: [],
    methodologyNotes: [
      config.enforcePointInTime
        ? 'Point-in-time financial snapshot filter enforced (publishedAt <= tradeDate) to prevent look-ahead bias.'
        : 'Point-in-time filter disabled — results carry look-ahead bias risk.',
      config.includeDelisted
        ? 'Delisted constituents included up to delisting date to mitigate survivorship bias.'
        : 'Delisted constituents excluded — results carry survivorship bias risk.',
      `Indian equity friction modeled: brokerage ${config.costs.brokerageBps} bps, STT ${config.costs.sttDeliveryBps} bps, stamp duty ${config.costs.stampDutyBuyBps} bps, slippage ${config.costs.slippageBps} bps, STCG ${config.costs.stcgTaxPct}%, LTCG ${config.costs.ltcgTaxPct}% (>₹${config.costs.ltcgExemptionInr.toLocaleString('en-IN')}).`,
      'Historical backtests do NOT guarantee future returns and remain separate from paper portfolios and published live ideas.',
    ],
    aiExplanation: null,
    createdAt,
  };
}

/**
 * Deterministic DEMO-ONLY historical dataset (48 monthly bars: 2022-01 to 2025-12)
 * covering bullish, bearish, and sideways regimes, 1 delisted stock, 1 stock split,
 * and regular cash dividends. NEVER returned in live mode.
 */
export function buildDemoHistoricalDataset(benchmarkSymbol: BacktestBenchmarkSymbol): {
  universe: PointInTimeUniverseSecurity[];
  benchmark: BenchmarkSeriesPoint[];
} {
  const dates: string[] = [];
  for (let year = 2022; year <= 2025; year++) {
    for (let month = 1; month <= 12; month++) {
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      dates.push(`${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`);
    }
  }

  // Deterministic macro regime pattern across 48 months (Bear 2022H1, Bull 2023, Sideways 2024H2, Bull 2025)
  const baseBenchReturns = dates.map((_, idx) => {
    if (idx < 6) return -0.024 + (idx % 2 === 0 ? -0.008 : 0.012); // bearish
    if (idx < 12) return 0.018 + (idx % 3 === 0 ? 0.01 : -0.004); // recovery
    if (idx < 24) return 0.024 + Math.sin(idx * 0.9) * 0.016; // bullish
    if (idx < 34) return 0.004 + Math.cos(idx * 1.1) * 0.022; // sideways
    if (idx < 39) return -0.028 + (idx % 2 === 0 ? -0.01 : 0.009); // pullback
    return 0.019 + Math.sin(idx * 0.7) * 0.012; // late bull
  });

  const benchBetaBoost =
    benchmarkSymbol === 'NIFTY SMALLCAP 250 TRI'
      ? 1.25
      : benchmarkSymbol === 'NIFTY MIDCAP 150 TRI'
        ? 1.12
        : benchmarkSymbol === 'NIFTY 500 TRI'
          ? 1.04
          : 1.0;

  let bLevel = 17_500;
  const benchmark: BenchmarkSeriesPoint[] = dates.map((tradeDate, idx) => {
    if (idx > 0) bLevel *= 1 + baseBenchReturns[idx]! * benchBetaBoost;
    return {
      tradeDate,
      totalReturnIndex: Number(bLevel.toFixed(2)),
      isTotalReturnBenchmark: true,
    };
  });

  const specs: Array<{
    securityId: string;
    isin: string;
    symbol: string;
    companyName: string;
    sector: string;
    tags: OpportunityCategory[];
    startPrice: number;
    monthlyDrift: number;
    beta: number;
    vol: number;
    score: number;
    mos: number;
    de: number;
    divYield: number;
    adtvCr: number;
    delistedDate?: string | null;
    recoveryPrice?: number | null;
    splitOnIdx?: number;
  }> = [
    {
      securityId: 'demo_tcs',
      isin: 'INE467B01029',
      symbol: 'TCS',
      companyName: 'Tata Consultancy Services (DEMO)',
      sector: 'Information Technology',
      tags: ['LONG_TERM_COMPOUNDERS', 'DIVIDEND', 'UNDERVALUED', 'SHORT_TERM'],
      startPrice: 3650,
      monthlyDrift: 0.007,
      beta: 0.78,
      vol: 18,
      score: 82,
      mos: 14,
      de: 0.08,
      divYield: 2.1,
      adtvCr: 620,
    },
    {
      securityId: 'demo_hdfcbank',
      isin: 'INE040A01034',
      symbol: 'HDFCBANK',
      companyName: 'HDFC Bank (DEMO)',
      sector: 'Financial Services',
      tags: ['LONG_TERM_COMPOUNDERS', 'UNDERVALUED', 'SWING'],
      startPrice: 1490,
      monthlyDrift: 0.006,
      beta: 0.92,
      vol: 21,
      score: 79,
      mos: 18,
      de: 0.4,
      divYield: 1.2,
      adtvCr: 1150,
    },
    {
      securityId: 'demo_itc',
      isin: 'INE154A01025',
      symbol: 'ITC',
      companyName: 'ITC Limited (DEMO)',
      sector: 'Consumer Staples',
      tags: ['DIVIDEND', 'UNDERVALUED', 'LONG_TERM_COMPOUNDERS', 'SHORT_TERM'],
      startPrice: 225,
      monthlyDrift: 0.014,
      beta: 0.55,
      vol: 16,
      score: 76,
      mos: 16,
      de: 0.01,
      divYield: 3.4,
      adtvCr: 480,
    },
    {
      securityId: 'demo_sunpharma',
      isin: 'INE044A01036',
      symbol: 'SUNPHARMA',
      companyName: 'Sun Pharmaceutical (DEMO)',
      sector: 'Healthcare',
      tags: ['LONG_TERM_COMPOUNDERS', 'SWING', 'SHORT_TERM', 'MULTIBAGGER_WATCHLIST'],
      startPrice: 830,
      monthlyDrift: 0.016,
      beta: 0.65,
      vol: 22,
      score: 78,
      mos: 10,
      de: 0.12,
      divYield: 0.8,
      adtvCr: 340,
    },
    {
      securityId: 'demo_kpil',
      isin: 'INE220B01022',
      symbol: 'KPIL',
      companyName: 'Kalpataru Projects (DEMO)',
      sector: 'Industrials',
      tags: ['MULTIBAGGER_WATCHLIST', 'SWING', 'TURNAROUND', 'UNDERVALUED'],
      startPrice: 390,
      monthlyDrift: 0.022,
      beta: 1.32,
      vol: 34,
      score: 68,
      mos: 21,
      de: 0.58,
      divYield: 0.7,
      adtvCr: 45,
      splitOnIdx: 24,
    },
    {
      securityId: 'demo_powergrid',
      isin: 'INE752E01010',
      symbol: 'POWERGRID',
      companyName: 'Power Grid Corp (DEMO)',
      sector: 'Utilities',
      tags: ['DIVIDEND', 'UNDERVALUED', 'SHORT_TERM'],
      startPrice: 205,
      monthlyDrift: 0.011,
      beta: 0.68,
      vol: 20,
      score: 72,
      mos: 15,
      de: 0.85,
      divYield: 4.1,
      adtvCr: 310,
    },
    {
      securityId: 'demo_turn_fail',
      isin: 'INE999D01001',
      symbol: 'ZTURNX',
      companyName: 'Deccan Textiles [DELISTED DEMO]',
      sector: 'Consumer Discretionary',
      tags: ['TURNAROUND', 'MULTIBAGGER_WATCHLIST', 'SWING', 'SHORT_TERM'],
      startPrice: 410,
      monthlyDrift: -0.055,
      beta: 1.45,
      vol: 48,
      score: 52,
      mos: 25,
      de: 1.65,
      divYield: 0,
      adtvCr: 12,
      delistedDate: '2024-06-30',
      recoveryPrice: 92,
    },
    {
      securityId: 'demo_tatamotors',
      isin: 'INE155A01022',
      symbol: 'TATAMOTORS',
      companyName: 'Tata Motors (DEMO)',
      sector: 'Automobiles',
      tags: ['TURNAROUND', 'SWING', 'MULTIBAGGER_WATCHLIST', 'SHORT_TERM'],
      startPrice: 495,
      monthlyDrift: 0.015,
      beta: 1.28,
      vol: 31,
      score: 70,
      mos: 14,
      de: 0.92,
      divYield: 0.4,
      adtvCr: 590,
    },
  ];

  const universe: PointInTimeUniverseSecurity[] = specs.map((spec, sIdx) => {
    let price = spec.startPrice;
    const prices = dates.map((tradeDate, idx) => {
      if (idx > 0) {
        const wave = Math.sin(idx * 0.85 + sIdx * 1.3) * (spec.vol / 100) * 0.16;
        const ret = baseBenchReturns[idx]! * spec.beta + spec.monthlyDrift + wave;
        price = Math.max(15, price * (1 + ret));
      }
      const isSplit = spec.splitOnIdx === idx;
      if (isSplit) {
        price = price / 2;
      }
      const isDivMonth = idx > 0 && idx % 6 === 0 && spec.divYield > 0;
      const divAmt = isDivMonth ? Number(((price * (spec.divYield / 100)) / 2).toFixed(2)) : 0;

      return {
        tradeDate,
        closeInr: Number(price.toFixed(2)),
        adjustedCloseInr: Number(price.toFixed(2)),
        volumeValueCr: spec.adtvCr,
        dividendPerShareInr: divAmt > 0 ? divAmt : undefined,
        splitFactor: isSplit ? 2 : undefined,
      };
    });

    const financialSnapshots: PitFinancialSnapshot[] = [
      {
        fiscalYear: 'FY2021',
        publishedAt: '2021-05-30',
        compositeScore: spec.score - 2,
        marginOfSafetyPct: spec.mos + 2,
        debtToEquity: spec.de,
        roePct: Math.max(4, spec.score / 3),
        dividendYieldPct: spec.divYield,
        volatilityPct: spec.vol,
      },
      {
        fiscalYear: 'FY2022',
        publishedAt: '2022-05-30',
        compositeScore: spec.score,
        marginOfSafetyPct: spec.mos,
        debtToEquity: spec.de,
        roePct: Math.max(5, spec.score / 2.9),
        dividendYieldPct: spec.divYield,
        volatilityPct: spec.vol,
      },
      {
        fiscalYear: 'FY2023',
        publishedAt: '2023-05-30',
        compositeScore: Math.max(40, spec.score + (spec.delistedDate ? -14 : 2)),
        marginOfSafetyPct: spec.mos - 2,
        debtToEquity: spec.delistedDate ? spec.de + 0.5 : spec.de,
        roePct: Math.max(2, spec.score / 2.8),
        dividendYieldPct: spec.divYield,
        volatilityPct: spec.vol,
      },
      {
        fiscalYear: 'FY2024',
        publishedAt: '2024-05-30',
        compositeScore: Math.max(35, spec.score + (spec.delistedDate ? -25 : 4)),
        marginOfSafetyPct: spec.mos,
        debtToEquity: spec.de,
        roePct: Math.max(4, spec.score / 2.7),
        dividendYieldPct: spec.divYield,
        volatilityPct: spec.vol,
      },
    ];

    return {
      securityId: spec.securityId,
      isin: spec.isin,
      symbol: spec.symbol,
      companyName: spec.companyName,
      sector: spec.sector,
      categoryTags: spec.tags,
      listingDate: '2015-01-01',
      delistedDate: spec.delistedDate ?? null,
      delistingRecoveryPriceInr: spec.recoveryPrice ?? null,
      prices,
      financialSnapshots,
    };
  });

  return { universe, benchmark };
}
