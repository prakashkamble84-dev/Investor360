import test from 'node:test';
import assert from 'node:assert/strict';
import { getDemoCompanyFinancialAnalysis } from './demoFinancialAnalysis';
import {
  analyzeFreeCashFlowHistory,
  buildSensitivityMatrix,
  deriveDefaultValuationInputs,
  determineMarginOfSafetyAndVerdict,
  extractReportedBenchmarks,
  runDeterministicValuation,
  validateValuationAssumptions,
} from './valuationEngine';

test('validateValuationAssumptions blocks invalid discount rate <= terminal growth rate', () => {
  const tcs = getDemoCompanyFinancialAnalysis('demo-tcs', 'CONSOLIDATED')!;
  const benchmarks = extractReportedBenchmarks(
    tcs.annualStatements,
    tcs.ttmStatement,
    tcs.shareholdingPatterns,
  );
  const defaults = deriveDefaultValuationInputs(benchmarks);

  const invalidWacc = {
    ...defaults,
    scenarios: {
      ...defaults.scenarios,
      BASE: {
        ...defaults.scenarios.BASE,
        discountRatePct: 5.0,
        terminalGrowthPct: 5.0,
      },
    },
  };

  const res = validateValuationAssumptions(invalidWacc);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('must exceed terminal growth rate')));
});

test('DCF, Owner Earnings, and Earnings-Based calculations produce deterministic intrinsic values and Margin of Safety', () => {
  const tcs = getDemoCompanyFinancialAnalysis('demo-tcs', 'CONSOLIDATED')!;
  const benchmarks = extractReportedBenchmarks(
    tcs.annualStatements,
    tcs.ttmStatement,
    tcs.shareholdingPatterns,
  );
  const assumptions = deriveDefaultValuationInputs(benchmarks);

  const result = runDeterministicValuation({
    assumptions,
    annualStatements: tcs.annualStatements,
    benchmarks,
    currentPriceInr: tcs.company.lastPriceInr,
    marketCapCr: tcs.company.marketCapCr,
    peRatio: tcs.company.peRatio,
    pbRatio: tcs.company.pbRatio,
    priceDataTier: tcs.company.priceDataTier,
    marketDataSource: tcs.company.marketDataSource,
    marketDataUpdatedAt: tcs.company.marketDataUpdatedAt,
  });

  assert.equal(result.valid, true);
  assert.equal(result.scenarios.BASE.projections.length, 10);

  const consVal = result.scenarios.CONSERVATIVE.dcf.intrinsicValuePerShareInr;
  const baseVal = result.scenarios.BASE.dcf.intrinsicValuePerShareInr;
  const optVal = result.scenarios.OPTIMISTIC.dcf.intrinsicValuePerShareInr;

  assert.ok(consVal !== null && baseVal !== null && optVal !== null);
  assert.ok(consVal! < baseVal! && baseVal! < optVal!, 'Conservative < Base < Optimistic');

  assert.ok(result.scenarios.BASE.ownerEarnings.intrinsicValuePerShareInr !== null);
  assert.ok(result.scenarios.BASE.earningsBased.intrinsicValuePerShareInr !== null);
  assert.equal(result.historicalComparison.horizons.length, 4);
});

test('analyzeFreeCashFlowHistory flags negative and low-conversion cash flows on KPIL', () => {
  const kpil = getDemoCompanyFinancialAnalysis('demo-kpil', 'CONSOLIDATED')!;
  const benchmarks = extractReportedBenchmarks(
    kpil.annualStatements,
    kpil.ttmStatement,
    kpil.shareholdingPatterns,
  );
  const fcfAnalysis = analyzeFreeCashFlowHistory(kpil.annualStatements, benchmarks);

  assert.equal(fcfAnalysis.isCashFlowUnreliable, true);
  assert.ok(fcfAnalysis.negativeFcfYears >= 1);
  assert.ok(fcfAnalysis.flags.some((f) => f.code === 'NEGATIVE_LATEST_FCF'));
});

test('missing shares outstanding or missing revenue returns Unavailable instead of fabricating zero', () => {
  const sparse = getDemoCompanyFinancialAnalysis('demo-missing-metrics', 'STANDALONE')!;
  const benchmarks = extractReportedBenchmarks(
    sparse.annualStatements,
    sparse.ttmStatement,
    sparse.shareholdingPatterns,
  );
  const assumptions = deriveDefaultValuationInputs(benchmarks);

  const result = runDeterministicValuation({
    assumptions,
    annualStatements: sparse.annualStatements,
    benchmarks,
    currentPriceInr: sparse.company.lastPriceInr,
    marketCapCr: sparse.company.marketCapCr,
    peRatio: sparse.company.peRatio,
    pbRatio: sparse.company.pbRatio,
    priceDataTier: sparse.company.priceDataTier,
    marketDataSource: sparse.company.marketDataSource,
    marketDataUpdatedAt: sparse.company.marketDataUpdatedAt,
  });

  assert.equal(result.scenarios.BASE.primaryIntrinsicValuePerShareInr, null);
  assert.equal(result.scenarios.BASE.primaryVerdict, 'UNAVAILABLE');
  assert.equal(result.scenarios.BASE.primaryMarginOfSafetyPct, null);
});

test('sensitivity matrix masks WACC <= terminal growth cells and determines Margin of Safety verdicts accurately', () => {
  assert.deepEqual(determineMarginOfSafetyAndVerdict(4000, 2800, 25), {
    marginOfSafetyPct: 30,
    verdict: 'UNDERVALUED',
  });
  assert.deepEqual(determineMarginOfSafetyAndVerdict(3000, 2850, 25), {
    marginOfSafetyPct: 5,
    verdict: 'FAIRLY_VALUED',
  });
  assert.deepEqual(determineMarginOfSafetyAndVerdict(2000, 2800, 25), {
    marginOfSafetyPct: -40,
    verdict: 'OVERVALUED',
  });
  assert.deepEqual(determineMarginOfSafetyAndVerdict(2000, null, 25), {
    marginOfSafetyPct: null,
    verdict: 'UNAVAILABLE',
  });

  const tcs = getDemoCompanyFinancialAnalysis('demo-tcs', 'CONSOLIDATED')!;
  const benchmarks = extractReportedBenchmarks(
    tcs.annualStatements,
    tcs.ttmStatement,
    tcs.shareholdingPatterns,
  );
  const assumptions = deriveDefaultValuationInputs(benchmarks);
  assumptions.scenarios.BASE.discountRatePct = 8.5;
  assumptions.scenarios.BASE.terminalGrowthPct = 7.5;

  const matrix = buildSensitivityMatrix(assumptions, tcs.company.lastPriceInr);
  const invalidCells = matrix.rows.flat().filter((c) => !c.isValid);
  assert.ok(invalidCells.length > 0);
  for (const cell of invalidCells) {
    assert.equal(cell.intrinsicValuePerShareInr, null);
    assert.equal(cell.verdict, 'UNAVAILABLE');
  }
});
