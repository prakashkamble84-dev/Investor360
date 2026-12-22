import { AlertTriangle, ArrowUpRight, ShieldAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  RiskRadarAlert,
  RiskRadarSignalType,
  RiskRadarSummary,
} from '../../types/smartAssistant';
import { RISK_SIGNAL_LABELS } from '../../utils/smartAssistantEngine';
import { EmptyState } from '../ui/EmptyState';
import { SectionHeader } from '../ui/SectionHeader';
import { Surface } from '../ui/Surface';

const SEVERITY_TEXT_CLASS = {
  CRITICAL: 'text-rose-400',
  HIGH: 'text-amber-300',
  MEDIUM: 'text-sky-300',
  LOW: 'text-slate-300',
} as const;

interface RiskRadarPanelProps {
  alerts: RiskRadarAlert[];
  summary: RiskRadarSummary;
  onInspectCompany?: (companyId: string) => void;
}

export function RiskRadarPanel({
  alerts,
  summary,
  onInspectCompany,
}: RiskRadarPanelProps) {
  const [filterSignal, setFilterSignal] = useState<'ALL' | RiskRadarSignalType>('ALL');

  const filtered = useMemo(
    () =>
      filterSignal === 'ALL'
        ? alerts
        : alerts.filter((alert) => alert.signalType === filterSignal),
    [alerts, filterSignal],
  );

  const signalKeys = Object.keys(RISK_SIGNAL_LABELS) as RiskRadarSignalType[];

  return (
    <div className="space-y-4">
      <Surface className="p-4 sm:p-5">
        <SectionHeader
          title="Risk Radar"
          description="Deterministic monitoring across declining profitability, rising debt, promoter pledging, governance concerns, and deteriorating cash flow. Missing disclosures are skipped rather than treated as zero."
        />

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-3 border-t border-slate-800/80 pt-4">
          {signalKeys.map((key) => {
            const count = summary.bySignal[key] ?? 0;
            const active = filterSignal === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilterSignal(active ? 'ALL' : key)}
                className={`rounded-md border px-3 py-2.5 text-left transition-colors ${
                  active
                    ? 'border-blue-500/70 bg-blue-500/10'
                    : 'border-slate-800/90 bg-[#0B0F14] hover:border-slate-700'
                }`}
              >
                <div className="text-[11px] font-medium text-slate-400 truncate">
                  {RISK_SIGNAL_LABELS[key]}
                </div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
                  {count}
                </div>
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-xs text-slate-400 font-mono tabular-nums">
          Critical: {summary.criticalCount} · High: {summary.highCount} · Medium:{' '}
          {summary.mediumCount} · Skipped missing-data pairs: {summary.missingDataChecks}
          {filterSignal !== 'ALL' ? (
            <>
              {' · '}
              <button
                type="button"
                onClick={() => setFilterSignal('ALL')}
                className="text-blue-300 hover:text-blue-200 underline"
              >
                Clear filter
              </button>
            </>
          ) : null}
        </p>
      </Surface>

      <Surface className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="No active Risk Radar flags in this filter"
            description="No verified filings crossed deterioration thresholds for the selected risk category. Verify missing-data counts above to confirm disclosure coverage."
          />
        ) : (
          <div className="divide-y divide-slate-800/80">
            {filtered.map((alert) => (
              <div
                key={alert.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between hover:bg-slate-800/25 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <AlertTriangle
                      className={`h-3.5 w-3.5 shrink-0 ${SEVERITY_TEXT_CLASS[alert.severity]}`}
                    />
                    <span className={`font-mono font-semibold ${SEVERITY_TEXT_CLASS[alert.severity]}`}>
                      {alert.severity}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="font-mono font-semibold text-slate-100">
                      {alert.tickerLabel}
                    </span>
                    <span className="text-slate-400">{alert.companyName}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-300">{alert.signalLabel}</span>
                    <span className="text-slate-600">·</span>
                    <span className="font-mono text-[11px] text-emerald-300">
                      Verified Fact
                    </span>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">{alert.explanation}</p>
                  <p className="text-xs font-mono tabular-nums text-slate-400">
                    Prior: {alert.priorValueLabel} → Current: {alert.currentValueLabel} (
                    {alert.changeLabel}) · Source: {alert.dataSource}
                    {alert.observedAt ? ` · ${alert.observedAt.slice(0, 10)}` : ''}
                  </p>
                </div>

                {onInspectCompany ? (
                  <button
                    type="button"
                    onClick={() => onInspectCompany(alert.companyId)}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1 self-start rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                  >
                    Inspect
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}
