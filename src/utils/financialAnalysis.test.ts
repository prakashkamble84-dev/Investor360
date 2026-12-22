import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFinancialStatementsCsvFilename,
  buildStructuredStatements,
  computeCagrPct,
  computeCfoToPatRatio,
  computeFinancialDiagnostics,
  computeFreeCashFlowCr,
  computeMarginPct,
  computeMultiYearSummaryMetrics,
  computeNetDebtCr,
  formatFinancialStatementsCsv,
} from './financialAnalysis.ts';
import { getDemoCompanyFinancialAnalysis } from './demoFinancialAnalysis.ts';

test('deterministic financial ratios never coerce missing null values to zero', () => {
  assert.equal(computeMarginPct(null, 1000), null);
  assert.equal(computeMarginPct(150, null), null);
  assert.equal(computeMarginPct(150, 0), null);
  assert.equal(computeMarginPct(250, 1000), 25);

  assert.equal(computeFreeCashFlowCr(null, null, 120), null);
  assert.equal(computeFreeCashFlowCr(null, 500, null), null);
  assert.equal(computeFreeCashFlowCr(null, 500, 120), 380);
  assert.equal(computeFreeCashFlowCr(395, 500, 120), 395);

  assert.equal(computeNetDebtCr(null, 100), null);
  assert.equal(computeNetDebtCr(500, null), null);
  assert.equal(computeNetDebtCr(500, 150), 350);

  assert.equal(computeCfoToPatRatio(null, 200), null);
  assert.equal(computeCfoToPatRatio(180, null), null);
  assert.equal(computeCfoToPatRatio(180, 0), null);
  assert.equal(computeCfoToPatRatio(220, 200), 1.1);

  assert.equal(computeCagrPct([100, null, 144], 2), 20);
  assert.equal(computeCagrPct([null, 120, 144], 2), null);
});

test('buildStructuredStatements separates Consolidated vs Standalone strictly and computes YoY correctly', () => {
  const tcsStandalone = getDemoCompanyFinancialAnalysis('demo-tcs', 'STANDALONE');
  assert.ok(tcsStandalone);
  assert.equal(tcsStandalone.activeBasis, 'STANDALONE');
  assert.equal(tcsStandalone.annualStatements.length, 10);
  assert.equal(tcsStandalone.annualStatements[0].fiscalYear, 'FY2017');
  assert.equal(tcsStandalone.annualStatements[9].fiscalYear, 'FY2026');
  assert.equal(tcsStandalone.annualStatements[0].revenueYoYPct, null);
  assert.ok(tcsStandalone.annualStatements[9].revenueYoYPct !== null);

  // TTM and quarterly are Consolidated-only on demo-tcs, so Standalone view must NOT leak Consolidated TTM/Quarterly
  assert.equal(tcsStandalone.quarterlyStatements.length, 0);
  assert.equal(tcsStandalone.ttmStatement, null);

  const tcsConsol = getDemoCompanyFinancialAnalysis('demo-tcs', 'CONSOLIDATED');
  assert.ok(tcsConsol);
  assert.equal(tcsConsol.activeBasis, 'CONSOLIDATED');
  assert.equal(tcsConsol.annualStatements.length, 10);
  assert.equal(tcsConsol.quarterlyStatements.length, 6);
  assert.ok(tcsConsol.ttmStatement !== null);

  // Verify Q1 FY2026 YoY compares against Q1 FY2025 (66840 vs 62613 = +6.75%)
  const q1Fy26 = tcsConsol.quarterlyStatements.find(
    (q) => q.fiscalYear === 'FY2026' && q.periodType === 'Q1',
  );
  assert.ok(q1Fy26);
  assert.equal(q1Fy26.revenueYoYPct, 6.75);
});

test('buildStructuredStatements flags unavailable basis cleanly when requested basis does not exist', () => {
  const kpilStandalone = getDemoCompanyFinancialAnalysis('demo-kpil', 'STANDALONE');
  assert.ok(kpilStandalone);
  assert.equal(kpilStandalone.activeBasis, 'CONSOLIDATED');
  assert.ok(kpilStandalone.basisNotice?.includes('STANDALONE statements are unavailable'));

  const emptyStructured = buildStructuredStatements([], 'CONSOLIDATED');
  assert.equal(emptyStructured.availableBases.length, 0);
  assert.equal(emptyStructured.annualStatements.length, 0);
  assert.ok(emptyStructured.basisNotice);
});

test('deterministic diagnostic flags distinguish compounders, leveraged cash-lagging issuers, cyclicality, and missing data', () => {
  const tcs = getDemoCompanyFinancialAnalysis('demo-tcs', 'CONSOLIDATED')!;
  assert.equal(tcs.diagnostics.length, 5);
  assert.equal(
    tcs.diagnostics.find((f) => f.category === 'GROWTH_PROFITABILITY')?.severity,
    'POSITIVE',
  );
  assert.equal(
    tcs.diagnostics.find((f) => f.category === 'EARNINGS_CASH_FLOW')?.severity,
    'POSITIVE',
  );
  assert.equal(
    tcs.diagnostics.find((f) => f.category === 'DILUTION_PLEDGE')?.severity,
    'POSITIVE',
  );

  // Kalpataru Projects: rising debt + margin compression + CFO/PAT mismatch + high pledge + dilution
  const kpil = getDemoCompanyFinancialAnalysis('demo-kpil', 'CONSOLIDATED')!;
  assert.equal(
    kpil.diagnostics.find((f) => f.category === 'DEBT_MARGINS')?.severity,
    'RISK',
  );
  assert.equal(
    kpil.diagnostics.find((f) => f.category === 'EARNINGS_CASH_FLOW')?.severity,
    'RISK',
  );
  assert.equal(
    kpil.diagnostics.find((f) => f.category === 'DILUTION_PLEDGE')?.severity,
    'RISK',
  );

  // Cummins India: capital goods margin swing triggers cyclicality warning/risk
  const cummins = getDemoCompanyFinancialAnalysis('demo-cummins', 'STANDALONE')!;
  const cumminsCycle = cummins.diagnostics.find((f) => f.category === 'CYCLICALITY_CONSISTENCY');
  assert.ok(cumminsCycle && (cumminsCycle.severity === 'WATCH' || cumminsCycle.severity === 'RISK'));

  // Bharat Precision: sparse 2-year statements with missing CFO/debt/shareholding stay UNAVAILABLE
  const sparse = getDemoCompanyFinancialAnalysis('demo-missing-metrics', 'STANDALONE')!;
  assert.equal(sparse.summaryMetrics.revenueCagr5YrPct, null);
  assert.equal(sparse.summaryMetrics.cumulativeCfoToPat, null);
  assert.equal(
    sparse.diagnostics.find((f) => f.category === 'GROWTH_PROFITABILITY')?.severity,
    'UNAVAILABLE',
  );
  assert.equal(
    sparse.diagnostics.find((f) => f.category === 'DEBT_MARGINS')?.severity,
    'UNAVAILABLE',
  );
  assert.equal(
    sparse.diagnostics.find((f) => f.category === 'EARNINGS_CASH_FLOW')?.severity,
    'UNAVAILABLE',
  );
  assert.equal(
    sparse.diagnostics.find((f) => f.category === 'DILUTION_PLEDGE')?.severity,
    'UNAVAILABLE',
  );

  const summary = computeMultiYearSummaryMetrics(tcs.annualStatements);
  assert.ok(summary.revenueCagr10YrPct !== null && summary.revenueCagr10YrPct > 0);
  assert.ok(summary.cumulativeCfoToPat !== null && summary.cumulativeCfoToPat > 0.9);
  const directFlags = computeFinancialDiagnostics(tcs.annualStatements, tcs.shareholdingPatterns);
  assert.equal(directFlags.length, 5);
});

test('formatFinancialStatementsCsv preserves missing nulls as blank, keeps negatives numeric, and neutralizes formula prefixes', () => {
  const sparse = getDemoCompanyFinancialAnalysis('demo-missing-metrics', 'STANDALONE')!;
  const filename = buildFinancialStatementsCsvFilename(
    sparse.company,
    sparse.activeBasis,
    'annual',
    true,
  );
  assert.equal(filename, 'investor360-543990-standalone-annual-demo.csv');

  const csv = formatFinancialStatementsCsv({
    company: {
      ...sparse.company,
      companyName: '=HYPERLINK("http://evil")',
    },
    activeBasis: sparse.activeBasis,
    horizon: 'annual',
    columns: sparse.annualStatements,
    statementSource: sparse.statementSource,
    latestReportingPeriodEnd: sparse.latestReportingPeriodEnd,
    latestUpdatedAt: sparse.latestUpdatedAt,
    isDemo: true,
  });

  // Neutralized formula cell in metadata
  assert.ok(csv.includes('"\'=HYPERLINK(""http://evil"")"'));
  // Missing PAT in FY2025 must remain blank after FY2024's 28, never 0
  const patLine = csv.split('\r\n').find((line) => line.startsWith('Net Profit (PAT),'));
  assert.equal(patLine, 'Net Profit (PAT),Income Statement,INR Cr,28,');

  // Negative numbers on KPIL (e.g. CFO -140, FCF -755) must stay numeric without apostrophe prefix
  const kpil = getDemoCompanyFinancialAnalysis('demo-kpil', 'CONSOLIDATED')!;
  const kpilCsv = formatFinancialStatementsCsv({
    company: kpil.company,
    activeBasis: kpil.activeBasis,
    horizon: 'annual',
    columns: kpil.annualStatements,
    statementSource: kpil.statementSource,
    latestReportingPeriodEnd: kpil.latestReportingPeriodEnd,
    latestUpdatedAt: kpil.latestUpdatedAt,
    isDemo: true,
  });
  const cfoLine = kpilCsv.split('\r\n').find((line) => line.startsWith('Operating Cash Flow (CFO),'));
  assert.ok(cfoLine?.endsWith(',-140'));
});

