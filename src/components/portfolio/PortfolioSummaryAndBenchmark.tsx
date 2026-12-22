import { FolderPlus, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import type { DashboardDataMode } from '../../types/market';
import type { PortfolioAnalyticsSummary, PortfolioRecord } from '../../types/portfolio';
import { formatPercentage } from '../../utils/formatters';
import { Surface } from '../ui/Surface';

interface PortfolioSummaryAndBenchmarkProps {
  mode: DashboardDataMode;
  portfolios: PortfolioRecord[];
  selectedPortfolioId: string;
  onSelectPortfolio: (portfolioId: string) => void;
  onOpenCreatePortfolio: () => void;
  onOpenRenamePortfolio: (portfolio: PortfolioRecord) => void;
  onDeletePortfolio: (portfolio: PortfolioRecord) => void;
  onOpenRecordTransaction: () => void;
  onOpenCsvImport: () => void;
  onExportCsv: (type: 'holdings' | 'transactions') => void;
  exportingType: 'holdings' | 'transactions' | null;
  analytics: PortfolioAnalyticsSummary;
}

const inrCurrencyFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatInrAmount(value: number | null | undefined, signed = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const absFormatted = inrCurrencyFormatter.format(Math.abs(value));
  if (value < 0) {
    return `-₹${absFormatted}`;
  }
  if (signed && value > 0) {
    return `+₹${absFormatted}`;
  }
  return `₹${absFormatted}`;
}

export function PortfolioSummaryAndBenchmark({
  mode,
  portfolios,
  selectedPortfolioId,
  onSelectPortfolio,
  onOpenCreatePortfolio,
  onOpenRenamePortfolio,
  onDeletePortfolio,
  onOpenRecordTransaction,
  onOpenCsvImport,
  onExportCsv,
  exportingType,
  analytics,
}: PortfolioSummaryAndBenchmarkProps) {
  const selectedPortfolio =
    selectedPortfolioId === 'ALL'
      ? null
      : (portfolios.find((p) => p.id === selectedPortfolioId) ?? null);

  const bench = analytics.benchmarkComparison;
  const series = bench.series;

  // Build responsive SVG coordinates for NIFTY 50 vs Portfolio Base 100 comparison
  let portPoints = '';
  let benchPoints = '';
  let yMin = 80;
  let yMax = 140;

  if (series.length >= 2) {
    const allVals = series.flatMap((s) => [s.portfolioIndexBase100, s.benchmarkIndexBase100]);
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    const pad = Math.max(8, (rawMax - rawMin) * 0.12);
    yMin = Math.floor(rawMin - pad);
    yMax = Math.ceil(rawMax + pad);
    const spanY = Math.max(1, yMax - yMin);

    const w = 640;
    const h = 160;
    const padL = 44;
    const padR = 14;
    const padT = 14;
    const padB = 22;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    portPoints = series
      .map((pt, i) => {
        const x = padL + (i / (series.length - 1)) * plotW;
        const y = padT + (1 - (pt.portfolioIndexBase100 - yMin) / spanY) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    benchPoints = series
      .map((pt, i) => {
        const x = padL + (i / (series.length - 1)) * plotW;
        const y = padT + (1 - (pt.benchmarkIndexBase100 - yMin) / spanY) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  return (
    <div className="space-y-4">
      {/* Portfolio Switcher & Action Bar */}
      <Surface className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Portfolio selection">
            <button
              type="button"
              role="tab"
              aria-selected={selectedPortfolioId === 'ALL'}
              onClick={() => onSelectPortfolio('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedPortfolioId === 'ALL'
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#0B0F14] text-slate-300 border border-slate-800 hover:text-slate-100 hover:border-slate-700'
              }`}
            >
              Consolidated All ({portfolios.length})
            </button>
            {portfolios.map((p) => {
              const active = p.id === selectedPortfolioId;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectPortfolio(p.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#0B0F14] text-slate-300 border border-slate-800 hover:text-slate-100 hover:border-slate-700'
                  }`}
                >
                  {p.name}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenCreatePortfolio}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 hover:text-white whitespace-nowrap shrink-0"
            >
              <FolderPlus className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
              New Portfolio
            </button>

            {selectedPortfolio ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenRenamePortfolio(selectedPortfolio)}
                  aria-label={`Rename ${selectedPortfolio.name}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-white whitespace-nowrap shrink-0"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePortfolio(selectedPortfolio)}
                  aria-label={`Delete portfolio ${selectedPortfolio.name}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-500/30 bg-red-950/20 px-2.5 py-1.5 text-xs font-medium text-red-300 hover:bg-red-950/40 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </button>
              </>
            ) : null}

            <button
              type="button"
              onClick={onOpenCsvImport}
              disabled={portfolios.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Import CSV
            </button>

            <button
              type="button"
              onClick={onOpenRecordTransaction}
              disabled={portfolios.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Record Transaction
            </button>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-200">{analytics.portfolioScopeLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {analytics.activeHoldingsCount} active holding{analytics.activeHoldingsCount === 1 ? '' : 's'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {analytics.transactionsCount} transaction{analytics.transactionsCount === 1 ? '' : 's'}
            </span>
            <span aria-hidden="true">·</span>
            <span>As of {analytics.asOfDate}</span>
            {mode === 'demo' ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300 font-medium">DEMO Sample Ledger</span>
              </>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onExportCsv('holdings')}
              disabled={exportingType !== null || analytics.holdings.length === 0}
              className="text-xs text-blue-400 hover:text-blue-300 underline-offset-4 hover:underline disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {exportingType === 'holdings' ? 'Exporting Holdings...' : 'Export Holdings CSV'}
            </button>
            <span aria-hidden="true" className="text-slate-600">
              /
            </span>
            <button
              type="button"
              onClick={() => onExportCsv('transactions')}
              disabled={exportingType !== null || analytics.transactionsCount === 0}
              className="text-xs text-blue-400 hover:text-blue-300 underline-offset-4 hover:underline disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {exportingType === 'transactions' ? 'Exporting Ledger...' : 'Export Transactions CSV'}
            </button>
          </div>
        </div>
      </Surface>

      {/* Primary KPI Strip */}
      <Surface className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Total Invested Capital</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
              {formatInrAmount(analytics.totalInvestedCapitalInr)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
              Charges: {formatInrAmount(analytics.totalChargesPaidInr)}
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Current Market Value</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
              {analytics.currentMarketValueInr !== null
                ? formatInrAmount(analytics.currentMarketValueInr)
                : 'Unavailable'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
              {analytics.hasUnpricedHoldings
                ? `${analytics.riskMetrics.unpricedHoldingsCount} unpriced holding(s)`
                : `${analytics.riskMetrics.pricedHoldingsCount}/${analytics.activeHoldingsCount} priced`}
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Unrealized P/L</div>
            <div
              className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                analytics.unrealizedPlInr === null
                  ? 'text-slate-400'
                  : analytics.unrealizedPlInr >= 0
                    ? 'text-emerald-400'
                    : 'text-red-400'
              }`}
            >
              {analytics.unrealizedPlInr !== null
                ? formatInrAmount(analytics.unrealizedPlInr, true)
                : 'Unavailable'}
            </div>
            <div
              className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                analytics.unrealizedPlPct === null
                  ? 'text-slate-500'
                  : analytics.unrealizedPlPct >= 0
                    ? 'text-emerald-400/90'
                    : 'text-red-400/90'
              }`}
            >
              {formatPercentage(analytics.unrealizedPlPct, { signed: true })}
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Realized P/L</div>
            <div
              className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                analytics.realizedPlInr >= 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {formatInrAmount(analytics.realizedPlInr, true)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
              {analytics.closedPositionsCount} closed exit{analytics.closedPositionsCount === 1 ? '' : 's'}
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Net Dividend Income</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-blue-300">
              {formatInrAmount(analytics.dividendIncomeInr)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              After TDS &amp; deductions
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Portfolio XIRR (Annualized)</div>
            <div
              className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                analytics.portfolioXirrPct === null
                  ? 'text-slate-400'
                  : analytics.portfolioXirrPct >= 0
                    ? 'text-emerald-400'
                    : 'text-red-400'
              }`}
            >
              {analytics.portfolioXirrPct !== null
                ? `${formatPercentage(analytics.portfolioXirrPct, { signed: true })} p.a.`
                : 'Unavailable'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 truncate">
              {analytics.totalNetReturnPct !== null
                ? `Net Return ${formatPercentage(analytics.totalNetReturnPct, { signed: true })}`
                : analytics.xirrStatusNote ?? 'ACT/365 cash flow IRR'}
            </div>
          </div>
        </div>

        {analytics.hasUnpricedHoldings ? (
          <div className="mt-3 pt-3 border-t border-amber-500/30 text-xs text-amber-300">
            Partial valuation notice: {analytics.riskMetrics.unpricedHoldingsCount} holding(s) (
            <span className="font-mono tabular-nums">
              {formatInrAmount(analytics.riskMetrics.unpricedInvestedCapitalInr)}
            </span>{' '}
            cost basis) do not have verified exchange market prices. Unpriced holdings are excluded from market value and XIRR rather than assumed zero.
          </div>
        ) : null}
      </Surface>

      {/* NIFTY 50 Benchmark Comparison */}
      <Surface className="p-4">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-100">
              NIFTY 50 Benchmark Comparison (Public Market Equivalent)
            </h3>
            <p className="text-xs text-slate-400">
              {bench.sourceLabel}
              {bench.asOfDate ? ` · As of ${bench.asOfDate}` : ''}
              {bench.latestNifty50Level !== null
                ? ` · NIFTY 50: ${inrCurrencyFormatter.format(bench.latestNifty50Level)}`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums">
            <div>
              <span className="text-slate-400">Portfolio XIRR: </span>
              <span className="text-slate-100 font-semibold">
                {formatPercentage(bench.portfolioXirrPct, { signed: true })}
              </span>
            </div>
            <div>
              <span className="text-slate-400">NIFTY 50 PME XIRR: </span>
              <span className="text-slate-200 font-semibold">
                {formatPercentage(bench.benchmarkPmeXirrPct, { signed: true })}
              </span>
            </div>
            <div>
              <span className="text-slate-400">Alpha: </span>
              <span
                className={`font-semibold ${
                  bench.alphaPct === null
                    ? 'text-slate-400'
                    : bench.alphaPct >= 0
                      ? 'text-emerald-400'
                      : 'text-red-400'
                }`}
              >
                {formatPercentage(bench.alphaPct, { signed: true })}
              </span>
            </div>
          </div>
        </div>

        {bench.status === 'available' && series.length >= 2 ? (
          <div className="mt-4">
            <div className="flex items-center gap-5 text-[11px] text-slate-400 mb-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 bg-blue-400" aria-hidden="true" />
                Portfolio Value Index (Base 100 = Cost Deployed)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 bg-amber-400" aria-hidden="true" />
                NIFTY 50 Index (Base 100 from {series[0].date})
              </span>
            </div>

            <div className="w-full overflow-hidden rounded-md bg-[#0B0F14] border border-slate-800/80 p-2">
              <svg
                viewBox="0 0 640 160"
                role="img"
                aria-label="Portfolio performance compared with NIFTY 50 benchmark"
                className="w-full h-40"
              >
                {/* Horizontal reference grid */}
                {[0, 0.5, 1].map((t) => {
                  const y = 14 + t * 124;
                  const val = Math.round(yMax - t * (yMax - yMin));
                  return (
                    <g key={t}>
                      <line x1="44" y1={y} x2="626" y2={y} stroke="#1E293B" strokeDasharray="3 3" />
                      <text x="6" y={y + 4} fill="#64748B" fontSize="10" fontFamily="monospace">
                        {val}
                      </text>
                    </g>
                  );
                })}
                {/* Baseline 100 */}
                {yMin < 100 && yMax > 100 ? (
                  <line
                    x1="44"
                    y1={14 + (1 - (100 - yMin) / Math.max(1, yMax - yMin)) * 124}
                    x2="626"
                    y2={14 + (1 - (100 - yMin) / Math.max(1, yMax - yMin)) * 124}
                    stroke="#334155"
                    strokeWidth="1"
                  />
                ) : null}

                <polyline
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  points={benchPoints}
                />
                <polyline
                  fill="none"
                  stroke="#3B82F6"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  points={portPoints}
                />

                {/* X-axis endpoints */}
                <text x="44" y="154" fill="#64748B" fontSize="10" fontFamily="monospace">
                  {series[0].date}
                </text>
                <text
                  x="626"
                  y="154"
                  textAnchor="end"
                  fill="#64748B"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {series[series.length - 1].date}
                </text>
              </svg>
            </div>
          </div>
        ) : (
          <div className="mt-3 rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2.5 text-xs text-slate-400">
            <span className="font-medium text-slate-300">Benchmark Unavailable: </span>
            {bench.unavailableReason ??
              'Historical NIFTY 50 benchmark feed is not available for live comparison.'}
          </div>
        )}
      </Surface>
    </div>
  );
}
