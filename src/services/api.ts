import type {
  DashboardDataMode,
  DashboardOverviewResponse,
  ExchangeCode,
  SystemHealthStatus,
} from '../types/market';
import type {
  CompanyFinancialAnalysisResponse,
  FinancialCompaniesListResponse,
} from '../types/financialAnalysis';
import type {
  AiResearchInterpretation,
  CompanyResearchDossierResponse,
  ResearchCompaniesListResponse,
  SaveCompanyResearchAssessmentPayload,
} from '../types/companyResearch';
import type {
  CompanyValuationWorkspaceResponse,
  SavedValuationModelRecord,
  SaveValuationModelPayload,
  ValuationCalculationResult,
  ValuationCompaniesListResponse,
  ValuationInputAssumptions,
} from '../types/valuation';
import type {
  AiScoringExplanation,
  CompanyInvestmentScoringResponse,
  InvestmentScoreEvaluation,
  SavedInvestmentScoreRecord,
  ScoringCompaniesListResponse,
  ScoringWeightsConfig,
} from '../types/investmentScoring';
import type { AccountingBasis } from '../types/market';
import type {
  CreatePortfolioPayload,
  CreateTransactionPayload,
  PortfolioCsvImportPreviewResponse,
  PortfolioRecord,
  PortfolioTransactionRecord,
  PortfolioWorkspaceResponse,
} from '../types/portfolio';
import type {
  CorporateAlertPreferences,
  CorporateAnnouncementRecord,
  MonitoringScanResult,
  MonitoringWorkspaceResponse,
} from '../types/monitoring';
import type {
  AiAssistantTurn,
  ResearchReportsWorkspaceResponse,
  SavedResearchReportRecord,
} from '../types/researchReport';
import type {
  OpportunityAiAssistantBrief,
  OpportunityDeskWorkspaceResponse,
  OpportunityDiscoveryConfig,
  TransitionOpportunityPayload,
  UpdateOpportunityResearchPayload,
  UpdateWhatsAppConsentPayload,
  WhatsAppDeliveryLogEntry,
  WhatsAppNotificationCategory,
  WhatsAppWorkspaceState,
} from '../types/opportunityDesk';
import type {
  PlainLanguageExplanation,
  PlainLanguageExplanationRequest,
  ResearchDigest,
  SaveSmartAssistantProfilePayload,
  SmartAssistantProfile,
  SmartAssistantWorkspaceResponse,
  SmartWatchlistItem,
  StockComparisonRequest,
  StockComparisonResult,
  UpsertSmartWatchlistPayload,
  WhatsAppDigestDispatchLog,
  WhatsAppDigestMode,
} from '../types/smartAssistant';
import type {
  DataHealthDashboardResponse,
  DataValidationIssue,
  EngineSyncResult,
  MarketDataDomain,
  RecalculationCascadeSummary,
} from '../types/marketDataEngine';

// In-memory Bearer token only (never persisted to localStorage or sessionStorage)
let inMemoryAccessToken: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryAccessToken;
}

export interface AuthStatusResponse {
  authMode: 'supabase' | 'unconfigured';
  supabaseAuthEnabled: boolean;
  sessionSecretConfigured: boolean;
  setupRequired: boolean;
  singleUserLocked: boolean;
  authorizedEmailHint: string | null;
  misconfiguredError: string | null;
  publicRegistrationEnabled: false;
  missingRequiredEnvVars?: string[];
  configDiagnostics?: Array<{
    name: string;
    configured: boolean;
    required: boolean;
    note: string | null;
  }>;
}

export interface AuthenticatedSessionUser {
  id: string;
  email: string | null;
  provider: 'supabase';
}

export interface AuthLoginResponse {
  token: string;
  user: AuthenticatedSessionUser;
}

export async function fetchSystemHealth(): Promise<SystemHealthStatus> {
  const response = await fetch('/api/health', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Health check failed with status ${response.status}`);
  }

  return (await response.json()) as SystemHealthStatus;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const response = await fetch('/api/auth/status', {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Auth status check failed with status ${response.status}`);
  }

  return (await response.json()) as AuthStatusResponse;
}

export async function setupPrivateOwner(payload: {
  email: string;
  password: string;
}): Promise<AuthLoginResponse> {
  const response = await fetch('/api/auth/setup', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as AuthLoginResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Setup failed with status ${response.status}`);
  }

  setInMemoryAuthToken(data.token);
  return data;
}

export async function loginPrivateWorkspace(credentials: {
  email?: string;
  password: string;
}): Promise<AuthLoginResponse> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(credentials),
  });

  const data = (await response.json()) as AuthLoginResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Authentication failed with status ${response.status}`);
  }

  setInMemoryAuthToken(data.token);
  return data;
}

export async function logoutPrivateWorkspace(): Promise<void> {
  const token = getInMemoryAuthToken();
  setInMemoryAuthToken(null);

  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: token
      ? {
          Authorization: `Bearer ${token}`,
        }
      : {},
  }).catch(() => undefined);
}

export async function fetchDashboardOverview(
  mode: DashboardDataMode,
): Promise<DashboardOverviewResponse> {
  const token = getInMemoryAuthToken();
  if (!token) {
    throw new Error('Authentication required. Please unlock the private workspace.');
  }

  const response = await fetch(`/api/dashboard/overview?mode=${encodeURIComponent(mode)}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });

  const data = (await response.json()) as DashboardOverviewResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Dashboard request failed with status ${response.status}`);
  }

  return data;
}

export interface ResearchBriefRequest {
  symbol: string;
  exchange: ExchangeCode;
  thesisPrompt: string;
}

export interface ResearchBriefResponse {
  symbol: string;
  exchange: ExchangeCode;
  model: string;
  brief: string;
  generatedAt: string;
}

export async function requestAiResearchBrief(
  payload: ResearchBriefRequest,
): Promise<ResearchBriefResponse> {
  const token = getInMemoryAuthToken();
  if (!token) {
    throw new Error('Authentication required. Please unlock the private workspace.');
  }

  const response = await fetch('/api/ai/research-brief', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as ResearchBriefResponse & { error?: string };

  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }

  return data;
}

import type {
  SavedScreenRecord,
  SaveScreenInput,
  ScreenerFilterState,
  ScreenerRunResponse,
} from '../types/screener';

function requireInMemoryToken(): string {
  const token = getInMemoryAuthToken();
  if (!token) {
    throw new Error('Authentication required. Please unlock the private workspace.');
  }
  return token;
}

export async function runStockScreener(
  mode: DashboardDataMode,
  filters: ScreenerFilterState,
): Promise<ScreenerRunResponse> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/screener/run', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ mode, filters }),
  });

  const data = (await response.json()) as ScreenerRunResponse & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(data.errors?.[0] || data.error || `Screener failed (${response.status})`);
  }
  return data;
}

export async function downloadScreenerCsv(
  mode: DashboardDataMode,
  filters: ScreenerFilterState,
): Promise<{ filename: string }> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/screener/export', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ mode, filters }),
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `CSV export failed (${response.status})`);
  }

  const disposition = response.headers.get('Content-Disposition') ?? '';
  const filenameMatch = /filename="([^"]+)"/i.exec(disposition);
  const filename = filenameMatch?.[1] ?? `investor360-screener-${mode}.csv`;

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);

  return { filename };
}

export async function fetchSavedScreens(): Promise<SavedScreenRecord[]> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/screener/screens', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await response.json()) as { screens?: SavedScreenRecord[]; error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load saved screens (${response.status})`);
  }
  return data.screens ?? [];
}

export async function createSavedScreenApi(
  payload: SaveScreenInput,
): Promise<SavedScreenRecord> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/screener/screens', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as { screen?: SavedScreenRecord; error?: string };
  if (!response.ok || !data.screen) {
    throw new Error(data.error || `Failed to save screen (${response.status})`);
  }
  return data.screen;
}

export async function updateSavedScreenApi(
  id: string,
  payload: SaveScreenInput,
): Promise<SavedScreenRecord> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/screener/screens/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as { screen?: SavedScreenRecord; error?: string };
  if (!response.ok || !data.screen) {
    throw new Error(data.error || `Failed to update screen (${response.status})`);
  }
  return data.screen;
}

export async function deleteSavedScreenApi(id: string): Promise<void> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/screener/screens/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to delete screen (${response.status})`);
  }
}

export async function fetchFinancialCompanies(
  mode: DashboardDataMode,
): Promise<FinancialCompaniesListResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/financial-analysis/companies?mode=${encodeURIComponent(mode)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as FinancialCompaniesListResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load companies (${response.status})`);
  }
  return data;
}

export async function fetchCompanyFinancialAnalysis(
  companyId: string,
  mode: DashboardDataMode,
  basis: 'CONSOLIDATED' | 'STANDALONE',
): Promise<CompanyFinancialAnalysisResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/financial-analysis/${encodeURIComponent(companyId)}?mode=${encodeURIComponent(mode)}&basis=${encodeURIComponent(basis)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as CompanyFinancialAnalysisResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load financial analysis (${response.status})`);
  }
  return data;
}

export async function fetchResearchCompanies(
  mode: DashboardDataMode,
): Promise<ResearchCompaniesListResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/company-research/companies?mode=${encodeURIComponent(mode)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as ResearchCompaniesListResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load research companies (${response.status})`);
  }
  return data;
}

export async function fetchCompanyResearchDossier(
  companyId: string,
  mode: DashboardDataMode,
): Promise<CompanyResearchDossierResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/company-research/${encodeURIComponent(companyId)}?mode=${encodeURIComponent(mode)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as CompanyResearchDossierResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load research dossier (${response.status})`);
  }
  return data;
}

export async function saveCompanyResearchAssessmentApi(
  companyId: string,
  mode: DashboardDataMode,
  payload: SaveCompanyResearchAssessmentPayload,
): Promise<CompanyResearchDossierResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/company-research/${encodeURIComponent(companyId)}/assessment?mode=${encodeURIComponent(mode)}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as CompanyResearchDossierResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to save quality assessment (${response.status})`);
  }
  return data;
}

export async function requestCompanyResearchInterpretationApi(
  companyId: string,
  mode: DashboardDataMode,
  focusQuestion?: string,
): Promise<AiResearchInterpretation> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/company-research/${encodeURIComponent(companyId)}/interpret?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ focusQuestion: focusQuestion ?? '' }),
    },
  );
  const data = (await response.json()) as {
    interpretation?: AiResearchInterpretation;
    error?: string;
    code?: string;
  };
  if (!response.ok || !data.interpretation) {
    throw new Error(
      data.error || `Gemini interpretation request failed (${response.status})`,
    );
  }
  return data.interpretation;
}

export async function fetchValuationCompanies(
  mode: DashboardDataMode,
): Promise<ValuationCompaniesListResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/valuation/companies?mode=${encodeURIComponent(mode)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as ValuationCompaniesListResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load valuation companies (${response.status})`);
  }
  return data;
}

export async function fetchCompanyValuationWorkspace(
  companyId: string,
  mode: DashboardDataMode,
  basis: AccountingBasis,
): Promise<CompanyValuationWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/valuation/${encodeURIComponent(companyId)}?mode=${encodeURIComponent(mode)}&basis=${encodeURIComponent(basis)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as CompanyValuationWorkspaceResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load valuation workspace (${response.status})`);
  }
  return data;
}

export async function calculateValuationPreviewApi(
  companyId: string,
  mode: DashboardDataMode,
  accountingBasis: AccountingBasis,
  assumptions: ValuationInputAssumptions,
): Promise<ValuationCalculationResult> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/valuation/${encodeURIComponent(companyId)}/calculate?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ accountingBasis, assumptions }),
    },
  );
  const data = (await response.json()) as ValuationCalculationResult & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(
      data.errors?.[0] || data.error || `Valuation calculation failed (${response.status})`,
    );
  }
  return data;
}

export async function saveValuationModelApi(
  companyId: string,
  mode: DashboardDataMode,
  payload: SaveValuationModelPayload,
): Promise<{ savedModel: SavedValuationModelRecord; savedModels: SavedValuationModelRecord[] }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/valuation/${encodeURIComponent(companyId)}/models?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as {
    savedModel?: SavedValuationModelRecord;
    savedModels?: SavedValuationModelRecord[];
    error?: string;
    errors?: string[];
  };
  if (!response.ok || !data.savedModel) {
    throw new Error(
      data.errors?.[0] || data.error || `Failed to save valuation model (${response.status})`,
    );
  }
  return {
    savedModel: data.savedModel,
    savedModels: data.savedModels ?? [],
  };
}

export async function deleteValuationModelApi(
  modelId: string,
  mode: DashboardDataMode,
): Promise<{ deletedId: string; savedModels: SavedValuationModelRecord[] }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/valuation/models/${encodeURIComponent(modelId)}?mode=${encodeURIComponent(mode)}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as {
    deletedId?: string;
    savedModels?: SavedValuationModelRecord[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Failed to delete valuation model (${response.status})`);
  }
  return {
    deletedId: data.deletedId ?? modelId,
    savedModels: data.savedModels ?? [],
  };
}

export async function fetchScoringCompanies(
  mode: DashboardDataMode,
): Promise<ScoringCompaniesListResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/scoring/companies?mode=${encodeURIComponent(mode)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as ScoringCompaniesListResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load scoring companies (${response.status})`);
  }
  return data;
}

export async function fetchCompanyInvestmentScoringWorkspace(
  companyId: string,
  mode: DashboardDataMode,
  basis: AccountingBasis,
): Promise<CompanyInvestmentScoringResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/scoring/${encodeURIComponent(companyId)}?mode=${encodeURIComponent(mode)}&basis=${encodeURIComponent(basis)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as CompanyInvestmentScoringResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load investment score (${response.status})`);
  }
  return data;
}

export async function evaluateInvestmentScoreWithWeightsApi(
  companyId: string,
  mode: DashboardDataMode,
  accountingBasis: AccountingBasis,
  weights: ScoringWeightsConfig,
): Promise<InvestmentScoreEvaluation> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/scoring/${encodeURIComponent(companyId)}/evaluate?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ accountingBasis, weights }),
    },
  );
  const data = (await response.json()) as InvestmentScoreEvaluation & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(data.errors?.[0] || data.error || `Scoring evaluation failed (${response.status})`);
  }
  return data;
}

export async function saveInvestmentScoreApi(
  companyId: string,
  mode: DashboardDataMode,
  payload: {
    accountingBasis: AccountingBasis;
    weights: ScoringWeightsConfig;
    analystThesisNote?: string | null;
  },
): Promise<{ savedScore: SavedInvestmentScoreRecord; savedScores: SavedInvestmentScoreRecord[] }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/scoring/${encodeURIComponent(companyId)}/save?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as {
    savedScore?: SavedInvestmentScoreRecord;
    savedScores?: SavedInvestmentScoreRecord[];
    error?: string;
    errors?: string[];
  };
  if (!response.ok || !data.savedScore) {
    throw new Error(data.errors?.[0] || data.error || `Failed to save score (${response.status})`);
  }
  return {
    savedScore: data.savedScore,
    savedScores: data.savedScores ?? [],
  };
}

export async function deleteSavedInvestmentScoreApi(
  scoreId: string,
  mode: DashboardDataMode,
): Promise<{ deletedId: string; savedScores: SavedInvestmentScoreRecord[] }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/scoring/records/${encodeURIComponent(scoreId)}?mode=${encodeURIComponent(mode)}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as {
    deletedId?: string;
    savedScores?: SavedInvestmentScoreRecord[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Failed to delete saved score (${response.status})`);
  }
  return {
    deletedId: data.deletedId ?? scoreId,
    savedScores: data.savedScores ?? [],
  };
}

export async function explainInvestmentScoreWithAiApi(
  companyId: string,
  mode: DashboardDataMode,
  accountingBasis: AccountingBasis,
  weights: ScoringWeightsConfig,
): Promise<{ explanation: AiScoringExplanation; evaluation: InvestmentScoreEvaluation }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/scoring/${encodeURIComponent(companyId)}/explain?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ accountingBasis, weights }),
    },
  );
  const data = (await response.json()) as {
    explanation?: AiScoringExplanation;
    evaluation?: InvestmentScoreEvaluation;
    error?: string;
  };
  if (!response.ok || !data.explanation || !data.evaluation) {
    throw new Error(data.error || `Gemini explanation failed (${response.status})`);
  }
  return {
    explanation: data.explanation,
    evaluation: data.evaluation,
  };
}

export async function fetchPortfolioWorkspaceApi(
  mode: DashboardDataMode,
  portfolioId: string = 'ALL',
): Promise<PortfolioWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/portfolio/workspace?mode=${encodeURIComponent(mode)}&portfolioId=${encodeURIComponent(portfolioId)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as PortfolioWorkspaceResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load portfolio workspace (${response.status})`);
  }
  return data;
}

export async function createPortfolioApi(
  mode: DashboardDataMode,
  payload: CreatePortfolioPayload,
): Promise<{ portfolio: PortfolioRecord; workspace: PortfolioWorkspaceResponse }> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/portfolio/portfolios?mode=${encodeURIComponent(mode)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as {
    portfolio?: PortfolioRecord;
    workspace?: PortfolioWorkspaceResponse;
    error?: string;
    errors?: string[];
  };
  if (!response.ok || !data.portfolio || !data.workspace) {
    throw new Error(data.errors?.[0] || data.error || `Failed to create portfolio (${response.status})`);
  }
  return { portfolio: data.portfolio, workspace: data.workspace };
}

export async function updatePortfolioApi(
  mode: DashboardDataMode,
  portfolioId: string,
  payload: CreatePortfolioPayload,
): Promise<{ portfolio: PortfolioRecord; workspace: PortfolioWorkspaceResponse }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/portfolio/portfolios/${encodeURIComponent(portfolioId)}?mode=${encodeURIComponent(mode)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as {
    portfolio?: PortfolioRecord;
    workspace?: PortfolioWorkspaceResponse;
    error?: string;
    errors?: string[];
  };
  if (!response.ok || !data.portfolio || !data.workspace) {
    throw new Error(data.errors?.[0] || data.error || `Failed to update portfolio (${response.status})`);
  }
  return { portfolio: data.portfolio, workspace: data.workspace };
}

export async function deletePortfolioApi(
  mode: DashboardDataMode,
  portfolioId: string,
): Promise<{ deletedId: string; workspace: PortfolioWorkspaceResponse }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/portfolio/portfolios/${encodeURIComponent(portfolioId)}?mode=${encodeURIComponent(mode)}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as {
    deletedId?: string;
    workspace?: PortfolioWorkspaceResponse;
    error?: string;
  };
  if (!response.ok || !data.workspace) {
    throw new Error(data.error || `Failed to delete portfolio (${response.status})`);
  }
  return { deletedId: data.deletedId ?? portfolioId, workspace: data.workspace };
}

export async function addPortfolioTransactionApi(
  mode: DashboardDataMode,
  portfolioId: string,
  payload: CreateTransactionPayload,
): Promise<{ transaction: PortfolioTransactionRecord; workspace: PortfolioWorkspaceResponse }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/portfolio/${encodeURIComponent(portfolioId)}/transactions?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as {
    transaction?: PortfolioTransactionRecord;
    workspace?: PortfolioWorkspaceResponse;
    error?: string;
    errors?: string[];
  };
  if (!response.ok || !data.transaction || !data.workspace) {
    throw new Error(data.errors?.[0] || data.error || `Failed to record transaction (${response.status})`);
  }
  return { transaction: data.transaction, workspace: data.workspace };
}

export async function deletePortfolioTransactionApi(
  mode: DashboardDataMode,
  transactionId: string,
  activePortfolioId: string = 'ALL',
): Promise<{ deletedId: string; workspace: PortfolioWorkspaceResponse }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/portfolio/transactions/${encodeURIComponent(transactionId)}?mode=${encodeURIComponent(mode)}&portfolioId=${encodeURIComponent(activePortfolioId)}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as {
    deletedId?: string;
    workspace?: PortfolioWorkspaceResponse;
    error?: string;
  };
  if (!response.ok || !data.workspace) {
    throw new Error(data.error || `Failed to delete transaction (${response.status})`);
  }
  return { deletedId: data.deletedId ?? transactionId, workspace: data.workspace };
}

export async function previewPortfolioCsvImportApi(
  mode: DashboardDataMode,
  portfolioId: string,
  csvText: string,
): Promise<PortfolioCsvImportPreviewResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/portfolio/${encodeURIComponent(portfolioId)}/import-csv/preview?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ csvText }),
    },
  );
  const data = (await response.json()) as PortfolioCsvImportPreviewResponse & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(data.errors?.[0] || data.error || `CSV preview failed (${response.status})`);
  }
  return data;
}

export async function commitPortfolioCsvImportApi(
  mode: DashboardDataMode,
  portfolioId: string,
  csvText: string,
): Promise<{
  insertedCount: number;
  skippedInvalidCount: number;
  workspace: PortfolioWorkspaceResponse;
}> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/portfolio/${encodeURIComponent(portfolioId)}/import-csv/commit?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ csvText }),
    },
  );
  const data = (await response.json()) as {
    insertedCount?: number;
    skippedInvalidCount?: number;
    workspace?: PortfolioWorkspaceResponse;
    error?: string;
    errors?: string[];
  };
  if (!response.ok || !data.workspace) {
    throw new Error(data.errors?.[0] || data.error || `CSV import failed (${response.status})`);
  }
  return {
    insertedCount: data.insertedCount ?? 0,
    skippedInvalidCount: data.skippedInvalidCount ?? 0,
    workspace: data.workspace,
  };
}

export async function downloadPortfolioCsvApi(
  mode: DashboardDataMode,
  portfolioId: string,
  type: 'holdings' | 'transactions',
): Promise<{ filename: string }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/portfolio/export?mode=${encodeURIComponent(mode)}&portfolioId=${encodeURIComponent(portfolioId)}&type=${encodeURIComponent(type)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Portfolio CSV export failed (${response.status})`);
  }

  const disposition = response.headers.get('Content-Disposition') ?? '';
  const filenameMatch = /filename="([^"]+)"/i.exec(disposition);
  const filename = filenameMatch?.[1] ?? `investor360-portfolio-${type}-${mode}.csv`;

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);

  return { filename };
}

// Phase 9: Corporate Monitoring & Alerts API clients
export async function fetchMonitoringWorkspaceApi(
  mode: DashboardDataMode,
): Promise<MonitoringWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/monitoring/workspace?mode=${encodeURIComponent(mode)}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await response.json()) as MonitoringWorkspaceResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load corporate monitoring (${response.status})`);
  }
  return data;
}

export async function runMonitoringScanApi(
  mode: DashboardDataMode,
): Promise<MonitoringScanResult> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/monitoring/scan?mode=${encodeURIComponent(mode)}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await response.json()) as MonitoringScanResult & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Corporate monitoring scan failed (${response.status})`);
  }
  return data;
}

export async function setAnnouncementReadStatusApi(
  mode: DashboardDataMode,
  eventId: string,
  isRead: boolean,
): Promise<MonitoringWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/monitoring/announcements/${encodeURIComponent(eventId)}/read?mode=${encodeURIComponent(mode)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ isRead }),
    },
  );
  const data = (await response.json()) as MonitoringWorkspaceResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to update alert read state (${response.status})`);
  }
  return data;
}

export async function markAllAnnouncementsReadApi(
  mode: DashboardDataMode,
): Promise<MonitoringWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/monitoring/announcements/mark-all-read?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as MonitoringWorkspaceResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to mark announcements read (${response.status})`);
  }
  return data;
}

export async function toggleWatchlistCompanyApi(
  mode: DashboardDataMode,
  companyId: string,
  enabled: boolean,
): Promise<MonitoringWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/monitoring/watchlist/${encodeURIComponent(companyId)}?mode=${encodeURIComponent(mode)}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ enabled }),
    },
  );
  const data = (await response.json()) as MonitoringWorkspaceResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to update watchlist (${response.status})`);
  }
  return data;
}

export async function updateAlertPreferencesApi(
  mode: DashboardDataMode,
  preferences: Omit<CorporateAlertPreferences, 'updatedAt'>,
): Promise<MonitoringWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/monitoring/preferences?mode=${encodeURIComponent(mode)}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(preferences),
    },
  );
  const data = (await response.json()) as MonitoringWorkspaceResponse & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(
      data.errors?.[0] || data.error || `Failed to update alert preferences (${response.status})`,
    );
  }
  return data;
}

export async function summarizeAnnouncementWithAiApi(
  mode: DashboardDataMode,
  eventId: string,
): Promise<{
  announcement: CorporateAnnouncementRecord;
  workspace: MonitoringWorkspaceResponse;
}> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/monitoring/announcements/${encodeURIComponent(eventId)}/ai-summary?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as {
    announcement?: CorporateAnnouncementRecord;
    workspace?: MonitoringWorkspaceResponse;
    error?: string;
  };
  if (!response.ok || !data.announcement || !data.workspace) {
    throw new Error(data.error || `AI summary request failed (${response.status})`);
  }
  return { announcement: data.announcement, workspace: data.workspace };
}

// Phase 10: AI Research Assistant & Institutional PDF Reports API clients
export async function fetchResearchReportsWorkspaceApi(
  mode: DashboardDataMode,
  companyId?: string,
  basis: AccountingBasis = 'CONSOLIDATED',
): Promise<ResearchReportsWorkspaceResponse> {
  const token = requireInMemoryToken();
  const params = new URLSearchParams({ mode, basis });
  if (companyId) params.set('companyId', companyId);

  const response = await fetch(`/api/research-reports/workspace?${params.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await response.json()) as ResearchReportsWorkspaceResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load research reports workspace (${response.status})`);
  }
  return data;
}

export async function askResearchAssistantApi(
  mode: DashboardDataMode,
  payload: {
    companyId: string;
    accountingBasis: AccountingBasis;
    question: string;
  },
): Promise<AiAssistantTurn> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/research-reports/assistant?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as AiAssistantTurn & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(
      data.errors?.[0] || data.error || `AI Research Assistant failed (${response.status})`,
    );
  }
  return data;
}

export async function generateResearchReportApi(
  mode: DashboardDataMode,
  payload: {
    companyId: string;
    accountingBasis: AccountingBasis;
    includeAiSynthesis: boolean;
    thesisFocus?: string;
  },
): Promise<{
  report: SavedResearchReportRecord;
  savedReports: SavedResearchReportRecord[];
}> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/research-reports/generate?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as {
    report?: SavedResearchReportRecord;
    savedReports?: SavedResearchReportRecord[];
    error?: string;
    errors?: string[];
  };
  if (!response.ok || !data.report || !data.savedReports) {
    throw new Error(
      data.errors?.[0] || data.error || `Research report generation failed (${response.status})`,
    );
  }
  return { report: data.report, savedReports: data.savedReports };
}

export async function downloadResearchReportPdfApi(
  mode: DashboardDataMode,
  reportId: string,
): Promise<{ filename: string }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/research-reports/${encodeURIComponent(reportId)}/pdf?mode=${encodeURIComponent(mode)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `PDF download failed (${response.status})`);
  }

  const disposition = response.headers.get('Content-Disposition') ?? '';
  const filenameMatch = /filename="([^"]+)"/i.exec(disposition);
  const filename = filenameMatch?.[1] ?? `INVESTOR360_${reportId}.pdf`;

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);

  return { filename };
}

export async function deleteSavedResearchReportApi(
  mode: DashboardDataMode,
  reportId: string,
): Promise<{ deletedId: string; savedReports: SavedResearchReportRecord[] }> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/research-reports/${encodeURIComponent(reportId)}?mode=${encodeURIComponent(mode)}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as {
    deletedId?: string;
    savedReports?: SavedResearchReportRecord[];
    error?: string;
  };
  if (!response.ok || !data.savedReports) {
    throw new Error(data.error || `Failed to delete research report (${response.status})`);
  }
  return { deletedId: data.deletedId ?? reportId, savedReports: data.savedReports };
}

// INVESTOR360 Opportunity Desk API clients
export async function fetchOpportunityDeskWorkspaceApi(
  mode: DashboardDataMode,
): Promise<OpportunityDeskWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/opportunity-desk/workspace?mode=${encodeURIComponent(mode)}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await response.json()) as OpportunityDeskWorkspaceResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load Opportunity Desk (${response.status})`);
  }
  return data;
}

export async function runOpportunityDiscoveryApi(
  mode: DashboardDataMode,
  config?: OpportunityDiscoveryConfig,
): Promise<OpportunityDeskWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/opportunity-desk/discover?mode=${encodeURIComponent(mode)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(config ? { config } : {}),
  });
  const data = (await response.json()) as OpportunityDeskWorkspaceResponse & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(data.errors?.[0] || data.error || `Opportunity discovery failed (${response.status})`);
  }
  return data;
}

export async function updateOpportunityDeskSettingsApi(
  mode: DashboardDataMode,
  config: OpportunityDiscoveryConfig,
): Promise<OpportunityDeskWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/opportunity-desk/settings?mode=${encodeURIComponent(mode)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(config),
  });
  const data = (await response.json()) as OpportunityDeskWorkspaceResponse & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(data.errors?.[0] || data.error || `Failed to save settings (${response.status})`);
  }
  return data;
}

export async function transitionOpportunityStatusApi(
  mode: DashboardDataMode,
  ideaId: string,
  payload: TransitionOpportunityPayload,
): Promise<OpportunityDeskWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/opportunity-desk/ideas/${encodeURIComponent(ideaId)}/status?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as OpportunityDeskWorkspaceResponse & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(
      data.errors?.[0] || data.error || `Failed to update opportunity status (${response.status})`,
    );
  }
  return data;
}

export async function updateOpportunityResearchApi(
  mode: DashboardDataMode,
  ideaId: string,
  payload: UpdateOpportunityResearchPayload,
): Promise<OpportunityDeskWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/opportunity-desk/ideas/${encodeURIComponent(ideaId)}/research?mode=${encodeURIComponent(mode)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as OpportunityDeskWorkspaceResponse & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(
      data.errors?.[0] || data.error || `Failed to update research notes (${response.status})`,
    );
  }
  return data;
}

export async function deleteUnpublishedOpportunityApi(
  mode: DashboardDataMode,
  ideaId: string,
): Promise<OpportunityDeskWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/opportunity-desk/ideas/${encodeURIComponent(ideaId)}?mode=${encodeURIComponent(mode)}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as OpportunityDeskWorkspaceResponse & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(
      data.errors?.[0] || data.error || `Unable to discard unpublished draft (${response.status})`,
    );
  }
  return data;
}

export async function askOpportunityAssistantApi(
  mode: DashboardDataMode,
  ideaId: string,
  question?: string,
): Promise<OpportunityAiAssistantBrief> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/opportunity-desk/ideas/${encodeURIComponent(ideaId)}/assistant?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ question: question ?? '' }),
    },
  );
  const data = (await response.json()) as {
    brief?: OpportunityAiAssistantBrief;
    error?: string;
    code?: string;
  };
  if (!response.ok || !data.brief) {
    throw new Error(data.error || `AI Research Assistant failed (${response.status})`);
  }
  return data.brief;
}

export async function fetchWhatsAppStateApi(
  mode: DashboardDataMode,
): Promise<WhatsAppWorkspaceState> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/opportunity-desk/whatsapp?mode=${encodeURIComponent(mode)}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await response.json()) as WhatsAppWorkspaceState & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to load WhatsApp settings (${response.status})`);
  }
  return data;
}

export async function updateWhatsAppConsentApi(
  mode: DashboardDataMode,
  payload: UpdateWhatsAppConsentPayload,
): Promise<WhatsAppWorkspaceState> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/opportunity-desk/whatsapp/consent?mode=${encodeURIComponent(mode)}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as WhatsAppWorkspaceState & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(
      data.errors?.[0] || data.error || `Failed to save WhatsApp consent (${response.status})`,
    );
  }
  return data;
}

export async function unsubscribeWhatsAppApi(
  mode: DashboardDataMode,
): Promise<WhatsAppWorkspaceState> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/opportunity-desk/whatsapp/unsubscribe?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as WhatsAppWorkspaceState & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Failed to unsubscribe WhatsApp alerts (${response.status})`);
  }
  return data;
}

export async function sendWhatsAppTestAlertApi(
  mode: DashboardDataMode,
  payload: {
    opportunityId?: string | null;
    category: WhatsAppNotificationCategory;
    summaryLine?: string;
  },
): Promise<{
  log: WhatsAppDeliveryLogEntry;
  state: WhatsAppWorkspaceState;
}> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/opportunity-desk/whatsapp/send-test?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as {
    log?: WhatsAppDeliveryLogEntry;
    state?: WhatsAppWorkspaceState;
    error?: string;
    errors?: string[];
  };
  if (!response.ok || !data.log || !data.state) {
    throw new Error(
      data.errors?.[0] || data.error || `WhatsApp alert test failed (${response.status})`,
    );
  }
  return { log: data.log, state: data.state };
}

export async function fetchSmartAssistantWorkspace(
  mode: DashboardDataMode,
): Promise<SmartAssistantWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/smart-assistant/workspace?mode=${encodeURIComponent(mode)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as SmartAssistantWorkspaceResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to load Smart Assistant (${response.status})`);
  }
  return data;
}

export async function saveSmartAssistantProfile(
  mode: DashboardDataMode,
  payload: SaveSmartAssistantProfilePayload,
): Promise<SmartAssistantProfile> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/smart-assistant/profile?mode=${encodeURIComponent(mode)}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as SmartAssistantProfile & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(data.errors?.[0] || data.error || `Unable to save preferences (${response.status})`);
  }
  return data;
}

export async function saveSmartWatchlistRule(
  mode: DashboardDataMode,
  payload: UpsertSmartWatchlistPayload,
): Promise<SmartWatchlistItem[]> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/smart-assistant/watchlist?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as {
    items?: SmartWatchlistItem[];
    error?: string;
    errors?: string[];
  };
  if (!response.ok || !data.items) {
    throw new Error(data.errors?.[0] || data.error || `Unable to save watchlist rule (${response.status})`);
  }
  return data.items;
}

export async function deleteSmartWatchlistRule(
  mode: DashboardDataMode,
  itemId: string,
): Promise<SmartWatchlistItem[]> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/smart-assistant/watchlist/${encodeURIComponent(itemId)}?mode=${encodeURIComponent(mode)}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const data = (await response.json()) as {
    items?: SmartWatchlistItem[];
    error?: string;
  };
  if (!response.ok || !data.items) {
    throw new Error(data.error || `Unable to remove watchlist rule (${response.status})`);
  }
  return data.items;
}

export async function generateSmartAssistantDigest(
  mode: DashboardDataMode,
  cadence: 'DAILY' | 'WEEKLY',
): Promise<ResearchDigest> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/smart-assistant/digests/generate?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ cadence }),
    },
  );
  const data = (await response.json()) as ResearchDigest & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to generate digest (${response.status})`);
  }
  return data;
}

export async function compareAssistantStocks(
  mode: DashboardDataMode,
  payload: StockComparisonRequest,
): Promise<StockComparisonResult> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/smart-assistant/compare?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as StockComparisonResult & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(data.errors?.[0] || data.error || `Comparison failed (${response.status})`);
  }
  return data;
}

export async function explainAssistantResearch(
  mode: DashboardDataMode,
  payload: PlainLanguageExplanationRequest,
): Promise<PlainLanguageExplanation> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/smart-assistant/explain?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as PlainLanguageExplanation & {
    error?: string;
    errors?: string[];
  };
  if (!response.ok) {
    throw new Error(data.errors?.[0] || data.error || `Explanation failed (${response.status})`);
  }
  return data;
}

export async function queueAssistantWhatsAppPreview(
  mode: DashboardDataMode,
  payload: {
    digestMode: WhatsAppDigestMode;
    entityKey?: string;
    summaryLine?: string;
  },
): Promise<{
  log: WhatsAppDigestDispatchLog;
  dispatchLogs: WhatsAppDigestDispatchLog[];
}> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/smart-assistant/whatsapp/dispatch-preview?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as {
    log?: WhatsAppDigestDispatchLog;
    dispatchLogs?: WhatsAppDigestDispatchLog[];
    error?: string;
    errors?: string[];
  };
  if (!response.ok || !data.log || !data.dispatchLogs) {
    throw new Error(
      data.errors?.[0] || data.error || `WhatsApp digest preview failed (${response.status})`,
    );
  }
  return { log: data.log, dispatchLogs: data.dispatchLogs };
}

export async function fetchDataHealthDashboard(): Promise<DataHealthDashboardResponse> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/data-health/dashboard', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await response.json()) as DataHealthDashboardResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to load Data Health dashboard (${response.status})`);
  }
  return data;
}

export async function runMarketDataSync(payload?: {
  domain?: MarketDataDomain | 'ALL';
  backfillYears?: number;
  incrementalOnly?: boolean;
}): Promise<EngineSyncResult> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/data-health/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload ?? {}),
  });
  const data = (await response.json()) as EngineSyncResult & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Sync request failed (${response.status})`);
  }
  return data;
}

export async function runMarketDataRecalculation(): Promise<RecalculationCascadeSummary> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/data-health/recalculate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await response.json()) as RecalculationCascadeSummary & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Recalculation failed (${response.status})`);
  }
  return data;
}

export async function validateSamplePayload(
  domain: MarketDataDomain,
  records: unknown[],
): Promise<{
  validCount: number;
  rejectedCount: number;
  issues: DataValidationIssue[];
  dedupHashes: string[];
}> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/data-health/validate-sample', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ domain, records }),
  });
  const data = (await response.json()) as {
    validCount?: number;
    rejectedCount?: number;
    issues?: DataValidationIssue[];
    dedupHashes?: string[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Validation failed (${response.status})`);
  }
  return {
    validCount: data.validCount ?? 0,
    rejectedCount: data.rejectedCount ?? 0,
    issues: data.issues ?? [],
    dedupHashes: data.dedupHashes ?? [],
  };
}

// Institutional Backtesting & Performance Validation Engine API clients
export async function fetchBacktestingWorkspaceApi(
  mode: DashboardDataMode,
): Promise<import('../types/backtesting').BacktestingWorkspaceResponse> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/backtesting/workspace?mode=${encodeURIComponent(mode)}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await response.json()) as import('../types/backtesting').BacktestingWorkspaceResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to load Backtesting workspace (${response.status})`);
  }
  return data;
}

export async function runStrategyBacktestApi(
  mode: DashboardDataMode,
  config: Partial<import('../types/backtesting').BacktestStrategyConfig>,
): Promise<import('../types/backtesting').BacktestRunResult> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/backtesting/run?mode=${encodeURIComponent(mode)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(config),
  });
  const data = (await response.json()) as import('../types/backtesting').BacktestRunResult & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Backtest failed (${response.status})`);
  }
  return data;
}

export async function updateStrategyApprovalApi(
  mode: DashboardDataMode,
  category: import('../types/opportunityDesk').OpportunityCategory,
  payload: {
    status: import('../types/backtesting').StrategyApprovalStatus;
    rationale: string;
    overrideAccepted?: boolean;
  },
): Promise<import('../types/backtesting').StrategyApprovalRecord> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/backtesting/strategies/${encodeURIComponent(category)}/approval?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as import('../types/backtesting').StrategyApprovalRecord & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Approval update failed (${response.status})`);
  }
  return data;
}

export async function createPaperPositionApi(
  mode: DashboardDataMode,
  payload: {
    strategyCategory: import('../types/opportunityDesk').OpportunityCategory;
    symbol: string;
    companyName: string;
    entryPriceInr: number;
    quantity: number;
    stopLossInr?: number | null;
    targetPriceInr?: number | null;
    notes?: string;
  },
): Promise<import('../types/backtesting').PaperPortfolioPosition> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/backtesting/paper-positions?mode=${encodeURIComponent(mode)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as import('../types/backtesting').PaperPortfolioPosition & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to add paper position (${response.status})`);
  }
  return data;
}

export async function closePaperPositionApi(
  mode: DashboardDataMode,
  positionId: string,
  exitPriceInr: number,
): Promise<import('../types/backtesting').PaperPortfolioPosition> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/backtesting/paper-positions/${encodeURIComponent(positionId)}/close?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ exitPriceInr }),
    },
  );
  const data = (await response.json()) as import('../types/backtesting').PaperPortfolioPosition & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to close paper position (${response.status})`);
  }
  return data;
}

export async function appendThesisRevisionApi(
  mode: DashboardDataMode,
  ideaId: string,
  payload: { revisionNote: string; newStatus?: string },
): Promise<import('../types/backtesting').PublishedIdeaThesisRevision> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/backtesting/published-ideas/${encodeURIComponent(ideaId)}/revisions?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as import('../types/backtesting').PublishedIdeaThesisRevision & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to record thesis revision (${response.status})`);
  }
  return data;
}

export async function explainBacktestRunApi(
  mode: DashboardDataMode,
  runId: string,
  question?: string,
): Promise<import('../types/backtesting').BacktestAiExplanation> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/backtesting/runs/${encodeURIComponent(runId)}/explain?mode=${encodeURIComponent(mode)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ question }),
    },
  );
  const data = (await response.json()) as import('../types/backtesting').BacktestAiExplanation & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `AI explanation failed (${response.status})`);
  }
  return data;
}

export async function fetchWhatsAppAutomationDashboardApi(): Promise<
  import('../types/whatsappAutomation').WhatsAppAutomationDashboardResponse
> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/whatsapp-automation/dashboard', {
    method: 'GET',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
  const data = (await response.json()) as import('../types/whatsappAutomation').WhatsAppAutomationDashboardResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to load WhatsApp automation dashboard (${response.status})`);
  }
  return data;
}

export async function updateWhatsAppSettingsApi(payload: Partial<{
  masterKillSwitch: boolean;
  sandboxMode: boolean;
  maxMessagesPerDay: number;
  maxRetries: number;
}>): Promise<import('../types/whatsappAutomation').WhatsAppAutomationSettings> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/whatsapp-automation/settings', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as import('../types/whatsappAutomation').WhatsAppAutomationSettings & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to update WhatsApp settings (${response.status})`);
  }
  return data;
}

export async function saveWhatsAppPreferencesApi(payload: {
  optedIn: boolean;
  consentAccepted: boolean;
  phoneNumber?: string;
  preferredLanguage: import('../types/whatsappAutomation').NotificationLanguage;
  frequency: import('../types/whatsappAutomation').NotificationFrequency;
  enabledEventTypes: import('../types/whatsappAutomation').NotificationEventType[];
  enabledOpportunityCategories: import('../types/opportunityDesk').OpportunityCategory[];
  quietHoursStartIst: string;
  quietHoursEndIst: string;
  allowCriticalDuringQuietHours?: boolean;
}): Promise<import('../types/whatsappAutomation').WhatsAppAutomationPreferences> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/whatsapp-automation/preferences', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as import('../types/whatsappAutomation').WhatsAppAutomationPreferences & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to save WhatsApp preferences (${response.status})`);
  }
  return data;
}

export async function unsubscribeWhatsAppAutomationApi(): Promise<
  import('../types/whatsappAutomation').WhatsAppAutomationPreferences
> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/whatsapp-automation/unsubscribe', {
    method: 'POST',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
  const data = (await response.json()) as import('../types/whatsappAutomation').WhatsAppAutomationPreferences & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to unsubscribe (${response.status})`);
  }
  return data;
}

export async function enqueueWhatsAppJobApi(payload: {
  summary: import('../types/whatsappAutomation').ResearchSummaryPayload;
  scheduledForIso?: string;
  languageOverride?: import('../types/whatsappAutomation').NotificationLanguage;
}): Promise<import('../types/whatsappAutomation').WhatsAppNotificationJob> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/whatsapp-automation/queue/enqueue', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as import('../types/whatsappAutomation').WhatsAppNotificationJob & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to enqueue notification (${response.status})`);
  }
  return data;
}

export async function processWhatsAppQueueApi(): Promise<{
  processed: number;
  sent: number;
  heldOrBlocked: number;
  failed: number;
}> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/whatsapp-automation/queue/process', {
    method: 'POST',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
  const data = (await response.json()) as {
    processed: number;
    sent: number;
    heldOrBlocked: number;
    failed: number;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Unable to process queue (${response.status})`);
  }
  return data;
}

export async function createWhatsAppCampaignApi(payload: {
  name: string;
  eventType: import('../types/whatsappAutomation').NotificationEventType;
  language: import('../types/whatsappAutomation').NotificationLanguage;
  scheduledForIso: string;
}): Promise<import('../types/whatsappAutomation').WhatsAppCampaignRecord> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/whatsapp-automation/campaigns', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as import('../types/whatsappAutomation').WhatsAppCampaignRecord & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to schedule campaign (${response.status})`);
  }
  return data;
}

export async function requestPasswordRecoveryApi(email: string): Promise<{
  ok: true;
  status: 'REQUEST_ACCEPTED' | 'UNCONFIGURED';
  message: string;
}> {
  const response = await fetch('/api/platform/auth/recover-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email }),
  });
  const data = (await response.json()) as {
    ok?: true;
    status?: 'REQUEST_ACCEPTED' | 'UNCONFIGURED';
    message?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Unable to request password recovery (${response.status})`);
  }
  return {
    ok: true,
    status: data.status ?? 'UNCONFIGURED',
    message: data.message ?? 'Recovery request processed.',
  };
}

export async function fetchAdminControlCentreApi(): Promise<
  import('../types/platformRbac').AdminControlCentreDashboardResponse
> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/platform/admin/dashboard', {
    method: 'GET',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
  const data = (await response.json()) as import('../types/platformRbac').AdminControlCentreDashboardResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to load Admin Control Centre (${response.status})`);
  }
  return data;
}

export async function updatePlatformUserRoleApi(
  userId: string,
  role: import('../types/platformRbac').PlatformRole,
): Promise<import('../types/platformRbac').PlatformUserProfile> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/platform/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ role }),
  });
  const data = (await response.json()) as import('../types/platformRbac').PlatformUserProfile & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to update role (${response.status})`);
  }
  return data;
}

export async function updatePlatformGovernanceApi(
  patch: Partial<{
    publicRegistrationEnabled: boolean;
    personalisedAdviceEnabled: boolean;
    paidServicesEnabled: boolean;
    liveAutomatedAlertsEnabled: boolean;
    enforceAdminMfa: boolean;
    emergencyLockdown: boolean;
    publicationFreeze: boolean;
    retentionPolicyDays: number;
    sebiRaRegistrationNumber: string | null;
    sebiIaRegistrationNumber: string | null;
    legalApprovalReference: string | null;
  }>,
): Promise<import('../types/platformRbac').PlatformGovernanceSettings> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/platform/admin/governance', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = (await response.json()) as import('../types/platformRbac').PlatformGovernanceSettings & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to update governance (${response.status})`);
  }
  return data;
}

export async function enrollAdminMfaApi(): Promise<{
  secretBase32: string;
  otpAuthUri: string;
  issuer: string;
}> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/platform/admin/mfa/enroll', {
    method: 'POST',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
  const data = (await response.json()) as {
    secretBase32: string;
    otpAuthUri: string;
    issuer: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Unable to start MFA enrollment (${response.status})`);
  }
  return data;
}

export async function verifyAdminMfaApi(code: string): Promise<{ mfaEnabled: boolean }> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/platform/admin/mfa/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ code }),
  });
  const data = (await response.json()) as { mfaEnabled: boolean; error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Invalid MFA code (${response.status})`);
  }
  return data;
}

export async function revokeUserSessionApi(
  sessionId: string,
): Promise<import('../types/platformRbac').UserSessionRecord> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/platform/sessions/${encodeURIComponent(sessionId)}/revoke`, {
    method: 'POST',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
  const data = (await response.json()) as import('../types/platformRbac').UserSessionRecord & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to revoke session (${response.status})`);
  }
  return data;
}

export async function createResearchPublicationApi(payload: {
  symbol: string;
  companyName: string;
  title: string;
  summary: string;
  classification?: import('../types/platformRbac').ResearchClassification;
  methodologyDisclosure?: string;
  conflictOfInterestDisclosure?: string;
  riskDisclosure?: string;
}): Promise<import('../types/platformRbac').ResearchPublicationRecord> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/platform/research', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as import('../types/platformRbac').ResearchPublicationRecord & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to create draft (${response.status})`);
  }
  return data;
}

export async function transitionResearchPublicationApi(
  publicationId: string,
  payload: {
    toStatus: import('../types/platformRbac').ResearchWorkflowStatus;
    note?: string;
    withdrawnReason?: string | null;
  },
): Promise<import('../types/platformRbac').ResearchPublicationRecord> {
  const token = requireInMemoryToken();
  const response = await fetch(
    `/api/platform/research/${encodeURIComponent(publicationId)}/transition`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as import('../types/platformRbac').ResearchPublicationRecord & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Workflow transition denied (${response.status})`);
  }
  return data;
}

export async function fileInvestorGrievanceApi(payload: {
  subject: string;
  description: string;
  category: import('../types/platformRbac').InvestorGrievanceRecord['category'];
}): Promise<import('../types/platformRbac').InvestorGrievanceRecord> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/platform/grievances', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as import('../types/platformRbac').InvestorGrievanceRecord & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to file grievance (${response.status})`);
  }
  return data;
}

export async function updateInvestorGrievanceApi(
  grievanceId: string,
  payload: {
    status: import('../types/platformRbac').GrievanceStatus;
    resolutionNote?: string;
  },
): Promise<import('../types/platformRbac').InvestorGrievanceRecord> {
  const token = requireInMemoryToken();
  const response = await fetch(`/api/platform/grievances/${encodeURIComponent(grievanceId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as import('../types/platformRbac').InvestorGrievanceRecord & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to update grievance (${response.status})`);
  }
  return data;
}

export async function recordUserConsentApi(payload: {
  consentType: import('../types/platformRbac').UserConsentRecord['consentType'];
  policyVersion: string;
  granted: boolean;
  consentText: string;
}): Promise<import('../types/platformRbac').UserConsentRecord> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/platform/privacy/consent', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as import('../types/platformRbac').UserConsentRecord & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to record consent (${response.status})`);
  }
  return data;
}

export async function exportPersonalDataApi(): Promise<Record<string, unknown>> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/platform/privacy/export', {
    method: 'GET',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
  const data = (await response.json()) as Record<string, unknown> & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to export personal data (${response.status})`);
  }
  return data;
}

export async function requestAccountDeletionApi(
  confirmationText: string,
): Promise<import('../types/platformRbac').PrivacyDataRequestRecord> {
  const token = requireInMemoryToken();
  const response = await fetch('/api/platform/privacy/delete-request', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ confirmationText }),
  });
  const data = (await response.json()) as import('../types/platformRbac').PrivacyDataRequestRecord & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Unable to submit deletion request (${response.status})`);
  }
  return data;
}



