import type {
  CompanyResearchDossierResponse,
  CriterionEvaluation,
  ResearchCriterionKey,
} from '../types/companyResearch.ts';
import type {
  CompanyFinancialAnalysisResponse,
  FinancialDiagnosticFlag,
  FinancialStatementRecord,
  ShareholdingQuarterRecord,
} from '../types/financialAnalysis.ts';
import type {
  ComponentDataStatus,
  DataQualityFlag,
  InvestmentRating,
  InvestmentScoreEvaluation,
  PillarScoreSummary,
  ScoreComponentDetail,
  ScoreFindingBullet,
  ScorePillarKey,
  ScoringPenaltyItem,
  ScoringValuationContext,
  ScoringWeightsConfig,
} from '../types/investmentScoring.ts';
import type {
  FreeCashFlowAnalysisSummary,
  ReportedValuationBenchmarks,
  ValuationCalculationResult,
} from '../types/valuation.ts';

export const DEFAULT_SCORING_WEIGHTS: ScoringWeightsConfig = {
  businessQualityPct: 40,
  financialStrengthPct: 35,
  valuationAttractivenessPct: 25,
};

function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function stdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export function validateScoringWeightsConfig(
  raw: unknown,
): { valid: boolean; errors: string[]; weights: ScoringWeightsConfig } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      errors: ['Scoring weights must be a JSON object.'],
      weights: DEFAULT_SCORING_WEIGHTS,
    };
  }

  const obj = raw as Record<string, unknown>;
  const bq = Number(obj.businessQualityPct);
  const fs = Number(obj.financialStrengthPct);
  const va = Number(obj.valuationAttractivenessPct);

  const errors: string[] = [];
  if (!Number.isFinite(bq) || bq < 0 || bq > 100) {
    errors.push('Business Quality weight must be between 0% and 100%.');
  }
  if (!Number.isFinite(fs) || fs < 0 || fs > 100) {
    errors.push('Financial Strength weight must be between 0% and 100%.');
  }
  if (!Number.isFinite(va) || va < 0 || va > 100) {
    errors.push('Valuation Attractiveness weight must be between 0% and 100%.');
  }

  const total = bq + fs + va;
  if (Number.isFinite(total) && Math.abs(total - 100) > 0.05) {
    errors.push(
      `Configurable pillar weights must sum to 100% (currently ${roundTo(total, 2)}%).`,
    );
  }

  if (errors.length > 0) {
    return { valid: false, errors, weights: DEFAULT_SCORING_WEIGHTS };
  }

  return {
    valid: true,
    errors: [],
    weights: {
      businessQualityPct: roundTo(bq, 2),
      financialStrengthPct: roundTo(fs, 2),
      valuationAttractivenessPct: roundTo(va, 2),
    },
  };
}

function getCriterion(
  dossier: CompanyResearchDossierResponse,
  key: ResearchCriterionKey,
): CriterionEvaluation | undefined {
  return dossier.criteria.find((c) => c.key === key);
}

function averageScores(scores: Array<number | null>): number | null {
  const valid = scores.filter((s): s is number => s !== null && Number.isFinite(s));
  if (valid.length === 0) return null;
  return roundTo(valid.reduce((a, b) => a + b, 0) / valid.length, 1);
}

function buildCriterionEvidenceList(criteria: Array<CriterionEvaluation | undefined>): string[] {
  const out: string[] = [];
  for (const c of criteria) {
    if (!c) continue;
    for (const ev of c.evidence.slice(0, 2)) {
      out.push(`${ev.factSummary} (${ev.sourceName}, ${ev.sourceDate})`);
    }
    if (c.evidence.length === 0 && c.analystNote) {
      out.push(`Analyst note: ${c.analystNote}`);
    }
  }
  return out;
}

function latestDateFromCriteria(criteria: Array<CriterionEvaluation | undefined>): string | null {
  const dates: string[] = [];
  for (const c of criteria) {
    if (!c) continue;
    for (const ev of c.evidence) {
      if (ev.sourceDate) dates.push(ev.sourceDate);
    }
  }
  dates.sort();
  return dates.length > 0 ? dates[dates.length - 1] : null;
}

function isIsoDateStale(isoOrDate: string | null, referenceNow: Date, maxAgeDays = 270): boolean {
  if (!isoOrDate) return true;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return true;
  const diffDays = (referenceNow.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays > maxAgeDays;
}

function buildPillarSummary(
  pillar: ScorePillarKey,
  title: string,
  overallWeightPct: number,
  components: ScoreComponentDetail[],
  summaryNote: string,
): PillarScoreSummary {
  let rawSum = 0;
  let availableWeight = 0;

  for (const c of components) {
    if (c.score !== null && Number.isFinite(c.score)) {
      availableWeight += c.weightWithinPillarPct;
      rawSum += (c.score * c.weightWithinPillarPct) / 100;
    }
  }

  const score = roundTo(clamp(rawSum, 0, 100), 1);
  const missingWeightPct = roundTo(Math.max(0, 100 - availableWeight), 1);

  return {
    pillar,
    title,
    score,
    maxPossibleScore: 100,
    overallWeightPct,
    weightedContribution: roundTo((score * overallWeightPct) / 100, 2),
    availableWeightPct: roundTo(availableWeight, 1),
    missingWeightPct,
    components,
    summaryNote,
  };
}

function evaluateBusinessQualityPillar(
  dossier: CompanyResearchDossierResponse,
  analysis: CompanyFinancialAnalysisResponse,
  overallWeightPct: number,
  referenceNow: Date,
): PillarScoreSummary {
  const moat = getCriterion(dossier, 'competitive_moat');
  const industry = getCriterion(dossier, 'industry_position');
  const pricing = getCriterion(dossier, 'pricing_power');
  const scalability = getCriterion(dossier, 'revenue_scalability');
  const mgmt = getCriterion(dossier, 'management_credibility');
  const rpt = getCriterion(dossier, 'related_party_transactions');
  const auditor = getCriterion(dossier, 'auditor_integrity');
  const promoter = getCriterion(dossier, 'promoter_holding_pledging');
  const controversies = getCriterion(dossier, 'governance_controversies');

  const annual = analysis.annualStatements;
  const recent5 = annual.slice(-5);

  const makeQualComponent = (
    key: string,
    title: string,
    weightPct: number,
    list: Array<CriterionEvaluation | undefined>,
    extraMetricDisplay: string,
    extraScoreAdj = 0,
    extraNote?: string,
  ): ScoreComponentDetail => {
    const baseScore = averageScores(list.map((c) => c?.rawScore ?? null));
    const latestDate = latestDateFromCriteria(list);
    const allRatings = list.map((c) => `${c?.shortTitle ?? 'Item'}: ${c?.rating ?? 'UNAVAILABLE'}`);
    const isStale = baseScore !== null && isIsoDateStale(latestDate, referenceNow, 365);

    const finalScore =
      baseScore === null ? null : roundTo(clamp(baseScore + extraScoreAdj, 0, 100), 1);
    const dataStatus: ComponentDataStatus =
      finalScore === null
        ? 'MISSING'
        : isStale
          ? 'OUTDATED'
          : list.some((c) => (c?.rawScore ?? null) === null)
            ? 'PARTIAL'
            : 'VERIFIED';

    return {
      key,
      pillar: 'BUSINESS_QUALITY',
      title,
      weightWithinPillarPct: weightPct,
      rawMetricDisplay:
        finalScore === null ? 'Insufficient evidence' : `${extraMetricDisplay} (${allRatings.join(' · ')})`,
      score: finalScore,
      weightedContribution:
        finalScore === null ? 0 : roundTo((finalScore * weightPct) / 100, 2),
      dataStatus,
      sourceRef: list.find((c) => c?.evidence[0])?.evidence[0]?.sourceName ?? null,
      sourceDate: latestDate,
      rationale:
        finalScore === null
          ? 'Insufficient verified qualitative or quantitative evidence; contributes 0 points so missing data is never rewarded.'
          : extraNote ??
            `Derived deterministically from Phase 5 verified assessment ratings (${allRatings.join(', ')}).`,
      evidenceItems: buildCriterionEvidenceList(list),
    };
  };

  // 4. Pricing Power: qualitative pricing_power + 5Y EBITDA margin stability
  const ebitdaMargins5Y = recent5
    .map((s) =>
      s.ebitdaCr !== null && s.revenueCr !== null && s.revenueCr > 0
        ? (s.ebitdaCr / s.revenueCr) * 100
        : null,
    )
    .filter((v): v is number => v !== null);
  const marginSpread5Y =
    ebitdaMargins5Y.length >= 3
      ? roundTo(Math.max(...ebitdaMargins5Y) - Math.min(...ebitdaMargins5Y), 1)
      : null;
  const pricingAdj =
    marginSpread5Y === null ? 0 : marginSpread5Y <= 3.0 ? 5 : marginSpread5Y >= 8.0 ? -8 : 0;

  // 5. Business Consistency: revenue_scalability + revenue contraction count across annual statements
  let revenueContractions = 0;
  for (let i = 1; i < annual.length; i += 1) {
    const prev = annual[i - 1].revenueCr;
    const curr = annual[i].revenueCr;
    if (prev !== null && curr !== null && curr < prev) {
      revenueContractions += 1;
    }
  }
  const consistencyQuantScore =
    annual.length >= 5
      ? revenueContractions === 0
        ? 92
        : revenueContractions === 1
          ? 74
          : revenueContractions <= 3
            ? 52
            : 30
      : null;
  const combinedConsistency = averageScores([
    scalability?.rawScore ?? null,
    consistencyQuantScore,
  ]);
  const consistencyComponent: ScoreComponentDetail = {
    key: 'bq_business_consistency',
    pillar: 'BUSINESS_QUALITY',
    title: 'Business Consistency',
    weightWithinPillarPct: 15,
    rawMetricDisplay:
      combinedConsistency === null
        ? 'Insufficient multi-year history'
        : `${annual.length}Y filings · ${revenueContractions} revenue decline yr(s) · ${scalability?.rating ?? 'UNAVAILABLE'}`,
    score: combinedConsistency,
    weightedContribution:
      combinedConsistency === null ? 0 : roundTo((combinedConsistency * 15) / 100, 2),
    dataStatus:
      combinedConsistency === null
        ? 'MISSING'
        : annual.length >= 5 && scalability?.rawScore !== null
          ? 'VERIFIED'
          : 'PARTIAL',
    sourceRef: scalability?.evidence[0]?.sourceName ?? analysis.annualStatements[0]?.sourceFilingRef ?? null,
    sourceDate:
      latestDateFromCriteria([scalability]) ??
      analysis.annualStatements[analysis.annualStatements.length - 1]?.reportingPeriodEnd ??
      null,
    rationale:
      combinedConsistency === null
        ? 'Insufficient multi-year revenue history and scalability assessment; contributes 0 points.'
        : `Blends ${annual.length}-year revenue durability (${revenueContractions} contraction years) with verified scalability rating (${scalability?.rating ?? 'UNAVAILABLE'}).`,
    evidenceItems: buildCriterionEvidenceList([scalability]),
  };

  // 6. Corporate Governance: promoter_holding_pledging + governance_controversies + promoter pledge level
  const latestSh =
    analysis.shareholdingPatterns[analysis.shareholdingPatterns.length - 1] ?? null;
  const pledgePct = latestSh?.promoterPledgedPct ?? null;
  const pledgePenalty =
    pledgePct !== null && pledgePct > 20
      ? -18
      : pledgePct !== null && pledgePct > 5
        ? -8
        : 0;

  const components: ScoreComponentDetail[] = [
    makeQualComponent(
      'bq_competitive_advantage',
      'Competitive Advantage',
      20,
      [moat],
      moat?.rawScore !== null && moat?.rawScore !== undefined ? `${moat.rawScore}/100` : 'N/A',
    ),
    makeQualComponent(
      'bq_management_quality',
      'Management Quality',
      20,
      [mgmt, rpt, auditor],
      `Mgmt/RPT/Audit`,
    ),
    makeQualComponent(
      'bq_industry_position',
      'Industry Position',
      15,
      [industry],
      industry?.rawScore !== null && industry?.rawScore !== undefined
        ? `${industry.rawScore}/100`
        : 'N/A',
    ),
    makeQualComponent(
      'bq_pricing_power',
      'Pricing Power',
      15,
      [pricing],
      marginSpread5Y !== null ? `5Y EBITDA band ±${marginSpread5Y}pp` : 'Qual only',
      pricingAdj,
      marginSpread5Y !== null
        ? `Combines Pricing Power assessment with verified 5Y EBITDA margin dispersion (${marginSpread5Y} percentage points).`
        : undefined,
    ),
    consistencyComponent,
    makeQualComponent(
      'bq_corporate_governance',
      'Corporate Governance',
      15,
      [promoter, controversies],
      pledgePct !== null ? `Pledge ${pledgePct.toFixed(1)}%` : 'No pledge data',
      pledgePenalty,
      pledgePct !== null && pledgePct > 5
        ? `Reflects ${pledgePct.toFixed(1)}% promoter share pledge alongside governance controversy checks.`
        : undefined,
    ),
  ];

  return buildPillarSummary(
    'BUSINESS_QUALITY',
    'Business Quality',
    overallWeightPct,
    components,
    'Evaluates competitive moat, management credibility, industry position, pricing power, revenue consistency, and corporate governance.',
  );
}

function evaluateFinancialStrengthPillar(
  analysis: CompanyFinancialAnalysisResponse,
  dossier: CompanyResearchDossierResponse,
  fcfAnalysis: FreeCashFlowAnalysisSummary,
  overallWeightPct: number,
  referenceNow: Date,
): {
  pillar: PillarScoreSummary;
  capitalAllocationSubScore: number;
  balanceSheetSubScore: number;
} {
  const annual = analysis.annualStatements;
  const latestAnnual = annual[annual.length - 1] ?? null;
  const primary = analysis.ttmStatement ?? latestAnnual;
  const summary = analysis.summaryMetrics;
  const recent5 = annual.slice(-5);
  const latestDate =
    primary?.reportingPeriodEnd ?? latestAnnual?.reportingPeriodEnd ?? analysis.company.marketDataUpdatedAt;
  const sourceRef = primary?.sourceFilingRef ?? latestAnnual?.sourceFilingRef ?? null;
  const stale = isIsoDateStale(latestDate, referenceNow, 365);

  // 1. ROE and ROCE (20%)
  const roce = primary?.rocePct ?? summary.averageRocePct ?? null;
  const roe = primary?.roePct ?? summary.averageRoePct ?? null;
  const medianRoce5Y = median(
    recent5.map((s) => s.rocePct).filter((v): v is number => v !== null),
  );
  const effectiveReturn = roce !== null && medianRoce5Y !== null ? (roce + medianRoce5Y) / 2 : roce ?? roe;
  let returnScore: number | null = null;
  if (effectiveReturn !== null) {
    if (effectiveReturn >= 25) returnScore = 95;
    else if (effectiveReturn >= 18) returnScore = 82;
    else if (effectiveReturn >= 12) returnScore = 64;
    else if (effectiveReturn >= 6) returnScore = 42;
    else returnScore = 20;
    if (roe !== null && roe >= 20 && roce !== null && roce >= 20) {
      returnScore = clamp(returnScore + 3, 0, 100);
    }
  }

  // 2. Debt/equity (15%)
  const de = primary?.debtToEquity ?? latestAnnual?.debtToEquity ?? null;
  const netDebtToEbitda =
    primary?.totalDebtCr !== null &&
    primary?.totalDebtCr !== undefined &&
    primary?.cashAndEquivalentsCr !== null &&
    primary?.cashAndEquivalentsCr !== undefined &&
    primary?.ebitdaCr !== null &&
    primary?.ebitdaCr !== undefined &&
    primary.ebitdaCr > 0
      ? roundTo((primary.totalDebtCr - primary.cashAndEquivalentsCr) / primary.ebitdaCr, 2)
      : null;

  let debtScore: number | null = null;
  if (de !== null) {
    if (de <= 0.1) debtScore = 95;
    else if (de <= 0.35) debtScore = 82;
    else if (de <= 0.75) debtScore = 64;
    else if (de <= 1.25) debtScore = 42;
    else debtScore = 20;
    if (netDebtToEbitda !== null && netDebtToEbitda <= 0) {
      debtScore = clamp(debtScore + 3, 0, 100);
    }
  }

  // 3. Profitability (15%)
  const ebitMargins5Y = recent5
    .map((s) =>
      s.ebitCr !== null && s.revenueCr !== null && s.revenueCr > 0
        ? (s.ebitCr / s.revenueCr) * 100
        : null,
    )
    .filter((v): v is number => v !== null);
  const medEbitMargin = median(ebitMargins5Y);
  const latestPatMargin =
    primary?.patCr !== null &&
    primary?.patCr !== undefined &&
    primary?.revenueCr !== null &&
    primary?.revenueCr !== undefined &&
    primary.revenueCr > 0
      ? roundTo((primary.patCr / primary.revenueCr) * 100, 1)
      : null;

  let profitScore: number | null = null;
  if (medEbitMargin !== null || latestPatMargin !== null) {
    const refMargin = medEbitMargin ?? latestPatMargin!;
    if (refMargin >= 20) profitScore = 92;
    else if (refMargin >= 14) profitScore = 78;
    else if (refMargin >= 8) profitScore = 60;
    else if (refMargin >= 4) profitScore = 40;
    else profitScore = 20;
  }

  // 4. Cash-flow quality (20%)
  const cfoToPat5Y =
    summary.cumulativeCfoToPat !== null ? roundTo(summary.cumulativeCfoToPat * 100, 1) : null;
  const fcfToPat5Y = fcfAnalysis.cumulativeFcfToPat5YPct;
  let cfScore: number | null = null;
  if (cfoToPat5Y !== null || fcfToPat5Y !== null || fcfAnalysis.yearsAvailable >= 2) {
    const conv = fcfToPat5Y ?? cfoToPat5Y ?? 0;
    if (conv >= 85 && fcfAnalysis.negativeFcfYears === 0) cfScore = 94;
    else if (conv >= 70 && fcfAnalysis.negativeFcfYears <= 1) cfScore = 78;
    else if (conv >= 50) cfScore = 56;
    else if (conv >= 0) cfScore = 34;
    else cfScore = 15;

    if (fcfAnalysis.latestFcfCr !== null && fcfAnalysis.latestFcfCr < 0) {
      cfScore = clamp(cfScore - 15, 10, 100);
    }
  }

  // 5. Earnings consistency (15%)
  const patSeries = annual.map((s) => s.patCr).filter((v): v is number => v !== null);
  const patLosses = patSeries.filter((p) => p <= 0).length;
  const patGrowthRates: number[] = [];
  for (let i = 1; i < annual.length; i += 1) {
    const prev = annual[i - 1].patCr;
    const curr = annual[i].patCr;
    if (prev !== null && curr !== null && prev > 0) {
      patGrowthRates.push(((curr - prev) / prev) * 100);
    }
  }
  const patVol = stdDev(patGrowthRates);
  let earningsScore: number | null = null;
  if (patSeries.length >= 3) {
    if (patLosses === 0 && (summary.patCagr5YrPct ?? 0) >= 10 && (patVol ?? 25) < 20) {
      earningsScore = 92;
    } else if (patLosses === 0 && (summary.patCagr5YrPct ?? 0) >= 5) {
      earningsScore = 76;
    } else if (patLosses <= 1) {
      earningsScore = 55;
    } else {
      earningsScore = 30;
    }
  }

  // 6. Capital allocation (15%)
  const capAllocCriterion = getCriterion(dossier, 'capital_allocation');
  const shareholding = analysis.shareholdingPatterns;
  const firstShares = shareholding[0]?.totalSharesCr ?? null;
  const latestShares = shareholding[shareholding.length - 1]?.totalSharesCr ?? null;
  const shareDilutionPct =
    firstShares !== null && latestShares !== null && firstShares > 0
      ? roundTo(((latestShares - firstShares) / firstShares) * 100, 1)
      : null;

  let capAllocScore: number | null = null;
  if (capAllocCriterion?.rawScore !== null && capAllocCriterion?.rawScore !== undefined) {
    capAllocScore = capAllocCriterion.rawScore;
  } else if (effectiveReturn !== null && cfoToPat5Y !== null) {
    capAllocScore = roundTo(clamp((effectiveReturn * 2.2 + cfoToPat5Y * 0.45) / 1.1, 20, 95), 1);
  }
  if (capAllocScore !== null && shareDilutionPct !== null) {
    if (shareDilutionPct <= -1) capAllocScore = clamp(capAllocScore + 5, 0, 100); // buyback accretion
    else if (shareDilutionPct > 8) capAllocScore = clamp(capAllocScore - 12, 0, 100);
  }

  const makeFinComp = (
    key: string,
    title: string,
    weightPct: number,
    score: number | null,
    rawMetricDisplay: string,
    rationale: string,
    evidenceItems: string[] = [],
  ): ScoreComponentDetail => ({
    key,
    pillar: 'FINANCIAL_STRENGTH',
    title,
    weightWithinPillarPct: weightPct,
    rawMetricDisplay,
    score,
    weightedContribution: score === null ? 0 : roundTo((score * weightPct) / 100, 2),
    dataStatus: score === null ? 'MISSING' : stale ? 'OUTDATED' : 'VERIFIED',
    sourceRef,
    sourceDate: latestDate,
    rationale:
      score === null
        ? 'Required Ind AS accounting fields are unavailable; contributes 0 points.'
        : rationale,
    evidenceItems,
  });

  const components: ScoreComponentDetail[] = [
    makeFinComp(
      'fs_roe_roce',
      'ROE & ROCE',
      20,
      returnScore,
      roce !== null || roe !== null
        ? `ROCE ${roce !== null ? `${roce.toFixed(1)}%` : '—'} · ROE ${roe !== null ? `${roe.toFixed(1)}%` : '—'}`
        : 'Unavailable',
      `Evaluates capital efficiency across latest ROCE (${roce ?? '—'}%), 5Y median ROCE (${medianRoce5Y !== null ? roundTo(medianRoce5Y, 1) : '—'}%), and ROE (${roe ?? '—'}%).`,
    ),
    makeFinComp(
      'fs_debt_equity',
      'Debt / Equity',
      15,
      debtScore,
      de !== null
        ? `D/E ${de.toFixed(2)}x${netDebtToEbitda !== null ? ` · Net Debt/EBITDA ${netDebtToEbitda}x` : ''}`
        : 'Unavailable',
      `Assesses balance sheet solvency via Debt-to-Equity (${de ?? '—'}x) and Net Debt/EBITDA (${netDebtToEbitda ?? '—'}x).`,
    ),
    makeFinComp(
      'fs_profitability',
      'Profitability',
      15,
      profitScore,
      medEbitMargin !== null
        ? `5Y Med. EBIT ${roundTo(medEbitMargin, 1)}% · PAT ${latestPatMargin ?? '—'}%`
        : 'Unavailable',
      `Measures operating profitability durability using 5-year median EBIT margin and latest net margin.`,
    ),
    makeFinComp(
      'fs_cashflow_quality',
      'Cash-Flow Quality',
      20,
      cfScore,
      fcfToPat5Y !== null || cfoToPat5Y !== null
        ? `5Y FCF/PAT ${fcfToPat5Y ?? '—'}% · Neg FCF Yrs ${fcfAnalysis.negativeFcfYears}/${fcfAnalysis.yearsAvailable}`
        : 'Unavailable',
      `Measures earnings cash conversion (5Y FCF/PAT ${fcfToPat5Y ?? '—'}%, 5Y CFO/PAT ${cfoToPat5Y ?? '—'}%) and negative FCF frequency.`,
    ),
    makeFinComp(
      'fs_earnings_consistency',
      'Earnings Consistency',
      15,
      earningsScore,
      patSeries.length >= 3
        ? `5Y PAT CAGR ${summary.patCagr5YrPct !== null ? `${summary.patCagr5YrPct.toFixed(1)}%` : '—'} · Loss yrs ${patLosses}`
        : 'Insufficient annual history',
      `Evaluates multi-year net profit compounding stability across ${patSeries.length} reported fiscal years.`,
    ),
    makeFinComp(
      'fs_capital_allocation',
      'Capital Allocation',
      15,
      capAllocScore,
      capAllocScore !== null
        ? `${capAllocScore}/100${shareDilutionPct !== null ? ` · Share Δ ${shareDilutionPct > 0 ? '+' : ''}${shareDilutionPct}%` : ''}`
        : 'Unavailable',
      `Synthesizes reinvestment return efficiency, share buyback/dilution discipline, and verified capital allocation notes.`,
      buildCriterionEvidenceList([capAllocCriterion]),
    ),
  ];

  const pillar = buildPillarSummary(
    'FINANCIAL_STRENGTH',
    'Financial Strength',
    overallWeightPct,
    components,
    'Quantifies return on capital, balance-sheet leverage, margin quality, cash-flow conversion, earnings stability, and capital allocation.',
  );

  return {
    pillar,
    capitalAllocationSubScore: capAllocScore ?? 0,
    balanceSheetSubScore: debtScore ?? 0,
  };
}

function evaluateValuationAttractivenessPillar(
  benchmarks: ReportedValuationBenchmarks,
  valuationCalc: ValuationCalculationResult,
  overallWeightPct: number,
  referenceNow: Date,
): {
  pillar: PillarScoreSummary;
  valuationContext: ScoringValuationContext;
} {
  const base = valuationCalc.scenarios.BASE;
  const conservative = valuationCalc.scenarios.CONSERVATIVE;
  const optimistic = valuationCalc.scenarios.OPTIMISTIC;

  const currentPrice = valuationCalc.currentPriceInr;
  const priceDate = valuationCalc.marketDataUpdatedAt;
  const priceStale = currentPrice !== null && isIsoDateStale(priceDate, referenceNow, 180);

  // 1. Margin of Safety (30%)
  const baseMos = base.primaryMarginOfSafetyPct;
  let mosScore: number | null = null;
  if (baseMos !== null) {
    if (baseMos >= 35) mosScore = 95;
    else if (baseMos >= 25) mosScore = 84;
    else if (baseMos >= 10) mosScore = 68;
    else if (baseMos >= 0) mosScore = 52;
    else if (baseMos >= -15) mosScore = 35;
    else if (baseMos >= -40) mosScore = 20;
    else mosScore = 10;
  }

  // 2. Intrinsic Value (20%) — blends Base DCF and Base Owner Earnings vs Market Price
  const dcfVal = base.dcf.intrinsicValuePerShareInr;
  const oeVal = base.ownerEarnings.intrinsicValuePerShareInr;
  const fairValues = [dcfVal, oeVal].filter((v): v is number => v !== null && v > 0);
  const blendedFairValue =
    fairValues.length > 0 ? fairValues.reduce((a, b) => a + b, 0) / fairValues.length : null;
  let ivScore: number | null = null;
  let blendedUpsidePct: number | null = null;
  if (blendedFairValue !== null && currentPrice !== null && currentPrice > 0) {
    blendedUpsidePct = roundTo(((blendedFairValue - currentPrice) / currentPrice) * 100, 1);
    if (blendedUpsidePct >= 40) ivScore = 94;
    else if (blendedUpsidePct >= 20) ivScore = 80;
    else if (blendedUpsidePct >= 0) ivScore = 62;
    else if (blendedUpsidePct >= -20) ivScore = 40;
    else ivScore = 18;
  }

  // 3. Free cash flow yield (15%)
  const fcfYield = valuationCalc.historicalComparison.currentFcfYieldPct;
  let fcfYieldScore: number | null = null;
  if (fcfYield !== null) {
    if (fcfYield >= 5.0) fcfYieldScore = 92;
    else if (fcfYield >= 3.5) fcfYieldScore = 76;
    else if (fcfYield >= 2.0) fcfYieldScore = 56;
    else if (fcfYield >= 0.5) fcfYieldScore = 36;
    else fcfYieldScore = 15;
  }

  // 4. Historical valuation (15%)
  const hist5Y = valuationCalc.historicalComparison.horizons.find((h) =>
    h.horizonLabel.includes('5Y'),
  );
  const normPe =
    hist5Y?.impliedPeAtCurrentPrice ?? valuationCalc.historicalComparison.currentTrailingPe;
  let histValScore: number | null = null;
  if (normPe !== null && normPe > 0) {
    if (normPe <= 15) histValScore = 90;
    else if (normPe <= 22) histValScore = 74;
    else if (normPe <= 30) histValScore = 54;
    else if (normPe <= 40) histValScore = 36;
    else histValScore = 18;
  }

  // 5. Conservative valuation assumptions (20%)
  const consMos = conservative.primaryMarginOfSafetyPct;
  let consScore: number | null = null;
  if (consMos !== null) {
    if (consMos >= 15) consScore = 94;
    else if (consMos >= 0) consScore = 76;
    else if (consMos >= -15) consScore = 56;
    else if (consMos >= -35) consScore = 36;
    else consScore = 14;
  }

  const makeValComp = (
    key: string,
    title: string,
    weightPct: number,
    score: number | null,
    rawMetricDisplay: string,
    rationale: string,
  ): ScoreComponentDetail => ({
    key,
    pillar: 'VALUATION_ATTRACTIVENESS',
    title,
    weightWithinPillarPct: weightPct,
    rawMetricDisplay,
    score,
    weightedContribution: score === null ? 0 : roundTo((score * weightPct) / 100, 2),
    dataStatus: score === null ? 'MISSING' : priceStale ? 'OUTDATED' : 'VERIFIED',
    sourceRef: valuationCalc.marketDataSource ?? benchmarks.statementSource,
    sourceDate: priceDate ?? benchmarks.reportingPeriodEnd,
    rationale:
      score === null
        ? 'Verified market price or intrinsic valuation inputs are unavailable; contributes 0 points.'
        : rationale,
    evidenceItems: [],
  });

  const components: ScoreComponentDetail[] = [
    makeValComp(
      'va_margin_of_safety',
      'Margin of Safety',
      30,
      mosScore,
      baseMos !== null ? `${baseMos > 0 ? '+' : ''}${baseMos.toFixed(1)}% (${base.primaryVerdict})` : 'Unavailable',
      `Scores Base-case Margin of Safety (${baseMos !== null ? `${baseMos.toFixed(1)}%` : 'Unavailable'}) against target long-term discount buffer.`,
    ),
    makeValComp(
      'va_intrinsic_value',
      'Intrinsic Value',
      20,
      ivScore,
      blendedFairValue !== null && currentPrice !== null
        ? `Blend ₹${roundTo(blendedFairValue, 0).toLocaleString('en-IN')} vs ₹${currentPrice.toLocaleString('en-IN')} (${blendedUpsidePct! > 0 ? '+' : ''}${blendedUpsidePct}%)`
        : 'Unavailable',
      `Blends deterministic DCF (₹${dcfVal ?? '—'}) and Owner Earnings (₹${oeVal ?? '—'}) fair value against current market price.`,
    ),
    makeValComp(
      'va_fcf_yield',
      'Free Cash Flow Yield',
      15,
      fcfYieldScore,
      fcfYield !== null ? `${fcfYield.toFixed(2)}%` : 'Unavailable',
      `Evaluates latest reported Free Cash Flow relative to current market capitalization (${fcfYield ?? '—'}%).`,
    ),
    makeValComp(
      'va_historical_valuation',
      'Historical Valuation',
      15,
      histValScore,
      normPe !== null ? `${normPe.toFixed(1)}x (5Y Norm. / Trailing P/E)` : 'Unavailable',
      `Assesses valuation multiple reasonableness against 5Y normalized earnings and trailing P/E without fabricating historical prices.`,
    ),
    makeValComp(
      'va_conservative_assumptions',
      'Conservative Valuation Assumptions',
      20,
      consScore,
      consMos !== null
        ? `Conservative ₹${conservative.primaryIntrinsicValuePerShareInr?.toLocaleString('en-IN') ?? '—'} (${consMos > 0 ? '+' : ''}${consMos.toFixed(1)}% MoS)`
        : 'Unavailable',
      `Stress-tests whether downside Conservative scenario (13% WACC, conservative growth) still provides valuation protection.`,
    ),
  ];

  const pillar = buildPillarSummary(
    'VALUATION_ATTRACTIVENESS',
    'Valuation Attractiveness',
    overallWeightPct,
    components,
    'Evaluates Margin of Safety, DCF/Owner Earnings intrinsic upside, FCF yield, normalized historical multiples, and conservative downside cushion.',
  );

  return {
    pillar,
    valuationContext: {
      primaryMethodology: valuationCalc.primaryMethodology,
      baseIntrinsicValuePerShareInr: base.primaryIntrinsicValuePerShareInr,
      conservativeIntrinsicValuePerShareInr: conservative.primaryIntrinsicValuePerShareInr,
      optimisticIntrinsicValuePerShareInr: optimistic.primaryIntrinsicValuePerShareInr,
      currentPriceInr: valuationCalc.currentPriceInr,
      priceDataTier: valuationCalc.priceDataTier,
      marketDataSource: valuationCalc.marketDataSource,
      marketDataUpdatedAt: valuationCalc.marketDataUpdatedAt,
      baseMarginOfSafetyPct: base.primaryMarginOfSafetyPct,
      conservativeMarginOfSafetyPct: conservative.primaryMarginOfSafetyPct,
      verdict: base.primaryVerdict,
      currentFcfYieldPct: fcfYield,
      impliedPe5YNormalized: hist5Y?.impliedPeAtCurrentPrice ?? null,
      trailingPe: valuationCalc.historicalComparison.currentTrailingPe,
    },
  };
}

function determineInvestmentRating(params: {
  compositeScore: number;
  overallDataCoveragePct: number;
  governanceRedFlagsCount: number;
  hasNegativeCashFlowPenalty: boolean;
}): { rating: InvestmentRating; ratingCappedReason: string | null } {
  const { compositeScore, overallDataCoveragePct, governanceRedFlagsCount, hasNegativeCashFlowPenalty } =
    params;

  let rating: InvestmentRating;
  if (compositeScore >= 80) rating = 'Strong';
  else if (compositeScore >= 65) rating = 'Good';
  else if (compositeScore >= 50) rating = 'Average';
  else if (compositeScore >= 35) rating = 'Weak';
  else rating = 'Avoid';

  let ratingCappedReason: string | null = null;

  if (overallDataCoveragePct < 50 && (rating === 'Strong' || rating === 'Good' || rating === 'Average')) {
    rating = 'Weak';
    ratingCappedReason = `Rating capped at Weak because verified data coverage is only ${overallDataCoveragePct.toFixed(0)}% (<50% threshold).`;
  } else if (overallDataCoveragePct < 70 && rating === 'Strong') {
    rating = 'Good';
    ratingCappedReason = `Rating capped at Good because verified data coverage is ${overallDataCoveragePct.toFixed(0)}% (<70% required for Strong).`;
  }

  if (governanceRedFlagsCount >= 1 && hasNegativeCashFlowPenalty && (rating === 'Strong' || rating === 'Good')) {
    rating = 'Average';
    ratingCappedReason =
      'Rating capped at Average due to concurrent governance red flags and negative/unreliable cash flows.';
  } else if (governanceRedFlagsCount >= 2 && rating === 'Strong') {
    rating = 'Good';
    ratingCappedReason = 'Rating capped below Strong due to multiple corporate governance red flags.';
  }

  return { rating, ratingCappedReason };
}

export function computeIntegratedInvestmentScore(params: {
  dossier: CompanyResearchDossierResponse;
  analysis: CompanyFinancialAnalysisResponse;
  benchmarks: ReportedValuationBenchmarks;
  fcfAnalysis: FreeCashFlowAnalysisSummary;
  valuationCalc: ValuationCalculationResult;
  weights?: ScoringWeightsConfig;
  referenceNow?: Date;
}): InvestmentScoreEvaluation {
  const referenceNow = params.referenceNow ?? new Date();
  const weightCheck = validateScoringWeightsConfig(params.weights ?? DEFAULT_SCORING_WEIGHTS);
  const weights = weightCheck.weights;

  const businessQuality = evaluateBusinessQualityPillar(
    params.dossier,
    params.analysis,
    weights.businessQualityPct,
    referenceNow,
  );
  const { pillar: financialStrength, capitalAllocationSubScore, balanceSheetSubScore } =
    evaluateFinancialStrengthPillar(
      params.analysis,
      params.dossier,
      params.fcfAnalysis,
      weights.financialStrengthPct,
      referenceNow,
    );
  const { pillar: valuationAttractiveness, valuationContext } =
    evaluateValuationAttractivenessPillar(
      params.benchmarks,
      params.valuationCalc,
      weights.valuationAttractivenessPct,
      referenceNow,
    );

  const govComponent = businessQuality.components.find(
    (c) => c.key === 'bq_corporate_governance',
  );
  const governanceSubScore = govComponent?.score ?? 0;

  const overallDataCoveragePct = roundTo(
    (businessQuality.availableWeightPct * weights.businessQualityPct +
      financialStrength.availableWeightPct * weights.financialStrengthPct +
      valuationAttractiveness.availableWeightPct * weights.valuationAttractivenessPct) /
      100,
    1,
  );

  const penalties: ScoringPenaltyItem[] = [];
  const dataQualityFlags: DataQualityFlag[] = [];

  // Governance penalties
  const latestSh: ShareholdingQuarterRecord | null =
    params.analysis.shareholdingPatterns[params.analysis.shareholdingPatterns.length - 1] ?? null;
  const pledgePct = latestSh?.promoterPledgedPct ?? null;
  if (pledgePct !== null && pledgePct > 20) {
    penalties.push({
      code: 'PEN_HIGH_PLEDGE',
      category: 'GOVERNANCE',
      severity: 'HIGH',
      title: `Elevated Promoter Share Pledge (${pledgePct.toFixed(1)}%)`,
      pointsDeducted: 10,
      rationale:
        'Promoter pledges above 20% expose minority shareholders to forced margin-call selling and governance stress.',
    });
  } else if (pledgePct !== null && pledgePct > 10) {
    penalties.push({
      code: 'PEN_MOD_PLEDGE',
      category: 'GOVERNANCE',
      severity: 'MODERATE',
      title: `Promoter Share Pledge (${pledgePct.toFixed(1)}%)`,
      pointsDeducted: 5,
      rationale: 'Double-digit promoter pledging warrants ongoing quarterly encumbrance monitoring.',
    });
  }

  const redFlagCriteria = params.dossier.criteria.filter((c) => c.hasRedFlag || c.rating === 'RED_FLAG');
  if (redFlagCriteria.length > 0) {
    const pts = Math.min(14, redFlagCriteria.length * 7);
    penalties.push({
      code: 'PEN_GOV_RED_FLAGS',
      category: 'GOVERNANCE',
      severity: 'HIGH',
      title: `${redFlagCriteria.length} Corporate Governance Red Flag(s)`,
      pointsDeducted: pts,
      rationale: `Active governance flags in: ${redFlagCriteria.map((c) => c.shortTitle).join(', ')}.`,
    });
  }

  // Financial-risk penalties
  const latestStmtForDe =
    params.analysis.ttmStatement ??
    params.analysis.annualStatements[params.analysis.annualStatements.length - 1] ??
    null;
  const de = latestStmtForDe?.debtToEquity ?? null;
  if (de !== null && de > 1.0) {
    penalties.push({
      code: 'PEN_HIGH_LEVERAGE',
      category: 'FINANCIAL_RISK',
      severity: 'HIGH',
      title: `High Balance-Sheet Leverage (D/E ${de.toFixed(2)}x)`,
      pointsDeducted: 6,
      rationale: 'Debt-to-equity exceeds 1.0x, heightening refinancing and interest-coverage risk.',
    });
  } else if (de !== null && de > 0.6) {
    penalties.push({
      code: 'PEN_MOD_LEVERAGE',
      category: 'FINANCIAL_RISK',
      severity: 'MODERATE',
      title: `Moderate Leverage (D/E ${de.toFixed(2)}x)`,
      pointsDeducted: 3,
      rationale: 'Leverage above 0.6x reduces financial flexibility during industry downcycles.',
    });
  }

  const hasNegativeCashFlowPenalty =
    (params.fcfAnalysis.latestFcfCr !== null && params.fcfAnalysis.latestFcfCr < 0) ||
    params.fcfAnalysis.negativeFcfYears >= 2;
  if (hasNegativeCashFlowPenalty) {
    penalties.push({
      code: 'PEN_NEGATIVE_CASHFLOW',
      category: 'FINANCIAL_RISK',
      severity: 'HIGH',
      title: `Weak / Negative Free Cash Flow (${params.fcfAnalysis.negativeFcfYears}/${params.fcfAnalysis.yearsAvailable} neg. yrs)`,
      pointsDeducted: 6,
      rationale:
        'Recurring negative Free Cash Flow or negative latest annual FCF signals capital intensity or working-capital cash absorption.',
    });
  }

  const marginRiskFlag = params.analysis.diagnostics.find(
    (f: FinancialDiagnosticFlag) =>
      (f.category === 'DEBT_MARGINS' || f.category === 'DILUTION_PLEDGE') &&
      f.severity === 'RISK',
  );
  if (marginRiskFlag) {
    penalties.push({
      code: 'PEN_MARGIN_OR_DILUTION',
      category: 'FINANCIAL_RISK',
      severity: 'MODERATE',
      title: marginRiskFlag.title,
      pointsDeducted: 4,
      rationale: marginRiskFlag.summary,
    });
  }

  // Data coverage & freshness flags/penalties
  let hasInsufficientOrOutdatedData = false;
  if (overallDataCoveragePct < 60) {
    hasInsufficientOrOutdatedData = true;
    penalties.push({
      code: 'PEN_INSUFFICIENT_DATA',
      category: 'DATA_QUALITY',
      severity: 'HIGH',
      title: `Insufficient Verified Data (${overallDataCoveragePct.toFixed(0)}% coverage)`,
      pointsDeducted: 8,
      rationale:
        'Missing disclosures never receive default high scores; composite is penalized and rating is capped until filings are verified.',
    });
    dataQualityFlags.push({
      code: 'INSUFFICIENT_COVERAGE',
      severity: 'RISK',
      title: `Incomplete Verified Coverage (${overallDataCoveragePct.toFixed(1)}%)`,
      detail:
        'Multiple scoring inputs lack verified financial, qualitative, or market price disclosures. Missing metrics contribute 0 points.',
    });
  } else if (overallDataCoveragePct < 90) {
    hasInsufficientOrOutdatedData = true;
    dataQualityFlags.push({
      code: 'PARTIAL_COVERAGE',
      severity: 'WATCH',
      title: `Partial Verified Coverage (${overallDataCoveragePct.toFixed(1)}%)`,
      detail: 'Some sub-criteria lack full historical or market disclosures.',
    });
  }

  const priceStale =
    params.valuationCalc.currentPriceInr === null ||
    isIsoDateStale(params.valuationCalc.marketDataUpdatedAt, referenceNow, 180);
  const filingDate =
    params.benchmarks.reportingPeriodEnd ??
    params.analysis.annualStatements[params.analysis.annualStatements.length - 1]?.reportingPeriodEnd ??
    null;
  const filingStale = isIsoDateStale(filingDate, referenceNow, 365);

  if (priceStale || filingStale) {
    hasInsufficientOrOutdatedData = true;
    if (priceStale) {
      dataQualityFlags.push({
        code: 'MISSING_OR_STALE_PRICE',
        severity: params.valuationCalc.currentPriceInr === null ? 'RISK' : 'WATCH',
        title:
          params.valuationCalc.currentPriceInr === null
            ? 'Current Market Price Unavailable'
            : 'Market Price Timestamp Older Than 180 Days',
        detail:
          params.valuationCalc.currentPriceInr === null
            ? 'Valuation attractiveness metrics requiring a live or delayed price snapshot score 0 until linked.'
            : `Last price timestamp (${params.valuationCalc.marketDataUpdatedAt ?? 'unknown'}) exceeds 180-day freshness threshold.`,
      });
    }
    if (filingStale) {
      dataQualityFlags.push({
        code: 'OUTDATED_FILINGS',
        severity: 'WATCH',
        title: 'Financial Filings Exceed 365 Days or Missing Period End',
        detail: `Latest verified reporting period end (${filingDate ?? 'unavailable'}) should be refreshed with newer NSE/BSE filings.`,
      });
    }
  }

  const rawWeightedComposite = roundTo(
    businessQuality.weightedContribution +
      financialStrength.weightedContribution +
      valuationAttractiveness.weightedContribution,
    1,
  );
  const totalPenaltyPoints = roundTo(
    penalties.reduce((acc, p) => acc + p.pointsDeducted, 0),
    1,
  );
  const compositeScore = roundTo(clamp(rawWeightedComposite - totalPenaltyPoints, 0, 100), 1);

  const { rating, ratingCappedReason } = determineInvestmentRating({
    compositeScore,
    overallDataCoveragePct,
    governanceRedFlagsCount: redFlagCriteria.length,
    hasNegativeCashFlowPenalty,
  });

  // Synthesize Key Strengths, Weaknesses, and Investment Risks
  const allComponents = [
    ...businessQuality.components,
    ...financialStrength.components,
    ...valuationAttractiveness.components,
  ];

  const strengths: ScoreFindingBullet[] = allComponents
    .filter((c) => c.score !== null && c.score >= 78)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 5)
    .map((c) => ({
      category: 'STRENGTH',
      pillar: c.pillar,
      title: `${c.title} (${c.score}/100)`,
      evidence: `${c.rawMetricDisplay}. ${c.rationale}`,
    }));

  const weaknesses: ScoreFindingBullet[] = allComponents
    .filter((c) => c.score === null || c.score < 55)
    .sort((a, b) => (a.score ?? -1) - (b.score ?? -1))
    .slice(0, 5)
    .map((c) => ({
      category: 'WEAKNESS',
      pillar: c.pillar,
      title: c.score === null ? `${c.title} (Missing / Unavailable)` : `${c.title} (${c.score}/100)`,
      evidence: c.score === null ? c.rationale : `${c.rawMetricDisplay}. ${c.rationale}`,
    }));

  const investmentRisks: ScoreFindingBullet[] = [
    ...penalties.map((p) => ({
      category: 'RISK' as const,
      pillar: (p.category === 'GOVERNANCE' ? 'GOVERNANCE' : 'FINANCIAL_STRENGTH') as
        | ScorePillarKey
        | 'GOVERNANCE',
      title: `${p.title} (-${p.pointsDeducted} pts)`,
      evidence: p.rationale,
    })),
    ...params.dossier.keyRisks.slice(0, 2).map((r) => ({
      category: 'RISK' as const,
      pillar: 'BUSINESS_QUALITY' as const,
      title: r.title,
      evidence: r.detail,
    })),
  ].slice(0, 6);

  return {
    evaluatedAt: referenceNow.toISOString(),
    accountingBasis: params.analysis.activeBasis,
    weights,
    businessQuality,
    financialStrength,
    valuationAttractiveness,
    governanceSubScore,
    capitalAllocationSubScore,
    balanceSheetSubScore,
    rawWeightedComposite,
    totalPenaltyPoints,
    compositeScore,
    rating,
    ratingCappedReason,
    overallDataCoveragePct,
    hasInsufficientOrOutdatedData,
    penalties,
    dataQualityFlags,
    strengths,
    weaknesses,
    investmentRisks,
    valuationContext,
  };
}
