import type {
  CompanyResearchDossierResponse,
  CriterionRating,
  EvidenceRecord,
  ResearchCompaniesListResponse,
  ResearchCompanySummary,
  ResearchCriterionKey,
} from '../types/companyResearch.ts';
import {
  computeBusinessAndManagementScores,
  type CriterionEvaluationInput,
  synthesizeFindingsFromCriteria,
} from './businessQuality.ts';
import { getDemoCompanyFinancialAnalysis, getDemoFinancialCompanies } from './demoFinancialAnalysis.ts';

interface DemoResearchSeed {
  companyId: string;
  ratings: Partial<Record<ResearchCriterionKey, CriterionRating>>;
  notes?: Partial<Record<ResearchCriterionKey, string>>;
  evidence: EvidenceRecord[];
}

function ev(
  id: string,
  criterionKey: ResearchCriterionKey,
  factSummary: string,
  sourceName: string,
  sourceDate: string,
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW',
  isGovernanceRedFlag = false,
): EvidenceRecord {
  return {
    id,
    criterionKey,
    factSummary,
    sourceName,
    sourceDate,
    sourceUrl: null,
    confidenceLevel,
    isGovernanceRedFlag,
    isVerifiedFact: true,
    origin: 'DEMO_FILING',
  };
}

const DEMO_RESEARCH_SEEDS: Record<string, DemoResearchSeed> = {
  'demo-tcs': {
    companyId: 'demo-tcs',
    ratings: {
      competitive_moat: 'STRONG',
      industry_position: 'STRONG',
      pricing_power: 'ADEQUATE',
      revenue_scalability: 'STRONG',
      capital_allocation: 'STRONG',
      promoter_holding_pledging: 'STRONG',
      management_credibility: 'STRONG',
      related_party_transactions: 'STRONG',
      auditor_integrity: 'STRONG',
      governance_controversies: 'STRONG',
      subsidiary_risks: 'ADEQUATE',
      industry_disruption: 'MIXED',
    },
    notes: {
      competitive_moat: 'Deep multi-decade core banking and enterprise transformation lock-in.',
      industry_disruption: 'Generative AI productivity gains may compress legacy T&M pricing over time.',
    },
    evidence: [
      ev('tcs-1', 'competitive_moat', 'Multi-year mission-critical BaNCS core banking & enterprise cloud contracts with top global Fortune 500 clients sustain >95% repeat business.', 'DEMO TCS Integrated Annual Report FY2026', '2026-05-18', 'HIGH'),
      ev('tcs-2', 'industry_position', 'Largest Indian IT services exporter by revenue (INR 2,71,665 Cr FY26) with industry-leading operating margins (~24.6% EBIT).', 'DEMO Ind AS Consolidated Filings FY2026', '2026-05-18', 'HIGH'),
      ev('tcs-3', 'pricing_power', 'Consolidated EBITDA margin held inside a tight 26.2%–28.3% band across 10 years despite wage inflation cycles.', 'DEMO 10-Year Financial History', '2026-05-18', 'HIGH'),
      ev('tcs-4', 'revenue_scalability', 'Zero annual revenue contraction years over 10 fiscal periods with 9.7% 10Y revenue CAGR.', 'DEMO Ind AS Annual Statements', '2026-05-18', 'HIGH'),
      ev('tcs-5', 'capital_allocation', 'ROCE >60% and >95% cumulative CFO/PAT conversion returned consistently via dividends and tender buybacks.', 'DEMO Capital Allocation Disclosure', '2026-06-12', 'HIGH'),
      ev('tcs-6', 'promoter_holding_pledging', 'Tata Sons holds 71.77% stake with 0.00% shares pledged across all disclosed SEBI Reg 31 quarters.', 'DEMO SEBI Reg 31 Q2 FY2026', '2026-10-21', 'HIGH'),
      ev('tcs-7', 'management_credibility', 'Orderly internal CEO succession and consistent margin band adherence without aggressive accounting restatements.', 'DEMO Annual Governance Report FY2026', '2026-05-18', 'HIGH'),
      ev('tcs-8', 'related_party_transactions', 'Tata brand subscription and inter-group IT services disclosures audited as arm’s-length under Audit Committee oversight.', 'DEMO Note 38 RPT Schedule FY2026', '2026-05-18', 'HIGH'),
      ev('tcs-9', 'auditor_integrity', 'Unmodified statutory audit opinion from Big-4 statutory auditor with zero CARO qualifications or resignations.', 'DEMO Independent Auditor Report FY2026', '2026-05-18', 'HIGH'),
      ev('tcs-10', 'governance_controversies', 'No unresolved SEBI enforcement actions or material promoter governance disputes reported in exchange filings.', 'DEMO Secretarial Audit MR-3 FY2026', '2026-05-18', 'MEDIUM'),
      ev('tcs-11', 'subsidiary_risks', 'Standalone contributes ~84% of consolidated revenue; foreign subsidiaries are wholly owned operating arms with minimal debt.', 'DEMO AOC-1 Subsidiary Schedule FY2026', '2026-05-18', 'HIGH'),
      ev('tcs-12', 'industry_disruption', 'Rapid GenAI coding automation and GCC insourcing by US/EU banks create medium-term seat-pricing deflation pressure.', 'DEMO Q2 FY2026 Earnings Concall', '2026-10-14', 'MEDIUM'),
    ],
  },
  'demo-kpil': {
    companyId: 'demo-kpil',
    ratings: {
      competitive_moat: 'ADEQUATE',
      industry_position: 'STRONG',
      pricing_power: 'MIXED',
      revenue_scalability: 'MIXED',
      capital_allocation: 'WEAK',
      promoter_holding_pledging: 'RED_FLAG',
      management_credibility: 'MIXED',
      related_party_transactions: 'WEAK',
      auditor_integrity: 'ADEQUATE',
      governance_controversies: 'ADEQUATE',
      subsidiary_risks: 'WEAK',
      industry_disruption: 'ADEQUATE',
    },
    notes: {
      promoter_holding_pledging: 'Promoter holding dropped from 40.6% to 37.1% with 24.8% still pledged; requires pledge release milestones.',
      capital_allocation: 'FY26 CFO turned negative (-INR 140 Cr) while working capital expanded to INR 7,480 Cr.',
    },
    evidence: [
      ev('kpil-1', 'competitive_moat', 'Pre-qualification credentials in high-voltage T&D and international EPC tenders create moderate entry barriers.', 'DEMO KPIL Annual Report FY2026', '2026-06-05', 'HIGH'),
      ev('kpil-2', 'industry_position', 'Top-tier Indian T&D and civil EPC contractor with INR 58,000+ Cr diversified order book across domestic & overseas grids.', 'DEMO Q2 FY2026 Investor Presentation', '2026-10-29', 'HIGH'),
      ev('kpil-3', 'pricing_power', 'Consolidated EBITDA margin compressed from 10.6% (FY20) to 6.6% (FY26) amid fixed-price legacy contracts.', 'DEMO 10-Year Financial History', '2026-06-05', 'HIGH'),
      ev('kpil-4', 'revenue_scalability', 'Revenue scaled 3.3x over 10Y, but working capital intensity climbed from 18.6% to 29.4% of revenue.', 'DEMO Ind AS Balance Sheet FY2026', '2026-06-05', 'HIGH'),
      ev('kpil-5', 'capital_allocation', 'Cumulative 10Y CFO/PAT lags at 0.72x with FY26 CFO turning negative (-INR 140 Cr) and gross debt rising to INR 5,580 Cr.', 'DEMO Ind AS Cash Flow Statement', '2026-06-05', 'HIGH'),
      ev('kpil-6', 'promoter_holding_pledging', 'Promoter stake declined from 40.6% to 37.1% via QIP/sales while 24.8% of promoter holding remains pledged (down from 33.4%).', 'DEMO SEBI Reg 31 Q2 FY2026', '2026-10-21', 'HIGH', true),
      ev('kpil-7', 'management_credibility', 'JMC Projects merger simplified listed structure, though working-capital and debt-reduction timelines slipped past earlier targets.', 'DEMO FY2025-26 Concall Transcripts', '2026-10-29', 'MEDIUM'),
      ev('kpil-8', 'related_party_transactions', 'Material inter-corporate advances, corporate guarantees to road SPVs, and group EPC subcontracts require close monitoring.', 'DEMO Note 42 RPT Disclosures FY2026', '2026-06-05', 'HIGH', true),
      ev('kpil-9', 'auditor_integrity', 'Unmodified audit opinion; Emphasis of Matter notes recoverability timelines on legacy road SPV receivables.', 'DEMO Statutory Auditor Report FY2026', '2026-06-05', 'HIGH'),
      ev('kpil-10', 'governance_controversies', 'No major SEBI penalty orders disclosed in the past 24 months.', 'DEMO Secretarial Compliance Report', '2026-06-05', 'MEDIUM'),
      ev('kpil-11', 'subsidiary_risks', 'Swedish Linjemontage and Brazilian Fasttel EPC subsidiaries experienced execution margin drag and local cost overruns.', 'DEMO Subsidiary AOC-1 Review FY2026', '2026-06-05', 'MEDIUM'),
      ev('kpil-12', 'industry_disruption', 'Grid renewable transmission capex provides multi-year backlog visibility, buffered from rapid tech disruption.', 'DEMO Industry Outlook Note', '2026-08-14', 'MEDIUM'),
    ],
  },
  'demo-cummins': {
    companyId: 'demo-cummins',
    ratings: {
      competitive_moat: 'STRONG',
      industry_position: 'STRONG',
      pricing_power: 'STRONG',
      revenue_scalability: 'MIXED',
      capital_allocation: 'STRONG',
      promoter_holding_pledging: 'STRONG',
      management_credibility: 'ADEQUATE',
      related_party_transactions: 'MIXED',
      auditor_integrity: 'STRONG',
      governance_controversies: 'STRONG',
      subsidiary_risks: 'ADEQUATE',
      industry_disruption: 'MIXED',
    },
    evidence: [
      ev('cum-1', 'competitive_moat', 'Parent Cummins Inc. high-horsepower diesel/gas engine IP and pan-India aftermarket service network.', 'DEMO Cummins India Annual Report FY2026', '2026-06-11', 'HIGH'),
      ev('cum-2', 'industry_position', 'Dominant domestic market leader in >500 kVA CPCB IV+ backup gensets for data centres and infrastructure.', 'DEMO Q2 FY2026 Earnings Release', '2026-11-04', 'HIGH'),
      ev('cum-3', 'pricing_power', 'CPCB IV+ emission norm transition lifted EBITDA margins from 13.4% (FY21) to 19.7% (FY26).', 'DEMO Ind AS Standalone Statements', '2026-06-11', 'HIGH'),
      ev('cum-4', 'revenue_scalability', 'Industrial & export cycles caused FY20–FY21 revenue dips before strong data-centre recovery.', 'DEMO 10-Year Financial History', '2026-06-11', 'HIGH'),
      ev('cum-5', 'capital_allocation', 'Near-zero debt, INR 2,290 Cr cash balance, and 37.5% FY26 ROCE with consistent dividend payout.', 'DEMO Balance Sheet FY2026', '2026-06-11', 'HIGH'),
      ev('cum-6', 'promoter_holding_pledging', 'Cummins Inc. holds steady 51.0% majority stake with 0.00% shares pledged.', 'DEMO SEBI Reg 31 Q2 FY2026', '2026-10-21', 'HIGH'),
      ev('cum-7', 'management_credibility', 'Conservative cash management and transparent commentary on export demand softness.', 'DEMO FY2026 Concall Review', '2026-11-04', 'MEDIUM'),
      ev('cum-8', 'related_party_transactions', 'Significant component purchases, technology royalties, and export sales routed via parent Cummins Inc. entities; minority investors monitor unlisted parent entity boundaries.', 'DEMO RPT Schedule FY2026', '2026-06-11', 'HIGH'),
      ev('cum-9', 'auditor_integrity', 'Clean unmodified audit report with zero qualifications or auditor resignations.', 'DEMO Independent Auditor Report FY2026', '2026-06-11', 'HIGH'),
      ev('cum-10', 'governance_controversies', 'No regulatory governance penalties or promoter disputes disclosed.', 'DEMO Annual Report FY2026', '2026-06-11', 'MEDIUM'),
      ev('cum-11', 'subsidiary_risks', 'JV entity Valvoline Cummins contributes steady dividend income with minimal contingent balance-sheet risk.', 'DEMO Consolidated Notes FY2026', '2026-06-11', 'HIGH'),
      ev('cum-12', 'industry_disruption', 'Long-term decarbonization and battery BESS storage gradually challenge small/mid diesel backup gensets.', 'DEMO Sector Transition Note', '2026-09-02', 'MEDIUM'),
    ],
  },
  'demo-persistent': {
    companyId: 'demo-persistent',
    ratings: {
      competitive_moat: 'ADEQUATE',
      industry_position: 'ADEQUATE',
      pricing_power: 'ADEQUATE',
      revenue_scalability: 'STRONG',
      capital_allocation: 'STRONG',
      promoter_holding_pledging: 'ADEQUATE',
      management_credibility: 'STRONG',
      related_party_transactions: 'STRONG',
      auditor_integrity: 'STRONG',
      governance_controversies: 'STRONG',
      subsidiary_risks: 'ADEQUATE',
      industry_disruption: 'MIXED',
    },
    evidence: [
      ev('pers-1', 'competitive_moat', 'Deep software product engineering heritage across BFSI, healthcare, and hyperscaler ISV partnerships.', 'DEMO Persistent Annual Report FY2026', '2026-05-22', 'HIGH'),
      ev('pers-2', 'industry_position', 'Fast-scaling mid-tier engineering R&D specialist outgrowing tier-1 IT peers in digital product engineering.', 'DEMO Q2 FY2026 Investor Deck', '2026-10-22', 'HIGH'),
      ev('pers-3', 'pricing_power', 'EBITDA margins expanded from 13.8% (FY20) to 18.2% (FY26) with rising offshore utilization.', 'DEMO 10-Year Statements', '2026-05-22', 'HIGH'),
      ev('pers-4', 'revenue_scalability', '10 consecutive years of positive revenue growth with 23.6% 5Y revenue CAGR.', 'DEMO Ind AS Consolidated Statements', '2026-05-22', 'HIGH'),
      ev('pers-5', 'capital_allocation', 'ROCE rose from 18.6% to 33.1% alongside disciplined tuck-in cloud/data acquisitions.', 'DEMO Capital Allocation Review', '2026-05-22', 'HIGH'),
      ev('pers-6', 'promoter_holding_pledging', 'Promoter stake steady at 30.48% with 0.00% pledge; ~3.9% share dilution over 5Y from broad employee ESOP grants.', 'DEMO SEBI Reg 31 Q2 FY2026', '2026-10-21', 'HIGH'),
      ev('pers-7', 'management_credibility', 'Consistent execution toward $2B revenue milestone with transparent TCV and ACV disclosures.', 'DEMO Concall Transcripts', '2026-10-22', 'HIGH'),
      ev('pers-8', 'related_party_transactions', 'Minimal non-subsidiary RPTs; compensation and ESOP trust disclosures fully detailed.', 'DEMO RPT Note FY2026', '2026-05-22', 'HIGH'),
      ev('pers-9', 'auditor_integrity', 'Clean unmodified audit report without Emphasis of Matter flags.', 'DEMO Auditor Report FY2026', '2026-05-22', 'HIGH'),
      ev('pers-10', 'governance_controversies', 'Zero governance or regulatory disputes reported.', 'DEMO Secretarial Audit FY2026', '2026-05-22', 'MEDIUM'),
      ev('pers-11', 'subsidiary_risks', 'Acquired US/European delivery subsidiaries integrated cleanly onto consolidated platform.', 'DEMO Consolidated Notes FY2026', '2026-05-22', 'MEDIUM'),
      ev('pers-12', 'industry_disruption', 'High US ISV tech-spend concentration exposes near-term deal cycles to AI engineering re-tooling.', 'DEMO Sector Risk Review', '2026-10-22', 'MEDIUM'),
    ],
  },
  'demo-bse-accelya': {
    companyId: 'demo-bse-accelya',
    ratings: {
      competitive_moat: 'STRONG',
      industry_position: 'STRONG',
      pricing_power: 'STRONG',
      revenue_scalability: 'MIXED',
      capital_allocation: 'STRONG',
      promoter_holding_pledging: 'STRONG',
      management_credibility: 'ADEQUATE',
      related_party_transactions: 'MIXED',
      auditor_integrity: 'STRONG',
      governance_controversies: 'ADEQUATE',
      subsidiary_risks: 'ADEQUATE',
      industry_disruption: 'MIXED',
    },
    evidence: [
      ev('acc-1', 'competitive_moat', 'Mission-critical airline passenger revenue accounting and NDC settlement SaaS with high switching friction.', 'DEMO Accelya Annual Report FY2026', '2026-09-12', 'HIGH'),
      ev('acc-2', 'industry_position', 'Global leader in airline back-office revenue accounting serving major full-service carriers.', 'DEMO BSE Filing FY2026', '2026-09-12', 'HIGH'),
      ev('acc-3', 'pricing_power', 'EBITDA margins consistently ~36%–37% post-pandemic recovery.', 'DEMO Ind AS Annual Statements', '2026-09-12', 'HIGH'),
      ev('acc-4', 'revenue_scalability', 'Airline passenger volume cyclicality caused a 27% FY21 drop before steady post-COVID recovery.', 'DEMO 10-Year Statements', '2026-09-12', 'HIGH'),
      ev('acc-5', 'capital_allocation', 'Debt-free balance sheet, >50% ROCE, and ~90%+ dividend payout ratio.', 'DEMO Cash Flow & Dividend History', '2026-09-12', 'HIGH'),
      ev('acc-6', 'promoter_holding_pledging', 'Private-equity-backed Accelya Group holds 74.66% (near SEBI minimum public shareholding cap) with 0.00% pledge.', 'DEMO SEBI Reg 31 Q2 FY2026', '2026-10-21', 'HIGH'),
      ev('acc-7', 'management_credibility', 'Stable dividend policy, though limited investor concall frequency on BSE-only listing.', 'DEMO BSE Corporate Filings', '2026-09-12', 'MEDIUM'),
      ev('acc-8', 'related_party_transactions', 'Substantial software R&D outsourcing and inter-company billing with global parent Accelya entities.', 'DEMO RPT Schedule FY2026', '2026-09-12', 'MEDIUM'),
      ev('acc-9', 'auditor_integrity', 'Unmodified statutory audit opinion.', 'DEMO Auditor Report FY2026', '2026-09-12', 'HIGH'),
      ev('acc-10', 'governance_controversies', 'Prior open-offer / delisting speculation periodically surfaces given 74.66% promoter ownership.', 'DEMO Exchange Disclosure Archive', '2026-08-05', 'LOW'),
      ev('acc-11', 'subsidiary_risks', 'Wholly owned UK/Americas delivery subsidiaries operate profitably without debt.', 'DEMO Consolidated Notes FY2026', '2026-09-12', 'MEDIUM'),
      ev('acc-12', 'industry_disruption', 'Global aviation downturns and airline consolidation directly impact transaction-linked pricing.', 'DEMO Annual Risk Note', '2026-09-12', 'MEDIUM'),
    ],
  },
  // Sparse / Insufficient Evidence Demonstration -> Scores MUST resolve to null (Unavailable), NEVER 0!
  'demo-missing-metrics': {
    companyId: 'demo-missing-metrics',
    ratings: {
      competitive_moat: 'MIXED',
      industry_position: 'UNAVAILABLE',
      pricing_power: 'UNAVAILABLE',
      revenue_scalability: 'UNAVAILABLE',
      capital_allocation: 'UNAVAILABLE',
      promoter_holding_pledging: 'UNAVAILABLE',
      management_credibility: 'UNAVAILABLE',
      related_party_transactions: 'UNAVAILABLE',
      auditor_integrity: 'ADEQUATE',
      governance_controversies: 'UNAVAILABLE',
      subsidiary_risks: 'UNAVAILABLE',
      industry_disruption: 'UNAVAILABLE',
    },
    notes: {
      competitive_moat: 'Recent BSE SME listing; insufficient multi-year customer concentration & moat evidence.',
    },
    evidence: [
      ev('bpf-1', 'competitive_moat', 'Operates regional precision forging plant supplying two Tier-1 domestic commercial vehicle OEMs.', 'DEMO BSE SME Red Herring Prospectus', '2025-04-12', 'LOW'),
      ev('bpf-2', 'auditor_integrity', 'FY2025 standalone audit report is unmodified; consolidated/RPT footnote granularity remains partial.', 'DEMO BSE Annual Filing (Partial)', '2025-09-18', 'MEDIUM'),
    ],
  },
};

export function getDemoResearchCompanies(): ResearchCompaniesListResponse {
  const finList = getDemoFinancialCompanies();
  const companies: ResearchCompanySummary[] = finList.companies.map((c) => {
    const seed = DEMO_RESEARCH_SEEDS[c.id];
    return {
      id: c.id,
      isin: c.isin,
      nseSymbol: c.nseSymbol,
      bseScripCode: c.bseScripCode,
      primaryExchange: c.primaryExchange,
      companyName: c.companyName,
      sector: c.sector,
      industry: c.industry,
      marketCapCategory: c.marketCapCategory,
      evidenceCount: seed?.evidence.length ?? 0,
      hasSavedAssessment: Boolean(seed),
      isDemo: true,
    };
  });

  return {
    mode: 'demo',
    databaseConnected: false,
    databaseNotice:
      'DEMO mode active — displaying illustrative NSE/BSE company quality & governance dossiers. Insufficient evidence yields Unavailable (never zero).',
    companies,
    fetchedAt: new Date().toISOString(),
  };
}

export function getDemoResearchSeed(companyId: string): DemoResearchSeed | null {
  return DEMO_RESEARCH_SEEDS[companyId] ?? null;
}

export function buildDemoCompanyResearchDossier(
  companyId: string,
  overrideInputs?: Map<ResearchCriterionKey, CriterionEvaluationInput>,
): CompanyResearchDossierResponse | null {
  const companiesRes = getDemoResearchCompanies();
  const company = companiesRes.companies.find((c) => c.id === companyId);
  if (!company) return null;

  const seed = DEMO_RESEARCH_SEEDS[companyId];
  const financialAnalysis = getDemoCompanyFinancialAnalysis(companyId, 'CONSOLIDATED');
  const annualStatements = financialAnalysis?.annualStatements ?? [];
  const shareholdingPatterns = financialAnalysis?.shareholdingPatterns ?? [];

  const inputsByKey = new Map<ResearchCriterionKey, CriterionEvaluationInput>();

  if (seed) {
    for (const [key, rating] of Object.entries(seed.ratings) as Array<
      [ResearchCriterionKey, CriterionRating]
    >) {
      inputsByKey.set(key, {
        key,
        rating,
        analystNote: seed.notes?.[key] ?? null,
        evidence: seed.evidence.filter((e) => e.criterionKey === key),
      });
    }
  }

  if (overrideInputs) {
    for (const [key, override] of overrideInputs.entries()) {
      const existing = inputsByKey.get(key);
      const mergedEvidence = [...(existing?.evidence ?? []), ...override.evidence];
      inputsByKey.set(key, {
        key,
        rating: override.rating,
        analystNote: override.analystNote ?? existing?.analystNote ?? null,
        evidence: mergedEvidence,
      });
    }
  }

  const computed = computeBusinessAndManagementScores(
    inputsByKey,
    annualStatements,
    shareholdingPatterns,
  );

  const findings = synthesizeFindingsFromCriteria(
    computed.criteria,
    computed.penaltiesApplied,
  );

  const latestFilingDate =
    computed.criteria
      .flatMap((c) => c.evidence.map((e) => e.sourceDate))
      .sort()
      .at(-1) ?? null;

  return {
    mode: 'demo',
    databaseConnected: false,
    databaseNotice: companiesRes.databaseNotice,
    storageMode: 'demo-session',
    company,
    businessQuality: computed.businessQuality,
    managementQuality: computed.managementQuality,
    penaltiesApplied: computed.penaltiesApplied,
    criteria: computed.criteria,
    strengths: findings.strengths,
    weaknesses: findings.weaknesses,
    growthDrivers: findings.growthDrivers,
    keyRisks: findings.keyRisks,
    governanceRedFlags: findings.governanceRedFlags,
    aiInterpretation: null,
    latestFilingDate,
    lastAssessedAt: overrideInputs ? new Date().toISOString() : latestFilingDate,
    fetchedAt: new Date().toISOString(),
  };
}
