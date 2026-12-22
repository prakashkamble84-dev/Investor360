import {
  AlertTriangle,
  Calculator,
  Database,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  fetchDataHealthDashboard,
  runMarketDataRecalculation,
  runMarketDataSync,
} from '../services/api';
import type {
  DataHealthDashboardResponse,
  EngineSyncResult,
  MarketDataDomain,
  ProviderConnectivityStatus,
  RecalculationCascadeSummary,
} from '../types/marketDataEngine';
import type { DataFreshnessStatus } from '../utils/ingestionEngine';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl, type SegmentedOption } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';

type DataHealthTab = 'overview' | 'providers' | 'quality' | 'usage';

const TAB_OPTIONS: ReadonlyArray<SegmentedOption<DataHealthTab>> = [
  { value: 'overview', label: 'Overview & Coverage' },
  { value: 'providers', label: 'Providers & Credentials' },
  { value: 'quality', label: 'Failures & Validation' },
  { value: 'usage', label: 'API Usage & Costs' },
];

const FRESHNESS_COLOR: Record<DataFreshnessStatus, string> = {
  FRESH: 'text-emerald-300',
  DELAYED: 'text-sky-300',
  STALE: 'text-amber-300',
  FAILED: 'text-rose-400',
  UNAVAILABLE: 'text-slate-400',
  UNCONFIGURED: 'text-amber-300',
};

const CONNECTIVITY_COLOR: Record<ProviderConnectivityStatus, string> = {
  CONNECTED: 'text-emerald-300',
  CONFIGURED: 'text-sky-300',
  DEGRADED: 'text-amber-300',
  ERROR: 'text-rose-400',
  UNCONFIGURED: 'text-amber-300',
};

export function DataHealthModule() {
  const [activeTab, setActiveTab] = useState<DataHealthTab>('overview');
  const [dashboard, setDashboard] = useState<DataHealthDashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<EngineSyncResult | null>(null);
  const [recalcResult, setRecalcResult] = useState<RecalculationCascadeSummary | null>(null);
  const [syncDomain, setSyncDomain] = useState<MarketDataDomain | 'ALL'>('ALL');
  const [backfillYears, setBackfillYears] = useState<number>(10);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDataHealthDashboard();
      setDashboard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Data Health dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleSync = async () => {
    setBusy(true);
    setSyncResult(null);
    setError(null);
    try {
      const res = await runMarketDataSync({
        domain: syncDomain,
        backfillYears,
        incrementalOnly: backfillYears < 10,
      });
      setSyncResult(res);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecalculate = async () => {
    setBusy(true);
    setRecalcResult(null);
    setError(null);
    try {
      const res = await runMarketDataRecalculation();
      setRecalcResult(res);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recalculation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Surface className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-400">
              <Database className="h-3.5 w-3.5 text-blue-400 shrink-0" />
              <span>Admin Data Health</span>
              <span className="text-slate-600">·</span>
              <span className={dashboard?.engineStatus === 'OPERATIONAL' ? 'text-emerald-300' : 'text-amber-300'}>
                {dashboard?.engineStatus ?? 'LOADING'}
              </span>
              <span className="text-slate-600">·</span>
              <span>Target history: 10 years</span>
            </div>
            <h1 className="mt-1 font-display text-xl font-semibold tracking-tight text-slate-100">
              Automated Market Data Engine
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={syncDomain}
              onChange={(e) => setSyncDomain(e.target.value as MarketDataDomain | 'ALL')}
              aria-label="Sync domain"
              className="min-h-[38px] rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="ALL">All Domains</option>
              <option value="STOCK_PRICES">Stock Prices</option>
              <option value="HISTORICAL_PRICES">Historical Prices</option>
              <option value="FINANCIAL_STATEMENTS">Financial Statements</option>
              <option value="SHAREHOLDING_PLEDGE">Shareholding & Pledge</option>
              <option value="CORPORATE_ACTIONS">Corporate Actions</option>
              <option value="DIVIDENDS">Dividends</option>
              <option value="BENCHMARK_INDICES">Benchmark Indices</option>
            </select>
            <select
              value={backfillYears}
              onChange={(e) => setBackfillYears(Number(e.target.value))}
              aria-label="Historical depth"
              className="min-h-[38px] rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs font-mono text-slate-200"
            >
              <option value={1}>1Y incremental</option>
              <option value={3}>3Y history</option>
              <option value={5}>5Y history</option>
              <option value={10}>10Y backfill</option>
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSync()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
              Run Sync Check
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRecalculate()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Calculator className="h-3.5 w-3.5" />
              Recalculate
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadDashboard()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              Refresh
            </button>
          </div>
        </div>

        <p className="mt-3 border-t border-slate-800/80 pt-3 text-xs text-slate-400 leading-relaxed">
          API credentials are strictly read server-side from environment variables — never enter keys in the browser. Unconfigured providers display <span className="font-mono font-semibold text-amber-300">UNCONFIGURED</span> honestly; market data and API costs are never simulated.
          {dashboard?.databaseNotice ? ` ${dashboard.databaseNotice}` : ''}
        </p>
      </Surface>

      {error ? (
        <Surface className="p-4 border-rose-500/40 text-sm text-rose-300">{error}</Surface>
      ) : null}

      {syncResult ? (
        <Surface className="p-4 text-xs sm:text-sm text-slate-200">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono">
            <span className={syncResult.status === 'OK' ? 'text-emerald-300' : 'text-amber-300'}>
              Sync {syncResult.status}
            </span>
            <span className="text-slate-600">·</span>
            <span>Domain: {syncResult.domain}</span>
            <span className="text-slate-600">·</span>
            <span className="tabular-nums">
              Attempted {syncResult.recordsAttempted} / Updated {syncResult.recordsUpdated} / Skipped {syncResult.recordsSkippedDuplicate} / Rejected {syncResult.recordsRejectedInvalid}
            </span>
          </div>
          <p className="mt-1 text-slate-400">{syncResult.message}</p>
        </Surface>
      ) : null}

      {recalcResult ? (
        <Surface className="p-4 text-xs sm:text-sm text-slate-200">
          <span className="font-mono text-sky-300">Recalculation {recalcResult.status}</span>
          <span className="text-slate-400">
            {' · '}Ratios {recalcResult.ratiosUpdated} · Scores {recalcResult.scoresRecalculated} · Valuations {recalcResult.valuationsRecalculated} · Opportunity rankings {recalcResult.opportunityRankingsRefreshed}
            {recalcResult.skippedReason ? ` — ${recalcResult.skippedReason}` : ''}
          </span>
        </Surface>
      ) : null}

      {loading && !dashboard ? (
        <Surface className="p-8 text-center text-sm text-slate-400">
          Loading data engine health diagnostics...
        </Surface>
      ) : null}

      {dashboard ? (
        <>
          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Surface className="p-4">
              <div className="text-xs text-slate-400">Configured Providers</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-100">
                {dashboard.providers.filter((p) => p.connectivityStatus !== 'UNCONFIGURED').length} / {dashboard.providers.length}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Scheduler: {dashboard.scheduler.running ? `Active (${dashboard.scheduler.intervalMinutes}m)` : 'Stopped'}
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-xs text-slate-400">Missing Price Records</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-100">
                {dashboard.missingRecordsSummary.companiesWithoutPrice}
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                Stale quotes: {dashboard.staleDataSummary.staleQuoteCount}
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-xs text-slate-400">Failed / Partial Jobs</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-100">
                {dashboard.failedJobs.filter((j) => j.status === 'FAILED').length}
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                Validation issues: {dashboard.validationIssues.length}
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-xs text-slate-400">Safety Gate Status</div>
              <div
                className={`mt-1 font-mono text-xl font-semibold ${
                  dashboard.publicationSafetyGate.allowed ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {dashboard.publicationSafetyGate.allowed ? 'ALLOWED' : 'BLOCKED'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Publish & WhatsApp guard
              </div>
            </Surface>
          </div>

          <SegmentedControl<DataHealthTab>
            ariaLabel="Data Health sections"
            value={activeTab}
            onChange={setActiveTab}
            options={TAB_OPTIONS}
          />

          {activeTab === 'overview' ? (
            <div className="space-y-4">
              {/* Publication & WhatsApp Safety Gate */}
              <Surface className="p-4 sm:p-5 space-y-3">
                <SectionHeader
                  title="Publication & WhatsApp Safety Gates"
                  description="Blocks opportunity publication and WhatsApp alerts whenever essential price, timestamp, coverage, or validation reliability checks fail."
                />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-slate-800/80 pt-3">
                  {[dashboard.publicationSafetyGate, dashboard.whatsappSafetyGate].map((gate) => (
                    <div key={gate.action} className="space-y-1.5 text-xs">
                      <div className="flex items-center gap-2">
                        {gate.allowed ? (
                          <ShieldCheck className="h-4 w-4 text-emerald-300 shrink-0" />
                        ) : (
                          <ShieldAlert className="h-4 w-4 text-amber-300 shrink-0" />
                        )}
                        <span className="font-mono font-semibold text-slate-100">
                          {gate.action === 'PUBLISH_OPPORTUNITY' ? 'Opportunity Publication Gate' : 'WhatsApp Alert Gate'}
                        </span>
                        <span className={gate.allowed ? 'font-mono text-emerald-300' : 'font-mono text-amber-300'}>
                          {gate.allowed ? 'OPEN' : 'BLOCKED'}
                        </span>
                      </div>
                      {gate.blockers.length > 0 ? (
                        <ul className="list-disc pl-5 text-slate-300 space-y-0.5">
                          {gate.blockers.map((b, i) => (
                            <li key={i}>{b}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-slate-400">All reliability and freshness checks pass.</p>
                      )}
                    </div>
                  ))}
                </div>
              </Surface>

              {/* Domain Coverage Table */}
              <Surface className="p-4 sm:p-5">
                <SectionHeader
                  title="7-Domain Data Coverage & Freshness"
                  description="Tracks stock prices, 10-year historical bars, statements, ratios, shareholding/pledging, corporate actions, dividends, and benchmark indices."
                />
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 pr-3 font-medium">Dataset Domain</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 pr-3 font-medium text-right">Records</th>
                        <th className="py-2 pr-3 font-medium text-right">Missing</th>
                        <th className="py-2 pr-3 font-medium text-right">Stale</th>
                        <th className="py-2 pr-3 font-medium text-right">Issues</th>
                        <th className="py-2 pr-3 font-medium">Last Successful Sync</th>
                        <th className="py-2 font-medium">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {dashboard.domainCoverage.map((row) => (
                        <tr key={row.domain} className="hover:bg-slate-800/20">
                          <td className="py-2.5 pr-3 text-slate-100 font-medium">{row.label}</td>
                          <td className={`py-2.5 pr-3 font-mono font-semibold whitespace-nowrap ${FRESHNESS_COLOR[row.freshnessStatus]}`}>
                            {row.freshnessStatus}
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-200">{row.totalRecords}</td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-300">{row.missingRecordsCount}</td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-300">{row.staleRecordsCount}</td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-300">{row.validationIssueCount}</td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                            {row.lastSuccessAt ? row.lastSuccessAt.slice(0, 16).replace('T', ' ') : 'Never'}
                          </td>
                          <td className="py-2.5 text-slate-400">{row.sourceName}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Surface>
            </div>
          ) : null}

          {activeTab === 'providers' ? (
            <div className="space-y-4">
              <Surface className="p-4 sm:p-5">
                <SectionHeader
                  title="Authorised Provider Adapters"
                  description="Pluggable NSE/BSE and fundamental data adapters. Paid services and external API connections remain UNCONFIGURED until you supply credentials server-side."
                />
                <div className="mt-3 divide-y divide-slate-800/80">
                  {dashboard.providers.map((provider) => (
                    <div key={provider.id} className="py-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="text-sm font-semibold text-slate-100">
                          {provider.name}
                          <span className="ml-2 font-mono text-xs font-normal text-slate-400">
                            {provider.exchangeCoverage} · {provider.rateLimitPerMinute} req/min · up to {provider.maxHistoryYears}Y
                          </span>
                        </div>
                        <span className={`font-mono text-xs font-semibold ${CONNECTIVITY_COLOR[provider.connectivityStatus]}`}>
                          {provider.connectivityStatus}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{provider.licensingNote}</p>
                      <p className="text-xs font-mono text-slate-400">
                        Paid license: {provider.requiresPaidLicense ? 'Required' : 'BYO endpoint'} · Missing env vars:{' '}
                        {provider.missingEnvVars.length > 0 ? provider.missingEnvVars.join(', ') : 'None'}
                      </p>
                    </div>
                  ))}
                </div>
              </Surface>

              <Surface className="p-4 sm:p-5">
                <SectionHeader
                  title="Server Environment Credentials Checklist"
                  description="Configure these in your server environment or host secret manager (never commit real keys to git or enter them in the UI)."
                />
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 pr-3 font-medium">Env Variable</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 pr-3 font-medium">Provider</th>
                        <th className="py-2 font-medium">Purpose</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {dashboard.requiredCredentialsSummary.map((cred) => (
                        <tr key={cred.envVar}>
                          <td className="py-2 pr-3 font-mono text-slate-100">{cred.envVar}</td>
                          <td className={`py-2 pr-3 font-mono font-semibold ${cred.configured ? 'text-emerald-300' : 'text-amber-300'}`}>
                            {cred.configured ? 'SET' : 'UNCONFIGURED'}
                          </td>
                          <td className="py-2 pr-3 text-slate-300">{cred.usedBy}</td>
                          <td className="py-2 text-slate-400">{cred.requiredFor}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Surface>
            </div>
          ) : null}

          {activeTab === 'quality' ? (
            <div className="space-y-4">
              <Surface className="p-4 sm:p-5">
                <SectionHeader
                  title="Failed, Partial & Unconfigured Jobs"
                  description="Audit log of ingestion jobs that did not complete cleanly."
                />
                {dashboard.failedJobs.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-400">No failed jobs recorded in persistent logs.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 pr-3 font-medium">Started (UTC)</th>
                          <th className="py-2 pr-3 font-medium">Job</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 pr-3 font-medium text-right">Failed</th>
                          <th className="py-2 font-medium">Error Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {dashboard.failedJobs.map((job) => (
                          <tr key={job.id}>
                            <td className="py-2 pr-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                              {job.startedAt.slice(0, 16).replace('T', ' ')}
                            </td>
                            <td className="py-2 pr-3 font-mono text-slate-200">{job.jobKey}</td>
                            <td className={`py-2 pr-3 font-mono font-semibold ${job.status === 'FAILED' ? 'text-rose-400' : 'text-amber-300'}`}>
                              {job.status}
                            </td>
                            <td className="py-2 pr-3 font-mono tabular-nums text-right text-slate-300">{job.recordsFailed}</td>
                            <td className="py-2 text-slate-300">{job.errorMessage ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Surface>

              <Surface className="p-4 sm:p-5">
                <SectionHeader
                  title="Data Validation & Inconsistency Alerts"
                  description="Detects balance-sheet mismatches, negative revenue/debt, missing timestamps, OHLC errors, and unexplained single-session price jumps."
                />
                {dashboard.validationIssues.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-400">No unresolved validation inconsistencies detected.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-800/70">
                    {dashboard.validationIssues.map((issue) => (
                      <li key={issue.id} className="py-2.5 text-xs space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <AlertTriangle className={`h-3.5 w-3.5 shrink-0 ${issue.severity === 'CRITICAL' ? 'text-rose-400' : 'text-amber-300'}`} />
                          <span className={`font-mono font-semibold ${issue.severity === 'CRITICAL' ? 'text-rose-400' : 'text-amber-300'}`}>
                            {issue.severity}
                          </span>
                          <span className="font-mono text-slate-200">{issue.ruleCode}</span>
                          <span className="text-slate-500">·</span>
                          <span className="font-mono text-slate-400">{issue.entityKey}</span>
                        </div>
                        <p className="text-slate-300">{issue.message}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Surface>
            </div>
          ) : null}

          {activeTab === 'usage' ? (
            <Surface className="p-4 sm:p-5">
              <SectionHeader
                title="API Usage & Estimated Provider Costs"
                description="Tracks actual server-side outbound requests and error counts per provider. Displays 0 / UNCONFIGURED when no live requests have occurred."
              />
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3 font-medium">Provider</th>
                      <th className="py-2 pr-3 font-medium">Billing Status</th>
                      <th className="py-2 pr-3 font-medium text-right">Requests (24h)</th>
                      <th className="py-2 pr-3 font-medium text-right">Requests (30d)</th>
                      <th className="py-2 pr-3 font-medium text-right">Errors (24h)</th>
                      <th className="py-2 pr-3 font-medium text-right">Avg Latency</th>
                      <th className="py-2 font-medium text-right">Est. Cost (30d)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {dashboard.apiUsageCosts.map((row) => (
                      <tr key={row.providerId}>
                        <td className="py-2.5 pr-3 text-slate-100 font-medium">{row.providerName}</td>
                        <td className={`py-2.5 pr-3 font-mono font-semibold ${row.billingStatus === 'TRACKED' ? 'text-emerald-300' : 'text-amber-300'}`}>
                          {row.billingStatus}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-200">{row.requestsLast24h}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-200">{row.requestsLast30d}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-300">{row.errorsLast24h}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-400">
                          {row.avgLatencyMs !== null ? `${row.avgLatencyMs} ms` : '—'}
                        </td>
                        <td className="py-2.5 font-mono tabular-nums text-right text-slate-300">
                          {row.estimatedCostLast30dUsd !== null ? `$${row.estimatedCostLast30dUsd.toFixed(4)}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Surface>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
