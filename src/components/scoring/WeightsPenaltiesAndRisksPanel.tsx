import { AlertOctagon, RotateCcw, Sliders, Sparkles } from 'lucide-react';
import { Surface } from '../ui/Surface';
import type {
  AiScoringExplanation,
  InvestmentScoreEvaluation,
  ScoringWeightsConfig,
} from '../../types/investmentScoring';
import { DEFAULT_SCORING_WEIGHTS } from '../../utils/investmentScoring';

interface WeightsPenaltiesAndRisksPanelProps {
  weights: ScoringWeightsConfig;
  onWeightsChange: (next: ScoringWeightsConfig) => void;
  onApplyWeights: () => void;
  onResetWeights: () => void;
  recalculating: boolean;
  weightError: string | null;
  evaluation: InvestmentScoreEvaluation;
  aiExplanation: AiScoringExplanation | null;
  aiLoading: boolean;
  aiError: string | null;
  onRequestAiExplanation: () => void;
}

export function WeightsPenaltiesAndRisksPanel({
  weights,
  onWeightsChange,
  onApplyWeights,
  onResetWeights,
  recalculating,
  weightError,
  evaluation,
  aiExplanation,
  aiLoading,
  aiError,
  onRequestAiExplanation,
}: WeightsPenaltiesAndRisksPanelProps) {
  const totalWeight =
    weights.businessQualityPct +
    weights.financialStrengthPct +
    weights.valuationAttractivenessPct;
  const sumValid = Math.abs(totalWeight - 100) <= 0.05;

  return (
    <div className="space-y-4">
      {/* 1. Configurable Weights & Risk Penalties Ledger */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Surface className="xl:col-span-5 p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-blue-300" />
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Configurable Composite Weights
              </h3>
            </div>
            <span
              className={`font-mono text-xs tabular-nums ${
                sumValid ? 'text-emerald-300' : 'text-red-300'
              }`}
            >
              Sum: {totalWeight.toFixed(0)}%
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <label className="block space-y-1">
              <span className="block text-[11px] text-slate-400">Business Quality (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                step={5}
                aria-label="Business Quality Weight (%)"
                value={weights.businessQualityPct}
                onChange={(e) =>
                  onWeightsChange({
                    ...weights,
                    businessQualityPct: Number(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="block text-[11px] text-slate-400">Financial Strength (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                step={5}
                aria-label="Financial Strength Weight (%)"
                value={weights.financialStrengthPct}
                onChange={(e) =>
                  onWeightsChange({
                    ...weights,
                    financialStrengthPct: Number(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="block text-[11px] text-slate-400">Valuation (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                step={5}
                aria-label="Valuation Attractiveness Weight (%)"
                value={weights.valuationAttractivenessPct}
                onChange={(e) =>
                  onWeightsChange({
                    ...weights,
                    valuationAttractivenessPct: Number(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>
          </div>

          {!sumValid || weightError ? (
            <div className="rounded border border-red-800/80 bg-red-950/35 px-3 py-2 text-xs text-red-200">
              {weightError ?? `Pillar weights must total exactly 100% (currently ${totalWeight}%).`}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onResetWeights}
              className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset ({DEFAULT_SCORING_WEIGHTS.businessQualityPct}/{DEFAULT_SCORING_WEIGHTS.financialStrengthPct}/{DEFAULT_SCORING_WEIGHTS.valuationAttractivenessPct})
            </button>
            <button
              type="button"
              disabled={!sumValid || recalculating}
              onClick={onApplyWeights}
              className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {recalculating ? 'Evaluating...' : 'Apply Custom Weights'}
            </button>
          </div>
        </Surface>

        {/* Governance, Financial-Risk & Data-Coverage Penalties */}
        <Surface className="xl:col-span-7 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
            <div className="flex items-center gap-2">
              <AlertOctagon className="h-4 w-4 text-red-300" />
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Governance &amp; Financial-Risk Penalties
              </h3>
            </div>
            <span className="font-mono text-xs tabular-nums text-red-300">
              Total Deduction: -{evaluation.totalPenaltyPoints.toFixed(1)} pts
            </span>
          </div>

          {evaluation.penalties.length === 0 ? (
            <div className="rounded border border-emerald-800/60 bg-emerald-950/20 px-3.5 py-4 text-xs text-emerald-200">
              Zero active governance, leverage, cash-flow, or insufficient-data penalties deducted from this company’s composite score.
            </div>
          ) : (
            <div className="space-y-2">
              {evaluation.penalties.map((pen) => (
                <div
                  key={pen.code}
                  className="rounded border border-red-900/60 bg-[#0B0F14] px-3.5 py-2.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-slate-100">
                      <span className="rounded border border-red-800/80 bg-red-950/40 px-1.5 py-0.5 font-mono text-[10px] text-red-300">
                        {pen.category}
                      </span>
                      <span>{pen.title}</span>
                    </div>
                    <span className="font-mono font-semibold tabular-nums text-red-300">
                      -{pen.pointsDeducted} pts
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{pen.rationale}</p>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {/* 2. Key Strengths, Weaknesses & Investment Risks */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Surface className="p-4 space-y-2.5">
          <h3 className="font-display text-sm font-semibold text-emerald-300 border-b border-slate-800/80 pb-2">
            Key Strengths ({evaluation.strengths.length})
          </h3>
          {evaluation.strengths.length === 0 ? (
            <p className="text-xs text-slate-400">No criteria currently score ≥78/100.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {evaluation.strengths.map((item, idx) => (
                <li key={`str-${idx}`} className="rounded border border-slate-800/80 bg-[#0B0F14] p-2.5 space-y-0.5">
                  <div className="font-semibold text-slate-100">{item.title}</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{item.evidence}</p>
                </li>
              ))}
            </ul>
          )}
        </Surface>

        <Surface className="p-4 space-y-2.5">
          <h3 className="font-display text-sm font-semibold text-amber-200 border-b border-slate-800/80 pb-2">
            Key Weaknesses ({evaluation.weaknesses.length})
          </h3>
          {evaluation.weaknesses.length === 0 ? (
            <p className="text-xs text-slate-400">No sub-criteria scored below 55/100.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {evaluation.weaknesses.map((item, idx) => (
                <li key={`wk-${idx}`} className="rounded border border-slate-800/80 bg-[#0B0F14] p-2.5 space-y-0.5">
                  <div className="font-semibold text-slate-100">{item.title}</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{item.evidence}</p>
                </li>
              ))}
            </ul>
          )}
        </Surface>

        <Surface className="p-4 space-y-2.5">
          <h3 className="font-display text-sm font-semibold text-red-300 border-b border-slate-800/80 pb-2">
            Investment Risks ({evaluation.investmentRisks.length})
          </h3>
          {evaluation.investmentRisks.length === 0 ? (
            <p className="text-xs text-slate-400">No material risk penalties or governance red flags identified.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {evaluation.investmentRisks.map((item, idx) => (
                <li key={`risk-${idx}`} className="rounded border border-slate-800/80 bg-[#0B0F14] p-2.5 space-y-0.5">
                  <div className="font-semibold text-slate-100">{item.title}</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{item.evidence}</p>
                </li>
              ))}
            </ul>
          )}
        </Surface>
      </div>

      {/* 3. Optional Gemini AI Score Explanation (Strictly Read-Only Commentary) */}
      <Surface className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800/80 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded border border-purple-800/70 bg-purple-950/35 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-purple-300">
                AI Explanation Only
              </span>
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Score Findings Synthesis (Gemini)
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Explains the deterministic scores above in plain analytical language. AI never alters pillar scores, penalties, or ratings.
            </p>
          </div>
          <button
            type="button"
            disabled={aiLoading}
            onClick={onRequestAiExplanation}
            className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-500 hover:text-white disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-purple-300" />
            {aiLoading ? 'Generating Explanation...' : 'Explain Deterministic Scores'}
          </button>
        </div>

        {aiError ? (
          <div className="rounded border border-amber-800/70 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
            {aiError}
          </div>
        ) : null}

        {aiExplanation ? (
          <div className="space-y-3 text-xs">
            <div className="rounded border border-slate-800 bg-[#0B0F14] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-semibold text-slate-200">Executive Summary</span>
                <span className="font-mono">
                  {aiExplanation.model} · Locked Score: {aiExplanation.immutableScoreStamp.compositeScore.toFixed(1)} ({aiExplanation.immutableScoreStamp.rating})
                </span>
              </div>
              <p className="text-slate-200 leading-relaxed">{aiExplanation.executiveSummary}</p>
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              <div className="rounded border border-slate-800 bg-[#0B0F14] p-3 space-y-1">
                <div className="font-semibold text-slate-200">Business Quality</div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {aiExplanation.pillarCommentary.businessQuality}
                </p>
              </div>
              <div className="rounded border border-slate-800 bg-[#0B0F14] p-3 space-y-1">
                <div className="font-semibold text-slate-200">Financial Strength</div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {aiExplanation.pillarCommentary.financialStrength}
                </p>
              </div>
              <div className="rounded border border-slate-800 bg-[#0B0F14] p-3 space-y-1">
                <div className="font-semibold text-slate-200">Valuation Attractiveness</div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {aiExplanation.pillarCommentary.valuationAttractiveness}
                </p>
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#0B0F14] p-3 space-y-1">
              <div className="font-semibold text-slate-200">Verdict &amp; Risk Justification</div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {aiExplanation.verdictJustification} {aiExplanation.keyRiskNarrative}
              </p>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-500">
            Click &ldquo;Explain Deterministic Scores&rdquo; if Gemini server integration is configured to generate an explanatory summary grounded strictly in these scores.
          </div>
        )}
      </Surface>
    </div>
  );
}
