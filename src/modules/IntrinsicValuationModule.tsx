import { BookOpen, Calculator, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import { AssumptionsAndDriversPanel } from '../components/valuation/AssumptionsAndDriversPanel';
import { ScenarioComparisonAndBreakdown } from '../components/valuation/ScenarioComparisonAndBreakdown';
import { SensitivityAndHistoricalPanel } from '../components/valuation/SensitivityAndHistoricalPanel';
import { ValuationSummaryBanner } from '../components/valuation/ValuationSummaryBanner';
import {
  calculateValuationPreviewApi,
  deleteValuationModelApi,
  fetchCompanyValuationWorkspace,
  fetchValuationCompanies,
  saveValuationModelApi,
} from '../services/api';
import type { FinancialCompanySummary } from '../types/financialAnalysis';
import type { AccountingBasis, DashboardDataMode, ExchangeScope } from '../types/market';
import type { ScreenerStockRow } from '../types/screener';
import type {
  CompanyValuationWorkspaceResponse,
  SavedValuationModelRecord,
  ValuationCalculationResult,
  ValuationInputAssumptions,
  ValuationMethodology,
  ValuationScenarioKey,
} from '../types/valuation';
import { formatExchangeIdentifier } from '../utils/formatters';
import { validateValuationAssumptions } from '../utils/valuationEngine';

interface IntrinsicValuationModuleProps {
  exchangeScope: ExchangeScope;
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  selectedCompany: ScreenerStockRow | null;
  onOpenFinancialAnalysis?: (company: ScreenerStockRow) => void;
  onOpenBusinessQuality?: (company: ScreenerStockRow) => void;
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

export function IntrinsicValuationModule({
  exchangeScope,
  dataMode,
  onDataModeChange,
  selectedCompany,
  onOpenFinancialAnalysis,
  onOpenBusinessQuality,
  onBackToScreener,
}: IntrinsicValuationModuleProps) {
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

  const [workspace, setWorkspace] = useState<CompanyValuationWorkspaceResponse | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [assumptions, setAssumptions] = useState<ValuationInputAssumptions | null>(null);
  const [calculation, setCalculation] = useState<ValuationCalculationResult | null>(null);
  const [activeScenario, setActiveScenario] = useState<ValuationScenarioKey>('BASE');
  const [recalculating, setRecalculating] = useState(false);

  const [savedModels, setSavedModels] = useState<SavedValuationModelRecord[]>([]);
  const [savingModel, setSavingModel] = useState(false);
  const [deletingModelId, setDeletingModelId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const pendingSavedModelToLoadRef = useRef<SavedValuationModelRecord | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const lastWorkspaceKeyRef = useRef<string | null>(null);

  const loadCompanies = useCallback(async (mode: DashboardDataMode) => {
    setCompaniesLoading(true);
    setCompaniesError(null);
    try {
      const res = await fetchValuationCompanies(mode);
      setCompanies(res.companies);
      setCompaniesNotice(res.databaseNotice);
      setDatabaseConnected(res.databaseConnected);
    } catch (err) {
      setCompaniesError(
        err instanceof Error ? err.message : 'Unable to load companies for valuation.',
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

  // Keep activeCompanyId synced with Screener selection & dataMode switches
  useEffect(() => {
    if (filteredCompanies.length === 0) {
      setActiveCompanyId(null);
      setWorkspace(null);
      setAssumptions(null);
      setCalculation(null);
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
      setSaveError(null);
      setSaveSuccess(null);
      try {
        const res = await fetchCompanyValuationWorkspace(companyId, mode, basis);
        setWorkspace(res);
        setSavedModels(res.savedModels);

        const pendingModel = pendingSavedModelToLoadRef.current;
        if (pendingModel && pendingModel.companyId === companyId) {
          pendingSavedModelToLoadRef.current = null;
          setAssumptions(pendingModel.assumptions);
          const calc = await calculateValuationPreviewApi(
            companyId,
            mode,
            res.activeBasis,
            pendingModel.assumptions,
          );
          setCalculation(calc);
          setSaveSuccess(`Loaded saved valuation model "${pendingModel.modelName}".`);
        } else {
          setAssumptions(res.defaultAssumptions);
          setCalculation(res.calculation);
        }
        lastWorkspaceKeyRef.current = `${companyId}:${mode}:${res.activeBasis}`;
      } catch (err) {
        setWorkspaceError(
          err instanceof Error ? err.message : 'Unable to load intrinsic valuation workspace.',
        );
        setWorkspace(null);
        setAssumptions(null);
        setCalculation(null);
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

  const executeServerCalculation = useCallback(
    async (nextAssumptions: ValuationInputAssumptions) => {
      if (!workspace || !activeCompanyId) return;

      const validation = validateValuationAssumptions(nextAssumptions);
      if (!validation.valid) {
        setCalculation((prev) =>
          prev
            ? {
                ...prev,
                valid: false,
                validationErrors: validation.errors,
              }
            : prev,
        );
        return;
      }

      setRecalculating(true);
      try {
        const calc = await calculateValuationPreviewApi(
          activeCompanyId,
          dataMode,
          workspace.activeBasis,
          nextAssumptions,
        );
        setCalculation(calc);
      } catch (err) {
        setCalculation((prev) =>
          prev
            ? {
                ...prev,
                valid: false,
                validationErrors: [
                  err instanceof Error ? err.message : 'Valuation recalculation failed.',
                ],
              }
            : prev,
        );
      } finally {
        setRecalculating(false);
      }
    },
    [workspace, activeCompanyId, dataMode],
  );

  const handleAssumptionsChange = useCallback(
    (next: ValuationInputAssumptions) => {
      let normalizedNext = next;
      if (workspace && !next.overrideBaseMetrics && assumptions?.overrideBaseMetrics) {
        normalizedNext = {
          ...next,
          baseRevenueCr: workspace.benchmarks.reportedRevenueCr,
          basePatCr: workspace.benchmarks.reportedPatCr,
          baseDepreciationCr: workspace.benchmarks.reportedDepreciationCr,
        };
      }
      setAssumptions(normalizedNext);
      setSaveSuccess(null);

      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        void executeServerCalculation(normalizedNext);
      }, 280);
    },
    [workspace, assumptions?.overrideBaseMetrics, executeServerCalculation],
  );

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleMethodologyChange = useCallback(
    (methodology: ValuationMethodology) => {
      if (!assumptions) return;
      const next = { ...assumptions, primaryMethodology: methodology };
      setAssumptions(next);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      void executeServerCalculation(next);
    },
    [assumptions, executeServerCalculation],
  );

  const handleResetToDefaults = useCallback(() => {
    if (!workspace) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    setAssumptions(workspace.defaultAssumptions);
    setCalculation(workspace.calculation);
    setSaveSuccess('Assumptions reset to verified reported benchmarks.');
    setSaveError(null);
  }, [workspace]);

  const handleSaveModel = useCallback(
    async (modelName: string, notes: string) => {
      if (!workspace || !assumptions || !activeCompanyId) return;
      setSavingModel(true);
      setSaveError(null);
      setSaveSuccess(null);
      try {
        const res = await saveValuationModelApi(activeCompanyId, dataMode, {
          modelName,
          accountingBasis: workspace.activeBasis,
          assumptions,
          notes: notes || null,
        });
        setSavedModels(res.savedModels);
        setSaveSuccess(`Saved valuation model "${res.savedModel.modelName}".`);
      } catch (err) {
        setSaveError(
          err instanceof Error ? err.message : 'Unable to save valuation model.',
        );
      } finally {
        setSavingModel(false);
      }
    },
    [workspace, assumptions, activeCompanyId, dataMode],
  );

  const handleLoadModel = useCallback(
    (model: SavedValuationModelRecord) => {
      setSaveError(null);
      setSaveSuccess(null);
      if (model.companyId === activeCompanyId && workspace) {
        setAssumptions(model.assumptions);
        if (model.accountingBasis !== workspace.activeBasis) {
          pendingSavedModelToLoadRef.current = model;
          setRequestedBasis(model.accountingBasis);
        } else {
          void executeServerCalculation(model.assumptions);
          setSaveSuccess(`Loaded saved valuation model "${model.modelName}".`);
        }
        return;
      }

      pendingSavedModelToLoadRef.current = model;
      setRequestedBasis(model.accountingBasis);
      setActiveCompanyId(model.companyId);
    },
    [activeCompanyId, workspace, executeServerCalculation],
  );

  const handleDeleteModel = useCallback(
    async (modelId: string) => {
      setDeletingModelId(modelId);
      setSaveError(null);
      setSaveSuccess(null);
      try {
        const res = await deleteValuationModelApi(modelId, dataMode);
        setSavedModels(res.savedModels);
        setSaveSuccess('Deleted saved valuation model.');
      } catch (err) {
        setSaveError(
          err instanceof Error ? err.message : 'Unable to delete valuation model.',
        );
      } finally {
        setDeletingModelId(null);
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
          title="05 · Intrinsic Valuation Engine"
          description="Deterministic DCF (FCFF), Owner Earnings, and Normalized Earnings valuation across Conservative, Base, and Optimistic scenarios with sensitivity and margin-of-safety analysis."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                options={DATA_MODE_OPTIONS}
                value={dataMode}
                onChange={onDataModeChange}
                ariaLabel="Valuation data mode"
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
            Displaying deterministic demo company statements and valuation benchmarks for workflow verification.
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
                  aria-label="Target Company for Valuation"
                  value={activeCompanyId ?? ''}
                  onChange={(e) => setActiveCompanyId(e.target.value || null)}
                  className="w-full rounded border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {filteredCompanies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName} ({formatExchangeIdentifier(c.primaryExchange, c.nseSymbol, c.bseScripCode)}) — {c.sector}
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
                  ariaLabel="Accounting basis selector"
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
              </div>
            ) : null}
          </div>
        ) : null}
      </Surface>

      {/* Loading / Error / Empty States */}
      {companiesLoading || workspaceLoading ? (
        <Surface className="p-8 text-center text-xs text-slate-400">
          Loading deterministic valuation benchmarks and historical statements...
        </Surface>
      ) : companiesError || workspaceError ? (
        <Surface className="p-6">
          <EmptyState
            icon={<Calculator className="h-5 w-5 text-red-300" />}
            title="Valuation Workspace Error"
            description={companiesError ?? workspaceError ?? 'Unable to load valuation data.'}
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
            icon={<Calculator className="h-5 w-5 text-slate-400" />}
            title={
              dataMode === 'live' && !databaseConnected
                ? 'Live Valuation Feed Not Connected'
                : 'No Companies Available for Valuation'
            }
            description={
              companiesNotice ??
              'No verified companies found in the current scope. Connect Supabase filings or switch to DEMO Sample to inspect deterministic DCF and Owner Earnings models.'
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
      ) : workspace && assumptions && calculation ? (
        <div className="space-y-4">
          {workspace.basisNotice ? (
            <div className="rounded-md border border-slate-800 bg-[#111620] px-4 py-2 text-xs text-slate-300">
              {workspace.basisNotice}
            </div>
          ) : null}

          <ValuationSummaryBanner
            primaryMethodology={assumptions.primaryMethodology}
            onMethodologyChange={handleMethodologyChange}
            targetMarginOfSafetyPct={assumptions.targetMarginOfSafetyPct}
            sharesOutstandingCr={assumptions.sharesOutstandingCr}
            calculation={calculation}
            fcfAnalysis={workspace.fcfAnalysis}
            recalculating={recalculating}
          />

          <AssumptionsAndDriversPanel
            benchmarks={workspace.benchmarks}
            assumptions={assumptions}
            activeScenario={activeScenario}
            onActiveScenarioChange={setActiveScenario}
            onAssumptionsChange={handleAssumptionsChange}
            onResetToDefaults={handleResetToDefaults}
            onRecalculateNow={() => void executeServerCalculation(assumptions)}
            recalculating={recalculating}
          />

          <ScenarioComparisonAndBreakdown
            calculation={calculation}
            fcfAnalysis={workspace.fcfAnalysis}
            activeScenario={activeScenario}
            onActiveScenarioChange={setActiveScenario}
            primaryMethodology={assumptions.primaryMethodology}
            sharesOutstandingCr={assumptions.sharesOutstandingCr}
            totalDebtCr={assumptions.totalDebtCr}
            cashAndEquivalentsCr={assumptions.cashAndEquivalentsCr}
          />

          <SensitivityAndHistoricalPanel
            sensitivity={calculation.sensitivity}
            historicalComparison={calculation.historicalComparison}
            savedModels={savedModels}
            storageMode={workspace.storageMode}
            companyName={workspace.company.companyName}
            activeCompanyId={workspace.company.id}
            savingModel={savingModel}
            deletingModelId={deletingModelId}
            saveError={saveError}
            saveSuccess={saveSuccess}
            onSaveModel={handleSaveModel}
            onLoadModel={handleLoadModel}
            onDeleteModel={handleDeleteModel}
          />
        </div>
      ) : null}
    </div>
  );
}
