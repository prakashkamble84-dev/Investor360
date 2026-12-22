import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  createBetaConfigSnapshotApi,
  decideBetaAccessRequestApi,
  fetchBetaManagementDashboardApi,
  issueBetaInviteApi,
  revokeBetaInviteApi,
  rollbackBetaConfigSnapshotApi,
  runAutomatedHealthChecksApi,
  triageBetaFeedbackApi,
  updateBetaEmergencyControlsApi,
  updateBetaEnvironmentFlagsApi,
  updateBetaUsageQuotasApi,
} from '../../services/betaApi';
import type {
  BetaManagementDashboardResponse,
  DeploymentEnvironment,
  FeedbackStatus,
} from '../../types/betaProgram';
import { OPPORTUNITY_CATEGORIES } from '../../utils/opportunityDeskEngine';
import { SectionHeader } from '../ui/SectionHeader';
import { Surface } from '../ui/Surface';

const ENV_OPTIONS: ReadonlyArray<DeploymentEnvironment> = ['PRIVATE', 'BETA', 'PRODUCTION'];
const FEEDBACK_STATUSES: ReadonlyArray<FeedbackStatus> = [
  'NEW',
  'TRIAGED',
  'IN_PROGRESS',
  'RESOLVED',
  'WONT_FIX',
];

function fmtTime(iso: string | null): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
}

export function BetaManagementPanel() {
  const [data, setData] = useState<BetaManagementDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteNote, setInviteNote] = useState('');
  const [inviteDays, setInviteDays] = useState('14');
  const [issuedCode, setIssuedCode] = useState<string | null>(null);

  // Quotas form
  const [maxUsers, setMaxUsers] = useState('25');
  const [geminiDaily, setGeminiDaily] = useState('150');
  const [geminiPerUser, setGeminiPerUser] = useState('20');
  const [geminiBudget, setGeminiBudget] = useState('25');
  const [mdDaily, setMdDaily] = useState('500');
  const [mdBudget, setMdBudget] = useState('50');
  const [waDaily, setWaDaily] = useState('100');
  const [waBudget, setWaBudget] = useState('20');

  // Snapshot label
  const [snapshotLabel, setSnapshotLabel] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchBetaManagementDashboardApi();
      setData(res);
      setMaxUsers(String(res.usageQuotas.maxBetaUsers));
      setGeminiDaily(String(res.usageQuotas.geminiDailyCallsLimit));
      setGeminiPerUser(String(res.usageQuotas.perUserDailyGeminiCallsLimit));
      setGeminiBudget(String(res.usageQuotas.geminiMonthlyBudgetUsd));
      setMdDaily(String(res.usageQuotas.marketDataDailyCallsLimit));
      setMdBudget(String(res.usageQuotas.marketDataMonthlyBudgetUsd));
      setWaDaily(String(res.usageQuotas.whatsappDailyMessagesLimit));
      setWaBudget(String(res.usageQuotas.whatsappMonthlyBudgetUsd));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Beta Management Dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAction(fn: () => Promise<string>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const msg = await fn();
      setNotice(msg);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <Surface className="p-6 text-center text-xs text-slate-400">
        Loading Beta Management Dashboard...
      </Surface>
    );
  }

  if (!data) {
    return (
      <div role="alert" className="rounded-md border border-red-900/60 bg-red-950/30 p-4 text-xs text-red-300">
        {error || 'Beta Management Dashboard unavailable.'}
      </div>
    );
  }

  const f = data.environmentFlags;
  const e = data.emergencyControls;

  return (
    <div className="space-y-5">
      {error ? (
        <div role="alert" className="rounded-md border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-300">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="flex items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-950/25 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      ) : null}

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Surface className="p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Environment</div>
          <div className="mt-1 font-mono text-sm font-semibold text-blue-300">{f.environment}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">Invite-only locked</div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Active Beta Users</div>
          <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
            {data.activeBetaUsersCount} / {data.maxBetaUsers}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {data.pendingRequestsCount} pending approval
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Reported Issues</div>
          <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
            {data.feedbackItems.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Avg CSAT: {data.surveySummary.avgCsat ?? '—'} · NPS: {data.surveySummary.avgNps ?? '—'}
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">System Health</div>
          <div
            className={`mt-1 font-mono text-sm font-semibold ${
              data.healthCheck.overallStatus === 'HEALTHY'
                ? 'text-emerald-300'
                : data.healthCheck.overallStatus === 'DEGRADED'
                  ? 'text-amber-300'
                  : 'text-rose-400'
            }`}
          >
            {data.healthCheck.overallStatus}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {data.analytics.errors24h} errors (24h)
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">WhatsApp Gate</div>
          <div className="mt-1 font-mono text-sm font-semibold text-amber-300">
            {data.notificationDeliverySummary.killSwitchOn ? 'PAUSED' : 'ACTIVE'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {data.notificationDeliverySummary.deliveredCount} sent ·{' '}
            {data.notificationDeliverySummary.blockedCount} blocked
          </div>
        </Surface>
      </div>

      {/* Hard Regulatory Locks Banner */}
      <div className="flex items-start gap-2.5 rounded-md border border-slate-700 bg-[#0B0F14] px-4 py-3 text-xs text-slate-300">
        <Lock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="leading-relaxed">
          <strong className="text-slate-100">Hard Safety Locks Active:</strong> Public
          registration, regulated stock recommendations, personalised investment advice, and paid
          subscriptions remain strictly <span className="font-mono text-amber-300">DISABLED</span>{' '}
          across all environments until formal legal and launch approvals are completed.
        </div>
      </div>

      {/* Environment Flags & Privacy Analytics */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Surface className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <SectionHeader
              title="Environment & Feature Flags"
              description="Switch between Private, Beta, and Production presets while keeping legal locks enforced."
            />
            <button
              type="button"
              onClick={() => void load()}
              aria-label="Refresh beta dashboard"
              className="rounded-md border border-slate-700 bg-[#0B0F14] p-1.5 text-slate-300 hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {ENV_OPTIONS.map((env) => (
              <button
                key={env}
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(async () => {
                    await updateBetaEnvironmentFlagsApi({ environment: env });
                    return `Switched active environment preset to ${env}.`;
                  })
                }
                className={`rounded-md border px-3 py-2 text-xs font-mono font-medium transition-colors ${
                  f.environment === env
                    ? 'border-blue-500 bg-blue-950/40 text-blue-200'
                    : 'border-slate-800 bg-[#0B0F14] text-slate-400 hover:text-slate-200'
                }`}
              >
                {env}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {(
              [
                ['inviteOnlyRegistrationEnabled', 'Invite-Only Intake'],
                ['opportunityDeskPrimary', 'Opportunity Desk Primary'],
                ['simplifiedOnboardingEnabled', 'Simplified Onboarding'],
                ['feedbackWidgetEnabled', 'In-App Feedback Widget'],
                ['privacyAnalyticsEnabled', 'Anonymized Analytics'],
                ['aiAssistantEnabled', 'Server Gemini Assistant'],
                ['whatsappSandboxOnly', 'WhatsApp Sandbox Only'],
                ['marketDataAutoSyncEnabled', 'Market Data Auto-Sync'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 cursor-pointer"
              >
                <span className="text-slate-300">{label}</span>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={f[key]}
                  onChange={(ev) =>
                    void runAction(async () => {
                      await updateBetaEnvironmentFlagsApi({ [key]: ev.target.checked });
                      return `Updated ${label}.`;
                    })
                  }
                  className="rounded border-slate-700 bg-[#111620]"
                />
              </label>
            ))}
          </div>
        </Surface>

        <Surface className="p-4 sm:p-5 space-y-4">
          <SectionHeader
            title="Privacy-Conscious Analytics"
            description="One-way SHA-256 user hashes only. Zero raw emails, phone numbers, or IP addresses stored."
          />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
              <div className="text-[11px] text-slate-400">Active (24h / 7d)</div>
              <div className="mt-1 font-mono text-sm text-slate-100 tabular-nums">
                {data.analytics.activeUsers24h} / {data.analytics.activeUsers7d}
              </div>
            </div>
            <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
              <div className="text-[11px] text-slate-400">Onboarding Done</div>
              <div className="mt-1 font-mono text-sm text-emerald-300 tabular-nums">
                {data.analytics.onboardingCompletionRatePct !== null
                  ? `${data.analytics.onboardingCompletionRatePct}%`
                  : '—'}
              </div>
            </div>
            <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
              <div className="text-[11px] text-slate-400">Research Views (7d)</div>
              <div className="mt-1 font-mono text-sm text-slate-100 tabular-nums">
                {data.analytics.researchViews7d}
              </div>
            </div>
            <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
              <div className="text-[11px] text-slate-400">Notification Eng.</div>
              <div className="mt-1 font-mono text-sm text-blue-300 tabular-nums">
                {data.analytics.notificationEngagementRatePct !== null
                  ? `${data.analytics.notificationEngagementRatePct}%`
                  : '—'}
              </div>
            </div>
            <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
              <div className="text-[11px] text-slate-400">D1 / D7 Retention</div>
              <div className="mt-1 font-mono text-sm text-slate-100 tabular-nums">
                {data.analytics.retentionDay1Pct ?? '—'}% / {data.analytics.retentionDay7Pct ?? '—'}%
              </div>
            </div>
            <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
              <div className="text-[11px] text-slate-400">Errors (24h)</div>
              <div className={`mt-1 font-mono text-sm tabular-nums ${data.analytics.errors24h > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
                {data.analytics.errors24h}
              </div>
            </div>
          </div>

          <div className="rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2.5 text-[11px] text-slate-400">
            Data Freshness:{' '}
            <span className={data.dataFreshnessSummary.providerConnected ? 'text-emerald-300' : 'text-amber-300'}>
              {data.dataFreshnessSummary.providerConnected
                ? 'Live NSE/BSE provider configured'
                : 'No commercial live feed connected (stale domains: LIVE_QUOTES, INTRADAY_FEEDS)'}
            </span>
          </div>
        </Surface>
      </div>

      {/* Invite-Only Registration & Access Approvals */}
      <Surface className="p-4 sm:p-5 space-y-4">
        <SectionHeader
          title="Invite-Only Registration & Approval Queue"
          description="Generate single-use hashed invite codes (raw code shown once) and approve or reject beta tester requests."
        />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <input
            type="email"
            value={inviteEmail}
            onChange={(ev) => setInviteEmail(ev.target.value)}
            placeholder="Lock to email (optional)"
            className="rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />
          <input
            type="text"
            value={inviteNote}
            onChange={(ev) => setInviteNote(ev.target.value)}
            placeholder="Note (e.g. Wave 1 analyst)"
            className="rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />
          <input
            type="number"
            min={1}
            max={90}
            value={inviteDays}
            onChange={(ev) => setInviteDays(ev.target.value)}
            placeholder="Expiry days"
            className="rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runAction(async () => {
                const res = await issueBetaInviteApi({
                  emailRestriction: inviteEmail || null,
                  note: inviteNote,
                  expiresInDays: Number(inviteDays) || 14,
                });
                setIssuedCode(res.rawCode);
                setInviteEmail('');
                setInviteNote('');
                return `Generated single-use invite ${res.invite.codeHint}. Copy it now.`;
              })
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            Issue Invite
          </button>
        </div>

        {issuedCode ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-500/40 bg-blue-950/30 px-3.5 py-2.5 text-xs">
            <div>
              <span className="text-slate-300">One-time invite code: </span>
              <span className="font-mono font-semibold text-blue-200">{issuedCode}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(issuedCode);
                setNotice('Invite code copied to clipboard.');
              }}
              className="inline-flex items-center gap-1 rounded border border-blue-500/40 px-2.5 py-1 text-[11px] text-blue-200 hover:bg-blue-900/40"
            >
              <Copy className="h-3 w-3" aria-hidden="true" />
              Copy
            </button>
          </div>
        ) : null}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">
              Pending & Reviewed Access Requests ({data.accessRequests.length})
            </div>
            {data.accessRequests.length === 0 ? (
              <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-4 text-xs text-slate-500">
                No beta access requests submitted yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-1.5 pr-2">Email</th>
                      <th className="py-1.5 pr-2">Status</th>
                      <th className="py-1.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.accessRequests.map((req) => (
                      <tr key={req.id}>
                        <td className="py-2 pr-2">
                          <div className="text-slate-200">{req.email}</div>
                          <div className="text-[10px] text-slate-500">
                            Invite verified: {req.inviteCodeVerified ? 'Yes' : 'No'}
                          </div>
                        </td>
                        <td className="py-2 pr-2 font-mono text-[11px] text-slate-300">{req.status}</td>
                        <td className="py-2">
                          <div className="flex flex-wrap gap-1">
                            {req.status === 'PENDING_APPROVAL' ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction(async () => {
                                      await decideBetaAccessRequestApi(req.id, { decision: 'APPROVE' });
                                      return `Approved beta request for ${req.email}.`;
                                    })
                                  }
                                  className="rounded border border-emerald-600/50 px-2 py-0.5 text-[11px] text-emerald-300 hover:bg-emerald-950/40"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction(async () => {
                                      await decideBetaAccessRequestApi(req.id, { decision: 'REJECT' });
                                      return `Rejected beta request for ${req.email}.`;
                                    })
                                  }
                                  className="rounded border border-rose-600/50 px-2 py-0.5 text-[11px] text-rose-300 hover:bg-rose-950/40"
                                >
                                  Reject
                                </button>
                              </>
                            ) : req.status === 'APPROVED' ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(async () => {
                                    await decideBetaAccessRequestApi(req.id, { decision: 'REVOKE' });
                                    return `Revoked access for ${req.email}.`;
                                  })
                                }
                                className="rounded border border-amber-600/50 px-2 py-0.5 text-[11px] text-amber-300"
                              >
                                Revoke
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">
              Issued Invites ({data.invites.length})
            </div>
            {data.invites.length === 0 ? (
              <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-4 text-xs text-slate-500">
                No invite codes issued yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-1.5 pr-2">Code Hint</th>
                      <th className="py-1.5 pr-2">Status</th>
                      <th className="py-1.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.invites.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-2 pr-2 font-mono text-[11px] text-slate-200">
                          {inv.codeHint}
                        </td>
                        <td className="py-2 pr-2 font-mono text-[11px] text-slate-300">{inv.status}</td>
                        <td className="py-2">
                          {inv.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(async () => {
                                  await revokeBetaInviteApi(inv.id);
                                  return `Revoked invite ${inv.codeHint}.`;
                                })
                              }
                              className="rounded border border-rose-600/50 px-2 py-0.5 text-[11px] text-rose-300 hover:bg-rose-950/40"
                            >
                              Revoke
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </Surface>

      {/* Usage Quotas & Cost Controls */}
      <Surface className="p-4 sm:p-5 space-y-4">
        <SectionHeader
          title="API Cost & Usage Quotas"
          description="Hard stops prevent unexpected Gemini API, market data, and WhatsApp expenses. Alerts trigger at 80%."
        />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {data.usageSnapshots.map((snap) => (
            <div key={snap.service} className="rounded-md border border-slate-800 bg-[#0B0F14] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-slate-200">{snap.service}</span>
                <span
                  className={`font-mono text-[11px] ${
                    snap.limitExceeded
                      ? 'text-rose-400'
                      : snap.warningTriggered
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                  }`}
                >
                  {snap.dailyUtilizationPct}%
                </span>
              </div>
              <progress
                max={100}
                value={Math.min(100, snap.dailyUtilizationPct)}
                className={`h-1.5 w-full rounded bg-slate-800 ${
                  snap.limitExceeded
                    ? 'accent-rose-500'
                    : snap.warningTriggered
                      ? 'accent-amber-400'
                      : 'accent-blue-500'
                }`}
              />
              <div className="text-[11px] text-slate-400 tabular-nums">
                Calls: {snap.dailyCallsUsed}/{snap.dailyCallsLimit} · Est. ${snap.monthlyEstimatedCostUsd}/${snap.monthlyBudgetUsd}/mo
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {[
            ['Max Beta Users', maxUsers, setMaxUsers],
            ['Gemini Daily', geminiDaily, setGeminiDaily],
            ['Gemini / User / Day', geminiPerUser, setGeminiPerUser],
            ['Gemini $/mo Cap', geminiBudget, setGeminiBudget],
            ['Market Data Daily', mdDaily, setMdDaily],
            ['Market Data $/mo', mdBudget, setMdBudget],
            ['WhatsApp Daily', waDaily, setWaDaily],
            ['WhatsApp $/mo', waBudget, setWaBudget],
          ].map(([label, val, setter]) => (
            <div key={label as string}>
              <label className="block text-[11px] text-slate-400 mb-1">{label as string}</label>
              <input
                type="number"
                min={0}
                value={val as string}
                onChange={(ev) => (setter as (v: string) => void)(ev.target.value)}
                className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-100"
              />
            </div>
          ))}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void runAction(async () => {
              await updateBetaUsageQuotasApi({
                maxBetaUsers: Number(maxUsers),
                geminiDailyCallsLimit: Number(geminiDaily),
                perUserDailyGeminiCallsLimit: Number(geminiPerUser),
                geminiMonthlyBudgetUsd: Number(geminiBudget),
                marketDataDailyCallsLimit: Number(mdDaily),
                marketDataMonthlyBudgetUsd: Number(mdBudget),
                whatsappDailyMessagesLimit: Number(waDaily),
                whatsappMonthlyBudgetUsd: Number(waBudget),
              });
              return 'Saved updated beta usage quotas and cost caps.';
            })
          }
          className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
        >
          Save Quota Limits
        </button>
      </Surface>

      {/* Emergency Controls */}
      <Surface className="p-4 sm:p-5 space-y-4 border-amber-500/30">
        <div className="flex items-center gap-2 text-amber-300">
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <SectionHeader
            title="Emergency Kill Switches"
            description="Instantly pause registration, research publication, WhatsApp delivery, or individual Opportunity Desk strategies."
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          {(
            [
              ['registrationSuspended', 'Suspend Registration'],
              ['researchPublicationSuspended', 'Suspend Publication'],
              ['whatsappSuspended', 'Suspend WhatsApp'],
              ['globalMaintenanceMode', 'Maintenance Mode'],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2.5 cursor-pointer ${
                e[key]
                  ? 'border-rose-500/60 bg-rose-950/30 text-rose-200'
                  : 'border-slate-800 bg-[#0B0F14] text-slate-300'
              }`}
            >
              <span className="font-medium">{label}</span>
              <input
                type="checkbox"
                disabled={busy}
                checked={e[key]}
                onChange={(ev) =>
                  void runAction(async () => {
                    await updateBetaEmergencyControlsApi({ [key]: ev.target.checked });
                    return `${label} set to ${ev.target.checked ? 'ACTIVE (PAUSED)' : 'OFF'}.`;
                  })
                }
              />
            </label>
          ))}
        </div>
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-400">
            Suspend Individual Opportunity Desk Strategies
          </div>
          <div className="flex flex-wrap gap-2">
            {OPPORTUNITY_CATEGORIES.map((cat) => {
              const paused = e.suspendedStrategies.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      const next = paused
                        ? e.suspendedStrategies.filter((s) => s !== cat.id)
                        : [...e.suspendedStrategies, cat.id];
                      await updateBetaEmergencyControlsApi({ suspendedStrategies: next });
                      return `${cat.label} ${paused ? 'resumed' : 'suspended'}.`;
                    })
                  }
                  className={`rounded-md border px-2.5 py-1.5 text-[11px] font-medium ${
                    paused
                      ? 'border-rose-500/60 bg-rose-950/30 text-rose-200'
                      : 'border-slate-800 bg-[#0B0F14] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {paused ? 'Paused: ' : ''}
                  {cat.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </Surface>

      {/* Feedback Triage */}
      <Surface className="p-4 sm:p-5 space-y-3">
        <SectionHeader
          title={`Feedback, Bugs & Feature Requests (${data.feedbackItems.length})`}
          description="Triage reports submitted through the in-app beta feedback widget."
        />
        {data.feedbackItems.length === 0 ? (
          <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-4 text-xs text-slate-500">
            No beta feedback submitted yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Report</th>
                  <th className="py-2 pr-3">Module</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {data.feedbackItems.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="py-2 pr-3 font-mono text-[11px] text-blue-300 whitespace-nowrap">
                      {item.type} · {item.severity}
                    </td>
                    <td className="py-2 pr-3 min-w-[200px]">
                      <div className="font-medium text-slate-200">{item.title}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{item.description}</div>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {item.moduleId}
                    </td>
                    <td className="py-2">
                      <select
                        value={item.status}
                        aria-label={`Update status for ${item.title}`}
                        onChange={(ev) =>
                          void runAction(async () => {
                            await triageBetaFeedbackApi(item.id, {
                              status: ev.target.value as FeedbackStatus,
                            });
                            return `Updated feedback status to ${ev.target.value}.`;
                          })
                        }
                        className="rounded border border-slate-800 bg-[#0B0F14] px-2 py-1 text-[11px] text-slate-200"
                      >
                        {FEEDBACK_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      {/* Automated Health Checks, Redacted Logs & Backup Snapshots */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Surface className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-blue-400" aria-hidden="true" />
              <SectionHeader
                title="Automated Health Checks"
                description={`Uptime: ${data.healthCheck.uptimeSeconds}s · RSS: ${data.healthCheck.memoryRssMb} MB`}
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  const res = await runAutomatedHealthChecksApi();
                  return `Automated health check completed: ${res.overallStatus}.`;
                })
              }
              className="rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
            >
              Run Check
            </button>
          </div>
          <div className="space-y-1.5 text-xs">
            {data.healthCheck.checks.map((chk) => (
              <div
                key={chk.name}
                className="flex items-start justify-between gap-3 rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2"
              >
                <div>
                  <div className="text-slate-200 font-medium">{chk.name}</div>
                  <div className="text-[11px] text-slate-400">{chk.detail}</div>
                </div>
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    chk.status === 'PASS'
                      ? 'text-emerald-300'
                      : chk.status === 'WARN'
                        ? 'text-amber-300'
                        : 'text-rose-400'
                  }`}
                >
                  {chk.status}
                </span>
              </div>
            ))}
          </div>
        </Surface>

        <Surface className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Archive className="h-4 w-4 text-blue-400" aria-hidden="true" />
            <SectionHeader
              title="Backup Snapshots & Rollback"
              description="SHA-256 verified config snapshots for instant rollback of flags, quotas, and emergency controls."
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={snapshotLabel}
              onChange={(ev) => setSnapshotLabel(ev.target.value)}
              placeholder="Snapshot label (e.g. Pre-Wave-1)"
              className="flex-1 rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  const snap = await createBetaConfigSnapshotApi(snapshotLabel || 'Manual Snapshot');
                  setSnapshotLabel('');
                  return `Created verified snapshot "${snap.label}".`;
                })
              }
              className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
            >
              Snapshot
            </button>
          </div>
          {data.snapshots.length === 0 ? (
            <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3 text-xs text-slate-500">
              No configuration snapshots recorded yet.
            </div>
          ) : (
            <div className="space-y-1.5 text-xs max-h-48 overflow-y-auto">
              {data.snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200 truncate">{snap.label}</div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {fmtTime(snap.createdAt)} · {snap.manifestChecksum.slice(0, 12)}…
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await rollbackBetaConfigSnapshotApi(snap.id);
                        return `Rolled back to snapshot "${snap.label}".`;
                      })
                    }
                    className="inline-flex items-center gap-1 rounded border border-amber-500/40 px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-950/30 shrink-0"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Rollback
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-slate-800 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Recent Redacted Application Logs ({data.recentLogs.length})
            </div>
            <div className="max-h-40 overflow-y-auto rounded-md border border-slate-800 bg-[#0B0F14] p-2 space-y-1 font-mono text-[10px]">
              {data.recentLogs.length === 0 ? (
                <div className="text-slate-500">No log events recorded in this session.</div>
              ) : (
                data.recentLogs.slice(0, 15).map((log) => (
                  <div key={log.id} className="text-slate-300">
                    <span className={log.level === 'ERROR' || log.level === 'CRITICAL' ? 'text-rose-400' : log.level === 'WARN' ? 'text-amber-300' : 'text-blue-300'}>
                      [{log.level}]
                    </span>{' '}
                    <span className="text-slate-500">{log.source}:</span> {log.message}
                  </div>
                ))
              )}
            </div>
          </div>
        </Surface>
      </div>
    </div>
  );
}
