import { AlertTriangle, Calendar, Compass, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DiscoveryConfigPanel } from '../components/opportunityDesk/DiscoveryConfigPanel';
import { OpportunityAssistantPanel } from '../components/opportunityDesk/OpportunityAssistantPanel';
import { OpportunityResearchCard } from '../components/opportunityDesk/OpportunityResearchCard';
import { OpportunityResearchEditModal } from '../components/opportunityDesk/OpportunityResearchEditModal';
import { OpportunityStatusModal } from '../components/opportunityDesk/OpportunityStatusModal';
import { PerformanceTrackerPanel } from '../components/opportunityDesk/PerformanceTrackerPanel';
import { WhatsAppAlertsPanel } from '../components/opportunityDesk/WhatsAppAlertsPanel';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import {
  askOpportunityAssistantApi,
  deleteUnpublishedOpportunityApi,
  fetchOpportunityDeskWorkspaceApi,
  runOpportunityDiscoveryApi,
  sendWhatsAppTestAlertApi,
  transitionOpportunityStatusApi,
  unsubscribeWhatsAppApi,
  updateOpportunityDeskSettingsApi,
  updateOpportunityResearchApi,
  updateWhatsAppConsentApi,
} from '../services/api';
import type { DashboardDataMode } from '../types/market';
import type {
  InvestmentHorizon,
  OpportunityCategory,
  OpportunityDeskWorkspaceResponse,
  OpportunityDiscoveryConfig,
  OpportunityRecord,
  OpportunityRiskLevel,
  OpportunityStatus,
  TransitionOpportunityPayload,
  UpdateOpportunityResearchPayload,
  UpdateWhatsAppConsentPayload,
  WhatsAppNotificationCategory,
} from '../types/opportunityDesk';
import type { ScreenerStockRow } from '../types/screener';
import {
  getCategoryMeta,
  HORIZON_LABELS,
  OPPORTUNITY_CATEGORIES,
  RISK_LABELS,
  STATUS_LABELS,
} from '../utils/opportunityDeskEngine';

type DeskTab = 'opportunities' | 'approvals' | 'performance' | 'whatsapp-settings';

interface OpportunityDeskModuleProps {
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  onOpenStockModule: (
    company: ScreenerStockRow,
    target: 'company-research' | 'financial-analysis' | 'intrinsic-valuation' | 'investment-scoring',
  ) => void;
}

function toScreenerStub(rec: OpportunityRecord): ScreenerStockRow {
  return {
    id: rec.companyId,
    isin: rec.isin,
    nseSymbol: rec.nseSymbol,
    bseScripCode: rec.bseScripCode,
    companyName: rec.companyName,
    sector: rec.sector,
    industry: rec.industry,
    primaryExchange: rec.primaryExchange,
    marketCapCategory: null,
    marketCapCr: rec.marketCapCr,
    lastPriceInr: rec.lastPriceInr,
    priceDataTier: rec.priceDataTier,
    fundamentalDataTier: rec.fiscalYear ? 'HISTORICAL' : 'UNAVAILABLE',
    peRatio: null,
    pbRatio: null,
    roePct: null,
    rocePct: null,
    debtToEquity: null,
    revenueGrowthPct: null,
    profitGrowthPct: null,
    fiscalYear: rec.fiscalYear,
    accountingBasis: rec.accountingBasis,
    marketDataSource: rec.marketDataSource,
    marketDataUpdatedAt: rec.marketDataUpdatedAt,
    fundamentalSource: rec.fundamentalSource,
    fundamentalUpdatedAt: rec.fundamentalUpdatedAt,
    isDemo: rec.isDemo,
  };
}

export function OpportunityDeskModule({
  dataMode,
  onDataModeChange,
  onOpenStockModule,
}: OpportunityDeskModuleProps) {
  const [activeTab, setActiveTab] = useState<DeskTab>('opportunities');
  const [workspace, setWorkspace] = useState<OpportunityDeskWorkspaceResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [discovering, setDiscovering] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState<OpportunityCategory | 'ALL'>('ALL');
  const [horizonFilter, setHorizonFilter] = useState<InvestmentHorizon | 'ALL'>('ALL');
  const [riskFilter, setRiskFilter] = useState<OpportunityRiskLevel | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<OpportunityStatus | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [statusModalTarget, setStatusModalTarget] = useState<OpportunityRecord | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [assistantTarget, setAssistantTarget] = useState<OpportunityRecord | null>(null);
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<OpportunityRecord | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // WhatsApp states
  const [waSaving, setWaSaving] = useState(false);
  const [waTesting, setWaTesting] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);
  const [waNotice, setWaNotice] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchOpportunityDeskWorkspaceApi(dataMode);
      setWorkspace(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Opportunity Desk.');
    } finally {
      setLoading(false);
    }
  }, [dataMode]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleRunDiscovery = async () => {
    setDiscovering(true);
    setError(null);
    setNotice(null);
    try {
      const data = await runOpportunityDiscoveryApi(dataMode);
      setWorkspace(data);
      setNotice(
        'Discovery completed. New candidates remain unpublished (NEW) until you approve them.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opportunity discovery failed.');
    } finally {
      setDiscovering(false);
    }
  };

  const handleSaveConfigAndDiscover = async (config: OpportunityDiscoveryConfig) => {
    setDiscovering(true);
    setError(null);
    setNotice(null);
    try {
      const data = await updateOpportunityDeskSettingsApi(dataMode, config);
      setWorkspace(data);
      setNotice('Filters saved and discovery re-run. Published history was preserved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update discovery settings.');
    } finally {
      setDiscovering(false);
    }
  };

  const handleTransitionStatus = async (payload: TransitionOpportunityPayload) => {
    if (!statusModalTarget) return;
    setStatusSaving(true);
    setStatusError(null);
    try {
      const data = await transitionOpportunityStatusApi(dataMode, statusModalTarget.id, payload);
      setWorkspace(data);
      setStatusModalTarget(null);
      setNotice(`Updated status for ${statusModalTarget.companyName} to ${STATUS_LABELS[payload.toStatus]}.`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to transition status.');
    } finally {
      setStatusSaving(false);
    }
  };

  const handleSaveResearch = async (payload: UpdateOpportunityResearchPayload) => {
    if (!editTarget) return;
    setEditSaving(true);
    setEditError(null);
    try {
      const data = await updateOpportunityResearchApi(dataMode, editTarget.id, payload);
      setWorkspace(data);
      setEditTarget(null);
      setNotice(`Saved thesis updates for ${editTarget.companyName}.`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save thesis updates.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDiscardDraft = async (rec: OpportunityRecord) => {
    setError(null);
    try {
      const data = await deleteUnpublishedOpportunityApi(dataMode, rec.id);
      setWorkspace(data);
      setNotice(`Discarded unpublished draft for ${rec.companyName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to discard draft.');
    }
  };

  const handleAskAssistant = async (question: string) => {
    if (!assistantTarget) return;
    setAssistantLoading(true);
    setAssistantError(null);
    try {
      const brief = await askOpportunityAssistantApi(dataMode, assistantTarget.id, question);
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              opportunities: prev.opportunities.map((o) =>
                o.id === assistantTarget.id ? { ...o, aiBrief: brief } : o,
              ),
              highlightedOpportunities: prev.highlightedOpportunities.map((o) =>
                o.id === assistantTarget.id ? { ...o, aiBrief: brief } : o,
              ),
            }
          : prev,
      );
      setAssistantTarget((prev) => (prev ? { ...prev, aiBrief: brief } : null));
      return brief;
    } catch (err) {
      setAssistantError(err instanceof Error ? err.message : 'AI Research Assistant failed.');
    } finally {
      setAssistantLoading(false);
    }
  };

  const handleSaveWhatsAppConsent = async (payload: UpdateWhatsAppConsentPayload) => {
    setWaSaving(true);
    setWaError(null);
    setWaNotice(null);
    try {
      const wa = await updateWhatsAppConsentApi(dataMode, payload);
      setWorkspace((prev) => (prev ? { ...prev, whatsapp: wa } : prev));
      setWaNotice('Explicit WhatsApp opt-in consent recorded.');
    } catch (err) {
      setWaError(err instanceof Error ? err.message : 'Unable to save WhatsApp consent.');
    } finally {
      setWaSaving(false);
    }
  };

  const handleUnsubscribeWhatsApp = async () => {
    setWaSaving(true);
    setWaError(null);
    setWaNotice(null);
    try {
      const wa = await unsubscribeWhatsAppApi(dataMode);
      setWorkspace((prev) => (prev ? { ...prev, whatsapp: wa } : prev));
      setWaNotice('WhatsApp alerts unsubscribed immediately.');
    } catch (err) {
      setWaError(err instanceof Error ? err.message : 'Unable to unsubscribe WhatsApp alerts.');
    } finally {
      setWaSaving(false);
    }
  };

  const handleSendWhatsAppTest = async (category: WhatsAppNotificationCategory) => {
    setWaTesting(true);
    setWaError(null);
    setWaNotice(null);
    try {
      const { log, state } = await sendWhatsAppTestAlertApi(dataMode, { category });
      setWorkspace((prev) => (prev ? { ...prev, whatsapp: state } : prev));
      setWaNotice(`Delivery gate result: ${log.status} — ${log.errorMessage ?? 'Sent via Meta Cloud API.'}`);
    } catch (err) {
      setWaError(err instanceof Error ? err.message : 'WhatsApp delivery test failed.');
    } finally {
      setWaTesting(false);
    }
  };

  const filteredOpportunities = useMemo(() => {
    const items = workspace?.opportunities ?? [];
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (horizonFilter !== 'ALL' && item.horizon !== horizonFilter) return false;
      if (riskFilter !== 'ALL' && item.riskLevel !== riskFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.companyName} ${item.nseSymbol ?? ''} ${item.bseScripCode ?? ''} ${item.sector} ${item.industry}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [workspace?.opportunities, categoryFilter, horizonFilter, riskFilter, statusFilter, searchQuery]);

  const approvalQueue = useMemo(
    () => (workspace?.opportunities ?? []).filter((o) => o.status === 'NEW' || o.status === 'UNDER_REVIEW'),
    [workspace?.opportunities],
  );

  const historyLedger = useMemo(
    () => (workspace?.opportunities ?? []).filter((o) => o.isPublished || o.status !== 'NEW'),
    [workspace?.opportunities],
  );

  const activeCategoryMeta =
    categoryFilter !== 'ALL' ? getCategoryMeta(categoryFilter) : null;

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-lg font-semibold tracking-tight text-slate-100">
            Opportunity Desk
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Deterministic Indian equity discovery across 7 horizons · Candidates stay unpublished
            until you approve them.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            size="sm"
            ariaLabel="Data mode"
            value={dataMode}
            onChange={onDataModeChange}
            options={[
              { value: 'live', label: 'Live Feed' },
              { value: 'demo', label: 'DEMO Sample' },
            ]}
          />

          <button
            type="button"
            disabled={discovering || loading}
            onClick={() => void handleRunDiscovery()}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${discovering ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{discovering ? 'Scanning...' : 'Run Discovery'}</span>
          </button>
        </div>
      </div>

      {/* Honest Data Provenance & Persistence Banners */}
      {workspace ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#0D121B] px-3.5 py-2 text-xs text-slate-300">
            <span>{workspace.dataProvenanceNotice}</span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {workspace.lastDiscoveryRunAt
                ? `Last scan: ${new Date(workspace.lastDiscoveryRunAt).toLocaleString('en-IN')}`
                : 'Not scanned yet'}
            </span>
          </div>
          {workspace.databaseNotice ? (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/25 bg-amber-500/5 px-3.5 py-2 text-xs text-amber-200/90">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
              <span>{workspace.databaseNotice}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-md border border-blue-500/30 bg-blue-500/10 px-3.5 py-2.5 text-xs text-blue-200">
          {notice}
        </div>
      ) : null}

      {/* Primary Navigation Tabs */}
      <SegmentedControl<DeskTab>
        ariaLabel="Opportunity Desk views"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { value: 'opportunities', label: `Opportunities (${workspace?.opportunities.length ?? 0})` },
          { value: 'approvals', label: `Approval & History (${approvalQueue.length} pending)` },
          { value: 'performance', label: `Performance (${workspace?.performanceSummary.publishedCount ?? 0})` },
          { value: 'whatsapp-settings', label: 'WhatsApp & Settings' },
        ]}
      />

      {loading && !workspace ? (
        <Surface className="p-10 text-center text-xs text-slate-400">
          Running deterministic opportunity checks across stored NSE/BSE data...
        </Surface>
      ) : !workspace ? (
        <Surface>
          <EmptyState
            icon={<Compass className="h-5 w-5" aria-hidden="true" />}
            title="Opportunity Desk unavailable"
            description="Could not load workspace data. Verify your connection or switch to DEMO Sample mode to inspect the workflow."
          />
        </Surface>
      ) : activeTab === 'opportunities' ? (
        <div className="space-y-5">
          {/* Beginner-Friendly Top Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Surface className="p-4">
              <div className="text-[11px] text-slate-400">Discovered Candidates</div>
              <div className="mt-1 font-mono text-xl font-semibold text-slate-100 tabular-nums">
                {workspace.opportunities.length}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Across {OPPORTUNITY_CATEGORIES.length} horizon categories
              </div>
            </Surface>
            <Surface className="p-4">
              <div className="text-[11px] text-slate-400">Awaiting Owner Approval</div>
              <div className="mt-1 font-mono text-xl font-semibold text-blue-300 tabular-nums">
                {workspace.statusCounts.NEW}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Unpublished until reviewed
              </div>
            </Surface>
            <Surface className="p-4">
              <div className="text-[11px] text-slate-400">Active Published</div>
              <div className="mt-1 font-mono text-xl font-semibold text-emerald-400 tabular-nums">
                {workspace.statusCounts.ACTIVE}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Entry prices locked permanently
              </div>
            </Surface>
            <Surface className="p-4">
              <div className="text-[11px] text-slate-400">Under Review / Broken</div>
              <div className="mt-1 font-mono text-xl font-semibold text-amber-300 tabular-nums">
                {workspace.statusCounts.UNDER_REVIEW + workspace.statusCounts.THESIS_BROKEN}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {workspace.statusCounts.DOWNGRADED} downgraded · {workspace.statusCounts.EXITED} exited
              </div>
            </Surface>
          </div>

          {/* Strongest Qualifying Highlights */}
          {workspace.highlightedOpportunities.length > 0 && categoryFilter === 'ALL' && !searchQuery ? (
            <div className="space-y-2.5">
              <SectionHeader
                title="Strongest Qualifying Opportunities"
                description="Top deterministically ranked ideas with risks and data gaps preserved visibly. Nothing is auto-published or guaranteed."
              />
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {workspace.highlightedOpportunities.slice(0, 2).map((opp) => (
                  <OpportunityResearchCard
                    key={`hl-${opp.id}`}
                    opportunity={opp}
                    compact
                    onOpenStatusModal={(item) => {
                      setStatusError(null);
                      setStatusModalTarget(item);
                    }}
                    onOpenAssistant={(item) => {
                      setAssistantError(null);
                      setAssistantTarget(item);
                    }}
                    onEditResearch={(item) => {
                      setEditError(null);
                      setEditTarget(item);
                    }}
                    onDiscardDraft={(item) => void handleDiscardDraft(item)}
                    onJumpToModule={(item, target) => onOpenStockModule(toScreenerStub(item), target)}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {/* Category Filter Bar */}
          <Surface className="p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by opportunity category">
              <button
                type="button"
                onClick={() => setCategoryFilter('ALL')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  categoryFilter === 'ALL'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                }`}
              >
                All ({workspace.opportunities.length})
              </button>
              {OPPORTUNITY_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    categoryFilter === cat.id
                      ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30'
                      : 'text-slate-400 border border-transparent hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  {cat.shortLabel} ({workspace.categoryCounts[cat.id] ?? 0})
                </button>
              ))}
            </div>

            {activeCategoryMeta ? (
              <div className="rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-300">
                <span className="font-medium text-slate-100">{activeCategoryMeta.label}:</span>{' '}
                {activeCategoryMeta.summary}{' '}
                <span className="text-slate-400">{activeCategoryMeta.beginnerNote}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search company, symbol, sector..."
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F14] pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter by investment horizon"
                value={horizonFilter}
                onChange={(e) => setHorizonFilter(e.target.value as InvestmentHorizon | 'ALL')}
                className="rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="ALL">All Horizons</option>
                {(Object.keys(HORIZON_LABELS) as InvestmentHorizon[]).map((h) => (
                  <option key={h} value={h}>
                    {HORIZON_LABELS[h]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by risk level"
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value as OpportunityRiskLevel | 'ALL')}
                className="rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="ALL">All Risk Levels</option>
                {(Object.keys(RISK_LABELS) as OpportunityRiskLevel[]).map((r) => (
                  <option key={r} value={r}>
                    {RISK_LABELS[r]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as OpportunityStatus | 'ALL')}
                className="rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="ALL">All Statuses</option>
                {(Object.keys(STATUS_LABELS) as OpportunityStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          </Surface>

          {/* Filtered Opportunity Cards */}
          {filteredOpportunities.length === 0 ? (
            <Surface>
              <EmptyState
                icon={<Compass className="h-5 w-5" aria-hidden="true" />}
                title="No matching opportunities"
                description={
                  workspace.opportunities.length === 0
                    ? dataMode === 'live'
                      ? 'Live feed currently has no companies passing verified data thresholds. Run Discovery or switch to DEMO Sample mode to explore the Opportunity Desk.'
                      : 'Run Discovery to scan candidates across all 7 categories.'
                    : 'Clear or adjust one or more category, horizon, risk, or status filters.'
                }
              />
            </Surface>
          ) : (
            <div className="space-y-3">
              {filteredOpportunities.map((opp) => (
                <OpportunityResearchCard
                  key={opp.id}
                  opportunity={opp}
                  onOpenStatusModal={(item) => {
                    setStatusError(null);
                    setStatusModalTarget(item);
                  }}
                  onOpenAssistant={(item) => {
                    setAssistantError(null);
                    setAssistantTarget(item);
                  }}
                  onEditResearch={(item) => {
                    setEditError(null);
                    setEditTarget(item);
                  }}
                  onDiscardDraft={(item) => void handleDiscardDraft(item)}
                  onJumpToModule={(item, target) => onOpenStockModule(toScreenerStub(item), target)}
                />
              ))}
            </div>
          )}

          {/* Latest Updates & Upcoming Events */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
            <Surface className="p-4 space-y-3">
              <div className="text-sm font-semibold text-slate-100">Latest Research & Filing Updates</div>
              {workspace.latestUpdates.length === 0 ? (
                <p className="text-xs text-slate-500">No recent verified announcements loaded.</p>
              ) : (
                <ul className="divide-y divide-slate-800/70">
                  {workspace.latestUpdates.slice(0, 6).map((ev) => (
                    <li key={ev.id} className="py-2 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2 text-slate-400">
                        <span className="font-mono text-slate-300">{ev.tickerLabel}</span>
                        <span className="font-mono text-[11px] tabular-nums">{ev.publishedDate}</span>
                      </div>
                      <div className="text-slate-200 leading-snug">{ev.headline}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Surface>

            <Surface className="p-4 space-y-3">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <span>Upcoming Monitoring Events</span>
              </div>
              {workspace.upcomingEvents.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No upcoming AGM, board meeting, or earnings dates recorded in the current feed.
                </p>
              ) : (
                <ul className="divide-y divide-slate-800/70">
                  {workspace.upcomingEvents.slice(0, 6).map((ev) => (
                    <li key={ev.id} className="py-2 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2 text-slate-400">
                        <span className="font-mono text-slate-300">{ev.tickerLabel}</span>
                        <span className="font-mono text-[11px] tabular-nums">{ev.publishedDate}</span>
                      </div>
                      <div className="text-slate-200 leading-snug">{ev.headline}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Surface>
          </div>
        </div>
      ) : activeTab === 'approvals' ? (
        <div className="space-y-5">
          <SectionHeader
            title="Owner Approval Queue"
            description="Newly discovered candidates remain unpublished until you explicitly review evidence, risks, and entry price. Unsuccessful or broken ideas are archived here forever."
          />

          {approvalQueue.length === 0 ? (
            <Surface>
              <EmptyState
                title="No candidates awaiting approval"
                description="Run Discovery from the Opportunities tab to screen for new candidates."
              />
            </Surface>
          ) : (
            <div className="space-y-3">
              {approvalQueue.map((opp) => (
                <OpportunityResearchCard
                  key={`q-${opp.id}`}
                  opportunity={opp}
                  compact
                  onOpenStatusModal={(item) => {
                    setStatusError(null);
                    setStatusModalTarget(item);
                  }}
                  onOpenAssistant={(item) => {
                    setAssistantError(null);
                    setAssistantTarget(item);
                  }}
                  onEditResearch={(item) => {
                    setEditError(null);
                    setEditTarget(item);
                  }}
                  onDiscardDraft={(item) => void handleDiscardDraft(item)}
                  onJumpToModule={(item, target) => onOpenStockModule(toScreenerStub(item), target)}
                />
              ))}
            </div>
          )}

          <div className="space-y-3 pt-2">
            <SectionHeader
              title="Reviewed & Historical Decision Ledger"
              description="Preserves approved, downgraded, exited, and thesis-broken ideas alongside their original rationales."
            />
            <Surface>
              {historyLedger.length === 0 ? (
                <EmptyState
                  title="No reviewed decisions recorded yet"
                  description="Approved, downgraded, exited, or thesis-broken ideas will appear here permanently."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#0D121B] text-slate-400">
                        <th className="py-2.5 px-4 font-medium">Company</th>
                        <th className="py-2.5 px-3 font-medium">Category</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 font-medium">Published</th>
                        <th className="py-2.5 px-3 font-medium">Original Rationale</th>
                        <th className="py-2.5 px-4 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {historyLedger.map((rec) => (
                        <tr key={`h-${rec.id}`}>
                          <td className="py-2.5 px-4 font-medium text-slate-100">{rec.companyName}</td>
                          <td className="py-2.5 px-3 text-slate-400">
                            {getCategoryMeta(rec.category).shortLabel}
                          </td>
                          <td className="py-2.5 px-3 text-slate-200">{STATUS_LABELS[rec.status]}</td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400 tabular-nums">
                            {rec.originalPublishedAt
                              ? new Date(rec.originalPublishedAt).toLocaleDateString('en-IN')
                              : 'Unpublished'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-400 max-w-md truncate">
                            {rec.originalResearchRationale ?? rec.statusHistory[0]?.rationale ?? '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setStatusError(null);
                                setStatusModalTarget(rec);
                              }}
                              className="text-xs font-medium text-blue-300 hover:text-blue-200"
                            >
                              Timeline
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Surface>
          </div>
        </div>
      ) : activeTab === 'performance' ? (
        <PerformanceTrackerPanel
          opportunities={workspace.opportunities}
          summary={workspace.performanceSummary}
          onOpenStatusModal={(item) => {
            setStatusError(null);
            setStatusModalTarget(item);
          }}
        />
      ) : (
        <div className="space-y-6">
          <WhatsAppAlertsPanel
            state={workspace.whatsapp}
            saving={waSaving}
            testing={waTesting}
            error={waError}
            notice={waNotice}
            onSaveConsent={handleSaveWhatsAppConsent}
            onUnsubscribe={handleUnsubscribeWhatsApp}
            onSendTest={handleSendWhatsAppTest}
          />
          <DiscoveryConfigPanel
            config={workspace.config}
            saving={discovering}
            onSaveAndRun={handleSaveConfigAndDiscover}
          />
        </div>
      )}

      {/* Modals */}
      {statusModalTarget && workspace ? (
        <OpportunityStatusModal
          opportunity={statusModalTarget}
          benchmarkSymbol={workspace.config.benchmarkSymbol}
          submitting={statusSaving}
          error={statusError}
          onClose={() => setStatusModalTarget(null)}
          onSubmit={handleTransitionStatus}
        />
      ) : null}

      {assistantTarget && workspace ? (
        <OpportunityAssistantPanel
          opportunity={assistantTarget}
          geminiConfigured={workspace.geminiConfigured}
          loading={assistantLoading}
          error={assistantError}
          onClose={() => setAssistantTarget(null)}
          onAsk={handleAskAssistant}
        />
      ) : null}

      {editTarget ? (
        <OpportunityResearchEditModal
          opportunity={editTarget}
          submitting={editSaving}
          error={editError}
          onClose={() => setEditTarget(null)}
          onSave={handleSaveResearch}
        />
      ) : null}
    </div>
  );
}
