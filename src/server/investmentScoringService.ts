import crypto from 'node:crypto';
import { Type } from '@google/genai';
import type { AccountingBasis, DashboardDataMode } from '../types/market.ts';
import type {
  AiScoringExplanation,
  CompanyInvestmentScoringResponse,
  InvestmentRating,
  InvestmentScoreEvaluation,
  SavedInvestmentScoreRecord,
  ScoringCompaniesListResponse,
  ScoringWeightsConfig,
} from '../types/investmentScoring.ts';
import {
  computeIntegratedInvestmentScore,
  DEFAULT_SCORING_WEIGHTS,
  validateScoringWeightsConfig,
} from '../utils/investmentScoring.ts';
import { getCompanyResearchDossier } from './companyResearchService.ts';
import {
  getCompanyFinancialAnalysis,
  listFinancialCompanies,
  validateAccountingBasis,
  validateCompanyId,
} from './financialAnalysisService.ts';
import { DEFAULT_GEMINI_MODEL, getGeminiClient } from './geminiClient.ts';
import {
  executeAuthorizedServiceRoleOp,
  isSupabaseAdminConfigured,
  isUuid,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';
import { getCompanyValuationWorkspace } from './valuationService.ts';

export class InvestmentScoringValidationError extends Error {
  errors: string[];
  constructor(errors: string[]) {
    super(errors[0] ?? 'Invalid investment scoring request.');
    this.name = 'InvestmentScoringValidationError';
    this.errors = errors;
  }
}

export class InvestmentScoringNotFoundError extends Error {
  constructor(message = 'Investment scoring record or company not found.') {
    super(message);
    this.name = 'InvestmentScoringNotFoundError';
  }
}

export class ScoringGeminiNotConfiguredError extends Error {
  constructor(message = 'Gemini server integration is not configured yet.') {
    super(message);
    this.name = 'ScoringGeminiNotConfiguredError';
  }
}

export class ScoringGeminiUpstreamError extends Error {
  constructor(message = 'Upstream Gemini score explanation failed.') {
    super(message);
    this.name = 'ScoringGeminiUpstreamError';
  }
}

const workspaceSavedScores = new Map<string, SavedInvestmentScoreRecord[]>();
const workspaceAiExplanations = new Map<string, AiScoringExplanation>();

export function resetInvestmentScoringStoreForTesting(): void {
  workspaceSavedScores.clear();
  workspaceAiExplanations.clear();
}

function storeKey(principalId: string, mode: DashboardDataMode): string {
  return `${principalId}:${mode}`;
}

function explanationKey(
  principalId: string,
  mode: DashboardDataMode,
  companyId: string,
  basis: AccountingBasis,
): string {
  return `${principalId}:${mode}:${companyId}:${basis}`;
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

function parseNumeric(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : null;
}

function mapSupabaseScoreRow(
  row: {
    id: string;
    company_id: string;
    business_quality_score: number | null;
    capital_allocation_score: number | null;
    balance_sheet_score: number | null;
    governance_score: number | null;
    valuation_comfort_score: number | null;
    composite_score: number | null;
    rubric_notes: unknown;
    scored_at: string;
  },
  companyName: string,
  tickerLabel: string,
): SavedInvestmentScoreRecord {
  const notes =
    row.rubric_notes && typeof row.rubric_notes === 'object' && !Array.isArray(row.rubric_notes)
      ? (row.rubric_notes as Record<string, unknown>)
      : {};

  const evaluation = notes.evaluationSnapshot as InvestmentScoreEvaluation;
  const rating: InvestmentRating =
    notes.rating === 'Strong' ||
    notes.rating === 'Good' ||
    notes.rating === 'Average' ||
    notes.rating === 'Weak' ||
    notes.rating === 'Avoid'
      ? notes.rating
      : 'Average';

  const weights =
    notes.weights && typeof notes.weights === 'object'
      ? (notes.weights as ScoringWeightsConfig)
      : DEFAULT_SCORING_WEIGHTS;

  return {
    id: row.id,
    companyId: row.company_id,
    companyName,
    tickerLabel,
    accountingBasis:
      notes.accountingBasis === 'STANDALONE' ? 'STANDALONE' : 'CONSOLIDATED',
    businessQualityScore: parseNumeric(row.business_quality_score) ?? 0,
    financialStrengthScore:
      parseNumeric(notes.financialStrengthScore) ??
      evaluation?.financialStrength?.score ??
      0,
    valuationAttractivenessScore: parseNumeric(row.valuation_comfort_score) ?? 0,
    governanceScore: parseNumeric(row.governance_score) ?? 0,
    capitalAllocationScore: parseNumeric(row.capital_allocation_score) ?? 0,
    balanceSheetScore: parseNumeric(row.balance_sheet_score) ?? 0,
    compositeScore: parseNumeric(row.composite_score) ?? 0,
    totalPenaltyPoints: parseNumeric(notes.totalPenaltyPoints) ?? 0,
    rating,
    weights,
    overallDataCoveragePct: parseNumeric(notes.overallDataCoveragePct) ?? 0,
    analystThesisNote:
      typeof notes.analystThesisNote === 'string' ? notes.analystThesisNote : null,
    evaluationSnapshot: evaluation,
    scoredAt: row.scored_at,
    isDemo: false,
  };
}

async function loadSavedScoresForPrincipal(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
): Promise<SavedInvestmentScoreRecord[]> {
  if (canPersistToSupabase(principal, mode)) {
    return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const [scoresRes, companiesRes] = await Promise.all([
        client
          .from('investment_scores')
          .select('*')
          .eq('user_id', user.id)
          .order('scored_at', { ascending: false })
          .limit(100),
        client
          .from('companies')
          .select('id, company_name, nse_symbol, bse_scrip_code')
          .limit(500),
      ]);

      if (scoresRes.error) {
        throw new Error(`Failed to read investment scores: ${scoresRes.error.message}`);
      }

      const companyById = new Map((companiesRes.data ?? []).map((c) => [c.id, c]));
      return (scoresRes.data ?? []).map((row) => {
        const comp = companyById.get(row.company_id);
        const ticker = comp?.nse_symbol ?? comp?.bse_scrip_code ?? row.company_id;
        return mapSupabaseScoreRow(
          row,
          comp?.company_name ?? 'Unknown Company',
          ticker,
        );
      });
    });
  }

  return workspaceSavedScores.get(storeKey(principal.id, mode)) ?? [];
}

export async function listScoringCompanies(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<ScoringCompaniesListResponse> {
  return listFinancialCompanies(principal, mode);
}

export async function getCompanyInvestmentScoringWorkspace(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
  rawBasis: unknown,
  rawWeights?: unknown,
): Promise<CompanyInvestmentScoringResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  let companyId: string;
  let basis: AccountingBasis;
  try {
    companyId = validateCompanyId(rawCompanyId);
    basis = validateAccountingBasis(rawBasis);
  } catch (err) {
    throw new InvestmentScoringValidationError([
      err instanceof Error ? err.message : 'Invalid scoring query parameter.',
    ]);
  }

  let weights = DEFAULT_SCORING_WEIGHTS;
  if (rawWeights !== undefined) {
    const check = validateScoringWeightsConfig(rawWeights);
    if (!check.valid) {
      throw new InvestmentScoringValidationError(check.errors);
    }
    weights = check.weights;
  }

  const [analysis, dossier, valuationWs, savedScores] = await Promise.all([
    getCompanyFinancialAnalysis(principal, mode, companyId, basis).catch((err) => {
      throw new InvestmentScoringNotFoundError(
        err instanceof Error ? err.message : 'Company financials not found.',
      );
    }),
    getCompanyResearchDossier(principal, mode, companyId).catch((err) => {
      throw new InvestmentScoringNotFoundError(
        err instanceof Error ? err.message : 'Company research dossier not found.',
      );
    }),
    getCompanyValuationWorkspace(principal, mode, companyId, basis).catch((err) => {
      throw new InvestmentScoringNotFoundError(
        err instanceof Error ? err.message : 'Company valuation workspace not found.',
      );
    }),
    loadSavedScoresForPrincipal(principal, mode),
  ]);

  const evaluation = computeIntegratedInvestmentScore({
    dossier,
    analysis,
    benchmarks: valuationWs.benchmarks,
    fcfAnalysis: valuationWs.fcfAnalysis,
    valuationCalc: valuationWs.calculation,
    weights,
  });

  const aiExplanation =
    workspaceAiExplanations.get(
      explanationKey(principal.id, mode, companyId, analysis.activeBasis),
    ) ?? null;

  return {
    mode,
    databaseConnected: analysis.databaseConnected,
    databaseNotice: analysis.databaseNotice,
    storageMode: canPersistToSupabase(principal, mode)
      ? 'supabase'
      : mode === 'demo'
        ? 'demo-session'
        : 'workspace-session',
    company: analysis.company,
    requestedBasis: analysis.requestedBasis,
    activeBasis: analysis.activeBasis,
    availableBases: analysis.availableBases,
    basisNotice: analysis.basisNotice,
    evaluation,
    aiExplanation,
    savedScores,
    fetchedAt: new Date().toISOString(),
  };
}

export async function evaluateCompanyScoreWithWeights(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
  rawBody: unknown,
): Promise<InvestmentScoreEvaluation> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new InvestmentScoringValidationError(['Evaluation payload must be a JSON object.']);
  }
  const body = rawBody as Record<string, unknown>;
  const ws = await getCompanyInvestmentScoringWorkspace(
    principal,
    mode,
    rawCompanyId,
    body.accountingBasis,
    body.weights ?? DEFAULT_SCORING_WEIGHTS,
  );
  return ws.evaluation;
}

export async function saveCompanyInvestmentScore(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
  rawBody: unknown,
): Promise<{
  savedScore: SavedInvestmentScoreRecord;
  savedScores: SavedInvestmentScoreRecord[];
}> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new InvestmentScoringValidationError(['Save payload must be a JSON object.']);
  }
  const body = rawBody as Record<string, unknown>;
  const analystThesisNote =
    typeof body.analystThesisNote === 'string' && body.analystThesisNote.trim()
      ? body.analystThesisNote.trim().slice(0, 400)
      : null;

  const ws = await getCompanyInvestmentScoringWorkspace(
    principal,
    mode,
    rawCompanyId,
    body.accountingBasis,
    body.weights ?? DEFAULT_SCORING_WEIGHTS,
  );

  const evalResult = ws.evaluation;
  const nowIso = new Date().toISOString();
  const ticker = ws.company.nseSymbol ?? ws.company.bseScripCode ?? ws.company.id;

  const rubricNotes = {
    version: 1,
    accountingBasis: ws.activeBasis,
    financialStrengthScore: evalResult.financialStrength.score,
    rating: evalResult.rating,
    totalPenaltyPoints: evalResult.totalPenaltyPoints,
    weights: evalResult.weights,
    overallDataCoveragePct: evalResult.overallDataCoveragePct,
    analystThesisNote,
    evaluationSnapshot: evalResult,
  };

  if (canPersistToSupabase(principal, mode)) {
    const saved = await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const insertRes = await client
        .from('investment_scores')
        .insert({
          user_id: user.id,
          company_id: ws.company.id,
          business_quality_score: evalResult.businessQuality.score,
          capital_allocation_score: evalResult.capitalAllocationSubScore,
          balance_sheet_score: evalResult.balanceSheetSubScore,
          governance_score: evalResult.governanceSubScore,
          valuation_comfort_score: evalResult.valuationAttractiveness.score,
          composite_score: evalResult.compositeScore,
          rubric_notes: rubricNotes as unknown as Record<string, unknown>,
          scored_at: nowIso,
        })
        .select('*')
        .single();

      if (insertRes.error || !insertRes.data) {
        throw new Error(
          `Failed to persist investment score: ${insertRes.error?.message ?? 'Unknown DB error'}`,
        );
      }

      return mapSupabaseScoreRow(insertRes.data, ws.company.companyName, ticker);
    });

    const savedScores = await loadSavedScoresForPrincipal(principal, mode);
    return { savedScore: saved, savedScores };
  }

  const record: SavedInvestmentScoreRecord = {
    id: crypto.randomUUID(),
    companyId: ws.company.id,
    companyName: ws.company.companyName,
    tickerLabel: ticker,
    accountingBasis: ws.activeBasis,
    businessQualityScore: evalResult.businessQuality.score,
    financialStrengthScore: evalResult.financialStrength.score,
    valuationAttractivenessScore: evalResult.valuationAttractiveness.score,
    governanceScore: evalResult.governanceSubScore,
    capitalAllocationScore: evalResult.capitalAllocationSubScore,
    balanceSheetScore: evalResult.balanceSheetSubScore,
    compositeScore: evalResult.compositeScore,
    totalPenaltyPoints: evalResult.totalPenaltyPoints,
    rating: evalResult.rating,
    weights: evalResult.weights,
    overallDataCoveragePct: evalResult.overallDataCoveragePct,
    analystThesisNote,
    evaluationSnapshot: evalResult,
    scoredAt: nowIso,
    isDemo: mode === 'demo',
  };

  const key = storeKey(principal.id, mode);
  const existing = workspaceSavedScores.get(key) ?? [];
  const next = [record, ...existing].slice(0, 50);
  workspaceSavedScores.set(key, next);
  return { savedScore: record, savedScores: next };
}

export async function deleteSavedInvestmentScore(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawScoreId: unknown,
): Promise<{ deletedId: string; savedScores: SavedInvestmentScoreRecord[] }> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (typeof rawScoreId !== 'string' || !rawScoreId.trim()) {
    throw new InvestmentScoringValidationError(['Score identifier is required.']);
  }
  const scoreId = rawScoreId.trim();

  if (canPersistToSupabase(principal, mode)) {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const delRes = await client
        .from('investment_scores')
        .delete()
        .eq('id', scoreId)
        .eq('user_id', user.id)
        .select('id');

      if (delRes.error) {
        throw new Error(`Failed to delete investment score: ${delRes.error.message}`);
      }
      if (!delRes.data || delRes.data.length === 0) {
        throw new InvestmentScoringNotFoundError('Saved investment score not found.');
      }
    });

    const savedScores = await loadSavedScoresForPrincipal(principal, mode);
    return { deletedId: scoreId, savedScores };
  }

  const key = storeKey(principal.id, mode);
  const existing = workspaceSavedScores.get(key) ?? [];
  const idx = existing.findIndex((s) => s.id === scoreId);
  if (idx === -1) {
    throw new InvestmentScoringNotFoundError('Saved investment score not found.');
  }
  const next = existing.filter((s) => s.id !== scoreId);
  workspaceSavedScores.set(key, next);
  return { deletedId: scoreId, savedScores: next };
}

export async function explainInvestmentScoreWithAi(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
  rawBody: unknown,
): Promise<{
  explanation: AiScoringExplanation;
  evaluation: InvestmentScoreEvaluation;
}> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const ai = getGeminiClient();
  if (!ai) {
    throw new ScoringGeminiNotConfiguredError();
  }

  const body =
    rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : {};

  const ws = await getCompanyInvestmentScoringWorkspace(
    principal,
    mode,
    rawCompanyId,
    body.accountingBasis,
    body.weights ?? DEFAULT_SCORING_WEIGHTS,
  );
  const ev = ws.evaluation;

  const promptPayload = JSON.stringify({
    company: {
      name: ws.company.companyName,
      sector: ws.company.sector,
      exchange: ws.company.primaryExchange,
      accountingBasis: ev.accountingBasis,
    },
    deterministicScores: {
      businessQuality: ev.businessQuality.score,
      financialStrength: ev.financialStrength.score,
      valuationAttractiveness: ev.valuationAttractiveness.score,
      rawWeightedComposite: ev.rawWeightedComposite,
      totalPenaltyPoints: ev.totalPenaltyPoints,
      compositeScore: ev.compositeScore,
      rating: ev.rating,
      ratingCappedReason: ev.ratingCappedReason,
      overallDataCoveragePct: ev.overallDataCoveragePct,
    },
    penalties: ev.penalties.map((p) => `${p.title} (-${p.pointsDeducted} pts): ${p.rationale}`),
    dataQualityFlags: ev.dataQualityFlags.map((f) => `${f.title}: ${f.detail}`),
    strengths: ev.strengths.map((s) => `${s.title}: ${s.evidence}`),
    weaknesses: ev.weaknesses.map((w) => `${w.title}: ${w.evidence}`),
    valuationContext: ev.valuationContext,
  });

  let parsed: Record<string, unknown>;
  try {
    const response = await ai.models.generateContent({
      model: DEFAULT_GEMINI_MODEL,
      contents: promptPayload,
      config: {
        systemInstruction:
          'You are a disciplined Indian equity investment committee analyst. Explain the provided deterministic INVESTOR360 scoring breakdown in crisp plain language. STRICT RULES: (1) Never invent facts, prices, or metrics absent from the JSON. (2) Never alter, override, or recommend changing the deterministic numeric scores or rating.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: { type: Type.STRING },
            businessQualityCommentary: { type: Type.STRING },
            financialStrengthCommentary: { type: Type.STRING },
            valuationCommentary: { type: Type.STRING },
            keyRiskNarrative: { type: Type.STRING },
            verdictJustification: { type: Type.STRING },
          },
          required: [
            'executiveSummary',
            'businessQualityCommentary',
            'financialStrengthCommentary',
            'valuationCommentary',
            'keyRiskNarrative',
            'verdictJustification',
          ],
        },
      },
    });
    parsed = JSON.parse(response.text ?? '{}') as Record<string, unknown>;
  } catch (err) {
    throw new ScoringGeminiUpstreamError(
      err instanceof Error ? err.message : 'Upstream Gemini score explanation failed.',
    );
  }

  const explanation: AiScoringExplanation = {
    model: DEFAULT_GEMINI_MODEL,
    generatedAt: new Date().toISOString(),
    executiveSummary:
      typeof parsed.executiveSummary === 'string'
        ? parsed.executiveSummary.trim()
        : 'Summary unavailable.',
    pillarCommentary: {
      businessQuality:
        typeof parsed.businessQualityCommentary === 'string'
          ? parsed.businessQualityCommentary.trim()
          : 'Unavailable.',
      financialStrength:
        typeof parsed.financialStrengthCommentary === 'string'
          ? parsed.financialStrengthCommentary.trim()
          : 'Unavailable.',
      valuationAttractiveness:
        typeof parsed.valuationCommentary === 'string'
          ? parsed.valuationCommentary.trim()
          : 'Unavailable.',
    },
    keyRiskNarrative:
      typeof parsed.keyRiskNarrative === 'string'
        ? parsed.keyRiskNarrative.trim()
        : 'Unavailable.',
    verdictJustification:
      typeof parsed.verdictJustification === 'string'
        ? parsed.verdictJustification.trim()
        : 'Unavailable.',
    immutableScoreStamp: {
      compositeScore: ev.compositeScore,
      rating: ev.rating,
    },
  };

  workspaceAiExplanations.set(
    explanationKey(principal.id, mode, ws.company.id, ws.activeBasis),
    explanation,
  );

  return { explanation, evaluation: ev };
}
