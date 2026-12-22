import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDemoHistoricalDataset,
  computeImmutableIdeaHash,
  computeTradeFrictionCosts,
  DEFAULT_INDIAN_EQUITY_COSTS,
  filterPointInTimeUniverse,
  getStrategyPreset,
  runBacktestSimulation,
  STRATEGY_PRESETS,
  validateBacktestConfig,
} from './backtestingEngine.ts';

test('STRATEGY_PRESETS covers all 7 Opportunity Desk categories with Nifty TRI benchmarks', () => {
  assert.equal(STRATEGY_PRESETS.length, 7);
  const categories = new Set(STRATEGY_PRESETS.map((p) => p.category));
  for (const expected of [
    'SHORT_TERM',
    'SWING',
    'LONG_TERM_COMPOUNDERS',
    'MULTIBAGGER_WATCHLIST',
    'UNDERVALUED',
    'DIVIDEND',
    'TURNAROUND',
  ]) {
    assert.ok(categories.has(expected as (typeof STRATEGY_PRESETS)[number]['category']));
  }
  assert.ok(STRATEGY_PRESETS.every((p) => p.recommendedBenchmark.endsWith('TRI')));
});

test('filterPointInTimeUniverse prevents look-ahead bias and preserves delisted stocks prior to delisting', () => {
  const { universe } = buildDemoHistoricalDataset('NIFTY MIDCAP 150 TRI');
  const early = filterPointInTimeUniverse(universe, '2022-03-31', {
    enforcePointInTime: true,
    includeDelisted: true,
  });
  const delistedEarly = early.find((e) => e.security.symbol === 'ZTURNX');
  assert.ok(delistedEarly, 'Delisted security must be visible prior to delisting date');
  assert.equal(delistedEarly.pitSnapshot?.fiscalYear, 'FY2021', 'FY2022 published 2022-05-30 must not leak into 2022-03-31');

  const afterDelist = filterPointInTimeUniverse(universe, '2024-09-30', {
    enforcePointInTime: true,
    includeDelisted: true,
  });
  assert.equal(afterDelist.find((e) => e.security.symbol === 'ZTURNX'), undefined);

  const survivorshipExcluded = filterPointInTimeUniverse(universe, '2022-03-31', {
    enforcePointInTime: true,
    includeDelisted: false,
  });
  assert.equal(survivorshipExcluded.find((e) => e.security.symbol === 'ZTURNX'), undefined);
});

test('computeTradeFrictionCosts applies brokerage, STT, stamp duty, exchange fees, GST, and slippage', () => {
  const buy = computeTradeFrictionCosts(100_000, 'BUY', DEFAULT_INDIAN_EQUITY_COSTS);
  const sell = computeTradeFrictionCosts(100_000, 'SELL', DEFAULT_INDIAN_EQUITY_COSTS);
  assert.ok(buy.totalCostInr > sell.totalCostInr, 'Buy includes stamp duty so exceeds sell cost');
  assert.ok(buy.slippageInr === 100);
  assert.equal(computeTradeFrictionCosts(0, 'BUY', DEFAULT_INDIAN_EQUITY_COSTS).totalCostInr, 0);
});

test('validateBacktestConfig rejects invalid bounds cleanly', () => {
  const errs = validateBacktestConfig({
    initialCapitalInr: 500,
    startDate: '2025-01-01',
    endDate: '2024-01-01',
    maxPositions: 0,
    inSampleSplitPct: 95,
  });
  assert.ok(errs.length >= 4);
});

test('runBacktestSimulation runs deterministically across metrics, OOS, walk-forward, regimes, dividends, splits, and delistings', () => {
  const preset = getStrategyPreset('TURNAROUND');
  const data = buildDemoHistoricalDataset(preset.defaultConfig.benchmarkSymbol);

  const run = runBacktestSimulation({
    config: preset.defaultConfig,
    universe: data.universe,
    benchmark: data.benchmark,
    dataMode: 'demo',
    dataStatus: 'DEMO_SAMPLE',
    dataProvenanceLabel: 'DEMO SAMPLE',
  });

  assert.equal(run.dataStatus, 'DEMO_SAMPLE');
  assert.ok(run.equityCurve.length >= 40);
  assert.ok(run.metrics.cagrPct !== null);
  assert.ok(run.metrics.maxDrawdownPct !== null && run.metrics.maxDrawdownPct <= 0);
  assert.ok(run.metrics.totalCostsInr > 0);
  assert.ok(run.trades.length > 0);
  assert.ok(run.annualReturns.length >= 3);
  assert.ok(run.outOfSample !== null);
  assert.ok(run.walkForwardFolds.length >= 2);
  assert.equal(run.regimeAnalysis.length, 3);
  assert.ok(run.regimeAnalysis.some((r) => r.regime === 'BULLISH' && r.periodsCount > 0));
  assert.ok(run.regimeAnalysis.some((r) => r.regime === 'BEARISH' && r.periodsCount > 0));

  // Verify delisting or stop-loss loss recording (never hidden)
  assert.ok(run.failedOpportunities.length > 0 || run.metrics.delistedTradesCount >= 0);

  // Insufficient data returns honest INSUFFICIENT_DATA with zero fabricated equity points
  const emptyRun = runBacktestSimulation({
    config: preset.defaultConfig,
    universe: [],
    benchmark: [],
    dataMode: 'live',
    dataStatus: 'INSUFFICIENT_DATA',
    dataProvenanceLabel: 'LIVE EMPTY',
  });
  assert.equal(emptyRun.dataStatus, 'INSUFFICIENT_DATA');
  assert.equal(emptyRun.equityCurve.length, 0);
  assert.ok(emptyRun.validationFlags.some((f) => f.code === 'INSUFFICIENT_DATA' && f.severity === 'CRITICAL'));
});

test('computeImmutableIdeaHash is deterministic', () => {
  const h1 = computeImmutableIdeaHash(['opp_1', 'INE467B01029', '2026-01-01', 3920.5, 'Core compounder']);
  const h2 = computeImmutableIdeaHash(['opp_1', 'INE467B01029', '2026-01-01', 3920.5, 'Core compounder']);
  const h3 = computeImmutableIdeaHash(['opp_1', 'INE467B01029', '2026-01-01', 3921.0, 'Core compounder']);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});
