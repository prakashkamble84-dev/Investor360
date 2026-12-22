import { Award, BookOpen, Calculator, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PillarBreakdownAndInspector } from '../components/scoring/PillarBreakdownAndInspector';
import { SavedScoresHistoryPanel } from '../components/scoring/SavedScoresHistoryPanel';
import { ScoringOverviewBanner } from '../components/scoring/ScoringOverviewBanner';
import { WeightsPenaltiesAndRisksPanel } from '../components/scoring/WeightsPenaltiesAndRisksPanel';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import {
  deleteSavedInvestmentScoreApi,
  evaluateInvestmentScoreWithWeightsApi,
  explainInvestmentScoreWithAiApi,
  fetchCompanyInvestmentScoringWorkspace,
  fetchScoringCompanies,
  saveInvestmentScoreApi,
} from '../services/api';
import type { FinancialCompanySummary } from '../types/financialAnalysis';
import type {
  AiScoringExplanation,
  CompanyInvestmentScoringResponse,
  InvestmentScoreEvaluation,
  SavedInvestmentScoreRecord,
  ScoringWeightsConfig,
} from '../types/investmentScoring';
import type { AccountingBasis, DashboardDataMode, ExchangeScope } from '../types/market';
import type { ScreenerStockRow } from '../types/screener';
import { formatExchangeIdentifier } from '../utils/formatters';
import {
  DEFAULT_SCORING_WEIGHTS,
  validateScoringWeightsConfig,
} from '../utils/investmentScoring';

interface InvestmentScoringModuleProps {
  exchangeScope: ExchangeScope;
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  selectedCompany: ScreenerStockRow | null;
  onOpenFinancialAnalysis?: (company: ScreenerStockRow) => void;
  onOpenBusinessQuality?: (company: ScreenerStockRow) => void;
  onOpenIntrinsicValuation?: (company: ScreenerStockRow) => void;
  onBackToScreener?: () => void;
}

const DATA_MODE_OPTIONS = [
  { value: 'live' as const, label: 'Live Feed' },
  { value: 'demo' as const, label: 'DEMO Sample' },
];

const BASIS_OPTIONS = [
  { value: 'CONSOLIDATED' as const, label: 'Consolidated' },
  { value: 'STANDALONE' as const, label: 'Standalone' },
];

function toScreenerRowProxy(company: FinancialCompanySummary): ScreenerStockRow {
  return {
    id: company.id,
    isin: company.isin,
    nseSymbol: company.nseSymbol,
    bseScripCode: company.bseScripCode,
    primaryExchange: company.primaryExchange,
    companyName: company.companyName,
    sector: company.sector,
    industry: company.industry,
    marketCapCategory: company.marketCapCategory,
    lastPriceInr: company.lastPriceInr,
    marketCapCr: company.marketCapCr,
    peRatio: company.peRatio,
    pbRatio: company.pbRatio,
    roePct: null,
    rocePct: null,
    debtToEquity: null,
    revenueGrowthPct: null,
    profitGrowthPct: null,
    priceDataTier: company.priceDataTier,
    marketDataSource: company.marketDataSource,
    marketDataUpdatedAt: company.marketDataUpdatedAt,
    fundamentalDataTier: 'UNAVAILABLE',
    fiscalYear: null,
    accountingBasis: null,
    fundamentalSource: null,
    fundamentalUpdatedAt: null,
    isDemo: company.isDemo,
  };
}

export function InvestmentScoringModule({
  exchangeScope,
  dataMode,
  onDataModeChange,
  selectedCompany,
  onOpenFinancialAnalysis,
  onOpenBusinessQuality,
  onOpenIntrinsicValuation,
  onBackToScreener,
}: InvestmentScoringModuleProps) {
  const [companies, setCompanies] = useState<FinancialCompanySummary[]>([]);
  const [companiesLoading, setCompaniesLoading] = useState(true);
  const [companiesNotice, setCompaniesNotice] = useState<string | null>(null);
  const [companiesError, setCompaniesError] = useState<string | null>(null);
  const [databaseConnected, setDatabaseConnected] = useState(false);

  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(
    selectedCompany?.id ?? null,
  );
  const [requestedBasis, setRequestedBasis] = useState<AccountingBasis>('CONSOLIDATED');
  const [selectionFallbackNote, setSelectionFallbackNote] = useState<string | null>(null);

  const [workspace, setWorkspace] = useState<CompanyInvestmentScoringResponse | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [weights, setWeights] = useState<ScoringWeightsConfig>({ ...DEFAULT_SCORING_WEIGHTS });
  const [evaluation, setEvaluation] = useState<InvestmentScoreEvaluation | null>(null);
  const [recalculating, setRecalculating] = useState(false);
  const [weightError, setWeightError] = useState<string | null>(null);

  const [aiExplanation, setAiExplanation] = useState<AiScoringExplanation | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [savedScores, setSavedScores] = useState<SavedInvestmentScoreRecord[]>([]);
  const [savingScore, setSavingScore] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const pendingSavedRecordRef = useRef<SavedInvestmentScoreRecord | null>(null);

  const loadCompanies = useCallback(async (mode: DashboardDataMode) => {
    setCompaniesLoading(true);
    setCompaniesError(null);
    try {
      const res = await fetchScoringCompanies(mode);
      setCompanies(res.companies);
      setCompaniesNotice(res.databaseNotice);
      setDatabaseConnected(res.databaseConnected);
    } catch (err) {
      setCompaniesError(
        err instanceof Error ? err.message : 'Unable to load companies for investment scoring.',
      );
      setCompanies([]);
    } finally {
      setCompaniesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCompanies(dataMode);
  }, [dataMode, loadCompanies]);

  const filteredCompanies = useMemo(() => {
    if (exchangeScope === 'ALL') return companies;
    return companies.filter((c) => c.primaryExchange === exchangeScope);
  }, [companies, exchangeScope]);

  useEffect(() => {
    if (filteredCompanies.length === 0) {
      setActiveCompanyId(null);
      setWorkspace(null);
      setEvaluation(null);
      setSelectionFallbackNote(null);
      return;
    }

    if (selectedCompany) {
      const match = filteredCompanies.find(
        (c) =>
          c.id === selectedCompany.id ||
          (selectedCompany.isin && c.isin === selectedCompany.isin) ||
          (selectedCompany.nseSymbol && c.nseSymbol === selectedCompany.nseSymbol),
      );
      if (match) {
        setActiveCompanyId(match.id);
        setSelectionFallbackNote(null);
        return;
      }
      if (activeCompanyId && filteredCompanies.some((c) => c.id === activeCompanyId)) {
        return;
      }
      setActiveCompanyId(filteredCompanies[0].id);
      setSelectionFallbackNote(
        `${selectedCompany.companyName} is not in the current ${dataMode.toUpperCase()} feed; showing ${filteredCompanies[0].companyName}.`,
      );
      return;
    }

    if (!activeCompanyId || !filteredCompanies.some((c) => c.id === activeCompanyId)) {
      setActiveCompanyId(filteredCompanies[0].id);
      setSelectionFallbackNote(null);
    }
  }, [filteredCompanies, selectedCompany, activeCompanyId, dataMode]);

  const loadWorkspace = useCallback(
    async (companyId: string, mode: DashboardDataMode, basis: AccountingBasis) => {
      setWorkspaceLoading(true);
      setWorkspaceError(null);
      setWeightError(null);
      setSaveError(null);
      setSaveSuccess(null);
      setAiError(null);
      try {
        const res = await fetchCompanyInvestmentScoringWorkspace(companyId, mode, basis);
        setWorkspace(res);
        setSavedScores(res.savedScores);
        setAiExplanation(res.aiExplanation);

        const pending = pendingSavedRecordRef.current;
        if (pending && pending.companyId === companyId) {
          pendingSavedRecordRef.current = null;
          setWeights(pending.weights);
          const customEval = await evaluateInvestmentScoreWithWeightsApi(
            companyId,
            mode,
            res.activeBasis,
            pending.weights,
          );
          setEvaluation(customEval);
          setSaveSuccess(`Loaded weights from saved ${pending.companyName} snapshot.`);
        } else {
          setWeights(res.evaluation.weights);
          setEvaluation(res.evaluation);
        }
      } catch (err) {
        setWorkspaceError(
          err instanceof Error ? err.message : 'Unable to load investment scoring workspace.',
        );
        setWorkspace(null);
        setEvaluation(null);
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!activeCompanyId) return;
    void loadWorkspace(activeCompanyId, dataMode, requestedBasis);
  }, [activeCompanyId, dataMode, requestedBasis, loadWorkspace]);

  const applyWeightsOnServer = useCallback(
    async (targetWeights: ScoringWeightsConfig) => {
      if (!workspace || !activeCompanyId) return;
      const check = validateScoringWeightsConfig(targetWeights);
      if (!check.valid) {
        setWeightError(check.errors[0] ?? 'Weights must total 100%.');
        return;
      }

      setRecalculating(true);
      setWeightError(null);
      setAiExplanation(null);
      setAiError(null);
      try {
        const nextEval = await evaluateInvestmentScoreWithWeightsApi(
          activeCompanyId,
          dataMode,
          workspace.activeBasis,
          targetWeights,
        );
        setEvaluation(nextEval);
      } catch (err) {
        setWeightError(
          err instanceof Error ? err.message : 'Failed to evaluate custom weights.',
        );
      } finally {
        setRecalculating(false);
      }
    },
    [workspace, activeCompanyId, dataMode],
  );

  const handleResetWeights = useCallback(() => {
    const defaults = { ...DEFAULT_SCORING_WEIGHTS };
    setWeights(defaults);
    setWeightError(null);
    void applyWeightsOnServer(defaults);
  }, [applyWeightsOnServer]);

  const handleRequestAiExplanation = useCallback(async () => {
    if (!workspace || !activeCompanyId || !evaluation) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await explainInvestmentScoreWithAiApi(
        activeCompanyId,
        dataMode,
        workspace.activeBasis,
        evaluation.weights,
      );
      setAiExplanation(res.explanation);
      setEvaluation(res.evaluation);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to generate Gemini explanation.',
      );
    } finally {
      setAiLoading(false);
    }
  }, [workspace, activeCompanyId, dataMode, evaluation]);

  const handleSaveScore = useCallback(
    async (analystThesisNote: string) => {
      if (!workspace || !activeCompanyId || !evaluation) return;
      const check = validateScoringWeightsConfig(weights);
      if (!check.valid) {
        setSaveError(check.errors[0] ?? 'Fix pillar weights to total 100% before saving.');
        return;
      }

      setSavingScore(true);
      setSaveError(null);
      setSaveSuccess(null);
      try {
        const res = await saveInvestmentScoreApi(activeCompanyId, dataMode, {
          accountingBasis: workspace.activeBasis,
          weights,
          analystThesisNote: analystThesisNote || null,
        });
        setSavedScores(res.savedScores);
        setSaveSuccess(
          `Saved ${res.savedScore.companyName} scorecard (${res.savedScore.compositeScore.toFixed(1)} · ${res.savedScore.rating}).`,
        );
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Unable to save score snapshot.');
      } finally {
        setSavingScore(false);
      }
    },
    [workspace, activeCompanyId, evaluation, weights, dataMode],
  );

  const handleLoadWeights = useCallback(
    (record: SavedInvestmentScoreRecord) => {
      setSaveError(null);
      setSaveSuccess(null);
      setWeightError(null);
      if (record.companyId === activeCompanyId && workspace) {
        setWeights(record.weights);
        if (record.accountingBasis !== workspace.activeBasis) {
          pendingSavedRecordRef.current = record;
          setRequestedBasis(record.accountingBasis);
        } else {
          void applyWeightsOnServer(record.weights);
          setSaveSuccess(`Loaded weights from ${record.companyName} snapshot.`);
        }
        return;
      }

      pendingSavedRecordRef.current = record;
      setRequestedBasis(record.accountingBasis);
      setActiveCompanyId(record.companyId);
    },
    [activeCompanyId, workspace, applyWeightsOnServer],
  );

  const handleDeleteScore = useCallback(
    async (scoreId: string) => {
      setDeletingId(scoreId);
      setSaveError(null);
      setSaveSuccess(null);
      try {
        const res = await deleteSavedInvestmentScoreApi(scoreId, dataMode);
        setSavedScores(res.savedScores);
        setSaveSuccess('Deleted saved investment score snapshot.');
      } catch (err) {
        setSaveError(
          err instanceof Error ? err.message : 'Unable to delete saved score snapshot.',
        );
      } finally {
        setDeletingId(null);
      }
    },
    [dataMode],
  );

  const activeCompanySummary = useMemo(
    () => filteredCompanies.find((c) => c.id === activeCompanyId) ?? null,
    [filteredCompanies, activeCompanyId],
  );

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <Surface className="p-4 sm:p-5 space-y-4">
        <SectionHeader
          title="06 · Integrated Investment Scoring Engine"
          description="Deterministic three-pillar scoring across Business Quality (/100), Financial Strength (/100), and Valuation Attractiveness (/100) with configurable weights, risk penalties, and data-coverage safeguards."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                options={DATA_MODE_OPTIONS}
                value={dataMode}
                onChange={onDataModeChange}
                ariaLabel="Investment scoring data mode"
                size="sm"
              />
              <button
                type="button"
                onClick={() => void loadCompanies(dataMode)}
                className="inline-flex items-center gap-1.5 rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-white transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>
          }
        />

        {dataMode === 'demo' ? (
          <div className="rounded-md border border-amber-800/70 bg-amber-950/25 px-3.5 py-2 text-xs text-amber-200">
            <span className="font-semibold uppercase tracking-wider">DEMO Dataset Active:</span>{' '}
            Evaluating integrated DEMO company financials, governance assessments, and DCF valuation outputs. Missing metrics strictly score zero and lower coverage.
          </div>
        ) : null}

        {selectionFallbackNote ? (
          <div className="rounded-md border border-slate-800 bg-[#0B0F14] px-3.5 py-2 text-xs text-slate-300">
            {selectionFallbackNote}
          </div>
        ) : null}

        {filteredCompanies.length > 0 ? (
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between border-t border-slate-800/80 pt-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end flex-1">
              <label className="block flex-1 max-w-md space-y-1">
                <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Target Company ({exchangeScope} Scope)
                </span>
                <select
                  aria-label="Target Company for Investment Scoring"
                  value={activeCompanyId ?? ''}
                  onChange={(e) => setActiveCompanyId(e.target.value || null)}
                  className="w-full rounded border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {filteredCompanies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName} (
                      {formatExchangeIdentifier(c.primaryExchange, c.nseSymbol, c.bseScripCode)}) —{' '}
                      {c.sector}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1">
                <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Accounting Basis
                </span>
                <SegmentedControl
                  options={BASIS_OPTIONS}
                  value={requestedBasis}
                  onChange={setRequestedBasis}
                  ariaLabel="Scoring accounting basis selector"
                  size="sm"
                />
              </div>
            </div>

            {activeCompanySummary ? (
              <div className="flex flex-wrap items-center gap-2">
                {onOpenFinancialAnalysis ? (
                  <button
                    type="button"
                    onClick={() => onOpenFinancialAnalysis(toScreenerRowProxy(activeCompanySummary))}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-700 hover:text-white transition-colors"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Financials
                  </button>
                ) : null}
                {onOpenBusinessQuality ? (
                  <button
                    type="button"
                    onClick={() => onOpenBusinessQuality(toScreenerRowProxy(activeCompanySummary))}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-700 hover:text-white transition-colors"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Business Quality
                  </button>
                ) : null}
                {onOpenIntrinsicValuation ? (
                  <button
                    type="button"
                    onClick={() => onOpenIntrinsicValuation(toScreenerRowProxy(activeCompanySummary))}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-700 hover:text-white transition-colors"
                  >
                    <Calculator className="h-3.5 w-3.5" />
                    Valuation
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </Surface>

      {/* Loading / Error / Empty States */}
      {companiesLoading || workspaceLoading ? (
        <Surface className="p-8 text-center text-xs text-slate-400">
          Computing integrated three-pillar deterministic scores across financials, governance, and valuation...
        </Surface>
      ) : companiesError || workspaceError ? (
        <Surface className="p-6">
          <EmptyState
            icon={<Award className="h-5 w-5 text-red-300" />}
            title="Investment Scoring Error"
            description={companiesError ?? workspaceError ?? 'Unable to compute investment score.'}
            action={
              <button
                type="button"
                onClick={() => void loadCompanies(dataMode)}
                className="rounded bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                Retry Loading
              </button>
            }
          />
        </Surface>
      ) : filteredCompanies.length === 0 ? (
        <Surface className="p-6">
          <EmptyState
            icon={<Award className="h-5 w-5 text-slate-400" />}
            title={
              dataMode === 'live' && !databaseConnected
                ? 'Live Scoring Feed Not Connected'
                : 'No Companies Available for Scoring'
            }
            description={
              companiesNotice ??
              'No verified companies found in the current scope. Connect Supabase filings or switch to DEMO Sample to inspect deterministic multi-pillar investment scoring.'
            }
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                {dataMode === 'live' ? (
                  <button
                    type="button"
                    onClick={() => onDataModeChange('demo')}
                    className="rounded bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500"
                  >
                    Switch to DEMO Sample
                  </button>
                ) : null}
                {onBackToScreener ? (
                  <button
                    type="button"
                    onClick={onBackToScreener}
                    className="rounded border border-slate-700 bg-[#0B0F14] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-600"
                  >
                    Open Stock Screener
                  </button>
                ) : null}
              </div>
            }
          />
        </Surface>
      ) : workspace && evaluation ? (
        <div className="space-y-4">
          {workspace.basisNotice ? (
            <div className="rounded-md border border-slate-800 bg-[#111620] px-4 py-2 text-xs text-slate-300">
              {workspace.basisNotice}
            </div>
          ) : null}

          <ScoringOverviewBanner evaluation={evaluation} recalculating={recalculating} />

          <PillarBreakdownAndInspector evaluation={evaluation} />

          <WeightsPenaltiesAndRisksPanel
            weights={weights}
            onWeightsChange={(next) => {
              setWeights(next);
              setWeightError(null);
            }}
            onApplyWeights={() => void applyWeightsOnServer(weights)}
            onResetWeights={handleResetWeights}
            recalculating={recalculating}
            weightError={weightError}
            evaluation={evaluation}
            aiExplanation={aiExplanation}
            aiLoading={aiLoading}
            aiError={aiError}
            onRequestAiExplanation={() => void handleRequestAiExplanation()}
          />

          <SavedScoresHistoryPanel
            savedScores={savedScores}
            storageMode={workspace.storageMode}
            companyName={workspace.company.companyName}
            saving={savingScore}
            deletingId={deletingId}
            saveError={saveError}
            saveSuccess={saveSuccess}
            onSaveScore={handleSaveScore}
            onLoadWeights={handleLoadWeights}
            onDeleteScore={handleDeleteScore}
          />
        </div>
      ) : null}
    </div>
  );
}
