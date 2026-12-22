import PDFDocument from 'pdfkit';
import type {
  AiReportSynthesisContent,
  GroundedCompanyContext,
  GroundedSourceCitation,
  ReportCompletenessStatus,
  ReportSectionContent,
  ResearchDataWarning,
  StructuredResearchReportDocument,
} from '../types/researchReport.ts';
import type { CompanyFinancialAnalysisResponse } from '../types/financialAnalysis.ts';
import type { CompanyResearchDossierResponse } from '../types/companyResearch.ts';
import type { CompanyValuationWorkspaceResponse } from '../types/valuation.ts';
import type { CompanyInvestmentScoringResponse } from '../types/investmentScoring.ts';
import type { CorporateAnnouncementRecord } from '../types/monitoring.ts';
import {
  formatExchangeIdentifier,
  formatInrCrores,
  formatInrPerShare,
  formatPercentage,
} from './formatters.ts';

export const REPORT_METHODOLOGY_NOTE =
  'Methodology: All financial ratios, multi-year CAGRs, DCF/Owner Earnings/Earnings-Based intrinsic values, Margins of Safety, and the 3-pillar Investment Scores are computed deterministically by backend financial formulas using stored NSE/BSE filings. Where Gemini is invoked, it provides qualitative interpretation strictly grounded on reported facts and calculated metrics without performing arithmetic or inventing market prices.';

export const REPORT_DISCLAIMER_TEXT =
  'Important Notice: This research report is generated strictly for analytical and educational research purposes. It does NOT constitute personalized investment advice, a buy/sell recommendation, or a guarantee of future returns. Market prices and exchange disclosures are shown as of their recorded timestamps; verify original NSE/BSE filings before making capital allocation decisions.';

export function sanitizeReportFilename(tickerOrName: string, reportId: string): string {
  const cleanTicker = tickerOrName
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'COMPANY';
  const cleanId = reportId.replace(/[^a-zA-Z0-9_-]+/g, '').slice(0, 12) || 'REPORT';
  return `INVESTOR360_${cleanTicker}_${cleanId}.pdf`;
}

function daysBetweenDates(dateStr: string | null | undefined, nowMs: number): number | null {
  if (!dateStr) return null;
  const parsed = Date.parse(dateStr);
  if (!Number.isFinite(parsed)) return null;
  return Math.floor((nowMs - parsed) / (1000 * 60 * 60 * 24));
}

export function extractLatestDataDate(params: {
  financialAnalysis: CompanyFinancialAnalysisResponse;
  qualityDossier: CompanyResearchDossierResponse;
  recentAnnouncements: CorporateAnnouncementRecord[];
}): string | null {
  const candidates: string[] = [];
  if (params.financialAnalysis.company.marketDataUpdatedAt) {
    candidates.push(params.financialAnalysis.company.marketDataUpdatedAt.slice(0, 10));
  }
  if (params.financialAnalysis.latestReportingPeriodEnd) {
    candidates.push(params.financialAnalysis.latestReportingPeriodEnd.slice(0, 10));
  }
  if (params.qualityDossier.latestFilingDate) {
    candidates.push(params.qualityDossier.latestFilingDate.slice(0, 10));
  }
  if (params.recentAnnouncements[0]?.publishedDate) {
    candidates.push(params.recentAnnouncements[0].publishedDate.slice(0, 10));
  }
  candidates.sort();
  return candidates[candidates.length - 1] ?? null;
}

export function detectDataGapsAndConflicts(
  params: {
    financialAnalysis: CompanyFinancialAnalysisResponse;
    qualityDossier: CompanyResearchDossierResponse;
    valuationWorkspace: CompanyValuationWorkspaceResponse;
    scoringWorkspace: CompanyInvestmentScoringResponse;
    recentAnnouncements: CorporateAnnouncementRecord[];
  },
  now: Date = new Date(),
): {
  warnings: ResearchDataWarning[];
  completenessStatus: ReportCompletenessStatus;
} {
  const warnings: ResearchDataWarning[] = [];
  const nowMs = now.getTime();
  const { financialAnalysis, qualityDossier, valuationWorkspace, scoringWorkspace, recentAnnouncements } =
    params;
  const comp = financialAnalysis.company;

  // 1. Missing financial years (<10Y)
  const annualCount = financialAnalysis.annualStatements.length;
  if (annualCount === 0) {
    warnings.push({
      code: 'MISSING_ANNUAL_STATEMENTS',
      kind: 'MISSING',
      severity: 'CRITICAL',
      title: 'No annual financial statements stored',
      detail: `Zero annual ${financialAnalysis.activeBasis} statements available for ${comp.companyName}. Financial trend analysis and valuation benchmarks are unavailable.`,
    });
  } else if (annualCount < 10) {
    warnings.push({
      code: 'PARTIAL_10Y_HISTORY',
      kind: 'MISSING',
      severity: 'INFO',
      title: `Partial multi-year statement history (${annualCount} of 10 years)`,
      detail: `${annualCount} annual periods stored; 10-year CAGRs are omitted or scoped strictly to available years without backfilling.`,
    });
  }

  // 2. Missing or non-live market price
  if (comp.lastPriceInr === null || comp.priceDataTier === 'UNAVAILABLE') {
    warnings.push({
      code: 'UNAVAILABLE_MARKET_PRICE',
      kind: 'MISSING',
      severity: 'WARNING',
      title: 'Verified market price unavailable',
      detail:
        'Current market share price is unavailable; Margin of Safety and market-multiple comparisons cannot be computed.',
    });
  } else {
    const priceAgeDays = daysBetweenDates(comp.marketDataUpdatedAt, nowMs);
    if (comp.priceDataTier !== 'LIVE' || (priceAgeDays !== null && priceAgeDays > 7)) {
      warnings.push({
        code: 'STALE_OR_HISTORICAL_PRICE',
        kind: 'STALE',
        severity: 'WARNING',
        title: `Market price tier is ${comp.priceDataTier}`,
        detail: `Recorded price (${formatInrPerShare(comp.lastPriceInr)}) is sourced as ${comp.priceDataTier}${comp.marketDataUpdatedAt ? ` (${comp.marketDataUpdatedAt.slice(0, 10)})` : ''}. Verify live NSE/BSE quote before trading decisions.`,
      });
    }
  }

  // 3. Stale financial statements (> 420 days old)
  const stmtAgeDays = daysBetweenDates(financialAnalysis.latestReportingPeriodEnd, nowMs);
  if (stmtAgeDays !== null && stmtAgeDays > 420) {
    warnings.push({
      code: 'STALE_FINANCIAL_STATEMENTS',
      kind: 'STALE',
      severity: 'WARNING',
      title: 'Financial statements older than 14 months',
      detail: `Latest reporting period end is ${financialAnalysis.latestReportingPeriodEnd}. Newer exchange results may exist.`,
    });
  }

  // 4. Insufficient qualitative evidence / unscored pillars
  if (
    qualityDossier.businessQuality.status === 'INSUFFICIENT_EVIDENCE' ||
    qualityDossier.managementQuality.status === 'INSUFFICIENT_EVIDENCE'
  ) {
    warnings.push({
      code: 'INSUFFICIENT_QUALITY_EVIDENCE',
      kind: 'MISSING',
      severity: 'WARNING',
      title: 'Incomplete qualitative management or business quality evidence',
      detail:
        'At least one qualitative assessment pillar has insufficient evidence coverage and is marked unavailable rather than guessed.',
    });
  }

  // 5. Missing corporate announcements
  if (recentAnnouncements.length === 0) {
    warnings.push({
      code: 'NO_MONITORED_ANNOUNCEMENTS',
      kind: 'MISSING',
      severity: 'INFO',
      title: 'No exchange announcements stored for this company',
      detail:
        'No NSE/BSE filings have been ingested in the monitoring feed for this company yet.',
    });
  }

  // 6. Conflicting signals: Unreliable/negative FCF vs positive earnings or High Quality + Overvalued / Red Flags
  if (valuationWorkspace.fcfAnalysis.isCashFlowUnreliable) {
    warnings.push({
      code: 'UNRELIABLE_FCF_CONFLICT',
      kind: 'CONFLICTING',
      severity: 'WARNING',
      title: 'Cash flow reliability warning',
      detail: `${valuationWorkspace.fcfAnalysis.negativeFcfYears} negative FCF years or weak CFO/PAT conversion detected (${formatPercentage(valuationWorkspace.fcfAnalysis.cumulativeFcfToPat5YPct)} 5Y FCF/PAT). Treat DCF terminal value with caution.`,
    });
  }

  if (
    qualityDossier.governanceRedFlags.length > 0 &&
    scoringWorkspace.evaluation.businessQuality.score >= 70
  ) {
    warnings.push({
      code: 'QUALITY_VS_GOVERNANCE_CONFLICT',
      kind: 'CONFLICTING',
      severity: 'WARNING',
      title: 'Strong business moat paired with governance red flags',
      detail: `${qualityDossier.governanceRedFlags.length} governance red flag(s) recorded despite strong underlying business metrics. Rating/score governance caps apply.`,
    });
  }

  const baseCalc = valuationWorkspace.calculation.scenarios.BASE;
  if (
    scoringWorkspace.evaluation.compositeScore >= 70 &&
    baseCalc.primaryVerdict === 'OVERVALUED'
  ) {
    warnings.push({
      code: 'FUNDAMENTAL_VS_VALUATION_CONFLICT',
      kind: 'CONFLICTING',
      severity: 'INFO',
      title: 'Quality vs valuation divergence',
      detail: `Composite score is ${scoringWorkspace.evaluation.compositeScore.toFixed(1)}/100 (${scoringWorkspace.evaluation.rating}), while Base Intrinsic Value implies ${baseCalc.primaryVerdict} (${formatPercentage(baseCalc.primaryMarginOfSafetyPct, { signed: true })} MoS).`,
    });
  }

  let completenessStatus: ReportCompletenessStatus = 'COMPLETE';
  if (annualCount === 0 || qualityDossier.businessQuality.score === null) {
    completenessStatus = 'LIMITED';
  } else if (
    annualCount < 5 ||
    comp.lastPriceInr === null ||
    recentAnnouncements.length === 0
  ) {
    completenessStatus = 'PARTIAL';
  }

  return { warnings, completenessStatus };
}

export function buildGroundedCitations(params: {
  financialAnalysis: CompanyFinancialAnalysisResponse;
  qualityDossier: CompanyResearchDossierResponse;
  recentAnnouncements: CorporateAnnouncementRecord[];
}): GroundedSourceCitation[] {
  const citations: GroundedSourceCitation[] = [];
  const { financialAnalysis, qualityDossier, recentAnnouncements } = params;

  if (financialAnalysis.company.marketDataSource) {
    citations.push({
      id: 'cit-market-price',
      domain: 'MARKET_PRICE',
      sourceName: financialAnalysis.company.marketDataSource,
      sourceDate: financialAnalysis.company.marketDataUpdatedAt?.slice(0, 10) ?? null,
      reference: `Price tier: ${financialAnalysis.company.priceDataTier}`,
    });
  }
  if (financialAnalysis.statementSource) {
    citations.push({
      id: 'cit-financials',
      domain: 'FINANCIAL_STATEMENTS',
      sourceName: financialAnalysis.statementSource,
      sourceDate: financialAnalysis.latestReportingPeriodEnd?.slice(0, 10) ?? null,
      reference: `${financialAnalysis.annualStatements.length} annual & ${financialAnalysis.quarterlyStatements.length} quarterly periods (${financialAnalysis.activeBasis})`,
    });
  }
  if (financialAnalysis.shareholdingSource) {
    citations.push({
      id: 'cit-shareholding',
      domain: 'SHAREHOLDING',
      sourceName: financialAnalysis.shareholdingSource,
      sourceDate: financialAnalysis.shareholdingUpdatedAt?.slice(0, 10) ?? null,
      reference: `${financialAnalysis.shareholdingPatterns.length} quarterly shareholding disclosures`,
    });
  }

  const seenEvSources = new Set<string>();
  for (const c of qualityDossier.criteria) {
    for (const ev of c.evidence) {
      const dedup = `${ev.sourceName}|${ev.sourceDate}`;
      if (seenEvSources.has(dedup)) continue;
      seenEvSources.add(dedup);
      citations.push({
        id: `cit-ev-${ev.id}`,
        domain: 'RESEARCH_EVIDENCE',
        sourceName: ev.sourceName,
        sourceDate: ev.sourceDate,
        reference: `${c.shortTitle}: ${ev.factSummary.slice(0, 110)}`,
      });
      if (citations.length >= 22) break;
    }
    if (citations.length >= 22) break;
  }

  for (const ann of recentAnnouncements.slice(0, 8)) {
    citations.push({
      id: `cit-ann-${ann.id}`,
      domain: 'CORPORATE_ANNOUNCEMENT',
      sourceName: ann.sourceName,
      sourceDate: ann.publishedDate,
      reference: `[${ann.importance}] ${ann.headline}${ann.filingUrl ? ` (${ann.filingUrl})` : ''}`,
    });
  }

  return citations;
}

export function buildGroundedCompanyContextMarkdown(
  ctx: Omit<GroundedCompanyContext, 'promptDigestMarkdown'>,
): string {
  const {
    company,
    activeBasis,
    completenessStatus,
    dataAsOfDate,
    dataWarnings,
    financialAnalysis,
    qualityDossier,
    valuationWorkspace,
    scoringWorkspace,
    recentAnnouncements,
  } = ctx;

  const ticker = formatExchangeIdentifier(
    company.primaryExchange,
    company.nseSymbol,
    company.bseScripCode,
  );
  const lines: string[] = [];

  lines.push(`# VERIFIED COMPANY DOSSIER: ${company.companyName} (${ticker})`);
  lines.push(
    `ISIN: ${company.isin} | Sector: ${company.sector} | Industry: ${company.industry} | Market Cap Bucket: ${company.marketCapCategory ?? 'N/A'} | Accounting Basis: ${activeBasis}`,
  );
  lines.push(
    `Data Completeness: ${completenessStatus} | Latest Data Date: ${dataAsOfDate ?? 'UNAVAILABLE'}`,
  );
  lines.push('');

  lines.push('## SECTION A: MARKET SNAPSHOT (REPORTED / STORED)');
  lines.push(
    `- Last Price: ${formatInrPerShare(company.lastPriceInr)} (Tier: ${company.priceDataTier}, Source: ${company.marketDataSource ?? 'Unavailable'}, Updated: ${company.marketDataUpdatedAt ?? 'Unavailable'})`,
  );
  lines.push(
    `- Market Cap: ${formatInrCrores(company.marketCapCr)} | Trailing P/E: ${company.peRatio?.toFixed(2) ?? '—'}x | P/B: ${company.pbRatio?.toFixed(2) ?? '—'}x`,
  );
  lines.push('');

  lines.push('## SECTION B: MULTI-YEAR FINANCIAL PERFORMANCE (REPORTED & DETERMINISTIC RATIOS)');
  const sm = financialAnalysis.summaryMetrics;
  lines.push(
    `- Annual Years Available: ${sm.annualYearsAvailable}/10 | Rev CAGR 3Y/5Y/10Y: ${formatPercentage(sm.revenueCagr3YrPct)} / ${formatPercentage(sm.revenueCagr5YrPct)} / ${formatPercentage(sm.revenueCagr10YrPct)}`,
  );
  lines.push(
    `- PAT CAGR 3Y/5Y/10Y: ${formatPercentage(sm.patCagr3YrPct)} / ${formatPercentage(sm.patCagr5YrPct)} / ${formatPercentage(sm.patCagr10YrPct)}`,
  );
  lines.push(
    `- Avg ROE: ${formatPercentage(sm.averageRoePct)} | Avg ROCE: ${formatPercentage(sm.averageRocePct)} | Cumulative CFO/PAT: ${sm.cumulativeCfoToPat !== null ? sm.cumulativeCfoToPat.toFixed(2) : '—'}x | Cumulative FCF: ${formatInrCrores(sm.cumulativeFcfCr)}`,
  );
  for (const row of financialAnalysis.annualStatements.slice(-10)) {
    lines.push(
      `  * ${row.fiscalYear}: Rev ${formatInrCrores(row.revenueCr)}, EBITDA% ${formatPercentage(row.ebitdaMarginPct)}, PAT ${formatInrCrores(row.patCr)}, CFO ${formatInrCrores(row.cfoCr)}, FCF ${formatInrCrores(row.freeCashFlowCr)}, Debt ${formatInrCrores(row.totalDebtCr)}, ROE ${formatPercentage(row.roePct)}, ROCE ${formatPercentage(row.rocePct)}`,
    );
  }
  lines.push('- Financial Diagnostics:');
  for (const diag of financialAnalysis.diagnostics) {
    lines.push(`  * [${diag.severity}] ${diag.title}: ${diag.statusLabel} — ${diag.summary}`);
  }
  if (financialAnalysis.peers.length > 0) {
    lines.push('- Sector Peers:');
    for (const p of financialAnalysis.peers.slice(0, 6)) {
      lines.push(
        `  * ${p.companyName} (${p.nseSymbol ?? p.bseScripCode ?? p.isin}): Rev ${formatInrCrores(p.revenueCr)}, EBITDA% ${formatPercentage(p.ebitdaMarginPct)}, ROE ${formatPercentage(p.roePct)}, D/E ${p.debtToEquity?.toFixed(2) ?? '—'}x, P/E ${p.peRatio?.toFixed(2) ?? '—'}x`,
      );
    }
  }
  lines.push('');

  lines.push('## SECTION C: BUSINESS QUALITY & MANAGEMENT GOVERNANCE (PHASE 5)');
  lines.push(
    `- Business Quality Score: ${qualityDossier.businessQuality.score ?? 'UNAVAILABLE'}/100 (${qualityDossier.businessQuality.status})`,
  );
  lines.push(
    `- Management Quality Score: ${qualityDossier.managementQuality.score ?? 'UNAVAILABLE'}/100 (${qualityDossier.managementQuality.status})`,
  );
  for (const crit of qualityDossier.criteria) {
    const evSample = crit.evidence
      .slice(0, 2)
      .map((e) => `${e.factSummary} [${e.sourceName}, ${e.sourceDate}]`)
      .join(' ; ');
    lines.push(
      `  * ${crit.title} (${crit.rating}, ${crit.rawScore ?? 'N/A'}/100): ${evSample || 'No logged evidence'}`,
    );
  }
  if (qualityDossier.governanceRedFlags.length > 0) {
    lines.push('- Governance Red Flags:');
    for (const rf of qualityDossier.governanceRedFlags) {
      lines.push(`  * ${rf.title}: ${rf.detail} (${rf.sourceName}, ${rf.sourceDate ?? 'N/A'})`);
    }
  }
  lines.push('');

  lines.push('## SECTION D: INTRINSIC VALUATION & SCENARIOS (PHASE 6 DETERMINISTIC)');
  const calc = valuationWorkspace.calculation;
  lines.push(`- Primary Methodology: ${calc.primaryMethodology} | Net Debt: ${formatInrCrores(calc.netDebtCr)}`);
  for (const key of ['CONSERVATIVE', 'BASE', 'OPTIMISTIC'] as const) {
    const sc = calc.scenarios[key];
    lines.push(
      `  * ${sc.label}: Primary IV ${formatInrPerShare(sc.primaryIntrinsicValuePerShareInr)} | DCF ${formatInrPerShare(sc.dcf.intrinsicValuePerShareInr)} | Owner Earnings ${formatInrPerShare(sc.ownerEarnings.intrinsicValuePerShareInr)} | Earnings ${formatInrPerShare(sc.earningsBased.intrinsicValuePerShareInr)} | MoS ${formatPercentage(sc.primaryMarginOfSafetyPct, { signed: true })} (${sc.primaryVerdict}) [WACC ${sc.drivers.discountRatePct}%, g ${sc.drivers.terminalGrowthPct}%, Rev5Y ${sc.drivers.revenueGrowthY1To5Pct}%, EBIT% ${sc.drivers.operatingMarginPct}%]`,
    );
  }
  lines.push('');

  lines.push('## SECTION E: THREE INDEPENDENT INVESTMENT SCORES (PHASE 7 DETERMINISTIC)');
  const ev = scoringWorkspace.evaluation;
  lines.push(
    `- Composite Investment Score: ${ev.compositeScore.toFixed(1)}/100 (Rating: ${ev.rating}, Penalties: -${ev.totalPenaltyPoints.toFixed(1)}, Data Coverage: ${ev.overallDataCoveragePct.toFixed(0)}%)`,
  );
  lines.push(
    `  1) Business Quality Pillar (${ev.weights.businessQualityPct}% weight): ${ev.businessQuality.score.toFixed(1)}/100`,
  );
  lines.push(
    `  2) Financial Strength Pillar (${ev.weights.financialStrengthPct}% weight): ${ev.financialStrength.score.toFixed(1)}/100`,
  );
  lines.push(
    `  3) Valuation Attractiveness Pillar (${ev.weights.valuationAttractivenessPct}% weight): ${ev.valuationAttractiveness.score.toFixed(1)}/100`,
  );
  lines.push('');

  lines.push('## SECTION F: RECENT CORPORATE ANNOUNCEMENTS (PHASE 9)');
  if (recentAnnouncements.length === 0) {
    lines.push('- No announcements recorded in monitoring feed.');
  } else {
    for (const ann of recentAnnouncements.slice(0, 10)) {
      lines.push(
        `- [${ann.publishedDate}] [${ann.importance}] (${ann.category}) ${ann.headline} — ${ann.officialSummary} [Source: ${ann.sourceName}]`,
      );
    }
  }
  lines.push('');

  lines.push('## SECTION G: DATA GAPS, STALENESS & CONFLICTS');
  for (const w of dataWarnings) {
    lines.push(`- [${w.kind}/${w.severity}] ${w.title}: ${w.detail}`);
  }

  return lines.join('\n');
}

export function buildGroundedContextObject(params: {
  financialAnalysis: CompanyFinancialAnalysisResponse;
  qualityDossier: CompanyResearchDossierResponse;
  valuationWorkspace: CompanyValuationWorkspaceResponse;
  scoringWorkspace: CompanyInvestmentScoringResponse;
  recentAnnouncements: CorporateAnnouncementRecord[];
}): GroundedCompanyContext {
  const { warnings, completenessStatus } = detectDataGapsAndConflicts(params);
  const dataAsOfDate = extractLatestDataDate({
    financialAnalysis: params.financialAnalysis,
    qualityDossier: params.qualityDossier,
    recentAnnouncements: params.recentAnnouncements,
  });
  const citations = buildGroundedCitations({
    financialAnalysis: params.financialAnalysis,
    qualityDossier: params.qualityDossier,
    recentAnnouncements: params.recentAnnouncements,
  });

  const baseObj: Omit<GroundedCompanyContext, 'promptDigestMarkdown'> = {
    company: params.financialAnalysis.company,
    requestedBasis: params.financialAnalysis.requestedBasis,
    activeBasis: params.financialAnalysis.activeBasis,
    availableBases: params.financialAnalysis.availableBases,
    basisNotice: params.financialAnalysis.basisNotice,
    completenessStatus,
    dataAsOfDate,
    dataWarnings: warnings,
    citations,
    financialAnalysis: params.financialAnalysis,
    qualityDossier: params.qualityDossier,
    valuationWorkspace: params.valuationWorkspace,
    scoringWorkspace: params.scoringWorkspace,
    recentAnnouncements: params.recentAnnouncements,
  };

  return {
    ...baseObj,
    promptDigestMarkdown: buildGroundedCompanyContextMarkdown(baseObj),
  };
}

export function composeReportDocumentSections(params: {
  context: GroundedCompanyContext;
  aiSynthesis: AiReportSynthesisContent | null;
  modelUsed: string;
  generatedAt: string;
}): StructuredResearchReportDocument {
  const { context, aiSynthesis, modelUsed, generatedAt } = params;
  const {
    company,
    activeBasis,
    financialAnalysis,
    qualityDossier,
    valuationWorkspace,
    scoringWorkspace,
    recentAnnouncements,
    dataWarnings,
    citations,
  } = context;

  const ticker = formatExchangeIdentifier(
    company.primaryExchange,
    company.nseSymbol,
    company.bseScripCode,
  );
  const sm = financialAnalysis.summaryMetrics;
  const calc = valuationWorkspace.calculation;
  const baseSc = calc.scenarios.BASE;
  const consSc = calc.scenarios.CONSERVATIVE;
  const optSc = calc.scenarios.OPTIMISTIC;
  const ev = scoringWorkspace.evaluation;

  const latestSh =
    financialAnalysis.shareholdingPatterns[financialAnalysis.shareholdingPatterns.length - 1] ??
    null;

  const synthesisMode = aiSynthesis ? 'AI_SYNTHESIS' : 'DETERMINISTIC_FACT_PACK';
  const noAiLabel =
    'AI synthesis omitted (Deterministic Fact-Pack mode). Configure GEMINI_API_KEY and choose "Generate AI Report" for Gemini narrative interpretation.';

  const sections: ReportSectionContent[] = [
    {
      sectionNumber: 1,
      id: 'company-overview',
      title: '1. Company Overview',
      reportedFacts: [
        `Legal Name: ${company.companyName} | Ticker: ${ticker} | ISIN: ${company.isin}`,
        `Sector / Industry: ${company.sector} / ${company.industry} | Cap Bucket: ${company.marketCapCategory ?? 'N/A'}`,
        `Recorded Price: ${formatInrPerShare(company.lastPriceInr)} (${company.priceDataTier}, source: ${company.marketDataSource ?? 'Unavailable'}, updated: ${company.marketDataUpdatedAt?.slice(0, 10) ?? 'Unavailable'})`,
        `Market Capitalization: ${formatInrCrores(company.marketCapCr)} | Accounting Basis Active: ${activeBasis}`,
      ],
      calculatedMetrics: [
        `Trailing P/E: ${company.peRatio !== null ? `${company.peRatio.toFixed(2)}x` : '—'} | Trailing P/B: ${company.pbRatio !== null ? `${company.pbRatio.toFixed(2)}x` : '—'}`,
        `Data Completeness Status: ${context.completenessStatus} (Latest data point: ${context.dataAsOfDate ?? 'Unavailable'})`,
      ],
      aiOpinions: [aiSynthesis ? aiSynthesis.executiveSummary : noAiLabel],
    },
    {
      sectionNumber: 2,
      id: 'business-quality',
      title: '2. Business Quality Analysis',
      reportedFacts: qualityDossier.criteria
        .filter((c) => c.pillar === 'BUSINESS_QUALITY')
        .map((c) => {
          const topEv = c.evidence[0];
          return `${c.title} (${c.rating}): ${topEv ? `${topEv.factSummary} [${topEv.sourceName}, ${topEv.sourceDate}]` : 'Insufficient logged evidence'}`;
        }),
      calculatedMetrics: [
        `Business Quality Score (Phase 5 Dossier): ${qualityDossier.businessQuality.score ?? 'UNAVAILABLE'}/100 (${qualityDossier.businessQuality.status}, ${qualityDossier.businessQuality.coveredWeightPct}% weight covered)`,
        `Business Quality Pillar Score (Phase 7 Scoring): ${ev.businessQuality.score.toFixed(1)}/100`,
      ],
      aiOpinions: [aiSynthesis ? aiSynthesis.businessModelAndMoatNarrative : noAiLabel],
    },
    {
      sectionNumber: 3,
      id: 'management-assessment',
      title: '3. Management & Corporate Governance Assessment',
      reportedFacts: [
        ...(latestSh
          ? [
              `Latest Shareholding (${latestSh.quarterLabel}, ${latestSh.quarterEndDate}): Promoter ${formatPercentage(latestSh.promoterPct)}, Pledged ${formatPercentage(latestSh.promoterPledgedPct)}, FII ${formatPercentage(latestSh.fiiPct)}, DII ${formatPercentage(latestSh.diiPct)}.`,
            ]
          : ['Quarterly shareholding pattern data not available in database.']),
        ...qualityDossier.criteria
          .filter((c) => c.pillar === 'MANAGEMENT_GOVERNANCE')
          .map((c) => {
            const topEv = c.evidence[0];
            return `${c.title} (${c.rating}): ${topEv ? `${topEv.factSummary} [${topEv.sourceName}, ${topEv.sourceDate}]` : 'Insufficient logged evidence'}`;
          }),
      ],
      calculatedMetrics: [
        `Management & Governance Score: ${qualityDossier.managementQuality.score ?? 'UNAVAILABLE'}/100 (${qualityDossier.managementQuality.status})`,
        `Governance Penalties Applied: -${qualityDossier.managementQuality.penaltyDeducted} pts | Sub-Score (Phase 7): ${ev.governanceSubScore.toFixed(1)}/100`,
      ],
      aiOpinions: [aiSynthesis ? aiSynthesis.managementAndGovernanceNarrative : noAiLabel],
    },
    {
      sectionNumber: 4,
      id: 'ten-year-financials',
      title: '4. 10-Year Financial Performance Analysis',
      reportedFacts: [
        `Annual periods stored (${activeBasis}): ${sm.annualYearsAvailable} of ${sm.maxAnnualHorizonYears} fiscal years | Statement Source: ${financialAnalysis.statementSource ?? 'Unavailable'}`,
        `Quarterly periods stored: ${financialAnalysis.quarterlyStatements.length} | Latest Period End: ${financialAnalysis.latestReportingPeriodEnd ?? 'Unavailable'}`,
      ],
      calculatedMetrics: [
        `Revenue CAGR — 3Y: ${formatPercentage(sm.revenueCagr3YrPct)} | 5Y: ${formatPercentage(sm.revenueCagr5YrPct)} | 10Y: ${formatPercentage(sm.revenueCagr10YrPct)}`,
        `PAT CAGR — 3Y: ${formatPercentage(sm.patCagr3YrPct)} | 5Y: ${formatPercentage(sm.patCagr5YrPct)} | 10Y: ${formatPercentage(sm.patCagr10YrPct)}`,
        `Multi-year Avg ROE: ${formatPercentage(sm.averageRoePct)} | Avg ROCE: ${formatPercentage(sm.averageRocePct)} | Cumulative FCF: ${formatInrCrores(sm.cumulativeFcfCr)} | Share Dilution Span: ${formatPercentage(sm.shareDilutionSpanPct, { signed: true })}`,
      ],
      tableHeaders: ['Fiscal Year', 'Revenue', 'EBITDA%', 'PAT', 'CFO', 'FCF', 'Debt', 'ROE%', 'ROCE%'],
      tableRows: financialAnalysis.annualStatements.slice(-10).map((s) => [
        s.fiscalYear,
        formatInrCrores(s.revenueCr),
        formatPercentage(s.ebitdaMarginPct),
        formatInrCrores(s.patCr),
        formatInrCrores(s.cfoCr),
        formatInrCrores(s.freeCashFlowCr),
        formatInrCrores(s.totalDebtCr),
        formatPercentage(s.roePct),
        formatPercentage(s.rocePct),
      ]),
      aiOpinions: [aiSynthesis ? aiSynthesis.financialAndStrengthNarrative : noAiLabel],
    },
    {
      sectionNumber: 5,
      id: 'financial-strength',
      title: '5. Financial Strength & Balance Sheet Assessment',
      reportedFacts: financialAnalysis.diagnostics.map(
        (d) => `[${d.severity}] ${d.title}: ${d.statusLabel} (${d.deterministicBasis})`,
      ),
      calculatedMetrics: [
        `Financial Strength Pillar Score: ${ev.financialStrength.score.toFixed(1)}/100`,
        `Balance Sheet Sub-Score: ${ev.balanceSheetSubScore.toFixed(1)}/100 | Capital Allocation Sub-Score: ${ev.capitalAllocationSubScore.toFixed(1)}/100`,
        `Cumulative CFO/PAT Ratio: ${sm.cumulativeCfoToPat !== null ? `${sm.cumulativeCfoToPat.toFixed(2)}x` : '—'} | Net Debt: ${formatInrCrores(calc.netDebtCr)}`,
      ],
      aiOpinions: [
        ...valuationWorkspace.fcfAnalysis.flags.map((f) => `FCF Check [${f.severity}]: ${f.title} — ${f.detail}`),
      ],
    },
    {
      sectionNumber: 6,
      id: 'industry-competitors',
      title: '6. Industry & Competitor Analysis',
      reportedFacts:
        financialAnalysis.peers.length > 0
          ? financialAnalysis.peers.slice(0, 6).map(
              (p) =>
                `${p.companyName} (${p.nseSymbol ?? p.bseScripCode ?? p.isin})${p.isCurrentCompany ? ' [Target]' : ''}: Rev ${formatInrCrores(p.revenueCr)}, P/E ${p.peRatio?.toFixed(2) ?? '—'}x, Source: ${p.sourceLabel ?? 'Stored snapshot'}`,
            )
          : ['No peer companies recorded in the same sector yet.'],
      calculatedMetrics:
        financialAnalysis.peers.length > 0
          ? financialAnalysis.peers.slice(0, 6).map(
              (p) =>
                `${p.companyName}: EBITDA Margin ${formatPercentage(p.ebitdaMarginPct)}, ROE ${formatPercentage(p.roePct)}, D/E ${p.debtToEquity?.toFixed(2) ?? '—'}x`,
            )
          : ['Peer median ratios unavailable.'],
      tableHeaders: ['Company', 'Revenue', 'EBITDA%', 'ROE%', 'D/E', 'P/E'],
      tableRows: financialAnalysis.peers.slice(0, 6).map((p) => [
        `${p.companyName}${p.isCurrentCompany ? ' *' : ''}`,
        formatInrCrores(p.revenueCr),
        formatPercentage(p.ebitdaMarginPct),
        formatPercentage(p.roePct),
        p.debtToEquity !== null ? `${p.debtToEquity.toFixed(2)}x` : '—',
        p.peRatio !== null ? `${p.peRatio.toFixed(2)}x` : '—',
      ]),
      aiOpinions: [aiSynthesis ? aiSynthesis.industryAndCompetitiveNarrative : noAiLabel],
    },
    {
      sectionNumber: 7,
      id: 'intrinsic-valuation',
      title: '7. Intrinsic Valuation & Scenarios',
      reportedFacts: [
        `Base Reported Benchmarks (${valuationWorkspace.benchmarks.latestFiscalYear ?? 'N/A'}): Revenue ${formatInrCrores(valuationWorkspace.benchmarks.reportedRevenueCr)}, PAT ${formatInrCrores(valuationWorkspace.benchmarks.reportedPatCr)}, FCF ${formatInrCrores(valuationWorkspace.benchmarks.reportedFcfCr)}, Shares ${valuationWorkspace.benchmarks.reportedSharesCr?.toFixed(2) ?? '—'} Cr.`,
      ],
      calculatedMetrics: [
        `Primary Methodology: ${calc.primaryMethodology} | Deterministic outputs (never AI arithmetic):`,
        `Conservative Scenario: Primary IV ${formatInrPerShare(consSc.primaryIntrinsicValuePerShareInr)} (DCF ${formatInrPerShare(consSc.dcf.intrinsicValuePerShareInr)}, Owner Earnings ${formatInrPerShare(consSc.ownerEarnings.intrinsicValuePerShareInr)}, Earnings ${formatInrPerShare(consSc.earningsBased.intrinsicValuePerShareInr)})`,
        `Base Scenario: Primary IV ${formatInrPerShare(baseSc.primaryIntrinsicValuePerShareInr)} (DCF ${formatInrPerShare(baseSc.dcf.intrinsicValuePerShareInr)}, Owner Earnings ${formatInrPerShare(baseSc.ownerEarnings.intrinsicValuePerShareInr)}, Earnings ${formatInrPerShare(baseSc.earningsBased.intrinsicValuePerShareInr)})`,
        `Optimistic Scenario: Primary IV ${formatInrPerShare(optSc.primaryIntrinsicValuePerShareInr)} (DCF ${formatInrPerShare(optSc.dcf.intrinsicValuePerShareInr)}, Owner Earnings ${formatInrPerShare(optSc.ownerEarnings.intrinsicValuePerShareInr)}, Earnings ${formatInrPerShare(optSc.earningsBased.intrinsicValuePerShareInr)})`,
      ],
      tableHeaders: ['Scenario', 'Rev Growth 1-5Y', 'EBIT%', 'WACC', 'Term g', 'Primary IV', 'MoS%'],
      tableRows: (['CONSERVATIVE', 'BASE', 'OPTIMISTIC'] as const).map((k) => {
        const sc = calc.scenarios[k];
        return [
          sc.label,
          formatPercentage(sc.drivers.revenueGrowthY1To5Pct),
          formatPercentage(sc.drivers.operatingMarginPct),
          formatPercentage(sc.drivers.discountRatePct),
          formatPercentage(sc.drivers.terminalGrowthPct),
          formatInrPerShare(sc.primaryIntrinsicValuePerShareInr),
          formatPercentage(sc.primaryMarginOfSafetyPct, { signed: true }),
        ];
      }),
      aiOpinions: [aiSynthesis ? aiSynthesis.valuationAndMosNarrative : noAiLabel],
    },
    {
      sectionNumber: 8,
      id: 'margin-of-safety',
      title: '8. Margin of Safety & Market Price Comparison',
      reportedFacts: [
        `Current Market Price: ${formatInrPerShare(calc.currentPriceInr)} | Tier: ${calc.priceDataTier} | Timestamp: ${calc.marketDataUpdatedAt ?? 'Unavailable'} | Source: ${calc.marketDataSource ?? 'Unavailable'}`,
      ],
      calculatedMetrics: [
        `Conservative Margin of Safety: ${formatPercentage(consSc.primaryMarginOfSafetyPct, { signed: true })} (${consSc.primaryVerdict})`,
        `Base Margin of Safety: ${formatPercentage(baseSc.primaryMarginOfSafetyPct, { signed: true })} (${baseSc.primaryVerdict})`,
        `Optimistic Margin of Safety: ${formatPercentage(optSc.primaryMarginOfSafetyPct, { signed: true })} (${optSc.primaryVerdict})`,
        `Target Margin of Safety Threshold: ${formatPercentage(valuationWorkspace.defaultAssumptions.targetMarginOfSafetyPct)}`,
      ],
      aiOpinions: [
        calc.currentPriceInr === null
          ? 'Margin of Safety cannot be interpreted because a verified market share price is unavailable.'
          : `At ${formatInrPerShare(calc.currentPriceInr)}, the Base Case deterministic Margin of Safety is ${formatPercentage(baseSc.primaryMarginOfSafetyPct, { signed: true })} (${baseSc.primaryVerdict}).`,
      ],
    },
    {
      sectionNumber: 9,
      id: 'investment-scores',
      title: '9. Three Independent Investment Scores',
      reportedFacts: [
        `Weighted Composite Score: ${ev.compositeScore.toFixed(1)}/100 | Rating Band: ${ev.rating} | Total Data Coverage: ${ev.overallDataCoveragePct.toFixed(0)}%`,
        ev.ratingCappedReason
          ? `Rating Cap Applied: ${ev.ratingCappedReason}`
          : 'No governance or data-sufficiency rating cap active.',
      ],
      calculatedMetrics: [
        `Pillar 1 — Business Quality (${ev.weights.businessQualityPct}% weight): ${ev.businessQuality.score.toFixed(1)}/100 (Weighted contribution: ${ev.businessQuality.weightedContribution.toFixed(1)})`,
        `Pillar 2 — Financial Strength (${ev.weights.financialStrengthPct}% weight): ${ev.financialStrength.score.toFixed(1)}/100 (Weighted contribution: ${ev.financialStrength.weightedContribution.toFixed(1)})`,
        `Pillar 3 — Valuation Attractiveness (${ev.weights.valuationAttractivenessPct}% weight): ${ev.valuationAttractiveness.score.toFixed(1)}/100 (Weighted contribution: ${ev.valuationAttractiveness.weightedContribution.toFixed(1)})`,
        `Governance/Risk Penalties Deducted: -${ev.totalPenaltyPoints.toFixed(1)} pts`,
      ],
      aiOpinions: [aiSynthesis ? aiSynthesis.threeScoresInterpretation : noAiLabel],
    },
    {
      sectionNumber: 10,
      id: 'investment-thesis',
      title: '10. Balanced Investment Thesis',
      reportedFacts: qualityDossier.strengths
        .slice(0, 4)
        .map((s) => `Fact-backed Strength: ${s.title} — ${s.detail} (${s.sourceName})`),
      calculatedMetrics: qualityDossier.growthDrivers
        .slice(0, 4)
        .map((g) => `Growth Driver: ${g.title} — ${g.detail}`),
      aiOpinions: aiSynthesis
        ? aiSynthesis.bullCaseThesis.map((item) => `Bull Case Thesis: ${item}`)
        : [noAiLabel],
    },
    {
      sectionNumber: 11,
      id: 'key-risks-red-flags',
      title: '11. Key Risks & Governance Red Flags',
      reportedFacts: [
        ...(qualityDossier.governanceRedFlags.length > 0
          ? qualityDossier.governanceRedFlags.map(
              (r) => `GOVERNANCE RED FLAG: ${r.title} — ${r.detail} (${r.sourceName}, ${r.sourceDate ?? 'N/A'})`,
            )
          : ['No active governance red flags logged in verified dossier.']),
        ...qualityDossier.keyRisks
          .slice(0, 5)
          .map((r) => `Risk [${r.category}]: ${r.title} — ${r.detail}`),
      ],
      calculatedMetrics: ev.penalties.map(
        (p) => `Penalty [${p.category}/${p.severity}]: -${p.pointsDeducted} pts (${p.title} — ${p.rationale})`,
      ),
      aiOpinions: aiSynthesis
        ? aiSynthesis.bearCaseRisks.map((item) => `Bear Case Risk: ${item}`)
        : [noAiLabel],
    },
    {
      sectionNumber: 12,
      id: 'corporate-announcements',
      title: '12. Recent Corporate Announcements',
      reportedFacts:
        recentAnnouncements.length > 0
          ? recentAnnouncements.slice(0, 10).map(
              (a) =>
                `[${a.publishedDate}] [${a.importance}] ${a.headline} — ${a.officialSummary} (${a.sourceName}${a.filingUrl ? `, ${a.filingUrl}` : ''})`,
            )
          : ['No exchange announcements recorded for this company in the monitoring feed.'],
      calculatedMetrics: [
        `Monitored Disclosures Count: ${recentAnnouncements.length} | Critical/High Events: ${recentAnnouncements.filter((a) => a.importance === 'CRITICAL' || a.importance === 'HIGH').length}`,
      ],
      aiOpinions: [
        aiSynthesis
          ? aiSynthesis.recentAnnouncementsImpact
          : recentAnnouncements.find((a) => a.aiSummary)?.aiSummary ?? noAiLabel,
      ],
    },
    {
      sectionNumber: 13,
      id: 'sources-assumptions-timestamps',
      title: '13. Sources, Assumptions & Data Timestamps',
      reportedFacts: [
        ...citations.slice(0, 14).map(
          (c) => `[${c.domain}] ${c.sourceName} (${c.sourceDate ?? 'No date'}) — ${c.reference ?? ''}`,
        ),
        ...dataWarnings.map((w) => `[DATA ${w.kind}/${w.severity}] ${w.title}: ${w.detail}`),
      ],
      calculatedMetrics: [
        `Base Valuation Assumptions: Revenue Y1-5 ${formatPercentage(baseSc.drivers.revenueGrowthY1To5Pct)}, Revenue Y6-10 ${formatPercentage(baseSc.drivers.revenueGrowthY6To10Pct)}, Operating Margin ${formatPercentage(baseSc.drivers.operatingMarginPct)}, Tax Rate ${formatPercentage(baseSc.drivers.taxRatePct)}, WACC ${formatPercentage(baseSc.drivers.discountRatePct)}, Terminal Growth ${formatPercentage(baseSc.drivers.terminalGrowthPct)}.`,
        `Investment Score Weights: BQ ${ev.weights.businessQualityPct}% / FS ${ev.weights.financialStrengthPct}% / Val ${ev.weights.valuationAttractivenessPct}%.`,
      ],
      aiOpinions: [REPORT_METHODOLOGY_NOTE],
    },
    {
      sectionNumber: 14,
      id: 'final-conclusion',
      title: '14. Final Research Conclusion & Methodology Notice',
      reportedFacts: [
        `Report Generated At: ${generatedAt} | Latest Data Date: ${context.dataAsOfDate ?? 'Unavailable'} | Completeness: ${context.completenessStatus}`,
      ],
      calculatedMetrics: [
        `Deterministic Summary: Composite Score ${ev.compositeScore.toFixed(1)}/100 (${ev.rating}) | Base Intrinsic Value ${formatInrPerShare(baseSc.primaryIntrinsicValuePerShareInr)} vs Price ${formatInrPerShare(calc.currentPriceInr)} (${formatPercentage(baseSc.primaryMarginOfSafetyPct, { signed: true })} MoS).`,
      ],
      aiOpinions: [
        aiSynthesis ? aiSynthesis.finalResearchConclusion : noAiLabel,
        REPORT_DISCLAIMER_TEXT,
      ],
    },
  ];

  return {
    version: 1,
    reportTitle: `${company.companyName} (${ticker}) — Institutional Equity Research Report`,
    companyId: company.id,
    companyName: company.companyName,
    tickerLabel: ticker,
    isin: company.isin,
    sector: company.sector,
    industry: company.industry,
    accountingBasis: activeBasis,
    generatedAt,
    dataAsOfDate: context.dataAsOfDate,
    completenessStatus: context.completenessStatus,
    synthesisMode,
    modelUsed,
    methodologyNote: REPORT_METHODOLOGY_NOTE,
    disclaimer: REPORT_DISCLAIMER_TEXT,
    keySnapshot: {
      lastPriceInr: company.lastPriceInr,
      priceDataTier: company.priceDataTier,
      marketCapCr: company.marketCapCr,
      compositeScore: ev.compositeScore,
      rating: ev.rating,
      businessQualityScore: ev.businessQuality.score,
      financialStrengthScore: ev.financialStrength.score,
      valuationAttractivenessScore: ev.valuationAttractiveness.score,
      baseIntrinsicValueInr: baseSc.primaryIntrinsicValuePerShareInr,
      baseMarginOfSafetyPct: baseSc.primaryMarginOfSafetyPct,
      valuationVerdict: baseSc.primaryVerdict,
    },
    dataWarnings,
    citations,
    sections,
  };
}

export function renderReportMarkdown(doc: StructuredResearchReportDocument): string {
  const lines: string[] = [];
  lines.push(`# ${doc.reportTitle}`);
  lines.push(
    `Generated: ${doc.generatedAt} | Accounting Basis: ${doc.accountingBasis} | Completeness: ${doc.completenessStatus} | Model: ${doc.modelUsed}`,
  );
  lines.push('');

  for (const section of doc.sections) {
    lines.push(`## ${section.title}`);
    if (section.reportedFacts.length > 0) {
      lines.push('### Reported Facts');
      for (const f of section.reportedFacts) lines.push(`- ${f}`);
    }
    if (section.calculatedMetrics.length > 0) {
      lines.push('### Calculated Metrics');
      for (const m of section.calculatedMetrics) lines.push(`- ${m}`);
    }
    if (section.aiOpinions.length > 0) {
      lines.push('### Interpretation & Opinions');
      for (const o of section.aiOpinions) lines.push(`- ${o}`);
    }
    lines.push('');
  }

  lines.push(`> ${doc.disclaimer}`);
  return lines.join('\n');
}

export async function renderResearchReportPdfBuffer(
  docModel: StructuredResearchReportDocument,
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    try {
      const pdf = new PDFDocument({
        size: 'A4',
        margin: 42,
        bufferPages: true,
        info: {
          Title: docModel.reportTitle,
          Author: 'INVESTOR360 Research Workstation',
          Subject: `${docModel.companyName} (${docModel.tickerLabel}) Equity Research Report`,
          Creator: 'INVESTOR360',
        },
      });

      const chunks: Buffer[] = [];
      pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.on('error', (err: Error) => reject(err));

      const pageWidth = pdf.page.width - 84;
      const slateDark = '#0F172A';
      const slateMid = '#334155';
      const slateMuted = '#64748B';
      const accentBlue = '#1D4ED8';
      const borderGray = '#CBD5E1';

      // Executive Header Band
      pdf.rect(42, 36, pageWidth, 68).fill('#0F172A');
      pdf
        .fillColor('#93C5FD')
        .font('Helvetica-Bold')
        .fontSize(8)
        .text('INVESTOR360 · INSTITUTIONAL EQUITY RESEARCH REPORT', 54, 48);
      pdf
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(15)
        .text(`${docModel.companyName} (${docModel.tickerLabel})`, 54, 61, {
          width: pageWidth - 24,
        });
      pdf
        .fillColor('#CBD5E1')
        .font('Helvetica')
        .fontSize(8.5)
        .text(
          `ISIN: ${docModel.isin} | Sector: ${docModel.sector} | Basis: ${docModel.accountingBasis} | Generated: ${docModel.generatedAt.slice(0, 10)} | Completeness: ${docModel.completenessStatus}`,
          54,
          84,
          { width: pageWidth - 24 },
        );

      pdf.y = 116;

      // Key Snapshot Strip
      const cardY = pdf.y;
      const boxW = (pageWidth - 18) / 4;
      const snapshotCards = [
        {
          label: 'MARKET PRICE',
          value: formatInrPerShare(docModel.keySnapshot.lastPriceInr),
          sub: docModel.keySnapshot.priceDataTier,
        },
        {
          label: 'BASE INTRINSIC VALUE',
          value: formatInrPerShare(docModel.keySnapshot.baseIntrinsicValueInr),
          sub: `MoS: ${formatPercentage(docModel.keySnapshot.baseMarginOfSafetyPct, { signed: true })}`,
        },
        {
          label: 'COMPOSITE SCORE',
          value: `${docModel.keySnapshot.compositeScore.toFixed(1)} / 100`,
          sub: `Rating: ${docModel.keySnapshot.rating}`,
        },
        {
          label: 'THREE PILLAR SCORES',
          value: `BQ ${docModel.keySnapshot.businessQualityScore.toFixed(0)} · FS ${docModel.keySnapshot.financialStrengthScore.toFixed(0)}`,
          sub: `Valuation: ${docModel.keySnapshot.valuationAttractivenessScore.toFixed(0)}/100`,
        },
      ];

      snapshotCards.forEach((card, idx) => {
        const x = 42 + idx * (boxW + 6);
        pdf.roundedRect(x, cardY, boxW, 50, 4).lineWidth(0.75).stroke(borderGray);
        pdf.fillColor(slateMuted).font('Helvetica-Bold').fontSize(7).text(card.label, x + 8, cardY + 8, {
          width: boxW - 16,
        });
        pdf.fillColor(slateDark).font('Helvetica-Bold').fontSize(10.5).text(card.value, x + 8, cardY + 20, {
          width: boxW - 16,
        });
        pdf.fillColor(slateMid).font('Helvetica').fontSize(7.5).text(card.sub, x + 8, cardY + 35, {
          width: boxW - 16,
        });
      });

      pdf.y = cardY + 62;

      // Data Warnings Summary Banner if present
      if (docModel.dataWarnings.length > 0) {
        pdf
          .fillColor('#92400E')
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text(`Data Integrity Notices (${docModel.dataWarnings.length})`, 42, pdf.y);
        pdf.moveDown(0.2);
        for (const w of docModel.dataWarnings.slice(0, 5)) {
          pdf
            .fillColor('#78350F')
            .font('Helvetica')
            .fontSize(8)
            .text(`• [${w.kind}] ${w.title}: ${w.detail}`, 46, pdf.y, {
              width: pageWidth - 8,
            });
        }
        pdf.moveDown(0.5);
      }

      const ensurePageSpace = (minSpace = 72) => {
        if (pdf.y > pdf.page.height - 54 - minSpace) {
          pdf.addPage();
          pdf.y = 44;
        }
      };

      const renderBlockLabel = (label: string, color: string) => {
        ensurePageSpace(36);
        pdf
          .fillColor(color)
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .text(label, 42, pdf.y, { width: pageWidth });
        pdf.moveDown(0.15);
      };

      const renderBullets = (items: string[], italic = false) => {
        for (const item of items) {
          ensurePageSpace(28);
          pdf
            .fillColor(slateMid)
            .font(italic ? 'Helvetica-Oblique' : 'Helvetica')
            .fontSize(8.5)
            .text(`• ${item}`, 48, pdf.y, {
              width: pageWidth - 10,
              lineGap: 1.5,
            });
          pdf.moveDown(0.18);
        }
      };

      const renderSimpleTable = (headers: string[], rows: string[][]) => {
        if (headers.length === 0 || rows.length === 0) return;
        ensurePageSpace(70);
        const colW = pageWidth / headers.length;
        const startY = pdf.y;

        pdf.rect(42, startY, pageWidth, 16).fill('#F1F5F9');
        headers.forEach((h, i) => {
          pdf
            .fillColor(slateDark)
            .font('Helvetica-Bold')
            .fontSize(7)
            .text(h, 44 + i * colW, startY + 4, {
              width: colW - 4,
              align: i === 0 ? 'left' : 'right',
            });
        });
        pdf.y = startY + 18;

        for (const row of rows) {
          ensurePageSpace(20);
          const rowY = pdf.y;
          row.forEach((cell, i) => {
            pdf
              .fillColor(slateMid)
              .font('Helvetica')
              .fontSize(7)
              .text(cell, 44 + i * colW, rowY + 2, {
                width: colW - 4,
                align: i === 0 ? 'left' : 'right',
              });
          });
          pdf
            .moveTo(42, rowY + 14)
            .lineTo(42 + pageWidth, rowY + 14)
            .lineWidth(0.4)
            .stroke('#E2E8F0');
          pdf.y = rowY + 15;
        }
        pdf.moveDown(0.4);
      };

      // Render all 14 institutional sections
      for (const section of docModel.sections) {
        ensurePageSpace(84);
        pdf
          .fillColor(slateDark)
          .font('Helvetica-Bold')
          .fontSize(11)
          .text(section.title, 42, pdf.y, { width: pageWidth });
        pdf
          .moveTo(42, pdf.y + 2)
          .lineTo(42 + pageWidth, pdf.y + 2)
          .lineWidth(0.75)
          .stroke(accentBlue);
        pdf.moveDown(0.5);

        if (section.reportedFacts.length > 0) {
          renderBlockLabel('REPORTED FACTS (VERIFIED DISCLOSURES)', '#0F766E');
          renderBullets(section.reportedFacts);
        }

        if (section.calculatedMetrics.length > 0) {
          renderBlockLabel('DETERMINISTIC CALCULATED METRICS', '#1D4ED8');
          renderBullets(section.calculatedMetrics);
        }

        if (section.tableHeaders && section.tableRows && section.tableRows.length > 0) {
          renderSimpleTable(section.tableHeaders, section.tableRows);
        }

        if (section.aiOpinions.length > 0) {
          renderBlockLabel(
            docModel.synthesisMode === 'AI_SYNTHESIS'
              ? 'AI ANALYTICAL INTERPRETATION (NON-ARITHMETIC)'
              : 'ANALYTICAL INTERPRETATION NOTICE',
            '#7C3AED',
          );
          renderBullets(section.aiOpinions, true);
        }

        pdf.moveDown(0.45);
      }

      // Page footers across all generated pages
      const range = pdf.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        pdf.switchToPage(i);
        pdf
          .fillColor(slateMuted)
          .font('Helvetica')
          .fontSize(7)
          .text(
            `INVESTOR360 | ${docModel.companyName} (${docModel.tickerLabel}) | Not investment advice · No guaranteed returns | Page ${i + 1} of ${range.count}`,
            42,
            pdf.page.height - 28,
            { width: pageWidth, align: 'center' },
          );
      }

      pdf.end();
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Failed to render research report PDF.'));
    }
  });
}
