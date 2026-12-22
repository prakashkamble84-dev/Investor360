import { ChevronDown, ChevronRight } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Surface } from '../ui/Surface';
import type {
  ComponentDataStatus,
  InvestmentScoreEvaluation,
  ScoreComponentDetail,
  ScorePillarKey,
} from '../../types/investmentScoring';

interface PillarBreakdownAndInspectorProps {
  evaluation: InvestmentScoreEvaluation;
}

type PillarFilterTab = 'ALL' | ScorePillarKey;

const PILLAR_TABS = [
  { value: 'ALL' as const, label: 'All Criteria (17)' },
  { value: 'BUSINESS_QUALITY' as const, label: 'Business Quality (6)' },
  { value: 'FINANCIAL_STRENGTH' as const, label: 'Financial Strength (6)' },
  { value: 'VALUATION_ATTRACTIVENESS' as const, label: 'Valuation (5)' },
];

function getStatusBadgeClass(status: ComponentDataStatus): string {
  switch (status) {
    case 'VERIFIED':
      return 'border-emerald-800/70 bg-emerald-950/30 text-emerald-300';
    case 'PARTIAL':
      return 'border-blue-800/70 bg-blue-950/30 text-blue-300';
    case 'OUTDATED':
      return 'border-amber-800/70 bg-amber-950/30 text-amber-200';
    case 'MISSING':
      return 'border-red-800/70 bg-red-950/30 text-red-300';
  }
}

function getPillarShortLabel(pillar: ScorePillarKey): string {
  switch (pillar) {
    case 'BUSINESS_QUALITY':
      return 'Business Quality';
    case 'FINANCIAL_STRENGTH':
      return 'Financial Strength';
    case 'VALUATION_ATTRACTIVENESS':
      return 'Valuation';
  }
}

export function PillarBreakdownAndInspector({
  evaluation,
}: PillarBreakdownAndInspectorProps) {
  const [activeTab, setActiveTab] = useState<PillarFilterTab>('ALL');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const visibleComponents = useMemo(() => {
    const all: ScoreComponentDetail[] = [
      ...evaluation.businessQuality.components,
      ...evaluation.financialStrength.components,
      ...evaluation.valuationAttractiveness.components,
    ];
    if (activeTab === 'ALL') return all;
    return all.filter((c) => c.pillar === activeTab);
  }, [evaluation, activeTab]);

  return (
    <Surface className="p-4 sm:p-5 space-y-4">
      <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-100">
            Transparent Weighted Criteria &amp; Evidence Inspector
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Click any scoring criterion row to inspect its deterministic formula rationale, source period, and verified filing evidence.
          </p>
        </div>
        <div className="shrink-0">
          <SegmentedControl
            options={PILLAR_TABS}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="Filter scoring components by pillar"
            size="sm"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="py-2 pr-2 text-left font-medium">Criterion</th>
              <th className="py-2 px-2 text-left font-medium">Pillar</th>
              <th className="py-2 px-2 text-left font-medium">Observed Metric / Rating</th>
              <th className="py-2 px-2 text-right font-medium">Weight</th>
              <th className="py-2 px-2 text-right font-medium">Score / 100</th>
              <th className="py-2 px-2 text-right font-medium">Weighted Pts</th>
              <th className="py-2 pl-2 text-right font-medium">Data Status</th>
            </tr>
          </thead>
          <tbody>
            {visibleComponents.map((comp) => {
              const isExpanded = expandedKey === comp.key;
              return (
                <Fragment key={comp.key}>
                  <tr
                    onClick={() => setExpandedKey(isExpanded ? null : comp.key)}
                    className={`border-b border-slate-800/60 cursor-pointer transition-colors ${
                      isExpanded ? 'bg-blue-950/20' : 'hover:bg-slate-900/45'
                    }`}
                  >
                    <td className="py-2.5 pr-2 font-medium text-slate-100">
                      <div className="flex items-center gap-1.5">
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 text-blue-300 shrink-0" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                        )}
                        <span>{comp.title}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-[11px] text-slate-400 whitespace-nowrap">
                      {getPillarShortLabel(comp.pillar)}
                    </td>
                    <td className="py-2.5 px-2 text-slate-300 max-w-[260px] truncate">
                      {comp.rawMetricDisplay}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                      {comp.weightWithinPillarPct}%
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right font-mono tabular-nums font-semibold ${
                        comp.score === null
                          ? 'text-slate-500'
                          : comp.score >= 75
                            ? 'text-emerald-300'
                            : comp.score >= 55
                              ? 'text-blue-300'
                              : comp.score >= 40
                                ? 'text-amber-200'
                                : 'text-red-300'
                      }`}
                    >
                      {comp.score !== null ? comp.score.toFixed(1) : 'Missing (0)'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                      +{comp.weightedContribution.toFixed(2)}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${getStatusBadgeClass(
                          comp.dataStatus,
                        )}`}
                      >
                        {comp.dataStatus}
                      </span>
                    </td>
                  </tr>

                  {isExpanded ? (
                    <tr className="border-b border-slate-800 bg-[#0B0F14]">
                      <td colSpan={7} className="px-4 py-3 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                          <span>
                            Source:{' '}
                            <span className="text-slate-200">
                              {comp.sourceRef ?? 'No verified source linked'}
                            </span>
                          </span>
                          <span className="font-mono">
                            Period / Date: {comp.sourceDate ?? 'Unavailable'}
                          </span>
                        </div>
                        <p className="text-slate-200 leading-relaxed">{comp.rationale}</p>
                        {comp.evidenceItems.length > 0 ? (
                          <div className="space-y-1 pt-1">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Supporting Evidence
                            </div>
                            <ul className="list-disc pl-5 space-y-1 text-[11px] text-slate-300">
                              {comp.evidenceItems.map((ev, i) => (
                                <li key={`${comp.key}-ev-${i}`}>{ev}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </Surface>
  );
}
