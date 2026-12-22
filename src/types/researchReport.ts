import type { AccountingBasis, DashboardDataMode } from './market.ts';
import type {
  CompanyFinancialAnalysisResponse,
  FinancialCompanySummary,
} from './financialAnalysis.ts';
import type { CompanyResearchDossierResponse } from './companyResearch.ts';
import type { CompanyValuationWorkspaceResponse } from './valuation.ts';
import type { CompanyInvestmentScoringResponse } from './investmentScoring.ts';
import type { CorporateAnnouncementRecord } from './monitoring.ts';

export type ReportCompletenessStatus = 'COMPLETE' | 'PARTIAL' | 'LIMITED';

export type DataWarningSeverity = 'CRITICAL' | 'WARNING' | 'INFO';

export type DataWarningKind = 'MISSING' | 'STALE' | 'CONFLICTING';

export interface ResearchDataWarning {
  code: string;
  kind: DataWarningKind;
  severity: DataWarningSeverity;
  title: string;
  detail: string;
}

export interface GroundedSourceCitation {
  id: string;
  domain:
    | 'MARKET_PRICE'
    | 'FINANCIAL_STATEMENTS'
    | 'SHAREHOLDING'
    | 'RESEARCH_EVIDENCE'
    | 'CORPORATE_ANNOUNCEMENT';
  sourceName: string;
  sourceDate: string | null;
  reference: string | null;
}

export interface GroundedCompanyContext {
  company: FinancialCompanySummary;
  requestedBasis: AccountingBasis;
  activeBasis: AccountingBasis;
  availableBases: AccountingBasis[];
  basisNotice: string | null;
  completenessStatus: ReportCompletenessStatus;
  dataAsOfDate: string | null;
  dataWarnings: ResearchDataWarning[];
  citations: GroundedSourceCitation[];
  financialAnalysis: CompanyFinancialAnalysisResponse;
  qualityDossier: CompanyResearchDossierResponse;
  valuationWorkspace: CompanyValuationWorkspaceResponse;
  scoringWorkspace: CompanyInvestmentScoringResponse;
  recentAnnouncements: CorporateAnnouncementRecord[];
  promptDigestMarkdown: string;
}

export interface AiAssistantTurn {
  id: string;
  question: string;
  answerMarkdown: string;
  reportedFactsCited: string[];
  calculatedMetricsCited: string[];
  aiOpinions: string[];
  sourceCitations: string[];
  dataGapsNoted: string[];
  modelUsed: string;
  generatedAt: string;
}

export interface AiReportSynthesisContent {
  executiveSummary: string;
  businessModelAndMoatNarrative: string;
  managementAndGovernanceNarrative: string;
  financialAndStrengthNarrative: string;
  industryAndCompetitiveNarrative: string;
  valuationAndMosNarrative: string;
  threeScoresInterpretation: string;
  bullCaseThesis: string[];
  bearCaseRisks: string[];
  recentAnnouncementsImpact: string;
  finalResearchConclusion: string;
}

export interface ReportSectionContent {
  sectionNumber: number;
  id: string;
  title: string;
  reportedFacts: string[];
  calculatedMetrics: string[];
  aiOpinions: string[];
  tableHeaders?: string[];
  tableRows?: string[][];
}

export interface StructuredResearchReportDocument {
  version: 1;
  reportTitle: string;
  companyId: string;
  companyName: string;
  tickerLabel: string;
  isin: string;
  sector: string;
  industry: string;
  accountingBasis: AccountingBasis;
  generatedAt: string;
  dataAsOfDate: string | null;
  completenessStatus: ReportCompletenessStatus;
  synthesisMode: 'AI_SYNTHESIS' | 'DETERMINISTIC_FACT_PACK';
  modelUsed: string;
  methodologyNote: string;
  disclaimer: string;
  keySnapshot: {
    lastPriceInr: number | null;
    priceDataTier: string;
    marketCapCr: number | null;
    compositeScore: number;
    rating: string;
    businessQualityScore: number;
    financialStrengthScore: number;
    valuationAttractivenessScore: number;
    baseIntrinsicValueInr: number | null;
    baseMarginOfSafetyPct: number | null;
    valuationVerdict: string;
  };
  dataWarnings: ResearchDataWarning[];
  citations: GroundedSourceCitation[];
  sections: ReportSectionContent[];
}

export interface SavedResearchReportRecord {
  id: string;
  companyId: string;
  companyName: string;
  tickerLabel: string;
  reportTitle: string;
  accountingBasis: AccountingBasis;
  dataAsOfDate: string | null;
  completenessStatus: ReportCompletenessStatus;
  modelUsed: string;
  reportMarkdown: string;
  document: StructuredResearchReportDocument;
  createdAt: string;
  isDemo: boolean;
}

export interface ResearchReportsWorkspaceResponse {
  mode: DashboardDataMode;
  databaseConnected: boolean;
  databaseNotice: string | null;
  storageMode: 'supabase' | 'workspace-session' | 'demo-session';
  companies: FinancialCompanySummary[];
  selectedCompanyId: string | null;
  context: GroundedCompanyContext | null;
  savedReports: SavedResearchReportRecord[];
  fetchedAt: string;
}
