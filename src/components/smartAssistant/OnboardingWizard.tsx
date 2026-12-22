import { Check, ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { InvestmentHorizon } from '../../types/opportunityDesk';
import type {
  AssistantDigestCadence,
  InvestorRiskTolerance,
  SaveSmartAssistantProfilePayload,
  SmartAssistantProfile,
} from '../../types/smartAssistant';
import { Surface } from '../ui/Surface';

const HORIZON_OPTIONS: ReadonlyArray<{ id: InvestmentHorizon; label: string; desc: string }> = [
  { id: '0_3_MONTHS', label: '0–3 Months', desc: 'Short-term tactical setups' },
  { id: '3_12_MONTHS', label: '3–12 Months', desc: 'Swing & event catalysts' },
  { id: '1_3_YEARS', label: '1–3 Years', desc: 'Medium-term compounding & turnarounds' },
  { id: '3_5_YEARS', label: '3–5 Years', desc: 'Core fundamental ownership' },
  { id: '5_PLUS_YEARS', label: '5+ Years', desc: 'Long-term structural compounders' },
];

const RISK_OPTIONS: ReadonlyArray<{ id: InvestorRiskTolerance; label: string; desc: string }> = [
  {
    id: 'CONSERVATIVE',
    label: 'Conservative',
    desc: 'Prioritize low leverage, steady cash flow, and lower volatility.',
  },
  {
    id: 'MODERATE',
    label: 'Moderate',
    desc: 'Balance quality compounders with selective valuation opportunities.',
  },
  {
    id: 'AGGRESSIVE',
    label: 'Aggressive',
    desc: 'Comfortable monitoring turnarounds and smaller-cap growth candidates.',
  },
];

const CADENCE_OPTIONS: ReadonlyArray<{ id: AssistantDigestCadence; label: string }> = [
  { id: 'DAILY', label: 'Daily Digest' },
  { id: 'WEEKLY', label: 'Weekly Digest' },
  { id: 'CRITICAL_ONLY', label: 'Critical Risks Only' },
  { id: 'OFF', label: 'Off' },
];

interface OnboardingWizardProps {
  profile: SmartAssistantProfile;
  availableSectors: string[];
  saving: boolean;
  onSave: (payload: SaveSmartAssistantProfilePayload) => Promise<void>;
  onDismiss?: () => void;
}

export function OnboardingWizard({
  profile,
  availableSectors,
  saving,
  onSave,
  onDismiss,
}: OnboardingWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [horizon, setHorizon] = useState<InvestmentHorizon>(profile.investmentHorizon);
  const [riskTolerance, setRiskTolerance] = useState<InvestorRiskTolerance>(profile.riskTolerance);
  const [preferredSectors, setPreferredSectors] = useState<string[]>(profile.preferredSectors);
  const [digestCadence, setDigestCadence] = useState<AssistantDigestCadence>(profile.digestCadence);
  const [dailyWa, setDailyWa] = useState<boolean>(profile.whatsappModes.daily);
  const [weeklyWa, setWeeklyWa] = useState<boolean>(profile.whatsappModes.weekly);
  const [criticalWa, setCriticalWa] = useState<boolean>(profile.whatsappModes.criticalAlerts);
  const [maxAlertsPerDay, setMaxAlertsPerDay] = useState<number>(profile.maxAlertsPerDay);
  const [quietStart, setQuietStart] = useState<string>(profile.quietHoursStart);
  const [quietEnd, setQuietEnd] = useState<string>(profile.quietHoursEnd);
  const [complianceAck, setComplianceAck] = useState<boolean>(profile.complianceAcknowledged);
  const [error, setError] = useState<string | null>(null);

  const toggleSector = (sector: string) => {
    setPreferredSectors((prev) =>
      prev.includes(sector) ? prev.filter((item) => item !== sector) : [...prev, sector],
    );
  };

  const handleSubmit = async () => {
    if (!complianceAck) {
      setError('Please acknowledge the analytical research-only disclaimer before saving.');
      return;
    }
    setError(null);
    try {
      await onSave({
        onboardingCompleted: true,
        investmentHorizon: horizon,
        riskTolerance,
        preferredSectors,
        digestCadence,
        whatsappModes: {
          daily: dailyWa,
          weekly: weeklyWa,
          criticalAlerts: criticalWa,
        },
        maxAlertsPerDay,
        quietHoursStart: quietStart,
        quietHoursEnd: quietEnd,
        complianceAcknowledged: true,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save onboarding preferences.');
    }
  };

  return (
    <Surface className="p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800/80 pb-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-blue-300">
            Step {step} of 3 · Minimal-Effort Setup
          </p>
          <h2 className="mt-1 font-display text-lg font-semibold text-slate-100">
            Personalize Your Smart Investment Assistant
          </h2>
        </div>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            className="self-start sm:self-auto text-xs font-medium text-slate-400 hover:text-slate-200 whitespace-nowrap py-1.5"
          >
            Skip for now
          </button>
        ) : null}
      </div>

      {step === 1 ? (
        <div className="mt-5 space-y-5">
          <div>
            <p className="text-sm font-medium text-slate-200">Investment Horizon</p>
            <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {HORIZON_OPTIONS.map((opt) => {
                const active = horizon === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setHorizon(opt.id)}
                    className={`min-h-[60px] rounded-md border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-blue-500/70 bg-blue-500/10 text-slate-100'
                        : 'border-slate-800 bg-[#0B0F14] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-semibold">{opt.label}</div>
                    <div className="mt-0.5 text-xs text-slate-400">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-sm font-medium text-slate-200">Risk Tolerance</p>
            <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {RISK_OPTIONS.map((opt) => {
                const active = riskTolerance === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRiskTolerance(opt.id)}
                    className={`min-h-[68px] rounded-md border px-3.5 py-3 text-left transition-colors ${
                      active
                        ? 'border-blue-500/70 bg-blue-500/10 text-slate-100'
                        : 'border-slate-800 bg-[#0B0F14] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-semibold">{opt.label}</div>
                    <div className="mt-1 text-xs text-slate-400 leading-relaxed">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="mt-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-200">Preferred NSE/BSE Sectors</p>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {preferredSectors.length} selected
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Selected sectors receive higher personalization priority in your Top 5 research queue.
          </p>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {availableSectors.map((sector) => {
              const selected = preferredSectors.includes(sector);
              return (
                <button
                  key={sector}
                  type="button"
                  onClick={() => toggleSector(sector)}
                  className={`flex min-h-[44px] items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors ${
                    selected
                      ? 'border-blue-500/70 bg-blue-500/10 text-slate-100'
                      : 'border-slate-800 bg-[#0B0F14] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className="truncate">{sector}</span>
                  {selected ? <Check className="h-4 w-4 shrink-0 text-blue-300" /> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="mt-5 space-y-5">
          <div>
            <p className="text-sm font-medium text-slate-200">Automated Digest Cadence</p>
            <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CADENCE_OPTIONS.map((opt) => {
                const active = digestCadence === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDigestCadence(opt.id)}
                    className={`min-h-[44px] rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? 'border-blue-500/70 bg-blue-500/10 text-slate-100'
                        : 'border-slate-800 bg-[#0B0F14] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-md border border-slate-800/90 bg-[#0B0F14] p-3.5 space-y-2.5">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-400">
                WhatsApp Alert Modes (Live Delivery Disabled)
              </p>
              <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dailyWa}
                  onChange={(e) => setDailyWa(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-700 bg-[#111620] text-blue-500"
                />
                Daily research digest mode
              </label>
              <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={weeklyWa}
                  onChange={(e) => setWeeklyWa(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-700 bg-[#111620] text-blue-500"
                />
                Weekly summary digest mode
              </label>
              <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={criticalWa}
                  onChange={(e) => setCriticalWa(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-700 bg-[#111620] text-blue-500"
                />
                Critical Risk Radar alerts only
              </label>
            </div>

            <div className="rounded-md border border-slate-800/90 bg-[#0B0F14] p-3.5 space-y-3">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-400">
                Overload & Quiet-Hour Guards
              </p>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="wa-cap" className="text-sm text-slate-300">
                  Max alerts per day
                </label>
                <input
                  id="wa-cap"
                  type="number"
                  min={1}
                  max={20}
                  value={maxAlertsPerDay}
                  onChange={(e) =>
                    setMaxAlertsPerDay(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                  }
                  className="w-20 rounded-md border border-slate-700 bg-[#111620] px-2.5 py-1.5 text-right font-mono text-sm tabular-nums text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-slate-400">
                  Quiet start (UTC)
                  <input
                    type="time"
                    value={quietStart}
                    onChange={(e) => setQuietStart(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-700 bg-[#111620] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                  />
                </label>
                <label className="text-xs text-slate-400">
                  Quiet end (UTC)
                  <input
                    type="time"
                    value={quietEnd}
                    onChange={(e) => setQuietEnd(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-700 bg-[#111620] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                  />
                </label>
              </div>
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs sm:text-sm text-amber-100 cursor-pointer">
            <input
              type="checkbox"
              checked={complianceAck}
              onChange={(e) => setComplianceAck(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-amber-500/60 bg-[#0B0F14]"
            />
            <span>
              <ShieldCheck className="mr-1.5 inline h-4 w-4 text-amber-300" />
              I understand INVESTOR360 provides analytical research tools only — not SEBI-regulated
              personalised investment advice. Stock-specific recommendations remain unpublished
              until explicitly approved by the workspace owner.
            </span>
          </label>
        </div>
      ) : null}

      {error ? (
        <p className="mt-4 text-sm text-rose-300" role="alert">
          {error}
        </p>
      ) : null}

      <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
        <button
          type="button"
          onClick={() => setStep((prev) => (prev === 1 ? 1 : ((prev - 1) as 1 | 2 | 3)))}
          disabled={step === 1}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-700 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800/70 disabled:opacity-40 whitespace-nowrap"
        >
          <ChevronLeft className="h-4 w-4" />
          Back
        </button>

        {step < 3 ? (
          <button
            type="button"
            onClick={() => setStep((prev) => ((prev + 1) as 1 | 2 | 3))}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 whitespace-nowrap"
          >
            Continue
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSubmit()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap"
          >
            <Check className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        )}
      </div>
    </Surface>
  );
}
