import type {
  FinancialStatementRecord,
  ShareholdingQuarterRecord,
} from '../types/financialAnalysis.ts';
import type { PriceDataTier } from '../types/screener.ts';
import type {
  CashFlowReliabilityFlag,
  FreeCashFlowAnalysisSummary,
  FreeCashFlowYearRecord,
  HistoricalValuationComparison,
  HistoricalValuationPoint,
  MethodValuationOutcome,
  ReportedValuationBenchmarks,
  ScenarioValuationResult,
  SensitivityCell,
  SensitivityMatrixResult,
  ValuationCalculationResult,
  ValuationInputAssumptions,
  ValuationMethodology,
  ValuationProjectionYear,
  ValuationScenarioDrivers,
  ValuationScenarioKey,
  ValuationVerdict,
} from '../types/valuation.ts';
import { computeMultiYearSummaryMetrics } from './financialAnalysis.ts';

function roundTo(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function extractReportedBenchmarks(
  annualStatements: FinancialStatementRecord[],
  ttmStatement: FinancialStatementRecord | null,
  shareholdingPatterns: ShareholdingQuarterRecord[],
): ReportedValuationBenchmarks {
  const latestAnnual = annualStatements[annualStatements.length - 1] ?? null;
  const primaryStmt = ttmStatement ?? latestAnnual;
  const summary = computeMultiYearSummaryMetrics(annualStatements);

  const recent5Annual = annualStatements.slice(-5);
  const margins5Y = recent5Annual
    .map((s) =>
      s.ebitCr !== null && s.revenueCr !== null && s.revenueCr > 0
        ? (s.ebitCr / s.revenueCr) * 100
        : null,
    )
    .filter((v): v is number => v !== null);

  const capexPcts5Y = recent5Annual
    .map((s) =>
      s.capexCr !== null && s.revenueCr !== null && s.revenueCr > 0
        ? (Math.abs(s.capexCr) / s.revenueCr) * 100
        : null,
    )
    .filter((v): v is number => v !== null);

  const fcfPatPairs5Y = recent5Annual
    .map((s) => {
      const fcf =
        s.freeCashFlowCr ??
        (s.cfoCr !== null && s.capexCr !== null ? s.cfoCr - Math.abs(s.capexCr) : null);
      return fcf !== null && s.patCr !== null ? { fcf, pat: s.patCr } : null;
    })
    .filter((v): v is { fcf: number; pat: number } => v !== null);
  const pat5YSum = fcfPatPairs5Y.reduce((acc, p) => acc + p.pat, 0);
  const fcf5YSum = fcfPatPairs5Y.reduce((acc, p) => acc + p.fcf, 0);
  const fcfConversion5Y =
    fcfPatPairs5Y.length >= 3 && pat5YSum > 0
      ? roundTo((fcf5YSum / pat5YSum) * 100, 1)
      : null;

  const latestSh = shareholdingPatterns[shareholdingPatterns.length - 1] ?? null;
  const reportedSharesCr =
    primaryStmt?.sharesOutstandingCr ??
    latestAnnual?.sharesOutstandingCr ??
    latestSh?.totalSharesCr ??
    null;

  const reportedDebt = primaryStmt?.totalDebtCr ?? latestAnnual?.totalDebtCr ?? null;
  const reportedCash =
    primaryStmt?.cashAndEquivalentsCr ?? latestAnnual?.cashAndEquivalentsCr ?? null;
  const reportedNetDebtCr =
    reportedDebt !== null && reportedCash !== null
      ? roundTo(reportedDebt - reportedCash, 2)
      : null;

  const ebitda = primaryStmt?.ebitdaCr ?? latestAnnual?.ebitdaCr ?? null;
  const ebit = primaryStmt?.ebitCr ?? latestAnnual?.ebitCr ?? null;
  const reportedDepreciationCr =
    ebitda !== null && ebit !== null && ebitda >= ebit ? roundTo(ebitda - ebit, 2) : null;

  return {
    accountingBasis: primaryStmt?.accountingBasis ?? latestAnnual?.accountingBasis ?? null,
    latestFiscalYear: primaryStmt?.periodLabel ?? latestAnnual?.fiscalYear ?? null,
    reportingPeriodEnd:
      primaryStmt?.reportingPeriodEnd ?? latestAnnual?.reportingPeriodEnd ?? null,
    statementSource: primaryStmt?.sourceFilingRef ?? latestAnnual?.sourceFilingRef ?? null,
    statementUpdatedAt: primaryStmt?.updatedAt ?? latestAnnual?.updatedAt ?? null,
    reportedRevenueCr: primaryStmt?.revenueCr ?? latestAnnual?.revenueCr ?? null,
    reportedEbitdaCr: ebitda,
    reportedEbitCr: ebit,
    reportedPatCr: primaryStmt?.patCr ?? latestAnnual?.patCr ?? null,
    reportedDepreciationCr,
    reportedCfoCr: primaryStmt?.cfoCr ?? latestAnnual?.cfoCr ?? null,
    reportedCapexCr: primaryStmt?.capexCr ?? latestAnnual?.capexCr ?? null,
    reportedFcfCr:
      primaryStmt?.freeCashFlowCr ??
      (primaryStmt?.cfoCr !== null &&
      primaryStmt?.cfoCr !== undefined &&
      primaryStmt?.capexCr !== null &&
      primaryStmt?.capexCr !== undefined
        ? roundTo(primaryStmt.cfoCr - Math.abs(primaryStmt.capexCr), 2)
        : null) ??
      latestAnnual?.freeCashFlowCr ??
      (latestAnnual?.cfoCr !== null &&
      latestAnnual?.cfoCr !== undefined &&
      latestAnnual?.capexCr !== null &&
      latestAnnual?.capexCr !== undefined
        ? roundTo(latestAnnual.cfoCr - Math.abs(latestAnnual.capexCr), 2)
        : null),
    reportedTotalDebtCr: reportedDebt,
    reportedCashCr: reportedCash,
    reportedNetDebtCr,
    reportedSharesCr,
    historicalRevenueCagr5YPct: summary.revenueCagr5YrPct,
    historicalMedianOperatingMargin5YPct:
      margins5Y.length > 0 ? roundTo(median(margins5Y)!, 1) : null,
    historicalCapexPctRevenue5YPct:
      capexPcts5Y.length > 0 ? roundTo(median(capexPcts5Y)!, 1) : null,
    historicalFcfConversion5YPct: fcfConversion5Y,
  };
}

export function analyzeFreeCashFlowHistory(
  annualStatements: FinancialStatementRecord[],
  benchmarks: ReportedValuationBenchmarks,
): FreeCashFlowAnalysisSummary {
  const history: FreeCashFlowYearRecord[] = annualStatements.map((s) => {
    const fcf =
      s.freeCashFlowCr ??
      (s.cfoCr !== null && s.capexCr !== null ? roundTo(s.cfoCr - Math.abs(s.capexCr), 2) : null);
    const fcfMarginPct =
      fcf !== null && s.revenueCr !== null && s.revenueCr > 0
        ? roundTo((fcf / s.revenueCr) * 100, 1)
        : null;
    const fcfToPatPct =
      fcf !== null && s.patCr !== null && s.patCr > 0
        ? roundTo((fcf / s.patCr) * 100, 1)
        : null;
    const depEst =
      s.ebitdaCr !== null && s.ebitCr !== null && s.ebitdaCr >= s.ebitCr
        ? s.ebitdaCr - s.ebitCr
        : null;
    const ownerEarningsEstCr =
      s.patCr !== null && depEst !== null && s.capexCr !== null
        ? roundTo(s.patCr + depEst - Math.abs(s.capexCr), 2)
        : null;

    return {
      fiscalYear: s.fiscalYear,
      revenueCr: s.revenueCr,
      patCr: s.patCr,
      cfoCr: s.cfoCr,
      capexCr: s.capexCr,
      freeCashFlowCr: fcf,
      fcfMarginPct,
      fcfToPatPct,
      ownerEarningsEstCr,
    };
  });

  const validFcfYears = history.filter((h) => h.freeCashFlowCr !== null);
  const negativeFcfYears = validFcfYears.filter((h) => (h.freeCashFlowCr ?? 0) < 0).length;
  const latestFcfCr =
    validFcfYears.length > 0 ? validFcfYears[validFcfYears.length - 1].freeCashFlowCr : null;

  const recent5Valid = history.slice(-5).filter((h) => h.freeCashFlowCr !== null);
  const averageFcf5YCr =
    recent5Valid.length > 0
      ? roundTo(average(recent5Valid.map((h) => h.freeCashFlowCr!))!, 2)
      : null;

  const flags: CashFlowReliabilityFlag[] = [];
  let isCashFlowUnreliable = false;

  if (validFcfYears.length < 2) {
    isCashFlowUnreliable = true;
    flags.push({
      code: 'INSUFFICIENT_CF_HISTORY',
      severity: 'UNAVAILABLE',
      title: 'Insufficient Verified Cash Flow History',
      detail:
        'Fewer than 2 annual years contain verified Operating Cash Flow and CapEx disclosures. Cash-flow-based valuation cannot rely on verified history alone.',
    });
  }

  if (latestFcfCr !== null && latestFcfCr < 0) {
    isCashFlowUnreliable = true;
    flags.push({
      code: 'NEGATIVE_LATEST_FCF',
      severity: 'RISK',
      title: `Negative Latest Annual FCF (INR ${latestFcfCr.toLocaleString('en-IN')} Cr)`,
      detail:
        'Latest annual Free Cash Flow is negative. Standard positive-growth DCF extrapolation from depressed or negative cash flows is unreliable without normalized margin and working-capital inputs.',
    });
  }

  if (negativeFcfYears >= 2) {
    isCashFlowUnreliable = true;
    flags.push({
      code: 'RECURRING_NEGATIVE_FCF',
      severity: 'RISK',
      title: `Recurring Negative FCF (${negativeFcfYears}/${validFcfYears.length} Years)`,
      detail:
        'Multiple fiscal periods recorded cash burn after CapEx. Verify whether capital intensity or working-capital expansion is structural.',
    });
  }

  if (benchmarks.historicalFcfConversion5YPct !== null) {
    if (benchmarks.historicalFcfConversion5YPct < 60) {
      isCashFlowUnreliable = true;
      flags.push({
        code: 'LOW_FCF_CONVERSION',
        severity: 'WATCH',
        title: `Low 5Y FCF / PAT Conversion (${benchmarks.historicalFcfConversion5YPct}%)`,
        detail:
          'Cumulative 5-year Free Cash Flow converted less than 60% of reported Net Profit, signaling elevated working-capital absorption or heavy CapEx.',
      });
    } else if (negativeFcfYears === 0) {
      flags.push({
        code: 'HIGH_FCF_CONVERSION',
        severity: 'POSITIVE',
        title: `Consistent Cash Generation (${benchmarks.historicalFcfConversion5YPct}% 5Y FCF/PAT)`,
        detail:
          'Zero negative FCF periods across verified history with healthy cash conversion backing reported accounting earnings.',
      });
    }
  }

  if (benchmarks.reportedSharesCr === null || benchmarks.reportedSharesCr <= 0) {
    flags.push({
      code: 'MISSING_SHARES_OUTSTANDING',
      severity: 'UNAVAILABLE',
      title: 'Diluted Share Count Unavailable in Filings',
      detail:
        'Shares outstanding is missing from stored financial and shareholding filings. Per-share intrinsic value remains Unavailable until verified shares are entered.',
    });
  }

  return {
    yearsAvailable: validFcfYears.length,
    negativeFcfYears,
    latestFcfCr,
    averageFcf5YCr,
    cumulativeFcfToPat5YPct: benchmarks.historicalFcfConversion5YPct,
    isCashFlowUnreliable,
    history,
    flags,
  };
}

export function deriveDefaultValuationInputs(
  benchmarks: ReportedValuationBenchmarks,
): ValuationInputAssumptions {
  const baseGrowth = clamp(
    roundTo(benchmarks.historicalRevenueCagr5YPct ?? 11.0, 1),
    3,
    24,
  );
  const baseMargin = clamp(
    roundTo(benchmarks.historicalMedianOperatingMargin5YPct ?? 18.0, 1),
    4,
    55,
  );
  const baseMaintCapex = clamp(
    roundTo(benchmarks.historicalCapexPctRevenue5YPct ?? 3.5, 1),
    0.5,
    25,
  );
  const baseReinvestment = clamp(roundTo(baseMaintCapex + 2.0, 1), 1, 30);

  const conservativeGrowth15 = clamp(roundTo(baseGrowth - 3.5, 1), 1, 20);
  const optimisticGrowth15 = clamp(roundTo(baseGrowth + 3.0, 1), 4, 30);

  return {
    primaryMethodology: 'DCF',
    baseRevenueCr: benchmarks.reportedRevenueCr,
    basePatCr: benchmarks.reportedPatCr,
    baseDepreciationCr: benchmarks.reportedDepreciationCr,
    sharesOutstandingCr: benchmarks.reportedSharesCr,
    totalDebtCr: benchmarks.reportedTotalDebtCr ?? 0,
    cashAndEquivalentsCr: benchmarks.reportedCashCr ?? 0,
    targetMarginOfSafetyPct: 25,
    overrideBaseMetrics: false,
    scenarios: {
      CONSERVATIVE: {
        revenueGrowthY1To5Pct: conservativeGrowth15,
        revenueGrowthY6To10Pct: clamp(roundTo(conservativeGrowth15 * 0.7, 1), 1, 14),
        operatingMarginPct: clamp(roundTo(baseMargin - 2.0, 1), 2, 55),
        taxRatePct: 25.2,
        reinvestmentPctOfRevenue: clamp(roundTo(baseReinvestment + 1.5, 1), 1, 35),
        maintenanceCapexPctOfRevenue: clamp(roundTo(baseMaintCapex + 1.0, 1), 0.5, 30),
        discountRatePct: 13.0,
        terminalGrowthPct: 4.0,
        justifiedPeMultiple: 18,
      },
      BASE: {
        revenueGrowthY1To5Pct: baseGrowth,
        revenueGrowthY6To10Pct: clamp(roundTo(baseGrowth * 0.75, 1), 2, 16),
        operatingMarginPct: baseMargin,
        taxRatePct: 25.2,
        reinvestmentPctOfRevenue: baseReinvestment,
        maintenanceCapexPctOfRevenue: baseMaintCapex,
        discountRatePct: 11.5,
        terminalGrowthPct: 5.0,
        justifiedPeMultiple: 24,
      },
      OPTIMISTIC: {
        revenueGrowthY1To5Pct: optimisticGrowth15,
        revenueGrowthY6To10Pct: clamp(roundTo(optimisticGrowth15 * 0.75, 1), 3, 18),
        operatingMarginPct: clamp(roundTo(baseMargin + 1.5, 1), 2, 60),
        taxRatePct: 24.5,
        reinvestmentPctOfRevenue: clamp(roundTo(baseReinvestment - 1.0, 1), 0.5, 30),
        maintenanceCapexPctOfRevenue: clamp(roundTo(baseMaintCapex - 0.5, 1), 0.5, 25),
        discountRatePct: 10.5,
        terminalGrowthPct: 5.5,
        justifiedPeMultiple: 30,
      },
    },
  };
}

function validateScenarioDrivers(
  label: string,
  d: ValuationScenarioDrivers,
  errors: string[],
): void {
  const fields: Array<[string, number, number, number]> = [
    ['Revenue growth (Y1-5)', d.revenueGrowthY1To5Pct, -40, 60],
    ['Revenue growth (Y6-10)', d.revenueGrowthY6To10Pct, -30, 45],
    ['Operating margin', d.operatingMarginPct, -50, 85],
    ['Effective tax rate', d.taxRatePct, 0, 45],
    ['Reinvestment % of revenue', d.reinvestmentPctOfRevenue, 0, 50],
    ['Maintenance CapEx % of revenue', d.maintenanceCapexPctOfRevenue, 0, 40],
    ['Discount rate (WACC)', d.discountRatePct, 4, 30],
    ['Terminal growth rate', d.terminalGrowthPct, -2, 8],
    ['Justified P/E multiple', d.justifiedPeMultiple, 3, 80],
  ];

  for (const [name, val, min, max] of fields) {
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      errors.push(`${label} ${name} must be a finite number.`);
    } else if (val < min || val > max) {
      errors.push(`${label} ${name} must be between ${min} and ${max}.`);
    }
  }

  if (
    Number.isFinite(d.discountRatePct) &&
    Number.isFinite(d.terminalGrowthPct) &&
    d.discountRatePct <= d.terminalGrowthPct + 0.5
  ) {
    errors.push(
      `${label} discount rate (${d.discountRatePct}%) must exceed terminal growth rate (${d.terminalGrowthPct}%) by more than 0.5 percentage points.`,
    );
  }
}

export function validateValuationAssumptions(
  assumptions: unknown,
): { valid: boolean; errors: string[]; normalized: ValuationInputAssumptions | null } {
  const errors: string[] = [];
  if (!assumptions || typeof assumptions !== 'object' || Array.isArray(assumptions)) {
    return { valid: false, errors: ['Valuation assumptions must be an object.'], normalized: null };
  }

  const raw = assumptions as Record<string, unknown>;
  const primaryMethodology: ValuationMethodology =
    raw.primaryMethodology === 'DCF' ||
    raw.primaryMethodology === 'OWNER_EARNINGS' ||
    raw.primaryMethodology === 'EARNINGS_BASED'
      ? raw.primaryMethodology
      : 'DCF';

  const parseNullablePos = (v: unknown, label: string, allowZero = false): number | null => {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      errors.push(`${label} must be a valid number.`);
      return null;
    }
    if (allowZero ? v < 0 : v <= 0) {
      errors.push(`${label} must be ${allowZero ? 'non-negative' : 'greater than zero'}.`);
      return null;
    }
    return v;
  };

  const baseRevenueCr = parseNullablePos(raw.baseRevenueCr, 'Base revenue (INR Cr)', false);
  const basePatCr =
    raw.basePatCr === null || raw.basePatCr === undefined
      ? null
      : typeof raw.basePatCr === 'number' && Number.isFinite(raw.basePatCr)
        ? raw.basePatCr
        : (errors.push('Base net profit must be a valid number.'), null);
  const baseDepreciationCr = parseNullablePos(
    raw.baseDepreciationCr,
    'Base depreciation (INR Cr)',
    true,
  );
  const sharesOutstandingCr = parseNullablePos(
    raw.sharesOutstandingCr,
    'Shares outstanding (Cr)',
    false,
  );

  const totalDebtCr =
    typeof raw.totalDebtCr === 'number' && Number.isFinite(raw.totalDebtCr) && raw.totalDebtCr >= 0
      ? raw.totalDebtCr
      : (errors.push('Total debt must be a non-negative number.'), 0);
  const cashAndEquivalentsCr =
    typeof raw.cashAndEquivalentsCr === 'number' &&
    Number.isFinite(raw.cashAndEquivalentsCr) &&
    raw.cashAndEquivalentsCr >= 0
      ? raw.cashAndEquivalentsCr
      : (errors.push('Cash & equivalents must be a non-negative number.'), 0);
  const targetMarginOfSafetyPct =
    typeof raw.targetMarginOfSafetyPct === 'number' &&
    Number.isFinite(raw.targetMarginOfSafetyPct) &&
    raw.targetMarginOfSafetyPct >= 0 &&
    raw.targetMarginOfSafetyPct <= 75
      ? raw.targetMarginOfSafetyPct
      : (errors.push('Target Margin of Safety must be between 0% and 75%.'), 25);

  const rawScenarios = raw.scenarios as Record<string, unknown> | undefined;
  const scenarioKeys: ValuationScenarioKey[] = ['CONSERVATIVE', 'BASE', 'OPTIMISTIC'];
  const scenarios = {} as Record<ValuationScenarioKey, ValuationScenarioDrivers>;

  if (!rawScenarios || typeof rawScenarios !== 'object') {
    errors.push('Conservative, Base, and Optimistic scenario drivers are required.');
  } else {
    for (const key of scenarioKeys) {
      const s = rawScenarios[key] as Record<string, unknown> | undefined;
      if (!s || typeof s !== 'object') {
        errors.push(`Missing ${key} scenario drivers.`);
        continue;
      }
      const drivers: ValuationScenarioDrivers = {
        revenueGrowthY1To5Pct: Number(s.revenueGrowthY1To5Pct),
        revenueGrowthY6To10Pct: Number(s.revenueGrowthY6To10Pct),
        operatingMarginPct: Number(s.operatingMarginPct),
        taxRatePct: Number(s.taxRatePct),
        reinvestmentPctOfRevenue: Number(s.reinvestmentPctOfRevenue),
        maintenanceCapexPctOfRevenue: Number(s.maintenanceCapexPctOfRevenue),
        discountRatePct: Number(s.discountRatePct),
        terminalGrowthPct: Number(s.terminalGrowthPct),
        justifiedPeMultiple: Number(s.justifiedPeMultiple),
      };
      validateScenarioDrivers(key, drivers, errors);
      scenarios[key] = drivers;
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors, normalized: null };
  }

  return {
    valid: true,
    errors: [],
    normalized: {
      primaryMethodology,
      baseRevenueCr,
      basePatCr,
      baseDepreciationCr,
      sharesOutstandingCr,
      totalDebtCr,
      cashAndEquivalentsCr,
      targetMarginOfSafetyPct,
      overrideBaseMetrics: Boolean(raw.overrideBaseMetrics),
      scenarios,
    },
  };
}

export function determineMarginOfSafetyAndVerdict(
  intrinsicValuePerShareInr: number | null,
  currentPriceInr: number | null,
  targetMarginOfSafetyPct: number,
): { marginOfSafetyPct: number | null; verdict: ValuationVerdict } {
  if (
    intrinsicValuePerShareInr === null ||
    currentPriceInr === null ||
    !Number.isFinite(intrinsicValuePerShareInr) ||
    !Number.isFinite(currentPriceInr) ||
    currentPriceInr <= 0
  ) {
    return { marginOfSafetyPct: null, verdict: 'UNAVAILABLE' };
  }

  if (intrinsicValuePerShareInr <= 0) {
    return { marginOfSafetyPct: -100, verdict: 'OVERVALUED' };
  }

  const mos = roundTo(
    ((intrinsicValuePerShareInr - currentPriceInr) / intrinsicValuePerShareInr) * 100,
    1,
  );

  if (mos >= targetMarginOfSafetyPct) {
    return { marginOfSafetyPct: mos, verdict: 'UNDERVALUED' };
  }
  if (mos >= -10) {
    return { marginOfSafetyPct: mos, verdict: 'FAIRLY_VALUED' };
  }
  return { marginOfSafetyPct: mos, verdict: 'OVERVALUED' };
}

function projectCashFlowsForDrivers(
  baseRevenueCr: number,
  daPctOfRevenue: number,
  drivers: ValuationScenarioDrivers,
): ValuationProjectionYear[] {
  const r = drivers.discountRatePct / 100;
  const rows: ValuationProjectionYear[] = [];
  let rev = baseRevenueCr;

  for (let year = 1; year <= 10; year += 1) {
    const growthPct =
      year <= 5 ? drivers.revenueGrowthY1To5Pct : drivers.revenueGrowthY6To10Pct;
    const prevRev = rev;
    rev = rev * (1 + growthPct / 100);
    const ebit = rev * (drivers.operatingMarginPct / 100);
    const nopat = ebit > 0 ? ebit * (1 - drivers.taxRatePct / 100) : ebit;
    const reinvestment = rev * (drivers.reinvestmentPctOfRevenue / 100);
    const fcff = nopat - reinvestment;
    const discountFactor = (1 + r) ** year;

    // Owner Earnings: Operating profit after tax + D&A - Maintenance CapEx - Incremental Working Capital
    const da = rev * (daPctOfRevenue / 100);
    const maintCapex = rev * (drivers.maintenanceCapexPctOfRevenue / 100);
    const wcReinvestmentRatio = Math.max(
      0,
      (drivers.reinvestmentPctOfRevenue - drivers.maintenanceCapexPctOfRevenue) / 100,
    );
    const incrementalWc = Math.max(0, rev - prevRev) * wcReinvestmentRatio;
    const ownerEarnings = nopat + da - maintCapex - incrementalWc;

    rows.push({
      yearNumber: year,
      fiscalLabel: `Year +${year}`,
      revenueCr: roundTo(rev, 1),
      ebitCr: roundTo(ebit, 1),
      nopatCr: roundTo(nopat, 1),
      reinvestmentCr: roundTo(reinvestment, 1),
      fcffCr: roundTo(fcff, 1),
      pvOfFcffCr: roundTo(fcff / discountFactor, 1),
      ownerEarningsCr: roundTo(ownerEarnings, 1),
      pvOfOwnerEarningsCr: roundTo(ownerEarnings / discountFactor, 1),
    });
  }

  return rows;
}

export function evaluateScenarioValuation(
  scenario: ValuationScenarioKey,
  label: string,
  assumptions: ValuationInputAssumptions,
  drivers: ValuationScenarioDrivers,
  currentPriceInr: number | null,
): ScenarioValuationResult {
  const { baseRevenueCr, baseDepreciationCr, sharesOutstandingCr, totalDebtCr, cashAndEquivalentsCr } =
    assumptions;
  const netDebtCr = totalDebtCr - cashAndEquivalentsCr;

  if (
    baseRevenueCr === null ||
    baseRevenueCr <= 0 ||
    sharesOutstandingCr === null ||
    sharesOutstandingCr <= 0
  ) {
    const unavailableOutcome = (
      methodology: ValuationMethodology,
      methodLabel: string,
    ): MethodValuationOutcome => ({
      methodology,
      label: methodLabel,
      intrinsicValuePerShareInr: null,
      enterpriseValueCr: null,
      equityValueCr: null,
      pvForecastFlowsCr: null,
      pvTerminalValueCr: null,
      terminalValueWeightPct: null,
      marginOfSafetyPct: null,
      verdict: 'UNAVAILABLE',
      statusNote:
        baseRevenueCr === null || baseRevenueCr <= 0
          ? 'Verified base revenue is unavailable; enter a manual override or switch to a company with full filings.'
          : 'Diluted shares outstanding are unavailable in filings; enter share count to compute per-share intrinsic value.',
    });

    return {
      scenario,
      label,
      drivers,
      dcf: unavailableOutcome('DCF', 'Discounted Cash Flow (FCFF)'),
      ownerEarnings: unavailableOutcome('OWNER_EARNINGS', 'Owner Earnings (10Y)'),
      earningsBased: unavailableOutcome('EARNINGS_BASED', 'Earnings-Based (Normalized P/E)'),
      primaryIntrinsicValuePerShareInr: null,
      primaryMarginOfSafetyPct: null,
      primaryVerdict: 'UNAVAILABLE',
      projections: [],
    };
  }

  const daPct =
    baseDepreciationCr !== null && baseRevenueCr > 0
      ? clamp((baseDepreciationCr / baseRevenueCr) * 100, 0, 20)
      : 2.5;

  const projections = projectCashFlowsForDrivers(baseRevenueCr, daPct, drivers);
  const lastYear = projections[projections.length - 1];
  const r = drivers.discountRatePct / 100;
  const g = drivers.terminalGrowthPct / 100;
  const discount10 = (1 + r) ** 10;

  // 1. DCF (FCFF)
  const pvFcffs = projections.reduce((acc, p) => acc + p.pvOfFcffCr, 0);
  let dcfOutcome: MethodValuationOutcome;
  if (lastYear.fcffCr <= 0) {
    dcfOutcome = {
      methodology: 'DCF',
      label: 'Discounted Cash Flow (FCFF)',
      intrinsicValuePerShareInr: null,
      enterpriseValueCr: null,
      equityValueCr: null,
      pvForecastFlowsCr: roundTo(pvFcffs, 1),
      pvTerminalValueCr: null,
      terminalValueWeightPct: null,
      marginOfSafetyPct: null,
      verdict: 'UNAVAILABLE',
      statusNote:
        'Year 10 projected FCFF is non-positive under these margin/reinvestment inputs; Gordon Growth terminal value is invalid.',
    };
  } else {
    const terminalValueDcf = (lastYear.fcffCr * (1 + g)) / (r - g);
    const pvTerminalDcf = terminalValueDcf / discount10;
    const ev = pvFcffs + pvTerminalDcf;
    const equityVal = ev - netDebtCr;
    const valuePerShare = roundTo(equityVal / sharesOutstandingCr, 2);
    const { marginOfSafetyPct, verdict } = determineMarginOfSafetyAndVerdict(
      valuePerShare,
      currentPriceInr,
      assumptions.targetMarginOfSafetyPct,
    );
    dcfOutcome = {
      methodology: 'DCF',
      label: 'Discounted Cash Flow (FCFF)',
      intrinsicValuePerShareInr: valuePerShare,
      enterpriseValueCr: roundTo(ev, 1),
      equityValueCr: roundTo(equityVal, 1),
      pvForecastFlowsCr: roundTo(pvFcffs, 1),
      pvTerminalValueCr: roundTo(pvTerminalDcf, 1),
      terminalValueWeightPct: ev > 0 ? roundTo((pvTerminalDcf / ev) * 100, 1) : null,
      marginOfSafetyPct,
      verdict,
      statusNote: `10Y FCFF PV + Terminal Value at ${drivers.discountRatePct}% WACC and ${drivers.terminalGrowthPct}% terminal g, adjusted for INR ${roundTo(netDebtCr, 1)} Cr net debt.`,
    };
  }

  // 2. Owner Earnings
  const pvOes = projections.reduce((acc, p) => acc + p.pvOfOwnerEarningsCr, 0);
  let oeOutcome: MethodValuationOutcome;
  if (lastYear.ownerEarningsCr <= 0) {
    oeOutcome = {
      methodology: 'OWNER_EARNINGS',
      label: 'Owner Earnings (10Y)',
      intrinsicValuePerShareInr: null,
      enterpriseValueCr: null,
      equityValueCr: null,
      pvForecastFlowsCr: roundTo(pvOes, 1),
      pvTerminalValueCr: null,
      terminalValueWeightPct: null,
      marginOfSafetyPct: null,
      verdict: 'UNAVAILABLE',
      statusNote:
        'Year 10 projected Owner Earnings are non-positive under current assumptions; terminal value is unavailable.',
    };
  } else {
    const terminalOe = (lastYear.ownerEarningsCr * (1 + g)) / (r - g);
    const pvTerminalOe = terminalOe / discount10;
    const operatingVal = pvOes + pvTerminalOe;
    const equityVal = operatingVal - netDebtCr;
    const valuePerShare = roundTo(equityVal / sharesOutstandingCr, 2);
    const { marginOfSafetyPct, verdict } = determineMarginOfSafetyAndVerdict(
      valuePerShare,
      currentPriceInr,
      assumptions.targetMarginOfSafetyPct,
    );
    oeOutcome = {
      methodology: 'OWNER_EARNINGS',
      label: 'Owner Earnings (10Y)',
      intrinsicValuePerShareInr: valuePerShare,
      enterpriseValueCr: roundTo(operatingVal, 1),
      equityValueCr: roundTo(equityVal, 1),
      pvForecastFlowsCr: roundTo(pvOes, 1),
      pvTerminalValueCr: roundTo(pvTerminalOe, 1),
      terminalValueWeightPct:
        operatingVal > 0 ? roundTo((pvTerminalOe / operatingVal) * 100, 1) : null,
      marginOfSafetyPct,
      verdict,
      statusNote: `NOPAT + D&A (${daPct.toFixed(1)}% rev) − Maintenance CapEx (${drivers.maintenanceCapexPctOfRevenue}%) − ΔWC discounted at ${drivers.discountRatePct}%.`,
    };
  }

  // 3. Earnings-Based Valuation (Year 1 Normalized Operating Earnings * Justified P/E)
  const year1 = projections[0];
  const year1NormalizedPat = year1.nopatCr;
  let ebOutcome: MethodValuationOutcome;
  if (year1NormalizedPat <= 0) {
    ebOutcome = {
      methodology: 'EARNINGS_BASED',
      label: 'Earnings-Based (Normalized P/E)',
      intrinsicValuePerShareInr: null,
      enterpriseValueCr: null,
      equityValueCr: null,
      pvForecastFlowsCr: null,
      pvTerminalValueCr: null,
      terminalValueWeightPct: null,
      marginOfSafetyPct: null,
      verdict: 'UNAVAILABLE',
      statusNote:
        'Year 1 normalized earnings are non-positive under current margin assumptions; P/E multiple valuation is inapplicable.',
    };
  } else {
    const equityVal = year1NormalizedPat * drivers.justifiedPeMultiple;
    const valuePerShare = roundTo(equityVal / sharesOutstandingCr, 2);
    const { marginOfSafetyPct, verdict } = determineMarginOfSafetyAndVerdict(
      valuePerShare,
      currentPriceInr,
      assumptions.targetMarginOfSafetyPct,
    );
    ebOutcome = {
      methodology: 'EARNINGS_BASED',
      label: 'Earnings-Based (Normalized P/E)',
      intrinsicValuePerShareInr: valuePerShare,
      enterpriseValueCr: null,
      equityValueCr: roundTo(equityVal, 1),
      pvForecastFlowsCr: null,
      pvTerminalValueCr: null,
      terminalValueWeightPct: null,
      marginOfSafetyPct,
      verdict,
      statusNote: `Year 1 Normalized Earnings (INR ${roundTo(year1NormalizedPat, 1)} Cr; EPS INR ${roundTo(year1NormalizedPat / sharesOutstandingCr, 2)}) × ${drivers.justifiedPeMultiple}x justified P/E.`,
    };
  }

  const primaryOutcome =
    assumptions.primaryMethodology === 'DCF'
      ? dcfOutcome
      : assumptions.primaryMethodology === 'OWNER_EARNINGS'
        ? oeOutcome
        : ebOutcome;

  return {
    scenario,
    label,
    drivers,
    dcf: dcfOutcome,
    ownerEarnings: oeOutcome,
    earningsBased: ebOutcome,
    primaryIntrinsicValuePerShareInr: primaryOutcome.intrinsicValuePerShareInr,
    primaryMarginOfSafetyPct: primaryOutcome.marginOfSafetyPct,
    primaryVerdict: primaryOutcome.verdict,
    projections,
  };
}

export function buildSensitivityMatrix(
  assumptions: ValuationInputAssumptions,
  currentPriceInr: number | null,
): SensitivityMatrixResult {
  const baseDrivers = assumptions.scenarios.BASE;
  const baseWacc = roundTo(baseDrivers.discountRatePct, 2);
  const baseG = roundTo(baseDrivers.terminalGrowthPct, 2);

  const discountRates = [-2, -1, 0, 1, 2].map((delta) =>
    roundTo(clamp(baseWacc + delta, 4, 30), 2),
  );
  const terminalGrowthRates = [-1, -0.5, 0, 0.5, 1].map((delta) =>
    roundTo(clamp(baseG + delta, -2, 8), 2),
  );

  // Deduplicate if clamped
  const uniqueWacc = Array.from(new Set(discountRates));
  const uniqueG = Array.from(new Set(terminalGrowthRates));

  const rows: SensitivityCell[][] = uniqueWacc.map((wacc) =>
    uniqueG.map((g) => {
      const isBaseCell = Math.abs(wacc - baseWacc) < 0.001 && Math.abs(g - baseG) < 0.001;
      if (wacc <= g + 0.5) {
        return {
          discountRatePct: wacc,
          terminalGrowthPct: g,
          isValid: false,
          isBaseCell,
          intrinsicValuePerShareInr: null,
          marginOfSafetyPct: null,
          verdict: 'UNAVAILABLE',
        };
      }

      const cellDrivers: ValuationScenarioDrivers = {
        ...baseDrivers,
        discountRatePct: wacc,
        terminalGrowthPct: g,
      };
      const outcome = evaluateScenarioValuation(
        'BASE',
        'Sensitivity Cell',
        assumptions,
        cellDrivers,
        currentPriceInr,
      );

      return {
        discountRatePct: wacc,
        terminalGrowthPct: g,
        isValid: true,
        isBaseCell,
        intrinsicValuePerShareInr: outcome.primaryIntrinsicValuePerShareInr,
        marginOfSafetyPct: outcome.primaryMarginOfSafetyPct,
        verdict: outcome.primaryVerdict,
      };
    }),
  );

  return {
    methodology: assumptions.primaryMethodology,
    discountRates: uniqueWacc,
    terminalGrowthRates: uniqueG,
    rows,
  };
}

export function buildHistoricalValuationComparison(
  annualStatements: FinancialStatementRecord[],
  benchmarks: ReportedValuationBenchmarks,
  currentPriceInr: number | null,
  marketCapCr: number | null,
  peRatio: number | null,
  pbRatio: number | null,
  priceDataTier: PriceDataTier,
  marketDataSource: string | null,
  marketDataUpdatedAt: string | null,
): HistoricalValuationComparison {
  const shares = benchmarks.reportedSharesCr;
  const latest = annualStatements[annualStatements.length - 1] ?? null;

  const latestBvps =
    latest?.shareholdersEquityCr !== null &&
    latest?.shareholdersEquityCr !== undefined &&
    shares !== null &&
    shares > 0
      ? roundTo(latest.shareholdersEquityCr / shares, 2)
      : null;

  const makeHorizon = (label: string, sliceCount: number): HistoricalValuationPoint => {
    const slice = annualStatements.slice(-sliceCount);
    const epsList = slice
      .map((s) =>
        s.epsInr ??
        (s.patCr !== null && shares !== null && shares > 0 ? s.patCr / shares : null),
      )
      .filter((v): v is number => v !== null);
    const fcfShareList = slice
      .map((s) => {
        const fcf =
          s.freeCashFlowCr ??
          (s.cfoCr !== null && s.capexCr !== null ? s.cfoCr - Math.abs(s.capexCr) : null);
        return fcf !== null && shares !== null && shares > 0 ? fcf / shares : null;
      })
      .filter((v): v is number => v !== null);

    const normalizedEpsInr = epsList.length > 0 ? roundTo(average(epsList)!, 2) : null;
    const normalizedFcfPerShareInr =
      fcfShareList.length > 0 ? roundTo(average(fcfShareList)!, 2) : null;

    const impliedPeAtCurrentPrice =
      currentPriceInr !== null && normalizedEpsInr !== null && normalizedEpsInr > 0
        ? roundTo(currentPriceInr / normalizedEpsInr, 1)
        : null;
    const impliedFcfYieldAtCurrentPricePct =
      currentPriceInr !== null &&
      currentPriceInr > 0 &&
      normalizedFcfPerShareInr !== null
        ? roundTo((normalizedFcfPerShareInr / currentPriceInr) * 100, 2)
        : null;
    const impliedPbAtCurrentPrice =
      currentPriceInr !== null && latestBvps !== null && latestBvps > 0
        ? roundTo(currentPriceInr / latestBvps, 1)
        : null;

    return {
      horizonLabel: label,
      normalizedEpsInr,
      normalizedFcfPerShareInr,
      latestBookValuePerShareInr: latestBvps,
      impliedPeAtCurrentPrice,
      impliedFcfYieldAtCurrentPricePct,
      impliedPbAtCurrentPrice,
    };
  };

  const horizons: HistoricalValuationPoint[] = [
    makeHorizon('Latest Reported FY', 1),
    ...(annualStatements.length >= 3 ? [makeHorizon('3Y Normalized Average', 3)] : []),
    ...(annualStatements.length >= 5 ? [makeHorizon('5Y Normalized Average', 5)] : []),
    ...(annualStatements.length >= 8 ? [makeHorizon(`${annualStatements.length}Y Full-Cycle Average`, annualStatements.length)] : []),
  ];

  const currentEvCr =
    marketCapCr !== null && benchmarks.reportedNetDebtCr !== null
      ? marketCapCr + benchmarks.reportedNetDebtCr
      : null;
  const currentEvToEbitda =
    currentEvCr !== null &&
    benchmarks.reportedEbitdaCr !== null &&
    benchmarks.reportedEbitdaCr > 0
      ? roundTo(currentEvCr / benchmarks.reportedEbitdaCr, 1)
      : null;
  const currentFcfYieldPct =
    marketCapCr !== null &&
    marketCapCr > 0 &&
    benchmarks.reportedFcfCr !== null
      ? roundTo((benchmarks.reportedFcfCr / marketCapCr) * 100, 2)
      : null;

  return {
    currentPriceInr,
    priceDataTier,
    marketDataSource,
    marketDataUpdatedAt,
    currentTrailingPe: peRatio,
    currentPb: pbRatio,
    currentEvToEbitda,
    currentFcfYieldPct,
    horizons,
    methodologyNote:
      'Normalized historical multiples divide today’s verified price by reported 1Y, 3Y, 5Y, and full-cycle EPS and FCF/share. Historical stock prices are never fabricated where time-series price history is absent.',
  };
}

export function runDeterministicValuation(params: {
  assumptions: ValuationInputAssumptions;
  annualStatements: FinancialStatementRecord[];
  benchmarks: ReportedValuationBenchmarks;
  currentPriceInr: number | null;
  marketCapCr: number | null;
  peRatio: number | null;
  pbRatio: number | null;
  priceDataTier: PriceDataTier;
  marketDataSource: string | null;
  marketDataUpdatedAt: string | null;
}): ValuationCalculationResult {
  const validation = validateValuationAssumptions(params.assumptions);
  const netDebtCr = roundTo(
    params.assumptions.totalDebtCr - params.assumptions.cashAndEquivalentsCr,
    2,
  );

  const historicalComparison = buildHistoricalValuationComparison(
    params.annualStatements,
    params.benchmarks,
    params.currentPriceInr,
    params.marketCapCr,
    params.peRatio,
    params.pbRatio,
    params.priceDataTier,
    params.marketDataSource,
    params.marketDataUpdatedAt,
  );

  if (!validation.valid || !validation.normalized) {
    const emptyScenario = (
      key: ValuationScenarioKey,
      label: string,
      drivers: ValuationScenarioDrivers,
    ): ScenarioValuationResult =>
      evaluateScenarioValuation(
        key,
        label,
        {
          ...params.assumptions,
          baseRevenueCr: null,
        },
        drivers,
        params.currentPriceInr,
      );

    return {
      valid: false,
      validationErrors: validation.errors,
      calculatedAt: new Date().toISOString(),
      primaryMethodology: params.assumptions.primaryMethodology,
      currentPriceInr: params.currentPriceInr,
      priceDataTier: params.priceDataTier,
      marketDataSource: params.marketDataSource,
      marketDataUpdatedAt: params.marketDataUpdatedAt,
      netDebtCr,
      scenarios: {
        CONSERVATIVE: emptyScenario(
          'CONSERVATIVE',
          'Conservative',
          params.assumptions.scenarios.CONSERVATIVE,
        ),
        BASE: emptyScenario('BASE', 'Base', params.assumptions.scenarios.BASE),
        OPTIMISTIC: emptyScenario(
          'OPTIMISTIC',
          'Optimistic',
          params.assumptions.scenarios.OPTIMISTIC,
        ),
      },
      sensitivity: {
        methodology: params.assumptions.primaryMethodology,
        discountRates: [],
        terminalGrowthRates: [],
        rows: [],
      },
      historicalComparison,
    };
  }

  const normalized = validation.normalized;
  const conservative = evaluateScenarioValuation(
    'CONSERVATIVE',
    'Conservative',
    normalized,
    normalized.scenarios.CONSERVATIVE,
    params.currentPriceInr,
  );
  const base = evaluateScenarioValuation(
    'BASE',
    'Base',
    normalized,
    normalized.scenarios.BASE,
    params.currentPriceInr,
  );
  const optimistic = evaluateScenarioValuation(
    'OPTIMISTIC',
    'Optimistic',
    normalized,
    normalized.scenarios.OPTIMISTIC,
    params.currentPriceInr,
  );

  const sensitivity = buildSensitivityMatrix(normalized, params.currentPriceInr);

  return {
    valid: true,
    validationErrors: [],
    calculatedAt: new Date().toISOString(),
    primaryMethodology: normalized.primaryMethodology,
    currentPriceInr: params.currentPriceInr,
    priceDataTier: params.priceDataTier,
    marketDataSource: params.marketDataSource,
    marketDataUpdatedAt: params.marketDataUpdatedAt,
    netDebtCr,
    scenarios: {
      CONSERVATIVE: conservative,
      BASE: base,
      OPTIMISTIC: optimistic,
    },
    sensitivity,
    historicalComparison,
  };
}
