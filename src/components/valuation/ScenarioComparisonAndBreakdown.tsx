import { useState } from 'react';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Surface } from '../ui/Surface';
import type {
  FreeCashFlowAnalysisSummary,
  ValuationCalculationResult,
  ValuationMethodology,
  ValuationScenarioKey,
} from '../../types/valuation';
import { formatInrCrores, formatInrPerShare, formatPercentage } from '../../utils/formatters';

interface ScenarioComparisonAndBreakdownProps {
  calculation: ValuationCalculationResult;
  fcfAnalysis: FreeCashFlowAnalysisSummary;
  activeScenario: ValuationScenarioKey;
  onActiveScenarioChange: (scenario: ValuationScenarioKey) => void;
  primaryMethodology: ValuationMethodology;
  sharesOutstandingCr: number | null;
  totalDebtCr: number;
  cashAndEquivalentsCr: number;
}

type ScheduleTab = 'projections' | 'historical-fcf';

const SCHEDULE_TABS = [
  { value: 'projections' as const, label: '10Y Model Projections' },
  { value: 'historical-fcf' as const, label: 'Historical FCF & Owner Earnings' },
];

export function ScenarioComparisonAndBreakdown({
  calculation,
  fcfAnalysis,
  activeScenario,
  onActiveScenarioChange,
  primaryMethodology,
  sharesOutstandingCr,
  totalDebtCr,
  cashAndEquivalentsCr,
}: ScenarioComparisonAndBreakdownProps) {
  const [scheduleTab, setScheduleTab] = useState<ScheduleTab>('projections');

  const scenarioKeys: ValuationScenarioKey[] = ['CONSERVATIVE', 'BASE', 'OPTIMISTIC'];
  const selectedScenarioResult = calculation.scenarios[activeScenario];
  const selectedOutcome =
    primaryMethodology === 'DCF'
      ? selectedScenarioResult.dcf
      : primaryMethodology === 'OWNER_EARNINGS'
        ? selectedScenarioResult.ownerEarnings
        : selectedScenarioResult.earningsBased;

  return (
    <div className="space-y-4">
      {/* 1. Scenario Comparison + Enterprise-to-Equity Bridge */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Surface className="xl:col-span-7 p-4 sm:p-5 space-y-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Scenario Comparison Matrix
            </h3>
            <span className="text-[11px] text-slate-400">
              Click any scenario row to inspect its 10-year calculation bridge
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-2 text-left font-medium">Scenario</th>
                  <th className="py-2 px-1.5 text-right font-medium">Rev G</th>
                  <th className="py-2 px-1.5 text-right font-medium">WACC / g</th>
                  <th className="py-2 px-1.5 text-right font-medium">DCF</th>
                  <th className="py-2 px-1.5 text-right font-medium">Owner E.</th>
                  <th className="py-2 px-1.5 text-right font-medium">P/E Fair</th>
                  <th className="py-2 pl-1.5 text-right font-medium">MoS</th>
                </tr>
              </thead>
              <tbody>
                {scenarioKeys.map((key) => {
                  const row = calculation.scenarios[key];
                  const isSelected = key === activeScenario;
                  return (
                    <tr
                      key={key}
                      onClick={() => onActiveScenarioChange(key)}
                      className={`border-b border-slate-800/70 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-950/25 text-slate-100'
                          : 'hover:bg-slate-900/50 text-slate-300'
                      }`}
                    >
                      <td className="py-2.5 pr-2 font-medium whitespace-nowrap">
                        <span>{row.label}</span>
                      </td>
                      <td className="py-2.5 px-1.5 text-right font-mono tabular-nums">
                        {row.drivers.revenueGrowthY1To5Pct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {row.drivers.discountRatePct.toFixed(1)}% /{' '}
                        {row.drivers.terminalGrowthPct.toFixed(1)}%
                      </td>
                      <td
                        className={`py-2.5 px-1.5 text-right font-mono tabular-nums ${
                          primaryMethodology === 'DCF' ? 'font-semibold text-slate-100' : ''
                        }`}
                      >
                        {formatInrPerShare(row.dcf.intrinsicValuePerShareInr)}
                      </td>
                      <td
                        className={`py-2.5 px-1.5 text-right font-mono tabular-nums ${
                          primaryMethodology === 'OWNER_EARNINGS'
                            ? 'font-semibold text-slate-100'
                            : ''
                        }`}
                      >
                        {formatInrPerShare(row.ownerEarnings.intrinsicValuePerShareInr)}
                      </td>
                      <td
                        className={`py-2.5 px-1.5 text-right font-mono tabular-nums ${
                          primaryMethodology === 'EARNINGS_BASED'
                            ? 'font-semibold text-slate-100'
                            : ''
                        }`}
                      >
                        {formatInrPerShare(row.earningsBased.intrinsicValuePerShareInr)}
                      </td>
                      <td
                        className={`py-2.5 pl-1.5 text-right font-mono tabular-nums ${
                          row.primaryMarginOfSafetyPct === null
                            ? 'text-slate-400'
                            : row.primaryMarginOfSafetyPct >= 20
                              ? 'text-emerald-300'
                              : row.primaryMarginOfSafetyPct >= -10
                                ? 'text-amber-200'
                                : 'text-red-300'
                        }`}
                      >
                        {row.primaryMarginOfSafetyPct !== null
                          ? formatPercentage(row.primaryMarginOfSafetyPct, { signed: true })
                          : 'Unavailable'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>

        {/* Enterprise-to-Equity Valuation Bridge */}
        <Surface className="xl:col-span-5 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Enterprise-to-Equity Bridge
            </h3>
            <span className="font-mono text-[11px] text-slate-400">
              {selectedScenarioResult.label} • {selectedOutcome.label}
            </span>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between py-1 border-b border-slate-800/50">
              <span className="text-slate-400">PV of 10-Year Forecast Flows</span>
              <span className="font-mono tabular-nums text-slate-200">
                {formatInrCrores(selectedOutcome.pvForecastFlowsCr)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-800/50">
              <span className="text-slate-400">
                PV of Terminal Value{' '}
                {selectedOutcome.terminalValueWeightPct !== null
                  ? `(${selectedOutcome.terminalValueWeightPct.toFixed(1)}% of EV)`
                  : ''}
              </span>
              <span className="font-mono tabular-nums text-slate-200">
                {formatInrCrores(selectedOutcome.pvTerminalValueCr)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-800/50">
              <span className="text-slate-300 font-medium">Enterprise / Operating Value</span>
              <span className="font-mono tabular-nums text-slate-100 font-medium">
                {formatInrCrores(selectedOutcome.enterpriseValueCr)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-800/50">
              <span className="text-slate-400">Less: Total Debt</span>
              <span className="font-mono tabular-nums text-red-300/90">
                -{formatInrCrores(totalDebtCr)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-800/50">
              <span className="text-slate-400">Add: Cash &amp; Equivalents</span>
              <span className="font-mono tabular-nums text-emerald-300/90">
                +{formatInrCrores(cashAndEquivalentsCr)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-800/80">
              <span className="text-slate-200 font-semibold">Implied Equity Value</span>
              <span className="font-mono tabular-nums text-slate-100 font-semibold">
                {formatInrCrores(selectedOutcome.equityValueCr)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-800/50">
              <span className="text-slate-400">Divided by Diluted Shares</span>
              <span className="font-mono tabular-nums text-slate-200">
                {sharesOutstandingCr !== null ? `${sharesOutstandingCr.toFixed(2)} Cr` : 'Unavailable'}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1.5">
              <span className="text-slate-100 font-semibold">Intrinsic Value / Share</span>
              <span className="font-mono text-base tabular-nums font-semibold text-blue-300">
                {selectedOutcome.intrinsicValuePerShareInr !== null
                  ? formatInrPerShare(selectedOutcome.intrinsicValuePerShareInr)
                  : 'Unavailable'}
              </span>
            </div>
          </div>
        </Surface>
      </div>

      {/* 2. 10-Year Projection Breakdown / Historical FCF Schedule */}
      <Surface className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800/80 pb-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-100">
              {scheduleTab === 'projections'
                ? `${selectedScenarioResult.label} Scenario — 10-Year Deterministic Cash Flow Schedule`
                : 'Verified Historical Free Cash Flow & Owner Earnings'}
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {scheduleTab === 'projections'
                ? 'Values in INR Crores. FCFF = NOPAT − Reinvestment; Owner Earnings = NOPAT + D&A − Maintenance CapEx − Incremental Working Capital.'
                : 'Values in INR Crores derived strictly from reported financial statements (missing inputs remain —).'}
            </p>
          </div>
          <SegmentedControl
            options={SCHEDULE_TABS}
            value={scheduleTab}
            onChange={setScheduleTab}
            ariaLabel="Cash flow schedule view"
            size="sm"
          />
        </div>

        {scheduleTab === 'projections' ? (
          selectedScenarioResult.projections.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              10-year projections are unavailable until valid base revenue, share count, and discount/terminal spread inputs are present.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 text-left font-medium">Horizon</th>
                    <th className="py-2 text-right font-medium">Revenue</th>
                    <th className="py-2 text-right font-medium">EBIT</th>
                    <th className="py-2 text-right font-medium">NOPAT</th>
                    <th className="py-2 text-right font-medium">Reinvest.</th>
                    <th className="py-2 text-right font-medium">FCFF</th>
                    <th className="py-2 text-right font-medium">PV (FCFF)</th>
                    <th className="py-2 text-right font-medium">Owner Earn.</th>
                    <th className="py-2 text-right font-medium">PV (OE)</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedScenarioResult.projections.map((p) => (
                    <tr
                      key={p.yearNumber}
                      className="border-b border-slate-800/60 hover:bg-slate-900/40"
                    >
                      <td className="py-2 font-mono text-slate-300">{p.fiscalLabel}</td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-200">
                        {p.revenueCr.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-300">
                        {p.ebitCr.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-300">
                        {p.nopatCr.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-400">
                        {p.reinvestmentCr.toLocaleString('en-IN')}
                      </td>
                      <td
                        className={`py-2 text-right font-mono tabular-nums font-medium ${
                          p.fcffCr < 0 ? 'text-red-300' : 'text-slate-100'
                        }`}
                      >
                        {p.fcffCr.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-blue-300">
                        {p.pvOfFcffCr.toLocaleString('en-IN')}
                      </td>
                      <td
                        className={`py-2 text-right font-mono tabular-nums ${
                          p.ownerEarningsCr < 0 ? 'text-red-300' : 'text-slate-200'
                        }`}
                      >
                        {p.ownerEarningsCr.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-300">
                        {p.pvOfOwnerEarningsCr.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : fcfAnalysis.history.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            No historical annual statements available for Free Cash Flow analysis.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 text-left font-medium">Fiscal Year</th>
                  <th className="py-2 text-right font-medium">Revenue</th>
                  <th className="py-2 text-right font-medium">PAT</th>
                  <th className="py-2 text-right font-medium">CFO</th>
                  <th className="py-2 text-right font-medium">CapEx</th>
                  <th className="py-2 text-right font-medium">Free Cash Flow</th>
                  <th className="py-2 text-right font-medium">FCF Margin</th>
                  <th className="py-2 text-right font-medium">FCF / PAT</th>
                  <th className="py-2 text-right font-medium">Est. Owner Earn.</th>
                </tr>
              </thead>
              <tbody>
                {fcfAnalysis.history.map((h) => (
                  <tr
                    key={h.fiscalYear}
                    className="border-b border-slate-800/60 hover:bg-slate-900/40"
                  >
                    <td className="py-2 font-mono text-slate-200">{h.fiscalYear}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-300">
                      {h.revenueCr !== null ? h.revenueCr.toLocaleString('en-IN') : '—'}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-300">
                      {h.patCr !== null ? h.patCr.toLocaleString('en-IN') : '—'}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-300">
                      {h.cfoCr !== null ? h.cfoCr.toLocaleString('en-IN') : '—'}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-400">
                      {h.capexCr !== null ? h.capexCr.toLocaleString('en-IN') : '—'}
                    </td>
                    <td
                      className={`py-2 text-right font-mono tabular-nums font-medium ${
                        h.freeCashFlowCr === null
                          ? 'text-slate-500'
                          : h.freeCashFlowCr < 0
                            ? 'text-red-300'
                            : 'text-emerald-300'
                      }`}
                    >
                      {h.freeCashFlowCr !== null ? h.freeCashFlowCr.toLocaleString('en-IN') : '—'}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-300">
                      {h.fcfMarginPct !== null ? `${h.fcfMarginPct.toFixed(1)}%` : '—'}
                    </td>
                    <td
                      className={`py-2 text-right font-mono tabular-nums ${
                        h.fcfToPatPct !== null && h.fcfToPatPct < 60
                          ? 'text-amber-300'
                          : 'text-slate-300'
                      }`}
                    >
                      {h.fcfToPatPct !== null ? `${h.fcfToPatPct.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-200">
                      {h.ownerEarningsEstCr !== null
                        ? h.ownerEarningsEstCr.toLocaleString('en-IN')
                        : '—'}
                    </td>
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
