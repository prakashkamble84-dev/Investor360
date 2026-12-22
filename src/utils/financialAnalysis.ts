import type { AccountingBasis, StatementPeriod } from '../types/market.ts';
import type {
  FinancialCompanySummary,
  FinancialDiagnosticFlag,
  FinancialStatementRecord,
  MultiYearSummaryMetrics,
  RawFinancialStatementInput,
  ShareholdingQuarterRecord,
} from '../types/financialAnalysis.ts';
import { computeDebtToEquity, computeYoYGrowthPct } from './screener.ts';

export function parseFiscalYearNumber(fiscalYear: string): number {
  const match = /(\d{2,4})$/.exec(fiscalYear.trim());
  if (!match) return 0;
  const num = Number(match[1]);
  if (!Number.isFinite(num)) return 0;
  return num < 100 ? 2000 + num : num;
}

const QUARTER_ORDER: Record<string, number> = {
  Q1: 1,
  Q2: 2,
  Q3: 3,
  Q4: 4,
};

export function formatStatementPeriodLabel(
  fiscalYear: string,
  periodType: StatementPeriod,
): string {
  if (periodType === 'ANNUAL') return fiscalYear;
  if (periodType === 'TTM') return `TTM (${fiscalYear})`;
  return `${periodType} ${fiscalYear}`;
}

export function computeMarginPct(
  numeratorCr: number | null | undefined,
  revenueCr: number | null | undefined,
): number | null {
  if (
    numeratorCr === null ||
    numeratorCr === undefined ||
    revenueCr === null ||
    revenueCr === undefined ||
    !Number.isFinite(numeratorCr) ||
    !Number.isFinite(revenueCr) ||
    revenueCr <= 0
  ) {
    return null;
  }
  return Number(((numeratorCr / revenueCr) * 100).toFixed(2));
}

/**
 * Computes Free Cash Flow safely. Never coerces missing CapEx or CFO to zero.
 */
export function computeFreeCashFlowCr(
  reportedFcfCr: number | null | undefined,
  cfoCr: number | null | undefined,
  capexCr: number | null | undefined,
): number | null {
  if (reportedFcfCr !== null && reportedFcfCr !== undefined && Number.isFinite(reportedFcfCr)) {
    return Number(reportedFcfCr.toFixed(2));
  }
  if (
    cfoCr === null ||
    cfoCr === undefined ||
    capexCr === null ||
    capexCr === undefined ||
    !Number.isFinite(cfoCr) ||
    !Number.isFinite(capexCr)
  ) {
    return null;
  }
  return Number((cfoCr - Math.abs(capexCr)).toFixed(2));
}

export function computeNetDebtCr(
  totalDebtCr: number | null | undefined,
  cashAndEquivalentsCr: number | null | undefined,
): number | null {
  if (
    totalDebtCr === null ||
    totalDebtCr === undefined ||
    cashAndEquivalentsCr === null ||
    cashAndEquivalentsCr === undefined ||
    !Number.isFinite(totalDebtCr) ||
    !Number.isFinite(cashAndEquivalentsCr)
  ) {
    return null;
  }
  return Number((totalDebtCr - cashAndEquivalentsCr).toFixed(2));
}

export function computeCfoToPatRatio(
  cfoCr: number | null | undefined,
  patCr: number | null | undefined,
): number | null {
  if (
    cfoCr === null ||
    cfoCr === undefined ||
    patCr === null ||
    patCr === undefined ||
    !Number.isFinite(cfoCr) ||
    !Number.isFinite(patCr) ||
    patCr <= 0
  ) {
    return null;
  }
  return Number((cfoCr / patCr).toFixed(2));
}

export function computeCagrPct(
  values: ReadonlyArray<number | null>,
  yearsSpan: number,
): number | null {
  if (yearsSpan <= 0 || values.length <= yearsSpan) {
    return null;
  }
  const endValue = values[values.length - 1];
  const startValue = values[values.length - 1 - yearsSpan];
  if (
    startValue === null ||
    endValue === null ||
    !Number.isFinite(startValue) ||
    !Number.isFinite(endValue) ||
    startValue <= 0 ||
    endValue <= 0
  ) {
    return null;
  }
  const cagr = (Math.pow(endValue / startValue, 1 / yearsSpan) - 1) * 100;
  return Number.isFinite(cagr) ? Number(cagr.toFixed(2)) : null;
}

function buildEnrichedStatement(
  raw: RawFinancialStatementInput,
  priorForGrowth: RawFinancialStatementInput | null,
): FinancialStatementRecord {
  const freeCashFlowCr = computeFreeCashFlowCr(raw.freeCashFlowCr, raw.cfoCr, raw.capexCr);
  const netDebtCr = computeNetDebtCr(raw.totalDebtCr, raw.cashAndEquivalentsCr);

  return {
    id: raw.id,
    companyId: raw.companyId,
    fiscalYear: raw.fiscalYear,
    periodType: raw.periodType,
    periodLabel: formatStatementPeriodLabel(raw.fiscalYear, raw.periodType),
    accountingBasis: raw.accountingBasis,
    reportingPeriodEnd: raw.reportingPeriodEnd,
    revenueCr: raw.revenueCr,
    ebitdaCr: raw.ebitdaCr,
    ebitCr: raw.ebitCr,
    patCr: raw.patCr,
    epsInr: raw.epsInr,
    cfoCr: raw.cfoCr,
    capexCr: raw.capexCr,
    freeCashFlowCr,
    totalDebtCr: raw.totalDebtCr,
    cashAndEquivalentsCr: raw.cashAndEquivalentsCr,
    netDebtCr,
    shareholdersEquityCr: raw.shareholdersEquityCr,
    workingCapitalCr: raw.workingCapitalCr,
    sharesOutstandingCr: raw.sharesOutstandingCr,
    roePct: raw.roePct,
    rocePct: raw.rocePct,
    ebitdaMarginPct: computeMarginPct(raw.ebitdaCr, raw.revenueCr),
    ebitMarginPct: computeMarginPct(raw.ebitCr, raw.revenueCr),
    netMarginPct: computeMarginPct(raw.patCr, raw.revenueCr),
    debtToEquity: computeDebtToEquity(raw.totalDebtCr, raw.shareholdersEquityCr),
    cfoToPatRatio: computeCfoToPatRatio(raw.cfoCr, raw.patCr),
    workingCapitalPctOfRevenue: computeMarginPct(raw.workingCapitalCr, raw.revenueCr),
    revenueYoYPct: computeYoYGrowthPct(raw.revenueCr, priorForGrowth?.revenueCr),
    ebitdaYoYPct: computeYoYGrowthPct(raw.ebitdaCr, priorForGrowth?.ebitdaCr),
    patYoYPct: computeYoYGrowthPct(raw.patCr, priorForGrowth?.patCr),
    epsYoYPct: computeYoYGrowthPct(raw.epsInr, priorForGrowth?.epsInr),
    sourceFilingRef: raw.sourceFilingRef,
    updatedAt: raw.updatedAt,
  };
}

/**
 * Separates and structures statements strictly for the requested accounting basis
 * without ever blending Consolidated and Standalone filings.
 */
export function buildStructuredStatements(
  rawStatements: ReadonlyArray<RawFinancialStatementInput>,
  requestedBasis: AccountingBasis,
): {
  availableBases: AccountingBasis[];
  activeBasis: AccountingBasis;
  basisNotice: string | null;
  annualStatements: FinancialStatementRecord[];
  quarterlyStatements: FinancialStatementRecord[];
  ttmStatement: FinancialStatementRecord | null;
} {
  const availableBases: AccountingBasis[] = [];
  if (rawStatements.some((s) => s.accountingBasis === 'CONSOLIDATED')) {
    availableBases.push('CONSOLIDATED');
  }
  if (rawStatements.some((s) => s.accountingBasis === 'STANDALONE')) {
    availableBases.push('STANDALONE');
  }

  let activeBasis: AccountingBasis = requestedBasis;
  let basisNotice: string | null = null;

  if (availableBases.length > 0 && !availableBases.includes(requestedBasis)) {
    activeBasis = availableBases[0];
    basisNotice = `${requestedBasis} statements are unavailable for this company; displaying ${activeBasis} filings instead.`;
  } else if (availableBases.length === 0) {
    basisNotice = `No ${requestedBasis.toLowerCase()} or standalone financial statements have been recorded yet.`;
  }

  const scoped = rawStatements.filter((s) => s.accountingBasis === activeBasis);

  // 10-year annual series sorted chronologically ascending
  const annualRaw = scoped
    .filter((s) => s.periodType === 'ANNUAL')
    .sort((a, b) => parseFiscalYearNumber(a.fiscalYear) - parseFiscalYearNumber(b.fiscalYear))
    .slice(-10);

  const annualStatements = annualRaw.map((row, idx) =>
    buildEnrichedStatement(row, idx > 0 ? annualRaw[idx - 1] : null),
  );

  // Quarterly series sorted chronologically ascending; YoY compares against same quarter prior FY
  const quarterlyRaw = scoped
    .filter((s) => s.periodType in QUARTER_ORDER)
    .sort((a, b) => {
      const fyDiff = parseFiscalYearNumber(a.fiscalYear) - parseFiscalYearNumber(b.fiscalYear);
      if (fyDiff !== 0) return fyDiff;
      return (QUARTER_ORDER[a.periodType] ?? 0) - (QUARTER_ORDER[b.periodType] ?? 0);
    });

  const quarterByKey = new Map<string, RawFinancialStatementInput>();
  for (const q of quarterlyRaw) {
    quarterByKey.set(`${parseFiscalYearNumber(q.fiscalYear)}-${q.periodType}`, q);
  }

  const quarterlyStatements = quarterlyRaw.map((row) => {
    const fyNum = parseFiscalYearNumber(row.fiscalYear);
    const priorYearSameQuarter = quarterByKey.get(`${fyNum - 1}-${row.periodType}`) ?? null;
    return buildEnrichedStatement(row, priorYearSameQuarter);
  });

  // TTM statement (latest available)
  const ttmRaw =
    scoped
      .filter((s) => s.periodType === 'TTM')
      .sort((a, b) => parseFiscalYearNumber(b.fiscalYear) - parseFiscalYearNumber(a.fiscalYear))[0] ??
    null;

  const priorAnnualForTtm =
    ttmRaw && annualRaw.length > 0
      ? annualRaw.find(
          (a) => parseFiscalYearNumber(a.fiscalYear) === parseFiscalYearNumber(ttmRaw.fiscalYear) - 1,
        ) ?? null
      : null;

  const ttmStatement = ttmRaw ? buildEnrichedStatement(ttmRaw, priorAnnualForTtm) : null;

  return {
    availableBases,
    activeBasis,
    basisNotice,
    annualStatements,
    quarterlyStatements,
    ttmStatement,
  };
}

function averageFinite(values: ReadonlyArray<number | null>): number | null {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) return null;
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return Number((sum / valid.length).toFixed(2));
}

export function computeMultiYearSummaryMetrics(
  annualStatements: ReadonlyArray<FinancialStatementRecord>,
): MultiYearSummaryMetrics {
  const revenues = annualStatements.map((s) => s.revenueCr);
  const pats = annualStatements.map((s) => s.patCr);

  const pairedCashRows = annualStatements.filter(
    (s) => s.cfoCr !== null && s.patCr !== null,
  );
  const cumulativeCfoCr =
    pairedCashRows.length > 0
      ? Number(pairedCashRows.reduce((acc, s) => acc + (s.cfoCr as number), 0).toFixed(2))
      : null;
  const cumulativePatCr =
    pairedCashRows.length > 0
      ? Number(pairedCashRows.reduce((acc, s) => acc + (s.patCr as number), 0).toFixed(2))
      : null;

  const cumulativeCfoToPat =
    cumulativeCfoCr !== null && cumulativePatCr !== null && cumulativePatCr > 0
      ? Number((cumulativeCfoCr / cumulativePatCr).toFixed(2))
      : null;

  const capexRows = annualStatements.filter((s) => s.capexCr !== null);
  const cumulativeCapexCr =
    capexRows.length > 0
      ? Number(capexRows.reduce((acc, s) => acc + Math.abs(s.capexCr as number), 0).toFixed(2))
      : null;

  const fcfRows = annualStatements.filter((s) => s.freeCashFlowCr !== null);
  const cumulativeFcfCr =
    fcfRows.length > 0
      ? Number(fcfRows.reduce((acc, s) => acc + (s.freeCashFlowCr as number), 0).toFixed(2))
      : null;

  const shareCountRows = annualStatements.filter(
    (s) => s.sharesOutstandingCr !== null && (s.sharesOutstandingCr as number) > 0,
  );
  const shareDilutionSpanPct =
    shareCountRows.length >= 2
      ? Number(
          (
            (((shareCountRows[shareCountRows.length - 1].sharesOutstandingCr as number) -
              (shareCountRows[0].sharesOutstandingCr as number)) /
              (shareCountRows[0].sharesOutstandingCr as number)) *
            100
          ).toFixed(2),
        )
      : null;

  return {
    annualYearsAvailable: annualStatements.length,
    maxAnnualHorizonYears: 10,
    revenueCagr3YrPct: computeCagrPct(revenues, 3),
    revenueCagr5YrPct: computeCagrPct(revenues, 5),
    revenueCagr10YrPct: computeCagrPct(revenues, 9), // 10 annual rows = 9 compounding intervals
    patCagr3YrPct: computeCagrPct(pats, 3),
    patCagr5YrPct: computeCagrPct(pats, 5),
    patCagr10YrPct: computeCagrPct(pats, 9),
    cumulativeCfoCr,
    cumulativePatCr,
    cumulativeCfoToPat,
    cumulativeCapexCr,
    cumulativeFcfCr,
    averageRoePct: averageFinite(annualStatements.map((s) => s.roePct)),
    averageRocePct: averageFinite(annualStatements.map((s) => s.rocePct)),
    shareDilutionSpanPct,
  };
}

/**
 * Pure deterministic diagnostic engine evaluating 5 institutional checks
 * strictly from reported statements and shareholding disclosures.
 */
export function computeFinancialDiagnostics(
  annualStatements: ReadonlyArray<FinancialStatementRecord>,
  shareholdingPatterns: ReadonlyArray<ShareholdingQuarterRecord>,
): FinancialDiagnosticFlag[] {
  const flags: FinancialDiagnosticFlag[] = [];

  // 1. Consistent Growth & Profitability
  if (annualStatements.length < 3) {
    flags.push({
      category: 'GROWTH_PROFITABILITY',
      title: 'Growth & Return Consistency',
      statusLabel: 'Unavailable',
      severity: 'UNAVAILABLE',
      summary: 'At least 3 annual reporting periods are required to evaluate multi-year consistency.',
      deterministicBasis: `${annualStatements.length} annual statement(s) available`,
    });
  } else {
    const revGrowths = annualStatements
      .map((s) => s.revenueYoYPct)
      .filter((v): v is number => v !== null);
    const positiveRevCount = revGrowths.filter((v) => v > 0).length;
    const patValues = annualStatements
      .map((s) => s.patCr)
      .filter((v): v is number => v !== null);
    const allProfitable = patValues.length >= 3 && patValues.every((v) => v > 0);
    const avgRoe = averageFinite(annualStatements.map((s) => s.roePct));
    const avgRoce = averageFinite(annualStatements.map((s) => s.rocePct));
    const primaryReturn = avgRoce ?? avgRoe;

    const revRatio = revGrowths.length > 0 ? positiveRevCount / revGrowths.length : 0;

    if (
      revGrowths.length >= 2 &&
      revRatio >= 0.75 &&
      allProfitable &&
      primaryReturn !== null &&
      primaryReturn >= 15
    ) {
      flags.push({
        category: 'GROWTH_PROFITABILITY',
        title: 'Growth & Return Consistency',
        statusLabel: 'Consistent Growth & Returns',
        severity: 'POSITIVE',
        summary: `Revenue expanded in ${positiveRevCount} of ${revGrowths.length} annual transitions with unbroken profitability and strong capital returns.`,
        deterministicBasis: `Positive Rev YoY: ${positiveRevCount}/${revGrowths.length} · Avg ROE: ${avgRoe !== null ? `${avgRoe}%` : '—'} · Avg ROCE: ${avgRoce !== null ? `${avgRoce}%` : '—'}`,
      });
    } else if (!allProfitable || (primaryReturn !== null && primaryReturn < 10) || revRatio < 0.5) {
      flags.push({
        category: 'GROWTH_PROFITABILITY',
        title: 'Growth & Return Consistency',
        statusLabel: 'Subdued Growth / Profitability',
        severity: 'WATCH',
        summary: 'Multi-year revenue trajectory or capital returns fall below consistent long-term compounding thresholds.',
        deterministicBasis: `Positive Rev YoY: ${positiveRevCount}/${revGrowths.length} · Avg ROE: ${avgRoe !== null ? `${avgRoe}%` : '—'} · Avg ROCE: ${avgRoce !== null ? `${avgRoce}%` : '—'}`,
      });
    } else {
      flags.push({
        category: 'GROWTH_PROFITABILITY',
        title: 'Growth & Return Consistency',
        statusLabel: 'Steady Trajectory',
        severity: 'POSITIVE',
        summary: 'Profitable multi-year operations with positive revenue progression across reported years.',
        deterministicBasis: `Positive Rev YoY: ${positiveRevCount}/${revGrowths.length} · Avg ROE: ${avgRoe !== null ? `${avgRoe}%` : '—'}`,
      });
    }
  }

  // 2. Rising Debt & Deteriorating Margins
  const latest = annualStatements[annualStatements.length - 1] ?? null;
  const priorWindow = annualStatements.slice(Math.max(0, annualStatements.length - 4), -1);
  const debtBasisLookback = annualStatements[Math.max(0, annualStatements.length - 3)] ?? null;

  const latestDe = latest?.debtToEquity ?? null;
  const priorAvgMargin = averageFinite(priorWindow.map((s) => s.ebitdaMarginPct));
  const latestMargin = latest?.ebitdaMarginPct ?? null;
  const marginDeltaBps =
    latestMargin !== null && priorAvgMargin !== null
      ? Math.round((latestMargin - priorAvgMargin) * 100)
      : null;

  const debtGrowthPct =
    latest?.totalDebtCr !== null &&
    latest?.totalDebtCr !== undefined &&
    debtBasisLookback?.totalDebtCr !== null &&
    debtBasisLookback?.totalDebtCr !== undefined &&
    debtBasisLookback.totalDebtCr > 0 &&
    latest !== debtBasisLookback
      ? Number(
          (
            ((latest.totalDebtCr - debtBasisLookback.totalDebtCr) /
              debtBasisLookback.totalDebtCr) *
            100
          ).toFixed(1),
        )
      : null;

  if (
    (latestDe === null && marginDeltaBps === null) ||
    (latestDe === null && priorWindow.length < 2)
  ) {
    flags.push({
      category: 'DEBT_MARGINS',
      title: 'Leverage & Margin Trend',
      statusLabel: 'Unavailable',
      severity: 'UNAVAILABLE',
      summary: 'Insufficient debt or multi-year EBITDA margin history to evaluate leverage and margin direction.',
      deterministicBasis: 'Missing D/E or multi-year EBITDA margin baseline',
    });
  } else {
    const risingDebt =
      (debtGrowthPct !== null && debtGrowthPct >= 20 && latestDe !== null && latestDe >= 0.4) ||
      (latestDe !== null && latestDe >= 1.0);
    const marginDeteriorating = marginDeltaBps !== null && marginDeltaBps <= -150;

    if (risingDebt && marginDeteriorating) {
      flags.push({
        category: 'DEBT_MARGINS',
        title: 'Leverage & Margin Trend',
        statusLabel: 'Rising Debt & Margin Pressure',
        severity: 'RISK',
        summary: 'Leverage increased while latest EBITDA margin compressed materially versus the trailing 3-year average.',
        deterministicBasis: `D/E: ${latestDe !== null ? `${latestDe.toFixed(2)}x` : '—'} · 2Y Debt Change: ${debtGrowthPct !== null ? `${debtGrowthPct > 0 ? '+' : ''}${debtGrowthPct}%` : '—'} · Margin vs 3Y Avg: ${marginDeltaBps} bps`,
      });
    } else if (risingDebt || marginDeteriorating) {
      flags.push({
        category: 'DEBT_MARGINS',
        title: 'Leverage & Margin Trend',
        statusLabel: risingDebt ? 'Rising Debt Watch' : 'Margin Compression Watch',
        severity: 'WATCH',
        summary: risingDebt
          ? 'Total debt expanded meaningfully relative to equity or prior reporting periods.'
          : 'Operating margin deteriorated by at least 150 bps compared with the trailing 3-year baseline.',
        deterministicBasis: `D/E: ${latestDe !== null ? `${latestDe.toFixed(2)}x` : '—'} · 2Y Debt Change: ${debtGrowthPct !== null ? `${debtGrowthPct > 0 ? '+' : ''}${debtGrowthPct}%` : '—'} · Margin vs 3Y Avg: ${marginDeltaBps !== null ? `${marginDeltaBps} bps` : '—'}`,
      });
    } else if (latestDe === null) {
      flags.push({
        category: 'DEBT_MARGINS',
        title: 'Leverage & Margin Trend',
        statusLabel: 'Margins Steady · Debt N/A',
        severity: 'WATCH',
        summary: 'Operating margins held near multi-year average, but total debt/equity figures are unavailable.',
        deterministicBasis: `D/E: — · Margin vs 3Y Avg: ${marginDeltaBps !== null ? `${marginDeltaBps >= 0 ? '+' : ''}${marginDeltaBps} bps` : '—'}`,
      });
    } else {
      flags.push({
        category: 'DEBT_MARGINS',
        title: 'Leverage & Margin Trend',
        statusLabel: 'Controlled Leverage & Margins',
        severity: 'POSITIVE',
        summary: 'Balance sheet leverage remains contained without material EBITDA margin erosion.',
        deterministicBasis: `D/E: ${latestDe.toFixed(2)}x · Margin vs 3Y Avg: ${marginDeltaBps !== null ? `${marginDeltaBps >= 0 ? '+' : ''}${marginDeltaBps} bps` : '—'}`,
      });
    }
  }

  // 3. Earnings & Cash-Flow Mismatches (CFO vs PAT)
  const recentFive = annualStatements.slice(-5);
  const cashPairs = recentFive.filter((s) => s.cfoCr !== null && s.patCr !== null);
  if (cashPairs.length < 2) {
    flags.push({
      category: 'EARNINGS_CASH_FLOW',
      title: 'Earnings vs Operating Cash Flow',
      statusLabel: 'Unavailable',
      severity: 'UNAVAILABLE',
      summary: 'At least 2 matching annual CFO and Net Profit records are needed to verify cash conversion.',
      deterministicBasis: `${cashPairs.length} paired CFO/PAT period(s) available`,
    });
  } else {
    const cumCfo = cashPairs.reduce((acc, s) => acc + (s.cfoCr as number), 0);
    const cumPat = cashPairs.reduce((acc, s) => acc + (s.patCr as number), 0);
    const ratio = cumPat > 0 ? Number((cumCfo / cumPat).toFixed(2)) : null;
    const latestMismatch =
      latest?.patCr !== null &&
      latest?.patCr !== undefined &&
      latest.patCr > 0 &&
      latest?.cfoCr !== null &&
      latest?.cfoCr !== undefined &&
      latest.cfoCr < 0;

    if (latestMismatch || (ratio !== null && ratio < 0.65) || (cumPat > 0 && cumCfo <= 0)) {
      flags.push({
        category: 'EARNINGS_CASH_FLOW',
        title: 'Earnings vs Operating Cash Flow',
        statusLabel: 'Earnings / Cash-Flow Mismatch',
        severity: 'RISK',
        summary: latestMismatch
          ? 'Latest annual Net Profit is positive while Operating Cash Flow turned negative, indicating working-capital or accrual absorption.'
          : 'Cumulative Operating Cash Flow trails reported Net Profit significantly across recent fiscal years.',
        deterministicBasis: `Cumulative ${cashPairs.length}Y CFO/PAT: ${ratio !== null ? `${ratio.toFixed(2)}x` : 'N/A'} (CFO ₹${cumCfo.toFixed(0)} Cr vs PAT ₹${cumPat.toFixed(0)} Cr)`,
      });
    } else if (ratio !== null && ratio < 0.85) {
      flags.push({
        category: 'EARNINGS_CASH_FLOW',
        title: 'Earnings vs Operating Cash Flow',
        statusLabel: 'Moderate Conversion Lag',
        severity: 'WATCH',
        summary: 'Operating cash flow converts between 65% and 85% of reported accounting profits; monitor working capital build.',
        deterministicBasis: `Cumulative ${cashPairs.length}Y CFO/PAT: ${ratio.toFixed(2)}x`,
      });
    } else {
      flags.push({
        category: 'EARNINGS_CASH_FLOW',
        title: 'Earnings vs Operating Cash Flow',
        statusLabel: 'Cash-Backed Earnings',
        severity: 'POSITIVE',
        summary: 'Reported profits convert cleanly into operating cash flows over the multi-year period.',
        deterministicBasis: `Cumulative ${cashPairs.length}Y CFO/PAT: ${ratio !== null ? `${ratio.toFixed(2)}x` : 'N/A'}`,
      });
    }
  }

  // 4. Dilution & Promoter Pledging
  const sortedHoldings = [...shareholdingPatterns].sort((a, b) =>
    a.quarterEndDate.localeCompare(b.quarterEndDate),
  );
  const latestHolding = sortedHoldings[sortedHoldings.length - 1] ?? null;
  const earliestHolding = sortedHoldings[0] ?? null;

  const shareSeries = annualStatements
    .map((s) => s.sharesOutstandingCr)
    .filter((v): v is number => v !== null && v > 0);
  const dilutionPct =
    shareSeries.length >= 2
      ? Number((((shareSeries[shareSeries.length - 1] - shareSeries[0]) / shareSeries[0]) * 100).toFixed(2))
      : latestHolding?.totalSharesCr && earliestHolding?.totalSharesCr && earliestHolding.totalSharesCr > 0
        ? Number(
            (
              ((latestHolding.totalSharesCr - earliestHolding.totalSharesCr) /
                earliestHolding.totalSharesCr) *
              100
            ).toFixed(2),
          )
        : null;

  const pledgedPct = latestHolding?.promoterPledgedPct ?? null;
  const promoterDelta =
    latestHolding?.promoterPct !== null &&
    latestHolding?.promoterPct !== undefined &&
    earliestHolding?.promoterPct !== null &&
    earliestHolding?.promoterPct !== undefined &&
    sortedHoldings.length >= 2
      ? Number((latestHolding.promoterPct - earliestHolding.promoterPct).toFixed(2))
      : null;

  if (pledgedPct === null && dilutionPct === null) {
    flags.push({
      category: 'DILUTION_PLEDGE',
      title: 'Equity Dilution & Promoter Pledge',
      statusLabel: 'Unavailable',
      severity: 'UNAVAILABLE',
      summary: 'Share count history and exchange promoter-pledge disclosures are not available yet.',
      deterministicBasis: 'Missing shares_outstanding_cr & shareholding_patterns',
    });
  } else {
    const highPledge = pledgedPct !== null && pledgedPct >= 15;
    const anyPledge = pledgedPct !== null && pledgedPct > 0;
    const highDilution = dilutionPct !== null && dilutionPct >= 10;
    const moderateDilution = dilutionPct !== null && dilutionPct > 3;
    const promoterDrop = promoterDelta !== null && promoterDelta <= -2.5;

    if (highPledge || highDilution) {
      flags.push({
        category: 'DILUTION_PLEDGE',
        title: 'Equity Dilution & Promoter Pledge',
        statusLabel: highPledge && highDilution ? 'High Dilution & Pledge' : highPledge ? 'Elevated Promoter Pledge' : 'Material Equity Dilution',
        severity: 'RISK',
        summary: 'Significant promoter share encumberment and/or equity share count expansion dilutes minority protection.',
        deterministicBasis: `Promoter Pledge: ${pledgedPct !== null ? `${pledgedPct.toFixed(2)}%` : '—'} · Share Count Change: ${dilutionPct !== null ? `${dilutionPct > 0 ? '+' : ''}${dilutionPct}%` : '—'}`,
      });
    } else if (anyPledge || moderateDilution || promoterDrop) {
      flags.push({
        category: 'DILUTION_PLEDGE',
        title: 'Equity Dilution & Promoter Pledge',
        statusLabel: 'Dilution / Stake Shift Watch',
        severity: 'WATCH',
        summary: 'Moderate equity issuance, minor promoter pledging, or promoter stake reduction detected in disclosures.',
        deterministicBasis: `Promoter Pledge: ${pledgedPct !== null ? `${pledgedPct.toFixed(2)}%` : '—'} · Share Count Change: ${dilutionPct !== null ? `${dilutionPct > 0 ? '+' : ''}${dilutionPct}%` : '—'} · Promoter Δ: ${promoterDelta !== null ? `${promoterDelta > 0 ? '+' : ''}${promoterDelta}%` : '—'}`,
      });
    } else {
      flags.push({
        category: 'DILUTION_PLEDGE',
        title: 'Equity Dilution & Promoter Pledge',
        statusLabel: 'No Material Dilution or Pledge',
        severity: 'POSITIVE',
        summary: 'Promoter shares remain unpledged with stable share count across reported filings.',
        deterministicBasis: `Promoter Pledge: ${pledgedPct !== null ? `${pledgedPct.toFixed(2)}%` : '—'} · Share Count Change: ${dilutionPct !== null ? `${dilutionPct > 0 ? '+' : ''}${dilutionPct}%` : '—'}`,
      });
    }
  }

  // 5. Cyclical & Inconsistent Performance
  if (annualStatements.length < 4) {
    flags.push({
      category: 'CYCLICALITY_CONSISTENCY',
      title: 'Earnings Stability & Cyclicality',
      statusLabel: 'Unavailable',
      severity: 'UNAVAILABLE',
      summary: 'At least 4 annual periods are required to distinguish structural compounding from cyclicality.',
      deterministicBasis: `${annualStatements.length} annual statement(s) available`,
    });
  } else {
    const margins = annualStatements
      .map((s) => s.ebitdaMarginPct)
      .filter((v): v is number => v !== null);
    const marginSwing =
      margins.length >= 2 ? Number((Math.max(...margins) - Math.min(...margins)).toFixed(2)) : null;

    const patGrowths = annualStatements
      .map((s) => s.patYoYPct)
      .filter((v): v is number => v !== null);
    let reversals = 0;
    for (let i = 1; i < patGrowths.length; i += 1) {
      if ((patGrowths[i] >= 0 && patGrowths[i - 1] < 0) || (patGrowths[i] < 0 && patGrowths[i - 1] >= 0)) {
        reversals += 1;
      }
    }
    const lossYears = annualStatements.filter((s) => s.patCr !== null && s.patCr <= 0).length;

    if (lossYears > 0 || (marginSwing !== null && marginSwing >= 10) || reversals >= 3) {
      flags.push({
        category: 'CYCLICALITY_CONSISTENCY',
        title: 'Earnings Stability & Cyclicality',
        statusLabel: 'Cyclical / Inconsistent Earnings',
        severity: 'RISK',
        summary: 'Wide operating margin swings, PAT growth reversals, or loss years reflect cyclical earnings sensitivity.',
        deterministicBasis: `EBITDA Margin Spread: ${marginSwing !== null ? `${marginSwing.toFixed(1)} pp` : '—'} · PAT Growth Reversals: ${reversals} · Loss Years: ${lossYears}`,
      });
    } else if ((marginSwing !== null && marginSwing >= 5) || reversals >= 2) {
      flags.push({
        category: 'CYCLICALITY_CONSISTENCY',
        title: 'Earnings Stability & Cyclicality',
        statusLabel: 'Moderate Cyclicality',
        severity: 'WATCH',
        summary: 'Profit growth and operating margins experienced moderate periodic volatility across cycles.',
        deterministicBasis: `EBITDA Margin Spread: ${marginSwing !== null ? `${marginSwing.toFixed(1)} pp` : '—'} · PAT Growth Reversals: ${reversals}`,
      });
    } else {
      flags.push({
        category: 'CYCLICALITY_CONSISTENCY',
        title: 'Earnings Stability & Cyclicality',
        statusLabel: 'Low Cyclicality',
        severity: 'POSITIVE',
        summary: 'Operating margins and bottom-line progression remained tightly clustered across the cycle.',
        deterministicBasis: `EBITDA Margin Spread: ${marginSwing !== null ? `${marginSwing.toFixed(1)} pp` : '—'} · PAT Growth Reversals: ${reversals}`,
      });
    }
  }

  return flags;
}

function escapeStatementCsvCell(
  value: string | number | null | undefined,
  isNumeric = false,
): string {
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

interface CsvStatementLineItem {
  section: string;
  label: string;
  unit: string;
  getValue: (col: FinancialStatementRecord) => number | null;
}

const CSV_STATEMENT_LINE_ITEMS: ReadonlyArray<CsvStatementLineItem> = [
  { section: 'Income Statement', label: 'Operating Revenue', unit: 'INR Cr', getValue: (c) => c.revenueCr },
  { section: 'Income Statement', label: 'Revenue Growth YoY', unit: '%', getValue: (c) => c.revenueYoYPct },
  { section: 'Income Statement', label: 'EBITDA', unit: 'INR Cr', getValue: (c) => c.ebitdaCr },
  { section: 'Income Statement', label: 'EBITDA Margin', unit: '%', getValue: (c) => c.ebitdaMarginPct },
  { section: 'Income Statement', label: 'EBIT (Operating Profit)', unit: 'INR Cr', getValue: (c) => c.ebitCr },
  { section: 'Income Statement', label: 'EBIT Margin', unit: '%', getValue: (c) => c.ebitMarginPct },
  { section: 'Income Statement', label: 'Net Profit (PAT)', unit: 'INR Cr', getValue: (c) => c.patCr },
  { section: 'Income Statement', label: 'Net Profit Growth YoY', unit: '%', getValue: (c) => c.patYoYPct },
  { section: 'Income Statement', label: 'Net Profit Margin', unit: '%', getValue: (c) => c.netMarginPct },
  { section: 'Income Statement', label: 'Diluted EPS', unit: 'INR', getValue: (c) => c.epsInr },
  { section: 'Capital Efficiency & Leverage', label: 'Return on Equity (ROE)', unit: '%', getValue: (c) => c.roePct },
  { section: 'Capital Efficiency & Leverage', label: 'Return on Capital Employed (ROCE)', unit: '%', getValue: (c) => c.rocePct },
  { section: 'Capital Efficiency & Leverage', label: 'Total Debt', unit: 'INR Cr', getValue: (c) => c.totalDebtCr },
  { section: 'Capital Efficiency & Leverage', label: 'Cash & Equivalents', unit: 'INR Cr', getValue: (c) => c.cashAndEquivalentsCr },
  { section: 'Capital Efficiency & Leverage', label: 'Net Debt', unit: 'INR Cr', getValue: (c) => c.netDebtCr },
  { section: 'Capital Efficiency & Leverage', label: "Shareholders' Equity", unit: 'INR Cr', getValue: (c) => c.shareholdersEquityCr },
  { section: 'Capital Efficiency & Leverage', label: 'Debt / Equity', unit: 'x', getValue: (c) => c.debtToEquity },
  { section: 'Capital Efficiency & Leverage', label: 'Net Working Capital', unit: 'INR Cr', getValue: (c) => c.workingCapitalCr },
  { section: 'Capital Efficiency & Leverage', label: 'Working Capital / Revenue', unit: '%', getValue: (c) => c.workingCapitalPctOfRevenue },
  { section: 'Capital Efficiency & Leverage', label: 'Shares Outstanding', unit: 'Cr', getValue: (c) => c.sharesOutstandingCr },
  { section: 'Cash Flow & CapEx', label: 'Operating Cash Flow (CFO)', unit: 'INR Cr', getValue: (c) => c.cfoCr },
  { section: 'Cash Flow & CapEx', label: 'CFO / Net Profit', unit: 'x', getValue: (c) => c.cfoToPatRatio },
  { section: 'Cash Flow & CapEx', label: 'Capital Expenditure (CapEx)', unit: 'INR Cr', getValue: (c) => c.capexCr },
  { section: 'Cash Flow & CapEx', label: 'Free Cash Flow (FCF)', unit: 'INR Cr', getValue: (c) => c.freeCashFlowCr },
];

export function buildFinancialStatementsCsvFilename(
  company: Pick<FinancialCompanySummary, 'nseSymbol' | 'bseScripCode' | 'isin'>,
  activeBasis: AccountingBasis,
  horizon: 'annual' | 'quarterly',
  isDemo: boolean,
): string {
  const rawTicker = company.nseSymbol ?? company.bseScripCode ?? company.isin;
  const safeTicker = rawTicker.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || 'company';
  const basisSlug = activeBasis.toLowerCase();
  const modeSuffix = isDemo ? '-demo' : '';
  return `investor360-${safeTicker}-${basisSlug}-${horizon}${modeSuffix}.csv`;
}

export function formatFinancialStatementsCsv(params: {
  company: Pick<
    FinancialCompanySummary,
    'companyName' | 'isin' | 'nseSymbol' | 'bseScripCode' | 'primaryExchange'
  >;
  activeBasis: AccountingBasis;
  horizon: 'annual' | 'quarterly';
  columns: ReadonlyArray<FinancialStatementRecord>;
  statementSource: string | null;
  latestReportingPeriodEnd: string | null;
  latestUpdatedAt: string | null;
  isDemo: boolean;
}): string {
  const {
    company,
    activeBasis,
    horizon,
    columns,
    statementSource,
    latestReportingPeriodEnd,
    latestUpdatedAt,
    isDemo,
  } = params;

  const ticker = [
    company.nseSymbol ? `NSE:${company.nseSymbol}` : null,
    company.bseScripCode ? `BSE:${company.bseScripCode}` : null,
  ]
    .filter(Boolean)
    .join(' / ');

  const metadataRows: string[][] = [
    ['Company', company.companyName],
    ['Exchange Ticker', ticker || company.primaryExchange],
    ['ISIN', company.isin],
    ['Accounting Basis', activeBasis],
    ['Horizon View', horizon === 'annual' ? '10-Year Annual + TTM' : 'Quarterly & TTM'],
    ['Dataset Mode', isDemo ? 'DEMO' : 'LIVE'],
    ['Statement Source', statementSource ?? 'Unavailable'],
    ['Latest Reporting Period End', latestReportingPeriodEnd ?? 'Unavailable'],
    ['Last Updated', latestUpdatedAt ?? 'Unavailable'],
  ];

  const lines: string[] = metadataRows.map((pair) =>
    pair.map((cell) => escapeStatementCsvCell(cell)).join(','),
  );
  lines.push('');

  const periodHeaders = columns.map((col) =>
    col.reportingPeriodEnd ? `${col.periodLabel} (${col.reportingPeriodEnd})` : col.periodLabel,
  );
  const tableHeader = ['Line Item (Ind AS)', 'Section', 'Unit', ...periodHeaders];
  lines.push(tableHeader.map((h) => escapeStatementCsvCell(h)).join(','));

  for (const item of CSV_STATEMENT_LINE_ITEMS) {
    const rowCells = [
      escapeStatementCsvCell(item.label),
      escapeStatementCsvCell(item.section),
      escapeStatementCsvCell(item.unit),
      ...columns.map((col) => escapeStatementCsvCell(item.getValue(col), true)),
    ];
    lines.push(rowCells.join(','));
  }

  const sourceCells = [
    escapeStatementCsvCell('Source Filing Reference'),
    escapeStatementCsvCell('Provenance'),
    escapeStatementCsvCell('Text'),
    ...columns.map((col) => escapeStatementCsvCell(col.sourceFilingRef)),
  ];
  lines.push(sourceCells.join(','));

  return lines.join('\r\n');
}

