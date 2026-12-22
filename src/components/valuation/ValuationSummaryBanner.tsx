import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Surface } from '../ui/Surface';
import type {
  CashFlowReliabilityFlag,
  FreeCashFlowAnalysisSummary,
  ValuationCalculationResult,
  ValuationMethodology,
  ValuationVerdict,
} from '../../types/valuation';
import { formatInrCrores, formatInrPerShare, formatPercentage } from '../../utils/formatters';

interface ValuationSummaryBannerProps {
  primaryMethodology: ValuationMethodology;
  onMethodologyChange: (methodology: ValuationMethodology) => void;
  targetMarginOfSafetyPct: number;
  sharesOutstandingCr: number | null;
  calculation: ValuationCalculationResult;
  fcfAnalysis: FreeCashFlowAnalysisSummary;
  recalculating: boolean;
}

const METHODOLOGY_OPTIONS = [
  { value: 'DCF' as const, label: 'DCF (FCFF)' },
  { value: 'OWNER_EARNINGS' as const, label: 'Owner Earnings' },
  { value: 'EARNINGS_BASED' as const, label: 'Earnings (P/E)' },
];

function getVerdictPresentation(verdict: ValuationVerdict): {
  label: string;
  toneClass: string;
  Icon: typeof CheckCircle2;
} {
  switch (verdict) {
    case 'UNDERVALUED':
      return {
        label: 'UNDERVALUED',
        toneClass: 'border-emerald-800/80 bg-emerald-950/40 text-emerald-300',
        Icon: TrendingUp,
      };
    case 'FAIRLY_VALUED':
      return {
        label: 'FAIRLY VALUED',
        toneClass: 'border-amber-800/80 bg-amber-950/35 text-amber-200',
        Icon: Scale,
      };
    case 'OVERVALUED':
      return {
        label: 'OVERVALUED',
        toneClass: 'border-red-800/80 bg-red-950/40 text-red-300',
        Icon: TrendingDown,
      };
    case 'UNAVAILABLE':
    default:
      return {
        label: 'UNAVAILABLE',
        toneClass: 'border-slate-700 bg-slate-900/70 text-slate-300',
        Icon: HelpCircle,
      };
  }
}

function getFlagToneClass(flag: CashFlowReliabilityFlag): string {
  switch (flag.severity) {
    case 'RISK':
      return 'border-red-800/70 bg-red-950/30 text-red-200';
    case 'WATCH':
      return 'border-amber-800/70 bg-amber-950/25 text-amber-200';
    case 'POSITIVE':
      return 'border-emerald-800/60 bg-emerald-950/20 text-emerald-200';
    case 'UNAVAILABLE':
    default:
      return 'border-slate-700 bg-slate-900/70 text-slate-300';
  }
}

function formatShortDate(iso: string | null): string {
  if (!iso) return 'Unavailable';
  return iso.replace('T', ' ').slice(0, 16);
}

export function ValuationSummaryBanner({
  primaryMethodology,
  onMethodologyChange,
  targetMarginOfSafetyPct,
  sharesOutstandingCr,
  calculation,
  fcfAnalysis,
  recalculating,
}: ValuationSummaryBannerProps) {
  const base = calculation.scenarios.BASE;
  const conservative = calculation.scenarios.CONSERVATIVE;
  const optimistic = calculation.scenarios.OPTIMISTIC;

  const verdictUi = getVerdictPresentation(base.primaryVerdict);
  const VerdictIcon = verdictUi.Icon;

  const baseOutcome =
    primaryMethodology === 'DCF'
      ? base.dcf
      : primaryMethodology === 'OWNER_EARNINGS'
        ? base.ownerEarnings
        : base.earningsBased;

  return (
    <div className="space-y-4">
      <Surface className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-slate-800/80 pb-4">
          <div className="space-y-1">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Primary Intrinsic Valuation Engine
            </div>
            <p className="text-xs text-slate-400">
              Deterministic calculations computed server-side from verified historical statements and explicit analyst assumptions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {recalculating ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-blue-300 font-mono">
                <Clock className="h-3.5 w-3.5 animate-spin" />
                Recalculating...
              </span>
            ) : null}
            <SegmentedControl
              options={METHODOLOGY_OPTIONS}
              value={primaryMethodology}
              onChange={onMethodologyChange}
              ariaLabel="Primary valuation methodology"
              size="sm"
            />
          </div>
        </div>

        {!calculation.valid && calculation.validationErrors.length > 0 ? (
          <div
            role="alert"
            className="rounded-md border border-red-800/80 bg-red-950/35 px-4 py-3 text-xs text-red-200 space-y-1"
          >
            <div className="flex items-center gap-2 font-semibold text-red-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Invalid Valuation Assumptions — Calculation Halted
            </div>
            <ul className="list-disc pl-5 space-y-0.5 text-red-200/90">
              {calculation.validationErrors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {/* 1. Intrinsic Value */}
          <div className="rounded-md border border-slate-800/90 bg-[#0B0F14] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              <span>Base Intrinsic Value</span>
              <span className="font-mono text-slate-500">{primaryMethodology}</span>
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-slate-100">
              {base.primaryIntrinsicValuePerShareInr !== null
                ? formatInrPerShare(base.primaryIntrinsicValuePerShareInr)
                : 'Unavailable'}
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums">
              Range:{' '}
              {conservative.primaryIntrinsicValuePerShareInr !== null &&
              optimistic.primaryIntrinsicValuePerShareInr !== null
                ? `${formatInrPerShare(conservative.primaryIntrinsicValuePerShareInr)} – ${formatInrPerShare(optimistic.primaryIntrinsicValuePerShareInr)}`
                : 'Unavailable'}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              Equity Value:{' '}
              {baseOutcome.equityValueCr !== null
                ? formatInrCrores(baseOutcome.equityValueCr)
                : 'Unavailable'}
            </div>
          </div>

          {/* 2. Market Price & Provenance */}
          <div className="rounded-md border border-slate-800/90 bg-[#0B0F14] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              <span>Current Market Price</span>
              <span className="font-mono text-slate-300 border border-slate-700 rounded px-1.5 py-0.5 text-[10px]">
                {calculation.priceDataTier}
              </span>
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-slate-100">
              {calculation.currentPriceInr !== null
                ? formatInrPerShare(calculation.currentPriceInr)
                : 'Unavailable'}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              Source: {calculation.marketDataSource ?? 'No market feed linked'}
            </div>
            <div className="text-[11px] text-slate-500 font-mono">
              Price Date: {formatShortDate(calculation.marketDataUpdatedAt)}
            </div>
          </div>

          {/* 3. Margin of Safety & Verdict */}
          <div className="rounded-md border border-slate-800/90 bg-[#0B0F14] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              <span>Margin of Safety</span>
              <span className="font-mono text-slate-500 tabular-nums">
                Target ≥ {targetMarginOfSafetyPct}%
              </span>
            </div>
            <div className="flex items-baseline gap-2.5">
              <span
                className={`font-mono text-2xl font-semibold tabular-nums ${
                  base.primaryMarginOfSafetyPct === null
                    ? 'text-slate-400'
                    : base.primaryMarginOfSafetyPct >= targetMarginOfSafetyPct
                      ? 'text-emerald-300'
                      : base.primaryMarginOfSafetyPct >= -10
                        ? 'text-amber-200'
                        : 'text-red-300'
                }`}
              >
                {base.primaryMarginOfSafetyPct !== null
                  ? formatPercentage(base.primaryMarginOfSafetyPct, { signed: true })
                  : 'Unavailable'}
              </span>
            </div>
            <div className="pt-0.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold tracking-wide ${verdictUi.toneClass}`}
              >
                <VerdictIcon className="h-3.5 w-3.5 shrink-0" />
                {verdictUi.label}
              </span>
            </div>
            <div className="text-[11px] text-slate-500">
              MoS = (Intrinsic − Market Price) / Intrinsic
            </div>
          </div>

          {/* 4. Balance Sheet Bridge & Timestamp */}
          <div className="rounded-md border border-slate-800/90 bg-[#0B0F14] p-3.5 space-y-1.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Capital & Calculation Stamp
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs pt-0.5">
              <span className="text-slate-400">Net Debt:</span>
              <span className="text-right font-mono tabular-nums text-slate-200">
                {calculation.netDebtCr !== null ? formatInrCrores(calculation.netDebtCr) : '—'}
              </span>
              <span className="text-slate-400">Diluted Shares:</span>
              <span className="text-right font-mono tabular-nums text-slate-200">
                {sharesOutstandingCr !== null ? `${sharesOutstandingCr.toFixed(2)} Cr` : 'Unavailable'}
              </span>
              <span className="text-slate-400">Terminal Wt:</span>
              <span className="text-right font-mono tabular-nums text-slate-200">
                {baseOutcome.terminalValueWeightPct !== null
                  ? `${baseOutcome.terminalValueWeightPct.toFixed(1)}%`
                  : '—'}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 font-mono pt-0.5">
              Computed: {formatShortDate(calculation.calculatedAt)} UTC
            </div>
          </div>
        </div>

        <div className="text-[11px] text-slate-500 border-t border-slate-800/70 pt-2.5 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Formula summary: {baseOutcome.statusNote}
          </span>
          <span className="shrink-0 text-slate-400">
            Analytical model only — never a guarantee of future returns.
          </span>
        </div>
      </Surface>

      {/* Cash Flow Reliability Flags */}
      {fcfAnalysis.flags.length > 0 ? (
        <Surface className="p-4 space-y-2.5">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Free Cash Flow Reliability Diagnostics
            </div>
            <div className="text-[11px] font-mono text-slate-400 tabular-nums">
              5Y Avg FCF:{' '}
              {fcfAnalysis.averageFcf5YCr !== null
                ? formatInrCrores(fcfAnalysis.averageFcf5YCr)
                : 'Unavailable'}{' '}
              | Negative FCF Years: {fcfAnalysis.negativeFcfYears}/{fcfAnalysis.yearsAvailable}
            </div>
          </div>
          <div
            className={`grid grid-cols-1 gap-2.5 ${
              fcfAnalysis.flags.length > 1 ? 'md:grid-cols-2' : ''
            }`}
          >
            {fcfAnalysis.flags.map((flag) => (
              <div
                key={flag.code}
                className={`rounded-md border px-3 py-2.5 text-xs space-y-1 ${getFlagToneClass(flag)}`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span>{flag.title}</span>
                  <span className="font-mono text-[10px] uppercase tracking-wider opacity-85">
                    {flag.severity}
                  </span>
                </div>
                <p className="text-[11px] opacity-90 leading-relaxed">{flag.detail}</p>
              </div>
            ))}
          </div>
        </Surface>
      ) : null}
    </div>
  );
}
