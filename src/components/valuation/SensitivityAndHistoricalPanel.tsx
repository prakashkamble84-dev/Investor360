import { BookmarkPlus, Trash2, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Surface } from '../ui/Surface';
import type {
  HistoricalValuationComparison,
  SavedValuationModelRecord,
  SensitivityMatrixResult,
  ValuationInputAssumptions,
} from '../../types/valuation';
import { formatInrPerShare, formatPercentage } from '../../utils/formatters';

interface SensitivityAndHistoricalPanelProps {
  sensitivity: SensitivityMatrixResult;
  historicalComparison: HistoricalValuationComparison;
  savedModels: SavedValuationModelRecord[];
  storageMode: 'supabase' | 'workspace-session' | 'demo-session';
  companyName: string;
  activeCompanyId: string;
  savingModel: boolean;
  deletingModelId: string | null;
  saveError: string | null;
  saveSuccess: string | null;
  onSaveModel: (modelName: string, notes: string) => Promise<void>;
  onLoadModel: (model: SavedValuationModelRecord) => void;
  onDeleteModel: (modelId: string) => Promise<void>;
}

function getStorageLabel(mode: 'supabase' | 'workspace-session' | 'demo-session'): string {
  switch (mode) {
    case 'supabase':
      return 'Supabase RLS Vault';
    case 'workspace-session':
      return 'Private Session Store';
    case 'demo-session':
      return 'DEMO Session Store';
  }
}

export function SensitivityAndHistoricalPanel({
  sensitivity,
  historicalComparison,
  savedModels,
  storageMode,
  companyName,
  activeCompanyId,
  savingModel,
  deletingModelId,
  saveError,
  saveSuccess,
  onSaveModel,
  onLoadModel,
  onDeleteModel,
}: SensitivityAndHistoricalPanelProps) {
  const [modelName, setModelName] = useState('');
  const [modelNotes, setModelNotes] = useState('');
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const comparedModels = useMemo(
    () => savedModels.filter((m) => compareIds.includes(m.id)),
    [savedModels, compareIds],
  );

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = modelName.trim();
    if (!trimmed) return;
    await onSaveModel(trimmed, modelNotes.trim());
    setModelName('');
    setModelNotes('');
  };

  return (
    <div className="space-y-4">
      {/* 1. Sensitivity Matrix + Historical Valuation Comparison */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Surface className="xl:col-span-6 p-4 sm:p-5 space-y-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800/80 pb-2.5">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Sensitivity Analysis (WACC × Terminal Growth)
              </h3>
              <p className="text-[11px] text-slate-400">
                Evaluates Base scenario under {sensitivity.methodology}. Cells where WACC ≤ Terminal g + 0.5% are disabled.
              </p>
            </div>
          </div>

          {sensitivity.rows.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              Sensitivity matrix requires valid Base WACC and Terminal Growth assumptions.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2 pr-2 text-left font-medium">WACC \ Term g</th>
                    {sensitivity.terminalGrowthRates.map((g) => (
                      <th key={g} className="py-2 px-1.5 text-right font-mono font-medium">
                        {g.toFixed(1)}%
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sensitivity.rows.map((row, rIdx) => {
                    const wacc = sensitivity.discountRates[rIdx];
                    return (
                      <tr key={wacc} className="border-b border-slate-800/60">
                        <td className="py-2 pr-2 font-mono text-slate-300 font-medium">
                          {wacc.toFixed(2)}%
                        </td>
                        {row.map((cell) => {
                          let cellTone = 'text-slate-300';
                          if (!cell.isValid) {
                            cellTone = 'text-slate-600 bg-slate-950/60';
                          } else if (cell.isBaseCell) {
                            cellTone = 'bg-blue-950/45 text-blue-200 ring-1 ring-inset ring-blue-500/60 font-semibold';
                          } else if (cell.verdict === 'UNDERVALUED') {
                            cellTone = 'text-emerald-300 bg-emerald-950/15';
                          } else if (cell.verdict === 'OVERVALUED') {
                            cellTone = 'text-red-300 bg-red-950/15';
                          }

                          return (
                            <td
                              key={`${cell.discountRatePct}-${cell.terminalGrowthPct}`}
                              className={`py-2 px-1.5 text-right font-mono tabular-nums ${cellTone}`}
                            >
                              {!cell.isValid ? (
                                <span className="text-[10px]">Invalid</span>
                              ) : cell.intrinsicValuePerShareInr !== null ? (
                                <div>
                                  <div>{formatInrPerShare(cell.intrinsicValuePerShareInr)}</div>
                                  {cell.marginOfSafetyPct !== null ? (
                                    <div className="text-[10px] opacity-80">
                                      {formatPercentage(cell.marginOfSafetyPct, { signed: true })}
                                    </div>
                                  ) : null}
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Surface>

        {/* Historical Valuation Comparison */}
        <Surface className="xl:col-span-6 p-4 sm:p-5 space-y-3">
          <div className="border-b border-slate-800/80 pb-2.5">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Historical Valuation &amp; Normalized Multiple Comparison
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Compares current verified price against 1Y, 3Y, 5Y, and full-cycle reported earnings and FCF per share.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Trailing P/E</div>
              <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {historicalComparison.currentTrailingPe !== null
                  ? `${historicalComparison.currentTrailingPe.toFixed(1)}x`
                  : 'Unavailable'}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Price / Book</div>
              <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {historicalComparison.currentPb !== null
                  ? `${historicalComparison.currentPb.toFixed(1)}x`
                  : 'Unavailable'}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">EV / EBITDA</div>
              <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {historicalComparison.currentEvToEbitda !== null
                  ? `${historicalComparison.currentEvToEbitda.toFixed(1)}x`
                  : 'Unavailable'}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">FCF Yield</div>
              <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {historicalComparison.currentFcfYieldPct !== null
                  ? `${historicalComparison.currentFcfYieldPct.toFixed(2)}%`
                  : 'Unavailable'}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 text-left font-medium">Horizon</th>
                  <th className="py-2 text-right font-medium">Norm. EPS</th>
                  <th className="py-2 text-right font-medium">Norm. FCF/Sh</th>
                  <th className="py-2 text-right font-medium">Implied P/E</th>
                  <th className="py-2 text-right font-medium">Implied FCF Yld</th>
                </tr>
              </thead>
              <tbody>
                {historicalComparison.horizons.map((h) => (
                  <tr key={h.horizonLabel} className="border-b border-slate-800/60">
                    <td className="py-2 text-slate-200 font-medium">{h.horizonLabel}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-300">
                      {formatInrPerShare(h.normalizedEpsInr)}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-300">
                      {formatInrPerShare(h.normalizedFcfPerShareInr)}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-100">
                      {h.impliedPeAtCurrentPrice !== null
                        ? `${h.impliedPeAtCurrentPrice.toFixed(1)}x`
                        : 'Unavailable'}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-200">
                      {h.impliedFcfYieldAtCurrentPricePct !== null
                        ? `${h.impliedFcfYieldAtCurrentPricePct.toFixed(2)}%`
                        : 'Unavailable'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            {historicalComparison.methodologyNote}
          </p>
        </Surface>
      </div>

      {/* 2. Save & Compare Saved Valuation Models */}
      <Surface className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800/80 pb-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Saved Valuation Models &amp; Side-by-Side Comparison
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Save model assumptions for {companyName} or compare multiple saved models across your private workspace.
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-400 border border-slate-800 rounded px-2 py-1 bg-[#0B0F14]">
            Storage: {getStorageLabel(storageMode)}
          </span>
        </div>

        <form onSubmit={(e) => void handleSaveSubmit(e)} className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <div className="md:col-span-4">
            <input
              type="text"
              required
              maxLength={80}
              aria-label="Valuation Model Name"
              placeholder={`Model name (e.g., ${companyName.split(' ')[0]} Base DCF)`}
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              className="w-full rounded border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="md:col-span-5">
            <input
              type="text"
              maxLength={240}
              aria-label="Valuation Thesis Notes"
              placeholder="Optional thesis / key assumption notes..."
              value={modelNotes}
              onChange={(e) => setModelNotes(e.target.value)}
              className="w-full rounded border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="md:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={savingModel || !modelName.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              {savingModel ? 'Saving...' : 'Save Valuation Model'}
            </button>
          </div>
        </form>

        {saveError ? (
          <div className="rounded border border-red-800/80 bg-red-950/35 px-3 py-2 text-xs text-red-200">
            {saveError}
          </div>
        ) : null}
        {saveSuccess ? (
          <div className="rounded border border-emerald-800/70 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
            {saveSuccess}
          </div>
        ) : null}

        {savedModels.length === 0 ? (
          <div className="rounded border border-slate-800/80 bg-[#0B0F14] py-6 text-center text-xs text-slate-400">
            No saved valuation models yet. Save your current assumptions above to track revisions or compare across companies.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 text-left font-medium w-10">Cmp</th>
                  <th className="py-2 text-left font-medium">Model Name</th>
                  <th className="py-2 text-left font-medium">Company</th>
                  <th className="py-2 text-left font-medium">Method</th>
                  <th className="py-2 text-right font-medium">WACC / g</th>
                  <th className="py-2 text-right font-medium">Intrinsic / Sh</th>
                  <th className="py-2 text-right font-medium">MoS %</th>
                  <th className="py-2 text-left font-medium pl-3">Verdict</th>
                  <th className="py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {savedModels.map((m) => {
                  const isCurrentCompany = m.companyId === activeCompanyId;
                  return (
                    <tr
                      key={m.id}
                      className="border-b border-slate-800/60 hover:bg-slate-900/40"
                    >
                      <td className="py-2">
                        <input
                          type="checkbox"
                          aria-label={`Compare ${m.modelName}`}
                          checked={compareIds.includes(m.id)}
                          onChange={() => toggleCompare(m.id)}
                          className="h-3.5 w-3.5 rounded border-slate-700 bg-[#0B0F14] text-blue-600 focus:ring-blue-500"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <div className="font-medium text-slate-100">{m.modelName}</div>
                        {m.notes ? (
                          <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                            {m.notes}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2 pr-2">
                        <div className="text-slate-200">{m.companyName}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {m.tickerLabel} • {m.accountingBasis}
                        </div>
                      </td>
                      <td className="py-2 font-mono text-slate-300">{m.primaryMethodology}</td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-300">
                        {m.waccPct.toFixed(1)}% / {m.terminalGrowthPct.toFixed(1)}%
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums font-semibold text-slate-100">
                        {m.intrinsicValuePerShareInr !== null
                          ? formatInrPerShare(m.intrinsicValuePerShareInr)
                          : 'Unavailable'}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-200">
                        {m.computedMarginOfSafetyPct !== null
                          ? formatPercentage(m.computedMarginOfSafetyPct, { signed: true })
                          : 'Unavailable'}
                      </td>
                      <td className="py-2 pl-3 font-mono text-[11px] text-slate-300">
                        {m.verdict}
                      </td>
                      <td className="py-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onLoadModel(m)}
                            title={
                              isCurrentCompany
                                ? 'Load into editor'
                                : 'Switch to company and load model'
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F14] px-2 py-1 text-[11px] text-slate-200 hover:border-slate-500"
                          >
                            <Upload className="h-3 w-3" />
                            Load
                          </button>
                          <button
                            type="button"
                            disabled={deletingModelId === m.id}
                            onClick={() => void onDeleteModel(m.id)}
                            aria-label={`Delete ${m.modelName}`}
                            className="inline-flex items-center rounded border border-slate-800 bg-[#0B0F14] p-1 text-slate-400 hover:border-red-800 hover:text-red-300 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Side-by-Side Comparison Matrix when >= 2 saved models checked */}
        {comparedModels.length >= 2 ? (
          <div className="rounded-md border border-blue-900/60 bg-[#0B0F14] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-blue-300">
                Side-by-Side Saved Model Comparison ({comparedModels.length} Selected)
              </span>
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="text-[11px] text-slate-400 hover:text-slate-200"
              >
                Clear Selection
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-1.5 text-left font-medium">Metric</th>
                    {comparedModels.map((cm) => (
                      <th key={cm.id} className="py-1.5 text-right font-medium">
                        {cm.modelName} ({cm.tickerLabel})
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-slate-800/50">
                    <td className="py-1.5 text-slate-400">Methodology</td>
                    {comparedModels.map((cm) => (
                      <td key={cm.id} className="py-1.5 text-right font-mono text-slate-200">
                        {cm.primaryMethodology}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b border-slate-800/50">
                    <td className="py-1.5 text-slate-400">Base Intrinsic / Share</td>
                    {comparedModels.map((cm) => (
                      <td
                        key={cm.id}
                        className="py-1.5 text-right font-mono tabular-nums font-semibold text-slate-100"
                      >
                        {cm.intrinsicValuePerShareInr !== null
                          ? formatInrPerShare(cm.intrinsicValuePerShareInr)
                          : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b border-slate-800/50">
                    <td className="py-1.5 text-slate-400">Conservative – Optimistic</td>
                    {comparedModels.map((cm) => (
                      <td key={cm.id} className="py-1.5 text-right font-mono tabular-nums text-slate-300">
                        {cm.conservativeValueInr !== null && cm.optimisticValueInr !== null
                          ? `${formatInrPerShare(cm.conservativeValueInr)} – ${formatInrPerShare(cm.optimisticValueInr)}`
                          : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b border-slate-800/50">
                    <td className="py-1.5 text-slate-400">Margin of Safety / Verdict</td>
                    {comparedModels.map((cm) => (
                      <td key={cm.id} className="py-1.5 text-right font-mono tabular-nums text-slate-200">
                        {cm.computedMarginOfSafetyPct !== null
                          ? `${formatPercentage(cm.computedMarginOfSafetyPct, { signed: true })} (${cm.verdict})`
                          : cm.verdict}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-400">Base WACC / Term g / EBIT %</td>
                    {comparedModels.map((cm) => {
                      const b = (cm.assumptions as ValuationInputAssumptions).scenarios?.BASE;
                      return (
                        <td key={cm.id} className="py-1.5 text-right font-mono tabular-nums text-slate-300">
                          {cm.waccPct.toFixed(1)}% / {cm.terminalGrowthPct.toFixed(1)}% /{' '}
                          {b ? `${b.operatingMarginPct.toFixed(1)}%` : '—'}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Surface>
    </div>
  );
}
