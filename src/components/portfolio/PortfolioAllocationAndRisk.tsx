import { useState } from 'react';
import type {
  PortfolioAllocationSlice,
  PortfolioAnalyticsSummary,
} from '../../types/portfolio';
import { formatPercentage } from '../../utils/formatters';
import { Surface } from '../ui/Surface';

interface PortfolioAllocationAndRiskProps {
  analytics: PortfolioAnalyticsSummary;
}

const SLICE_COLORS = [
  '#3B82F6', // blue
  '#10B981', // emerald
  '#F59E0B', // amber
  '#8B5CF6', // violet
  '#06B6D4', // cyan
  '#EC4899', // pink
  '#64748B', // slate
];

const inrFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

function formatCompactInr(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `₹${inrFormatter.format(value)}`;
}

function AllocationDonutAndBars({
  slices,
  emptyMessage,
}: {
  slices: PortfolioAllocationSlice[];
  emptyMessage: string;
}) {
  if (slices.length === 0) {
    return (
      <div className="py-6 text-xs text-slate-500 text-center">{emptyMessage}</div>
    );
  }

  // Group slices beyond top 6 into "Others" for donut cleanliness
  const topSlices = slices.slice(0, 6);
  const remainder = slices.slice(6);
  const chartSlices: PortfolioAllocationSlice[] =
    remainder.length > 0
      ? [
          ...topSlices,
          {
            label: `Others (${remainder.length})`,
            subLabel: 'Remaining holdings',
            marketValueInr: remainder.every((r) => r.marketValueInr !== null)
              ? remainder.reduce((acc, r) => acc + (r.marketValueInr ?? 0), 0)
              : null,
            investedCapitalInr: remainder.reduce((acc, r) => acc + r.investedCapitalInr, 0),
            allocationPct: remainder.every((r) => r.allocationPct !== null)
              ? Number(
                  remainder
                    .reduce((acc, r) => acc + (r.allocationPct ?? 0), 0)
                    .toFixed(2),
                )
              : null,
            costWeightPct: Number(
              remainder.reduce((acc, r) => acc + r.costWeightPct, 0).toFixed(2),
            ),
            holdingsCount: remainder.reduce((acc, r) => acc + r.holdingsCount, 0),
          },
        ]
      : topSlices;

  const useMarketWeight = chartSlices.some((s) => s.allocationPct !== null);
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  let cumulativePct = 0;

  return (
    <div className="mt-3 grid grid-cols-1 sm:grid-cols-[136px_1fr] gap-4 items-center">
      <div className="flex justify-center">
        <svg viewBox="0 0 132 132" className="h-32 w-32" role="img" aria-label="Portfolio allocation donut chart">
          <circle
            cx="66"
            cy="66"
            r={radius}
            fill="transparent"
            stroke="#1E293B"
            strokeWidth="16"
          />
          {chartSlices.map((slice, idx) => {
            const pct = Math.max(
              0,
              useMarketWeight ? (slice.allocationPct ?? 0) : slice.costWeightPct,
            );
            const dash = (pct / 100) * circumference;
            const offset = -(cumulativePct / 100) * circumference;
            cumulativePct += pct;
            if (pct <= 0) return null;
            return (
              <circle
                key={slice.label}
                cx="66"
                cy="66"
                r={radius}
                fill="transparent"
                stroke={SLICE_COLORS[idx % SLICE_COLORS.length]}
                strokeWidth="16"
                strokeDasharray={`${dash.toFixed(2)} ${circumference.toFixed(2)}`}
                strokeDashoffset={offset.toFixed(2)}
                transform="rotate(-90 66 66)"
              />
            );
          })}
          <text
            x="66"
            y="63"
            textAnchor="middle"
            fill="#E2E8F0"
            fontSize="12"
            fontWeight="600"
            fontFamily="monospace"
          >
            {slices.length}
          </text>
          <text
            x="66"
            y="78"
            textAnchor="middle"
            fill="#64748B"
            fontSize="9"
          >
            {useMarketWeight ? 'Mkt Weight' : 'Cost Weight'}
          </text>
        </svg>
      </div>

      <div className="space-y-2.5 min-w-0">
        {chartSlices.map((slice, idx) => {
          const pct = useMarketWeight ? slice.allocationPct : slice.costWeightPct;
          const barWidth = Math.min(100, Math.max(2, pct ?? 0));
          const color = SLICE_COLORS[idx % SLICE_COLORS.length];
          return (
            <div key={slice.label} className="min-w-0">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                  <span className="truncate font-medium text-slate-200">{slice.label}</span>
                </div>
                <div className="font-mono tabular-nums text-slate-300 shrink-0">
                  {pct !== null ? `${pct.toFixed(1)}%` : 'Unpriced'}
                  <span className="ml-2 text-slate-500">
                    {formatCompactInr(
                      slice.marketValueInr !== null
                        ? slice.marketValueInr
                        : slice.investedCapitalInr,
                    )}
                  </span>
                </div>
              </div>
              <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800/80 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${barWidth}%`, backgroundColor: color }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PortfolioAllocationAndRisk({
  analytics,
}: PortfolioAllocationAndRiskProps) {
  const [allocationView, setAllocationView] = useState<'sector' | 'stock'>('sector');
  const risk = analytics.riskMetrics;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Allocation Chart Panel */}
      <Surface className="lg:col-span-7 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Portfolio Allocation Breakdown
            </h3>
            <p className="text-xs text-slate-400">
              {analytics.hasUnpricedHoldings
                ? 'Market-value weights exclude unpriced holdings; cost weights shown in ledger.'
                : 'Weighted by current verified market value across active NSE/BSE holdings.'}
            </p>
          </div>

          <div className="inline-flex rounded-md bg-[#0B0F14] p-0.5 border border-slate-800">
            <button
              type="button"
              onClick={() => setAllocationView('sector')}
              className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                allocationView === 'sector'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sector Allocation
            </button>
            <button
              type="button"
              onClick={() => setAllocationView('stock')}
              className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                allocationView === 'stock'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Stock Allocation
            </button>
          </div>
        </div>

        <AllocationDonutAndBars
          slices={
            allocationView === 'sector'
              ? analytics.sectorAllocations
              : analytics.stockAllocations
          }
          emptyMessage="Add buy transactions to view sector and stock allocations."
        />
      </Surface>

      {/* Concentration, Risk Diagnostics & Best/Worst Performers */}
      <Surface className="lg:col-span-5 p-4 flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Concentration &amp; Risk Diagnostics
            </h3>
            <span
              className={`text-xs font-semibold ${
                risk.concentrationLevel === 'Concentrated' || risk.concentrationLevel === 'High'
                  ? 'text-amber-300'
                  : risk.concentrationLevel === 'Low' || risk.concentrationLevel === 'Moderate'
                    ? 'text-emerald-400'
                    : 'text-slate-400'
              }`}
            >
              {risk.concentrationLevel}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-b border-slate-800/80 pb-3">
            <div>
              <div className="text-[11px] text-slate-500">Top Holding</div>
              <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                {risk.topHoldingName ?? '—'}{' '}
                {risk.topHoldingWeightPct !== null ? `${risk.topHoldingWeightPct.toFixed(1)}%` : ''}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Top 3 Weight</div>
              <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                {risk.top3WeightPct !== null ? `${risk.top3WeightPct.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">HHI Index</div>
              <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                {risk.herfindahlIndex !== null ? Math.round(risk.herfindahlIndex) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Eff. Bets</div>
              <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                {risk.effectiveHoldingsCount !== null
                  ? risk.effectiveHoldingsCount.toFixed(1)
                  : '—'}
              </div>
            </div>
          </div>

          {risk.riskFlags.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {risk.riskFlags.map((flag) => (
                <li
                  key={flag.code}
                  className="text-xs text-slate-300 flex items-start gap-2"
                >
                  <span
                    className={`font-mono text-[10px] font-semibold mt-0.5 shrink-0 ${
                      flag.severity === 'HIGH'
                        ? 'text-red-400'
                        : flag.severity === 'MODERATE'
                          ? 'text-amber-300'
                          : 'text-blue-300'
                    }`}
                  >
                    [{flag.severity}]
                  </span>
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200">{flag.title}</div>
                    <div className="text-[11px] text-slate-400">{flag.detail}</div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-slate-400">
              No concentration, leverage, or missing-price risk alerts flagged for this scope.
            </p>
          )}
        </div>

        {/* Best & Worst Performers */}
        <div className="border-t border-slate-800/80 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="text-[11px] font-medium text-slate-400 mb-1.5">
              Best Performers (Unrealized)
            </div>
            {analytics.bestPerformers.length > 0 ? (
              <ul className="space-y-1 text-xs">
                {analytics.bestPerformers.map((p) => (
                  <li key={p.companyId} className="flex items-center justify-between gap-2">
                    <span className="truncate text-slate-200 font-medium">{p.tickerLabel}</span>
                    <span className="font-mono tabular-nums text-emerald-400 shrink-0">
                      {formatPercentage(p.unrealizedPlPct, { signed: true })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-xs text-slate-500">Unavailable</div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-medium text-slate-400 mb-1.5">
              Laggards (Unrealized)
            </div>
            {analytics.worstPerformers.length > 0 ? (
              <ul className="space-y-1 text-xs">
                {analytics.worstPerformers.map((p) => (
                  <li key={p.companyId} className="flex items-center justify-between gap-2">
                    <span className="truncate text-slate-200 font-medium">{p.tickerLabel}</span>
                    <span
                      className={`font-mono tabular-nums shrink-0 ${
                        p.unrealizedPlPct >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {formatPercentage(p.unrealizedPlPct, { signed: true })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-xs text-slate-500">Unavailable</div>
            )}
          </div>
        </div>
      </Surface>
    </div>
  );
}
