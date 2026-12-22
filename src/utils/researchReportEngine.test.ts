import assert from 'node:assert/strict';
import test from 'node:test';
import { getDemoCompanyFinancialAnalysis } from './demoFinancialAnalysis.ts';
import { buildDemoCompanyResearchDossier } from './demoCompanyResearch.ts';
import {
  analyzeFreeCashFlowHistory,
  deriveDefaultValuationInputs,
  extractReportedBenchmarks,
  runDeterministicValuation,
} from './valuationEngine.ts';
import { computeIntegratedInvestmentScore, DEFAULT_SCORING_WEIGHTS } from './investmentScoring.ts';
import { buildDemoMonitoringSeed } from './monitoringEngine.ts';
import {
  buildGroundedContextObject,
  composeReportDocumentSections,
  detectDataGapsAndConflicts,
  renderReportMarkdown,
  renderResearchReportPdfBuffer,
  sanitizeReportFilename,
} from './researchReportEngine.ts';
import type { CompanyValuationWorkspaceResponse } from '../types/valuation.ts';
import type { CompanyInvestmentScoringResponse } from '../types/investmentScoring.ts';

function buildFixtureContext(companyId = 'demo-tcs') {
  const financialAnalysis = getDemoCompanyFinancialAnalysis(companyId, 'CONSOLIDATED');
  assert.ok(financialAnalysis);
  const qualityDossier = buildDemoCompanyResearchDossier(companyId);
  assert.ok(qualityDossier);

  const benchmarks = extractReportedBenchmarks(
    financialAnalysis.annualStatements,
    financialAnalysis.ttmStatement,
    financialAnalysis.shareholdingPatterns,
  );
  const fcfAnalysis = analyzeFreeCashFlowHistory(financialAnalysis.annualStatements, benchmarks);
  const defaultAssumptions = deriveDefaultValuationInputs(benchmarks);
  const calculation = runDeterministicValuation({
    assumptions: defaultAssumptions,
    annualStatements: financialAnalysis.annualStatements,
    benchmarks,
    currentPriceInr: financialAnalysis.company.lastPriceInr,
    marketCapCr: financialAnalysis.company.marketCapCr,
    peRatio: financialAnalysis.company.peRatio,
    pbRatio: financialAnalysis.company.pbRatio,
    priceDataTier: financialAnalysis.company.priceDataTier,
    marketDataSource: financialAnalysis.company.marketDataSource,
    marketDataUpdatedAt: financialAnalysis.company.marketDataUpdatedAt,
  });

  const valuationWorkspace: CompanyValuationWorkspaceResponse = {
    mode: 'demo',
    databaseConnected: false,
    databaseNotice: null,
    storageMode: 'demo-session',
    company: financialAnalysis.company,
    requestedBasis: 'CONSOLIDATED',
    activeBasis: financialAnalysis.activeBasis,
    availableBases: financialAnalysis.availableBases,
    basisNotice: financialAnalysis.basisNotice,
    benchmarks,
    fcfAnalysis,
    defaultAssumptions,
    calculation,
    savedModels: [],
    fetchedAt: '2026-11-01T00:00:00.000Z',
  };

  const evaluation = computeIntegratedInvestmentScore({
    dossier: qualityDossier,
    analysis: financialAnalysis,
    benchmarks,
    fcfAnalysis,
    valuationCalc: calculation,
    weights: DEFAULT_SCORING_WEIGHTS,
  });

  const scoringWorkspace: CompanyInvestmentScoringResponse = {
    mode: 'demo',
    databaseConnected: false,
    databaseNotice: null,
    storageMode: 'demo-session',
    company: financialAnalysis.company,
    requestedBasis: 'CONSOLIDATED',
    activeBasis: financialAnalysis.activeBasis,
    availableBases: financialAnalysis.availableBases,
    basisNotice: financialAnalysis.basisNotice,
    evaluation,
    aiExplanation: null,
    savedScores: [],
    fetchedAt: '2026-11-01T00:00:00.000Z',
  };

  const seed = buildDemoMonitoringSeed();
  const recentAnnouncements = seed.announcements.filter((a) => a.companyId === companyId);

  return buildGroundedContextObject({
    financialAnalysis,
    qualityDossier,
    valuationWorkspace,
    scoringWorkspace,
    recentAnnouncements,
  });
}

test('detectDataGapsAndConflicts flags missing price and stale statements accurately', () => {
  const ctx = buildFixtureContext('demo-tcs');
  const modifiedAnalysis = {
    ...ctx.financialAnalysis,
    company: {
      ...ctx.financialAnalysis.company,
      lastPriceInr: null,
      priceDataTier: 'UNAVAILABLE' as const,
    },
    latestReportingPeriodEnd: '2022-03-31',
  };

  const result = detectDataGapsAndConflicts(
    {
      financialAnalysis: modifiedAnalysis,
      qualityDossier: ctx.qualityDossier,
      valuationWorkspace: ctx.valuationWorkspace,
      scoringWorkspace: ctx.scoringWorkspace,
      recentAnnouncements: [],
    },
    new Date('2026-11-01T00:00:00.000Z'),
  );

  assert.equal(result.completenessStatus, 'PARTIAL');
  assert.ok(result.warnings.some((w) => w.code === 'UNAVAILABLE_MARKET_PRICE' && w.kind === 'MISSING'));
  assert.ok(result.warnings.some((w) => w.code === 'STALE_FINANCIAL_STATEMENTS' && w.kind === 'STALE'));
  assert.ok(result.warnings.some((w) => w.code === 'NO_MONITORED_ANNOUNCEMENTS'));
});

test('composeReportDocumentSections generates all 14 separated sections without NaN or undefined', () => {
  const ctx = buildFixtureContext('demo-tcs');
  const doc = composeReportDocumentSections({
    context: ctx,
    aiSynthesis: {
      executiveSummary: 'High-ROCE IT services leader with durable enterprise client retention.',
      businessModelAndMoatNarrative: 'Deep switching costs across global banking and retail clients.',
      managementAndGovernanceNarrative: 'Zero promoter pledging and consistent dividend payout track record.',
      financialAndStrengthNarrative: 'Debt-free balance sheet with strong CFO/PAT cash conversion.',
      industryAndCompetitiveNarrative: 'Maintains sector-leading operating margins versus Indian IT peers.',
      valuationAndMosNarrative: 'Trades close to conservative intrinsic value bounds.',
      threeScoresInterpretation: 'High quality and financial strength offset moderate valuation comfort.',
      bullCaseThesis: ['Cloud and AI modernization pipelines support multi-year deal flow.'],
      bearCaseRisks: ['Discretionary US/EU IT spending slowdown could compress near-term growth.'],
      recentAnnouncementsImpact: 'Recent dividend and quarterly results confirm stable execution.',
      finalResearchConclusion: 'High quality compounder subject to valuation discipline at entry.',
    },
    modelUsed: 'gemini-4-hydrogen',
    generatedAt: '2026-11-30T08:00:00.000Z',
  });

  assert.equal(doc.sections.length, 14);
  assert.equal(doc.synthesisMode, 'AI_SYNTHESIS');
  const md = renderReportMarkdown(doc);
  assert.ok(!md.includes('NaN'));
  assert.ok(!md.includes('undefined'));
  assert.ok(md.includes('Reported Facts'));
  assert.ok(md.includes('Calculated Metrics'));
  assert.ok(md.includes('Interpretation & Opinions'));
  assert.ok(md.includes('does NOT constitute personalized investment advice'));
});

test('renderResearchReportPdfBuffer produces a valid multi-page binary PDF buffer', async () => {
  const ctx = buildFixtureContext('demo-tcs');
  const doc = composeReportDocumentSections({
    context: ctx,
    aiSynthesis: null,
    modelUsed: 'deterministic-fact-pack',
    generatedAt: '2026-11-30T08:00:00.000Z',
  });

  const pdfBuffer = await renderResearchReportPdfBuffer(doc);
  assert.ok(Buffer.isBuffer(pdfBuffer));
  assert.ok(pdfBuffer.length > 3000, `Expected substantial PDF, got ${pdfBuffer.length} bytes`);
  assert.equal(pdfBuffer.subarray(0, 5).toString('utf8'), '%PDF-');
  assert.equal(sanitizeReportFilename('NSE:TCS', 'rpt_01?x'), 'INVESTOR360_NSE_TCS_rpt_01x.pdf');
});
