import { RotateCcw, Calculator } from 'lucide-react';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Surface } from '../ui/Surface';
import type {
  ReportedValuationBenchmarks,
  ValuationInputAssumptions,
  ValuationScenarioDrivers,
  ValuationScenarioKey,
} from '../../types/valuation';
import { formatInrCrores, formatPercentage } from '../../utils/formatters';

interface AssumptionsAndDriversPanelProps {
  benchmarks: ReportedValuationBenchmarks;
  assumptions: ValuationInputAssumptions;
  activeScenario: ValuationScenarioKey;
  onActiveScenarioChange: (scenario: ValuationScenarioKey) => void;
  onAssumptionsChange: (next: ValuationInputAssumptions) => void;
  onResetToDefaults: () => void;
  onRecalculateNow: () => void;
  recalculating: boolean;
}

const SCENARIO_OPTIONS = [
  { value: 'CONSERVATIVE' as const, label: 'Conservative' },
  { value: 'BASE' as const, label: 'Base' },
  { value: 'OPTIMISTIC' as const, label: 'Optimistic' },
];

function parseNumericInput(raw: string): number | null {
  if (raw.trim() === '') return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function AssumptionsAndDriversPanel({
  benchmarks,
  assumptions,
  activeScenario,
  onActiveScenarioChange,
  onAssumptionsChange,
  onResetToDefaults,
  onRecalculateNow,
  recalculating,
}: AssumptionsAndDriversPanelProps) {
  const drivers = assumptions.scenarios[activeScenario];

  const updateDriver = <K extends keyof ValuationScenarioDrivers>(
    key: K,
    rawValue: string,
  ) => {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    onAssumptionsChange({
      ...assumptions,
      scenarios: {
        ...assumptions.scenarios,
        [activeScenario]: {
          ...drivers,
          [key]: parsed,
        },
      },
    });
  };

  const waccSpread = drivers.discountRatePct - drivers.terminalGrowthPct;
  const spreadInvalid = waccSpread <= 0.5;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Left: Reported Historical Figures (Verified) + Balance Sheet Bridge */}
      <Surface className="xl:col-span-5 p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-2 border-b border-slate-800/80 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded border border-emerald-800/70 bg-emerald-950/35 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                Verified Reported
              </span>
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Historical Statement Benchmarks
              </h3>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Source: {benchmarks.statementSource ?? 'No verified filing'} | Period:{' '}
              {benchmarks.latestFiscalYear ?? 'Unavailable'} (
              {benchmarks.accountingBasis ?? 'N/A'})
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800/60 py-1">
            <span className="text-slate-400">Revenue</span>
            <span className="font-mono tabular-nums text-slate-100">
              {formatInrCrores(benchmarks.reportedRevenueCr)}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/60 py-1">
            <span className="text-slate-400">Net Profit (PAT)</span>
            <span className="font-mono tabular-nums text-slate-100">
              {formatInrCrores(benchmarks.reportedPatCr)}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/60 py-1">
            <span className="text-slate-400">EBIT</span>
            <span className="font-mono tabular-nums text-slate-100">
              {formatInrCrores(benchmarks.reportedEbitCr)}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/60 py-1">
            <span className="text-slate-400">D&amp;A (Est.)</span>
            <span className="font-mono tabular-nums text-slate-100">
              {formatInrCrores(benchmarks.reportedDepreciationCr)}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/60 py-1">
            <span className="text-slate-400">Operating CF</span>
            <span className="font-mono tabular-nums text-slate-100">
              {formatInrCrores(benchmarks.reportedCfoCr)}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/60 py-1">
            <span className="text-slate-400">Latest FCF</span>
            <span
              className={`font-mono tabular-nums ${
                (benchmarks.reportedFcfCr ?? 0) < 0 ? 'text-red-300' : 'text-slate-100'
              }`}
            >
              {formatInrCrores(benchmarks.reportedFcfCr)}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/60 py-1">
            <span className="text-slate-400">5Y Rev CAGR</span>
            <span className="font-mono tabular-nums text-slate-200">
              {formatPercentage(benchmarks.historicalRevenueCagr5YPct)}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/60 py-1">
            <span className="text-slate-400">5Y Med. EBIT Margin</span>
            <span className="font-mono tabular-nums text-slate-200">
              {formatPercentage(benchmarks.historicalMedianOperatingMargin5YPct)}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/60 py-1">
            <span className="text-slate-400">5Y CapEx % Rev</span>
            <span className="font-mono tabular-nums text-slate-200">
              {formatPercentage(benchmarks.historicalCapexPctRevenue5YPct)}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/60 py-1">
            <span className="text-slate-400">5Y FCF / PAT</span>
            <span className="font-mono tabular-nums text-slate-200">
              {formatPercentage(benchmarks.historicalFcfConversion5YPct)}
            </span>
          </div>
        </div>

        {/* User Capital & Base Metric Overrides */}
        <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded border border-blue-800/70 bg-blue-950/35 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-blue-300">
                User Assumption
              </span>
              <span className="text-xs font-semibold text-slate-200">
                Shares, Net Debt &amp; Base Overrides
              </span>
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={assumptions.overrideBaseMetrics}
                onChange={(e) =>
                  onAssumptionsChange({
                    ...assumptions,
                    overrideBaseMetrics: e.target.checked,
                  })
                }
                className="h-3.5 w-3.5 rounded border-slate-700 bg-[#111620] text-blue-600 focus:ring-blue-500"
              />
              Override Base Revenue/PAT
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="block text-[11px] text-slate-400">
                Shares Outstanding (Cr)
              </span>
              <input
                type="number"
                step="0.01"
                aria-label="Shares Outstanding (Cr)"
                value={assumptions.sharesOutstandingCr ?? ''}
                placeholder="Unavailable"
                onChange={(e) =>
                  onAssumptionsChange({
                    ...assumptions,
                    sharesOutstandingCr: parseNumericInput(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-800 bg-[#111620] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="block text-[11px] text-slate-400">
                Target Margin of Safety (%)
              </span>
              <input
                type="number"
                step="1"
                min={0}
                max={75}
                aria-label="Target Margin of Safety (%)"
                value={assumptions.targetMarginOfSafetyPct}
                onChange={(e) => {
                  const val = parseNumericInput(e.target.value);
                  if (val !== null) {
                    onAssumptionsChange({ ...assumptions, targetMarginOfSafetyPct: val });
                  }
                }}
                className="w-full rounded border border-slate-800 bg-[#111620] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="block text-[11px] text-slate-400">Total Debt (INR Cr)</span>
              <input
                type="number"
                step="1"
                min={0}
                aria-label="Total Debt (INR Cr)"
                value={assumptions.totalDebtCr}
                onChange={(e) => {
                  const val = parseNumericInput(e.target.value);
                  if (val !== null) {
                    onAssumptionsChange({ ...assumptions, totalDebtCr: val });
                  }
                }}
                className="w-full rounded border border-slate-800 bg-[#111620] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="block text-[11px] text-slate-400">
                Cash &amp; Equivalents (INR Cr)
              </span>
              <input
                type="number"
                step="1"
                min={0}
                aria-label="Cash & Equivalents (INR Cr)"
                value={assumptions.cashAndEquivalentsCr}
                onChange={(e) => {
                  const val = parseNumericInput(e.target.value);
                  if (val !== null) {
                    onAssumptionsChange({ ...assumptions, cashAndEquivalentsCr: val });
                  }
                }}
                className="w-full rounded border border-slate-800 bg-[#111620] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>

            {assumptions.overrideBaseMetrics ? (
              <>
                <label className="block space-y-1">
                  <span className="block text-[11px] text-slate-400">
                    Override Base Revenue (Cr)
                  </span>
                  <input
                    type="number"
                    step="1"
                    aria-label="Override Base Revenue (Cr)"
                    value={assumptions.baseRevenueCr ?? ''}
                    placeholder="Enter revenue"
                    onChange={(e) =>
                      onAssumptionsChange({
                        ...assumptions,
                        baseRevenueCr: parseNumericInput(e.target.value),
                      })
                    }
                    className="w-full rounded border border-slate-800 bg-[#111620] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="block text-[11px] text-slate-400">
                    Override Base D&amp;A (Cr)
                  </span>
                  <input
                    type="number"
                    step="1"
                    aria-label="Override Base D&A (Cr)"
                    value={assumptions.baseDepreciationCr ?? ''}
                    placeholder="Optional"
                    onChange={(e) =>
                      onAssumptionsChange({
                        ...assumptions,
                        baseDepreciationCr: parseNumericInput(e.target.value),
                      })
                    }
                    className="w-full rounded border border-slate-800 bg-[#111620] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </label>
              </>
            ) : null}
          </div>
        </div>
      </Surface>

      {/* Right: Scenario Drivers Editor */}
      <Surface className="xl:col-span-7 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="rounded border border-blue-800/70 bg-blue-950/35 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-blue-300">
                User Assumption
              </span>
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Scenario Forecast Drivers
              </h3>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Configure Conservative, Base, and Optimistic growth, margin, reinvestment, and discount rate assumptions.
            </p>
          </div>
          <div className="shrink-0">
            <SegmentedControl
              options={SCENARIO_OPTIONS}
              value={activeScenario}
              onChange={onActiveScenarioChange}
              ariaLabel="Scenario assumption editor selector"
              size="sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block space-y-1">
            <span className="block text-[11px] text-slate-400">
              Revenue Growth Y1–5 (%)
            </span>
            <input
              type="number"
              step="0.5"
              aria-label="Revenue Growth Y1-5 (%)"
              value={drivers.revenueGrowthY1To5Pct}
              onChange={(e) => updateDriver('revenueGrowthY1To5Pct', e.target.value)}
              className="w-full rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="block text-[11px] text-slate-400">
              Revenue Growth Y6–10 (%)
            </span>
            <input
              type="number"
              step="0.5"
              aria-label="Revenue Growth Y6-10 (%)"
              value={drivers.revenueGrowthY6To10Pct}
              onChange={(e) => updateDriver('revenueGrowthY6To10Pct', e.target.value)}
              className="w-full rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="block text-[11px] text-slate-400">
              Operating Margin (EBIT %)
            </span>
            <input
              type="number"
              step="0.5"
              aria-label="Operating Margin (%)"
              value={drivers.operatingMarginPct}
              onChange={(e) => updateDriver('operatingMarginPct', e.target.value)}
              className="w-full rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="block text-[11px] text-slate-400">Effective Tax Rate (%)</span>
            <input
              type="number"
              step="0.5"
              aria-label="Effective Tax Rate (%)"
              value={drivers.taxRatePct}
              onChange={(e) => updateDriver('taxRatePct', e.target.value)}
              className="w-full rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="block text-[11px] text-slate-400">
              Reinvestment (% of Rev)
            </span>
            <input
              type="number"
              step="0.5"
              aria-label="Reinvestment (% of Revenue)"
              value={drivers.reinvestmentPctOfRevenue}
              onChange={(e) => updateDriver('reinvestmentPctOfRevenue', e.target.value)}
              className="w-full rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="block text-[11px] text-slate-400">
              Maint. CapEx (% of Rev)
            </span>
            <input
              type="number"
              step="0.5"
              aria-label="Maintenance CapEx (% of Revenue)"
              value={drivers.maintenanceCapexPctOfRevenue}
              onChange={(e) => updateDriver('maintenanceCapexPctOfRevenue', e.target.value)}
              className="w-full rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="block text-[11px] text-slate-400">
              Discount Rate / WACC (%)
            </span>
            <input
              type="number"
              step="0.25"
              aria-label="Discount Rate / WACC (%)"
              value={drivers.discountRatePct}
              onChange={(e) => updateDriver('discountRatePct', e.target.value)}
              className={`w-full rounded border bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:outline-none ${
                spreadInvalid
                  ? 'border-red-600 focus:border-red-500'
                  : 'border-slate-800 focus:border-blue-500'
              }`}
            />
          </label>

          <label className="block space-y-1">
            <span className="block text-[11px] text-slate-400">
              Terminal Growth Rate (%)
            </span>
            <input
              type="number"
              step="0.25"
              aria-label="Terminal Growth Rate (%)"
              value={drivers.terminalGrowthPct}
              onChange={(e) => updateDriver('terminalGrowthPct', e.target.value)}
              className={`w-full rounded border bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:outline-none ${
                spreadInvalid
                  ? 'border-red-600 focus:border-red-500'
                  : 'border-slate-800 focus:border-blue-500'
              }`}
            />
          </label>

          <label className="block space-y-1">
            <span className="block text-[11px] text-slate-400">
              Justified P/E Multiple (x)
            </span>
            <input
              type="number"
              step="1"
              aria-label="Justified P/E Multiple (x)"
              value={drivers.justifiedPeMultiple}
              onChange={(e) => updateDriver('justifiedPeMultiple', e.target.value)}
              className="w-full rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-t border-slate-800/80 pt-3">
          <div className="text-[11px] text-slate-400">
            {spreadInvalid ? (
              <span className="text-red-300 font-medium">
                Invalid spread ({waccSpread.toFixed(2)}%): Discount rate must exceed terminal growth by more than 0.50%.
              </span>
            ) : (
              <span>
                Discount − Terminal Spread:{' '}
                <span className="font-mono text-slate-200">{waccSpread.toFixed(2)}%</span> (Gordon Growth guard ≥ 0.51%)
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onResetToDefaults}
              className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 hover:text-white transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Reported Benchmarks
            </button>
            <button
              type="button"
              onClick={onRecalculateNow}
              disabled={recalculating}
              className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
            >
              <Calculator className="h-3.5 w-3.5" />
              Recalculate Model
            </button>
          </div>
        </div>
      </Surface>
    </div>
  );
}
