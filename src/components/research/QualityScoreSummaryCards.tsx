import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-react';
import type {
  EvidenceConfidenceLevel,
  GovernancePenaltyItem,
  PillarScoreResult,
} from '../../types/companyResearch';
import { Surface } from '../ui/Surface';

interface QualityScoreSummaryCardsProps {
  businessQuality: PillarScoreResult;
  managementQuality: PillarScoreResult;
  penaltiesApplied: GovernancePenaltyItem[];
  latestFilingDate: string | null;
  lastAssessedAt: string | null;
}

function getScoreToneClass(score: number | null): string {
  if (score === null) return 'text-slate-400';
  if (score >= 75) return 'text-emerald-400';
  if (score >= 55) return 'text-blue-300';
  if (score >= 40) return 'text-amber-300';
  return 'text-red-400';
}

function getConfidenceClass(conf: EvidenceConfidenceLevel | 'UNAVAILABLE'): string {
  switch (conf) {
    case 'HIGH':
      return 'border-emerald-800/70 bg-emerald-950/30 text-emerald-300';
    case 'MEDIUM':
      return 'border-blue-800/70 bg-blue-950/30 text-blue-300';
    case 'LOW':
      return 'border-amber-800/70 bg-amber-950/30 text-amber-300';
    case 'UNAVAILABLE':
      return 'border-slate-700 bg-slate-900/70 text-slate-400';
  }
}

function PillarCard({ pillar }: { pillar: PillarScoreResult }) {
  const isScored = pillar.status === 'SCORED' && pillar.score !== null;
  const pctFill = isScored && pillar.score !== null ? Math.max(0, Math.min(100, pillar.score)) : 0;

  return (
    <Surface className="p-4 sm:p-5 flex flex-col justify-between gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            {pillar.pillar === 'BUSINESS_QUALITY' ? 'Pillar A · 7 Criteria' : 'Pillar B · 5 Governance Criteria'}
          </p>
          <h2 className="mt-1 font-display text-base font-semibold text-slate-100">
            {pillar.label}
          </h2>
        </div>

        <span
          className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap ${getConfidenceClass(pillar.confidenceLevel)}`}
        >
          Confidence: {pillar.confidenceLevel}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-4">
        <div className="flex items-baseline gap-2">
          {isScored && pillar.score !== null ? (
            <>
              <span
                className={`font-mono text-3xl sm:text-4xl font-semibold tabular-nums ${getScoreToneClass(pillar.score)}`}
              >
                {pillar.score.toFixed(1)}
              </span>
              <span className="font-mono text-sm text-slate-500">/ 100</span>
            </>
          ) : (
            <span className="font-mono text-2xl font-semibold text-slate-400">
              Unavailable
            </span>
          )}
        </div>

        <div className="text-right font-mono text-xs text-slate-400 tabular-nums">
          <div>
            Coverage: {pillar.coveredWeightPct}% / {pillar.totalWeightPct}%
          </div>
          <div className="text-[11px] text-slate-500">
            {pillar.scoredCriteriaCount}/{pillar.totalCriteriaCount} criteria evidenced
          </div>
        </div>
      </div>

      <div>
        <div className="h-1.5 w-full overflow-hidden rounded bg-slate-800/90">
          <div
            className={`h-full transition-all ${
              !isScored
                ? 'bg-slate-700'
                : (pillar.score ?? 0) >= 75
                  ? 'bg-emerald-500'
                  : (pillar.score ?? 0) >= 55
                    ? 'bg-blue-500'
                    : (pillar.score ?? 0) >= 40
                      ? 'bg-amber-500'
                      : 'bg-red-500'
            }`}
            style={{ width: `${pctFill}%` }}
          />
        </div>
        <p className="mt-2.5 text-xs text-slate-400 leading-relaxed">{pillar.statusReason}</p>
        {isScored && pillar.rawWeightedScore !== null && pillar.penaltyDeducted > 0 ? (
          <div className="mt-2 font-mono text-[11px] text-amber-300 tabular-nums">
            Pre-penalty weighted score: {pillar.rawWeightedScore.toFixed(1)} −{' '}
            {pillar.penaltyDeducted} governance penalty pts = {pillar.score?.toFixed(1)}
          </div>
        ) : null}
      </div>
    </Surface>
  );
}

export function QualityScoreSummaryCards({
  businessQuality,
  managementQuality,
  penaltiesApplied,
  latestFilingDate,
  lastAssessedAt,
}: QualityScoreSummaryCardsProps) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PillarCard pillar={businessQuality} />
        <PillarCard pillar={managementQuality} />
      </div>

      {/* Transparent Governance Penalty Ledger & Methodology Strip */}
      <Surface className="p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-800/80">
          <div className="flex items-center gap-2">
            {penaltiesApplied.length > 0 ? (
              <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Governance Penalty Ledger & Scoring Transparency
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-slate-400">
            <span>Latest Evidence: {latestFilingDate ?? 'Unavailable'}</span>
            <span>
              Last Assessed:{' '}
              {lastAssessedAt ? lastAssessedAt.replace('T', ' ').slice(0, 16) : 'Uncommitted'}
            </span>
          </div>
        </div>

        {penaltiesApplied.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400 leading-relaxed">
            No governance penalty deductions triggered (0 pts deducted). Insufficient evidence across{' '}
            <span className="font-mono text-slate-300">&lt; 60%</span> of a pillar&apos;s weight
            automatically renders the score as{' '}
            <span className="font-mono text-slate-200">Unavailable</span> rather than zero.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {penaltiesApplied.map((penalty) => (
              <div
                key={penalty.code}
                className="rounded border border-red-900/50 bg-red-950/20 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-red-200">
                    <AlertTriangle className="h-3.5 w-3.5 text-red-400 shrink-0" aria-hidden="true" />
                    {penalty.label}
                  </span>
                  <span className="font-mono font-semibold text-red-300 tabular-nums shrink-0">
                    -{penalty.pointsDeducted} pts
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">{penalty.basis}</p>
                {penalty.sourceDate ? (
                  <p className="mt-1 font-mono text-[10px] text-slate-400">
                    Filing Date: {penalty.sourceDate}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}
