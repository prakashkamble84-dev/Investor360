import { AlertTriangle, CheckCircle2, MessageSquare, Send, UserMinus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type {
  UpdateWhatsAppConsentPayload,
  WhatsAppNotificationCategory,
  WhatsAppWorkspaceState,
} from '../../types/opportunityDesk';
import {
  DEFAULT_WHATSAPP_CONSENT_TEXT,
  WHATSAPP_NOTIFICATION_CATEGORIES,
} from '../../utils/whatsappEngine';
import { SectionHeader } from '../ui/SectionHeader';
import { Surface } from '../ui/Surface';

interface WhatsAppAlertsPanelProps {
  state: WhatsAppWorkspaceState;
  saving: boolean;
  testing: boolean;
  error: string | null;
  notice: string | null;
  onSaveConsent: (payload: UpdateWhatsAppConsentPayload) => Promise<void>;
  onUnsubscribe: () => Promise<void>;
  onSendTest: (category: WhatsAppNotificationCategory) => Promise<void>;
}

export function WhatsAppAlertsPanel({
  state,
  saving,
  testing,
  error,
  notice,
  onSaveConsent,
  onUnsubscribe,
  onSendTest,
}: WhatsAppAlertsPanelProps) {
  const { platformStatus, preferences, deliveryLogs } = state;
  const [phoneNumber, setPhoneNumber] = useState(preferences.recipientPhoneE164 ?? '');
  const [enabledCategories, setEnabledCategories] = useState<WhatsAppNotificationCategory[]>(
    preferences.enabledCategories.length > 0
      ? preferences.enabledCategories
      : ['NEW_OPPORTUNITY', 'CORPORATE_RISK'],
  );
  const [consentAccepted, setConsentAccepted] = useState(preferences.optedIn);
  const [testCategory, setTestCategory] =
    useState<WhatsAppNotificationCategory>('NEW_OPPORTUNITY');

  const toggleCategory = (cat: WhatsAppNotificationCategory) => {
    setEnabledCategories((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onSaveConsent({
      optedIn: true,
      phoneNumber: phoneNumber.trim(),
      enabledCategories,
      consentAccepted,
    });
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Official WhatsApp Business Platform Alerts"
        description="Explicit opt-in delivery using approved Meta Cloud API templates. Secrets stay strictly server-side; delivery is never simulated when credentials are unconfigured."
      />

      {/* Provider Configuration Status (Zero API key inputs) */}
      <Surface className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-slate-300" aria-hidden="true" />
            <span className="text-sm font-medium text-slate-100">{platformStatus.provider}</span>
          </div>
          <span
            className={`font-mono text-xs font-medium ${
              platformStatus.configured ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            Status: {platformStatus.status}
          </span>
        </div>

        {!platformStatus.configured ? (
          <div className="flex items-start gap-2 rounded-md border border-amber-500/25 bg-amber-500/5 px-3 py-2.5 text-xs text-amber-200/90">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
            <div className="space-y-1">
              <div>
                WhatsApp messaging is currently <strong>UNCONFIGURED</strong> and will not send or
                simulate messages. Configure these server-side environment variables to activate
                Cloud API delivery:
              </div>
              <div className="font-mono text-[11px] text-amber-200">
                {platformStatus.missingEnvVars.join(', ')}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>
              Server credentials detected (Graph API {platformStatus.graphApiVersion}). Explicit
              opt-in consent is still enforced before any message is dispatched.
            </span>
          </div>
        )}
      </Surface>

      {/* Explicit Consent & Category Preferences */}
      <Surface className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Consent & Alert Categories</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {preferences.optedIn && preferences.recipientPhoneMasked
                ? `Opted in for ${preferences.recipientPhoneMasked} · Recorded ${new Date(
                    preferences.consentRecordedAt ?? '',
                  ).toLocaleDateString('en-IN')}`
                : preferences.unsubscribedAt
                  ? `Unsubscribed on ${new Date(preferences.unsubscribedAt).toLocaleDateString('en-IN')}`
                  : 'Currently not opted in to WhatsApp alerts.'}
            </p>
          </div>
          {preferences.optedIn ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void onUnsubscribe()}
              className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/20"
            >
              <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Unsubscribe Immediately</span>
            </button>
          ) : null}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5 max-w-sm">
            <label htmlFor="wa-phone" className="block text-xs font-medium text-slate-300">
              Recipient WhatsApp Number (E.164 format)
            </label>
            <input
              id="wa-phone"
              type="tel"
              placeholder="+919876543210"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-slate-300">
              Approved Template Categories
            </legend>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {WHATSAPP_NOTIFICATION_CATEGORIES.map((cat) => {
                const checked = enabledCategories.includes(cat.id);
                return (
                  <label
                    key={cat.id}
                    className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 cursor-pointer transition-colors ${
                      checked
                        ? 'border-blue-500/40 bg-blue-500/5'
                        : 'border-slate-800 bg-[#0B0F14] hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCategory(cat.id)}
                      className="mt-0.5 accent-blue-500"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200">{cat.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{cat.description}</div>
                      <div className="text-[11px] font-mono text-slate-500 mt-1">
                        Template: {platformStatus.approvedTemplates[cat.id]}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <label className="flex items-start gap-2.5 rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5 accent-blue-500"
            />
            <span className="leading-relaxed">{DEFAULT_WHATSAPP_CONSENT_TEXT}</span>
          </label>

          {error ? (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          ) : null}
          {notice ? (
            <div className="rounded-md border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs text-blue-200">
              {notice}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {saving ? 'Saving Consent...' : 'Save Opt-In Consent'}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Test alert category"
                value={testCategory}
                onChange={(e) => setTestCategory(e.target.value as WhatsAppNotificationCategory)}
                className="rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200"
              >
                {WHATSAPP_NOTIFICATION_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={testing}
                onClick={() => void onSendTest(testCategory)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{testing ? 'Checking...' : 'Test Delivery Gate'}</span>
              </button>
            </div>
          </div>
        </form>
      </Surface>

      {/* Delivery Audit Logs */}
      <Surface>
        <div className="px-4 py-3 border-b border-slate-800">
          <h3 className="text-sm font-semibold text-slate-100">Delivery Audit Log</h3>
          <p className="text-xs text-slate-400">
            Logs every attempt honestly as SENT, UNCONFIGURED, BLOCKED_NO_CONSENT, or FAILED.
          </p>
        </div>
        {deliveryLogs.length === 0 ? (
          <div className="px-4 py-6 text-xs text-slate-500 text-center">
            No WhatsApp delivery attempts recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0D121B] text-slate-400">
                  <th className="py-2 px-4 font-medium">Attempted</th>
                  <th className="py-2 px-3 font-medium">Category</th>
                  <th className="py-2 px-3 font-medium">Template</th>
                  <th className="py-2 px-3 font-medium">Recipient</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-4 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {deliveryLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap">
                      {new Date(log.attemptedAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">{log.category}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400">
                      {log.templateName}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400">
                      {log.recipientMasked ?? '—'}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono text-[11px] font-medium ${
                        log.status === 'SENT'
                          ? 'text-emerald-400'
                          : log.status === 'UNCONFIGURED'
                            ? 'text-amber-300'
                            : 'text-red-400'
                      }`}
                    >
                      {log.status}
                    </td>
                    <td className="py-2.5 px-4 text-slate-400 max-w-sm">
                      {log.errorMessage ?? log.providerMessageId ?? 'Delivered'}
                    </td>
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
