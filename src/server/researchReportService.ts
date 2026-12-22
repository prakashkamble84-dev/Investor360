import crypto from 'node:crypto';
import { Type } from '@google/genai';
import type { AccountingBasis, DashboardDataMode } from '../types/market.ts';
import type {
  AiAssistantTurn,
  AiReportSynthesisContent,
  GroundedCompanyContext,
  ReportCompletenessStatus,
  ResearchReportsWorkspaceResponse,
  SavedResearchReportRecord,
  StructuredResearchReportDocument,
} from '../types/researchReport.ts';
import {
  buildGroundedContextObject,
  composeReportDocumentSections,
  renderReportMarkdown,
  renderResearchReportPdfBuffer,
  sanitizeReportFilename,
} from '../utils/researchReportEngine.ts';
import { formatExchangeIdentifier } from '../utils/formatters.ts';
import { getCompanyResearchDossier } from './companyResearchService.ts';
import {
  FinancialAnalysisNotFoundError,
  getCompanyFinancialAnalysis,
  listFinancialCompanies,
  validateAccountingBasis,
  validateCompanyId,
} from './financialAnalysisService.ts';
import { DEFAULT_GEMINI_MODEL, getGeminiClient } from './geminiClient.ts';
import { getCompanyInvestmentScoringWorkspace } from './investmentScoringService.ts';
import { getMonitoringWorkspace } from './monitoringService.ts';
import {
  executeAuthorizedServiceRoleOp,
  isSupabaseAdminConfigured,
  isUuid,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';
import { getCompanyValuationWorkspace } from './valuationService.ts';

export class ResearchReportValidationError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(errors[0] ?? 'Invalid research report request.');
    this.name = 'ResearchReportValidationError';
    this.errors = errors;
  }
}

export class ResearchReportNotFoundError extends Error {
  constructor(message = 'Research report or company record not found.') {
    super(message);
    this.name = 'ResearchReportNotFoundError';
  }
}

export class ReportGeminiNotConfiguredError extends Error {
  constructor(message = 'Gemini server integration is not configured yet.') {
    super(message);
    this.name = 'ReportGeminiNotConfiguredError';
  }
}

export class ReportGeminiUpstreamError extends Error {
  constructor(message = 'Upstream Gemini research synthesis failed.') {
    super(message);
    this.name = 'ReportGeminiUpstreamError';
  }
}

// Strictly scoped by `${principalId}:${mode}` for DEMO and workspace-passcode sessions
const workspaceSavedReports = new Map<string, SavedResearchReportRecord[]>();

export function resetResearchReportsStoreForTesting(): void {
  workspaceSavedReports.clear();
}

function storeKey(principalId: string, mode: DashboardDataMode): string {
  return `${principalId}:${mode}`;
}

function canPersistToSupabase(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
): boolean {
  return (
    mode === 'live' &&
    isSupabaseAdminConfigured() &&
    principal.provider === 'supabase' &&
    isUuid(principal.id)
  );
}

function validateReportId(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ResearchReportValidationError(['Report identifier is required.']);
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    throw new ResearchReportValidationError(['Invalid research report identifier.']);
  }
  return trimmed;
}

function mapSupabaseReportRow(
  row: {
    id: string;
    company_id: string;
    model_used: string;
    report_markdown: string;
    structured_summary: Record<string, unknown>;
    report_title: string | null;
    accounting_basis: AccountingBasis;
    data_as_of: string | null;
    completeness_status: ReportCompletenessStatus;
    created_at: string;
  },
  companyName: string,
  tickerLabel: string,
): SavedResearchReportRecord {
  const doc = row.structured_summary as unknown as StructuredResearchReportDocument;
  return {
    id: row.id,
    companyId: row.company_id,
    companyName: doc?.companyName ?? companyName,
    tickerLabel: doc?.tickerLabel ?? tickerLabel,
    reportTitle: row.report_title ?? doc?.reportTitle ?? `${companyName} Equity Research Report`,
    accountingBasis: row.accounting_basis ?? 'CONSOLIDATED',
    dataAsOfDate: row.data_as_of ?? doc?.dataAsOfDate ?? null,
    completenessStatus: row.completeness_status ?? doc?.completenessStatus ?? 'PARTIAL',
    modelUsed: row.model_used,
    reportMarkdown: row.report_markdown,
    document: doc,
    createdAt: row.created_at,
    isDemo: false,
  };
}

async function loadSavedReportsForPrincipal(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
): Promise<SavedResearchReportRecord[]> {
  if (canPersistToSupabase(principal, mode)) {
    return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const [reportsRes, companiesRes] = await Promise.all([
        client
          .from('ai_research_reports')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(60),
        client
          .from('companies')
          .select('id, company_name, nse_symbol, bse_scrip_code')
          .limit(500),
      ]);

      if (reportsRes.error) {
        throw new Error(`Failed to load saved research reports: ${reportsRes.error.message}`);
      }

      const compMap = new Map((companiesRes.data ?? []).map((c) => [c.id, c]));
      return (reportsRes.data ?? []).map((row) => {
        const comp = compMap.get(row.company_id);
        const ticker = comp?.nse_symbol ?? comp?.bse_scrip_code ?? row.company_id;
        return mapSupabaseReportRow(
          row,
          comp?.company_name ?? 'Unknown Company',
          ticker,
        );
      });
    });
  }

  return workspaceSavedReports.get(storeKey(principal.id, mode)) ?? [];
}

async function assembleGroundedCompanyContext(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
  companyId: string,
  basis: AccountingBasis,
): Promise<GroundedCompanyContext> {
  const [financialAnalysis, qualityDossier, valuationWorkspace, scoringWorkspace, monitoringWs] =
    await Promise.all([
      getCompanyFinancialAnalysis(principal, mode, companyId, basis).catch((err) => {
        if (err instanceof FinancialAnalysisNotFoundError) {
          throw new ResearchReportNotFoundError(err.message);
        }
        throw err;
      }),
      getCompanyResearchDossier(principal, mode, companyId),
      getCompanyValuationWorkspace(principal, mode, companyId, basis),
      getCompanyInvestmentScoringWorkspace(principal, mode, companyId, basis),
      getMonitoringWorkspace(principal, mode),
    ]);

  const recentAnnouncements = monitoringWs.announcements.filter(
    (a) => a.companyId === companyId,
  );

  return buildGroundedContextObject({
    financialAnalysis,
    qualityDossier,
    valuationWorkspace,
    scoringWorkspace,
    recentAnnouncements,
  });
}

export async function getResearchReportsWorkspace(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId?: unknown,
  rawBasis?: unknown,
): Promise<ResearchReportsWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const [companiesList, savedReports] = await Promise.all([
    listFinancialCompanies(principal, mode),
    loadSavedReportsForPrincipal(principal, mode),
  ]);

  let requestedBasis: AccountingBasis = 'CONSOLIDATED';
  try {
    requestedBasis = validateAccountingBasis(rawBasis);
  } catch (err) {
    throw new ResearchReportValidationError([
      err instanceof Error ? err.message : 'Invalid accounting basis.',
    ]);
  }

  let selectedCompanyId: string | null = null;
  if (typeof rawCompanyId === 'string' && rawCompanyId.trim()) {
    selectedCompanyId = validateCompanyId(rawCompanyId);
  } else if (companiesList.companies.length > 0) {
    selectedCompanyId = companiesList.companies[0].id;
  }

  let context: GroundedCompanyContext | null = null;
  if (selectedCompanyId) {
    const existsInList = companiesList.companies.some((c) => c.id === selectedCompanyId);
    if (existsInList) {
      context = await assembleGroundedCompanyContext(
        principal,
        mode,
        selectedCompanyId,
        requestedBasis,
      );
    } else if (typeof rawCompanyId === 'string' && rawCompanyId.trim()) {
      throw new ResearchReportNotFoundError('Requested company was not found in active catalog.');
    }
  }

  return {
    mode,
    databaseConnected: companiesList.databaseConnected,
    databaseNotice: companiesList.databaseNotice,
    storageMode: canPersistToSupabase(principal, mode)
      ? 'supabase'
      : mode === 'demo'
        ? 'demo-session'
        : 'workspace-session',
    companies: companiesList.companies,
    selectedCompanyId,
    context,
    savedReports,
    fetchedAt: new Date().toISOString(),
  };
}

export async function askResearchAssistant(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawBody: unknown,
): Promise<AiAssistantTurn> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new ResearchReportValidationError(['Research assistant request must be a JSON object.']);
  }
  const body = rawBody as Record<string, unknown>;

  let companyId: string;
  let basis: AccountingBasis;
  try {
    companyId = validateCompanyId(body.companyId);
    basis = validateAccountingBasis(body.accountingBasis);
  } catch (err) {
    throw new ResearchReportValidationError([
      err instanceof Error ? err.message : 'Invalid company or accounting basis.',
    ]);
  }

  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (question.length < 6 || question.length > 1500) {
    throw new ResearchReportValidationError([
      'Research question must be between 6 and 1500 characters.',
    ]);
  }

  const context = await assembleGroundedCompanyContext(principal, mode, companyId, basis);

  const ai = getGeminiClient();
  if (!ai) {
    throw new ReportGeminiNotConfiguredError(
      'Gemini server integration is not configured yet. Configure GEMINI_API_KEY in Settings > Secrets to query the AI Research Assistant.',
    );
  }

  let parsed: {
    answerMarkdown?: string;
    reportedFactsCited?: string[];
    calculatedMetricsCited?: string[];
    aiOpinions?: string[];
    sourceCitations?: string[];
    dataGapsNoted?: string[];
  };

  try {
    const response = await ai.models.generateContent({
      model: DEFAULT_GEMINI_MODEL,
      contents: [
        context.promptDigestMarkdown,
        '',
        `ANALYST QUESTION: ${question}`,
        '',
        'Instructions: Answer the question grounded ONLY in the verified dossier above. Strictly separate reported facts, calculated deterministic metrics, and your analytical opinions. Cite sources and dates from the dossier. Highlight any missing, stale, or conflicting data. Never invent share prices, financial numbers, announcements, or citations, and never guarantee future returns.',
      ].join('\n'),
      config: {
        systemInstruction:
          'You are an institutional Indian equity research assistant for NSE/BSE long-term fundamental analysis. Never perform independent financial calculations or invent numbers; interpret only the verified figures and disclosures supplied in the user dossier.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            answerMarkdown: {
              type: Type.STRING,
              description: 'Balanced, clear multi-paragraph executive answer grounded in the dossier.',
            },
            reportedFactsCited: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Exact verified facts or filings referenced from the dossier.',
            },
            calculatedMetricsCited: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Deterministic financial ratios, intrinsic values, or pillar scores cited.',
            },
            aiOpinions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Qualitative interpretations or judgment calls explicitly labeled as opinions.',
            },
            sourceCitations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Source names and dates supporting the claims.',
            },
            dataGapsNoted: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Any missing, stale, or conflicting figures relevant to the question.',
            },
          },
          required: [
            'answerMarkdown',
            'reportedFactsCited',
            'calculatedMetricsCited',
            'aiOpinions',
            'sourceCitations',
            'dataGapsNoted',
          ],
        },
      },
    });

    parsed = JSON.parse((response.text ?? '{}').trim()) as typeof parsed;
  } catch (err) {
    throw new ReportGeminiUpstreamError(
      err instanceof Error ? err.message : 'Upstream Gemini assistant request failed.',
    );
  }

  const answerMarkdown = (parsed.answerMarkdown ?? '').trim();
  if (!answerMarkdown) {
    throw new ReportGeminiUpstreamError('Gemini returned an empty assistant response.');
  }

  return {
    id: crypto.randomUUID(),
    question,
    answerMarkdown,
    reportedFactsCited: Array.isArray(parsed.reportedFactsCited)
      ? parsed.reportedFactsCited.slice(0, 8)
      : [],
    calculatedMetricsCited: Array.isArray(parsed.calculatedMetricsCited)
      ? parsed.calculatedMetricsCited.slice(0, 8)
      : [],
    aiOpinions: Array.isArray(parsed.aiOpinions) ? parsed.aiOpinions.slice(0, 6) : [],
    sourceCitations: Array.isArray(parsed.sourceCitations)
      ? parsed.sourceCitations.slice(0, 8)
      : [],
    dataGapsNoted: Array.isArray(parsed.dataGapsNoted) ? parsed.dataGapsNoted.slice(0, 6) : [],
    modelUsed: DEFAULT_GEMINI_MODEL,
    generatedAt: new Date().toISOString(),
  };
}

export async function generateAndSaveResearchReport(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawBody: unknown,
): Promise<{
  report: SavedResearchReportRecord;
  savedReports: SavedResearchReportRecord[];
}> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new ResearchReportValidationError(['Generate report payload must be a JSON object.']);
  }
  const body = rawBody as Record<string, unknown>;

  let companyId: string;
  let basis: AccountingBasis;
  try {
    companyId = validateCompanyId(body.companyId);
    basis = validateAccountingBasis(body.accountingBasis);
  } catch (err) {
    throw new ResearchReportValidationError([
      err instanceof Error ? err.message : 'Invalid company or accounting basis.',
    ]);
  }

  const includeAiSynthesis = body.includeAiSynthesis !== false;
  const customThesisFocus =
    typeof body.thesisFocus === 'string' ? body.thesisFocus.trim().slice(0, 500) : '';

  const context = await assembleGroundedCompanyContext(principal, mode, companyId, basis);

  let aiSynthesis: AiReportSynthesisContent | null = null;
  let modelUsed = 'deterministic-fact-pack';

  if (includeAiSynthesis) {
    const ai = getGeminiClient();
    if (!ai) {
      throw new ReportGeminiNotConfiguredError(
        'Gemini server integration is not configured yet. Configure GEMINI_API_KEY in Settings > Secrets, or use "Export Fact-Pack Report" for a deterministic 14-section dossier PDF.',
      );
    }

    try {
      const response = await ai.models.generateContent({
        model: DEFAULT_GEMINI_MODEL,
        contents: [
          context.promptDigestMarkdown,
          customThesisFocus ? `\nANALYST FOCUS NOTE: ${customThesisFocus}` : '',
          '\nGenerate balanced institutional qualitative interpretations for each report section strictly from the verified facts and deterministic metrics above. Never alter numbers, never calculate new financials, never invent citations, and never promise future returns.',
        ].join('\n'),
        config: {
          systemInstruction:
            'You are an institutional Indian equity research director writing structured research notes on NSE/BSE companies. Interpret verified data objectively, highlight risks/governance flags, and clearly avoid return guarantees.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: { type: Type.STRING },
              businessModelAndMoatNarrative: { type: Type.STRING },
              managementAndGovernanceNarrative: { type: Type.STRING },
              financialAndStrengthNarrative: { type: Type.STRING },
              industryAndCompetitiveNarrative: { type: Type.STRING },
              valuationAndMosNarrative: { type: Type.STRING },
              threeScoresInterpretation: { type: Type.STRING },
              bullCaseThesis: { type: Type.ARRAY, items: { type: Type.STRING } },
              bearCaseRisks: { type: Type.ARRAY, items: { type: Type.STRING } },
              recentAnnouncementsImpact: { type: Type.STRING },
              finalResearchConclusion: { type: Type.STRING },
            },
            required: [
              'executiveSummary',
              'businessModelAndMoatNarrative',
              'managementAndGovernanceNarrative',
              'financialAndStrengthNarrative',
              'industryAndCompetitiveNarrative',
              'valuationAndMosNarrative',
              'threeScoresInterpretation',
              'bullCaseThesis',
              'bearCaseRisks',
              'recentAnnouncementsImpact',
              'finalResearchConclusion',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<AiReportSynthesisContent>;
      aiSynthesis = {
        executiveSummary: parsed.executiveSummary?.trim() || 'Synthesis unavailable.',
        businessModelAndMoatNarrative:
          parsed.businessModelAndMoatNarrative?.trim() || 'Synthesis unavailable.',
        managementAndGovernanceNarrative:
          parsed.managementAndGovernanceNarrative?.trim() || 'Synthesis unavailable.',
        financialAndStrengthNarrative:
          parsed.financialAndStrengthNarrative?.trim() || 'Synthesis unavailable.',
        industryAndCompetitiveNarrative:
          parsed.industryAndCompetitiveNarrative?.trim() || 'Synthesis unavailable.',
        valuationAndMosNarrative:
          parsed.valuationAndMosNarrative?.trim() || 'Synthesis unavailable.',
        threeScoresInterpretation:
          parsed.threeScoresInterpretation?.trim() || 'Synthesis unavailable.',
        bullCaseThesis: Array.isArray(parsed.bullCaseThesis)
          ? parsed.bullCaseThesis.slice(0, 5)
          : [],
        bearCaseRisks: Array.isArray(parsed.bearCaseRisks)
          ? parsed.bearCaseRisks.slice(0, 5)
          : [],
        recentAnnouncementsImpact:
          parsed.recentAnnouncementsImpact?.trim() || 'No material announcement commentary.',
        finalResearchConclusion:
          parsed.finalResearchConclusion?.trim() || 'Balanced conclusion unavailable.',
      };
      modelUsed = DEFAULT_GEMINI_MODEL;
    } catch (err) {
      throw new ReportGeminiUpstreamError(
        err instanceof Error ? err.message : 'Upstream Gemini report synthesis failed.',
      );
    }
  }

  const generatedAt = new Date().toISOString();
  const document = composeReportDocumentSections({
    context,
    aiSynthesis,
    modelUsed,
    generatedAt,
  });
  const reportMarkdown = renderReportMarkdown(document);
  const tickerLabel = formatExchangeIdentifier(
    context.company.primaryExchange,
    context.company.nseSymbol,
    context.company.bseScripCode,
  );

  let savedReport: SavedResearchReportRecord;

  if (canPersistToSupabase(principal, mode)) {
    savedReport = await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const insertRes = await client
        .from('ai_research_reports')
        .insert({
          user_id: user.id,
          company_id: context.company.id,
          model_used: modelUsed,
          prompt_context: context.promptDigestMarkdown.slice(0, 12000),
          report_markdown: reportMarkdown,
          structured_summary: document as unknown as Record<string, unknown>,
          report_title: document.reportTitle,
          accounting_basis: document.accountingBasis,
          data_as_of: document.dataAsOfDate,
          completeness_status: document.completenessStatus,
          created_at: generatedAt,
        })
        .select('*')
        .single();

      if (insertRes.error || !insertRes.data) {
        throw new Error(
          `Failed to save research report: ${insertRes.error?.message ?? 'Unknown error'}`,
        );
      }

      return mapSupabaseReportRow(
        insertRes.data,
        context.company.companyName,
        tickerLabel,
      );
    });
  } else {
    savedReport = {
      id: `rpt_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      companyId: context.company.id,
      companyName: context.company.companyName,
      tickerLabel,
      reportTitle: document.reportTitle,
      accountingBasis: document.accountingBasis,
      dataAsOfDate: document.dataAsOfDate,
      completenessStatus: document.completenessStatus,
      modelUsed,
      reportMarkdown,
      document,
      createdAt: generatedAt,
      isDemo: mode === 'demo',
    };
    const key = storeKey(principal.id, mode);
    const current = workspaceSavedReports.get(key) ?? [];
    workspaceSavedReports.set(key, [savedReport, ...current].slice(0, 60));
  }

  const savedReports = await loadSavedReportsForPrincipal(principal, mode);
  return { report: savedReport, savedReports };
}

export async function getSavedReportPdf(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawReportId: unknown,
): Promise<{ pdfBuffer: Buffer; filename: string }> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const reportId = validateReportId(rawReportId);
  const savedReports = await loadSavedReportsForPrincipal(principal, mode);
  const found = savedReports.find((r) => r.id === reportId);
  if (!found || !found.document) {
    throw new ResearchReportNotFoundError('Saved research report not found for this user.');
  }

  const pdfBuffer = await renderResearchReportPdfBuffer(found.document);
  const filename = sanitizeReportFilename(found.tickerLabel, found.id);
  return { pdfBuffer, filename };
}

export async function deleteSavedResearchReport(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawReportId: unknown,
): Promise<{ deletedId: string; savedReports: SavedResearchReportRecord[] }> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const reportId = validateReportId(rawReportId);

  if (canPersistToSupabase(principal, mode)) {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const delRes = await client
        .from('ai_research_reports')
        .delete()
        .eq('id', reportId)
        .eq('user_id', user.id)
        .select('id');

      if (delRes.error) {
        throw new Error(`Failed to delete research report: ${delRes.error.message}`);
      }
      if (!delRes.data || delRes.data.length === 0) {
        throw new ResearchReportNotFoundError('Saved research report not found.');
      }
    });
  } else {
    const key = storeKey(principal.id, mode);
    const current = workspaceSavedReports.get(key) ?? [];
    if (!current.some((r) => r.id === reportId)) {
      throw new ResearchReportNotFoundError('Saved research report not found.');
    }
    workspaceSavedReports.set(
      key,
      current.filter((r) => r.id !== reportId),
    );
  }

  const savedReports = await loadSavedReportsForPrincipal(principal, mode);
  return { deletedId: reportId, savedReports };
}
