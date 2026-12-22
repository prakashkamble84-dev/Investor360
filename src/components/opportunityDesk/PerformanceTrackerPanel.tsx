import type {
  OpportunityPerformanceSummary,
  OpportunityRecord,
} from '../../types/opportunityDesk';
import { getCategoryMeta, STATUS_LABELS } from '../../utils/opportunityDeskEngine';
import { EmptyState } from '../ui/EmptyState';
import { SectionHeader } from '../ui/SectionHeader';
import { Surface } from '../ui/Surface';

interface PerformanceTrackerPanelProps {
  opportunities: OpportunityRecord[];
  summary: OpportunityPerformanceSummary;
  onOpenStatusModal: (opportunity: OpportunityRecord) => void;
}

function formatInr(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'Unavailable';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}%`;
}

export function PerformanceTrackerPanel({
  opportunities,
  summary,
  onOpenStatusModal,
}: PerformanceTrackerPanelProps) {
  const published = opportunities.filter((r) => r.isPublished);

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Published Performance Ledger"
        description="Locks price and timestamp when an idea is approved. Tracks realized and unrealized outcomes, winners, losers, withdrawn ideas, and split/bonus adjustments without deleting unsuccessful calls."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Surface className="p-4">
          <div className="text-[11px] text-slate-400">Published Ideas</div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-100 tabular-nums">
            {summary.publishedCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {summary.activeCount} active · {summary.withdrawnOrBrokenCount} exited/broken
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="text-[11px] text-slate-400">Win / Loss Breakdown</div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-100 tabular-nums">
            <span className="text-emerald-400">{summary.winnersCount}</span>
            <span className="text-slate-600 mx-1.5">/</span>
            <span className="text-red-400">{summary.losersCount}</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Winners vs losers (historical & active)
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="text-[11px] text-slate-400">Avg Realized Return</div>
          <div
            className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
              summary.avgRealizedReturnPct === null
                ? 'text-slate-400'
                : summary.avgRealizedReturnPct >= 0
                  ? 'text-emerald-400'
                  : 'text-red-400'
            }`}
          >
            {formatPct(summary.avgRealizedReturnPct)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {summary.realizedCount} closed idea(s)
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="text-[11px] text-slate-400">Avg Unrealized Return</div>
          <div
            className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
              summary.avgUnrealizedReturnPct === null
                ? 'text-slate-400'
                : summary.avgUnrealizedReturnPct >= 0
                  ? 'text-emerald-400'
                  : 'text-red-400'
            }`}
          >
            {formatPct(summary.avgUnrealizedReturnPct)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {summary.unrealizedCount} open idea(s)
          </div>
        </Surface>
      </div>

      {/* Honest Benchmark Status */}
      <Surface className="px-4 py-3 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-medium text-slate-200">
            Benchmark ({summary.benchmarkSymbol}): {summary.benchmarkStatus}
          </span>
          <span className="text-slate-400 ml-2">{summary.benchmarkNote}</span>
        </div>
      </Surface>

      {/* Performance Table */}
      <Surface>
        {published.length === 0 ? (
          <EmptyState
            title="No published opportunities tracked yet"
            description="Review and approve a candidate from the Opportunities tab to lock its entry price, timestamp, and research rationale for permanent performance tracking."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 bg-[#0D121B]">
                  <th className="py-2.5 px-4 font-medium">Company</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Type</th>
                  <th className="py-2.5 px-3 font-medium text-right">Entry (Adj.)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Current / Exit</th>
                  <th className="py-2.5 px-3 font-medium text-right">Return</th>
                  <th className="py-2.5 px-3 font-medium text-right">vs {summary.benchmarkSymbol}</th>
                  <th className="py-2.5 px-3 font-medium">Outcome</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {published.map((rec) => {
                  const perf = rec.performance;
                  const retColor =
                    perf.absoluteReturnPct === null
                      ? 'text-slate-400'
                      : perf.absoluteReturnPct >= 0
                        ? 'text-emerald-400'
                        : 'text-red-400';

                  return (
                    <tr key={rec.id} className="hover:bg-slate-800/25">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-100">{rec.companyName}</div>
                        <div className="text-[11px] text-slate-500">
                          {rec.nseSymbol ?? rec.bseScripCode ?? rec.isin} ·{' '}
                          {getCategoryMeta(rec.category).shortLabel}
                          {perf.corporateActionsApplied.length > 0
                            ? ` · ${perf.corporateActionsApplied.length} corp. action adj.`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-300">{STATUS_LABELS[rec.status]}</td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-400">
                        {perf.performanceType}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                        {formatInr(perf.adjustedEntryPriceInr ?? perf.entryPriceInr)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                        {formatInr(perf.currentOrExitPriceInr)}
                      </td>
                      <td className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${retColor}`}>
                        {formatPct(perf.absoluteReturnPct)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                        {perf.alphaVsBenchmarkPct !== null
                          ? formatPct(perf.alphaVsBenchmarkPct)
                          : 'Unavailable'}
                      </td>
                      <td className="py-3 px-3 text-slate-300">{perf.outcomeBucket}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenStatusModal(rec)}
                          className="text-xs font-medium text-blue-300 hover:text-blue-200"
                        >
                          History / Update
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Surface>
    </div>
  );
}
