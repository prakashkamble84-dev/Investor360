import { useState } from 'react';
import type { FinancialStatementRecord } from '../../types/financialAnalysis';
import { formatInrCrores, formatPercentage } from '../../utils/formatters';

interface FinancialTrendChartsProps {
  statements: ReadonlyArray<FinancialStatementRecord>;
  horizonLabel: string;
  isDemo: boolean;
}

interface ChartPoint {
  label: string;
  revenueCr: number | null;
  ebitdaCr: number | null;
  patCr: number | null;
  ebitdaMarginPct: number | null;
  revenueYoYPct: number | null;
  cfoCr: number | null;
  capexCr: number | null;
  freeCashFlowCr: number | null;
  totalDebtCr: number | null;
  cashCr: number | null;
  roePct: number | null;
  rocePct: number | null;
}

function niceMax(values: ReadonlyArray<number | null>, floor = 10): number {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) return floor;
  const maxAbs = Math.max(...valid.map((v) => Math.abs(v)), floor);
  return maxAbs * 1.15;
}

function formatCompactInr(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs >= 100000) return `₹${(val / 1000).toFixed(0)}k Cr`;
  if (abs >= 1000) return `₹${(val / 1000).toFixed(1)}k Cr`;
  return `₹${val.toFixed(0)} Cr`;
}

export function FinancialTrendCharts({
  statements,
  horizonLabel,
  isDemo,
}: FinancialTrendChartsProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const points: ChartPoint[] = statements.map((s) => ({
    label: s.periodType === 'ANNUAL' ? s.fiscalYear : `${s.periodType} ${s.fiscalYear.replace('FY', '')}`,
    revenueCr: s.revenueCr,
    ebitdaCr: s.ebitdaCr,
    patCr: s.patCr,
    ebitdaMarginPct: s.ebitdaMarginPct,
    revenueYoYPct: s.revenueYoYPct,
    cfoCr: s.cfoCr,
    capexCr: s.capexCr,
    freeCashFlowCr: s.freeCashFlowCr,
    totalDebtCr: s.totalDebtCr,
    cashCr: s.cashAndEquivalentsCr,
    roePct: s.roePct,
    rocePct: s.rocePct,
  }));

  if (points.length < 2) {
    return (
      <div className="p-6 text-center text-xs text-slate-400">
        At least 2 reporting periods are needed to render trend charts ({points.length} available). Missing historical periods are never interpolated.
      </div>
    );
  }

  const activeIdx = hoveredIdx !== null && hoveredIdx < points.length ? hoveredIdx : points.length - 1;
  const activePoint = points[activeIdx];

  // Chart geometry constants
  const width = 620;
  const height = 220;
  const padLeft = 56;
  const padRight = 44;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const stepX = plotW / points.length;

  // Chart 1 scales: Revenue / EBITDA / PAT + EBITDA Margin %
  const scale1Max = niceMax(points.flatMap((p) => [p.revenueCr, p.ebitdaCr, p.patCr]));
  const marginValues = points
    .map((p) => p.ebitdaMarginPct)
    .filter((v): v is number => v !== null);
  const marginMin = marginValues.length > 0 ? Math.min(0, Math.floor(Math.min(...marginValues) - 5)) : 0;
  const marginMax = marginValues.length > 0 ? Math.max(20, Math.ceil(Math.max(...marginValues) + 5)) : 40;

  // Chart 2 scales: CFO vs PAT vs FCF (supports negative bars cleanly)
  const cashValues = points
    .flatMap((p) => [p.cfoCr, p.patCr, p.freeCashFlowCr])
    .filter((v): v is number => v !== null);
  const cashMax = cashValues.length > 0 ? Math.max(10, ...cashValues) * 1.15 : 100;
  const cashMin = cashValues.length > 0 ? Math.min(0, ...cashValues) * 1.15 : 0;
  const cashRange = Math.max(cashMax - cashMin, 1);
  const cashZeroY = padTop + (cashMax / cashRange) * plotH;

  // Chart 3 scales: Debt vs Cash + ROE/ROCE lines
  const debtCashMax = niceMax(points.flatMap((p) => [p.totalDebtCr, p.cashCr]));
  const returnVals = points
    .flatMap((p) => [p.roePct, p.rocePct])
    .filter((v): v is number => v !== null);
  const returnMin = returnVals.length > 0 ? Math.min(0, Math.floor(Math.min(...returnVals) - 5)) : 0;
  const returnMax = returnVals.length > 0 ? Math.max(25, Math.ceil(Math.max(...returnVals) + 5)) : 40;

  const hasCashSeries = cashValues.length >= 2;
  const hasDebtCashBars = points.some((p) => p.totalDebtCr !== null || p.cashCr !== null);
  const hasDebtOrReturnSeries = hasDebtCashBars || returnVals.length >= 2;

  function buildLinePath(vals: ReadonlyArray<number | null>, minV: number, maxV: number): string {
    const span = Math.max(maxV - minV, 1);
    let d = '';
    vals.forEach((v, idx) => {
      if (v === null || !Number.isFinite(v)) return;
      const x = padLeft + stepX * idx + stepX / 2;
      const y = padTop + ((maxV - v) / span) * plotH;
      d += d ? ` L ${x.toFixed(1)} ${y.toFixed(1)}` : `M ${x.toFixed(1)} ${y.toFixed(1)}`;
    });
    return d;
  }

  return (
    <div className="space-y-4 p-4 sm:p-5">
      {/* Interactive Period Readout Bar */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between border-b border-slate-800/80 pb-3 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-slate-300">
          <span className="font-mono font-semibold text-blue-300">{activePoint.label}</span>
          {isDemo ? <span className="font-mono text-[10px] text-amber-400">DEMO</span> : null}
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-slate-400">{horizonLabel}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-slate-400">Hover any period bar to inspect figures</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-xs">
          <span>
            <span className="text-slate-500 mr-1">Rev:</span>
            <span className="text-slate-100">{formatInrCrores(activePoint.revenueCr)}</span>
            {activePoint.revenueYoYPct !== null ? (
              <span className={activePoint.revenueYoYPct >= 0 ? 'text-emerald-400 ml-1' : 'text-red-400 ml-1'}>
                ({formatPercentage(activePoint.revenueYoYPct, { signed: true })})
              </span>
            ) : null}
          </span>
          <span>
            <span className="text-slate-500 mr-1">PAT:</span>
            <span className="text-slate-100">{formatInrCrores(activePoint.patCr)}</span>
          </span>
          <span>
            <span className="text-slate-500 mr-1">EBITDA%:</span>
            <span className="text-amber-300">{formatPercentage(activePoint.ebitdaMarginPct)}</span>
          </span>
          <span>
            <span className="text-slate-500 mr-1">CFO:</span>
            <span className="text-emerald-300">{formatInrCrores(activePoint.cfoCr)}</span>
          </span>
          <span>
            <span className="text-slate-500 mr-1">FCF:</span>
            <span className="text-cyan-300">{formatInrCrores(activePoint.freeCashFlowCr)}</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Chart 1: Revenue, EBITDA & Net Profit + EBITDA Margin */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <h3 className="font-medium text-slate-200">
              Revenue, EBITDA & Net Profit (INR Cr) · Margin Trend
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-blue-500/80" aria-hidden="true" />
                Revenue
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-slate-400/80" aria-hidden="true" />
                EBITDA
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-emerald-500/85" aria-hidden="true" />
                PAT
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-3 bg-amber-400" aria-hidden="true" />
                EBITDA %
              </span>
            </div>
          </div>

          <div className="rounded-md border border-slate-800/80 bg-[#0B0F14] p-2">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto select-none"
              role="img"
              aria-label="Revenue, EBITDA, Net Profit and EBITDA margin trend chart"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = padTop + t * plotH;
                const val = scale1Max * (1 - t);
                return (
                  <g key={`g1-${t}`}>
                    <line
                      x1={padLeft}
                      x2={width - padRight}
                      y1={y}
                      y2={y}
                      stroke="#1E293B"
                      strokeDasharray={t === 1 ? undefined : '2 3'}
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-500 font-mono text-[9px]"
                    >
                      {formatCompactInr(val)}
                    </text>
                  </g>
                );
              })}

              {points.map((p, idx) => {
                const groupX = padLeft + idx * stepX;
                const barW = Math.max(4, Math.min(13, (stepX - 8) / 3));
                const center = groupX + stepX / 2;
                const revH =
                  p.revenueCr !== null && p.revenueCr > 0
                    ? (p.revenueCr / scale1Max) * plotH
                    : 0;
                const ebitdaH =
                  p.ebitdaCr !== null && p.ebitdaCr > 0
                    ? (p.ebitdaCr / scale1Max) * plotH
                    : 0;
                const patH =
                  p.patCr !== null && p.patCr > 0 ? (p.patCr / scale1Max) * plotH : 0;
                const baseLineY = padTop + plotH;
                const isSelected = idx === activeIdx;

                return (
                  <g
                    key={`p1-${p.label}-${idx}`}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={groupX}
                      y={padTop}
                      width={stepX}
                      height={plotH}
                      fill={isSelected ? 'rgba(59, 130, 246, 0.08)' : 'transparent'}
                    />
                    {p.revenueCr !== null && (
                      <rect
                        x={center - barW * 1.5 - 1}
                        y={baseLineY - revH}
                        width={barW}
                        height={Math.max(1, revH)}
                        rx={1}
                        fill="#3B82F6"
                        fillOpacity={isSelected ? 0.95 : 0.72}
                      />
                    )}
                    {p.ebitdaCr !== null && (
                      <rect
                        x={center - barW * 0.5}
                        y={baseLineY - ebitdaH}
                        width={barW}
                        height={Math.max(1, ebitdaH)}
                        rx={1}
                        fill="#94A3B8"
                        fillOpacity={isSelected ? 0.95 : 0.72}
                      />
                    )}
                    {p.patCr !== null && (
                      <rect
                        x={center + barW * 0.5 + 1}
                        y={baseLineY - patH}
                        width={barW}
                        height={Math.max(1, patH)}
                        rx={1}
                        fill="#10B981"
                        fillOpacity={isSelected ? 0.95 : 0.75}
                      />
                    )}
                    <text
                      x={center}
                      y={height - 10}
                      textAnchor="middle"
                      className={`font-mono text-[9px] ${
                        isSelected ? 'fill-slate-100 font-semibold' : 'fill-slate-500'
                      }`}
                    >
                      {p.label.replace('FY', '')}
                    </text>
                  </g>
                );
              })}

              {/* EBITDA Margin line */}
              <path
                d={buildLinePath(
                  points.map((p) => p.ebitdaMarginPct),
                  marginMin,
                  marginMax,
                )}
                fill="none"
                stroke="#F59E0B"
                strokeWidth={1.75}
              />
              {points.map((p, idx) => {
                if (p.ebitdaMarginPct === null) return null;
                const x = padLeft + idx * stepX + stepX / 2;
                const y =
                  padTop +
                  ((marginMax - p.ebitdaMarginPct) / Math.max(marginMax - marginMin, 1)) * plotH;
                return (
                  <circle
                    key={`m1-${idx}`}
                    cx={x}
                    cy={y}
                    r={idx === activeIdx ? 3.5 : 2.2}
                    fill="#F59E0B"
                  />
                );
              })}

              {/* Right margin axis labels */}
              <text
                x={width - padRight + 6}
                y={padTop + 4}
                className="fill-amber-400/80 font-mono text-[9px]"
              >
                {marginMax}%
              </text>
              <text
                x={width - padRight + 6}
                y={padTop + plotH}
                className="fill-amber-400/80 font-mono text-[9px]"
              >
                {marginMin}%
              </text>
            </svg>
          </div>
        </div>

        {/* Chart 2: Operating Cash Flow vs Net Profit & Free Cash Flow */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <h3 className="font-medium text-slate-200">
              Operating Cash Flow vs Net Profit & Free Cash Flow (INR Cr)
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-emerald-500/85" aria-hidden="true" />
                CFO
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-indigo-400/85" aria-hidden="true" />
                PAT
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-cyan-400/85" aria-hidden="true" />
                FCF
              </span>
            </div>
          </div>

          <div className="rounded-md border border-slate-800/80 bg-[#0B0F14] p-2">
            {hasCashSeries ? (
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="w-full h-auto select-none"
                role="img"
                aria-label="Operating cash flow versus net profit and free cash flow chart"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = padTop + t * plotH;
                  const val = cashMax - t * cashRange;
                  return (
                    <g key={`g2-${t}`}>
                      <line
                        x1={padLeft}
                        x2={width - padRight}
                        y1={y}
                        y2={y}
                        stroke="#1E293B"
                        strokeDasharray="2 3"
                      />
                      <text
                        x={padLeft - 6}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-500 font-mono text-[9px]"
                      >
                        {formatCompactInr(val)}
                      </text>
                    </g>
                  );
                })}
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={cashZeroY}
                  y2={cashZeroY}
                  stroke="#475569"
                  strokeWidth={1}
                />

                {points.map((p, idx) => {
                  const groupX = padLeft + idx * stepX;
                  const barW = Math.max(4, Math.min(13, (stepX - 8) / 3));
                  const center = groupX + stepX / 2;
                  const isSelected = idx === activeIdx;

                  const drawBar = (
                    val: number | null,
                    offsetX: number,
                    color: string,
                  ) => {
                    if (val === null || !Number.isFinite(val)) return null;
                    const yVal = padTop + ((cashMax - val) / cashRange) * plotH;
                    const yTop = Math.min(yVal, cashZeroY);
                    const barH = Math.max(1.5, Math.abs(cashZeroY - yVal));
                    return (
                      <rect
                        x={center + offsetX}
                        y={yTop}
                        width={barW}
                        height={barH}
                        rx={1}
                        fill={val < 0 ? '#EF4444' : color}
                        fillOpacity={isSelected ? 0.95 : 0.75}
                      />
                    );
                  };

                  return (
                    <g
                      key={`p2-${p.label}-${idx}`}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={groupX}
                        y={padTop}
                        width={stepX}
                        height={plotH}
                        fill={isSelected ? 'rgba(59, 130, 246, 0.08)' : 'transparent'}
                      />
                      {drawBar(p.cfoCr, -barW * 1.5 - 1, '#10B981')}
                      {drawBar(p.patCr, -barW * 0.5, '#818CF8')}
                      {drawBar(p.freeCashFlowCr, barW * 0.5 + 1, '#22D3EE')}
                      <text
                        x={center}
                        y={height - 10}
                        textAnchor="middle"
                        className={`font-mono text-[9px] ${
                          isSelected ? 'fill-slate-100 font-semibold' : 'fill-slate-500'
                        }`}
                      >
                        {p.label.replace('FY', '')}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : (
              <div className="h-[190px] flex items-center justify-center text-xs text-slate-500 px-4 text-center">
                Operating cash flow and CapEx figures are unavailable for this period view. Missing values are not plotted as zero.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Chart 3: Debt vs Cash & Return Ratios (ROE / ROCE) */}
      {hasDebtOrReturnSeries ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <h3 className="font-medium text-slate-200">
              Balance Sheet Debt vs Cash (INR Cr) & Capital Returns (ROE / ROCE %)
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-rose-500/80" aria-hidden="true" />
                Total Debt
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-sky-500/75" aria-hidden="true" />
                Cash & Equiv.
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-3 bg-emerald-400" aria-hidden="true" />
                ROCE %
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-3 bg-violet-400" aria-hidden="true" />
                ROE %
              </span>
            </div>
          </div>

          <div className="rounded-md border border-slate-800/80 bg-[#0B0F14] p-2">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full max-h-[220px] select-none"
              role="img"
              aria-label="Debt versus cash and ROE ROCE return ratios trend chart"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = padTop + t * plotH;
                const val = debtCashMax * (1 - t);
                return (
                  <g key={`g3-${t}`}>
                    <line
                      x1={padLeft}
                      x2={width - padRight}
                      y1={y}
                      y2={y}
                      stroke="#1E293B"
                      strokeDasharray={t === 1 ? undefined : '2 3'}
                    />
                    {hasDebtCashBars ? (
                      <text
                        x={padLeft - 6}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-500 font-mono text-[9px]"
                      >
                        {formatCompactInr(val)}
                      </text>
                    ) : t === 0 ? (
                      <text
                        x={padLeft - 6}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-500 font-mono text-[9px]"
                      >
                        N/A
                      </text>
                    ) : null}
                  </g>
                );
              })}

              {points.map((p, idx) => {
                const groupX = padLeft + idx * stepX;
                const barW = Math.max(5, Math.min(16, (stepX - 10) / 2));
                const center = groupX + stepX / 2;
                const baseLineY = padTop + plotH;
                const debtH =
                  p.totalDebtCr !== null && p.totalDebtCr > 0
                    ? (p.totalDebtCr / debtCashMax) * plotH
                    : 0;
                const cashH =
                  p.cashCr !== null && p.cashCr > 0 ? (p.cashCr / debtCashMax) * plotH : 0;
                const isSelected = idx === activeIdx;

                return (
                  <g
                    key={`p3-${p.label}-${idx}`}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={groupX}
                      y={padTop}
                      width={stepX}
                      height={plotH}
                      fill={isSelected ? 'rgba(59, 130, 246, 0.08)' : 'transparent'}
                    />
                    {p.totalDebtCr !== null && (
                      <rect
                        x={center - barW - 1}
                        y={baseLineY - debtH}
                        width={barW}
                        height={Math.max(1, debtH)}
                        rx={1}
                        fill="#F43F5E"
                        fillOpacity={isSelected ? 0.9 : 0.65}
                      />
                    )}
                    {p.cashCr !== null && (
                      <rect
                        x={center + 1}
                        y={baseLineY - cashH}
                        width={barW}
                        height={Math.max(1, cashH)}
                        rx={1}
                        fill="#0EA5E9"
                        fillOpacity={isSelected ? 0.9 : 0.65}
                      />
                    )}
                    <text
                      x={center}
                      y={height - 10}
                      textAnchor="middle"
                      className={`font-mono text-[9px] ${
                        isSelected ? 'fill-slate-100 font-semibold' : 'fill-slate-500'
                      }`}
                    >
                      {p.label.replace('FY', '')}
                    </text>
                  </g>
                );
              })}

              <path
                d={buildLinePath(
                  points.map((p) => p.rocePct),
                  returnMin,
                  returnMax,
                )}
                fill="none"
                stroke="#34D399"
                strokeWidth={1.75}
              />
              <path
                d={buildLinePath(
                  points.map((p) => p.roePct),
                  returnMin,
                  returnMax,
                )}
                fill="none"
                stroke="#A78BFA"
                strokeWidth={1.75}
                strokeDasharray="4 2"
              />

              <text
                x={width - padRight + 6}
                y={padTop + 4}
                className="fill-emerald-400/80 font-mono text-[9px]"
              >
                {returnMax}%
              </text>
              <text
                x={width - padRight + 6}
                y={padTop + plotH}
                className="fill-emerald-400/80 font-mono text-[9px]"
              >
                {returnMin}%
              </text>
            </svg>
          </div>
        </div>
      ) : null}
    </div>
  );
}
