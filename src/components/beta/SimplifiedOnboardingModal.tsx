import { ArrowRight, CheckCircle2, Compass, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { completeOnboardingApi, trackBetaAnalyticsEventApi } from '../../services/betaApi';
import type { BetaOnboardingState } from '../../types/betaProgram';

interface SimplifiedOnboardingModalProps {
  open: boolean;
  onCompleted: (state: BetaOnboardingState) => void;
  onSkip: () => void;
}

const HORIZON_OPTIONS: ReadonlyArray<{
  value: NonNullable<BetaOnboardingState['horizonPreference']>;
  label: string;
  desc: string;
}> = [
  { value: 'SHORT_TERM', label: 'Short-Term', desc: 'Days to weeks momentum & catalysts' },
  { value: 'SWING', label: 'Swing', desc: 'Weeks to months setups & earnings' },
  { value: 'LONG_TERM', label: 'Long-Term Compounder', desc: '3–10 year fundamentals & moats' },
  { value: 'DIVIDEND', label: 'Dividend & Value', desc: 'Cash flow yield & margin of safety' },
];

const RISK_OPTIONS: ReadonlyArray<{
  value: NonNullable<BetaOnboardingState['riskTolerance']>;
  label: string;
}> = [
  { value: 'CONSERVATIVE', label: 'Conservative' },
  { value: 'MODERATE', label: 'Moderate' },
  { value: 'GROWTH', label: 'Growth' },
];

export function SimplifiedOnboardingModal({
  open,
  onCompleted,
  onSkip,
}: SimplifiedOnboardingModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [horizon, setHorizon] =
    useState<NonNullable<BetaOnboardingState['horizonPreference']>>('LONG_TERM');
  const [risk, setRisk] =
    useState<NonNullable<BetaOnboardingState['riskTolerance']>>('MODERATE');
  const [ack, setAck] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      void trackBetaAnalyticsEventApi({
        eventType: 'ONBOARDING_STARTED',
        moduleId: 'opportunity-desk',
      });
    }
  }, [open]);

  if (!open) return null;

  async function handleFinish() {
    setError(null);
    if (!ack) {
      setError('Please acknowledge the general research notice before entering the Opportunity Desk.');
      return;
    }
    setSaving(true);
    try {
      const saved = await completeOnboardingApi({
        horizonPreference: horizon,
        riskTolerance: risk,
        complianceAcknowledged: true,
      });
      onCompleted(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick investor onboarding"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-6 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-800 bg-[#111620] p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-blue-500/30 bg-blue-950/30 text-blue-300 shrink-0">
              <Compass className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Welcome to INVESTOR360 Beta
              </h2>
              <p className="text-xs text-slate-400">
                Step {step} of 2 · Fast setup straight into the Opportunity Desk
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Skip onboarding for now"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {step === 1 ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-300">
                Primary Research Horizon
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {HORIZON_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setHorizon(opt.value)}
                    className={`rounded-md border px-3 py-2.5 text-left transition-colors ${
                      horizon === opt.value
                        ? 'border-blue-500 bg-blue-950/30 text-slate-100'
                        : 'border-slate-800 bg-[#0B0F14] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-300">Risk Comfort</div>
              <div className="grid grid-cols-3 gap-2">
                {RISK_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRisk(opt.value)}
                    className={`rounded-md border px-3 py-2 text-xs font-medium transition-colors ${
                      risk === opt.value
                        ? 'border-blue-500 bg-blue-950/30 text-blue-200'
                        : 'border-slate-800 bg-[#0B0F14] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={onSkip}
                className="text-xs text-slate-400 hover:text-slate-200"
              >
                Explore first
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                <span>Continue</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Private Beta Research Boundary</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                INVESTOR360 provides structured NSE/BSE equity research, financial analysis, and
                valuation tools strictly for educational evaluation. Regulated stock recommendations
                and personalised investment advice remain disabled until formal legal approval.
              </p>
              <p className="text-[11px] text-slate-400">
                Missing or stale data is explicitly flagged and never fabricated. Usage analytics
                are anonymized with one-way hashes.
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
                className="mt-0.5 rounded border-slate-700 bg-[#0B0F14]"
              />
              <span>
                I understand this is a controlled private beta providing general research only —
                not personalised investment advice or regulated recommendations.
              </span>
            </label>

            {error ? (
              <div role="alert" className="rounded-md border border-red-900/60 bg-red-950/30 p-2.5 text-xs text-red-300">
                {error}
              </div>
            ) : null}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs text-slate-400 hover:text-slate-200"
              >
                Back
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinish()}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{saving ? 'Saving...' : 'Open Opportunity Desk'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
