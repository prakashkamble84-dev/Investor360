import { AlertTriangle, Send, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { AiAssistantTurn, GroundedCompanyContext } from '../../types/researchReport';
import { EmptyState } from '../ui/EmptyState';
import { Surface } from '../ui/Surface';

interface AiResearchAssistantPanelProps {
  context: GroundedCompanyContext;
  turns: AiAssistantTurn[];
  asking: boolean;
  error: string | null;
  onAskQuestion: (question: string) => void;
}

const QUICK_PROMPTS = [
  {
    label: 'Business Model & Moat',
    question:
      'Summarize the business model, competitive advantages, and durability of the economic moat using verified filings.',
  },
  {
    label: '10Y Financial & Strength',
    question:
      'Analyze 10-year revenue, profitability, free cash flow conversion, and balance sheet strengths and weaknesses.',
  },
  {
    label: 'Management & Governance',
    question:
      'Assess management credibility, promoter pledging, and any governance red flags or risks.',
  },
  {
    label: 'Valuation & 3 Scores',
    question:
      'Interpret the DCF/Owner Earnings intrinsic valuation, Margin of Safety, and all three independent investment scores.',
  },
  {
    label: 'Filings & Balanced Thesis',
    question:
      'Analyze recent corporate announcements and present a balanced bull vs bear investment thesis with key risks.',
  },
];

export function AiResearchAssistantPanel({
  context,
  turns,
  asking,
  error,
  onAskQuestion,
}: AiResearchAssistantPanelProps) {
  const [question, setQuestion] = useState<string>('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 6 || asking) return;
    onAskQuestion(trimmed);
    setQuestion('');
  };

  return (
    <div className="space-y-4">
      <Surface className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-400" />
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Grounded AI Research Assistant — {context.company.companyName}
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            Uses Gemini for interpretation only · Zero fabricated numbers
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={asking}
              onClick={() => onAskQuestion(chip.question)}
              className="whitespace-nowrap shrink-0 rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1 text-xs text-slate-300 hover:border-violet-500/50 hover:text-violet-200 disabled:opacity-50"
            >
              {chip.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about moat, 10Y financials, governance, intrinsic valuation, scores, or announcements..."
            aria-label="Ask AI research assistant"
            className="flex-1 rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={asking || question.trim().length < 6}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{asking ? 'Analyzing Dossier...' : 'Ask Research Assistant'}</span>
          </button>
        </form>

        {error ? (
          <div className="rounded-md border border-amber-500/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-200 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{error}</span>
          </div>
        ) : null}
      </Surface>

      {turns.length === 0 ? (
        <Surface>
          <EmptyState
            icon={<Sparkles className="h-5 w-5 text-violet-400" />}
            title="Ask a grounded research question"
            description="Select one of the institutional analysis prompts above or type a custom question. Every answer strictly separates verified reported facts, calculated deterministic metrics, and AI qualitative opinions."
          />
        </Surface>
      ) : (
        <div className="space-y-4">
          {turns.map((turn) => (
            <Surface key={turn.id} className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <div className="text-xs font-semibold text-slate-100">Q: {turn.question}</div>
                <span className="font-mono text-[10px] text-slate-400">
                  {turn.modelUsed} · {turn.generatedAt.slice(0, 19).replace('T', ' ')}Z
                </span>
              </div>

              <div className="whitespace-pre-line text-xs sm:text-sm text-slate-200 leading-relaxed">
                {turn.answerMarkdown}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                <div className="rounded border border-emerald-500/30 bg-emerald-950/15 p-3 space-y-1.5">
                  <div className="font-semibold uppercase tracking-wider text-[10px] text-emerald-300">
                    Reported Facts Cited
                  </div>
                  <ul className="space-y-1 text-slate-300">
                    {turn.reportedFactsCited.length > 0 ? (
                      turn.reportedFactsCited.map((item, idx) => (
                        <li key={idx}>• {item}</li>
                      ))
                    ) : (
                      <li className="text-slate-500">None cited</li>
                    )}
                  </ul>
                </div>

                <div className="rounded border border-blue-500/30 bg-blue-950/15 p-3 space-y-1.5">
                  <div className="font-semibold uppercase tracking-wider text-[10px] text-blue-300">
                    Calculated Metrics Cited
                  </div>
                  <ul className="space-y-1 text-slate-300">
                    {turn.calculatedMetricsCited.length > 0 ? (
                      turn.calculatedMetricsCited.map((item, idx) => (
                        <li key={idx}>• {item}</li>
                      ))
                    ) : (
                      <li className="text-slate-500">None cited</li>
                    )}
                  </ul>
                </div>

                <div className="rounded border border-violet-500/30 bg-violet-950/15 p-3 space-y-1.5">
                  <div className="font-semibold uppercase tracking-wider text-[10px] text-violet-300">
                    AI Analytical Opinions
                  </div>
                  <ul className="space-y-1 text-slate-300">
                    {turn.aiOpinions.length > 0 ? (
                      turn.aiOpinions.map((item, idx) => (
                        <li key={idx}>• {item}</li>
                      ))
                    ) : (
                      <li className="text-slate-500">None added</li>
                    )}
                  </ul>
                </div>
              </div>

              {(turn.sourceCitations.length > 0 || turn.dataGapsNoted.length > 0) && (
                <div className="flex flex-wrap gap-4 border-t border-slate-800/80 pt-2 text-[11px] text-slate-400">
                  {turn.sourceCitations.length > 0 ? (
                    <div>
                      <span className="font-semibold text-slate-300">Sources: </span>
                      {turn.sourceCitations.join(' · ')}
                    </div>
                  ) : null}
                  {turn.dataGapsNoted.length > 0 ? (
                    <div className="text-amber-300">
                      <span className="font-semibold">Data Caveats: </span>
                      {turn.dataGapsNoted.join(' · ')}
                    </div>
                  ) : null}
                </div>
              )}
            </Surface>
          ))}
        </div>
      )}
    </div>
  );
}
