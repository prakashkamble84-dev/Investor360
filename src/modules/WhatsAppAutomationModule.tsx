import {
  AlertTriangle,
  CheckCircle2,
  MessageSquare,
  Play,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl, type SegmentedOption } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import {
  createWhatsAppCampaignApi,
  enqueueWhatsAppJobApi,
  fetchWhatsAppAutomationDashboardApi,
  processWhatsAppQueueApi,
  saveWhatsAppPreferencesApi,
  unsubscribeWhatsAppAutomationApi,
  updateWhatsAppSettingsApi,
} from '../services/api';
import type { OpportunityCategory } from '../types/opportunityDesk';
import type {
  NotificationEventType,
  NotificationFrequency,
  NotificationJobStatus,
  NotificationLanguage,
  WhatsAppAutomationDashboardResponse,
} from '../types/whatsappAutomation';

type WhatsAppTab = 'overview' | 'templates' | 'queue' | 'webhooks';

const TAB_OPTIONS: ReadonlyArray<SegmentedOption<WhatsAppTab>> = [
  { value: 'overview', label: 'Overview & Controls' },
  { value: 'templates', label: 'Templates & Campaigns' },
  { value: 'queue', label: 'Queue & Delivery' },
  { value: 'webhooks', label: 'Webhooks, Usage & Costs' },
];

const EVENT_LABELS: ReadonlyArray<{ id: NotificationEventType; label: string; gated: boolean }> = [
  { id: 'DAILY_MARKET_BRIEFING', label: 'Daily Market Briefing', gated: false },
  { id: 'APPROVED_NEW_OPPORTUNITY', label: 'Approved New Stock Opportunities', gated: true },
  { id: 'VALUATION_ALERT', label: 'Valuation Alerts', gated: true },
  { id: 'QUARTERLY_RESULT', label: 'Quarterly Results', gated: false },
  { id: 'CORPORATE_ANNOUNCEMENT', label: 'Corporate Announcements', gated: false },
  { id: 'PORTFOLIO_RISK_WARNING', label: 'Portfolio Risk Warnings', gated: false },
  { id: 'THESIS_CHANGE', label: 'Investment Thesis Changes', gated: true },
  { id: 'WEEKLY_RESEARCH_DIGEST', label: 'Weekly Research Digest', gated: false },
];

const OPPORTUNITY_CATEGORY_LABELS: ReadonlyArray<{ id: OpportunityCategory; label: string }> = [
  { id: 'SHORT_TERM', label: 'Short-Term' },
  { id: 'SWING', label: 'Swing' },
  { id: 'LONG_TERM_COMPOUNDERS', label: 'Long-Term Compounders' },
  { id: 'MULTIBAGGER_WATCHLIST', label: 'Multibagger Watchlist' },
  { id: 'UNDERVALUED', label: 'Undervalued' },
  { id: 'DIVIDEND', label: 'Dividend' },
  { id: 'TURNAROUND', label: 'Turnaround' },
];

const CONSENT_TEXT_PREVIEW: Record<NotificationLanguage, string> = {
  en: 'I explicitly opt in to receive INVESTOR360 analytical WhatsApp alerts for selected categories. Messages are research updates only (not SEBI-registered investment advice). Reply STOP anytime to unsubscribe.',
  hi: 'मैं चयनित श्रेणियों के लिए INVESTOR360 विश्लेषणात्मक व्हाट्सएप अलर्ट प्राप्त करने हेतु स्पष्ट सहमति देता/देती हूँ। यह केवल शोध जानकारी है, निवेश सलाह नहीं। कभी भी STOP लिखकर बंद करें।',
  mr: 'मी निवडलेल्या श्रेणींसाठी INVESTOR360 विश्लेषणात्मक व्हॉट्सअॅप सूचना मिळवण्यास स्पष्ट संमती देतो/देते. हे केवळ संशोधन अपडेट आहेत, गुंतवणूक सल्ला नाही. बंद करण्यासाठी STOP पाठवा.',
};

const LANGUAGE_LABELS: Record<NotificationLanguage, string> = {
  en: 'English (en)',
  hi: 'Hindi (hi)',
  mr: 'Marathi (mr)',
};

const JOB_STATUS_COLOR: Record<NotificationJobStatus, string> = {
  QUEUED: 'text-sky-300',
  SCHEDULED: 'text-sky-300',
  RETRYING: 'text-amber-300',
  SENT: 'text-emerald-300',
  DELIVERED: 'text-emerald-300',
  READ: 'text-emerald-200',
  FAILED: 'text-rose-400',
  DEAD_LETTER: 'text-rose-400',
  CANCELLED: 'text-slate-400',
  BLOCKED_KILL_SWITCH: 'text-amber-300',
  BLOCKED_NO_CONSENT: 'text-amber-300',
  BLOCKED_UNVERIFIED_DATA: 'text-rose-300',
  BLOCKED_QUIET_HOURS: 'text-sky-300',
  DEDUPLICATED: 'text-slate-300',
  UNCONFIGURED: 'text-amber-300',
  SANDBOX_HELD: 'text-blue-300',
};

function formatUtc(iso: string | null): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
}

export function WhatsAppAutomationModule() {
  const [activeTab, setActiveTab] = useState<WhatsAppTab>('overview');
  const [dashboard, setDashboard] = useState<WhatsAppAutomationDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Preferences form state
  const [phoneInput, setPhoneInput] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<NotificationLanguage>('en');
  const [frequency, setFrequency] = useState<NotificationFrequency>('DAILY');
  const [enabledEvents, setEnabledEvents] = useState<NotificationEventType[]>(
    EVENT_LABELS.map((e) => e.id),
  );
  const [enabledCategories, setEnabledCategories] = useState<OpportunityCategory[]>([
    'LONG_TERM_COMPOUNDERS',
    'UNDERVALUED',
    'DIVIDEND',
  ]);
  const [quietStart, setQuietStart] = useState('22:00');
  const [quietEnd, setQuietEnd] = useState('07:30');
  const [allowCriticalQuiet, setAllowCriticalQuiet] = useState(true);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [optedInToggle, setOptedInToggle] = useState(false);

  // Templates & Campaigns state
  const [templateLangFilter, setTemplateLangFilter] = useState<'all' | NotificationLanguage>('all');
  const [campaignName, setCampaignName] = useState('');
  const [campaignEvent, setCampaignEvent] = useState<NotificationEventType>('DAILY_MARKET_BRIEFING');
  const [campaignLanguage, setCampaignLanguage] = useState<NotificationLanguage>('en');
  const [campaignDateTime, setCampaignDateTime] = useState('');

  // Queue enqueue tester state
  const [testEvent, setTestEvent] = useState<NotificationEventType>('APPROVED_NEW_OPPORTUNITY');
  const [testSymbol, setTestSymbol] = useState('TCS');
  const [testHeadline, setTestHeadline] = useState('Valuation margin-of-safety threshold review');
  const [testFacts, setTestFacts] = useState('Verified Ind AS filing timestamp attached');
  const [testRisks, setTestRisks] = useState('Macro demand slowdown & currency volatility');
  const [testResearchApproved, setTestResearchApproved] = useState(false);
  const [testDataFresh, setTestDataFresh] = useState(true);
  const [testLangOverride, setTestLangOverride] = useState<NotificationLanguage>('en');

  const syncFormFromDashboard = useCallback((data: WhatsAppAutomationDashboardResponse) => {
    setPreferredLanguage(data.preferences.preferredLanguage);
    setFrequency(data.preferences.frequency);
    setEnabledEvents(data.preferences.enabledEventTypes);
    setEnabledCategories(data.preferences.enabledOpportunityCategories);
    setQuietStart(data.preferences.quietHoursStartIst);
    setQuietEnd(data.preferences.quietHoursEndIst);
    setAllowCriticalQuiet(data.preferences.allowCriticalDuringQuietHours);
    setOptedInToggle(data.preferences.optedIn);
    setConsentAccepted(Boolean(data.preferences.consentRecordedAt));
    setTestLangOverride(data.preferences.preferredLanguage);
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchWhatsAppAutomationDashboardApi();
      setDashboard(data);
      syncFormFromDashboard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load WhatsApp Automation dashboard.');
    } finally {
      setLoading(false);
    }
  }, [syncFormFromDashboard]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleToggleSetting = async (patch: {
    masterKillSwitch?: boolean;
    sandboxMode?: boolean;
  }) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await updateWhatsAppSettingsApi(patch);
      await loadDashboard();
      if (typeof patch.masterKillSwitch === 'boolean') {
        setNotice(
          patch.masterKillSwitch
            ? 'Master kill switch enabled. All outbound WhatsApp messages are now halted.'
            : 'Master kill switch disabled. Sandbox mode and consent/approval gates remain enforced.',
        );
      } else if (typeof patch.sandboxMode === 'boolean') {
        setNotice(
          patch.sandboxMode
            ? 'Sandbox mode enabled. Payloads will be validated and held without calling Meta Cloud API.'
            : 'Sandbox mode disabled. Live dispatch still requires Meta credentials, kill switch OFF, consent, and approved research.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update automation settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePreferences = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await saveWhatsAppPreferencesApi({
        optedIn: optedInToggle,
        consentAccepted,
        phoneNumber: phoneInput.trim() || undefined,
        preferredLanguage,
        frequency,
        enabledEventTypes: enabledEvents,
        enabledOpportunityCategories: enabledCategories,
        quietHoursStartIst: quietStart,
        quietHoursEndIst: quietEnd,
        allowCriticalDuringQuietHours: allowCriticalQuiet,
      });
      setPhoneInput('');
      setNotice('Notification preferences and consent record saved.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnsubscribe = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await unsubscribeWhatsAppAutomationApi();
      setNotice('Unsubscribed. Consent revoked and all pending queued notifications were cancelled.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unsubscribe.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCampaign = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const scheduledIso = campaignDateTime
        ? new Date(campaignDateTime).toISOString()
        : new Date(Date.now() + 60 * 60 * 1000).toISOString();
      const created = await createWhatsAppCampaignApi({
        name: campaignName,
        eventType: campaignEvent,
        language: campaignLanguage,
        scheduledForIso: scheduledIso,
      });
      setCampaignName('');
      setNotice(`Campaign "${created.name}" recorded with status ${created.status}.`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule campaign.');
    } finally {
      setBusy(false);
    }
  };

  const handleEnqueueTest = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const job = await enqueueWhatsAppJobApi({
        summary: {
          eventType: testEvent,
          symbol: testSymbol.trim() || null,
          headline: testHeadline.trim(),
          keyFacts: testFacts.split(';').map((s) => s.trim()).filter(Boolean),
          keyRisks: testRisks.split(';').map((s) => s.trim()).filter(Boolean),
          dataAsOfIso: new Date().toISOString(),
          researchPath: '/#/opportunity-desk',
          researchApproved: testResearchApproved,
          dataVerifiedAndFresh: testDataFresh,
        },
        languageOverride: testLangOverride,
      });
      setNotice(`Notification evaluated: status ${job.status}${job.failureReason ? ` — ${job.failureReason}` : ''}`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enqueue notification.');
    } finally {
      setBusy(false);
    }
  };

  const handleProcessQueue = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await processWhatsAppQueueApi();
      setNotice(
        `Queue run complete — Processed: ${res.processed}, Sent: ${res.sent}, Held/Blocked: ${res.heldOrBlocked}, Failed: ${res.failed}.`,
      );
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process queue.');
    } finally {
      setBusy(false);
    }
  };

  const toggleEventType = (id: NotificationEventType) => {
    setEnabledEvents((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleOppCategory = (id: OpportunityCategory) => {
    setEnabledCategories((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const filteredTemplates = (dashboard?.templates ?? []).filter(
    (tpl) => templateLangFilter === 'all' || tpl.language === templateLangFilter,
  );

  return (
    <div className="space-y-5">
      <Surface className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-400">
              <span>01D</span>
              <span>·</span>
              <span>Meta WhatsApp Business Cloud API</span>
              <span>·</span>
              <span className={dashboard?.meta.configured ? 'text-emerald-300' : 'text-amber-300'}>
                {dashboard?.meta.status ?? 'LOADING'}
              </span>
            </div>
            <h1 className="mt-1 font-display text-lg font-semibold text-slate-100">
              WhatsApp Automation &amp; Notification Engine
            </h1>
            <p className="mt-1 text-xs text-slate-400 max-w-3xl">
              Official Meta Cloud API orchestration with explicit opt-in consent, multilingual templates (EN / HI / MR),
              HMAC-SHA256 webhooks, STOP revocation, kill switch, and sandbox testing mode. Live sends never simulate success.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy || loading}
              onClick={() => void loadDashboard()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-4">
          <SegmentedControl
            options={TAB_OPTIONS}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="WhatsApp Automation sections"
          />
        </div>
      </Surface>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-start gap-2 rounded-md border border-blue-500/40 bg-blue-950/30 px-4 py-3 text-xs text-blue-100">
          <MessageSquare className="h-4 w-4 shrink-0 mt-0.5 text-blue-400" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      ) : null}

      {dashboard ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Surface className="p-4">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Meta Cloud API
              </div>
              <div className={`mt-1 font-mono text-base font-semibold tabular-nums ${dashboard.meta.configured ? 'text-emerald-300' : 'text-amber-300'}`}>
                {dashboard.meta.status}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Graph {dashboard.meta.graphApiVersion} · {dashboard.meta.missingEnvVars.length} missing env vars
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Master Kill Switch
              </div>
              <div className={`mt-1 font-mono text-base font-semibold ${dashboard.settings.masterKillSwitch ? 'text-amber-300' : 'text-emerald-300'}`}>
                {dashboard.settings.masterKillSwitch ? 'ON (BLOCKED)' : 'OFF (GATED)'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Safe default halts all outbound traffic
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Sandbox Mode
              </div>
              <div className={`mt-1 font-mono text-base font-semibold ${dashboard.settings.sandboxMode ? 'text-blue-300' : 'text-amber-300'}`}>
                {dashboard.settings.sandboxMode ? 'ON (HELD)' : 'OFF (LIVE ELIGIBLE)'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Holds payloads without live Meta API calls
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Recipient Consent
              </div>
              <div className={`mt-1 font-mono text-base font-semibold ${dashboard.preferences.optedIn ? 'text-emerald-300' : 'text-slate-300'}`}>
                {dashboard.preferences.optedIn ? 'OPTED IN' : dashboard.preferences.stopCommandReceivedAt ? 'STOPPED' : 'NOT OPTED IN'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                {dashboard.preferences.recipientPhoneMasked ?? 'No phone saved'}
              </div>
            </Surface>
          </div>

          {dashboard.databaseNotice ? (
            <div className="rounded-md border border-slate-800 bg-[#0D121B] px-4 py-2.5 text-[11px] text-slate-400">
              {dashboard.databaseNotice}
            </div>
          ) : null}

          {activeTab === 'overview' ? (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="space-y-5 xl:col-span-5">
                <Surface className="p-4 sm:p-5 space-y-4">
                  <SectionHeader
                    title="Safety Switches"
                    description="Live messaging remains disabled until you explicitly disable both switches AND configure server-side Meta credentials."
                  />

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3 rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100">Master Kill Switch</div>
                        <div className="text-[11px] text-slate-400">
                          When ON, every outbound message and campaign is blocked immediately.
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleToggleSetting({
                            masterKillSwitch: !dashboard.settings.masterKillSwitch,
                          })
                        }
                        className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium shrink-0 disabled:opacity-50 ${
                          dashboard.settings.masterKillSwitch
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                            : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                        }`}
                      >
                        <Power className="h-3.5 w-3.5" aria-hidden="true" />
                        {dashboard.settings.masterKillSwitch ? 'Keep ON (Turn OFF)' : 'Turn ON Kill Switch'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100">Sandbox Testing Mode</div>
                        <div className="text-[11px] text-slate-400">
                          Validates consent, templates, and freshness without calling Meta Graph API.
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleToggleSetting({
                            sandboxMode: !dashboard.settings.sandboxMode,
                          })
                        }
                        className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium shrink-0 disabled:opacity-50 ${
                          dashboard.settings.sandboxMode
                            ? 'border-blue-500/40 bg-blue-500/15 text-blue-200 hover:bg-blue-500/25'
                            : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {dashboard.settings.sandboxMode ? 'Disable Sandbox' : 'Enable Sandbox'}
                      </button>
                    </div>
                  </div>
                </Surface>

                <Surface className="p-4 sm:p-5 space-y-3">
                  <SectionHeader
                    title="Server Credentials Checklist"
                    description="Credentials are read strictly from server environment variables and are never entered or exposed in the browser."
                  />
                  <div className="divide-y divide-slate-800/80">
                    {dashboard.meta.requiredCredentialsChecklist.map((item) => (
                      <div key={item.envVar} className="flex items-start justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <div className="font-mono text-xs text-slate-200">{item.envVar}</div>
                          <div className="text-[11px] text-slate-400">{item.purpose}</div>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] shrink-0 ${
                            item.configured ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                        >
                          {item.configured ? (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {item.configured ? 'SET' : 'MISSING'}
                        </span>
                      </div>
                    ))}
                  </div>
                </Surface>
              </div>

              <div className="xl:col-span-7">
                <Surface className="p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <SectionHeader
                      title="Notification Preferences & Explicit Consent"
                      description="Choose language, frequency, IST quiet hours, event types, and opportunity categories. STOP commands revoke consent immediately."
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUnsubscribe()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-950/30 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/40 disabled:opacity-50"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      Unsubscribe / STOP
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-300">
                        WhatsApp Phone (E.164)
                      </span>
                      <input
                        type="tel"
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder={dashboard.preferences.recipientPhoneMasked ?? '+919876543210'}
                        className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-300">Preferred Language</span>
                      <select
                        value={preferredLanguage}
                        onChange={(e) => setPreferredLanguage(e.target.value as NotificationLanguage)}
                        className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="en">English (en)</option>
                        <option value="hi">Hindi (hi)</option>
                        <option value="mr">Marathi (mr)</option>
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-300">Delivery Frequency</span>
                      <select
                        value={frequency}
                        onChange={(e) => setFrequency(e.target.value as NotificationFrequency)}
                        className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="REALTIME">Real-time</option>
                        <option value="DAILY">Daily Digest</option>
                        <option value="WEEKLY">Weekly Digest</option>
                        <option value="CRITICAL_ONLY">Critical Risk Alerts Only</option>
                      </select>
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium text-slate-300">Quiet Start (IST)</span>
                        <input
                          type="time"
                          value={quietStart}
                          onChange={(e) => setQuietStart(e.target.value)}
                          className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium text-slate-300">Quiet End (IST)</span>
                        <input
                          type="time"
                          value={quietEnd}
                          onChange={(e) => setQuietEnd(e.target.value)}
                          className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      Notification Event Types (8)
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {EVENT_LABELS.map((evt) => (
                        <label
                          key={evt.id}
                          className="flex items-start gap-2 rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-200 cursor-pointer hover:border-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={enabledEvents.includes(evt.id)}
                            onChange={() => toggleEventType(evt.id)}
                            className="mt-0.5 rounded border-slate-600 bg-slate-900 text-blue-500"
                          />
                          <span>
                            {evt.label}
                            {evt.gated ? (
                              <span className="ml-1 text-[10px] font-mono text-amber-300">
                                [Approval Gate]
                              </span>
                            ) : null}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      Opportunity Categories
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {OPPORTUNITY_CATEGORY_LABELS.map((cat) => (
                        <label
                          key={cat.id}
                          className="flex items-center gap-2 rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-300 cursor-pointer hover:border-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={enabledCategories.includes(cat.id)}
                            onChange={() => toggleOppCategory(cat.id)}
                            className="rounded border-slate-600 bg-slate-900 text-blue-500"
                          />
                          <span className="truncate">{cat.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                    <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowCriticalQuiet}
                        onChange={(e) => setAllowCriticalQuiet(e.target.checked)}
                        className="rounded border-slate-600 bg-slate-900 text-blue-500"
                      />
                      Allow CRITICAL Portfolio Risk Warnings during IST quiet hours
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={optedInToggle}
                        onChange={(e) => setOptedInToggle(e.target.checked)}
                        className="rounded border-slate-600 bg-slate-900 text-blue-500"
                      />
                      Enable WhatsApp opt-in for this private workspace
                    </label>
                    <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentAccepted}
                        onChange={(e) => setConsentAccepted(e.target.checked)}
                        className="mt-0.5 rounded border-slate-600 bg-slate-900 text-blue-500"
                      />
                      <span className="text-[11px] leading-relaxed">
                        {CONSENT_TEXT_PREVIEW[preferredLanguage]}
                      </span>
                    </label>
                    <div className="text-[11px] font-mono text-slate-500 pt-1">
                      Last consent: {formatUtc(dashboard.preferences.consentRecordedAt)} · Last unsubscribe/STOP:{' '}
                      {formatUtc(dashboard.preferences.stopCommandReceivedAt ?? dashboard.preferences.unsubscribedAt)}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSavePreferences()}
                      className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                    >
                      Save Preferences &amp; Consent Record
                    </button>
                  </div>
                </Surface>
              </div>
            </div>
          ) : null}

          {activeTab === 'templates' ? (
            <div className="space-y-5">
              <Surface className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <SectionHeader
                    title={`Localized Meta Templates (${filteredTemplates.length})`}
                    description="All 8 event types across English, Hindi, and Marathi under the Meta Utility category."
                  />
                  <select
                    value={templateLangFilter}
                    onChange={(e) => setTemplateLangFilter(e.target.value as 'all' | NotificationLanguage)}
                    aria-label="Filter templates by language"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs text-slate-100"
                  >
                    <option value="all">All Languages (24)</option>
                    <option value="en">English (8)</option>
                    <option value="hi">Hindi (8)</option>
                    <option value="mr">Marathi (8)</option>
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                        <th className="py-2 pr-3 font-medium">Template Name</th>
                        <th className="py-2 pr-3 font-medium">Language</th>
                        <th className="py-2 pr-3 font-medium">Category</th>
                        <th className="py-2 pr-3 font-medium">Approval</th>
                        <th className="py-2 font-medium">Body Preview</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {filteredTemplates.map((tpl) => (
                        <tr key={tpl.id} className="align-top">
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-200 whitespace-nowrap">
                            {tpl.templateName}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                            {LANGUAGE_LABELS[tpl.language]}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400">
                            {tpl.metaCategory}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-amber-300 whitespace-nowrap">
                            {tpl.approvalStatus}
                          </td>
                          <td className="py-2.5 text-[11px] text-slate-300 min-w-[260px]">
                            <div>{tpl.bodyPreview}</div>
                            <div className="mt-1 text-[10px] text-slate-500">{tpl.footerText}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Surface>

              <Surface className="p-4 sm:p-5 space-y-4">
                <SectionHeader
                  title="Scheduled Campaigns"
                  description="Campaigns automatically inherit the Master Kill Switch and Sandbox Mode states."
                />

                <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                  <input
                    type="text"
                    value={campaignName}
                    onChange={(e) => setCampaignName(e.target.value)}
                    placeholder="Campaign name (e.g., Monday Market Brief)"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
                  />
                  <select
                    value={campaignEvent}
                    onChange={(e) => setCampaignEvent(e.target.value as NotificationEventType)}
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  >
                    {EVENT_LABELS.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={campaignLanguage}
                    onChange={(e) => setCampaignLanguage(e.target.value as NotificationLanguage)}
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="en">English (en)</option>
                    <option value="hi">Hindi (hi)</option>
                    <option value="mr">Marathi (mr)</option>
                  </select>
                  <input
                    type="datetime-local"
                    value={campaignDateTime}
                    onChange={(e) => setCampaignDateTime(e.target.value)}
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 font-mono text-xs text-slate-100"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busy || campaignName.trim().length < 3}
                    onClick={() => void handleCreateCampaign()}
                    className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    Schedule Campaign
                  </button>
                </div>

                {dashboard.campaigns.length === 0 ? (
                  <div className="rounded-md border border-slate-800 bg-[#0B0F14] px-4 py-6 text-center text-xs text-slate-400">
                    No scheduled campaigns recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                          <th className="py-2 pr-3 font-medium">Name</th>
                          <th className="py-2 pr-3 font-medium">Event</th>
                          <th className="py-2 pr-3 font-medium">Lang</th>
                          <th className="py-2 pr-3 font-medium">Scheduled For</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 font-medium text-right">Recipients</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {dashboard.campaigns.map((camp) => (
                          <tr key={camp.id}>
                            <td className="py-2.5 pr-3 text-slate-100 font-medium">{camp.name}</td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400">{camp.eventType}</td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300">{camp.language}</td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] tabular-nums text-slate-300">
                              {formatUtc(camp.scheduledFor)}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-amber-300">{camp.status}</td>
                            <td className="py-2.5 font-mono text-[11px] tabular-nums text-right text-slate-200">
                              {camp.recipientCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Surface>
            </div>
          ) : null}

          {activeTab === 'queue' ? (
            <div className="space-y-5">
              <Surface className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <SectionHeader
                    title="Safety-Gated Dispatch Tester"
                    description="Evaluate the full gate chain (kill switch, deduplication, consent/STOP, approval, freshness, daily cap, quiet hours, sandbox, Meta credentials)."
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleProcessQueue()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-blue-500/40 bg-blue-600/20 px-3 py-2 text-xs font-medium text-blue-200 hover:bg-blue-600/30 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Process Queue
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <select
                    value={testEvent}
                    onChange={(e) => setTestEvent(e.target.value as NotificationEventType)}
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  >
                    {EVENT_LABELS.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={testSymbol}
                    onChange={(e) => setTestSymbol(e.target.value.toUpperCase())}
                    placeholder="NSE/BSE Symbol (optional)"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 font-mono text-xs text-slate-100"
                  />
                  <select
                    value={testLangOverride}
                    onChange={(e) => setTestLangOverride(e.target.value as NotificationLanguage)}
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="en">English (en)</option>
                    <option value="hi">Hindi (hi)</option>
                    <option value="mr">Marathi (mr)</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <input
                    type="text"
                    value={testHeadline}
                    onChange={(e) => setTestHeadline(e.target.value)}
                    placeholder="Headline"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  />
                  <input
                    type="text"
                    value={testFacts}
                    onChange={(e) => setTestFacts(e.target.value)}
                    placeholder="Verified facts (semicolon-separated)"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  />
                  <input
                    type="text"
                    value={testRisks}
                    onChange={(e) => setTestRisks(e.target.value)}
                    placeholder="Key risks (semicolon-separated)"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={testResearchApproved}
                        onChange={(e) => setTestResearchApproved(e.target.checked)}
                        className="rounded border-slate-600 bg-slate-900 text-blue-500"
                      />
                      Owner-approved research
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={testDataFresh}
                        onChange={(e) => setTestDataFresh(e.target.checked)}
                        className="rounded border-slate-600 bg-slate-900 text-blue-500"
                      />
                      Verified &amp; fresh market data
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !testHeadline.trim()}
                    onClick={() => void handleEnqueueTest()}
                    className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    Enqueue &amp; Evaluate Gates
                  </button>
                </div>
              </Surface>

              <Surface className="p-4 sm:p-5 space-y-3">
                <SectionHeader
                  title={`Notification Queue (${dashboard.queue.length})`}
                  description={`Failed or data-blocked messages: ${dashboard.failedMessages.length}`}
                />
                {dashboard.queue.length === 0 ? (
                  <div className="rounded-md border border-slate-800 bg-[#0B0F14] px-4 py-8 text-center text-xs text-slate-400">
                    Queue is empty. Use the Safety-Gated Dispatch Tester above to inspect gate evaluations.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 pr-3 font-medium">Event / Template</th>
                          <th className="py-2 pr-3 font-medium">Lang</th>
                          <th className="py-2 pr-3 font-medium">Retries</th>
                          <th className="py-2 pr-3 font-medium">Created</th>
                          <th className="py-2 font-medium">Summary / Gate Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {dashboard.queue.map((job) => (
                          <tr key={job.id} className="align-top">
                            <td className={`py-2.5 pr-3 font-mono text-[11px] whitespace-nowrap ${JOB_STATUS_COLOR[job.status]}`}>
                              {job.status}
                            </td>
                            <td className="py-2.5 pr-3">
                              <div className="font-mono text-[11px] text-slate-200">{job.eventType}</div>
                              <div className="text-[10px] text-slate-500 font-mono">{job.templateName}</div>
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300">{job.language}</td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] tabular-nums text-slate-300">
                              {job.retryCount}/{job.maxRetries}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap">
                              {formatUtc(job.createdAt)}
                            </td>
                            <td className="py-2.5 text-[11px] text-slate-300 min-w-[260px]">
                              <div>{job.summaryText}</div>
                              {job.failureReason ? (
                                <div className="mt-1 font-mono text-[10px] text-amber-300">
                                  Gate: {job.failureReason}
                                </div>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Surface>
            </div>
          ) : null}

          {activeTab === 'webhooks' ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Surface className="p-4 sm:p-5 space-y-3">
                  <SectionHeader
                    title="Meta Webhook Endpoint"
                    description="Every inbound POST payload requires a valid HMAC-SHA256 X-Hub-Signature-256 header."
                  />
                  <div className="space-y-2 rounded-md border border-slate-800 bg-[#0B0F14] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Callback Path</span>
                      <span className="font-mono text-slate-100">{dashboard.meta.webhookCallbackPath}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">GET Challenge Token</span>
                      <span className={`font-mono ${dashboard.meta.webhookVerifyConfigured ? 'text-emerald-300' : 'text-amber-300'}`}>
                        {dashboard.meta.webhookVerifyConfigured ? 'CONFIGURED' : 'UNCONFIGURED'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">POST HMAC App Secret</span>
                      <span className={`font-mono ${dashboard.meta.appSecretConfigured ? 'text-emerald-300' : 'text-amber-300'}`}>
                        {dashboard.meta.appSecretConfigured ? 'CONFIGURED' : 'UNCONFIGURED'}
                      </span>
                    </div>
                  </div>
                </Surface>

                <Surface className="p-4 sm:p-5 space-y-3">
                  <SectionHeader
                    title="24h API Usage &amp; Messaging Costs"
                    description="Zero fabricated billing figures — costs remain null until Meta billing events are tracked."
                  />
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                      <div className="text-[11px] text-slate-400">API Attempts (24h)</div>
                      <div className="mt-1 font-mono text-base tabular-nums text-slate-100">
                        {dashboard.usageCosts.totalApiAttempts24h}
                      </div>
                    </div>
                    <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                      <div className="text-[11px] text-slate-400">Sent / Delivered</div>
                      <div className="mt-1 font-mono text-base tabular-nums text-slate-100">
                        {dashboard.usageCosts.totalSent24h} / {dashboard.usageCosts.totalDelivered24h}
                      </div>
                    </div>
                    <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                      <div className="text-[11px] text-slate-400">Failed Attempts</div>
                      <div className="mt-1 font-mono text-base tabular-nums text-slate-100">
                        {dashboard.usageCosts.totalFailed24h}
                      </div>
                    </div>
                    <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                      <div className="text-[11px] text-slate-400">Est. Spend (USD)</div>
                      <div className="mt-1 font-mono text-base tabular-nums text-amber-300">
                        {dashboard.usageCosts.estimatedCost24hUsd !== null
                          ? `$${dashboard.usageCosts.estimatedCost24hUsd.toFixed(4)}`
                          : dashboard.usageCosts.billingStatus}
                      </div>
                    </div>
                  </div>
                </Surface>
              </div>

              <Surface className="p-4 sm:p-5 space-y-3">
                <SectionHeader
                  title={`Inbound Webhook & STOP Audit Log (${dashboard.webhookEvents.length})`}
                  description="Records delivery status updates and inbound STOP/opt-out commands processed with verified signatures."
                />
                {dashboard.webhookEvents.length === 0 ? (
                  <div className="rounded-md border border-slate-800 bg-[#0B0F14] px-4 py-6 text-center text-xs text-slate-400">
                    No Meta webhook events received yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                          <th className="py-2 pr-3 font-medium">Received</th>
                          <th className="py-2 pr-3 font-medium">Kind</th>
                          <th className="py-2 pr-3 font-medium">Sender</th>
                          <th className="py-2 pr-3 font-medium">Status / Cmd</th>
                          <th className="py-2 font-medium">Summary</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {dashboard.webhookEvents.map((ev) => (
                          <tr key={ev.id}>
                            <td className="py-2.5 pr-3 font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap">
                              {formatUtc(ev.receivedAt)}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-200">{ev.eventKind}</td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300">{ev.senderMasked ?? '—'}</td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-blue-300">{ev.statusOrCommand}</td>
                            <td className="py-2.5 text-[11px] text-slate-300">{ev.summary}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Surface>

              <Surface className="p-4 sm:p-5 space-y-3">
                <SectionHeader
                  title="Meta Cloud API Setup Steps"
                  description="Complete these external steps before disabling Sandbox Mode or the Master Kill Switch."
                />
                <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-300 leading-relaxed">
                  {dashboard.metaSetupSteps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </Surface>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
