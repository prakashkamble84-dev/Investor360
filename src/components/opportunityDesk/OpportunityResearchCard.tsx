import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Edit3,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import type { OpportunityRecord } from '../../types/opportunityDesk';
import {
  canDeleteOpportunity,
  getCategoryMeta,
  HORIZON_LABELS,
  RISK_LABELS,
  STATUS_LABELS,
} from '../../utils/opportunityDeskEngine';
import { Surface } from '../ui/Surface';

interface OpportunityResearchCardProps {
  opportunity: OpportunityRecord;
  compact?: boolean;
  onOpenStatusModal: (opportunity: OpportunityRecord) => void;
  onOpenAssistant: (opportunity: OpportunityRecord) => void;
  onEditResearch: (opportunity: OpportunityRecord) => void;
  onDiscardDraft?: (opportunity: OpportunityRecord) => void;
  onJumpToModule: (
    opportunity: OpportunityRecord,
    target: 'company-research' | 'financial-analysis' | 'intrinsic-valuation' | 'investment-scoring',
  ) => void;
}

function formatInr(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Unavailable';
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Unavailable';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(0);
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'Unavailable';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function riskColorClass(risk: OpportunityRecord['riskLevel']): string {
  if (risk === 'LOW') return 'text-emerald-400';
  if (risk === 'MEDIUM') return 'text-amber-300';
  if (risk === 'HIGH') return 'text-orange-400';
  return 'text-red-400';
}

function statusColorClass(status: OpportunityRecord['status']): string {
  if (status === 'ACTIVE') return 'text-emerald-400';
  if (status === 'NEW') return 'text-blue-300';
  if (status === 'UNDER_REVIEW') return 'text-amber-300';
  if (status === 'DOWNGRADED') return 'text-orange-400';
  if (status === 'EXITED') return 'text-slate-300';
  return 'text-red-400';
}

export function OpportunityResearchCard({
  opportunity,
  compact = false,
  onOpenStatusModal,
  onOpenAssistant,
  onEditResearch,
  onDiscardDraft,
  onJumpToModule,
}: OpportunityResearchCardProps) {
  const [expanded, setExpanded] = useState(!compact);
  const categoryMeta = getCategoryMeta(opportunity.category);
  const ticker = opportunity.nseSymbol
    ? `NSE: ${opportunity.nseSymbol}`
    : opportunity.bseScripCode
      ? `BSE: ${opportunity.bseScripCode}`
      : opportunity.isin;

  const deletable = canDeleteOpportunity(opportunity);
  const hasWarnings = opportunity.dataWarnings.length > 0 || opportunity.missingFields.length > 0;
  const valRange =
    opportunity.valuation.intrinsicValueLowInr !== null &&
    opportunity.valuation.intrinsicValueHighInr !== null
      ? `${formatInr(opportunity.valuation.intrinsicValueLowInr)} – ${formatInr(opportunity.valuation.intrinsicValueHighInr)}`
      : 'Insufficient data';

  return (
    <Surface className="p-4 sm:p-5 space-y-4">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-slate-400">
            <span className="font-mono text-slate-300">{ticker}</span>
            <span aria-hidden="true">·</span>
            <span>{categoryMeta.shortLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{HORIZON_LABELS[opportunity.horizon]}</span>
            <span aria-hidden="true">·</span>
            <span className={riskColorClass(opportunity.riskLevel)}>
              {RISK_LABELS[opportunity.riskLevel]}
            </span>
            <span aria-hidden="true">·</span>
            <span className={statusColorClass(opportunity.status)}>
              {STATUS_LABELS[opportunity.status]}
            </span>
          </div>

          <h3 className="font-display text-base font-semibold tracking-tight text-slate-100 leading-snug">
            {opportunity.companyName}
          </h3>

          <p className="text-xs text-slate-400">
            {opportunity.sector}
            {opportunity.industry && opportunity.industry !== opportunity.sector
              ? ` · ${opportunity.industry}`
              : ''}
            {opportunity.rankPosition !== null ? ` · Rank #${opportunity.rankPosition}` : ''}
          </p>
        </div>

        <div className="shrink-0 sm:text-right">
          <div className="font-mono text-lg font-semibold text-slate-100 tabular-nums">
            {formatInr(opportunity.lastPriceInr)}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
            {opportunity.priceDataTier} · {formatDate(opportunity.marketDataUpdatedAt)}
          </div>
          {opportunity.marketDataSource ? (
            <div className="text-[11px] text-slate-500">
              Source: {opportunity.marketDataSource}
            </div>
          ) : null}
        </div>
      </div>

      {/* Deterministic 3-Pillar Scores + Valuation Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 border-y border-slate-800/80 py-3">
        <div>
          <div className="text-[11px] text-slate-500">Business Quality</div>
          <div className="mt-0.5 font-mono text-sm font-semibold text-slate-100 tabular-nums">
            {formatScore(opportunity.scores.businessQualityScore)}
            <span className="text-slate-500 font-normal">/100</span>
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Financial Strength</div>
          <div className="mt-0.5 font-mono text-sm font-semibold text-slate-100 tabular-nums">
            {formatScore(opportunity.scores.financialStrengthScore)}
            <span className="text-slate-500 font-normal">/100</span>
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Valuation Score</div>
          <div className="mt-0.5 font-mono text-sm font-semibold text-slate-100 tabular-nums">
            {formatScore(opportunity.scores.valuationAttractivenessScore)}
            <span className="text-slate-500 font-normal">/100</span>
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Margin of Safety</div>
          <div
            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
              opportunity.valuation.marginOfSafetyPct === null
                ? 'text-slate-400'
                : opportunity.valuation.marginOfSafetyPct >= 15
                  ? 'text-emerald-400'
                  : opportunity.valuation.marginOfSafetyPct >= 0
                    ? 'text-amber-300'
                    : 'text-red-400'
            }`}
          >
            {formatPct(opportunity.valuation.marginOfSafetyPct)}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <div className="text-[11px] text-slate-500">Fair Value Range</div>
          <div className="mt-0.5 font-mono text-xs font-medium text-slate-200 tabular-nums">
            {valRange}
          </div>
        </div>
      </div>

      {/* Thesis Summary */}
      <div className="space-y-1.5">
        <div className="text-xs font-medium text-slate-300">Investment Thesis</div>
        <p className="text-sm text-slate-300 leading-relaxed">{opportunity.thesisSummary}</p>
      </div>

      {/* Honest Data Warnings / Missing Fields */}
      {hasWarnings ? (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-xs text-amber-200/90">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
          <div className="space-y-0.5 min-w-0">
            {opportunity.dataWarnings.map((w) => (
              <div key={w.code}>
                <span className="font-medium text-amber-200">{w.title}:</span>{' '}
                <span className="text-amber-200/80">{w.detail}</span>
              </div>
            ))}
            {opportunity.missingFields.length > 0 ? (
              <div className="text-amber-200/75">
                Unavailable fields: {opportunity.missingFields.join(', ')}.
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Expandable Evidence, Triggers, Risks, and Invalidation */}
      {expanded ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Supporting Evidence
            </div>
            {opportunity.supportingEvidence.length > 0 ? (
              <ul className="space-y-1 text-xs text-slate-300 leading-relaxed list-disc list-inside">
                {opportunity.supportingEvidence.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">No verified evidence bullets recorded yet.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Growth Triggers
            </div>
            {opportunity.growthTriggers.length > 0 ? (
              <ul className="space-y-1 text-xs text-slate-300 leading-relaxed list-disc list-inside">
                {opportunity.growthTriggers.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">No specific triggers recorded yet.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-orange-300/90">
              Key Risks
            </div>
            {opportunity.keyRisks.length > 0 ? (
              <ul className="space-y-1 text-xs text-slate-300 leading-relaxed list-disc list-inside">
                {opportunity.keyRisks.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">Review risks before approving.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-red-300/90">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Thesis Invalidation Conditions</span>
            </div>
            {opportunity.invalidationConditions.length > 0 ? (
              <ul className="space-y-1 text-xs text-slate-300 leading-relaxed list-disc list-inside">
                {opportunity.invalidationConditions.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">Define explicit exit/invalidation conditions.</p>
            )}
          </div>

          {/* Transparent Filter Criteria Table */}
          {opportunity.criterionChecks.length > 0 ? (
            <div className="md:col-span-2 pt-2 border-t border-slate-800/80">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-2">
                Deterministic Discovery Checks · Rank Score {opportunity.rankScore.toFixed(1)}/100
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-500">
                      <th className="py-1.5 pr-4 font-medium">Criterion</th>
                      <th className="py-1.5 pr-4 font-medium">Actual</th>
                      <th className="py-1.5 pr-4 font-medium">Rule</th>
                      <th className="py-1.5 font-medium">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {opportunity.criterionChecks.map((check) => (
                      <tr key={check.key}>
                        <td className="py-1.5 pr-4 text-slate-300">{check.label}</td>
                        <td className="py-1.5 pr-4 font-mono tabular-nums text-slate-200">
                          {check.actualValue}
                        </td>
                        <td className="py-1.5 pr-4 text-slate-400">{check.thresholdLabel}</td>
                        <td
                          className={`py-1.5 font-mono text-[11px] ${
                            check.outcome === 'PASS'
                              ? 'text-emerald-400'
                              : check.outcome === 'FAIL'
                                ? 'text-red-400'
                                : 'text-amber-300'
                          }`}
                        >
                          {check.outcome}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* Published Track-Record Line */}
          {opportunity.isPublished ? (
            <div className="md:col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 pt-2 border-t border-slate-800/80">
              <span>
                Published:{' '}
                <strong className="font-mono text-slate-200">
                  {formatDate(opportunity.originalPublishedAt)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Entry:{' '}
                <strong className="font-mono text-slate-200 tabular-nums">
                  {formatInr(opportunity.originalEntryPriceInr)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Return ({opportunity.performance.performanceType}):{' '}
                <strong
                  className={`font-mono tabular-nums ${
                    opportunity.performance.absoluteReturnPct === null
                      ? 'text-slate-400'
                      : opportunity.performance.absoluteReturnPct >= 0
                        ? 'text-emerald-400'
                        : 'text-red-400'
                  }`}
                >
                  {formatPct(opportunity.performance.absoluteReturnPct)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Benchmark ({opportunity.performance.benchmarkSymbol}):{' '}
                <strong className="font-mono text-slate-300 tabular-nums">
                  {opportunity.performance.benchmarkReturnPct !== null
                    ? formatPct(opportunity.performance.benchmarkReturnPct)
                    : 'Unavailable'}
                </strong>
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenStatusModal(opportunity)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-blue-500 ${
              opportunity.status === 'NEW' && !opportunity.isPublished
                ? 'bg-blue-600 text-white hover:bg-blue-500'
                : 'border border-slate-700 bg-[#0B0F14] text-slate-200 hover:bg-slate-800'
            }`}
          >
            {opportunity.status === 'NEW' && !opportunity.isPublished
              ? 'Review & Approve'
              : 'Update Status'}
          </button>

          <button
            type="button"
            onClick={() => onOpenAssistant(opportunity)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            <Sparkles className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
            <span>AI Research Brief</span>
          </button>

          <button
            type="button"
            onClick={() => onEditResearch(opportunity)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-transparent px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800/60 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit Thesis</span>
          </button>

          {deletable && onDiscardDraft ? (
            <button
              type="button"
              onClick={() => onDiscardDraft(opportunity)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-transparent px-2.5 py-1.5 text-xs text-slate-400 hover:border-red-500/40 hover:text-red-300 focus-visible:outline-2 focus-visible:outline-red-500"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Discard Draft</span>
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
          <button
            type="button"
            onClick={() => onJumpToModule(opportunity, 'company-research')}
            className="inline-flex items-center gap-0.5 hover:text-blue-300"
          >
            Profile <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onJumpToModule(opportunity, 'financial-analysis')}
            className="inline-flex items-center gap-0.5 hover:text-blue-300"
          >
            Financials <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onJumpToModule(opportunity, 'intrinsic-valuation')}
            className="inline-flex items-center gap-0.5 hover:text-blue-300"
          >
            Valuation <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onJumpToModule(opportunity, 'investment-scoring')}
            className="inline-flex items-center gap-0.5 hover:text-blue-300"
          >
            Scoring <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 ml-1 text-slate-300 hover:text-slate-100"
            aria-expanded={expanded}
          >
            {expanded ? (
              <>
                Less <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                Details <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Research Timestamp Footer */}
      <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>Last research update: {formatDate(opportunity.lastResearchUpdatedAt)}</span>
        <span>
          {opportunity.fiscalYear ? `Financials: ${opportunity.fiscalYear}` : 'Financials: Unavailable'}
          {opportunity.accountingBasis ? ` (${opportunity.accountingBasis})` : ''}
        </span>
      </div>
    </Surface>
  );
}
