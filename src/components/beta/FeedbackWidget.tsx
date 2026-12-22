import { CheckCircle2, MessageSquarePlus, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  submitBetaFeedbackApi,
  submitSatisfactionSurveyApi,
} from '../../services/betaApi';
import type { FeedbackSeverity, FeedbackType } from '../../types/betaProgram';

interface FeedbackWidgetProps {
  activeModuleId: string;
}

type WidgetTab = 'feedback' | 'survey';

export function FeedbackWidget({ activeModuleId }: FeedbackWidgetProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<WidgetTab>('feedback');

  // Feedback form
  const [type, setType] = useState<FeedbackType>('BUG');
  const [severity, setSeverity] = useState<FeedbackSeverity>('MEDIUM');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [contactOptIn, setContactOptIn] = useState(false);

  // Survey form
  const [csat, setCsat] = useState(4);
  const [nps, setNps] = useState(8);
  const [ease, setEase] = useState(4);
  const [comment, setComment] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  async function handleSubmitFeedback(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await submitBetaFeedbackApi({
        type,
        severity,
        moduleId: activeModuleId,
        title,
        description,
        contactOptIn,
      });
      setTitle('');
      setDescription('');
      setContactOptIn(false);
      setSuccessMsg('Thank you — your report has been logged for beta triage.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit feedback.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitSurvey(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await submitSatisfactionSurveyApi({
        csatScore: csat,
        npsScore: nps,
        easeOfUseScore: ease,
        mostValuableModule: activeModuleId,
        comment,
      });
      setComment('');
      setSuccessMsg('Survey submitted anonymously. Thank you for helping shape INVESTOR360.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit survey.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setError(null);
          setSuccessMsg(null);
        }}
        aria-label="Open beta feedback and bug report panel"
        className="fixed bottom-4 right-4 z-30 inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111620]/95 px-3 py-2 text-xs font-medium text-slate-200 shadow-lg hover:border-blue-500/60 hover:bg-[#161B26] transition-colors"
      >
        <MessageSquarePlus className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
        <span className="hidden sm:inline">Beta Feedback</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Beta feedback, bug reporting and satisfaction survey"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 px-4 py-6 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-800 bg-[#111620] p-5 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-100">
                  Private Beta Feedback
                </h2>
                <p className="text-[11px] text-slate-400">
                  Context: <span className="font-mono text-slate-300">{activeModuleId}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close feedback panel"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-md border border-slate-800 bg-[#0B0F14] p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('feedback');
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`rounded px-2.5 py-1.5 text-xs font-medium ${
                  tab === 'feedback'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Bug / Request
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('survey');
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`rounded px-2.5 py-1.5 text-xs font-medium ${
                  tab === 'survey'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Quick Survey
              </button>
            </div>

            {successMsg ? (
              <div className="flex items-start gap-2 rounded-md border border-emerald-500/40 bg-emerald-950/25 p-3 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            ) : null}

            {error ? (
              <div role="alert" className="rounded-md border border-red-900/60 bg-red-950/30 p-2.5 text-xs text-red-300">
                {error}
              </div>
            ) : null}

            {tab === 'feedback' ? (
              <form onSubmit={(e) => void handleSubmitFeedback(e)} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="fb-type" className="block text-[11px] font-medium text-slate-400 mb-1">
                      Category
                    </label>
                    <select
                      id="fb-type"
                      value={type}
                      onChange={(e) => setType(e.target.value as FeedbackType)}
                      className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-2 text-xs text-slate-100"
                    >
                      <option value="BUG">Bug Report</option>
                      <option value="FEATURE_REQUEST">Feature Request</option>
                      <option value="UX_IMPROVEMENT">UX Improvement</option>
                      <option value="GENERAL_FEEDBACK">General Feedback</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="fb-severity" className="block text-[11px] font-medium text-slate-400 mb-1">
                      Severity
                    </label>
                    <select
                      id="fb-severity"
                      value={severity}
                      onChange={(e) => setSeverity(e.target.value as FeedbackSeverity)}
                      className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-2 text-xs text-slate-100"
                    >
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="CRITICAL">Critical</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="fb-title" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Summary
                  </label>
                  <input
                    id="fb-title"
                    type="text"
                    required
                    minLength={3}
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Concise title..."
                    className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label htmlFor="fb-desc" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Details
                  </label>
                  <textarea
                    id="fb-desc"
                    required
                    minLength={5}
                    maxLength={2000}
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Steps to reproduce or suggestion..."
                    className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
                  />
                </div>

                <label className="flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contactOptIn}
                    onChange={(e) => setContactOptIn(e.target.checked)}
                    className="rounded border-slate-700 bg-[#0B0F14]"
                  />
                  <span>Allow admin follow-up via my account email (optional)</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Report'}
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleSubmitSurvey(e)} className="space-y-3.5">
                <div>
                  <label htmlFor="survey-csat" className="flex justify-between text-[11px] font-medium text-slate-300 mb-1">
                    <span>Overall Satisfaction (1–5)</span>
                    <span className="font-mono text-blue-300">{csat}/5</span>
                  </label>
                  <input
                    id="survey-csat"
                    type="range"
                    min={1}
                    max={5}
                    value={csat}
                    onChange={(e) => setCsat(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="survey-ease" className="flex justify-between text-[11px] font-medium text-slate-300 mb-1">
                    <span>Ease of Use (1–5)</span>
                    <span className="font-mono text-blue-300">{ease}/5</span>
                  </label>
                  <input
                    id="survey-ease"
                    type="range"
                    min={1}
                    max={5}
                    value={ease}
                    onChange={(e) => setEase(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="survey-nps" className="flex justify-between text-[11px] font-medium text-slate-300 mb-1">
                    <span>Likelihood to Recommend (0–10)</span>
                    <span className="font-mono text-blue-300">{nps}/10</span>
                  </label>
                  <input
                    id="survey-nps"
                    type="range"
                    min={0}
                    max={10}
                    value={nps}
                    onChange={(e) => setNps(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="survey-comment" className="block text-[11px] font-medium text-slate-400 mb-1">
                    What should we improve next? (Optional)
                  </label>
                  <textarea
                    id="survey-comment"
                    rows={3}
                    maxLength={1000}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Anonymized feedback..."
                    className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Anonymous Survey'}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
