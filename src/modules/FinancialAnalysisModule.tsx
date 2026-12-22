import { Calculator, Download, RefreshCw, ShieldCheck, TrendingUp } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FinancialStatementsTable } from '../components/financials/FinancialStatementsTable';
import { FinancialTrendCharts } from '../components/financials/FinancialTrendCharts';
import { ShareholdingAndPeersPanel } from '../components/financials/ShareholdingAndPeersPanel';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import {
  fetchCompanyFinancialAnalysis,
  fetchFinancialCompanies,
} from '../services/api';
import type {
  CompanyFinancialAnalysisResponse,
  DiagnosticSeverity,
  FinancialCompanySummary,
} from '../types/financialAnalysis';
import type { AccountingBasis, DashboardDataMode, ExchangeScope } from '../types/market';
import type { ScreenerStockRow } from '../types/screener';
import {
  buildFinancialStatementsCsvFilename,
  formatFinancialStatementsCsv,
} from '../utils/financialAnalysis';
import { formatInrCrores, formatInrPerShare, formatPercentage } from '../utils/formatters';
import { formatRatioMultiple } from '../utils/screener';

interface FinancialAnalysisModuleProps {
  exchangeScope: ExchangeScope;
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  selectedCompany: ScreenerStockRow | null;
  onOpenIntrinsicValuation?: (company: ScreenerStockRow) => void;
  onBackToScreener?: () => void;
}

type StatementHorizonTab = 'annual' | 'quarterly';

const DATA_MODE_OPTIONS = [
  { value: 'live' as const, label: 'Live Feed' },
  { value: 'demo' as const, label: 'DEMO Sample' },
];

const HORIZON_OPTIONS = [
  { value: 'annual' as const, label: '10-Year Annual' },
  { value: 'quarterly' as const, label: 'Quarterly & TTM' },
];

function formatShortTimestamp(iso: string | null): string {
  if (!iso) return 'No timestamp';
  return iso.replace('T', ' ').slice(0, 16);
}

function getSeverityBadgeClass(severity: DiagnosticSeverity): string {
  switch (severity) {
    case 'POSITIVE':
      return 'border-emerald-800/70 bg-emerald-950/35 text-emerald-300';
    case 'WATCH':
      return 'border-amber-800/70 bg-amber-950/35 text-amber-300';
    case 'RISK':
      return 'border-red-800/70 bg-red-950/35 text-red-300';
    case 'UNAVAILABLE':
      return 'border-slate-700 bg-slate-900/60 text-slate-400';
  }
}

function formatCagrCell(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return `${val > 0 ? '+' : ''}${val.toFixed(1)}%`;
}

export function FinancialAnalysisModule({
  exchangeScope,
  dataMode,
  onDataModeChange,
  selectedCompany,
  onOpenIntrinsicValuation,
  onBackToScreener,
}: FinancialAnalysisModuleProps) {
  const [companies, setCompanies] = useState<FinancialCompanySummary[]>([]);
  const [companiesLoading, setCompaniesLoading] = useState<boolean>(true);
  const [companiesNotice, setCompaniesNotice] = useState<string | null>(null);
  const [companiesError, setCompaniesError] = useState<string | null>(null);
  const [databaseConnected, setDatabaseConnected] = useState<boolean>(false);

  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(
    selectedCompany?.id ?? null,
  );
  const [selectionFallbackNote, setSelectionFallbackNote] = useState<string | null>(null);
  const [requestedBasis, setRequestedBasis] = useState<AccountingBasis>('CONSOLIDATED');
  const [horizonTab, setHorizonTab] = useState<StatementHorizonTab>('annual');

  const [analysis, setAnalysis] = useState<CompanyFinancialAnalysisResponse | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const loadCompanies = useCallback(async (mode: DashboardDataMode) => {
    setCompaniesLoading(true);
    setCompaniesError(null);
    try {
      const res = await fetchFinancialCompanies(mode);
      setCompanies(res.companies);
      setCompaniesNotice(res.databaseNotice);
      setDatabaseConnected(res.databaseConnected);
    } catch (err) {
      setCompaniesError(
        err instanceof Error ? err.message : 'Unable to load companies for financial analysis.',
      );
      setCompanies([]);
    } finally {
      setCompaniesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCompanies(dataMode);
  }, [dataMode, loadCompanies]);

  // Resolve activeCompanyId whenever the loaded company list or incoming Screener selection changes
  useEffect(() => {
    if (companies.length === 0) {
      setActiveCompanyId(null);
      setAnalysis(null);
      setSelectionFallbackNote(null);
      return;
    }

    if (selectedCompany) {
      const matchedIncoming = companies.find(
        (c) => c.id === selectedCompany.id || c.isin === selectedCompany.isin,
      );
      if (matchedIncoming) {
        setActiveCompanyId(matchedIncoming.id);
        setSelectionFallbackNote(null);
        return;
      }
      setSelectionFallbackNote(
        `Multi-year statement dataset for ${selectedCompany.companyName} is unavailable in ${dataMode === 'demo' ? 'DEMO' : 'Live'} storage; displaying ${companies[0].companyName}.`,
      );
    } else {
      setSelectionFallbackNote(null);
    }

    setActiveCompanyId((prev) => {
      if (prev && companies.some((c) => c.id === prev)) {
        return prev;
      }
      if (exchangeScope !== 'ALL') {
        const scopedMatch = companies.find((c) =>
          exchangeScope === 'NSE' ? Boolean(c.nseSymbol) : Boolean(c.bseScripCode),
        );
        if (scopedMatch) return scopedMatch.id;
      }
      return companies[0].id;
    });
  }, [companies, selectedCompany, exchangeScope, dataMode]);

  const loadAnalysis = useCallback(
    async (companyId: string, mode: DashboardDataMode, basis: AccountingBasis) => {
      setAnalysisLoading(true);
      setAnalysisError(null);
      try {
        const res = await fetchCompanyFinancialAnalysis(companyId, mode, basis);
        setAnalysis(res);
      } catch (err) {
        setAnalysisError(
          err instanceof Error ? err.message : 'Unable to load company financial statements.',
        );
      } finally {
        setAnalysisLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!activeCompanyId) return;
    setExportNotice(null);
    void loadAnalysis(activeCompanyId, dataMode, requestedBasis);
  }, [activeCompanyId, dataMode, requestedBasis, loadAnalysis]);

  const selectableCompanyIds = useMemo(
    () => new Set(companies.map((c) => c.id)),
    [companies],
  );

  const isDemo = dataMode === 'demo';
  const activeBasis = analysis?.activeBasis ?? requestedBasis;
  const availableBases = analysis?.availableBases ?? [];

  const basisOptions = useMemo(
    () => [
      {
        value: 'CONSOLIDATED' as const,
        label:
          availableBases.length === 0 || availableBases.includes('CONSOLIDATED')
            ? 'Consolidated'
            : 'Consolidated (N/A)',
      },
      {
        value: 'STANDALONE' as const,
        label:
          availableBases.length === 0 || availableBases.includes('STANDALONE')
            ? 'Standalone'
            : 'Standalone (N/A)',
      },
    ],
    [availableBases],
  );

  const tableColumns = useMemo(() => {
    if (!analysis) return [];
    const base =
      horizonTab === 'annual' ? analysis.annualStatements : analysis.quarterlyStatements;
    if (analysis.ttmStatement && base.length > 0) {
      return [...base, analysis.ttmStatement];
    }
    if (analysis.ttmStatement && horizonTab === 'quarterly') {
      return [analysis.ttmStatement];
    }
    return base;
  }, [analysis, horizonTab]);

  const chartSeries = useMemo(() => {
    if (!analysis) return [];
    return horizonTab === 'annual' ? analysis.annualStatements : analysis.quarterlyStatements;
  }, [analysis, horizonTab]);

  const currentCompany = analysis?.company ?? companies.find((c) => c.id === activeCompanyId) ?? null;

  function handleExportCsv() {
    if (!analysis || tableColumns.length === 0) return;

    const csv = formatFinancialStatementsCsv({
      company: analysis.company,
      activeBasis: analysis.activeBasis,
      horizon: horizonTab,
      columns: tableColumns,
      statementSource: analysis.statementSource,
      latestReportingPeriodEnd: analysis.latestReportingPeriodEnd,
      latestUpdatedAt: analysis.latestUpdatedAt,
      isDemo,
    });
    const filename = buildFinancialStatementsCsvFilename(
      analysis.company,
      analysis.activeBasis,
      horizonTab,
      isDemo,
    );

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);

    setExportNotice(
      `Exported ${tableColumns.length} ${analysis.activeBasis.toLowerCase()} periods (${horizonTab === 'annual' ? 'Annual' : 'Quarterly & TTM'}) to ${filename}.`,
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-400">
            04 · Company Financial Analysis · Ind AS (INR Crores) · Deterministic Engine
            {isDemo ? ' · DEMO Sample Mode' : ''}
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-semibold tracking-tight text-slate-100 text-balance">
            {currentCompany ? currentCompany.companyName : 'Company Financial Analysis'}
          </h1>
          {currentCompany ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              {currentCompany.nseSymbol ? (
                <span className="font-mono text-slate-200">NSE:{currentCompany.nseSymbol}</span>
              ) : null}
              {currentCompany.nseSymbol && currentCompany.bseScripCode ? (
                <span className="text-slate-600" aria-hidden="true">·</span>
              ) : null}
              {currentCompany.bseScripCode ? (
                <span className="font-mono text-slate-200">BSE:{currentCompany.bseScripCode}</span>
              ) : null}
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono">ISIN:{currentCompany.isin}</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>{currentCompany.sector}</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>{currentCompany.industry}</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-200">
                Price: {formatInrPerShare(currentCompany.lastPriceInr)} ({currentCompany.priceDataTier})
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
          {companies.length > 0 ? (
            <div className="min-w-[210px] max-w-full">
              <label htmlFor="financial-company-select" className="sr-only">
                Select NSE or BSE company for financial analysis
              </label>
              <select
                id="financial-company-select"
                value={activeCompanyId ?? ''}
                onChange={(e) => {
                  setSelectionFallbackNote(null);
                  setActiveCompanyId(e.target.value);
                }}
                className="w-full rounded-md border border-slate-700 bg-[#111620] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {companies.map((c) => {
                  const code = c.nseSymbol ?? c.bseScripCode ?? c.isin;
                  return (
                    <option key={c.id} value={c.id}>
                      {code} · {c.companyName} ({c.annualYearsCount}Y)
                    </option>
                  );
                })}
              </select>
            </div>
          ) : null}

          <SegmentedControl
            ariaLabel="Select accounting statement basis"
            options={basisOptions}
            value={activeBasis}
            onChange={(nextBasis) => setRequestedBasis(nextBasis)}
            size="sm"
          />

          <SegmentedControl
            ariaLabel="Select financial analysis data mode"
            options={DATA_MODE_OPTIONS}
            value={dataMode}
            onChange={onDataModeChange}
            size="sm"
          />

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!analysis || analysisLoading || tableColumns.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111620] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>

          {currentCompany && onOpenIntrinsicValuation ? (
            <button
              type="button"
              onClick={() =>
                onOpenIntrinsicValuation({
                  id: currentCompany.id,
                  isin: currentCompany.isin,
                  nseSymbol: currentCompany.nseSymbol,
                  bseScripCode: currentCompany.bseScripCode,
                  primaryExchange: currentCompany.primaryExchange,
                  companyName: currentCompany.companyName,
                  sector: currentCompany.sector,
                  industry: currentCompany.industry,
                  marketCapCategory: currentCompany.marketCapCategory,
                  lastPriceInr: currentCompany.lastPriceInr,
                  marketCapCr: currentCompany.marketCapCr,
                  peRatio: currentCompany.peRatio,
                  pbRatio: currentCompany.pbRatio,
                  roePct: null,
                  rocePct: null,
                  debtToEquity: null,
                  revenueGrowthPct: null,
                  profitGrowthPct: null,
                  priceDataTier: currentCompany.priceDataTier,
                  marketDataSource: currentCompany.marketDataSource,
                  marketDataUpdatedAt: currentCompany.marketDataUpdatedAt,
                  fundamentalDataTier: 'UNAVAILABLE',
                  fiscalYear: null,
                  accountingBasis: null,
                  fundamentalSource: null,
                  fundamentalUpdatedAt: null,
                  isDemo: currentCompany.isDemo,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111620] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Calculator className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Valuation
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              if (activeCompanyId) {
                void loadAnalysis(activeCompanyId, dataMode, requestedBasis);
              } else {
                void loadCompanies(dataMode);
              }
            }}
            disabled={companiesLoading || analysisLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111620] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${companiesLoading || analysisLoading ? 'animate-spin' : ''}`}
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
            Displaying illustrative multi-year NSE/BSE financial statements, shareholding disclosures, and deterministic quality checks. Missing cells remain — and are never interpolated or treated as zero.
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

      {/* Fallback or Basis Notices */}
      {selectionFallbackNote ? (
        <div className="rounded-lg border border-slate-700 bg-[#111620] px-4 py-2 text-xs text-slate-300">
          {selectionFallbackNote}
        </div>
      ) : null}

      {analysis?.basisNotice ? (
        <div className="rounded-lg border border-amber-800/60 bg-amber-950/15 px-4 py-2 text-xs text-amber-200">
          {analysis.basisNotice}
        </div>
      ) : null}

      {/* Error State */}
      {(companiesError || analysisError) ? (
        <div
          role="alert"
          className="rounded-lg border border-red-900/60 bg-red-950/25 px-4 py-2.5 text-xs text-red-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
        >
          <span>{analysisError ?? companiesError}</span>
          <button
            type="button"
            onClick={() => {
              if (activeCompanyId) {
                void loadAnalysis(activeCompanyId, dataMode, requestedBasis);
              } else {
                void loadCompanies(dataMode);
              }
            }}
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

      {/* Empty / Unavailable Live State */}
      {!companiesLoading && companies.length === 0 && !companiesError ? (
        <Surface>
          <EmptyState
            icon={<TrendingUp className="h-5 w-5" aria-hidden="true" />}
            title={
              databaseConnected
                ? 'No NSE/BSE financial statements stored in Supabase yet'
                : 'Supabase financial statements feed not connected'
            }
            description={
              companiesNotice ??
              'Ingest Ind AS annual/quarterly filings and SEBI Regulation 31 shareholding patterns into Supabase to inspect live company financials, or preview the interactive 10-year analysis workspace in DEMO Sample mode.'
            }
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onDataModeChange('demo')}
                  className="rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
                >
                  Preview DEMO Financial Analysis
                </button>
                {onBackToScreener ? (
                  <button
                    type="button"
                    onClick={onBackToScreener}
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Open Stock Screener
                  </button>
                ) : null}
              </div>
            }
          />
        </Surface>
      ) : null}

      {/* Main Company Analysis Workspace */}
      {analysis ? (
        <>
          {/* Source, Basis & Reporting Period Strip */}
          <Surface>
            <div className="px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
              <div className="min-w-0">
                <span className="text-slate-400 mr-1.5">Statement Source:</span>
                <span className="font-medium text-slate-100">
                  {analysis.statementSource ?? 'Unavailable'}
                </span>
              </div>
              <div className="whitespace-nowrap">
                <span className="text-slate-400 mr-1.5">Basis:</span>
                <span className="font-mono font-semibold text-blue-300">
                  {analysis.activeBasis}
                </span>
                <span className="text-slate-500 ml-1.5">
                  ({analysis.availableBases.length > 0 ? analysis.availableBases.join(' / ') : 'None'})
                </span>
              </div>
              <div className="whitespace-nowrap">
                <span className="text-slate-400 mr-1.5">Reporting Period:</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {analysis.latestReportingPeriodEnd ?? 'Unavailable'}
                </span>
              </div>
              <div className="font-mono tabular-nums text-slate-300 whitespace-nowrap">
                <span className="font-sans text-slate-400 mr-1.5">Updated:</span>
                {formatShortTimestamp(analysis.latestUpdatedAt)}
              </div>
            </div>
          </Surface>

          {/* Deterministic Diagnostics (5 Cards) */}
          <Surface className="p-4 sm:p-5 space-y-3">
            <SectionHeader
              title="Deterministic Financial Quality & Risk Flags"
              description="Calculated strictly from reported Ind AS statements and shareholding filings. Intrinsic valuation, scoring, and AI synthesis remain strictly separate."
              action={
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400 whitespace-nowrap">
                  <ShieldCheck className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
                  {analysis.annualStatements.length}/10 Annual FYs · {analysis.quarterlyStatements.length} Quarters
                  {analysis.ttmStatement ? ' + TTM' : ''}
                </span>
              }
            />

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
              {analysis.diagnostics.map((flag) => (
                <div
                  key={flag.category}
                  className="rounded-md border border-slate-800/90 bg-[#0B0F14] p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-medium text-slate-200 leading-snug">
                        {flag.title}
                      </h3>
                    </div>
                    <div className="mt-1.5">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${getSeverityBadgeClass(flag.severity)}`}
                      >
                        {flag.statusLabel}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                      {flag.summary}
                    </p>
                  </div>
                  <div className="border-t border-slate-800/80 pt-2 font-mono text-[10px] text-slate-400 leading-relaxed">
                    {flag.deterministicBasis}
                  </div>
                </div>
              ))}
            </div>
          </Surface>

          {/* Multi-Year Compounding & Cash Conversion Summary Strip */}
          <Surface>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-slate-800/80 text-xs">
              <div className="p-4">
                <div className="text-slate-400">Revenue CAGR (3Y / 5Y / 10Y)</div>
                <div className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                  {formatCagrCell(analysis.summaryMetrics.revenueCagr3YrPct)}{' '}
                  <span className="text-slate-500 font-normal">/</span>{' '}
                  {formatCagrCell(analysis.summaryMetrics.revenueCagr5YrPct)}{' '}
                  <span className="text-slate-500 font-normal">/</span>{' '}
                  {formatCagrCell(analysis.summaryMetrics.revenueCagr10YrPct)}
                </div>
              </div>

              <div className="p-4">
                <div className="text-slate-400">PAT CAGR (3Y / 5Y / 10Y)</div>
                <div className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                  {formatCagrCell(analysis.summaryMetrics.patCagr3YrPct)}{' '}
                  <span className="text-slate-500 font-normal">/</span>{' '}
                  {formatCagrCell(analysis.summaryMetrics.patCagr5YrPct)}{' '}
                  <span className="text-slate-500 font-normal">/</span>{' '}
                  {formatCagrCell(analysis.summaryMetrics.patCagr10YrPct)}
                </div>
              </div>

              <div className="p-4">
                <div className="text-slate-400">Cumulative CFO / PAT</div>
                <div
                  className={`mt-1.5 font-mono text-sm font-semibold tabular-nums ${
                    analysis.summaryMetrics.cumulativeCfoToPat === null
                      ? 'text-slate-500'
                      : analysis.summaryMetrics.cumulativeCfoToPat < 0.7
                        ? 'text-red-400'
                        : 'text-emerald-400'
                  }`}
                >
                  {formatRatioMultiple(analysis.summaryMetrics.cumulativeCfoToPat)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                  CFO {formatInrCrores(analysis.summaryMetrics.cumulativeCfoCr)} vs PAT{' '}
                  {formatInrCrores(analysis.summaryMetrics.cumulativePatCr)}
                </div>
              </div>

              <div className="p-4">
                <div className="text-slate-400">Cumulative CapEx & FCF</div>
                <div className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                  {formatInrCrores(analysis.summaryMetrics.cumulativeFcfCr)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                  CapEx: {formatInrCrores(analysis.summaryMetrics.cumulativeCapexCr)}
                </div>
              </div>

              <div className="p-4">
                <div className="text-slate-400">Multi-Year Avg ROE · ROCE</div>
                <div className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                  {formatPercentage(analysis.summaryMetrics.averageRoePct)}{' '}
                  <span className="text-slate-500 font-normal">·</span>{' '}
                  {formatPercentage(analysis.summaryMetrics.averageRocePct)}
                </div>
              </div>

              <div className="p-4">
                <div className="text-slate-400">Share Count Δ (Span)</div>
                <div
                  className={`mt-1.5 font-mono text-sm font-semibold tabular-nums ${
                    analysis.summaryMetrics.shareDilutionSpanPct === null
                      ? 'text-slate-500'
                      : analysis.summaryMetrics.shareDilutionSpanPct >= 10
                        ? 'text-red-400'
                        : analysis.summaryMetrics.shareDilutionSpanPct > 3
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                  }`}
                >
                  {formatPercentage(analysis.summaryMetrics.shareDilutionSpanPct, { signed: true })}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                  {analysis.summaryMetrics.annualYearsAvailable} annual period(s)
                </div>
              </div>
            </div>
          </Surface>

          {/* Trend Charts & Multi-Period Financial Statements Matrix */}
          <Surface>
            <div className="p-4 sm:p-5 border-b border-slate-800/80">
              <SectionHeader
                title={
                  horizonTab === 'annual'
                    ? `10-Year Annual Financial Statements (${analysis.activeBasis})`
                    : `Quarterly Results & Trailing 12-Month Figures (${analysis.activeBasis})`
                }
                description={
                  horizonTab === 'annual'
                    ? 'Reported annual Ind AS statements with deterministic margins, YoY growth, CFO vs PAT, FCF, and working capital. TTM column appended when disclosed.'
                    : 'Reported SEBI Regulation 33 quarterly figures (YoY computed vs same quarter prior fiscal year) alongside latest TTM summary.'
                }
                action={
                  <SegmentedControl
                    ariaLabel="Select financial statement horizon"
                    options={HORIZON_OPTIONS}
                    value={horizonTab}
                    onChange={setHorizonTab}
                    size="sm"
                  />
                }
              />
            </div>

            {analysisLoading ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Loading {activeBasis.toLowerCase()} statements and deterministic diagnostics...
              </div>
            ) : (
              <>
                <div className="border-b border-slate-800/80">
                  <FinancialTrendCharts
                    statements={chartSeries}
                    horizonLabel={
                      horizonTab === 'annual'
                        ? `${analysis.annualStatements.length}-Year Annual (${analysis.activeBasis})`
                        : `Quarterly Trend (${analysis.activeBasis})`
                    }
                    isDemo={isDemo}
                  />
                </div>

                <FinancialStatementsTable
                  columns={tableColumns}
                  emptyTitle={
                    horizonTab === 'annual'
                      ? 'No annual statements recorded for this basis'
                      : 'No quarterly results or TTM figures recorded for this basis'
                  }
                  emptyDescription={`No ${analysis.activeBasis.toLowerCase()} ${horizonTab} filings exist for ${analysis.company.companyName}. Missing reporting periods are flagged as unavailable rather than synthesized.`}
                />
              </>
            )}
          </Surface>

          {/* Shareholding Patterns, Promoter Pledging & Sector Peer Comparison */}
          <ShareholdingAndPeersPanel
            sector={analysis.company.sector}
            shareholdingPatterns={analysis.shareholdingPatterns}
            shareholdingSource={analysis.shareholdingSource}
            shareholdingUpdatedAt={analysis.shareholdingUpdatedAt}
            peers={analysis.peers}
            selectableCompanyIds={selectableCompanyIds}
            onSelectPeerCompany={(peerId) => {
              setSelectionFallbackNote(null);
              setActiveCompanyId(peerId);
            }}
          />
        </>
      ) : analysisLoading && activeCompanyId ? (
        <Surface>
          <div className="p-8 text-center text-xs text-slate-400">
            Loading financial statements and deterministic checks...
          </div>
        </Surface>
      ) : null}
    </div>
  );
}
