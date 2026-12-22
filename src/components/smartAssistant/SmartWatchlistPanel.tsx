import { BellRing, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type {
  AssistantCompanyOption,
  SmartWatchlistItem,
  UpsertSmartWatchlistPayload,
} from '../../types/smartAssistant';
import { EmptyState } from '../ui/EmptyState';
import { SectionHeader } from '../ui/SectionHeader';
import { Surface } from '../ui/Surface';

interface SmartWatchlistPanelProps {
  items: SmartWatchlistItem[];
  companyOptions: AssistantCompanyOption[];
  busy: boolean;
  onSaveRule: (payload: UpsertSmartWatchlistPayload) => Promise<void>;
  onDeleteRule: (itemId: string) => Promise<void>;
}

export function SmartWatchlistPanel({
  items,
  companyOptions,
  busy,
  onSaveRule,
  onDeleteRule,
}: SmartWatchlistPanelProps) {
  const [companyId, setCompanyId] = useState<string>(companyOptions[0]?.companyId ?? '');
  const [targetMos, setTargetMos] = useState<number>(15);
  const [alertVal, setAlertVal] = useState<boolean>(true);
  const [alertRes, setAlertRes] = useState<boolean>(true);
  const [alertAnn, setAlertAnn] = useState<boolean>(true);
  const [alertThesis, setAlertThesis] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const selectedCompany = companyId || companyOptions[0]?.companyId || '';

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompany) {
      setError('Select a company to monitor.');
      return;
    }
    setError(null);
    try {
      await onSaveRule({
        companyId: selectedCompany,
        targetMarginOfSafetyPct: targetMos,
        alertOnValuation: alertVal,
        alertOnResults: alertRes,
        alertOnAnnouncements: alertAnn,
        alertOnThesisDeterioration: alertThesis,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save watchlist rule.');
    }
  };

  return (
    <div className="space-y-4">
      <Surface className="p-4 sm:p-5">
        <SectionHeader
          title="Smart Watchlists"
          description="Automatically monitor valuation thresholds, quarterly results, material corporate announcements, and thesis deterioration."
        />

        <form onSubmit={(e) => void handleAdd(e)} className="mt-4 space-y-3 border-t border-slate-800/80 pt-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs text-slate-400 sm:col-span-2">
              NSE/BSE Company
              <select
                value={selectedCompany}
                onChange={(e) => setCompanyId(e.target.value)}
                disabled={companyOptions.length === 0}
                className="mt-1 min-h-[40px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100"
              >
                {companyOptions.length === 0 ? (
                  <option value="">No companies loaded yet</option>
                ) : (
                  companyOptions.map((c) => (
                    <option key={c.companyId} value={c.companyId}>
                      {c.tickerLabel} — {c.companyName}
                    </option>
                  ))
                )}
              </select>
            </label>

            <label className="text-xs text-slate-400">
              Target Margin of Safety (%)
              <input
                type="number"
                min={-50}
                max={90}
                step={0.5}
                value={targetMos}
                onChange={(e) => setTargetMos(Number(e.target.value))}
                className="mt-1 min-h-[40px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 font-mono text-sm tabular-nums text-slate-100"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={alertVal}
                onChange={(e) => setAlertVal(e.target.checked)}
                className="h-4 w-4"
              />
              Valuation
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={alertRes}
                onChange={(e) => setAlertRes(e.target.checked)}
                className="h-4 w-4"
              />
              Quarterly Results
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={alertAnn}
                onChange={(e) => setAlertAnn(e.target.checked)}
                className="h-4 w-4"
              />
              Corporate Announcements
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={alertThesis}
                onChange={(e) => setAlertThesis(e.target.checked)}
                className="h-4 w-4"
              />
              Thesis Deterioration
            </label>

            <button
              type="submit"
              disabled={busy || companyOptions.length === 0}
              className="ml-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {busy ? 'Saving...' : 'Add / Update Monitor'}
            </button>
          </div>

          {error ? (
            <p className="text-xs text-rose-300" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </Surface>

      <Surface>
        {items.length === 0 ? (
          <EmptyState
            icon={<BellRing className="h-5 w-5" />}
            title="No Smart Watchlist monitors configured"
            description="Add a company above to monitor valuation margin of safety, quarterly results, corporate filings, and Risk Radar thesis deterioration automatically."
          />
        ) : (
          <div className="divide-y divide-slate-800/80">
            {items.map((item) => (
              <div key={item.id} className="p-4 space-y-2.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span className="font-mono font-semibold text-slate-100">
                        {item.tickerLabel}
                      </span>
                      <span className="text-slate-300">{item.companyName}</span>
                      <span className="text-slate-600">·</span>
                      <span className="text-xs text-slate-400">{item.sector}</span>
                    </div>
                    <p className="mt-1 text-xs font-mono tabular-nums text-slate-400">
                      Price:{' '}
                      {item.currentPriceInr !== null
                        ? `₹${item.currentPriceInr.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
                        : 'Unavailable'}{' '}
                      ({item.priceDataTier}) · Est. MoS:{' '}
                      {item.marginOfSafetyPct !== null
                        ? `${item.marginOfSafetyPct.toFixed(1)}%`
                        : 'Unavailable'}{' '}
                      vs target {item.targetMarginOfSafetyPct.toFixed(1)}% · Status:{' '}
                      {item.thesisStatus.replace(/_/g, ' ')}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onDeleteRule(item.id)}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1 self-start rounded-md border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:border-rose-500/50 hover:text-rose-300 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>

                <div className="text-[11px] font-mono text-slate-400">
                  Monitoring:{' '}
                  {[
                    item.alertOnValuation ? 'Valuation' : null,
                    item.alertOnResults ? 'Quarterly Results' : null,
                    item.alertOnAnnouncements ? 'Announcements' : null,
                    item.alertOnThesisDeterioration ? 'Thesis Deterioration' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'None enabled'}
                </div>

                {item.activeTriggers.length > 0 ? (
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 space-y-1.5">
                    {item.activeTriggers.map((trig, idx) => (
                      <div key={`${item.id}-t-${idx}`} className="text-xs text-slate-200">
                        <span className="font-mono font-semibold text-amber-300">
                          {trig.label}
                        </span>{' '}
                        <span className="text-slate-500">
                          ({trig.factLabel === 'ESTIMATE' ? 'Estimate' : 'Verified Fact'})
                        </span>
                        : {trig.detail}
                      </div>
                    ))}
                  </div>
                ) : null}

                {item.missingDataNotes.length > 0 ? (
                  <p className="text-xs text-slate-500">
                    Missing Data: {item.missingDataNotes.join(' ')}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}
