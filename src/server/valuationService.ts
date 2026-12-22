import crypto from 'node:crypto';
import type { AccountingBasis, DashboardDataMode } from '../types/market.ts';
import type {
  CompanyValuationWorkspaceResponse,
  SavedValuationModelRecord,
  ValuationCalculationResult,
  ValuationCompaniesListResponse,
  ValuationInputAssumptions,
} from '../types/valuation.ts';
import {
  analyzeFreeCashFlowHistory,
  deriveDefaultValuationInputs,
  extractReportedBenchmarks,
  runDeterministicValuation,
  validateValuationAssumptions,
} from '../utils/valuationEngine.ts';
import {
  FinancialAnalysisNotFoundError,
  getCompanyFinancialAnalysis,
  listFinancialCompanies,
  validateAccountingBasis,
  validateCompanyId,
} from './financialAnalysisService.ts';
import {
  executeAuthorizedServiceRoleOp,
  isSupabaseAdminConfigured,
  isUuid,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

export class ValuationValidationError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(errors[0] ?? 'Invalid valuation inputs.');
    this.name = 'ValuationValidationError';
    this.errors = errors;
  }
}

export class ValuationNotFoundError extends Error {
  constructor(message = 'Valuation record or company not found.') {
    super(message);
    this.name = 'ValuationNotFoundError';
  }
}

// Strictly isolated by `${principalId}:${mode}` for workspace-passcode or DEMO sessions
const workspaceValuationModels = new Map<string, SavedValuationModelRecord[]>();

export function resetValuationModelsStoreForTesting(): void {
  workspaceValuationModels.clear();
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

function parseNumeric(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : null;
}

function validateModelId(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ValuationValidationError(['Model identifier is required.']);
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    throw new ValuationValidationError(['Invalid valuation model identifier.']);
  }
  return trimmed;
}

function mapSupabaseModelRow(
  row: {
    id: string;
    company_id: string;
    model_name: string;
    methodology: 'DCF' | 'REVERSE_DCF' | 'OWNER_EARNINGS' | 'SOTP';
    wacc_pct: number;
    terminal_growth_pct: number;
    margin_of_safety_pct: number;
    assumptions: Record<string, unknown>;
    intrinsic_value_per_share_inr: number | null;
    created_at: string;
    updated_at: string;
  },
  companyName: string,
  tickerLabel: string,
): SavedValuationModelRecord {
  const meta = (row.assumptions ?? {}) as Record<string, unknown>;
  const inputAssumptions = (meta.inputAssumptions ?? meta) as ValuationInputAssumptions;
  const primaryMethodology =
    meta.primaryMethodology === 'DCF' ||
    meta.primaryMethodology === 'OWNER_EARNINGS' ||
    meta.primaryMethodology === 'EARNINGS_BASED'
      ? meta.primaryMethodology
      : row.methodology === 'OWNER_EARNINGS'
        ? 'OWNER_EARNINGS'
        : 'DCF';
  const verdict =
    meta.verdict === 'UNDERVALUED' ||
    meta.verdict === 'FAIRLY_VALUED' ||
    meta.verdict === 'OVERVALUED' ||
    meta.verdict === 'UNAVAILABLE'
      ? meta.verdict
      : 'UNAVAILABLE';
  const accountingBasis: AccountingBasis =
    meta.accountingBasis === 'STANDALONE' ? 'STANDALONE' : 'CONSOLIDATED';

  return {
    id: row.id,
    companyId: row.company_id,
    companyName,
    tickerLabel,
    modelName: row.model_name,
    primaryMethodology,
    storageMethodology: row.methodology === 'OWNER_EARNINGS' ? 'OWNER_EARNINGS' : 'DCF',
    accountingBasis,
    waccPct: Number(row.wacc_pct),
    terminalGrowthPct: Number(row.terminal_growth_pct),
    marginOfSafetyPct: Number(row.margin_of_safety_pct),
    intrinsicValuePerShareInr: parseNumeric(row.intrinsic_value_per_share_inr),
    conservativeValueInr: parseNumeric(meta.conservativeValueInr),
    optimisticValueInr: parseNumeric(meta.optimisticValueInr),
    marketPriceAtSaveInr: parseNumeric(meta.marketPriceAtSaveInr),
    computedMarginOfSafetyPct: parseNumeric(meta.computedMarginOfSafetyPct),
    verdict,
    assumptions: inputAssumptions,
    notes: typeof meta.notes === 'string' ? meta.notes : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isDemo: false,
  };
}

async function loadSavedModelsForPrincipal(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
  companyId?: string,
): Promise<SavedValuationModelRecord[]> {
  if (canPersistToSupabase(principal, mode)) {
    return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      let query = client
        .from('valuation_models')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .limit(100);
      if (companyId) {
        query = query.eq('company_id', companyId);
      }

      const [modelsRes, companiesRes] = await Promise.all([
        query,
        client
          .from('companies')
          .select('id, company_name, nse_symbol, bse_scrip_code')
          .limit(500),
      ]);

      if (modelsRes.error) {
        throw new Error(`Failed to read valuation models: ${modelsRes.error.message}`);
      }

      const companyById = new Map((companiesRes.data ?? []).map((c) => [c.id, c]));
      return (modelsRes.data ?? []).map((row) => {
        const comp = companyById.get(row.company_id);
        const ticker = comp?.nse_symbol ?? comp?.bse_scrip_code ?? row.company_id;
        return mapSupabaseModelRow(
          row,
          comp?.company_name ?? 'Unknown Company',
          ticker,
        );
      });
    });
  }

  const all = workspaceValuationModels.get(storeKey(principal.id, mode)) ?? [];
  return companyId ? all.filter((m) => m.companyId === companyId) : all;
}

export async function listValuationCompanies(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<ValuationCompaniesListResponse> {
  return listFinancialCompanies(principal, mode);
}

export async function getCompanyValuationWorkspace(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
  rawBasis: unknown,
): Promise<CompanyValuationWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  let analysis;
  try {
    analysis = await getCompanyFinancialAnalysis(principal, mode, rawCompanyId, rawBasis);
  } catch (err) {
    if (err instanceof FinancialAnalysisNotFoundError) {
      throw new ValuationNotFoundError(err.message);
    }
    throw err;
  }

  const benchmarks = extractReportedBenchmarks(
    analysis.annualStatements,
    analysis.ttmStatement,
    analysis.shareholdingPatterns,
  );
  const fcfAnalysis = analyzeFreeCashFlowHistory(analysis.annualStatements, benchmarks);
  const defaultAssumptions = deriveDefaultValuationInputs(benchmarks);

  const calculation = runDeterministicValuation({
    assumptions: defaultAssumptions,
    annualStatements: analysis.annualStatements,
    benchmarks,
    currentPriceInr: analysis.company.lastPriceInr,
    marketCapCr: analysis.company.marketCapCr,
    peRatio: analysis.company.peRatio,
    pbRatio: analysis.company.pbRatio,
    priceDataTier: analysis.company.priceDataTier,
    marketDataSource: analysis.company.marketDataSource,
    marketDataUpdatedAt: analysis.company.marketDataUpdatedAt,
  });

  const savedModels = await loadSavedModelsForPrincipal(principal, mode);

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
    benchmarks,
    fcfAnalysis,
    defaultAssumptions,
    calculation,
    savedModels,
    fetchedAt: new Date().toISOString(),
  };
}

export async function calculateValuationPreview(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
  rawBody: unknown,
): Promise<ValuationCalculationResult> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const companyId = validateCompanyId(rawCompanyId);
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new ValuationValidationError(['Calculation payload must be a JSON object.']);
  }
  const body = rawBody as Record<string, unknown>;
  const basis = validateAccountingBasis(body.accountingBasis);

  const validation = validateValuationAssumptions(body.assumptions);
  if (!validation.valid || !validation.normalized) {
    throw new ValuationValidationError(validation.errors);
  }

  let analysis;
  try {
    analysis = await getCompanyFinancialAnalysis(principal, mode, companyId, basis);
  } catch (err) {
    if (err instanceof FinancialAnalysisNotFoundError) {
      throw new ValuationNotFoundError(err.message);
    }
    throw err;
  }

  const benchmarks = extractReportedBenchmarks(
    analysis.annualStatements,
    analysis.ttmStatement,
    analysis.shareholdingPatterns,
  );

  return runDeterministicValuation({
    assumptions: validation.normalized,
    annualStatements: analysis.annualStatements,
    benchmarks,
    currentPriceInr: analysis.company.lastPriceInr,
    marketCapCr: analysis.company.marketCapCr,
    peRatio: analysis.company.peRatio,
    pbRatio: analysis.company.pbRatio,
    priceDataTier: analysis.company.priceDataTier,
    marketDataSource: analysis.company.marketDataSource,
    marketDataUpdatedAt: analysis.company.marketDataUpdatedAt,
  });
}

export async function saveValuationModel(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
  rawBody: unknown,
): Promise<{ savedModel: SavedValuationModelRecord; savedModels: SavedValuationModelRecord[] }> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const companyId = validateCompanyId(rawCompanyId);
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new ValuationValidationError(['Save model payload must be a JSON object.']);
  }
  const body = rawBody as Record<string, unknown>;
  const modelName = typeof body.modelName === 'string' ? body.modelName.trim() : '';
  if (modelName.length < 2 || modelName.length > 80) {
    throw new ValuationValidationError(['Model name must be between 2 and 80 characters.']);
  }

  let notes: string | null = null;
  if (body.notes !== undefined && body.notes !== null) {
    if (typeof body.notes !== 'string') {
      throw new ValuationValidationError(['Model notes must be text.']);
    }
    const trimmedNotes = body.notes.trim();
    if (trimmedNotes.length > 500) {
      throw new ValuationValidationError(['Model notes cannot exceed 500 characters.']);
    }
    notes = trimmedNotes.length > 0 ? trimmedNotes : null;
  }

  const basis = validateAccountingBasis(body.accountingBasis);
  const validation = validateValuationAssumptions(body.assumptions);
  if (!validation.valid || !validation.normalized) {
    throw new ValuationValidationError(validation.errors);
  }
  const assumptions = validation.normalized;

  let analysis;
  try {
    analysis = await getCompanyFinancialAnalysis(principal, mode, companyId, basis);
  } catch (err) {
    if (err instanceof FinancialAnalysisNotFoundError) {
      throw new ValuationNotFoundError(err.message);
    }
    throw err;
  }

  const benchmarks = extractReportedBenchmarks(
    analysis.annualStatements,
    analysis.ttmStatement,
    analysis.shareholdingPatterns,
  );
  const calc = runDeterministicValuation({
    assumptions,
    annualStatements: analysis.annualStatements,
    benchmarks,
    currentPriceInr: analysis.company.lastPriceInr,
    marketCapCr: analysis.company.marketCapCr,
    peRatio: analysis.company.peRatio,
    pbRatio: analysis.company.pbRatio,
    priceDataTier: analysis.company.priceDataTier,
    marketDataSource: analysis.company.marketDataSource,
    marketDataUpdatedAt: analysis.company.marketDataUpdatedAt,
  });

  const baseOutcome = calc.scenarios.BASE;
  const storageMethodology: 'DCF' | 'OWNER_EARNINGS' =
    assumptions.primaryMethodology === 'OWNER_EARNINGS' ? 'OWNER_EARNINGS' : 'DCF';
  const tickerLabel =
    analysis.company.nseSymbol ?? analysis.company.bseScripCode ?? analysis.company.isin;
  const nowIso = new Date().toISOString();

  if (canPersistToSupabase(principal, mode)) {
    const saved = await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const insertPayload = {
        user_id: user.id,
        company_id: companyId,
        model_name: modelName,
        methodology: storageMethodology,
        wacc_pct: assumptions.scenarios.BASE.discountRatePct,
        terminal_growth_pct: assumptions.scenarios.BASE.terminalGrowthPct,
        margin_of_safety_pct: assumptions.targetMarginOfSafetyPct,
        intrinsic_value_per_share_inr: baseOutcome.primaryIntrinsicValuePerShareInr,
        assumptions: {
          primaryMethodology: assumptions.primaryMethodology,
          accountingBasis: analysis.activeBasis,
          conservativeValueInr: calc.scenarios.CONSERVATIVE.primaryIntrinsicValuePerShareInr,
          optimisticValueInr: calc.scenarios.OPTIMISTIC.primaryIntrinsicValuePerShareInr,
          marketPriceAtSaveInr: analysis.company.lastPriceInr,
          computedMarginOfSafetyPct: baseOutcome.primaryMarginOfSafetyPct,
          verdict: baseOutcome.primaryVerdict,
          notes,
          inputAssumptions: assumptions,
        },
        updated_at: nowIso,
      };

      const res = await client
        .from('valuation_models')
        .insert(insertPayload)
        .select('*')
        .single();

      if (res.error || !res.data) {
        throw new Error(`Failed to save valuation model: ${res.error?.message ?? 'Unknown error'}`);
      }

      return mapSupabaseModelRow(res.data, analysis.company.companyName, tickerLabel);
    });

    const savedModels = await loadSavedModelsForPrincipal(principal, mode);
    return { savedModel: saved, savedModels };
  }

  const record: SavedValuationModelRecord = {
    id: crypto.randomUUID(),
    companyId,
    companyName: analysis.company.companyName,
    tickerLabel,
    modelName,
    primaryMethodology: assumptions.primaryMethodology,
    storageMethodology,
    accountingBasis: analysis.activeBasis,
    waccPct: assumptions.scenarios.BASE.discountRatePct,
    terminalGrowthPct: assumptions.scenarios.BASE.terminalGrowthPct,
    marginOfSafetyPct: assumptions.targetMarginOfSafetyPct,
    intrinsicValuePerShareInr: baseOutcome.primaryIntrinsicValuePerShareInr,
    conservativeValueInr: calc.scenarios.CONSERVATIVE.primaryIntrinsicValuePerShareInr,
    optimisticValueInr: calc.scenarios.OPTIMISTIC.primaryIntrinsicValuePerShareInr,
    marketPriceAtSaveInr: analysis.company.lastPriceInr,
    computedMarginOfSafetyPct: baseOutcome.primaryMarginOfSafetyPct,
    verdict: baseOutcome.primaryVerdict,
    assumptions,
    notes,
    createdAt: nowIso,
    updatedAt: nowIso,
    isDemo: mode === 'demo',
  };

  const key = storeKey(principal.id, mode);
  const existing = workspaceValuationModels.get(key) ?? [];
  const next = [record, ...existing].slice(0, 100);
  workspaceValuationModels.set(key, next);

  return { savedModel: record, savedModels: next };
}

export async function deleteValuationModel(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawModelId: unknown,
): Promise<{ deletedId: string; savedModels: SavedValuationModelRecord[] }> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const modelId = validateModelId(rawModelId);

  if (canPersistToSupabase(principal, mode)) {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const delRes = await client
        .from('valuation_models')
        .delete()
        .eq('id', modelId)
        .eq('user_id', user.id)
        .select('id')
        .maybeSingle();

      if (delRes.error) {
        throw new Error(`Failed to delete valuation model: ${delRes.error.message}`);
      }
      if (!delRes.data) {
        throw new ValuationNotFoundError('Saved valuation model not found.');
      }
    });

    const savedModels = await loadSavedModelsForPrincipal(principal, mode);
    return { deletedId: modelId, savedModels };
  }

  const key = storeKey(principal.id, mode);
  const existing = workspaceValuationModels.get(key) ?? [];
  if (!existing.some((m) => m.id === modelId)) {
    throw new ValuationNotFoundError('Saved valuation model not found.');
  }
  const next = existing.filter((m) => m.id !== modelId);
  workspaceValuationModels.set(key, next);

  return { deletedId: modelId, savedModels: next };
}
