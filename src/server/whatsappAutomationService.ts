import crypto from 'node:crypto';
import type { OpportunityCategory } from '../types/opportunityDesk.ts';
import type {
  NotificationEventType,
  NotificationFrequency,
  NotificationLanguage,
  ResearchSummaryPayload,
  WhatsAppAutomationDashboardResponse,
  WhatsAppAutomationPreferences,
  WhatsAppAutomationSettings,
  WhatsAppCampaignRecord,
  WhatsAppNotificationJob,
  WhatsAppUsageCostSummary,
  WhatsAppWebhookEventRecord,
} from '../types/whatsappAutomation.ts';
import { maskPhoneNumber, normalizeE164Phone } from '../utils/whatsappEngine.ts';
import {
  buildConciseResearchSummary,
  buildTemplateCatalog,
  computeNotificationDedupKey,
  computeRetryBackoffMs,
  evaluateNotificationDispatchGate,
  getEventMeta,
  getWhatsAppMetaDiagnostics,
  MULTILINGUAL_CONSENT_TEXT,
  NOTIFICATION_EVENT_CATALOG,
  parseInboundStopCommand,
  verifyMetaWebhookChallengeToken,
  verifyMetaWebhookSignature,
} from '../utils/whatsappAutomationEngine.ts';
import { isSupabaseAdminConfigured, type AuthenticatedPrincipal } from './supabaseAdmin.ts';

export class WhatsAppAutomationValidationError extends Error {
  public readonly errors: string[];
  constructor(errors: string[]) {
    super(errors[0] ?? 'Invalid WhatsApp automation request.');
    this.name = 'WhatsAppAutomationValidationError';
    this.errors = errors;
  }
}

interface AutomationStore {
  settings: WhatsAppAutomationSettings;
  preferences: WhatsAppAutomationPreferences;
  queue: WhatsAppNotificationJob[];
  campaigns: WhatsAppCampaignRecord[];
  webhookEvents: WhatsAppWebhookEventRecord[];
  usageLogs: Array<{
    metaCategory: 'UTILITY' | 'MARKETING';
    status: string;
    estimatedCostUsd: number | null;
    recordedAt: string;
  }>;
}

const stores = new Map<string, AutomationStore>();

export function resetWhatsAppAutomationStoreForTesting(): void {
  stores.clear();
}

function getOrCreateStore(principalId: string): AutomationStore {
  let store = stores.get(principalId);
  if (!store) {
    const nowIso = new Date().toISOString();
    store = {
      settings: {
        masterKillSwitch: true, // SAFE DEFAULT: OFF until explicitly enabled by owner
        sandboxMode: true, // SAFE DEFAULT: sandbox holds payloads without live sends
        maxMessagesPerDay: 5,
        maxRetries: 3,
        updatedAt: nowIso,
      },
      preferences: {
        optedIn: false,
        recipientPhoneE164: null,
        recipientPhoneMasked: null,
        preferredLanguage: 'en',
        frequency: 'DAILY',
        enabledEventTypes: NOTIFICATION_EVENT_CATALOG.map((e) => e.id),
        enabledOpportunityCategories: [
          'LONG_TERM_COMPOUNDERS',
          'UNDERVALUED',
          'DIVIDEND',
        ],
        quietHoursStartIst: '22:00',
        quietHoursEndIst: '07:30',
        allowCriticalDuringQuietHours: true,
        consentText: null,
        consentRecordedAt: null,
        unsubscribedAt: null,
        stopCommandReceivedAt: null,
        updatedAt: null,
      },
      queue: [],
      campaigns: [],
      webhookEvents: [],
      usageLogs: [],
    };
    stores.set(principalId, store);
  }
  return store;
}

function computeUsageSummary(
  store: AutomationStore,
  configured: boolean,
): WhatsAppUsageCostSummary {
  const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
  const recent = store.usageLogs.filter((l) => Date.parse(l.recordedAt) >= cutoffMs);
  const hasCost = recent.some((l) => l.estimatedCostUsd !== null);

  return {
    totalApiAttempts24h: recent.length,
    totalSent24h: recent.filter((l) => l.status === 'SENT' || l.status === 'DELIVERED' || l.status === 'READ').length,
    totalDelivered24h: recent.filter((l) => l.status === 'DELIVERED' || l.status === 'READ').length,
    totalFailed24h: recent.filter((l) => l.status === 'FAILED').length,
    utilityConversations24h: recent.filter((l) => l.metaCategory === 'UTILITY').length,
    marketingConversations24h: recent.filter((l) => l.metaCategory === 'MARKETING').length,
    estimatedCost24hUsd: hasCost
      ? Number(recent.reduce((acc, l) => acc + (l.estimatedCostUsd ?? 0), 0).toFixed(4))
      : null,
    billingStatus: !configured
      ? 'UNCONFIGURED'
      : recent.length === 0
        ? 'NO_USAGE_RECORDED'
        : 'TRACKED',
  };
}

export function getWhatsAppAutomationDashboard(
  principal: AuthenticatedPrincipal | null | undefined,
): WhatsAppAutomationDashboardResponse {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const store = getOrCreateStore(principal.id);
  const meta = getWhatsAppMetaDiagnostics();
  const failedMessages = store.queue.filter(
    (j) =>
      j.status === 'FAILED' ||
      j.status === 'DEAD_LETTER' ||
      j.status === 'BLOCKED_UNVERIFIED_DATA',
  );

  return {
    databaseConnected: isSupabaseAdminConfigured(),
    databaseNotice: isSupabaseAdminConfigured()
      ? 'Apply migration 0012_whatsapp_automation.sql before persisting queue/webhook logs in Supabase.'
      : 'Supabase credentials are not active in this runtime; queue & settings operate in workspace session memory.',
    meta,
    settings: { ...store.settings },
    preferences: {
      ...store.preferences,
      // Never leak raw E.164 unnecessarily; masked form is shown in UI
      recipientPhoneE164: null,
    },
    templates: buildTemplateCatalog(),
    queue: [...store.queue].slice(0, 80),
    failedMessages: failedMessages.slice(0, 40),
    campaigns: [...store.campaigns].slice(0, 40),
    webhookEvents: [...store.webhookEvents].slice(0, 40),
    usageCosts: computeUsageSummary(store, meta.configured),
    metaSetupSteps: [
      'Create a Meta App (Business type) at developers.facebook.com and add the WhatsApp product.',
      'Register and verify your WhatsApp Business phone number and record WHATSAPP_PHONE_NUMBER_ID.',
      'Create a permanent System User in Meta Business Manager with whatsapp_business_messaging permission and set WHATSAPP_ACCESS_TOKEN on the server.',
      'Submit and get Meta approval for the 8 INVESTOR360 templates in English (en), Hindi (hi), and Marathi (mr) under the Utility category.',
      'Configure webhook URL <APP_URL>/api/webhooks/whatsapp with WHATSAPP_WEBHOOK_VERIFY_TOKEN and subscribe to messages & message_template_status_update.',
      'Set WHATSAPP_APP_SECRET on the server so every webhook payload passes HMAC-SHA256 signature verification.',
      'Verify end-to-end delivery in Sandbox Mode before disabling the Master Kill Switch.',
    ],
    fetchedAt: new Date().toISOString(),
  };
}

export function updateAutomationSettings(
  principal: AuthenticatedPrincipal | null | undefined,
  input: Partial<{
    masterKillSwitch: boolean;
    sandboxMode: boolean;
    maxMessagesPerDay: number;
    maxRetries: number;
  }>,
): WhatsAppAutomationSettings {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const store = getOrCreateStore(principal.id);
  if (typeof input.masterKillSwitch === 'boolean') {
    store.settings.masterKillSwitch = input.masterKillSwitch;
  }
  if (typeof input.sandboxMode === 'boolean') {
    store.settings.sandboxMode = input.sandboxMode;
  }
  if (typeof input.maxMessagesPerDay === 'number' && Number.isFinite(input.maxMessagesPerDay)) {
    store.settings.maxMessagesPerDay = Math.max(1, Math.min(50, Math.round(input.maxMessagesPerDay)));
  }
  if (typeof input.maxRetries === 'number' && Number.isFinite(input.maxRetries)) {
    store.settings.maxRetries = Math.max(0, Math.min(5, Math.round(input.maxRetries)));
  }
  store.settings.updatedAt = new Date().toISOString();
  return { ...store.settings };
}

export function updateAutomationPreferences(
  principal: AuthenticatedPrincipal | null | undefined,
  input: {
    optedIn: boolean;
    consentAccepted: boolean;
    phoneNumber?: string;
    preferredLanguage: NotificationLanguage;
    frequency: NotificationFrequency;
    enabledEventTypes: NotificationEventType[];
    enabledOpportunityCategories: OpportunityCategory[];
    quietHoursStartIst: string;
    quietHoursEndIst: string;
    allowCriticalDuringQuietHours?: boolean;
  },
): WhatsAppAutomationPreferences {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const validLangs: NotificationLanguage[] = ['en', 'hi', 'mr'];
  const validFreqs: NotificationFrequency[] = ['REALTIME', 'DAILY', 'WEEKLY', 'CRITICAL_ONLY'];
  const validEvents = new Set(NOTIFICATION_EVENT_CATALOG.map((e) => e.id));

  if (!validLangs.includes(input.preferredLanguage)) {
    throw new WhatsAppAutomationValidationError(['Language must be en (English), hi (Hindi), or mr (Marathi).']);
  }
  if (!validFreqs.includes(input.frequency)) {
    throw new WhatsAppAutomationValidationError(['Invalid notification frequency.']);
  }
  if (input.optedIn && !input.consentAccepted) {
    throw new WhatsAppAutomationValidationError(['Explicit opt-in consent checkbox must be accepted before enabling alerts.']);
  }

  const store = getOrCreateStore(principal.id);
  let e164 = store.preferences.recipientPhoneE164;
  if (input.phoneNumber?.trim()) {
    const normalized = normalizeE164Phone(input.phoneNumber);
    if (!normalized) {
      throw new WhatsAppAutomationValidationError(['Phone number must be valid E.164 format (e.g., +919876543210).']);
    }
    e164 = normalized;
  } else if (input.optedIn && !e164) {
    throw new WhatsAppAutomationValidationError(['A valid E.164 WhatsApp phone number is required to opt in.']);
  }

  const nowIso = new Date().toISOString();
  store.preferences = {
    optedIn: Boolean(input.optedIn),
    recipientPhoneE164: e164,
    recipientPhoneMasked: maskPhoneNumber(e164),
    preferredLanguage: input.preferredLanguage,
    frequency: input.frequency,
    enabledEventTypes: (input.enabledEventTypes ?? []).filter((e) => validEvents.has(e)),
    enabledOpportunityCategories: Array.isArray(input.enabledOpportunityCategories)
      ? input.enabledOpportunityCategories.filter((c): c is OpportunityCategory =>
          typeof c === 'string' &&
          [
            'SHORT_TERM',
            'SWING',
            'LONG_TERM_COMPOUNDERS',
            'MULTIBAGGER_WATCHLIST',
            'UNDERVALUED',
            'DIVIDEND',
            'TURNAROUND',
          ].includes(c),
        )
      : [],
    quietHoursStartIst: /^([01]\d|2[0-3]):([0-5]\d)$/.test(input.quietHoursStartIst)
      ? input.quietHoursStartIst
      : '22:00',
    quietHoursEndIst: /^([01]\d|2[0-3]):([0-5]\d)$/.test(input.quietHoursEndIst)
      ? input.quietHoursEndIst
      : '07:30',
    allowCriticalDuringQuietHours: input.allowCriticalDuringQuietHours ?? true,
    consentText: input.optedIn ? MULTILINGUAL_CONSENT_TEXT[input.preferredLanguage] : null,
    consentRecordedAt: input.optedIn ? nowIso : null,
    unsubscribedAt: input.optedIn ? null : nowIso,
    stopCommandReceivedAt: input.optedIn ? null : store.preferences.stopCommandReceivedAt,
    updatedAt: nowIso,
  };

  return {
    ...store.preferences,
    recipientPhoneE164: null,
  };
}

export function revokeConsentAndCancelQueue(
  principal: AuthenticatedPrincipal | null | undefined,
  reason: 'MANUAL_UNSUBSCRIBE' | 'INBOUND_STOP_COMMAND',
): WhatsAppAutomationPreferences {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const store = getOrCreateStore(principal.id);
  const nowIso = new Date().toISOString();
  store.preferences.optedIn = false;
  store.preferences.unsubscribedAt = nowIso;
  if (reason === 'INBOUND_STOP_COMMAND') {
    store.preferences.stopCommandReceivedAt = nowIso;
  }
  store.preferences.updatedAt = nowIso;

  // Immediately cancel all pending queued/scheduled/retrying notifications
  for (const job of store.queue) {
    if (job.status === 'QUEUED' || job.status === 'SCHEDULED' || job.status === 'RETRYING' || job.status === 'BLOCKED_QUIET_HOURS') {
      job.status = 'CANCELLED';
      job.failureReason =
        reason === 'INBOUND_STOP_COMMAND'
          ? 'Cancelled immediately after inbound STOP command.'
          : 'Cancelled after manual unsubscribe.';
      job.updatedAt = nowIso;
    }
  }

  return { ...store.preferences, recipientPhoneE164: null };
}

export function enqueueNotificationJob(
  principal: AuthenticatedPrincipal | null | undefined,
  input: {
    summary: ResearchSummaryPayload;
    scheduledForIso?: string;
    languageOverride?: NotificationLanguage;
  },
): WhatsAppNotificationJob {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const store = getOrCreateStore(principal.id);
  const eventMeta = getEventMeta(input.summary.eventType);
  const language = input.languageOverride ?? store.preferences.preferredLanguage;
  const nowIso = new Date().toISOString();
  const dateBucket = (input.scheduledForIso ?? nowIso).slice(0, 10);

  const dedupKey = computeNotificationDedupKey({
    eventType: input.summary.eventType,
    symbol: input.summary.symbol,
    dateBucket,
    language,
  });

  const isDuplicate = store.queue.some(
    (j) =>
      j.dedupKey === dedupKey &&
      j.status !== 'CANCELLED' &&
      j.status !== 'FAILED' &&
      j.status !== 'BLOCKED_NO_CONSENT' &&
      j.status !== 'BLOCKED_KILL_SWITCH',
  );
  const sentTodayCount = store.queue.filter(
    (j) =>
      j.createdAt.slice(0, 10) === nowIso.slice(0, 10) &&
      (j.status === 'SENT' || j.status === 'DELIVERED' || j.status === 'READ'),
  ).length;

  const metaDiagnostics = getWhatsAppMetaDiagnostics();
  const gate = evaluateNotificationDispatchGate({
    settings: store.settings,
    preferences: store.preferences,
    metaDiagnostics,
    eventType: input.summary.eventType,
    priority: eventMeta.defaultPriority,
    researchApproved: input.summary.researchApproved,
    dataVerifiedAndFresh: input.summary.dataVerifiedAndFresh,
    isDuplicate,
    sentTodayCount,
    nowIso,
  });

  const { summaryText, researchUrl } = buildConciseResearchSummary(input.summary, language);
  const job: WhatsAppNotificationJob = {
    id: `wajob_${crypto.randomUUID().slice(0, 10)}`,
    dedupKey,
    eventType: input.summary.eventType,
    priority: eventMeta.defaultPriority,
    language,
    templateName: `${eventMeta.defaultTemplateName}_${language}`,
    recipientMasked: store.preferences.recipientPhoneMasked,
    status: gate.status,
    summaryText,
    researchUrl,
    scheduledFor: input.scheduledForIso ?? nowIso,
    retryCount: 0,
    maxRetries: store.settings.maxRetries,
    nextRetryAt: null,
    metaMessageId: null,
    failureReason: gate.canDispatchLive ? null : gate.reason,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.queue.unshift(job);
  if (store.queue.length > 200) store.queue.length = 200;
  return job;
}

/**
 * Attempts real Meta Cloud API dispatch ONLY when kill switch is OFF, sandbox is OFF,
 * credentials exist, consent is valid, and research/data gates pass.
 * Never simulates a successful delivery.
 */
export async function processNotificationQueue(
  principal: AuthenticatedPrincipal | null | undefined,
): Promise<{
  processed: number;
  sent: number;
  heldOrBlocked: number;
  failed: number;
}> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const store = getOrCreateStore(principal.id);
  const meta = getWhatsAppMetaDiagnostics();
  const nowIso = new Date().toISOString();

  let processed = 0;
  let sent = 0;
  let heldOrBlocked = 0;
  let failed = 0;

  for (const job of store.queue) {
    if (job.status !== 'QUEUED' && job.status !== 'RETRYING') continue;
    if (job.nextRetryAt && Date.parse(job.nextRetryAt) > Date.now()) continue;
    processed += 1;

    if (store.settings.masterKillSwitch) {
      job.status = 'BLOCKED_KILL_SWITCH';
      job.failureReason = 'Master kill switch is ON.';
      job.updatedAt = nowIso;
      heldOrBlocked += 1;
      continue;
    }
    if (store.settings.sandboxMode) {
      job.status = 'SANDBOX_HELD';
      job.failureReason = 'Sandbox testing mode is ON; payload held without live Meta API call.';
      job.updatedAt = nowIso;
      heldOrBlocked += 1;
      continue;
    }
    if (!store.preferences.optedIn || store.preferences.stopCommandReceivedAt) {
      job.status = 'BLOCKED_NO_CONSENT';
      job.failureReason = 'Recipient has not opted in or sent a STOP command.';
      job.updatedAt = nowIso;
      heldOrBlocked += 1;
      continue;
    }
    if (!meta.configured || !store.preferences.recipientPhoneE164) {
      job.status = meta.configured ? 'BLOCKED_NO_CONSENT' : 'UNCONFIGURED';
      job.failureReason = meta.configured
        ? 'Missing verified recipient E.164 phone.'
        : 'Meta WhatsApp Cloud API credentials are missing.';
      job.updatedAt = nowIso;
      heldOrBlocked += 1;
      continue;
    }

    try {
      const endpoint = `https://graph.facebook.com/${encodeURIComponent(meta.graphApiVersion)}/${encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID!.trim())}/messages`;
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN!.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: store.preferences.recipientPhoneE164,
          type: 'template',
          template: {
            name: job.templateName,
            language: { code: job.language },
            components: [
              {
                type: 'body',
                parameters: [{ type: 'text', text: job.summaryText.slice(0, 240) }],
              },
            ],
          },
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(body.error?.message || `Meta Graph API error (${res.status})`);
      }
      job.status = 'SENT';
      job.metaMessageId = body.messages?.[0]?.id ?? null;
      job.failureReason = null;
      job.updatedAt = nowIso;
      sent += 1;
      store.usageLogs.unshift({
        metaCategory: getEventMeta(job.eventType).metaCategory,
        status: 'SENT',
        estimatedCostUsd: null, // populated honestly only when billing rates are configured
        recordedAt: nowIso,
      });
    } catch (err) {
      job.retryCount += 1;
      job.failureReason = err instanceof Error ? err.message : 'Meta delivery failed.';
      job.updatedAt = nowIso;
      if (job.retryCount > job.maxRetries) {
        job.status = 'DEAD_LETTER';
        job.nextRetryAt = null;
      } else {
        job.status = 'RETRYING';
        job.nextRetryAt = new Date(Date.now() + computeRetryBackoffMs(job.retryCount)).toISOString();
      }
      failed += 1;
      store.usageLogs.unshift({
        metaCategory: getEventMeta(job.eventType).metaCategory,
        status: 'FAILED',
        estimatedCostUsd: null,
        recordedAt: nowIso,
      });
    }
  }

  return { processed, sent, heldOrBlocked, failed };
}

export function createScheduledCampaign(
  principal: AuthenticatedPrincipal | null | undefined,
  input: {
    name: string;
    eventType: NotificationEventType;
    language: NotificationLanguage;
    scheduledForIso: string;
  },
): WhatsAppCampaignRecord {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const name = (input.name ?? '').trim();
  if (name.length < 3) {
    throw new WhatsAppAutomationValidationError(['Campaign name must be at least 3 characters.']);
  }
  const store = getOrCreateStore(principal.id);
  const nowIso = new Date().toISOString();
  const status: WhatsAppCampaignRecord['status'] = store.settings.masterKillSwitch
    ? 'PAUSED_KILL_SWITCH'
    : store.settings.sandboxMode
      ? 'SANDBOX_HELD'
      : 'SCHEDULED';

  const campaign: WhatsAppCampaignRecord = {
    id: `wacamp_${crypto.randomUUID().slice(0, 10)}`,
    name: name.slice(0, 120),
    eventType: input.eventType,
    language: input.language,
    scheduledFor: input.scheduledForIso || nowIso,
    status,
    recipientCount: store.preferences.optedIn ? 1 : 0,
    createdAt: nowIso,
  };
  store.campaigns.unshift(campaign);
  return campaign;
}

export function handleWebhookChallenge(params: {
  mode?: string;
  verifyToken?: string;
  challenge?: string;
}): { ok: true; challenge: string } | { ok: false; status: number; error: string } {
  const expectedToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (!expectedToken?.trim()) {
    return {
      ok: false,
      status: 503,
      error: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured on the server.',
    };
  }
  if (
    params.mode === 'subscribe' &&
    params.challenge &&
    verifyMetaWebhookChallengeToken(params.verifyToken, expectedToken)
  ) {
    return { ok: true, challenge: params.challenge };
  }
  return { ok: false, status: 403, error: 'Webhook verification token mismatch.' };
}

export function handleIncomingMetaWebhook(params: {
  rawBody: Buffer | string;
  signatureHeader?: string;
  payload: unknown;
}): { ok: true; eventsProcessed: number; stopCommandsProcessed: number } | { ok: false; status: number; error: string } {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret?.trim()) {
    return {
      ok: false,
      status: 503,
      error: 'WHATSAPP_APP_SECRET is not configured; refusing unverified webhook payload.',
    };
  }

  const validSig = verifyMetaWebhookSignature(params.rawBody, params.signatureHeader, appSecret);
  if (!validSig) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid X-Hub-Signature-256 webhook signature.',
    };
  }

  const body = params.payload as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          statuses?: Array<{
            id?: string;
            status?: string;
            recipient_id?: string;
            errors?: Array<{ title?: string }>;
          }>;
          messages?: Array<{
            id?: string;
            from?: string;
            text?: { body?: string };
          }>;
        };
      }>;
    }>;
  };

  let eventsProcessed = 0;
  let stopCommandsProcessed = 0;
  const nowIso = new Date().toISOString();

  for (const entry of body?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
      for (const st of value?.statuses ?? []) {
        eventsProcessed += 1;
        const msgId = st.id ?? null;
        const statusStr = (st.status ?? '').toUpperCase();
        const recipientE164 = st.recipient_id
          ? normalizeE164Phone(`+${st.recipient_id.replace(/^\+/, '')}`)
          : null;
        for (const store of stores.values()) {
          const matchedJob = msgId
            ? store.queue.find((j) => j.metaMessageId === msgId)
            : undefined;
          const matchedRecipient =
            Boolean(recipientE164) &&
            store.preferences.recipientPhoneE164 === recipientE164;
          if (!matchedJob && !matchedRecipient) continue;

          if (matchedJob) {
            if (statusStr === 'DELIVERED') matchedJob.status = 'DELIVERED';
            else if (statusStr === 'READ') matchedJob.status = 'READ';
            else if (statusStr === 'FAILED') {
              matchedJob.status = 'FAILED';
              matchedJob.failureReason =
                st.errors?.[0]?.title ?? 'Delivery failed per Meta webhook.';
            }
            matchedJob.updatedAt = nowIso;
          }
          store.webhookEvents.unshift({
            id: `wh_${crypto.randomUUID().slice(0, 10)}`,
            eventKind: 'DELIVERY_STATUS',
            metaMessageId: msgId,
            senderMasked: maskPhoneNumber(recipientE164),
            statusOrCommand: statusStr || 'UNKNOWN',
            signatureVerified: true,
            summary: `Meta delivery status update: ${statusStr || 'UNKNOWN'}`,
            receivedAt: nowIso,
          });
          if (store.webhookEvents.length > 200) store.webhookEvents.length = 200;
        }
      }

      for (const msg of value?.messages ?? []) {
        eventsProcessed += 1;
        const text = msg.text?.body ?? '';
        const isStop = parseInboundStopCommand(text);
        const fromE164 = msg.from ? normalizeE164Phone(`+${msg.from.replace(/^\+/, '')}`) : null;
        for (const [principalId, store] of stores.entries()) {
          if (!fromE164 || store.preferences.recipientPhoneE164 !== fromE164) continue;
          if (isStop) {
            stopCommandsProcessed += 1;
            revokeConsentAndCancelQueue(
              { id: principalId, email: null, provider: 'supabase' },
              'INBOUND_STOP_COMMAND',
            );
          }
          store.webhookEvents.unshift({
            id: `wh_${crypto.randomUUID().slice(0, 10)}`,
            eventKind: isStop ? 'INBOUND_STOP' : 'INBOUND_MESSAGE',
            metaMessageId: msg.id ?? null,
            senderMasked: maskPhoneNumber(fromE164),
            statusOrCommand: isStop ? 'STOP' : 'MESSAGE',
            signatureVerified: true,
            summary: isStop
              ? 'Inbound STOP/opt-out command processed; consent revoked and pending jobs cancelled.'
              : 'Inbound WhatsApp message logged (verified signature).',
            receivedAt: nowIso,
          });
          if (store.webhookEvents.length > 200) store.webhookEvents.length = 200;
        }
      }
    }
  }

  return { ok: true, eventsProcessed, stopCommandsProcessed };
}
