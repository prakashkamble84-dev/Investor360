import {
  AlertTriangle,
  BellRing,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AnnouncementTimelinePanel } from '../components/monitoring/AnnouncementTimelinePanel';
import { MonitoringFiltersAndPrefs } from '../components/monitoring/MonitoringFiltersAndPrefs';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import {
  fetchMonitoringWorkspaceApi,
  markAllAnnouncementsReadApi,
  runMonitoringScanApi,
  setAnnouncementReadStatusApi,
  summarizeAnnouncementWithAiApi,
  toggleWatchlistCompanyApi,
  updateAlertPreferencesApi,
} from '../services/api';
import type { DashboardDataMode } from '../types/market';
import type {
  CorporateAlertPreferences,
  MonitoringWorkspaceResponse,
} from '../types/monitoring';
import type { ScreenerStockRow } from '../types/screener';

interface CorporateMonitoringModuleProps {
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  selectedCompany: ScreenerStockRow | null;
  onOpenCompanyResearch?: (company: ScreenerStockRow) => void;
}

const DATA_MODE_OPTIONS = [
  { value: 'live' as const, label: 'Live Feed' },
  { value: 'demo' as const, label: 'DEMO Sample' },
];

export function CorporateMonitoringModule({
  dataMode,
  onDataModeChange,
  selectedCompany,
  onOpenCompanyResearch,
}: CorporateMonitoringModuleProps) {
  const [workspace, setWorkspace] = useState<MonitoringWorkspaceResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'timeline' | 'preferences'>('timeline');
  const [selectedCompanyFilter, setSelectedCompanyFilter] = useState<string>(
    selectedCompany?.id ?? 'ALL',
  );
  const [scanning, setScanning] = useState<boolean>(false);
  const [savingPrefs, setSavingPrefs] = useState<boolean>(false);
  const [togglingCompanyId, setTogglingCompanyId] = useState<string | null>(null);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [summarizingEventId, setSummarizingEventId] = useState<string | null>(null);

  const loadWorkspace = useCallback(async (mode: DashboardDataMode) => {
    setLoading(true);
    setError(null);
    try {
      const ws = await fetchMonitoringWorkspaceApi(mode);
      setWorkspace(ws);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load corporate monitoring.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace(dataMode);
  }, [dataMode, loadWorkspace]);

  const handleRunScan = async () => {
    setScanning(true);
    setError(null);
    setActionNotice(null);
    try {
      const result = await runMonitoringScanApi(dataMode);
      setWorkspace(result.workspace);
      setActionNotice(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Monitoring scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleToggleRead = async (eventId: string, isRead: boolean) => {
    setBusyEventId(eventId);
    setError(null);
    try {
      const updated = await setAnnouncementReadStatusApi(dataMode, eventId, isRead);
      setWorkspace(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update read status.');
    } finally {
      setBusyEventId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setError(null);
    try {
      const updated = await markAllAnnouncementsReadApi(dataMode);
      setWorkspace(updated);
      setActionNotice('All monitored corporate announcements marked as read.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark announcements read.');
    }
  };

  const handleToggleWatchlist = async (companyId: string, enabled: boolean) => {
    setTogglingCompanyId(companyId);
    setError(null);
    try {
      const updated = await toggleWatchlistCompanyApi(dataMode, companyId, enabled);
      setWorkspace(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update watchlist.');
    } finally {
      setTogglingCompanyId(null);
    }
  };

  const handleSavePreferences = async (
    prefs: Omit<CorporateAlertPreferences, 'updatedAt'>,
  ) => {
    setSavingPrefs(true);
    setError(null);
    setActionNotice(null);
    try {
      const updated = await updateAlertPreferencesApi(dataMode, prefs);
      setWorkspace(updated);
      setActionNotice('Alert preferences and category filters saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save alert preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSummarizeWithAi = async (eventId: string) => {
    setSummarizingEventId(eventId);
    setError(null);
    setActionNotice(null);
    try {
      const result = await summarizeAnnouncementWithAiApi(dataMode, eventId);
      setWorkspace(result.workspace);
      setActionNotice(`Gemini summary generated for ${result.announcement.tickerLabel}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gemini summary request failed.');
    } finally {
      setSummarizingEventId(null);
    }
  };

  const handleOpenCompanyFromFeed = (companyId: string) => {
    if (!onOpenCompanyResearch || !workspace) return;
    const match = workspace.companies.find((c) => c.id === companyId);
    if (!match) return;
    onOpenCompanyResearch({
      id: match.id,
      isin: match.isin,
      nseSymbol: match.nseSymbol,
      bseScripCode: match.bseScripCode,
      primaryExchange: match.primaryExchange,
      companyName: match.companyName,
      sector: match.sector,
      industry: match.sector,
      marketCapCategory: null,
      lastPriceInr: null,
      marketCapCr: null,
      peRatio: null,
      pbRatio: null,
      roePct: null,
      rocePct: null,
      debtToEquity: null,
      revenueGrowthPct: null,
      profitGrowthPct: null,
      priceDataTier: 'UNAVAILABLE',
      marketDataSource: null,
      marketDataUpdatedAt: null,
      fundamentalDataTier: 'UNAVAILABLE',
      accountingBasis: null,
      fiscalYear: null,
      fundamentalSource: null,
      fundamentalUpdatedAt: null,
      isDemo: match.isDemo,
    });
  };

  const summary = workspace?.summary;
  const feedBadgeTone =
    workspace?.feedStatus === 'OK'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
      : workspace?.feedStatus === 'DELAYED'
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
        : 'border-slate-700 bg-slate-900/70 text-slate-300';

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Corporate Monitoring & Exchange Alerts"
        description="Track NSE/BSE corporate filings across 12 disclosure categories with SHA-256 deduplication, official filing verification, and separated AI materiality summaries."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              value={dataMode}
              onChange={onDataModeChange}
              options={DATA_MODE_OPTIONS}
              ariaLabel="Corporate monitoring data source mode"
            />
            <button
              type="button"
              disabled={scanning || loading}
              onClick={() => void handleRunScan()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-blue-500/40 bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
              <span>{scanning ? 'Scanning Feeds...' : 'Run Feed Scan'}</span>
            </button>
          </div>
        }
      />

      {error ? (
        <Surface className="border-red-500/40 bg-red-950/25 px-4 py-3 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </Surface>
      ) : null}

      {actionNotice ? (
        <Surface className="border-emerald-500/30 bg-emerald-950/20 px-4 py-2.5 text-xs text-emerald-200">
          {actionNotice}
        </Surface>
      ) : null}

      {workspace ? (
        <Surface className={`px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 ${feedBadgeTone}`}>
          <div className="space-y-0.5">
            <div className="font-semibold">
              Exchange Feed Status: {workspace.feedStatus}
              {workspace.databaseNotice ? ` · ${workspace.databaseNotice}` : ''}
            </div>
            <div className="opacity-90">{workspace.feedStatusNotice}</div>
          </div>
          {summary?.lastScanAt ? (
            <span className="font-mono text-[11px] opacity-80">
              Last Checked: {summary.lastScanAt.replace('T', ' ').slice(0, 19)}Z
            </span>
          ) : null}
        </Surface>
      ) : null}

      {/* KPI Summary Strip */}
      {summary ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Surface className="p-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Monitored Filings
            </div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
              {summary.totalAnnouncements}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              {summary.portfolioAlertsCount} portfolio · {summary.watchlistAlertsCount} watchlist
            </div>
          </Surface>

          <Surface className="p-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Unread Alerts
            </div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-blue-300">
              {summary.unreadCount}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              Pending analyst review
            </div>
          </Surface>

          <Surface className="p-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Critical / High Unread
            </div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-amber-300">
              {summary.criticalOrHighUnreadCount}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              Governance, results, M&amp;A, pledges
            </div>
          </Surface>

          <Surface className="p-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Duplicates Prevented
            </div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-300">
              {summary.duplicatesPreventedTotal}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              SHA-256 content hash dedup
            </div>
          </Surface>
        </div>
      ) : null}

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('timeline')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'timeline'
              ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          <BellRing className="h-3.5 w-3.5" />
          <span>Announcement Timeline</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('preferences')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'preferences'
              ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Watchlist, Alert Rules &amp; Feed Log</span>
        </button>
      </div>

      {loading ? (
        <Surface className="p-8 text-center text-xs text-slate-400">
          Loading NSE/BSE corporate monitoring workspace...
        </Surface>
      ) : !workspace ? (
        <Surface>
          <EmptyState
            title="Monitoring workspace unavailable"
            description="Unable to fetch monitoring data right now. Try refreshing or switching to DEMO Sample."
          />
        </Surface>
      ) : activeTab === 'timeline' ? (
        <AnnouncementTimelinePanel
          announcements={workspace.announcements}
          companies={workspace.companies}
          selectedCompanyId={selectedCompanyFilter}
          onSelectCompanyId={setSelectedCompanyFilter}
          onToggleRead={(eventId, isRead) => void handleToggleRead(eventId, isRead)}
          onMarkAllRead={() => void handleMarkAllRead()}
          onSummarizeWithAi={(eventId) => void handleSummarizeWithAi(eventId)}
          summarizingEventId={summarizingEventId}
          busyEventId={busyEventId}
          onOpenCompanyResearch={handleOpenCompanyFromFeed}
        />
      ) : (
        <MonitoringFiltersAndPrefs
          companies={workspace.companies}
          preferences={workspace.preferences}
          feedRuns={workspace.feedRuns}
          onToggleWatchlist={(companyId, enabled) =>
            void handleToggleWatchlist(companyId, enabled)
          }
          onSavePreferences={(prefs) => void handleSavePreferences(prefs)}
          savingPrefs={savingPrefs}
          togglingCompanyId={togglingCompanyId}
        />
      )}
    </div>
  );
}
