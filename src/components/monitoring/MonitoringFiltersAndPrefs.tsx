import { Bell, CheckCircle2, Eye, Save, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AlertImportance,
  CorporateAlertPreferences,
  MonitoringCompanyOption,
  MonitoringEventCategory,
  MonitoringFeedRunSummary,
} from '../../types/monitoring';
import { MONITORING_CATEGORIES } from '../../utils/monitoringEngine';
import { Surface } from '../ui/Surface';

interface MonitoringFiltersAndPrefsProps {
  companies: MonitoringCompanyOption[];
  preferences: CorporateAlertPreferences;
  feedRuns: MonitoringFeedRunSummary[];
  onToggleWatchlist: (companyId: string, enabled: boolean) => void;
  onSavePreferences: (prefs: Omit<CorporateAlertPreferences, 'updatedAt'>) => void;
  savingPrefs: boolean;
  togglingCompanyId: string | null;
}

export function MonitoringFiltersAndPrefs({
  companies,
  preferences,
  feedRuns,
  onToggleWatchlist,
  onSavePreferences,
  savingPrefs,
  togglingCompanyId,
}: MonitoringFiltersAndPrefsProps) {
  const [monitorPortfolio, setMonitorPortfolio] = useState(preferences.monitorPortfolioHoldings);
  const [monitorWatchlist, setMonitorWatchlist] = useState(preferences.monitorWatchlist);
  const [minImportance, setMinImportance] = useState<AlertImportance>(preferences.minImportance);
  const [notifyMaterialOnly, setNotifyMaterialOnly] = useState(
    preferences.notifyOnlyMaterialChanges,
  );
  const [scanIntervalMinutes, setScanIntervalMinutes] = useState(preferences.scanIntervalMinutes);
  const [enabledCategories, setEnabledCategories] = useState<MonitoringEventCategory[]>(
    preferences.enabledCategories,
  );

  useEffect(() => {
    setMonitorPortfolio(preferences.monitorPortfolioHoldings);
    setMonitorWatchlist(preferences.monitorWatchlist);
    setMinImportance(preferences.minImportance);
    setNotifyMaterialOnly(preferences.notifyOnlyMaterialChanges);
    setScanIntervalMinutes(preferences.scanIntervalMinutes);
    setEnabledCategories(preferences.enabledCategories);
  }, [preferences]);

  const toggleCategory = (cat: MonitoringEventCategory) => {
    setEnabledCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Watchlist & Portfolio Coverage */}
      <Surface className="p-4 lg:col-span-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-sky-400" />
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Watchlist & Portfolio Coverage
            </h3>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {companies.filter((c) => c.isWatchlist).length} watched
          </span>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Portfolio holdings are automatically tracked. Toggle watchlist status to monitor peer or candidate NSE/BSE companies.
        </p>

        <div className="divide-y divide-slate-800/80 border-t border-slate-800/80">
          {companies.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">
              No companies available in this workspace yet.
            </p>
          ) : (
            companies.map((c) => {
              const busy = togglingCompanyId === c.id;
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-100">
                      {c.companyName}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <span className="font-mono">
                        {c.primaryExchange}:{c.nseSymbol ?? c.bseScripCode ?? c.isin}
                      </span>
                      {c.isPortfolioHolding ? (
                        <span className="text-emerald-400">In Portfolio</span>
                      ) : null}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onToggleWatchlist(c.id, !c.isWatchlist)}
                    className={`whitespace-nowrap shrink-0 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                      c.isWatchlist
                        ? 'border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                        : 'border-slate-700 bg-[#0B0F14] text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {busy ? 'Updating...' : c.isWatchlist ? 'Watching' : 'Add Watchlist'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </Surface>

      {/* Alert Preferences & Category Rules */}
      <Surface className="p-4 lg:col-span-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-amber-400" />
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Alert Preferences & Materiality Rules
            </h3>
          </div>
          <button
            type="button"
            disabled={savingPrefs || enabledCategories.length === 0}
            onClick={() =>
              onSavePreferences({
                monitorPortfolioHoldings: monitorPortfolio,
                monitorWatchlist,
                minImportance,
                enabledCategories,
                notifyOnlyMaterialChanges: notifyMaterialOnly,
                scanIntervalMinutes,
              })
            }
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{savingPrefs ? 'Saving...' : 'Save Preferences'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex items-start gap-2.5 rounded-md border border-slate-800 bg-[#0B0F14] p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={monitorPortfolio}
              onChange={(e) => setMonitorPortfolio(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-500"
            />
            <div>
              <div className="font-medium text-slate-200">Monitor Portfolio Holdings</div>
              <div className="text-slate-400">Prioritize disclosures affecting held NSE/BSE stocks</div>
            </div>
          </label>

          <label className="flex items-start gap-2.5 rounded-md border border-slate-800 bg-[#0B0F14] p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={monitorWatchlist}
              onChange={(e) => setMonitorWatchlist(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-500"
            />
            <div>
              <div className="font-medium text-slate-200">Monitor Watchlist Companies</div>
              <div className="text-slate-400">Trigger alerts for tracked research candidates</div>
            </div>
          </label>

          <label className="flex items-start gap-2.5 rounded-md border border-slate-800 bg-[#0B0F14] p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={notifyMaterialOnly}
              onChange={(e) => setNotifyMaterialOnly(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-500"
            />
            <div>
              <div className="font-medium text-slate-200">Material Changes Only</div>
              <div className="text-slate-400">Suppress duplicates and routine low-impact notices</div>
            </div>
          </label>

          <div className="grid grid-cols-2 gap-2 rounded-md border border-slate-800 bg-[#0B0F14] p-3 text-xs">
            <label className="space-y-1">
              <span className="block text-[11px] text-slate-400">Min Importance</span>
              <select
                value={minImportance}
                onChange={(e) => setMinImportance(e.target.value as AlertImportance)}
                className="w-full rounded border border-slate-700 bg-[#111620] px-2 py-1 text-xs text-slate-200"
              >
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High+</option>
                <option value="MEDIUM">Medium+</option>
                <option value="LOW">All (Low+)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] text-slate-400">Scan Cadence</span>
              <select
                value={scanIntervalMinutes}
                onChange={(e) => setScanIntervalMinutes(Number(e.target.value))}
                className="w-full rounded border border-slate-700 bg-[#111620] px-2 py-1 text-xs text-slate-200"
              >
                <option value={15}>Every 15 min</option>
                <option value={60}>Every 60 min</option>
                <option value={240}>Every 4 hrs</option>
                <option value={1440}>Daily</option>
              </select>
            </label>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">
              12 Exchange Monitoring Categories ({enabledCategories.length} active)
            </span>
            <button
              type="button"
              onClick={() =>
                setEnabledCategories(MONITORING_CATEGORIES.map((c) => c.key))
              }
              className="text-blue-400 hover:underline"
            >
              Select All
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {MONITORING_CATEGORIES.map((cat) => {
              const checked = enabledCategories.includes(cat.key);
              return (
                <label
                  key={cat.key}
                  className="flex items-start gap-2 rounded-md border border-slate-800/90 bg-[#0B0F14] px-2.5 py-2 text-xs cursor-pointer hover:border-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCategory(cat.key)}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-500"
                  />
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200">{cat.label}</div>
                    <div className="text-[11px] text-slate-500 truncate">{cat.description}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      </Surface>

      {/* Feed Run & Deduplication Audit Log */}
      <Surface className="p-4 lg:col-span-12 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-slate-400" />
          <h3 className="font-display text-sm font-semibold text-slate-100">
            Backend Scheduler & Feed Deduplication Log
          </h3>
        </div>
        {feedRuns.length === 0 ? (
          <p className="text-xs text-slate-500">
            No scheduled or manual monitoring runs logged yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Checked At</th>
                  <th className="py-2 pr-3">Feed</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3 text-right">New Events</th>
                  <th className="py-2 pr-3 text-right">Duplicates Skipped</th>
                  <th className="py-2">Diagnostic Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {feedRuns.map((run) => (
                  <tr key={run.id}>
                    <td className="py-2 pr-3 font-mono tabular-nums text-slate-300">
                      {run.checkedAt.replace('T', ' ').slice(0, 19)}Z
                    </td>
                    <td className="py-2 pr-3 text-slate-200">{run.feedName}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          run.status === 'OK'
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                            : run.status === 'DELAYED'
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                              : run.status === 'FAILED'
                                ? 'border-red-500/40 bg-red-500/10 text-red-300'
                                : 'border-slate-700 bg-slate-800 text-slate-300'
                        }`}
                      >
                        {run.status === 'OK' ? <CheckCircle2 className="h-3 w-3" /> : null}
                        {run.status}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-200">
                      {run.newEventsCount}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-400">
                      {run.duplicatesSkipped}
                    </td>
                    <td className="py-2 text-slate-400">{run.errorMessage ?? 'Clean scan'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>
    </div>
  );
}
