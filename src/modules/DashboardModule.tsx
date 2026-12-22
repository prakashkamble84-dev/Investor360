import {
  Activity,
  ArrowRight,
  BookOpen,
  Briefcase,
  Database,
  Lock,
  RefreshCw,
  Search,
  Server,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { MODULE_CATEGORIES, PLATFORM_MODULES } from '../config/modules';
import { SUPABASE_SCHEMA_SPEC, type SchemaColumnSpec } from '../config/schemaSpec';
import type {
  CorporateAnnouncementItem,
  DashboardDataMode,
  DashboardOverviewResponse,
  ExchangeScope,
  RecentResearchItem,
  SystemHealthStatus,
  WatchlistEntry,
} from '../types/market';
import type { ModuleCategory, ModuleId, PlatformModuleDefinition } from '../types/navigation';
import {
  filterByExchangeScope,
  formatIndexLevel,
  formatSignedPoints,
  MAJOR_INDEX_PLACEHOLDERS,
} from '../utils/dashboard';
import { formatInrPerShare, formatPercentage } from '../utils/formatters';
import { filterModules } from '../utils/routing';
import { DataTable, type DataColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';

export type DashboardTab = 'overview' | 'schema' | 'security';

interface DashboardModuleProps {
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  exchangeScope: ExchangeScope;
  onExchangeScopeChange: (scope: ExchangeScope) => void;
  onSelectModule: (id: ModuleId) => void;
  health: SystemHealthStatus | null;
  healthLoading: boolean;
  healthError: string | null;
  onRefreshHealth: () => void;
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  overview: DashboardOverviewResponse | null;
  overviewLoading: boolean;
  overviewError: string | null;
  onRefreshOverview: () => void;
}

const DASHBOARD_TABS = [
  { value: 'overview' as const, label: 'Workspace Overview' },
  { value: 'schema' as const, label: 'Database Schema' },
  { value: 'security' as const, label: 'Security & API' },
];

const DATA_MODE_OPTIONS = [
  { value: 'live' as const, label: 'Live Feed' },
  { value: 'demo' as const, label: 'DEMO Sample' },
];

const MOBILE_EXCHANGE_OPTIONS = [
  { value: 'ALL' as const, label: 'All (NSE & BSE)' },
  { value: 'NSE' as const, label: 'NSE' },
  { value: 'BSE' as const, label: 'BSE' },
];

export function DashboardModule({
  activeTab,
  onTabChange,
  exchangeScope,
  onExchangeScopeChange,
  onSelectModule,
  health,
  healthLoading,
  healthError,
  onRefreshHealth,
  dataMode,
  onDataModeChange,
  overview,
  overviewLoading,
  overviewError,
  onRefreshOverview,
}: DashboardModuleProps) {
  const [moduleQuery, setModuleQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ModuleCategory | 'ALL'>('ALL');
  const [selectedTableName, setSelectedTableName] = useState<string>(
    SUPABASE_SCHEMA_SPEC[0].tableName,
  );

  const filteredModules = useMemo(
    () => filterModules(moduleQuery, categoryFilter, PLATFORM_MODULES),
    [moduleQuery, categoryFilter],
  );

  const activeTableSpec = useMemo(
    () =>
      SUPABASE_SCHEMA_SPEC.find((t) => t.tableName === selectedTableName) ??
      SUPABASE_SCHEMA_SPEC[0],
    [selectedTableName],
  );

  const exchangeLabel =
    exchangeScope === 'ALL' ? 'NSE & BSE' : `${exchangeScope} Only`;

  const isDemo = dataMode === 'demo';
  const indices = useMemo(() => {
    const source = overview?.indices ?? MAJOR_INDEX_PLACEHOLDERS;
    return filterByExchangeScope(source, exchangeScope);
  }, [overview?.indices, exchangeScope]);

  const watchlist = useMemo(
    () => filterByExchangeScope(overview?.watchlist ?? [], exchangeScope),
    [overview?.watchlist, exchangeScope],
  );

  const announcements = useMemo(
    () => filterByExchangeScope(overview?.corporateAnnouncements ?? [], exchangeScope),
    [overview?.corporateAnnouncements, exchangeScope],
  );

  const recentResearch = useMemo(
    () => filterByExchangeScope(overview?.recentlyResearched ?? [], exchangeScope),
    [overview?.recentlyResearched, exchangeScope],
  );

  const supabaseReady = Boolean(
    health?.integrations.supabaseServer || health?.integrations.supabaseClient,
  );
  const geminiReady = Boolean(health?.integrations.geminiServerProxy);

  const watchlistColumns: ReadonlyArray<DataColumn<WatchlistEntry>> = [
    {
      key: 'instrument',
      header: 'Instrument',
      render: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-100">
              {row.symbol}
            </span>
            {row.priceStatus === 'demo' ? (
              <span className="font-mono text-[10px] text-amber-400">DEMO</span>
            ) : null}
          </div>
          <div className="text-xs text-slate-400 truncate max-w-[240px]">{row.companyName}</div>
        </div>
      ),
    },
    {
      key: 'exchange',
      header: 'Exchange',
      render: (row) => (
        <span className="font-mono text-xs text-slate-300">{row.exchange}</span>
      ),
    },
    {
      key: 'sector',
      header: 'Sector',
      render: (row) => (
        <span className="text-xs text-slate-300 whitespace-nowrap">{row.sector}</span>
      ),
    },
    {
      key: 'price',
      header: 'Price (INR)',
      align: 'right',
      render: (row) =>
        row.lastPriceInr !== null ? (
          <span>{formatInrPerShare(row.lastPriceInr)}</span>
        ) : (
          <span className="text-xs text-slate-500">Unavailable</span>
        ),
    },
    {
      key: 'change',
      header: 'Daily Change',
      align: 'right',
      render: (row) => {
        if (row.dailyChangePct === null) {
          return <span className="text-xs text-slate-500">—</span>;
        }
        const positive = row.dailyChangePct > 0;
        const negative = row.dailyChangePct < 0;
        return (
          <span
            className={
              positive
                ? 'text-emerald-400'
                : negative
                  ? 'text-red-400'
                  : 'text-slate-300'
            }
          >
            {formatPercentage(row.dailyChangePct, { signed: true })}
          </span>
        );
      },
    },
  ];

  const announcementColumns: ReadonlyArray<DataColumn<CorporateAnnouncementItem>> = [
    {
      key: 'company',
      header: 'Company & Filing',
      render: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono font-semibold text-slate-200">{row.symbol}</span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-slate-400">{row.exchange}</span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-400">{row.eventType.replace('_', ' ')}</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-300 line-clamp-1">{row.headline}</p>
        </div>
      ),
    },
    {
      key: 'materiality',
      header: 'Priority',
      render: (row) => (
        <span
          className={`font-mono text-xs ${
            row.materiality === 'HIGH'
              ? 'text-amber-400'
              : row.materiality === 'NORMAL'
                ? 'text-slate-300'
                : 'text-slate-500'
          }`}
        >
          {row.materiality}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      align: 'right',
      render: (row) => <span className="text-xs text-slate-400">{row.eventDate}</span>,
    },
  ];

  const researchColumns: ReadonlyArray<DataColumn<RecentResearchItem>> = [
    {
      key: 'company',
      header: 'Company & Thesis Note',
      render: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono font-semibold text-slate-200">{row.symbol}</span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-400 truncate max-w-[180px]">{row.companyName}</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-300 line-clamp-1">{row.noteTitle}</p>
        </div>
      ),
    },
    {
      key: 'horizon',
      header: 'Horizon',
      align: 'right',
      render: (row) => (
        <span className="text-xs text-slate-300">{row.convictionHorizonYears}Y</span>
      ),
    },
    {
      key: 'updated',
      header: 'Updated',
      align: 'right',
      render: (row) => <span className="text-xs text-slate-400">{row.updatedAt}</span>,
    },
  ];

  const moduleColumns: ReadonlyArray<DataColumn<PlatformModuleDefinition>> = [
    {
      key: 'module',
      header: 'Module',
      render: (mod) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {mod.index}
            </span>
            <span className="font-medium text-slate-100">{mod.title}</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400 line-clamp-1">{mod.summary}</p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Domain',
      render: (mod) => (
        <span className="text-xs text-slate-300 whitespace-nowrap">{mod.category}</span>
      ),
    },
    {
      key: 'tables',
      header: 'Supabase Tables',
      render: (mod) => (
        <span className="font-mono text-xs text-slate-400">
          {mod.supabaseTables.join(' · ')}
        </span>
      ),
    },
    {
      key: 'phase',
      header: 'Status',
      render: (mod) => (
        <span
          className={`text-xs font-medium whitespace-nowrap ${
            mod.status === 'foundation-active' ? 'text-emerald-400' : 'text-slate-300'
          }`}
        >
          {mod.status === 'foundation-active' ? 'Active Workspace' : 'Blueprint Ready'}
        </span>
      ),
    },
    {
      key: 'action',
      header: '',
      align: 'right',
      render: () => (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 whitespace-nowrap">
          Open
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      ),
    },
  ];

  const schemaColumns: ReadonlyArray<DataColumn<SchemaColumnSpec>> = [
    {
      key: 'name',
      header: 'Column',
      render: (col) => (
        <span className="font-mono text-xs font-medium text-slate-100">{col.name}</span>
      ),
    },
    {
      key: 'sqlType',
      header: 'PostgreSQL Type',
      render: (col) => (
        <span className="font-mono text-xs text-blue-300">{col.sqlType}</span>
      ),
    },
    {
      key: 'constraints',
      header: 'Constraints',
      render: (col) => (
        <span className="font-mono text-xs text-slate-400">{col.constraints}</span>
      ),
    },
    {
      key: 'purpose',
      header: 'Purpose',
      render: (col) => <span className="text-xs text-slate-300">{col.purpose}</span>,
    },
  ];

  const indexGridCols =
    indices.length <= 2
      ? 'lg:grid-cols-2'
      : indices.length === 3
        ? 'lg:grid-cols-3'
        : 'lg:grid-cols-5';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-400">
            Private Institutional Research Terminal · {exchangeLabel} · Ind AS (INR Crores)
            {isDemo ? ' · DEMO Sample Mode' : ''}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100 text-balance">
            INVESTOR360 Research Dashboard
          </h1>
          <p className="mt-1.5 text-sm text-slate-400 max-w-2xl leading-relaxed">
            Central command terminal for NSE and BSE market coverage, tracked equities,
            portfolio ledger summaries, corporate disclosures, and thesis research.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0 max-w-full">
          <div className="md:hidden max-w-full">
            <SegmentedControl
              ariaLabel="Filter market exchange scope on mobile"
              options={MOBILE_EXCHANGE_OPTIONS}
              value={exchangeScope}
              onChange={onExchangeScopeChange}
              size="sm"
            />
          </div>
          <SegmentedControl
            ariaLabel="Select dashboard data mode"
            options={DATA_MODE_OPTIONS}
            value={dataMode}
            onChange={onDataModeChange}
            size="sm"
          />
          <SegmentedControl
            ariaLabel="Dashboard workspace view"
            options={DASHBOARD_TABS}
            value={activeTab}
            onChange={onTabChange}
          />
        </div>
      </div>

      {activeTab === 'overview' ? (
        <div className="space-y-6">
          {isDemo ? (
            <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 px-4 py-3 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <span className="font-mono font-semibold text-amber-300 mr-2">DEMO</span>
                Displaying illustrative sample Indian equity data. Switch back to Live Feed to inspect real Supabase and server feed states.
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

          {overviewError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-900/60 bg-red-950/25 px-4 py-3 text-xs text-red-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
            >
              <span>Unable to load dashboard data: {overviewError}</span>
              <button
                type="button"
                onClick={onRefreshOverview}
                className="self-start sm:self-auto rounded-md border border-red-800/60 bg-[#0B0F14] px-3 py-1 text-xs font-medium text-red-200 hover:bg-red-950/40 whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          ) : null}

          {/* 1. Market Overview: NIFTY 50, SENSEX & Major Indices */}
          <Surface>
            <div className="p-4 sm:p-5 border-b border-slate-800/80">
              <SectionHeader
                title={`Market Overview — Major Indices (${exchangeLabel})`}
                description={
                  isDemo
                    ? 'DEMO sample index levels for NSE and BSE benchmarks.'
                    : 'Live market feed is not connected yet; unavailable index values are labelled explicitly rather than fabricated.'
                }
                action={
                  <button
                    type="button"
                    onClick={onRefreshOverview}
                    disabled={overviewLoading}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${overviewLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Refresh
                  </button>
                }
              />
            </div>

            <div
              className={`grid grid-cols-1 sm:grid-cols-2 ${indexGridCols} divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80`}
            >
              {overviewLoading
                ? indices.map((idx) => (
                    <div key={idx.id} className="p-4 sm:p-5 space-y-2">
                      <div className="h-3.5 w-24 rounded bg-slate-800/80 animate-pulse" />
                      <div className="h-6 w-28 rounded bg-slate-800/80 animate-pulse" />
                      <div className="h-3 w-20 rounded bg-slate-800/80 animate-pulse" />
                    </div>
                  ))
                : indices.map((idx) => {
                    const hasPrice = idx.lastLevel !== null && idx.dailyChangePct !== null;
                    const positive = (idx.dailyChangePct ?? 0) > 0;
                    const negative = (idx.dailyChangePct ?? 0) < 0;

                    return (
                      <div key={idx.id} className="p-4 sm:p-5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-300 truncate">{idx.name}</span>
                          <span className="font-mono text-[11px] text-slate-500 shrink-0">
                            {idx.exchange}
                            {idx.feedStatus === 'demo' ? ' · DEMO' : ''}
                          </span>
                        </div>

                        <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-slate-100">
                          {formatIndexLevel(idx.lastLevel)}
                        </div>

                        <div className="mt-1 font-mono text-xs tabular-nums">
                          {hasPrice ? (
                            <span
                              className={
                                positive
                                  ? 'text-emerald-400'
                                  : negative
                                    ? 'text-red-400'
                                    : 'text-slate-400'
                              }
                            >
                              {formatSignedPoints(idx.dailyChangePoints)} (
                              {formatPercentage(idx.dailyChangePct, { signed: true })})
                            </span>
                          ) : (
                            <span className="text-slate-500">Live feed unavailable</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
            </div>
          </Surface>

          {/* 2 & 3. Watchlist + Portfolio Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <Surface className="lg:col-span-8">
              <div className="p-4 sm:p-5 border-b border-slate-800/80">
                <SectionHeader
                  title={`Watchlist (${exchangeLabel})`}
                  description={
                    isDemo
                      ? 'DEMO sample watchlist illustrating price and daily change layout.'
                      : 'Tracked securities from public.companies. Live price and daily change remain Unavailable until an exchange feed is connected.'
                  }
                  action={
                    <button
                      type="button"
                      onClick={() => onSelectModule('screener')}
                      className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500"
                    >
                      Open Screener
                    </button>
                  }
                />
              </div>

              <DataTable
                caption="Tracked equity watchlist"
                columns={watchlistColumns}
                rows={watchlist}
                getRowKey={(row) => row.id}
                isLoading={overviewLoading}
                skeletonRowCount={4}
                onRowClick={() => onSelectModule('company-research')}
                emptyState={
                  <EmptyState
                    icon={<TrendingUp className="h-5 w-5" aria-hidden="true" />}
                    title="No tracked companies in your watchlist yet"
                    description={
                      overview?.databaseNotice ??
                      `No ${exchangeLabel} securities are marked as tracked in public.companies. Switch to DEMO Sample to preview the layout or populate tracked companies in Supabase.`
                    }
                    action={
                      <button
                        type="button"
                        onClick={() => onDataModeChange('demo')}
                        className="rounded-md bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500"
                      >
                        Preview DEMO Layout
                      </button>
                    }
                  />
                }
              />
            </Surface>

            <Surface className="lg:col-span-4">
              <div className="p-4 sm:p-5 border-b border-slate-800/80">
                <SectionHeader
                  title="Portfolio Summary"
                  description={
                    isDemo
                      ? 'DEMO ledger counts only — live P&L calculations deferred.'
                      : 'Private ledger snapshot from public.portfolio_holdings.'
                  }
                  action={
                    <button
                      type="button"
                      onClick={() => onSelectModule('portfolio-tracking')}
                      className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500"
                    >
                      Open Portfolio
                    </button>
                  }
                />
              </div>

              {overviewLoading ? (
                <div className="p-5 space-y-4">
                  <div className="h-4 w-full rounded bg-slate-800/80 animate-pulse" />
                  <div className="h-4 w-5/6 rounded bg-slate-800/80 animate-pulse" />
                  <div className="h-4 w-3/4 rounded bg-slate-800/80 animate-pulse" />
                </div>
              ) : (
                <div className="divide-y divide-slate-800/70 text-sm">
                  <div className="flex items-center justify-between px-5 py-3.5">
                    <span className="text-xs text-slate-400">Active Positions</span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-slate-100">
                      {overview?.portfolioSummary.holdingsCount ?? 0}
                      {isDemo ? ' · DEMO' : ''}
                    </span>
                  </div>

                  <div className="flex items-center justify-between px-5 py-3.5">
                    <span className="text-xs text-slate-400">Portfolio Sleeves</span>
                    <span className="font-mono text-sm tabular-nums text-slate-200">
                      {overview?.portfolioSummary.sleevesCount ?? 0}
                    </span>
                  </div>

                  <div className="flex items-center justify-between px-5 py-3.5">
                    <span className="text-xs text-slate-400">Live Valuation / XIRR</span>
                    <span className="font-mono text-xs text-slate-500">
                      Deferred (Module 07)
                    </span>
                  </div>

                  <div className="flex items-center justify-between px-5 py-3.5">
                    <span className="text-xs text-slate-400">Last Ledger Update</span>
                    <span className="font-mono text-xs tabular-nums text-slate-300">
                      {overview?.portfolioSummary.lastUpdatedAt
                        ? overview.portfolioSummary.lastUpdatedAt.slice(0, 10)
                        : 'No entries'}
                    </span>
                  </div>

                  {!isDemo && (overview?.portfolioSummary.holdingsCount ?? 0) === 0 ? (
                    <div className="px-5 py-4 text-xs text-slate-400 leading-relaxed flex items-start gap-2.5 bg-[#0E131C]">
                      <Briefcase className="h-4 w-4 text-slate-500 mt-0.5 shrink-0" aria-hidden="true" />
                      <span>
                        No portfolio holdings recorded for this session. Portfolio analytics
                        and XIRR calculations activate in Module 07.
                      </span>
                    </div>
                  ) : null}
                </div>
              )}
            </Surface>
          </div>

          {/* 4 & 5. Recent Corporate Announcements + Recently Researched Companies */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <Surface className="lg:col-span-6">
              <div className="p-4 sm:p-5 border-b border-slate-800/80">
                <SectionHeader
                  title="Recent Corporate Announcements"
                  description={
                    isDemo
                      ? 'DEMO NSE/BSE corporate filings preview.'
                      : 'Regulatory disclosures, dividends, and concalls from public.corporate_events.'
                  }
                  action={
                    <button
                      type="button"
                      onClick={() => onSelectModule('corporate-monitoring')}
                      className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500"
                    >
                      Open Monitoring
                    </button>
                  }
                />
              </div>

              <DataTable
                caption="Recent NSE and BSE corporate announcements"
                columns={announcementColumns}
                rows={announcements}
                getRowKey={(row) => row.id}
                isLoading={overviewLoading}
                skeletonRowCount={3}
                onRowClick={() => onSelectModule('corporate-monitoring')}
                emptyState={
                  <EmptyState
                    icon={<Activity className="h-5 w-5" aria-hidden="true" />}
                    title="No corporate announcements available"
                    description="No NSE or BSE disclosures have been ingested into public.corporate_events yet."
                  />
                }
              />
            </Surface>

            <Surface className="lg:col-span-6">
              <div className="p-4 sm:p-5 border-b border-slate-800/80">
                <SectionHeader
                  title="Recently Researched Companies"
                  description={
                    isDemo
                      ? 'DEMO fundamental thesis notes preview.'
                      : 'Latest investment memos stored in public.research_notes.'
                  }
                  action={
                    <button
                      type="button"
                      onClick={() => onSelectModule('company-research')}
                      className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500"
                    >
                      Open Research
                    </button>
                  }
                />
              </div>

              <DataTable
                caption="Recently researched companies"
                columns={researchColumns}
                rows={recentResearch}
                getRowKey={(row) => row.id}
                isLoading={overviewLoading}
                skeletonRowCount={3}
                onRowClick={() => onSelectModule('company-research')}
                emptyState={
                  <EmptyState
                    icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
                    title="No recent company research memos"
                    description="User-isolated research notes in public.research_notes will appear here once authored."
                  />
                }
              />
            </Surface>
          </div>

          {/* 6. Quick Access to Platform Modules (preserving Phase 1 filterable registry) */}
          <Surface>
            <div className="p-4 sm:p-5 border-b border-slate-800/80 space-y-4">
              <SectionHeader
                title="Quick Access — Research & Workspace Modules"
                description="Jump directly to any INVESTOR360 module or filter by domain and Supabase schema dependencies."
              />

              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative w-full lg:max-w-sm">
                  <label htmlFor="module-search" className="sr-only">
                    Filter platform modules
                  </label>
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                    aria-hidden="true"
                  />
                  <input
                    id="module-search"
                    type="search"
                    value={moduleQuery}
                    onChange={(e) => setModuleQuery(e.target.value)}
                    placeholder="Filter modules, tables, or capabilities..."
                    className="w-full rounded-md border border-slate-800 bg-[#0B0F14] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter modules by category">
                  {(['ALL', ...MODULE_CATEGORIES] as const).map((cat) => {
                    const active = categoryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500 ${
                          active
                            ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                            : 'bg-[#0B0F14] text-slate-400 border border-slate-800 hover:text-slate-200'
                        }`}
                      >
                        {cat === 'ALL' ? 'All Domains' : cat}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <DataTable
              caption="INVESTOR360 module registry"
              columns={moduleColumns}
              rows={filteredModules}
              getRowKey={(mod) => mod.id}
              onRowClick={(mod) => onSelectModule(mod.id)}
              emptyState={
                <EmptyState
                  title="No matching modules"
                  description="Clear the search filter or select All Domains to view all registered INVESTOR360 modules."
                  action={
                    <button
                      type="button"
                      onClick={() => {
                        setModuleQuery('');
                        setCategoryFilter('ALL');
                      }}
                      className="rounded-md bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
                    >
                      Reset Filters
                    </button>
                  }
                />
              }
            />
          </Surface>
        </div>
      ) : null}

      {activeTab === 'schema' ? (
        <div className="space-y-6">
          <Surface>
            <div className="p-4 sm:p-5 border-b border-slate-800/80">
              <SectionHeader
                title="Supabase PostgreSQL Foundation Schema"
                description="Relational data model stored in supabase/migrations/0001_investor360_foundation.sql with Row-Level Security enabled across every table."
              />

              <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Supabase tables">
                {SUPABASE_SCHEMA_SPEC.map((table) => {
                  const active = table.tableName === activeTableSpec.tableName;
                  return (
                    <button
                      key={table.tableName}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedTableName(table.tableName)}
                      className={`rounded-md px-3 py-1.5 font-mono text-xs transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500 ${
                        active
                          ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                          : 'bg-[#0B0F14] text-slate-400 border border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      public.{table.tableName}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="px-4 py-4 sm:px-5 border-b border-slate-800/80 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between bg-[#0E131C]">
              <div>
                <div className="font-mono text-sm font-semibold text-slate-100">
                  public.{activeTableSpec.tableName}
                </div>
                <p className="mt-0.5 text-xs text-slate-400">{activeTableSpec.description}</p>
              </div>
              <div className="text-xs text-slate-400 shrink-0">
                <div>{activeTableSpec.moduleRef}</div>
                <div className="text-emerald-400 mt-0.5">{activeTableSpec.rlsPolicy}</div>
              </div>
            </div>

            <DataTable
              caption={`Columns for ${activeTableSpec.tableName}`}
              columns={schemaColumns}
              rows={activeTableSpec.columns}
              getRowKey={(col) => `${activeTableSpec.tableName}-${col.name}`}
            />
          </Surface>
        </div>
      ) : null}

      {activeTab === 'security' ? (
        <div className="space-y-6">
          <Surface>
            <div className="p-4 sm:p-5 border-b border-slate-800/80">
              <SectionHeader
                title="Runtime Security & API Boundary Verification"
                description="Private single-tenant configuration. All Gemini API keys and Supabase service-role credentials remain strictly on the Express backend."
                action={
                  <button
                    type="button"
                    onClick={onRefreshHealth}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Refresh Diagnostics
                  </button>
                }
              />
            </div>

            {healthError ? (
              <div className="p-5 text-sm text-red-400 border-b border-slate-800/80">
                Unable to reach server health endpoint: {healthError}
              </div>
            ) : null}

            <div className="divide-y divide-slate-800/80 text-sm">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-4">
                <div className="flex items-start gap-3">
                  <Server className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-medium text-slate-100">
                      Server-Side Gemini API Proxy (/api/ai/research-brief)
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Protected by requirePrivateAuth Bearer verification; reads GEMINI_API_KEY exclusively from server process.env.
                    </div>
                  </div>
                </div>
                <div
                  className={`font-mono text-xs font-medium shrink-0 ${
                    geminiReady ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {healthLoading ? 'Checking...' : geminiReady ? 'Key Present (Server)' : 'Awaiting GEMINI_API_KEY'}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-4">
                <div className="flex items-start gap-3">
                  <Database className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-medium text-slate-100">
                      Supabase Connection & User-Isolated Row-Level Security
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Enforces auth.uid() = user_id on private research tables; service-role operations require verified server caller authorization.
                    </div>
                  </div>
                </div>
                <div
                  className={`font-mono text-xs font-medium shrink-0 ${
                    supabaseReady ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {healthLoading
                    ? 'Checking...'
                    : supabaseReady
                      ? 'Configured'
                      : 'Awaiting SUPABASE Env Vars'}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-4">
                <div className="flex items-start gap-3">
                  <Lock className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-medium text-slate-100">
                      Private Authentication & Zero Public Registration
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      In-memory Bearer session tokens (no localStorage persistence), no public sign-up endpoints, and no subscription tables.
                    </div>
                  </div>
                </div>
                <div className="font-mono text-xs font-medium text-emerald-400 shrink-0">
                  {health?.accessModel ?? 'private-workspace'}
                </div>
              </div>
            </div>
          </Surface>
        </div>
      ) : null}
    </div>
  );
}
