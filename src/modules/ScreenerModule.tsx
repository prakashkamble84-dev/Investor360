import {
  ArrowDownUp,
  ArrowRight,
  Download,
  ExternalLink,
  Filter,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SavedScreensBar } from '../components/screener/SavedScreensBar';
import { ScreenerFilterPanel } from '../components/screener/ScreenerFilterPanel';
import { DataTable, type DataColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import {
  createSavedScreenApi,
  deleteSavedScreenApi,
  downloadScreenerCsv,
  fetchSavedScreens,
  runStockScreener,
  updateSavedScreenApi,
} from '../services/api';
import type { DashboardDataMode, ExchangeScope } from '../types/market';
import type {
  PriceDataTier,
  SavedScreenRecord,
  ScreenerFilterState,
  ScreenerRunResponse,
  ScreenerSortField,
  ScreenerStockRow,
} from '../types/screener';
import { formatInrPerShare, formatPercentage } from '../utils/formatters';
import {
  buildExchangeQuoteUrl,
  createDefaultScreenerFilters,
  formatMarketCapCrores,
  formatRatioMultiple,
} from '../utils/screener';

interface ScreenerModuleProps {
  exchangeScope: ExchangeScope;
  onExchangeScopeChange: (scope: ExchangeScope) => void;
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  onOpenCompanyProfile: (company: ScreenerStockRow) => void;
  onOpenFinancialAnalysis?: (company: ScreenerStockRow) => void;
  onOpenIntrinsicValuation?: (company: ScreenerStockRow) => void;
}

const DATA_MODE_OPTIONS = [
  { value: 'live' as const, label: 'Live Feed' },
  { value: 'demo' as const, label: 'DEMO Sample' },
];

const SORT_OPTIONS: ReadonlyArray<{ value: ScreenerSortField; label: string }> = [
  { value: 'marketCapCr', label: 'Market Cap (Cr)' },
  { value: 'companyName', label: 'Company Name' },
  { value: 'lastPriceInr', label: 'Price (INR)' },
  { value: 'peRatio', label: 'P/E Ratio' },
  { value: 'pbRatio', label: 'P/B Ratio' },
  { value: 'roePct', label: 'ROE (%)' },
  { value: 'rocePct', label: 'ROCE (%)' },
  { value: 'debtToEquity', label: 'Debt / Equity' },
  { value: 'revenueGrowthPct', label: 'Revenue Growth YoY' },
  { value: 'profitGrowthPct', label: 'Profit Growth YoY' },
  { value: 'marketDataUpdatedAt', label: 'Last Updated' },
];

function formatPriceTierLabel(tier: PriceDataTier): string {
  switch (tier) {
    case 'LIVE':
      return 'Live';
    case 'DELAYED':
      return 'Delayed';
    case 'HISTORICAL':
      return 'Historical EOD';
    case 'UNAVAILABLE':
      return 'Unavailable';
  }
}

function formatShortTimestamp(iso: string | null): string {
  if (!iso) return 'No timestamp';
  return iso.replace('T', ' ').slice(0, 16);
}

export function ScreenerModule({
  exchangeScope,
  onExchangeScopeChange,
  dataMode,
  onDataModeChange,
  onOpenCompanyProfile,
  onOpenFinancialAnalysis,
  onOpenIntrinsicValuation,
}: ScreenerModuleProps) {
  const [filters, setFilters] = useState<ScreenerFilterState>(() =>
    createDefaultScreenerFilters(exchangeScope),
  );
  const [result, setResult] = useState<ScreenerRunResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [savedScreens, setSavedScreens] = useState<SavedScreenRecord[]>([]);
  const [screensLoading, setScreensLoading] = useState<boolean>(true);
  const [screensSaving, setScreensSaving] = useState<boolean>(false);
  const [screensError, setScreensError] = useState<string | null>(null);
  const [activeScreenId, setActiveScreenId] = useState<string | null>(null);

  const [exportingCsv, setExportingCsv] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const executeQuery = useCallback(
    async (modeToRun: DashboardDataMode, queryToRun: ScreenerFilterState) => {
      setLoading(true);
      setError(null);
      setValidationError(null);
      try {
        const data = await runStockScreener(modeToRun, queryToRun);
        setResult(data);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to execute stock screener.';
        if (
          message.includes('cannot exceed') ||
          message.includes('must be') ||
          message.includes('negative')
        ) {
          setValidationError(message);
        } else {
          setError(message);
        }
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const loadSavedScreens = useCallback(async () => {
    setScreensLoading(true);
    setScreensError(null);
    try {
      const list = await fetchSavedScreens();
      setSavedScreens(list);
    } catch (err) {
      setScreensError(
        err instanceof Error ? err.message : 'Unable to load saved screens.',
      );
    } finally {
      setScreensLoading(false);
    }
  }, []);

  // Load saved screens once on mount
  useEffect(() => {
    void loadSavedScreens();
  }, [loadSavedScreens]);

  // Keep screener exchange filter synchronized with TopBar exchange scope
  useEffect(() => {
    const syncedFilters: ScreenerFilterState =
      filtersRef.current.exchangeScope === exchangeScope
        ? filtersRef.current
        : { ...filtersRef.current, exchangeScope };

    if (syncedFilters !== filtersRef.current) {
      setFilters(syncedFilters);
    }
    void executeQuery(dataMode, syncedFilters);
  }, [dataMode, exchangeScope, executeQuery]);

  function handleFiltersChange(next: ScreenerFilterState) {
    setFilters(next);
    setValidationError(null);
    if (next.exchangeScope !== exchangeScope) {
      onExchangeScopeChange(next.exchangeScope);
    }
  }

  function handleApply(nextFilters?: ScreenerFilterState) {
    const target = nextFilters ?? filters;
    if (target.exchangeScope !== exchangeScope) {
      onExchangeScopeChange(target.exchangeScope);
    }
    void executeQuery(dataMode, target);
  }

  function handleReset() {
    const resetFilters = createDefaultScreenerFilters(exchangeScope);
    setFilters(resetFilters);
    setActiveScreenId(null);
    setValidationError(null);
    void executeQuery(dataMode, resetFilters);
  }

  async function handleExportCsv() {
    setExportingCsv(true);
    setExportNotice(null);
    setError(null);
    try {
      const { filename } = await downloadScreenerCsv(dataMode, filters);
      setExportNotice(`Exported ${result?.matchedCount ?? 0} rows to ${filename}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export CSV.');
    } finally {
      setExportingCsv(false);
    }
  }

  async function handleSaveNewScreen(name: string, description: string | null) {
    setScreensSaving(true);
    setScreensError(null);
    try {
      const saved = await createSavedScreenApi({
        name,
        description,
        filterCriteria: filters,
      });
      setSavedScreens((prev) => [saved, ...prev]);
      setActiveScreenId(saved.id);
    } finally {
      setScreensSaving(false);
    }
  }

  async function handleUpdateActiveScreen(screen: SavedScreenRecord) {
    setScreensSaving(true);
    setScreensError(null);
    try {
      const updated = await updateSavedScreenApi(screen.id, {
        name: screen.name,
        description: screen.description,
        filterCriteria: filters,
      });
      setSavedScreens((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (err) {
      setScreensError(
        err instanceof Error ? err.message : 'Unable to update saved screen.',
      );
    } finally {
      setScreensSaving(false);
    }
  }

  async function handleDeleteScreen(screen: SavedScreenRecord) {
    setScreensSaving(true);
    setScreensError(null);
    try {
      await deleteSavedScreenApi(screen.id);
      setSavedScreens((prev) => prev.filter((item) => item.id !== screen.id));
      if (activeScreenId === screen.id) {
        setActiveScreenId(null);
      }
    } catch (err) {
      setScreensError(
        err instanceof Error ? err.message : 'Unable to delete saved screen.',
      );
    } finally {
      setScreensSaving(false);
    }
  }

  function handleApplySavedScreen(screen: SavedScreenRecord) {
    setActiveScreenId(screen.id);
    setFilters(screen.filterCriteria);
    if (screen.filterCriteria.exchangeScope !== exchangeScope) {
      onExchangeScopeChange(screen.filterCriteria.exchangeScope);
    }
    void executeQuery(dataMode, screen.filterCriteria);
  }

  const isDemo = dataMode === 'demo';
  const rows = result?.rows ?? [];
  const tierBreakdown = result?.tierBreakdown ?? {
    live: 0,
    delayed: 0,
    historical: 0,
    unavailable: 0,
  };

  const columns: ReadonlyArray<DataColumn<ScreenerStockRow>> = [
    {
      key: 'company',
      header: 'Company & Profile',
      render: (row) => {
        const quoteUrl = buildExchangeQuoteUrl(row);
        const tickerDisplay = [
          row.nseSymbol ? `NSE:${row.nseSymbol}` : null,
          row.bseScripCode ? `BSE:${row.bseScripCode}` : null,
        ]
          .filter(Boolean)
          .join(' · ');

        return (
          <div className="min-w-[210px] max-w-[270px]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenCompanyProfile(row)}
                className="font-medium text-sm text-slate-100 hover:text-blue-300 text-left truncate transition-colors focus-visible:outline-2 focus-visible:outline-blue-500"
              >
                {row.companyName}
              </button>
              {row.isDemo ? (
                <span className="font-mono text-[10px] text-amber-400 shrink-0">
                  DEMO
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
              <span className="font-mono text-slate-300">{tickerDisplay}</span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="truncate">{row.sector}</span>
              {row.marketCapCategory ? (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span>{row.marketCapCategory}</span>
                </>
              ) : null}
              {quoteUrl ? (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <a
                    href={quoteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${row.primaryExchange} quote page for ${row.companyName}`}
                    className="inline-flex items-center gap-0.5 text-blue-400 hover:text-blue-300"
                  >
                    <span>{row.primaryExchange}</span>
                    <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                  </a>
                </>
              ) : null}
            </div>
          </div>
        );
      },
    },
    {
      key: 'price',
      header: 'Price (INR)',
      align: 'right',
      render: (row) => (
        <div>
          <div className={row.lastPriceInr === null ? 'text-slate-500' : 'text-slate-100'}>
            {formatInrPerShare(row.lastPriceInr)}
          </div>
          <div
            className={`text-[10px] font-sans ${
              row.priceDataTier === 'LIVE'
                ? 'text-emerald-400'
                : row.priceDataTier === 'DELAYED'
                  ? 'text-blue-300'
                  : row.priceDataTier === 'HISTORICAL'
                    ? 'text-slate-400'
                    : 'text-slate-500'
            }`}
          >
            {formatPriceTierLabel(row.priceDataTier)}
          </div>
        </div>
      ),
    },
    {
      key: 'mcap',
      header: 'Mkt Cap',
      align: 'right',
      render: (row) => (
        <span className={row.marketCapCr === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatMarketCapCrores(row.marketCapCr)}
        </span>
      ),
    },
    {
      key: 'pe',
      header: 'P/E',
      align: 'right',
      render: (row) => (
        <span className={row.peRatio === null ? 'text-slate-500' : 'text-slate-200'}>
          {row.peRatio !== null ? row.peRatio.toFixed(1) : '—'}
        </span>
      ),
    },
    {
      key: 'pb',
      header: 'P/B',
      align: 'right',
      render: (row) => (
        <span className={row.pbRatio === null ? 'text-slate-500' : 'text-slate-200'}>
          {row.pbRatio !== null ? row.pbRatio.toFixed(1) : '—'}
        </span>
      ),
    },
    {
      key: 'roe',
      header: 'ROE %',
      align: 'right',
      render: (row) => (
        <span className={row.roePct === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatPercentage(row.roePct)}
        </span>
      ),
    },
    {
      key: 'roce',
      header: 'ROCE %',
      align: 'right',
      render: (row) => (
        <span className={row.rocePct === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatPercentage(row.rocePct)}
        </span>
      ),
    },
    {
      key: 'de',
      header: 'D/E',
      align: 'right',
      render: (row) => (
        <span className={row.debtToEquity === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatRatioMultiple(row.debtToEquity)}
        </span>
      ),
    },
    {
      key: 'revGrowth',
      header: 'Rev YoY',
      align: 'right',
      render: (row) => {
        if (row.revenueGrowthPct === null) {
          return <span className="text-slate-500">—</span>;
        }
        return (
          <span
            className={
              row.revenueGrowthPct > 0
                ? 'text-emerald-400'
                : row.revenueGrowthPct < 0
                  ? 'text-red-400'
                  : 'text-slate-300'
            }
          >
            {formatPercentage(row.revenueGrowthPct, { signed: true })}
          </span>
        );
      },
    },
    {
      key: 'patGrowth',
      header: 'PAT YoY',
      align: 'right',
      render: (row) => {
        if (row.profitGrowthPct === null) {
          return <span className="text-slate-500">—</span>;
        }
        return (
          <span
            className={
              row.profitGrowthPct > 0
                ? 'text-emerald-400'
                : row.profitGrowthPct < 0
                  ? 'text-red-400'
                  : 'text-slate-300'
            }
          >
            {formatPercentage(row.profitGrowthPct, { signed: true })}
          </span>
        );
      },
    },
    {
      key: 'provenance',
      header: 'Source & Updated',
      render: (row) => (
        <div className="min-w-[175px] text-[11px] leading-snug">
          <div className="text-slate-300 truncate max-w-[210px]">
            {row.marketDataSource ?? 'Market feed unavailable'}
          </div>
          <div className="font-mono text-slate-500 tabular-nums">
            {row.marketDataUpdatedAt
              ? formatShortTimestamp(row.marketDataUpdatedAt)
              : row.fundamentalUpdatedAt
                ? `Fund: ${formatShortTimestamp(row.fundamentalUpdatedAt)}`
                : 'No timestamp'}
          </div>
          <div className="text-slate-500 truncate max-w-[210px]">
            {row.fundamentalDataTier !== 'UNAVAILABLE'
              ? `${row.fundamentalDataTier} · ${row.fiscalYear ?? '—'} · ${row.accountingBasis ?? '—'}`
              : 'No financial statement'}
          </div>
        </div>
      ),
    },
    {
      key: 'profile',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          {onOpenFinancialAnalysis ? (
            <button
              type="button"
              onClick={() => onOpenFinancialAnalysis(row)}
              aria-label={`Open Financial Analysis for ${row.companyName}`}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F14] px-2 py-1 font-sans text-xs font-medium text-slate-200 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap"
            >
              <span>Financials</span>
            </button>
          ) : null}
          {onOpenIntrinsicValuation ? (
            <button
              type="button"
              onClick={() => onOpenIntrinsicValuation(row)}
              aria-label={`Open Intrinsic Valuation for ${row.companyName}`}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F14] px-2 py-1 font-sans text-xs font-medium text-slate-200 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap"
            >
              <span>Valuation</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onOpenCompanyProfile(row)}
            aria-label={`Open Company Research profile for ${row.companyName}`}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F14] px-2.5 py-1 font-sans text-xs font-medium text-blue-300 hover:bg-slate-800 hover:text-blue-200 transition-colors whitespace-nowrap"
          >
            <span>Dossier</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-400">
            02 · Discovery & Fundamental Screening · NSE & BSE · Ind AS (INR Crores)
            {isDemo ? ' · DEMO Sample Mode' : ''}
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-semibold tracking-tight text-slate-100 text-balance">
            Indian Equity Stock Screener
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
          <SegmentedControl
            ariaLabel="Select screener data mode"
            options={DATA_MODE_OPTIONS}
            value={dataMode}
            onChange={onDataModeChange}
            size="sm"
          />
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={loading || exportingCsv || rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111620] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {exportingCsv ? 'Exporting...' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={() => void executeQuery(dataMode, filters)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111620] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      {/* Explicit DEMO Notice */}
      {isDemo ? (
        <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 px-4 py-2.5 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <span className="font-mono font-semibold text-amber-300 mr-2">DEMO</span>
            Displaying illustrative NSE/BSE sample equities across Live, Delayed, Historical, and Unavailable feed states. Switch to Live Feed to screen persisted Supabase records.
          </div>
          <button
            type="button"
            onClick={() => onDataModeChange('live')}
            className="self-start sm:self-auto rounded-md border border-amber-700/60 bg-[#0B0F14] px-3 py-1 text-xs font-medium text-amber-200 hover:bg-amber-950/40 whitespace-nowrap"
          >
            Switch to Live Feed
          </button>
        </div>
      ) : null}

      {/* Error / Export Notices */}
      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-red-900/60 bg-red-950/25 px-4 py-2.5 text-xs text-red-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
        >
          <span>Screener error: {error}</span>
          <button
            type="button"
            onClick={() => void executeQuery(dataMode, filters)}
            className="self-start sm:self-auto rounded-md border border-red-800/60 bg-[#0B0F14] px-3 py-1 text-xs font-medium text-red-200 hover:bg-red-950/40 whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      ) : null}

      {exportNotice ? (
        <div className="rounded-lg border border-emerald-800/60 bg-emerald-950/20 px-4 py-2 text-xs text-emerald-200">
          {exportNotice}
        </div>
      ) : null}

      {/* Data Freshness & Source Separation Strip */}
      <Surface>
        <div className="px-4 py-2.5 sm:px-5 grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-center">
          <div className="md:col-span-5 min-w-0">
            <span className="text-slate-400 mr-1.5">Source:</span>
            <span className="font-medium text-slate-100">
              {isDemo
                ? 'DEMO Sample Universe (NSE & BSE)'
                : result?.databaseConnected
                  ? 'Supabase PostgreSQL (companies · statements · snapshots)'
                  : 'Supabase Live Feed Not Connected'}
            </span>
          </div>
          <div className="md:col-span-5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums">
            <span className="font-sans text-slate-400 mr-0.5">Feed Tiers:</span>
            <span className="whitespace-nowrap text-emerald-400">Live: {tierBreakdown.live}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="whitespace-nowrap text-blue-300">Delayed: {tierBreakdown.delayed}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="whitespace-nowrap text-slate-300">Historical: {tierBreakdown.historical}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="whitespace-nowrap text-slate-500">Unavailable: {tierBreakdown.unavailable}</span>
          </div>
          <div className="md:col-span-2 md:text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
            {result?.lastUpdatedAt ? formatShortTimestamp(result.lastUpdatedAt) : 'No timestamp'}
          </div>
        </div>
      </Surface>

      {/* Personal Saved Screens */}
      <Surface>
        <SavedScreensBar
          screens={savedScreens}
          activeScreenId={activeScreenId}
          loading={screensLoading}
          saving={screensSaving}
          error={screensError}
          currentFilters={filters}
          onApplyScreen={handleApplySavedScreen}
          onSaveNewScreen={handleSaveNewScreen}
          onUpdateActiveScreen={handleUpdateActiveScreen}
          onDeleteScreen={handleDeleteScreen}
        />
      </Surface>

      {/* Multi-Filter & Custom Criteria Controls */}
      <Surface>
        <ScreenerFilterPanel
          filters={filters}
          availableSectors={result?.availableSectors ?? []}
          isLoading={loading}
          validationError={validationError}
          onChangeFilters={handleFiltersChange}
          onApply={handleApply}
          onReset={handleReset}
        />
      </Surface>

      {/* Screener Results Table */}
      <Surface>
        <div className="p-4 sm:p-5 border-b border-slate-800/80">
          <SectionHeader
            title={`Screened Equities (${result?.matchedCount ?? 0} of ${result?.totalUniverseCount ?? 0})`}
            description={
              isDemo
                ? 'DEMO sample securities matching active criteria. Missing metrics are rendered as — and never treated as zero.'
                : 'Backend-validated NSE & BSE screening results from Supabase. Missing metrics remain —.'
            }
            action={
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="screener-sort-by" className="sr-only">
                  Sort screened companies by
                </label>
                <select
                  id="screener-sort-by"
                  value={filters.sortBy}
                  onChange={(e) => {
                    const next: ScreenerFilterState = {
                      ...filters,
                      sortBy: e.target.value as ScreenerSortField,
                    };
                    setFilters(next);
                    void executeQuery(dataMode, next);
                  }}
                  className="rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      Sort: {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const nextDir = filters.sortDir === 'asc' ? 'desc' : 'asc';
                    const next: ScreenerFilterState = { ...filters, sortDir: nextDir };
                    setFilters(next);
                    void executeQuery(dataMode, next);
                  }}
                  aria-label={`Toggle sort order, currently ${filters.sortDir === 'asc' ? 'ascending' : 'descending'}`}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                  {filters.sortDir === 'asc' ? 'ASC' : 'DESC'}
                </button>
              </div>
            }
          />
        </div>

        <DataTable
          caption="Indian equity stock screener results"
          columns={columns}
          rows={rows}
          getRowKey={(row) => row.id}
          isLoading={loading}
          skeletonRowCount={6}
          emptyState={
            result && result.totalUniverseCount === 0 && !isDemo ? (
              <EmptyState
                icon={<Filter className="h-5 w-5" aria-hidden="true" />}
                title="No live NSE/BSE securities loaded in Supabase yet"
                description={
                  result.databaseNotice ??
                  'Ingest companies, financial statements, and market snapshots into Supabase to screen live Indian equities, or preview the interactive screener with DEMO Sample data.'
                }
                action={
                  <button
                    type="button"
                    onClick={() => onDataModeChange('demo')}
                    className="rounded-md bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap"
                  >
                    Preview DEMO Screener
                  </button>
                }
              />
            ) : (
              <EmptyState
                icon={<Filter className="h-5 w-5" aria-hidden="true" />}
                title="No companies match the active screening criteria"
                description="Relax one or more numeric thresholds, custom rules, or exchange/sector filters. Companies missing a filtered metric are excluded rather than treated as zero."
                action={
                  <button
                    type="button"
                    onClick={handleReset}
                    className="rounded-md bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap"
                  >
                    Reset All Filters
                  </button>
                }
              />
            )
          }
        />
      </Surface>
    </div>
  );
}
