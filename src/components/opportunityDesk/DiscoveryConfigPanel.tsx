import { RefreshCw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ExchangeScope } from '../../types/market';
import type {
  InvestmentHorizon,
  OpportunityCategory,
  OpportunityDiscoveryConfig,
} from '../../types/opportunityDesk';
import { HORIZON_LABELS, OPPORTUNITY_CATEGORIES } from '../../utils/opportunityDeskEngine';
import { SectionHeader } from '../ui/SectionHeader';
import { Surface } from '../ui/Surface';

interface DiscoveryConfigPanelProps {
  config: OpportunityDiscoveryConfig;
  saving: boolean;
  onSaveAndRun: (config: OpportunityDiscoveryConfig) => Promise<void>;
}

const HORIZONS: InvestmentHorizon[] = [
  '0_3_MONTHS',
  '3_12_MONTHS',
  '1_3_YEARS',
  '3_5_YEARS',
  '5_PLUS_YEARS',
];

export function DiscoveryConfigPanel({
  config,
  saving,
  onSaveAndRun,
}: DiscoveryConfigPanelProps) {
  const [draft, setDraft] = useState<OpportunityDiscoveryConfig>({
    ...config,
    defaultHorizons: { ...config.defaultHorizons },
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onSaveAndRun(draft);
  };

  const setHorizon = (category: OpportunityCategory, horizon: InvestmentHorizon) => {
    setDraft((prev) => ({
      ...prev,
      defaultHorizons: { ...prev.defaultHorizons, [category]: horizon },
    }));
  };

  return (
    <Surface className="p-4 sm:p-5 space-y-4">
      <SectionHeader
        title="Discovery Engine Filters & Horizons"
        description="Deterministic thresholds applied across verified NSE/BSE records. Re-running discovery never overwrites approved statuses or locked historical entry prices."
      />

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label htmlFor="cfg-exchange" className="block text-xs font-medium text-slate-300">
              Exchange Scope
            </label>
            <select
              id="cfg-exchange"
              value={draft.exchangeScope}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, exchangeScope: e.target.value as ExchangeScope }))
              }
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100"
            >
              <option value="ALL">All (NSE + BSE)</option>
              <option value="NSE">NSE Only</option>
              <option value="BSE">BSE Only</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="cfg-mcap" className="block text-xs font-medium text-slate-300">
              Min Market Cap (₹ Cr)
            </label>
            <input
              id="cfg-mcap"
              type="number"
              min="0"
              value={draft.minMarketCapCr}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, minMarketCapCr: Number(e.target.value) || 0 }))
              }
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="cfg-de" className="block text-xs font-medium text-slate-300">
              Max Debt / Equity
            </label>
            <input
              id="cfg-de"
              type="number"
              step="0.1"
              min="0"
              value={draft.maxDebtToEquity}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, maxDebtToEquity: Number(e.target.value) || 0 }))
              }
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="cfg-mos" className="block text-xs font-medium text-slate-300">
              Min Margin of Safety (%)
            </label>
            <input
              id="cfg-mos"
              type="number"
              value={draft.minMarginOfSafetyPct}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  minMarginOfSafetyPct: Number(e.target.value) || 0,
                }))
              }
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="cfg-coverage" className="block text-xs font-medium text-slate-300">
              Min Data Coverage (%)
            </label>
            <input
              id="cfg-coverage"
              type="number"
              min="0"
              max="100"
              value={draft.minDataCoveragePct}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  minDataCoveragePct: Number(e.target.value) || 0,
                }))
              }
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="cfg-stale" className="block text-xs font-medium text-slate-300">
              Stale Price Warning (Days)
            </label>
            <input
              id="cfg-stale"
              type="number"
              min="1"
              max="365"
              value={draft.stalePriceAfterDays}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  stalePriceAfterDays: Number(e.target.value) || 7,
                }))
              }
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="cfg-benchmark" className="block text-xs font-medium text-slate-300">
              Benchmark Index Label
            </label>
            <input
              id="cfg-benchmark"
              type="text"
              value={draft.benchmarkSymbol}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, benchmarkSymbol: e.target.value }))
              }
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-slate-100"
            />
          </div>
        </div>

        <div className="border-t border-slate-800 pt-3 space-y-2">
          <div className="text-xs font-medium text-slate-300">Default Category Horizons</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {OPPORTUNITY_CATEGORIES.map((cat) => (
              <div key={cat.id} className="space-y-1">
                <label
                  htmlFor={`cfg-hz-${cat.id}`}
                  className="block text-[11px] text-slate-400"
                >
                  {cat.shortLabel}
                </label>
                <select
                  id={`cfg-hz-${cat.id}`}
                  value={draft.defaultHorizons[cat.id]}
                  onChange={(e) => setHorizon(cat.id, e.target.value as InvestmentHorizon)}
                  className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200"
                >
                  {HORIZONS.map((h) => (
                    <option key={h} value={h}>
                      {HORIZON_LABELS[h]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${saving ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{saving ? 'Running Discovery...' : 'Save Filters & Re-run Discovery'}</span>
          </button>
        </div>
      </form>
    </Surface>
  );
}
