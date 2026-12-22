import type {
  CriterionDefinition,
  CriterionEvaluation,
  CriterionRating,
  EvidenceConfidenceLevel,
  EvidenceRecord,
  GovernancePenaltyItem,
  PillarScoreResult,
  QuantitativeSignal,
  ResearchCriterionKey,
  ResearchFindingItem,
  SaveCriterionInput,
} from '../types/companyResearch.ts';
import type {
  FinancialStatementRecord,
  ShareholdingQuarterRecord,
} from '../types/financialAnalysis.ts';
import { computeMultiYearSummaryMetrics } from './financialAnalysis.ts';

export const MINIMUM_PILLAR_COVERAGE_PCT = 60;

export const CRITERION_DEFINITIONS: ReadonlyArray<CriterionDefinition> = [
  {
    key: 'competitive_moat',
    order: 1,
    pillar: 'BUSINESS_QUALITY',
    weightPct: 20,
    title: 'Competitive Advantage & Economic Moat',
    shortTitle: 'Economic Moat',
    description:
      'Switching costs, network effects, cost leadership, proprietary IP, regulatory licenses, or distribution scale.',
    governanceSensitive: false,
  },
  {
    key: 'industry_position',
    order: 2,
    pillar: 'BUSINESS_QUALITY',
    weightPct: 15,
    title: 'Industry Position & Market Share',
    shortTitle: 'Market Share',
    description:
      'Relative rank in core Indian/global segments, market-share trajectory, and bargaining leverage over suppliers.',
    governanceSensitive: false,
  },
  {
    key: 'pricing_power',
    order: 3,
    pillar: 'BUSINESS_QUALITY',
    weightPct: 15,
    title: 'Pricing Power & Customer Loyalty',
    shortTitle: 'Pricing Power',
    description:
      'Ability to pass through input inflation, gross/EBITDA margin stability, and client retention / repeat revenue.',
    governanceSensitive: false,
  },
  {
    key: 'revenue_scalability',
    order: 4,
    pillar: 'BUSINESS_QUALITY',
    weightPct: 15,
    title: 'Revenue Consistency & Business Scalability',
    shortTitle: 'Revenue Scalability',
    description:
      'Multi-year top-line consistency, operating leverage, working-capital discipline, and absence of extreme cyclicality.',
    governanceSensitive: false,
  },
  {
    key: 'capital_allocation',
    order: 5,
    pillar: 'BUSINESS_QUALITY',
    weightPct: 15,
    title: 'Capital Allocation & Reinvestment Efficiency',
    shortTitle: 'Capital Allocation',
    description:
      'Incremental ROCE/ROE, free cash flow conversion, organic vs. M&A track record, and shareholder payout discipline.',
    governanceSensitive: false,
  },
  {
    key: 'promoter_holding_pledging',
    order: 6,
    pillar: 'MANAGEMENT_GOVERNANCE',
    weightPct: 25,
    title: 'Promoter Holding & Pledging',
    shortTitle: 'Promoter & Pledge',
    description:
      'Skin-in-the-game promoter ownership stability, share pledge encumbrances, and creeping dilution or OTS sales.',
    governanceSensitive: true,
  },
  {
    key: 'management_credibility',
    order: 7,
    pillar: 'MANAGEMENT_GOVERNANCE',
    weightPct: 25,
    title: 'Management Credibility & Governance',
    shortTitle: 'Management Credibility',
    description:
      'Alignment between guidance and execution, board independence, succession planning, and minority shareholder treatment.',
    governanceSensitive: true,
  },
  {
    key: 'related_party_transactions',
    order: 8,
    pillar: 'MANAGEMENT_GOVERNANCE',
    weightPct: 20,
    title: 'Related-Party Transactions (RPTs)',
    shortTitle: 'Related-Party Txns',
    description:
      'Magnitude and arm’s-length fairness of promoter entity leases, royalties, inter-corporate loans, and guarantees.',
    governanceSensitive: true,
  },
  {
    key: 'auditor_integrity',
    order: 9,
    pillar: 'MANAGEMENT_GOVERNANCE',
    weightPct: 15,
    title: 'Auditor Qualifications & Resignations',
    shortTitle: 'Auditor Integrity',
    description:
      'Statutory auditor pedigree, Emphasis of Matter paragraphs, qualifications, CARO remarks, and mid-term resignations.',
    governanceSensitive: true,
  },
  {
    key: 'governance_controversies',
    order: 10,
    pillar: 'MANAGEMENT_GOVERNANCE',
    weightPct: 15,
    title: 'Corporate Governance Controversies',
    shortTitle: 'Controversies',
    description:
      'SEBI/RBI/tax enforcement orders, whistleblower filings, forensic flags, or litigation involving key managerial personnel.',
    governanceSensitive: true,
  },
  {
    key: 'subsidiary_risks',
    order: 11,
    pillar: 'BUSINESS_QUALITY',
    weightPct: 10,
    title: 'Subsidiary Performance & Business Risks',
    shortTitle: 'Subsidiary Risks',
    description:
      'Loss-making JVs/subsidiaries, standalone vs. consolidated divergence, off-balance-sheet contingencies, and execution risks.',
    governanceSensitive: true,
  },
  {
    key: 'industry_disruption',
    order: 12,
    pillar: 'BUSINESS_QUALITY',
    weightPct: 10,
    title: 'Industry Disruption & Competitive Threats',
    shortTitle: 'Disruption Threats',
    description:
      'Technology obsolescence, regulatory shifts, new well-capitalized entrants, and long-term structural headwinds.',
    governanceSensitive: false,
  },
];

export const RATING_SCORE_MAP: Record<CriterionRating, number | null> = {
  STRONG: 90,
  ADEQUATE: 74,
  MIXED: 54,
  WEAK: 32,
  RED_FLAG: 10,
  UNAVAILABLE: null,
};

export function sanitizeEvidenceUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isValidCriterionKey(raw: unknown): raw is ResearchCriterionKey {
  return CRITERION_DEFINITIONS.some((c) => c.key === raw);
}

export function isValidCriterionRating(raw: unknown): raw is CriterionRating {
  return (
    raw === 'STRONG' ||
    raw === 'ADEQUATE' ||
    raw === 'MIXED' ||
    raw === 'WEAK' ||
    raw === 'RED_FLAG' ||
    raw === 'UNAVAILABLE'
  );
}

export function isValidConfidenceLevel(raw: unknown): raw is EvidenceConfidenceLevel {
  return raw === 'HIGH' || raw === 'MEDIUM' || raw === 'LOW';
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, round2(value)));
}

function deriveOverallConfidence(
  evidence: EvidenceRecord[],
  rating: CriterionRating,
): EvidenceConfidenceLevel | 'UNAVAILABLE' {
  if (rating === 'UNAVAILABLE' && evidence.length === 0) {
    return 'UNAVAILABLE';
  }
  if (evidence.length === 0) {
    return 'LOW';
  }
  if (evidence.some((e) => e.confidenceLevel === 'HIGH')) return 'HIGH';
  if (evidence.some((e) => e.confidenceLevel === 'MEDIUM')) return 'MEDIUM';
  return 'LOW';
}

function derivePillarConfidence(
  criteria: CriterionEvaluation[],
  status: 'SCORED' | 'INSUFFICIENT_EVIDENCE',
): EvidenceConfidenceLevel | 'UNAVAILABLE' {
  if (status === 'INSUFFICIENT_EVIDENCE') {
    return 'UNAVAILABLE';
  }
  const scored = criteria.filter((c) => c.rawScore !== null);
  if (scored.length === 0) return 'UNAVAILABLE';
  const highCount = scored.filter((c) => c.confidenceLevel === 'HIGH').length;
  const lowCount = scored.filter(
    (c) => c.confidenceLevel === 'LOW' || c.confidenceLevel === 'UNAVAILABLE',
  ).length;
  if (highCount >= Math.ceil(scored.length * 0.6) && lowCount === 0) return 'HIGH';
  if (lowCount > Math.floor(scored.length * 0.5)) return 'LOW';
  return 'MEDIUM';
}

export function deriveQuantitativeSignalsByCriterion(
  annualStatements: FinancialStatementRecord[],
  shareholdingPatterns: ShareholdingQuarterRecord[],
): Map<ResearchCriterionKey, QuantitativeSignal[]> {
  const map = new Map<ResearchCriterionKey, QuantitativeSignal[]>();
  const summary = computeMultiYearSummaryMetrics(annualStatements);
  const latestAnnual =
    annualStatements.length > 0 ? annualStatements[annualStatements.length - 1] : null;
  const latestPeriod = latestAnnual?.periodLabel ?? null;

  // Pricing power signals (EBITDA margin level & volatility)
  const margins = annualStatements
    .map((s) => s.ebitdaMarginPct)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const pricingSignals: QuantitativeSignal[] = [];
  if (margins.length >= 2) {
    const minM = Math.min(...margins);
    const maxM = Math.max(...margins);
    const spread = round2(maxM - minM);
    pricingSignals.push({
      label: `EBITDA Margin Range (${margins.length}Y)`,
      value: `${minM.toFixed(1)}% – ${maxM.toFixed(1)}% (Δ ${spread.toFixed(1)}pp)`,
      tone: spread <= 5 ? 'POSITIVE' : spread <= 10 ? 'NEUTRAL' : 'WATCH',
      sourcePeriod: latestPeriod,
    });
  } else {
    pricingSignals.push({
      label: 'Multi-Year Margin Stability',
      value: 'Unavailable (<2 annual periods)',
      tone: 'UNAVAILABLE',
      sourcePeriod: latestPeriod,
    });
  }
  map.set('pricing_power', pricingSignals);

  // Revenue consistency & scalability
  const revGrowths = annualStatements
    .map((s) => s.revenueYoYPct)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const negativeRevYears = revGrowths.filter((g) => g < 0).length;
  const revSignals: QuantitativeSignal[] = [
    {
      label: '5Y / 10Y Revenue CAGR',
      value:
        summary.revenueCagr5YrPct !== null || summary.revenueCagr10YrPct !== null
          ? `${summary.revenueCagr5YrPct !== null ? `${summary.revenueCagr5YrPct.toFixed(1)}%` : '—'} / ${summary.revenueCagr10YrPct !== null ? `${summary.revenueCagr10YrPct.toFixed(1)}%` : '—'}`
          : 'Unavailable',
      tone:
        summary.revenueCagr5YrPct === null
          ? 'UNAVAILABLE'
          : summary.revenueCagr5YrPct >= 10
            ? 'POSITIVE'
            : 'NEUTRAL',
      sourcePeriod: latestPeriod,
    },
    {
      label: 'Top-Line Contraction Years',
      value:
        revGrowths.length > 0
          ? `${negativeRevYears} of ${revGrowths.length} FYs`
          : 'Unavailable',
      tone:
        revGrowths.length === 0
          ? 'UNAVAILABLE'
          : negativeRevYears === 0
            ? 'POSITIVE'
            : negativeRevYears === 1
              ? 'WATCH'
              : 'RISK',
      sourcePeriod: latestPeriod,
    },
  ];
  map.set('revenue_scalability', revSignals);

  // Capital allocation & reinvestment efficiency
  const capAllocSignals: QuantitativeSignal[] = [
    {
      label: 'Multi-Year Avg ROCE / ROE',
      value:
        summary.averageRocePct !== null || summary.averageRoePct !== null
          ? `${summary.averageRocePct !== null ? `${summary.averageRocePct.toFixed(1)}%` : '—'} / ${summary.averageRoePct !== null ? `${summary.averageRoePct.toFixed(1)}%` : '—'}`
          : 'Unavailable',
      tone:
        summary.averageRocePct === null
          ? 'UNAVAILABLE'
          : summary.averageRocePct >= 20
            ? 'POSITIVE'
            : summary.averageRocePct >= 14
              ? 'NEUTRAL'
              : 'WATCH',
      sourcePeriod: latestPeriod,
    },
    {
      label: 'Cumulative CFO / PAT',
      value:
        summary.cumulativeCfoToPat !== null
          ? `${summary.cumulativeCfoToPat.toFixed(2)}x`
          : 'Unavailable',
      tone:
        summary.cumulativeCfoToPat === null
          ? 'UNAVAILABLE'
          : summary.cumulativeCfoToPat >= 0.85
            ? 'POSITIVE'
            : summary.cumulativeCfoToPat >= 0.65
              ? 'WATCH'
              : 'RISK',
      sourcePeriod: latestPeriod,
    },
  ];
  map.set('capital_allocation', capAllocSignals);

  // Promoter holding & pledging
  const sortedSh = [...shareholdingPatterns].sort((a, b) =>
    a.quarterEndDate.localeCompare(b.quarterEndDate),
  );
  const latestSh = sortedSh.length > 0 ? sortedSh[sortedSh.length - 1] : null;
  const earliestSh = sortedSh.length > 1 ? sortedSh[0] : null;
  const shSignals: QuantitativeSignal[] = [
    {
      label: 'Promoter Stake',
      value:
        latestSh && latestSh.promoterPct !== null
          ? `${latestSh.promoterPct.toFixed(2)}%`
          : 'Unavailable',
      tone:
        !latestSh || latestSh.promoterPct === null
          ? 'UNAVAILABLE'
          : latestSh.promoterPct >= 50
            ? 'POSITIVE'
            : latestSh.promoterPct >= 25
              ? 'NEUTRAL'
              : 'WATCH',
      sourcePeriod: latestSh?.quarterLabel ?? null,
    },
    {
      label: 'Promoter Pledged',
      value:
        latestSh && latestSh.promoterPledgedPct !== null
          ? `${latestSh.promoterPledgedPct.toFixed(2)}%`
          : 'Unavailable',
      tone:
        !latestSh || latestSh.promoterPledgedPct === null
          ? 'UNAVAILABLE'
          : latestSh.promoterPledgedPct === 0
            ? 'POSITIVE'
            : latestSh.promoterPledgedPct < 10
              ? 'WATCH'
              : 'RISK',
      sourcePeriod: latestSh?.quarterLabel ?? null,
    },
  ];
  if (
    latestSh?.promoterPct !== null &&
    latestSh?.promoterPct !== undefined &&
    earliestSh?.promoterPct !== null &&
    earliestSh?.promoterPct !== undefined
  ) {
    const delta = round2(latestSh.promoterPct - earliestSh.promoterPct);
    shSignals.push({
      label: 'Promoter Stake Shift',
      value: `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}pp (${earliestSh.quarterLabel} → ${latestSh.quarterLabel})`,
      tone: delta <= -3 ? 'RISK' : delta < 0 ? 'WATCH' : 'POSITIVE',
      sourcePeriod: latestSh.quarterLabel,
    });
  }
  map.set('promoter_holding_pledging', shSignals);

  return map;
}

export interface CriterionEvaluationInput {
  key: ResearchCriterionKey;
  rating: CriterionRating;
  analystNote: string | null;
  evidence: EvidenceRecord[];
}

export interface ComputedQualityResult {
  businessQuality: PillarScoreResult;
  managementQuality: PillarScoreResult;
  penaltiesApplied: GovernancePenaltyItem[];
  criteria: CriterionEvaluation[];
}

export function computeBusinessAndManagementScores(
  inputsByKey: Map<ResearchCriterionKey, CriterionEvaluationInput>,
  annualStatements: FinancialStatementRecord[],
  shareholdingPatterns: ShareholdingQuarterRecord[],
): ComputedQualityResult {
  const quantSignalsMap = deriveQuantitativeSignalsByCriterion(
    annualStatements,
    shareholdingPatterns,
  );

  const sortedSh = [...shareholdingPatterns].sort((a, b) =>
    a.quarterEndDate.localeCompare(b.quarterEndDate),
  );
  const latestSh = sortedSh.length > 0 ? sortedSh[sortedSh.length - 1] : null;

  const criteria: CriterionEvaluation[] = CRITERION_DEFINITIONS.map((def) => {
    const input = inputsByKey.get(def.key);
    const evidence = input?.evidence ?? [];
    const analystNote = input?.analystNote ?? null;
    const quantSignals = quantSignalsMap.get(def.key) ?? [];

    const rating: CriterionRating = input?.rating ?? 'UNAVAILABLE';
    const rawScore = RATING_SCORE_MAP[rating];
    const hasRedFlag =
      rating === 'RED_FLAG' || evidence.some((e) => e.isGovernanceRedFlag);

    return {
      key: def.key,
      order: def.order,
      pillar: def.pillar,
      weightPct: def.weightPct,
      title: def.title,
      shortTitle: def.shortTitle,
      description: def.description,
      rating,
      rawScore,
      confidenceLevel: deriveOverallConfidence(evidence, rating),
      analystNote,
      evidence,
      quantitativeSignals: quantSignals,
      hasRedFlag,
    };
  });

  // Compute transparent governance penalties
  const penaltiesApplied: GovernancePenaltyItem[] = [];

  const promoterCriterion = criteria.find((c) => c.key === 'promoter_holding_pledging');
  const promoterPledgedPct = latestSh?.promoterPledgedPct ?? null;
  if (promoterPledgedPct !== null) {
    if (promoterPledgedPct >= 25) {
      penaltiesApplied.push({
        code: 'HIGH_PROMOTER_PLEDGE',
        criterionKey: 'promoter_holding_pledging',
        label: `High Promoter Share Pledging (${promoterPledgedPct.toFixed(1)}%)`,
        pointsDeducted: 18,
        basis: `SEBI Reg 31 filing (${latestSh?.quarterLabel ?? 'Latest'}) reports >= 25% promoter shares encumbered.`,
        sourceDate: latestSh?.quarterEndDate ?? null,
      });
    } else if (promoterPledgedPct >= 10) {
      penaltiesApplied.push({
        code: 'ELEVATED_PROMOTER_PLEDGE',
        criterionKey: 'promoter_holding_pledging',
        label: `Elevated Promoter Pledging (${promoterPledgedPct.toFixed(1)}%)`,
        pointsDeducted: 10,
        basis: `SEBI Reg 31 filing (${latestSh?.quarterLabel ?? 'Latest'}) reports 10%–24.9% promoter shares pledged.`,
        sourceDate: latestSh?.quarterEndDate ?? null,
      });
    } else if (promoterPledgedPct > 0) {
      penaltiesApplied.push({
        code: 'MINOR_PROMOTER_PLEDGE',
        criterionKey: 'promoter_holding_pledging',
        label: `Minor Promoter Share Pledge (${promoterPledgedPct.toFixed(1)}%)`,
        pointsDeducted: 4,
        basis: `SEBI Reg 31 filing (${latestSh?.quarterLabel ?? 'Latest'}) reports non-zero promoter pledging.`,
        sourceDate: latestSh?.quarterEndDate ?? null,
      });
    }
  } else if (promoterCriterion?.rating === 'RED_FLAG') {
    penaltiesApplied.push({
      code: 'PROMOTER_GOVERNANCE_FLAG',
      criterionKey: 'promoter_holding_pledging',
      label: 'Promoter Alignment / Pledge Red Flag',
      pointsDeducted: 15,
      basis: 'Qualitative evidence flagged severe promoter pledge or dilution risk.',
      sourceDate: promoterCriterion.evidence[0]?.sourceDate ?? null,
    });
  }

  const rptCriterion = criteria.find((c) => c.key === 'related_party_transactions');
  if (rptCriterion?.rating === 'RED_FLAG') {
    penaltiesApplied.push({
      code: 'MATERIAL_RPT_CONCERN',
      criterionKey: 'related_party_transactions',
      label: 'Unfavourable / Material Related-Party Transactions',
      pointsDeducted: 14,
      basis: 'Disclosed RPTs or promoter-entity transfers flagged as minority-adverse.',
      sourceDate: rptCriterion.evidence[0]?.sourceDate ?? null,
    });
  } else if (rptCriterion?.rating === 'WEAK') {
    penaltiesApplied.push({
      code: 'ELEVATED_RPT_EXPOSURE',
      criterionKey: 'related_party_transactions',
      label: 'Elevated Related-Party Exposure',
      pointsDeducted: 7,
      basis: 'Recurring promoter-group transactions warrant ongoing audit scrutiny.',
      sourceDate: rptCriterion.evidence[0]?.sourceDate ?? null,
    });
  }

  const auditorCriterion = criteria.find((c) => c.key === 'auditor_integrity');
  if (auditorCriterion?.rating === 'RED_FLAG') {
    penaltiesApplied.push({
      code: 'AUDITOR_QUALIFICATION_OR_EXIT',
      criterionKey: 'auditor_integrity',
      label: 'Auditor Qualification or Resignation Red Flag',
      pointsDeducted: 20,
      basis: 'Modified audit opinion, CARO adverse remark, or abrupt auditor exit logged.',
      sourceDate: auditorCriterion.evidence[0]?.sourceDate ?? null,
    });
  } else if (auditorCriterion?.rating === 'WEAK') {
    penaltiesApplied.push({
      code: 'AUDITOR_EOM_OR_ROTATION_WATCH',
      criterionKey: 'auditor_integrity',
      label: 'Audit Emphasis of Matter / Rotation Watch',
      pointsDeducted: 10,
      basis: 'Audit disclosures contain notable Emphasis of Matter items.',
      sourceDate: auditorCriterion.evidence[0]?.sourceDate ?? null,
    });
  }

  const controversyCriterion = criteria.find((c) => c.key === 'governance_controversies');
  if (controversyCriterion?.rating === 'RED_FLAG') {
    penaltiesApplied.push({
      code: 'GOVERNANCE_CONTROVERSY_PENALTY',
      criterionKey: 'governance_controversies',
      label: 'Unresolved Regulatory / Governance Controversy',
      pointsDeducted: 16,
      basis: 'Material regulatory order, enforcement inquiry, or governance dispute logged.',
      sourceDate: controversyCriterion.evidence[0]?.sourceDate ?? null,
    });
  } else if (controversyCriterion?.rating === 'WEAK') {
    penaltiesApplied.push({
      code: 'GOVERNANCE_DISPUTE_WATCH',
      criterionKey: 'governance_controversies',
      label: 'Historical Governance or Regulatory Watch',
      pointsDeducted: 8,
      basis: 'Prior regulatory notices or governance friction requires monitoring.',
      sourceDate: controversyCriterion.evidence[0]?.sourceDate ?? null,
    });
  }

  const credibilityCriterion = criteria.find((c) => c.key === 'management_credibility');
  if (credibilityCriterion?.rating === 'RED_FLAG') {
    penaltiesApplied.push({
      code: 'CREDIBILITY_BREACH_PENALTY',
      criterionKey: 'management_credibility',
      label: 'Management Credibility / Guidance Breach',
      pointsDeducted: 12,
      basis: 'Repeated capital misallocation or material divergence from stated disclosures.',
      sourceDate: credibilityCriterion.evidence[0]?.sourceDate ?? null,
    });
  } else if (credibilityCriterion?.rating === 'WEAK') {
    penaltiesApplied.push({
      code: 'CREDIBILITY_EXECUTION_WATCH',
      criterionKey: 'management_credibility',
      label: 'Execution & Guidance Consistency Watch',
      pointsDeducted: 5,
      basis: 'Mixed delivery against stated operational timelines or guidance.',
      sourceDate: credibilityCriterion.evidence[0]?.sourceDate ?? null,
    });
  }

  const buildPillarScore = (
    pillar: 'BUSINESS_QUALITY' | 'MANAGEMENT_GOVERNANCE',
    label: string,
    penaltyPoints: number,
  ): PillarScoreResult => {
    const pillarCriteria = criteria.filter((c) => c.pillar === pillar);
    const totalWeightPct = pillarCriteria.reduce((acc, c) => acc + c.weightPct, 0);
    const scored = pillarCriteria.filter((c) => c.rawScore !== null);
    const coveredWeightPct = scored.reduce((acc, c) => acc + c.weightPct, 0);

    if (coveredWeightPct < MINIMUM_PILLAR_COVERAGE_PCT || scored.length === 0) {
      return {
        pillar,
        label,
        score: null,
        rawWeightedScore: null,
        penaltyDeducted: penaltyPoints,
        status: 'INSUFFICIENT_EVIDENCE',
        coveredWeightPct,
        totalWeightPct,
        minimumCoverageRequiredPct: MINIMUM_PILLAR_COVERAGE_PCT,
        scoredCriteriaCount: scored.length,
        totalCriteriaCount: pillarCriteria.length,
        confidenceLevel: 'UNAVAILABLE',
        statusReason: `Only ${coveredWeightPct}% of ${totalWeightPct}% pillar weight has verified evidence (minimum ${MINIMUM_PILLAR_COVERAGE_PCT}% required). Score marked Unavailable rather than zero.`,
      };
    }

    const weightedSum = scored.reduce(
      (acc, c) => acc + (c.rawScore ?? 0) * c.weightPct,
      0,
    );
    const rawWeightedScore = round2(weightedSum / coveredWeightPct);
    const finalScore = clampScore(rawWeightedScore - penaltyPoints);
    const confidenceLevel = derivePillarConfidence(pillarCriteria, 'SCORED');

    return {
      pillar,
      label,
      score: finalScore,
      rawWeightedScore,
      penaltyDeducted: penaltyPoints,
      status: 'SCORED',
      coveredWeightPct,
      totalWeightPct,
      minimumCoverageRequiredPct: MINIMUM_PILLAR_COVERAGE_PCT,
      scoredCriteriaCount: scored.length,
      totalCriteriaCount: pillarCriteria.length,
      confidenceLevel,
      statusReason:
        penaltyPoints > 0
          ? `Weighted over ${coveredWeightPct}% covered criteria (${rawWeightedScore.toFixed(1)}) minus ${penaltyPoints} governance penalty points.`
          : `Weighted over ${coveredWeightPct}% of ${totalWeightPct}% criteria weight with zero governance penalties.`,
    };
  };

  const totalGovernancePenalty = penaltiesApplied.reduce(
    (sum, p) => sum + p.pointsDeducted,
    0,
  );

  const businessQuality = buildPillarScore(
    'BUSINESS_QUALITY',
    'Business Quality Score',
    0,
  );
  const managementQuality = buildPillarScore(
    'MANAGEMENT_GOVERNANCE',
    'Management Quality Score',
    totalGovernancePenalty,
  );

  return {
    businessQuality,
    managementQuality,
    penaltiesApplied,
    criteria,
  };
}

export function synthesizeFindingsFromCriteria(
  criteria: CriterionEvaluation[],
  penaltiesApplied: GovernancePenaltyItem[],
  manualNotes?: {
    strengths?: string[];
    weaknesses?: string[];
    growthDrivers?: string[];
    keyRisks?: string[];
  },
): {
  strengths: ResearchFindingItem[];
  weaknesses: ResearchFindingItem[];
  growthDrivers: ResearchFindingItem[];
  keyRisks: ResearchFindingItem[];
  governanceRedFlags: ResearchFindingItem[];
} {
  const strengths: ResearchFindingItem[] = [];
  const weaknesses: ResearchFindingItem[] = [];
  const growthDrivers: ResearchFindingItem[] = [];
  const keyRisks: ResearchFindingItem[] = [];
  const governanceRedFlags: ResearchFindingItem[] = [];

  for (const c of criteria) {
    const primaryEvidence = c.evidence[0] ?? null;
    if (c.rating === 'STRONG' && primaryEvidence) {
      strengths.push({
        id: `str-${c.key}`,
        category: 'STRENGTH',
        title: c.shortTitle,
        detail: primaryEvidence.factSummary,
        criterionKey: c.key,
        sourceName: primaryEvidence.sourceName,
        sourceDate: primaryEvidence.sourceDate,
        confidenceLevel: primaryEvidence.confidenceLevel,
        isVerifiedFact: primaryEvidence.isVerifiedFact,
      });
    }

    if ((c.rating === 'WEAK' || c.rating === 'MIXED' || c.rating === 'RED_FLAG') && primaryEvidence) {
      weaknesses.push({
        id: `wk-${c.key}`,
        category: 'WEAKNESS',
        title: `${c.shortTitle} (${c.rating.replace('_', ' ')})`,
        detail: primaryEvidence.factSummary,
        criterionKey: c.key,
        sourceName: primaryEvidence.sourceName,
        sourceDate: primaryEvidence.sourceDate,
        confidenceLevel: primaryEvidence.confidenceLevel,
        isVerifiedFact: primaryEvidence.isVerifiedFact,
      });
    }

    if (
      (c.key === 'revenue_scalability' || c.key === 'industry_position' || c.key === 'capital_allocation') &&
      (c.rating === 'STRONG' || c.rating === 'ADEQUATE') &&
      primaryEvidence
    ) {
      growthDrivers.push({
        id: `drv-${c.key}`,
        category: 'GROWTH_DRIVER',
        title: `${c.shortTitle} Tailwind`,
        detail: primaryEvidence.factSummary,
        criterionKey: c.key,
        sourceName: primaryEvidence.sourceName,
        sourceDate: primaryEvidence.sourceDate,
        confidenceLevel: primaryEvidence.confidenceLevel,
        isVerifiedFact: primaryEvidence.isVerifiedFact,
      });
    }

    if (
      (c.key === 'industry_disruption' || c.key === 'subsidiary_risks' || c.rating === 'WEAK' || c.rating === 'RED_FLAG') &&
      primaryEvidence
    ) {
      keyRisks.push({
        id: `rsk-${c.key}`,
        category: 'KEY_RISK',
        title: c.shortTitle,
        detail: primaryEvidence.factSummary,
        criterionKey: c.key,
        sourceName: primaryEvidence.sourceName,
        sourceDate: primaryEvidence.sourceDate,
        confidenceLevel: primaryEvidence.confidenceLevel,
        isVerifiedFact: primaryEvidence.isVerifiedFact,
      });
    }

    for (const ev of c.evidence) {
      if (ev.isGovernanceRedFlag || c.rating === 'RED_FLAG') {
        if (!governanceRedFlags.some((f) => f.detail === ev.factSummary)) {
          governanceRedFlags.push({
            id: `rf-${ev.id}`,
            category: 'GOVERNANCE_RED_FLAG',
            title: c.shortTitle,
            detail: ev.factSummary,
            criterionKey: c.key,
            sourceName: ev.sourceName,
            sourceDate: ev.sourceDate,
            confidenceLevel: ev.confidenceLevel,
            isVerifiedFact: ev.isVerifiedFact,
          });
        }
      }
    }
  }

  for (const penalty of penaltiesApplied) {
    if (!governanceRedFlags.some((r) => r.id === `pen-${penalty.code}`)) {
      governanceRedFlags.push({
        id: `pen-${penalty.code}`,
        category: 'GOVERNANCE_RED_FLAG',
        title: `${penalty.label} (-${penalty.pointsDeducted} pts)`,
        detail: penalty.basis,
        criterionKey: penalty.criterionKey,
        sourceName: 'Deterministic Governance Penalty Rule',
        sourceDate: penalty.sourceDate,
        confidenceLevel: 'HIGH',
        isVerifiedFact: true,
      });
    }
  }

  const appendManual = (
    items: string[] | undefined,
    target: ResearchFindingItem[],
    category: ResearchFindingItem['category'],
  ) => {
    if (!items) return;
    items.forEach((text, idx) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      target.push({
        id: `manual-${category}-${idx}`,
        category,
        title: 'Analyst Thesis Note',
        detail: cleaned,
        criterionKey: null,
        sourceName: 'Private Analyst Note',
        sourceDate: new Date().toISOString().slice(0, 10),
        confidenceLevel: 'MEDIUM',
        isVerifiedFact: false,
      });
    });
  };

  appendManual(manualNotes?.strengths, strengths, 'STRENGTH');
  appendManual(manualNotes?.weaknesses, weaknesses, 'WEAKNESS');
  appendManual(manualNotes?.growthDrivers, growthDrivers, 'GROWTH_DRIVER');
  appendManual(manualNotes?.keyRisks, keyRisks, 'KEY_RISK');

  return {
    strengths,
    weaknesses,
    growthDrivers,
    keyRisks,
    governanceRedFlags,
  };
}

export function validateSaveAssessmentPayload(raw: unknown): {
  criteria: SaveCriterionInput[];
  thesisNotes?: {
    strengths?: string[];
    weaknesses?: string[];
    growthDrivers?: string[];
    keyRisks?: string[];
  };
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Assessment payload must be a JSON object.');
  }

  const body = raw as Record<string, unknown>;
  if (!Array.isArray(body.criteria)) {
    throw new Error('Assessment payload must include a criteria array.');
  }
  if (body.criteria.length > CRITERION_DEFINITIONS.length) {
    throw new Error('Criteria array exceeds the 12 evaluation dimensions.');
  }

  const seenKeys = new Set<ResearchCriterionKey>();
  const validatedCriteria: SaveCriterionInput[] = [];

  for (const rawItem of body.criteria) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      throw new Error('Each criterion entry must be an object.');
    }
    const item = rawItem as Record<string, unknown>;
    if (!isValidCriterionKey(item.key)) {
      throw new Error(`Invalid research criterion key: ${String(item.key)}`);
    }
    if (seenKeys.has(item.key)) {
      throw new Error(`Duplicate criterion key in payload: ${item.key}`);
    }
    seenKeys.add(item.key);

    if (!isValidCriterionRating(item.rating)) {
      throw new Error(`Invalid rating for ${item.key}.`);
    }

    let analystNote: string | null = null;
    if (item.analystNote !== undefined && item.analystNote !== null) {
      if (typeof item.analystNote !== 'string') {
        throw new Error(`Analyst note for ${item.key} must be text.`);
      }
      const trimmedNote = item.analystNote.trim();
      if (trimmedNote.length > 1500) {
        throw new Error(`Analyst note for ${item.key} cannot exceed 1500 characters.`);
      }
      analystNote = trimmedNote.length > 0 ? trimmedNote : null;
    }

    const rawEvidence = Array.isArray(item.customEvidence) ? item.customEvidence : [];
    if (rawEvidence.length > 15) {
      throw new Error(`Too many evidence items attached to ${item.key}.`);
    }

    const validatedEvidence = rawEvidence.map((evRaw, idx) => {
      if (!evRaw || typeof evRaw !== 'object' || Array.isArray(evRaw)) {
        throw new Error(`Evidence item #${idx + 1} on ${item.key} must be an object.`);
      }
      const ev = evRaw as Record<string, unknown>;
      const factSummary = typeof ev.factSummary === 'string' ? ev.factSummary.trim() : '';
      if (factSummary.length < 10 || factSummary.length > 600) {
        throw new Error(
          `Evidence summary on ${item.key} must be between 10 and 600 characters.`,
        );
      }

      const sourceName = typeof ev.sourceName === 'string' ? ev.sourceName.trim() : '';
      if (sourceName.length < 3 || sourceName.length > 160) {
        throw new Error(
          `Evidence source reference on ${item.key} must be between 3 and 160 characters.`,
        );
      }

      const sourceDate = typeof ev.sourceDate === 'string' ? ev.sourceDate.trim() : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)) {
        throw new Error(`Evidence sourceDate on ${item.key} must use YYYY-MM-DD format.`);
      }

      let sourceUrl: string | null = null;
      if (ev.sourceUrl !== undefined && ev.sourceUrl !== null && ev.sourceUrl !== '') {
        sourceUrl = sanitizeEvidenceUrl(ev.sourceUrl);
        if (!sourceUrl) {
          throw new Error(
            `Evidence sourceUrl on ${item.key} must be a valid http:// or https:// URL.`,
          );
        }
      }

      if (!isValidConfidenceLevel(ev.confidenceLevel)) {
        throw new Error(`Evidence confidence level on ${item.key} must be HIGH, MEDIUM, or LOW.`);
      }

      return {
        id: typeof ev.id === 'string' && ev.id.trim() ? ev.id.trim() : undefined,
        factSummary,
        sourceName,
        sourceDate,
        sourceUrl,
        confidenceLevel: ev.confidenceLevel,
        isGovernanceRedFlag: Boolean(ev.isGovernanceRedFlag),
      };
    });

    validatedCriteria.push({
      key: item.key,
      rating: item.rating,
      analystNote,
      customEvidence: validatedEvidence,
    });
  }

  return {
    criteria: validatedCriteria,
  };
}
