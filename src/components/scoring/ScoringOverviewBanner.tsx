import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Scale,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import { Surface } from '../ui/Surface';
import type {
  InvestmentRating,
  InvestmentScoreEvaluation,
  PillarScoreSummary,
} from '../../types/investmentScoring';

interface ScoringOverviewBannerProps {
  evaluation: InvestmentScoreEvaluation;
  recalculating: boolean;
}

function getRatingPresentation(rating: InvestmentRating): {
  toneClass: string;
  barClass: string;
  Icon: typeof Award;
} {
  switch (rating) {
    case 'Strong':
      return {
        toneClass: 'border-emerald-800/80 bg-emerald-950/45 text-emerald-300',
        barClass: 'bg-emerald-500',
        Icon: Award,
      };
    case 'Good':
      return {
        toneClass: 'border-blue-800/80 bg-blue-950/45 text-blue-300',
        barClass: 'bg-blue-500',
        Icon: ShieldCheck,
      };
    case 'Average':
      return {
        toneClass: 'border-amber-800/80 bg-amber-950/35 text-amber-200',
        barClass: 'bg-amber-500',
        Icon: Scale,
      };
    case 'Weak':
      return {
        toneClass: 'border-orange-800/80 bg-orange-950/40 text-orange-300',
        barClass: 'bg-orange-500',
        Icon: AlertTriangle,
      };
    case 'Avoid':
      return {
        toneClass: 'border-red-800/80 bg-red-950/45 text-red-300',
        barClass: 'bg-red-500',
        Icon: ShieldAlert,
      };
  }
}

function getPillarBarClass(score: number, coverage: number): string {
  if (coverage < 50) return 'bg-slate-600';
  if (score >= 75) return 'bg-emerald-500';
  if (score >= 55) return 'bg-blue-500';
  if (score >= 40) return 'bg-amber-500';
  return 'bg-red-500';
}

function PillarCard({ pillar }: { pillar: PillarScoreSummary }) {
  return (
    <div className="rounded-md border border-slate-800/90 bg-[#0B0F14] p-3.5 space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">
        <span>{pillar.title}</span>
        <span className="font-mono text-slate-500 tabular-nums">
          Wt {pillar.overallWeightPct}%
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <div className="font-mono text-2xl font-semibold tabular-nums text-slate-100">
          {pillar.score.toFixed(1)}
          <span className="text-xs font-normal text-slate-500"> / 100</span>
        </div>
        <div className="font-mono text-xs tabular-nums text-blue-300">
          +{pillar.weightedContribution.toFixed(1)} pts
        </div>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full transition-all duration-300 ${getPillarBarClass(
            pillar.score,
            pillar.availableWeightPct,
          )}`}
          style={{ width: `${Math.min(100, Math.max(0, pillar.score))}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
        <span>Data Coverage: {pillar.availableWeightPct.toFixed(0)}%</span>
        {pillar.missingWeightPct > 0 ? (
          <span className="text-amber-300">
            Missing: {pillar.missingWeightPct.toFixed(0)}% (0 pts)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-emerald-400">
            <CheckCircle2 className="h-3 w-3" /> Full
          </span>
        )}
      </div>
    </div>
  );
}

export function ScoringOverviewBanner({
  evaluation,
  recalculating,
}: ScoringOverviewBannerProps) {
  const ratingUi = getRatingPresentation(evaluation.rating);
  const RatingIcon = ratingUi.Icon;

  return (
    <div className="space-y-4">
      <Surface className="p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Overall Composite & Rating */}
          <div className="lg:col-span-4 rounded-md border border-slate-800/90 bg-[#0B0F14] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              <span>Overall Investment Score</span>
              {recalculating ? (
                <span className="font-mono text-blue-300">Updating...</span>
              ) : (
                <span className="font-mono text-slate-500">
                  {evaluation.accountingBasis}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="font-mono text-3xl font-semibold tabular-nums text-slate-100">
                {evaluation.compositeScore.toFixed(1)}
                <span className="text-sm font-normal text-slate-500"> / 100</span>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-semibold tracking-wide ${ratingUi.toneClass}`}
              >
                <RatingIcon className="h-3.5 w-3.5 shrink-0" />
                {evaluation.rating}
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-all duration-300 ${ratingUi.barClass}`}
                style={{ width: `${Math.min(100, Math.max(0, evaluation.compositeScore))}%` }}
              />
            </div>

            <div className="text-[11px] font-mono tabular-nums text-slate-400 flex flex-wrap items-center justify-between gap-2">
              <span>
                Raw {evaluation.rawWeightedComposite.toFixed(1)} − Penalties{' '}
                {evaluation.totalPenaltyPoints.toFixed(1)}
              </span>
              <span>Coverage {evaluation.overallDataCoveragePct.toFixed(0)}%</span>
            </div>

            {evaluation.ratingCappedReason ? (
              <div className="rounded border border-amber-800/70 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200 leading-snug">
                {evaluation.ratingCappedReason}
              </div>
            ) : null}
          </div>

          {/* 3 Independent Pillar Scorecards */}
          <div className="lg:col-span-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <PillarCard pillar={evaluation.businessQuality} />
            <PillarCard pillar={evaluation.financialStrength} />
            <PillarCard pillar={evaluation.valuationAttractiveness} />
          </div>
        </div>

        <div className="border-t border-slate-800/70 pt-2.5 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between text-[11px] text-slate-500">
          <span>
            100% deterministic calculation. Missing metrics score 0 points and reduce data coverage; AI never alters numeric scores.
          </span>
          <span className="font-mono shrink-0">
            Evaluated: {evaluation.evaluatedAt.replace('T', ' ').slice(0, 16)} UTC
          </span>
        </div>
      </Surface>

      {/* Data Coverage & Freshness Warnings */}
      {evaluation.dataQualityFlags.length > 0 ? (
        <Surface className="p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-200">
            <TrendingDown className="h-4 w-4 text-amber-300" />
            Data Completeness &amp; Freshness Flags
          </div>
          <div
            className={`grid grid-cols-1 gap-2.5 ${
              evaluation.dataQualityFlags.length > 1 ? 'md:grid-cols-2' : ''
            }`}
          >
            {evaluation.dataQualityFlags.map((flag) => (
              <div
                key={flag.code}
                className={`rounded border px-3 py-2 text-xs space-y-0.5 ${
                  flag.severity === 'RISK'
                    ? 'border-red-800/70 bg-red-950/30 text-red-200'
                    : 'border-amber-800/70 bg-amber-950/25 text-amber-200'
                }`}
              >
                <div className="font-semibold">{flag.title}</div>
                <p className="text-[11px] opacity-90">{flag.detail}</p>
              </div>
            ))}
          </div>
        </Surface>
      ) : null}
    </div>
  );
}
