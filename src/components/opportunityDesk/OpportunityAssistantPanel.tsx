import { AlertCircle, Loader2, Sparkles, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type {
  OpportunityAiAssistantBrief,
  OpportunityRecord,
} from '../../types/opportunityDesk';

interface OpportunityAssistantPanelProps {
  opportunity: OpportunityRecord;
  geminiConfigured: boolean;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onAsk: (question: string) => Promise<OpportunityAiAssistantBrief | void>;
}

export function OpportunityAssistantPanel({
  opportunity,
  geminiConfigured,
  loading,
  error,
  onClose,
  onAsk,
}: OpportunityAssistantPanelProps) {
  const [question, setQuestion] = useState(
    'Summarize the verified evidence, highlight missing data or governance risks, and list priority questions to investigate before approval.',
  );

  const brief = opportunity.aiBrief;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onAsk(question);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`AI Research Assistant for ${opportunity.companyName}`}
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg border border-slate-800 bg-[#111620] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-blue-400" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                AI Research Brief — {opportunity.companyName}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Server-side Gemini explains verified data only. Scores, valuation math, and publishing
              decisions remain strictly deterministic and owner-controlled.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI research assistant"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!geminiConfigured ? (
          <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-xs text-amber-200/90">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
            <div>
              Gemini server integration is currently <strong>UNCONFIGURED</strong>. Set{' '}
              <code className="font-mono">GEMINI_API_KEY</code> on the server environment to enable
              AI interpretation briefs. No fabricated AI output is displayed.
            </div>
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="opp-ai-question" className="block text-xs font-medium text-slate-300">
              Research Question (grounded in verified dossier JSON)
            </label>
            <textarea
              id="opp-ai-question"
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="text-[11px] text-slate-500">
              No buy/sell commands · Zero fabricated figures
            </div>
            <button
              type="submit"
              disabled={loading || !geminiConfigured}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Analyzing Verified Data...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Generate Brief</span>
                </>
              )}
            </button>
          </div>
        </form>

        {error ? (
          <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        ) : null}

        {brief ? (
          <div className="space-y-4 border-t border-slate-800 pt-4">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-300">
                AI Interpretation Summary
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">{brief.summary}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-400">
                  Verified Highlights
                </div>
                <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside leading-relaxed">
                  {brief.verifiedHighlights.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                  Questions Requiring Investigation
                </div>
                <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside leading-relaxed">
                  {brief.questionsToInvestigate.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-red-300">
                Risks & Watch Items
              </div>
              <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside leading-relaxed">
                {brief.keyRisksAndWatchItems.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
              <span>
                Model: <code className="font-mono">{brief.modelUsed}</code> ·{' '}
                {new Date(brief.generatedAt).toLocaleString('en-IN')}
              </span>
              <span>{brief.disclaimer}</span>
            </div>
          </div>
        ) : (
          <div className="border-t border-slate-800 pt-4 text-xs text-slate-500">
            No AI research brief has been generated for this opportunity yet.
          </div>
        )}
      </div>
    </div>
  );
}
