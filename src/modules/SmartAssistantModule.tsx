import {
  AlertTriangle,
  ArrowUpRight,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AiComparisonPanel } from '../components/smartAssistant/AiComparisonPanel';
import { DigestPanel } from '../components/smartAssistant/DigestPanel';
import { NotificationControlsPanel } from '../components/smartAssistant/NotificationControlsPanel';
import { OnboardingWizard } from '../components/smartAssistant/OnboardingWizard';
import { RiskRadarPanel } from '../components/smartAssistant/RiskRadarPanel';
import { SmartWatchlistPanel } from '../components/smartAssistant/SmartWatchlistPanel';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl, type SegmentedOption } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import {
  compareAssistantStocks,
  deleteSmartWatchlistRule,
  explainAssistantResearch,
  fetchSmartAssistantWorkspace,
  generateSmartAssistantDigest,
  queueAssistantWhatsAppPreview,
  saveSmartAssistantProfile,
  saveSmartWatchlistRule,
} from '../services/api';
import type { DashboardDataMode } from '../types/market';
import type { ScreenerStockRow } from '../types/screener';
import type {
  SaveSmartAssistantProfilePayload,
  SmartAssistantWorkspaceResponse,
  UpsertSmartWatchlistPayload,
  WhatsAppDigestMode,
} from '../types/smartAssistant';
import type { StockTargetModule } from '../utils/commandPalette';

type AssistantTab = 'overview' | 'digests' | 'watchlists' | 'risk-radar' | 'compare-alerts';

const TAB_OPTIONS: ReadonlyArray<SegmentedOption<AssistantTab>> = [
  { value: 'overview', label: 'Overview' },
  { value: 'digests', label: 'Digests' },
  { value: 'watchlists', label: 'Watchlists' },
  { value: 'risk-radar', label: 'Risk Radar' },
  { value: 'compare-alerts', label: 'Compare & Alerts' },
];

interface SmartAssistantModuleProps {
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  onOpenStockModule: (stock: ScreenerStockRow, targetModule: StockTargetModule) => void;
}

function toStubStock(
  companyId: string,
  companyName: string,
  tickerLabel: string,
  sector: string,
  exchange: 'NSE' | 'BSE',
  priceInr: number | null,
  priceDataTier: ScreenerStockRow['priceDataTier'],
): ScreenerStockRow {
  return {
    id: companyId,
    isin: tickerLabel,
    nseSymbol: exchange === 'NSE' ? tickerLabel : null,
    bseScripCode: exchange === 'BSE' ? tickerLabel : null,
    primaryExchange: exchange,
    companyName,
    sector,
    industry: sector,
    marketCapCategory: null,
    lastPriceInr: priceInr,
    marketCapCr: null,
    peRatio: null,
    pbRatio: null,
    roePct: null,
    rocePct: null,
    debtToEquity: null,
    revenueGrowthPct: null,
    profitGrowthPct: null,
    priceDataTier,
    marketDataSource: null,
    marketDataUpdatedAt: null,
    fundamentalDataTier: 'UNAVAILABLE',
    fiscalYear: null,
    accountingBasis: null,
    fundamentalSource: null,
    fundamentalUpdatedAt: null,
    isDemo: false,
  };
}

export function SmartAssistantModule({
  dataMode,
  onDataModeChange,
  onOpenStockModule,
}: SmartAssistantModuleProps) {
  const [activeTab, setActiveTab] = useState<AssistantTab>('overview');
  const [workspace, setWorkspace] = useState<SmartAssistantWorkspaceResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [skippedOnboarding, setSkippedOnboarding] = useState<boolean>(false);

  const loadWorkspace = useCallback(async (mode: DashboardDataMode) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSmartAssistantWorkspace(mode);
      setWorkspace(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Smart Assistant.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace(dataMode);
  }, [dataMode, loadWorkspace]);

  const handleSaveProfile = async (payload: SaveSmartAssistantProfilePayload) => {
    setBusy(true);
    try {
      await saveSmartAssistantProfile(dataMode, payload);
      setShowOnboarding(false);
      await loadWorkspace(dataMode);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveWatchlist = async (payload: UpsertSmartWatchlistPayload) => {
    setBusy(true);
    try {
      await saveSmartWatchlistRule(dataMode, payload);
      await loadWorkspace(dataMode);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteWatchlist = async (itemId: string) => {
    setBusy(true);
    try {
      await deleteSmartWatchlistRule(dataMode, itemId);
      await loadWorkspace(dataMode);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateDigest = async (cadence: 'DAILY' | 'WEEKLY') => {
    setBusy(true);
    try {
      await generateSmartAssistantDigest(dataMode, cadence);
      await loadWorkspace(dataMode);
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewDispatch = async (digestMode: WhatsAppDigestMode, entityKey?: string) => {
    setBusy(true);
    try {
      const res = await queueAssistantWhatsAppPreview(dataMode, {
        digestMode,
        entityKey,
      });
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              dispatchLogs: res.dispatchLogs,
              sentTodayCount: res.dispatchLogs.filter(
                (l) =>
                  l.attemptedAt.slice(0, 10) === new Date().toISOString().slice(0, 10) &&
                  (l.status === 'SENT' || l.status === 'UNCONFIGURED'),
              ).length,
            }
          : prev,
      );
      return res.log;
    } finally {
      setBusy(false);
    }
  };

  const handleInspectByCompanyId = (companyId: string) => {
    const match = workspace?.companyOptions.find((c) => c.companyId === companyId);
    if (!match) return;
    onOpenStockModule(
      toStubStock(
        match.companyId,
        match.companyName,
        match.tickerLabel,
        match.sector,
        match.exchange,
        match.lastPriceInr,
        match.priceDataTier,
      ),
      'company-research',
    );
  };

  const shouldDisplayOnboarding =
    workspace !== null &&
    (showOnboarding || (!workspace.profile.onboardingCompleted && !skippedOnboarding));

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <Surface className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-blue-400 shrink-0" />
              <span>SMART INVESTMENT ASSISTANT</span>
              <span className="text-slate-600">·</span>
              <span className="uppercase">{dataMode === 'demo' ? 'DEMO PREVIEW' : 'LIVE MODE'}</span>
              {workspace ? (
                <>
                  <span className="text-slate-600">·</span>
                  <span>
                    {workspace.profile.riskTolerance} · {workspace.profile.investmentHorizon.replace(/_/g, ' ')}
                  </span>
                </>
              ) : null}
            </div>
            <h1 className="mt-1 font-display text-xl font-semibold tracking-tight text-slate-100">
              Personalized Equity Research Hub
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl<DashboardDataMode>
              ariaLabel="Smart Assistant data mode"
              size="sm"
              value={dataMode}
              onChange={onDataModeChange}
              options={[
                { value: 'live', label: 'Live' },
                { value: 'demo', label: 'DEMO' },
              ]}
            />
            <button
              type="button"
              onClick={() => setShowOnboarding((prev) => !prev)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Preferences
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadWorkspace(dataMode)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Compliance & Provenance Line */}
        <div className="mt-3 flex flex-wrap items-start gap-2 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
          <p className="leading-relaxed">
            Analytical research workspace only — not SEBI-regulated personalised investment advice.
            Stock-specific ideas remain unpublished until explicitly approved by the workspace owner.
            {workspace?.databaseNotice ? ` ${workspace.databaseNotice}` : ''}
          </p>
        </div>
      </Surface>

      {error ? (
        <Surface className="p-4 border-rose-500/40 text-sm text-rose-300">
          {error}
        </Surface>
      ) : null}

      {loading && !workspace ? (
        <Surface className="p-8 text-center text-sm text-slate-400">
          Loading personalized research hub...
        </Surface>
      ) : null}

      {shouldDisplayOnboarding && workspace ? (
        <OnboardingWizard
          profile={workspace.profile}
          availableSectors={workspace.availableSectors}
          saving={busy}
          onSave={handleSaveProfile}
          onDismiss={
            workspace.profile.onboardingCompleted
              ? () => setShowOnboarding(false)
              : () => setSkippedOnboarding(true)
          }
        />
      ) : null}

      {workspace ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <SegmentedControl<AssistantTab>
              ariaLabel="Smart Investment Assistant sections"
              value={activeTab}
              onChange={setActiveTab}
              options={TAB_OPTIONS}
            />
          </div>

          {activeTab === 'overview' ? (
            <div className="space-y-4">
              {/* Daily Market Briefing */}
              <Surface className="p-4 sm:p-5">
                <SectionHeader
                  title="Daily Market Briefing"
                  description={workspace.dailyMarketBriefing.headline}
                  action={
                    <span className="font-mono text-xs text-slate-400">
                      As of {workspace.dailyMarketBriefing.asOfDate} · Verified Facts
                    </span>
                  }
                />
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-slate-800/80 pt-4">
                  <div>
                    <div className="text-xs text-slate-400">Tracked Equities</div>
                    <div className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-slate-100">
                      {workspace.dailyMarketBriefing.trackedCompaniesCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Risk Radar Warnings</div>
                    <div className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-amber-300">
                      {workspace.dailyMarketBriefing.activeRiskAlertsCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Pending Owner Approval</div>
                    <div className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-slate-100">
                      {workspace.dailyMarketBriefing.pendingApprovalCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Unavailable Prices</div>
                    <div className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-slate-300">
                      {workspace.dailyMarketBriefing.staleOrUnavailablePriceCount}
                    </div>
                  </div>
                </div>
                {workspace.dailyMarketBriefing.missingDataCaveats.length > 0 ? (
                  <p className="mt-3 text-xs text-slate-400">
                    Missing Data Notes: {workspace.dailyMarketBriefing.missingDataCaveats.join(' · ')}
                  </p>
                ) : null}
              </Surface>

              {/* Top 5 Research Opportunities */}
              <Surface className="overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-800/80">
                  <SectionHeader
                    title="Top 5 Research Opportunities"
                    description="Ranked for your horizon, risk tolerance, and preferred sectors. Unpublished drafts stay clearly marked until owner approval."
                  />
                </div>
                {workspace.topOpportunities.length === 0 ? (
                  <EmptyState
                    title="No opportunities available yet"
                    description="Run discovery in Opportunity Desk or switch to DEMO preview to inspect ranked research cards."
                  />
                ) : (
                  <div className="divide-y divide-slate-800/80">
                    {workspace.topOpportunities.map((item) => (
                      <div
                        key={item.opportunityId}
                        className="flex flex-col gap-2.5 p-4 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-800/25 transition-colors"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                            <span className="font-mono font-semibold text-slate-100">
                              {item.tickerLabel}
                            </span>
                            <span className="text-slate-300">{item.companyName}</span>
                            <span className="text-slate-600">·</span>
                            <span className="text-xs text-slate-400">{item.sector}</span>
                            <span className="text-slate-600">·</span>
                            <span className="font-mono text-[11px] text-amber-300">
                              {item.approvalRequired ? 'Pending Approval' : 'Published'}
                            </span>
                          </div>
                          <p className="text-xs font-mono tabular-nums text-slate-400">
                            Fit {item.personalFitScore.toFixed(0)}/100 · Composite{' '}
                            {item.compositeScore !== null
                              ? `${item.compositeScore.toFixed(1)}/100`
                              : 'Unavailable'}{' '}
                            · Price{' '}
                            {item.lastPriceInr !== null
                              ? `₹${item.lastPriceInr.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
                              : 'Unavailable'}{' '}
                            · Est. MoS{' '}
                            {item.marginOfSafetyPct !== null
                              ? `${item.marginOfSafetyPct.toFixed(1)}%`
                              : 'Unavailable'}
                          </p>
                          <p className="text-xs text-slate-300">{item.fitReasons.join(' · ')}</p>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onOpenStockModule(
                              toStubStock(
                                item.companyId,
                                item.companyName,
                                item.tickerLabel,
                                item.sector,
                                item.exchange,
                                item.lastPriceInr,
                                item.priceDataTier,
                              ),
                              'opportunity-desk',
                            )
                          }
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 self-start sm:self-center rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                        >
                          Open
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </Surface>

              {/* Valuation Candidates + Portfolio Developments + Risk Warnings */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Surface className="p-4 sm:p-5">
                  <SectionHeader
                    title="Attractive Valuation Candidates"
                    description="Model-based margin-of-safety estimates (never guarantees)."
                  />
                  {workspace.valuationCandidates.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-400">
                      No intrinsic value estimates with verified prices are available yet.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-slate-800/70">
                      {workspace.valuationCandidates.map((cand) => (
                        <li key={cand.companyId} className="py-2.5 text-xs sm:text-sm">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-mono font-semibold text-slate-100">
                              {cand.tickerLabel}{' '}
                              <span className="font-sans font-normal text-slate-400">
                                {cand.companyName}
                              </span>
                            </span>
                            <span className="font-mono tabular-nums text-emerald-300 shrink-0">
                              {cand.marginOfSafetyPct !== null
                                ? `${cand.marginOfSafetyPct.toFixed(1)}% MoS`
                                : 'Unavailable'}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-400">
                            Price{' '}
                            {cand.currentPriceInr !== null
                              ? `₹${cand.currentPriceInr.toFixed(0)}`
                              : 'Unavailable'}{' '}
                            · Est. Base Value{' '}
                            {cand.intrinsicValueBaseInr !== null
                              ? `₹${cand.intrinsicValueBaseInr.toFixed(0)}`
                              : 'Unavailable'}{' '}
                            · Estimate
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Surface>

                <Surface className="p-4 sm:p-5">
                  <SectionHeader
                    title="Important Portfolio Developments & Risks"
                    description="Recent holding performance, material filings, and Risk Radar warnings."
                  />
                  {workspace.portfolioDevelopments.length === 0 &&
                  workspace.riskRadarAlerts.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-400">
                      No active holding developments or risk warnings in this mode.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-slate-800/70">
                      {workspace.portfolioDevelopments.slice(0, 4).map((dev) => (
                        <li key={dev.id} className="py-2.5 text-xs sm:text-sm">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-medium text-slate-100">
                              <span className="font-mono">{dev.tickerLabel}</span> · {dev.headline}
                            </span>
                            <span className="font-mono text-[11px] text-emerald-300">
                              Verified Fact
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-400">{dev.detail}</p>
                        </li>
                      ))}
                      {workspace.riskRadarAlerts.slice(0, 2).map((alert) => (
                        <li key={`ov-${alert.id}`} className="py-2.5 text-xs sm:text-sm">
                          <div className="flex items-center gap-1.5 text-amber-300 font-medium">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {alert.tickerLabel} · {alert.signalLabel} ({alert.severity})
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-400">{alert.explanation}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Surface>
              </div>
            </div>
          ) : null}

          {activeTab === 'digests' ? (
            <DigestPanel
              digests={workspace.digests}
              generating={busy}
              onGenerate={handleGenerateDigest}
            />
          ) : null}

          {activeTab === 'watchlists' ? (
            <SmartWatchlistPanel
              items={workspace.watchlistItems}
              companyOptions={workspace.companyOptions}
              busy={busy}
              onSaveRule={handleSaveWatchlist}
              onDeleteRule={handleDeleteWatchlist}
            />
          ) : null}

          {activeTab === 'risk-radar' ? (
            <RiskRadarPanel
              alerts={workspace.riskRadarAlerts}
              summary={workspace.riskRadarSummary}
              onInspectCompany={handleInspectByCompanyId}
            />
          ) : null}

          {activeTab === 'compare-alerts' ? (
            <div className="space-y-6">
              <AiComparisonPanel
                companyOptions={workspace.companyOptions}
                geminiConfigured={workspace.geminiConfigured}
                onCompare={(companyIds, focusQuestion) =>
                  compareAssistantStocks(dataMode, { companyIds, focusQuestion })
                }
                onExplain={(question, companyId) =>
                  explainAssistantResearch(dataMode, { question, companyId })
                }
              />

              <NotificationControlsPanel
                profile={workspace.profile}
                platformStatus={workspace.whatsappPlatformStatus}
                whatsappOptedIn={workspace.whatsappOptedIn}
                whatsappRecipientMasked={workspace.whatsappRecipientMasked}
                dispatchLogs={workspace.dispatchLogs}
                sentTodayCount={workspace.sentTodayCount}
                busy={busy}
                onSaveProfile={handleSaveProfile}
                onPreviewDispatch={handlePreviewDispatch}
              />
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
