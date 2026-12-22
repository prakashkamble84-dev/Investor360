import { MessageSquare, Shield } from 'lucide-react';
import { useState } from 'react';
import type { WhatsAppPlatformConfigStatus } from '../../types/opportunityDesk';
import type {
  SaveSmartAssistantProfilePayload,
  SmartAssistantProfile,
  WhatsAppDigestDispatchLog,
  WhatsAppDigestMode,
} from '../../types/smartAssistant';
import { SectionHeader } from '../ui/SectionHeader';
import { Surface } from '../ui/Surface';

interface NotificationControlsPanelProps {
  profile: SmartAssistantProfile;
  platformStatus: WhatsAppPlatformConfigStatus;
  whatsappOptedIn: boolean;
  whatsappRecipientMasked: string | null;
  dispatchLogs: WhatsAppDigestDispatchLog[];
  sentTodayCount: number;
  busy: boolean;
  onSaveProfile: (payload: SaveSmartAssistantProfilePayload) => Promise<void>;
  onPreviewDispatch: (digestMode: WhatsAppDigestMode, entityKey?: string) => Promise<WhatsAppDigestDispatchLog>;
}

const DISPATCH_STATUS_CLASS: Record<WhatsAppDigestDispatchLog['status'], string> = {
  SENT: 'text-emerald-300',
  UNCONFIGURED: 'text-amber-300',
  BLOCKED_NO_CONSENT: 'text-rose-300',
  DEDUPLICATED: 'text-sky-300',
  THROTTLED: 'text-amber-200',
  FAILED: 'text-rose-400',
};

export function NotificationControlsPanel({
  profile,
  platformStatus,
  whatsappOptedIn,
  whatsappRecipientMasked,
  dispatchLogs,
  sentTodayCount,
  busy,
  onSaveProfile,
  onPreviewDispatch,
}: NotificationControlsPanelProps) {
  const [daily, setDaily] = useState(profile.whatsappModes.daily);
  const [weekly, setWeekly] = useState(profile.whatsappModes.weekly);
  const [critical, setCritical] = useState(profile.whatsappModes.criticalAlerts);
  const [maxPerDay, setMaxPerDay] = useState(profile.maxAlertsPerDay);
  const [quietStart, setQuietStart] = useState(profile.quietHoursStart);
  const [quietEnd, setQuietEnd] = useState(profile.quietHoursEnd);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [testMode, setTestMode] = useState<WhatsAppDigestMode>('CRITICAL_ALERT');

  const handleSave = async () => {
    setFeedback(null);
    await onSaveProfile({
      onboardingCompleted: profile.onboardingCompleted,
      investmentHorizon: profile.investmentHorizon,
      riskTolerance: profile.riskTolerance,
      preferredSectors: profile.preferredSectors,
      digestCadence: profile.digestCadence,
      whatsappModes: {
        daily,
        weekly,
        criticalAlerts: critical,
      },
      maxAlertsPerDay: maxPerDay,
      quietHoursStart: quietStart,
      quietHoursEnd: quietEnd,
      complianceAcknowledged: profile.complianceAcknowledged,
    });
    setFeedback('Notification preferences saved.');
  };

  const handlePreview = async () => {
    setFeedback(null);
    const log = await onPreviewDispatch(testMode, `${testMode.toLowerCase()}-manual-check`);
    setFeedback(`Preview result: ${log.status} — ${log.reason}`);
  };

  return (
    <div className="space-y-4">
      <Surface className="p-4 sm:p-5 space-y-4">
        <SectionHeader
          title="WhatsApp Notification Modes & Overload Guards"
          description="Control daily, weekly, and critical-alert modes with automatic duplicate suppression and daily rate caps. Live messaging remains intentionally disabled in this build."
        />

        <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3.5 text-xs text-slate-300 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Shield className="h-4 w-4 text-amber-300 shrink-0" />
            <span className="font-mono font-semibold text-amber-300">
              {platformStatus.status} · Live Dispatch Disabled
            </span>
            <span className="text-slate-500">·</span>
            <span>
              Opt-in Consent:{' '}
              <strong className={whatsappOptedIn ? 'text-emerald-300' : 'text-slate-300'}>
                {whatsappOptedIn ? `Active (${whatsappRecipientMasked ?? 'masked'})` : 'Not Opted In'}
              </strong>
            </span>
            <span className="text-slate-500">·</span>
            <span className="font-mono tabular-nums">
              Today: {sentTodayCount}/{profile.maxAlertsPerDay}
            </span>
          </div>
          {platformStatus.missingEnvVars.length > 0 ? (
            <p className="text-slate-400">
              Missing server env vars: {platformStatus.missingEnvVars.join(', ')} (configure on
              server only — never enter keys in the browser).
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2.5 text-sm text-slate-200">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={daily}
                onChange={(e) => setDaily(e.target.checked)}
                className="h-4 w-4"
              />
              Daily research digest mode
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={weekly}
                onChange={(e) => setWeekly(e.target.checked)}
                className="h-4 w-4"
              />
              Weekly summary digest mode
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={critical}
                onChange={(e) => setCritical(e.target.checked)}
                className="h-4 w-4"
              />
              Critical-alert mode (Risk Radar & thesis breaks)
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <label className="text-xs text-slate-400">
              Max / Day
              <input
                type="number"
                min={1}
                max={20}
                value={maxPerDay}
                onChange={(e) =>
                  setMaxPerDay(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                }
                className="mt-1 min-h-[38px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-sm tabular-nums text-slate-100"
              />
            </label>
            <label className="text-xs text-slate-400">
              Quiet Start
              <input
                type="time"
                value={quietStart}
                onChange={(e) => setQuietStart(e.target.value)}
                className="mt-1 min-h-[38px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2 py-1.5 font-mono text-xs text-slate-100"
              />
            </label>
            <label className="text-xs text-slate-400">
              Quiet End
              <input
                type="time"
                value={quietEnd}
                onChange={(e) => setQuietEnd(e.target.value)}
                className="mt-1 min-h-[38px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2 py-1.5 font-mono text-xs text-slate-100"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-800/80 pt-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSave()}
            className="min-h-[38px] rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
          >
            Save Notification Rules
          </button>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <select
              value={testMode}
              onChange={(e) => setTestMode(e.target.value as WhatsAppDigestMode)}
              className="min-h-[38px] rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="DAILY">DAILY</option>
              <option value="WEEKLY">WEEKLY</option>
              <option value="CRITICAL_ALERT">CRITICAL_ALERT</option>
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePreview()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Test Dedup Gate
            </button>
          </div>
        </div>

        {feedback ? (
          <p className="text-xs text-slate-300" role="status">
            {feedback}
          </p>
        ) : null}
      </Surface>

      <Surface className="p-4 sm:p-5">
        <h3 className="font-display text-sm font-semibold text-slate-100">
          Deduplication & Dispatch Gate Log
        </h3>
        {dispatchLogs.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">
            No dispatch checks logged yet. Use &ldquo;Test Dedup Gate&rdquo; above to verify
            consent, duplicate suppression, and daily cap protection (zero live messages are sent).
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3 font-medium">Time (UTC)</th>
                  <th className="py-2 pr-3 font-medium">Mode</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Dedup Key</th>
                  <th className="py-2 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {dispatchLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {log.attemptedAt.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-200 whitespace-nowrap">
                      {log.mode}
                    </td>
                    <td
                      className={`py-2 pr-3 font-mono font-semibold whitespace-nowrap ${DISPATCH_STATUS_CLASS[log.status]}`}
                    >
                      {log.status}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-500">
                      {log.dedupKey.slice(0, 10)}
                    </td>
                    <td className="py-2 text-slate-300">{log.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>
    </div>
  );
}
