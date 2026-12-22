import { GitCompare, MessageSquareText, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type {
  AssistantCompanyOption,
  PlainLanguageExplanation,
  StockComparisonResult,
} from '../../types/smartAssistant';
import { SectionHeader } from '../ui/SectionHeader';
import { Surface } from '../ui/Surface';

interface AiComparisonPanelProps {
  companyOptions: AssistantCompanyOption[];
  geminiConfigured: boolean;
  onCompare: (companyIds: string[], focusQuestion?: string) => Promise<StockComparisonResult>;
  onExplain: (question: string, companyId?: string) => Promise<PlainLanguageExplanation>;
}

export function AiComparisonPanel({
  companyOptions,
  geminiConfigured,
  onCompare,
  onExplain,
}: AiComparisonPanelProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    companyOptions.slice(0, 2).map((c) => c.companyId),
  );
  const [focusQuestion, setFocusQuestion] = useState<string>('');
  const [comparing, setComparing] = useState<boolean>(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [result, setResult] = useState<StockComparisonResult | null>(null);

  const [explainCompanyId, setExplainCompanyId] = useState<string>(
    companyOptions[0]?.companyId ?? '',
  );
  const [explainQuestion, setExplainQuestion] = useState<string>(
    'Explain this company’s cash flow strength, debt risk, and valuation safety margin in simple terms.',
  );
  const [explaining, setExplaining] = useState<boolean>(false);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [explanation, setExplanation] = useState<PlainLanguageExplanation | null>(null);

  const toggleCompany = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const handleCompare = async () => {
    if (selectedIds.length < 2) {
      setCompareError('Select 2 or 3 companies to compare.');
      return;
    }
    setComparing(true);
    setCompareError(null);
    try {
      const res = await onCompare(selectedIds, focusQuestion.trim() || undefined);
      setResult(res);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Unable to compare stocks.');
    } finally {
      setComparing(false);
    }
  };

  const handleExplain = async (e: React.FormEvent) => {
    e.preventDefault();
    setExplaining(true);
    setExplainError(null);
    try {
      const res = await onExplain(explainQuestion, explainCompanyId || undefined);
      setExplanation(res);
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : 'Unable to generate explanation.');
    } finally {
      setExplaining(false);
    }
  };

  return (
    <div className="space-y-4">
      <Surface className="p-4 sm:p-5 space-y-4">
        <SectionHeader
          title="Stock Comparison (Verified Metrics + AI Interpretation)"
          description="Select 2 to 3 NSE/BSE companies. Deterministic verified metrics are always displayed separately from server-side Gemini AI interpretation."
        />

        {!geminiConfigured ? (
          <p className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2.5 text-xs text-slate-300">
            Server-side Gemini API key is <span className="font-mono font-semibold text-amber-300">UNCONFIGURED</span>. Deterministic side-by-side comparison metrics remain fully active; AI narratives stay disabled until configured on the server.
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {companyOptions.slice(0, 12).map((company) => {
            const selected = selectedIds.includes(company.companyId);
            return (
              <button
                key={company.companyId}
                type="button"
                onClick={() => toggleCompany(company.companyId)}
                className={`min-h-[38px] rounded-md border px-3 py-1.5 text-xs font-mono transition-colors whitespace-nowrap ${
                  selected
                    ? 'border-blue-500/70 bg-blue-500/10 text-slate-100'
                    : 'border-slate-800 bg-[#0B0F14] text-slate-300 hover:border-slate-700'
                }`}
              >
                {company.tickerLabel}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={focusQuestion}
            onChange={(e) => setFocusQuestion(e.target.value)}
            placeholder="Optional comparison focus (e.g. balance sheet resilience, ROCE vs valuation)"
            className="min-h-[40px] flex-1 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="button"
            disabled={comparing || selectedIds.length < 2}
            onClick={() => void handleCompare()}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
          >
            <GitCompare className="h-4 w-4" />
            {comparing ? 'Comparing...' : 'Compare Selected'}
          </button>
        </div>

        {compareError ? (
          <p className="text-xs text-rose-300" role="alert">
            {compareError}
          </p>
        ) : null}

        {result ? (
          <div className="space-y-4 border-t border-slate-800/80 pt-4">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3 font-medium">Metric</th>
                    <th className="py-2 pr-3 font-medium">Type</th>
                    {result.companies.map((c) => (
                      <th
                        key={c.companyId}
                        className="py-2 px-3 font-mono font-semibold text-slate-100 text-right"
                      >
                        {c.tickerLabel}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {result.metrics.map((row) => (
                    <tr key={row.metricKey}>
                      <td className="py-2.5 pr-3 text-slate-200">{row.label}</td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400">
                        {row.factLabel === 'ESTIMATE' ? 'Estimate' : 'Verified Fact'}
                      </td>
                      {result.companies.map((c) => (
                        <td
                          key={c.companyId}
                          className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-100"
                        >
                          {row.valuesByCompanyId[c.companyId] ?? 'Unavailable'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {result.aiStatus === 'GENERATED' && result.aiSummary ? (
              <div className="rounded-md border border-violet-500/30 bg-violet-500/5 p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-violet-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  AI Interpretation ({result.modelUsed})
                </div>
                <p className="text-sm text-slate-200 leading-relaxed">{result.aiSummary}</p>
                {result.questionsToCheck.length > 0 ? (
                  <div>
                    <p className="text-xs font-medium text-slate-300">
                      Questions Worth Checking Next
                    </p>
                    <ul className="mt-1 list-disc pl-4 space-y-1 text-xs text-slate-300">
                      {result.questionsToCheck.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                AI narrative status:{' '}
                <span className="font-mono text-slate-200">{result.aiStatus}</span> — only
                verified deterministic metrics are shown above.
              </p>
            )}
            <p className="text-[11px] text-slate-500">{result.factLabelNotice}</p>
          </div>
        ) : null}
      </Surface>

      <Surface className="p-4 sm:p-5 space-y-4">
        <SectionHeader
          title="Plain-Language Research Explainer"
          description="Ask Gemini to explain verified financial metrics, debt signals, or valuation terms in simple English. Zero fabricated numbers."
        />

        <form onSubmit={(e) => void handleExplain(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs text-slate-400">
              Optional Company Context
              <select
                value={explainCompanyId}
                onChange={(e) => setExplainCompanyId(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100"
              >
                <option value="">General research question</option>
                {companyOptions.map((c) => (
                  <option key={c.companyId} value={c.companyId}>
                    {c.tickerLabel} — {c.companyName}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs text-slate-400 sm:col-span-2">
              Your Question
              <input
                type="text"
                value={explainQuestion}
                onChange={(e) => setExplainQuestion(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={explaining}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-700 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <MessageSquareText className="h-4 w-4" />
            {explaining ? 'Explaining...' : 'Explain in Plain Language'}
          </button>
        </form>

        {explainError ? (
          <p className="text-xs text-amber-300" role="alert">
            {explainError}
          </p>
        ) : null}

        {explanation ? (
          <div className="rounded-md border border-violet-500/30 bg-violet-500/5 p-4 space-y-2.5">
            <div className="text-xs font-mono text-violet-300">
              AI Interpretation · {explanation.modelUsed}
              {explanation.companyLabel ? ` · ${explanation.companyLabel}` : ''}
            </div>
            <h4 className="font-display text-sm font-semibold text-slate-100">
              {explanation.topic}
            </h4>
            <p className="text-sm text-slate-200 leading-relaxed">{explanation.summary}</p>
            {explanation.whatItMeans ? (
              <p className="text-xs text-slate-300 leading-relaxed">
                <strong className="text-slate-100">What it means:</strong> {explanation.whatItMeans}
              </p>
            ) : null}
            {explanation.whatIsMissing.length > 0 ? (
              <p className="text-xs text-slate-400">
                Missing data noted: {explanation.whatIsMissing.join(' · ')}
              </p>
            ) : null}
            <p className="text-[11px] text-slate-500">{explanation.disclaimer}</p>
          </div>
        ) : null}
      </Surface>
    </div>
  );
}
