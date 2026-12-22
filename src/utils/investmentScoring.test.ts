import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDemoCompanyResearchDossier } from './demoCompanyResearch.ts';
import { getDemoCompanyFinancialAnalysis } from './demoFinancialAnalysis.ts';
import {
  computeIntegratedInvestmentScore,
  DEFAULT_SCORING_WEIGHTS,
  validateScoringWeightsConfig,
} from './investmentScoring.ts';
import {
  analyzeFreeCashFlowHistory,
  deriveDefaultValuationInputs,
  extractReportedBenchmarks,
  runDeterministicValuation,
} from './valuationEngine.ts';

function evaluateDemoCompany(
  companyId: string,
  weights = DEFAULT_SCORING_WEIGHTS,
  referenceNow = new Date('2026-11-26T10:00:00Z'),
) {
  const dossier = buildDemoCompanyResearchDossier(companyId);
  assert.ok(dossier, `Expected demo research dossier for ${companyId}`);
  const analysis = getDemoCompanyFinancialAnalysis(companyId, 'CONSOLIDATED');
  assert.ok(analysis, `Expected demo financial analysis for ${companyId}`);
  const benchmarks = extractReportedBenchmarks(
    analysis.annualStatements,
    analysis.ttmStatement,
    analysis.shareholdingPatterns,
  );
  const fcfAnalysis = analyzeFreeCashFlowHistory(analysis.annualStatements, benchmarks);
  const assumptions = deriveDefaultValuationInputs(benchmarks);
  const valuationCalc = runDeterministicValuation({
    assumptions,
    annualStatements: analysis.annualStatements,
    benchmarks,
    currentPriceInr: analysis.company.lastPriceInr,
    marketCapCr: analysis.company.marketCapCr,
    peRatio: analysis.company.peRatio,
    pbRatio: analysis.company.pbRatio,
    priceDataTier: analysis.company.priceDataTier,
    marketDataSource: analysis.company.marketDataSource,
    marketDataUpdatedAt: analysis.company.marketDataUpdatedAt,
  });

  return computeIntegratedInvestmentScore({
    dossier,
    analysis,
    benchmarks,
    fcfAnalysis,
    valuationCalc,
    weights,
    referenceNow,
  });
}

test('validateScoringWeightsConfig enforces finite non-negative weights summing to 100%', () => {
  const ok = validateScoringWeightsConfig({
    businessQualityPct: 50,
    financialStrengthPct: 30,
    valuationAttractivenessPct: 20,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.weights.businessQualityPct, 50);

  const badSum = validateScoringWeightsConfig({
    businessQualityPct: 50,
    financialStrengthPct: 40,
    valuationAttractivenessPct: 20,
  });
  assert.equal(badSum.valid, false);
  assert.ok(badSum.errors[0].includes('sum to 100%'));

  const neg = validateScoringWeightsConfig({
    businessQualityPct: -10,
    financialStrengthPct: 60,
    valuationAttractivenessPct: 50,
  });
  assert.equal(neg.valid, false);
});

test('three independent pillars evaluate TCS with high quality/financials and conservative valuation impact', () => {
  const evalTcs = evaluateDemoCompany('demo-tcs');

  assert.equal(evalTcs.businessQuality.components.length, 6);
  assert.equal(evalTcs.financialStrength.components.length, 6);
  assert.equal(evalTcs.valuationAttractiveness.components.length, 5);

  assert.ok(evalTcs.businessQuality.score >= 80);
  assert.ok(evalTcs.financialStrength.score >= 85);
  assert.ok(evalTcs.valuationAttractiveness.score < evalTcs.financialStrength.score);
  assert.equal(evalTcs.totalPenaltyPoints, 0);
  assert.equal(evalTcs.overallDataCoveragePct, 100);
  assert.ok(['Strong', 'Good'].includes(evalTcs.rating));
  assert.ok(evalTcs.strengths.length > 0);
});

test('configurable weights shift composite score deterministically', () => {
  const qualityHeavy = evaluateDemoCompany('demo-tcs', {
    businessQualityPct: 60,
    financialStrengthPct: 35,
    valuationAttractivenessPct: 5,
  });
  const valuationHeavy = evaluateDemoCompany('demo-tcs', {
    businessQualityPct: 10,
    financialStrengthPct: 15,
    valuationAttractivenessPct: 75,
  });

  // TCS has high quality/financials and expensive DCF valuation, so qualityHeavy > valuationHeavy
  assert.ok(qualityHeavy.compositeScore > valuationHeavy.compositeScore);
  assert.equal(qualityHeavy.businessQuality.score, valuationHeavy.businessQuality.score);
  assert.equal(qualityHeavy.financialStrength.score, valuationHeavy.financialStrength.score);
});

test('governance and financial-risk penalties reduce KPIL composite score and cap rating', () => {
  const evalKpil = evaluateDemoCompany('demo-kpil');

  assert.ok(evalKpil.penalties.some((p) => p.category === 'GOVERNANCE'));
  assert.ok(evalKpil.penalties.some((p) => p.category === 'FINANCIAL_RISK'));
  assert.ok(evalKpil.totalPenaltyPoints >= 15);
  assert.ok(evalKpil.compositeScore < evalKpil.rawWeightedComposite);
  assert.ok(['Average', 'Weak', 'Avoid'].includes(evalKpil.rating));
  assert.ok(evalKpil.investmentRisks.length > 0);
});

test('missing data is never rewarded with high score and caps rating on sparse companies', () => {
  const evalMissing = evaluateDemoCompany('demo-missing-metrics');

  assert.ok(evalMissing.overallDataCoveragePct < 60);
  assert.equal(evalMissing.hasInsufficientOrOutdatedData, true);
  assert.ok(evalMissing.penalties.some((p) => p.code === 'PEN_INSUFFICIENT_DATA'));
  assert.ok(evalMissing.dataQualityFlags.some((f) => f.code === 'INSUFFICIENT_COVERAGE'));
  assert.equal(evalMissing.valuationAttractiveness.score, 0);
  assert.ok(evalMissing.compositeScore < 35);
  assert.equal(evalMissing.rating, 'Avoid');
});

test('outdated filings and stale market prices are explicitly flagged', () => {
  const futureCheck = evaluateDemoCompany('demo-tcs', DEFAULT_SCORING_WEIGHTS, new Date('2028-06-01T00:00:00Z'));
  assert.equal(futureCheck.hasInsufficientOrOutdatedData, true);
  assert.ok(futureCheck.dataQualityFlags.some((f) => f.code === 'MISSING_OR_STALE_PRICE'));
  assert.ok(futureCheck.dataQualityFlags.some((f) => f.code === 'OUTDATED_FILINGS'));
});
