import crypto from 'node:crypto';
import type {
  NotificationEventMeta,
  NotificationEventType,
  NotificationJobStatus,
  NotificationLanguage,
  NotificationPriority,
  ResearchSummaryPayload,
  WhatsAppAutomationPreferences,
  WhatsAppAutomationSettings,
  WhatsAppMetaDiagnostics,
  WhatsAppTemplateSpec,
} from '../types/whatsappAutomation.ts';
import { normalizeE164Phone } from './whatsappEngine.ts';

export const NOTIFICATION_EVENT_CATALOG: ReadonlyArray<NotificationEventMeta> = [
  {
    id: 'DAILY_MARKET_BRIEFING',
    label: 'Daily Market Briefing',
    description: 'Concise morning summary of tracked NSE/BSE moves, benchmark levels, and verified filings.',
    defaultPriority: 'NORMAL',
    requiresApprovedResearch: false,
    requiresStockFreshness: false,
    metaCategory: 'UTILITY',
    defaultTemplateName: 'investor360_daily_briefing',
    localizedHeadlines: {
      en: 'Daily Market Briefing',
      hi: 'दैनिक बाज़ार सारांश',
      mr: 'दैनिक बाजार सारांश',
    },
  },
  {
    id: 'APPROVED_NEW_OPPORTUNITY',
    label: 'Approved New Stock Opportunities',
    description: 'Sent ONLY after owner research approval and fresh verified data gate pass.',
    defaultPriority: 'HIGH',
    requiresApprovedResearch: true,
    requiresStockFreshness: true,
    metaCategory: 'UTILITY',
    defaultTemplateName: 'investor360_approved_opportunity',
    localizedHeadlines: {
      en: 'Approved Research Idea',
      hi: 'स्वीकृत अनुसंधान अवसर',
      mr: 'मंजूर संशोधन संधी',
    },
  },
  {
    id: 'VALUATION_ALERT',
    label: 'Valuation Alerts',
    description: 'Alerts when margin of safety crosses your configured threshold on verified data.',
    defaultPriority: 'HIGH',
    requiresApprovedResearch: true,
    requiresStockFreshness: true,
    metaCategory: 'UTILITY',
    defaultTemplateName: 'investor360_valuation_alert',
    localizedHeadlines: {
      en: 'Valuation Threshold Alert',
      hi: 'मूल्यांकन स्तर अलर्ट',
      mr: 'मूल्यांकन पातळी सूचना',
    },
  },
  {
    id: 'QUARTERLY_RESULT',
    label: 'Quarterly Results',
    description: 'Verified NSE/BSE quarterly earnings release highlights and margin shifts.',
    defaultPriority: 'HIGH',
    requiresApprovedResearch: false,
    requiresStockFreshness: true,
    metaCategory: 'UTILITY',
    defaultTemplateName: 'investor360_quarterly_result',
    localizedHeadlines: {
      en: 'Quarterly Earnings Filing',
      hi: 'तिमाही परिणाम सूचना',
      mr: 'तिमाही निकाल सूचना',
    },
  },
  {
    id: 'CORPORATE_ANNOUNCEMENT',
    label: 'Corporate Announcements',
    description: 'Splits, bonuses, dividends, promoter pledge disclosures, and exchange notices.',
    defaultPriority: 'NORMAL',
    requiresApprovedResearch: false,
    requiresStockFreshness: false,
    metaCategory: 'UTILITY',
    defaultTemplateName: 'investor360_corporate_announcement',
    localizedHeadlines: {
      en: 'Corporate Exchange Filing',
      hi: 'कॉर्पोरेट घोषणा',
      mr: 'कॉर्पोरेट घोषणा',
    },
  },
  {
    id: 'PORTFOLIO_RISK_WARNING',
    label: 'Portfolio Risk Warnings',
    description: 'Critical warnings for falling profitability, rising debt, pledging, or cash flow deterioration.',
    defaultPriority: 'CRITICAL',
    requiresApprovedResearch: false,
    requiresStockFreshness: true,
    metaCategory: 'UTILITY',
    defaultTemplateName: 'investor360_risk_warning',
    localizedHeadlines: {
      en: 'Risk Radar Warning',
      hi: 'जोखिम चेतावनी',
      mr: 'जोखीम इशारा',
    },
  },
  {
    id: 'THESIS_CHANGE',
    label: 'Investment Thesis Changes',
    description: 'Triggered when an owner-approved idea shifts to Under Review, Downgraded, Exited, or Thesis Broken.',
    defaultPriority: 'HIGH',
    requiresApprovedResearch: true,
    requiresStockFreshness: true,
    metaCategory: 'UTILITY',
    defaultTemplateName: 'investor360_thesis_change',
    localizedHeadlines: {
      en: 'Thesis Status Update',
      hi: 'थीसिस स्थिति अद्यतन',
      mr: 'थीसिस स्थिती अद्यतन',
    },
  },
  {
    id: 'WEEKLY_RESEARCH_DIGEST',
    label: 'Weekly Research Digest',
    description: 'Curated weekly synthesis of approved research, risk signals, and upcoming filings.',
    defaultPriority: 'LOW',
    requiresApprovedResearch: false,
    requiresStockFreshness: false,
    metaCategory: 'UTILITY',
    defaultTemplateName: 'investor360_weekly_digest',
    localizedHeadlines: {
      en: 'Weekly Research Digest',
      hi: 'साप्ताहिक अनुसंधान सारांश',
      mr: 'साप्ताहिक संशोधन सारांश',
    },
  },
];

export const MULTILINGUAL_CONSENT_TEXT: Record<NotificationLanguage, string> = {
  en: 'I explicitly opt in to receive INVESTOR360 analytical WhatsApp alerts for selected categories. Messages are research updates only (not SEBI-registered investment advice). Reply STOP anytime to unsubscribe.',
  hi: 'मैं चयनित श्रेणियों के लिए INVESTOR360 विश्लेषणात्मक व्हाट्सएप अलर्ट प्राप्त करने हेतु स्पष्ट सहमति देता/देती हूँ। यह केवल शोध जानकारी है, निवेश सलाह नहीं। कभी भी STOP लिखकर बंद करें।',
  mr: 'मी निवडलेल्या श्रेणींसाठी INVESTOR360 विश्लेषणात्मक व्हॉट्सअॅप सूचना मिळवण्यास स्पष्ट संमती देतो/देते. हे केवळ संशोधन अपडेट आहेत, गुंतवणूक सल्ला नाही. बंद करण्यासाठी STOP पाठवा.',
};

const STOP_KEYWORDS = new Set([
  'stop',
  'unsubscribe',
  'cancel',
  'quit',
  'end',
  'opt out',
  'optout',
  'रोकें',
  'बंद',
  'अनसब्सक्राइब',
  'थांबा',
  'बंद करा',
]);

export function getEventMeta(eventType: NotificationEventType): NotificationEventMeta {
  return (
    NOTIFICATION_EVENT_CATALOG.find((e) => e.id === eventType) ??
    NOTIFICATION_EVENT_CATALOG[0]!
  );
}

export function buildTemplateCatalog(
  env: Record<string, string | undefined> = process.env,
): WhatsAppTemplateSpec[] {
  const templates: WhatsAppTemplateSpec[] = [];
  const langs: NotificationLanguage[] = ['en', 'hi', 'mr'];

  for (const meta of NOTIFICATION_EVENT_CATALOG) {
    const customName = env[`WHATSAPP_TEMPLATE_${meta.id}`]?.trim();
    const baseName = customName || meta.defaultTemplateName;

    for (const language of langs) {
      const footer =
        language === 'hi'
          ? 'INVESTOR360 · केवल शोध जानकारी · बंद करने हेतु STOP भेजें'
          : language === 'mr'
            ? 'INVESTOR360 · केवळ संशोधन माहिती · बंद करण्यासाठी STOP पाठवा'
            : 'INVESTOR360 · Research only, not advice · Reply STOP to opt out';

      const bodyPreview =
        language === 'hi'
          ? `[${meta.localizedHeadlines.hi}] {{1}} | मुख्य जोखिम: {{2}} | डेटा समय: {{3}} | पूरा शोध: {{4}}`
          : language === 'mr'
            ? `[${meta.localizedHeadlines.mr}] {{1}} | मुख्य जोखीम: {{2}} | डेटा वेळ: {{3}} | पूर्ण संशोधन: {{4}}`
            : `[${meta.localizedHeadlines.en}] {{1}} | Key risks: {{2}} | Data as of: {{3}} | Full research: {{4}}`;

      templates.push({
        id: `${meta.id}:${language}`,
        eventType: meta.id,
        templateName: `${baseName}_${language}`,
        language,
        metaCategory: meta.metaCategory,
        approvalStatus: customName ? 'PENDING_META_REVIEW' : 'DRAFT',
        bodyPreview,
        footerText: footer,
      });
    }
  }

  return templates;
}

export function getWhatsAppMetaDiagnostics(
  env: Record<string, string | undefined> = process.env,
): WhatsAppMetaDiagnostics {
  const accessToken = env.WHATSAPP_ACCESS_TOKEN?.trim() ?? '';
  const phoneId = env.WHATSAPP_PHONE_NUMBER_ID?.trim() ?? '';
  const appSecret = env.WHATSAPP_APP_SECRET?.trim() ?? '';
  const verifyToken = env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() ?? '';
  const graphApiVersion = env.WHATSAPP_GRAPH_API_VERSION?.trim() || 'v21.0';

  const requiredCredentialsChecklist = [
    {
      envVar: 'WHATSAPP_ACCESS_TOKEN',
      configured: Boolean(accessToken),
      purpose: 'Permanent Meta System User token for WhatsApp Business Cloud API',
    },
    {
      envVar: 'WHATSAPP_PHONE_NUMBER_ID',
      configured: Boolean(phoneId),
      purpose: 'Registered Meta WhatsApp Business phone number ID',
    },
    {
      envVar: 'WHATSAPP_APP_SECRET',
      configured: Boolean(appSecret),
      purpose: 'HMAC-SHA256 verification of inbound Meta webhook signatures',
    },
    {
      envVar: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
      configured: Boolean(verifyToken),
      purpose: 'Meta webhook hub.challenge subscription handshake token',
    },
  ];

  const missingEnvVars = requiredCredentialsChecklist
    .filter((item) => !item.configured)
    .map((item) => item.envVar);

  const configured = Boolean(accessToken && phoneId);
  return {
    configured,
    status: configured ? 'CONFIGURED' : 'UNCONFIGURED',
    webhookVerifyConfigured: Boolean(verifyToken),
    appSecretConfigured: Boolean(appSecret),
    graphApiVersion,
    webhookCallbackPath: '/api/webhooks/whatsapp',
    missingEnvVars,
    requiredCredentialsChecklist,
  };
}

export function parseInboundStopCommand(messageText: string | null | undefined): boolean {
  if (!messageText) return false;
  const normalized = messageText
    .trim()
    .toLowerCase()
    .replace(/[.!?,;:'"]+/g, '')
    .replace(/\s+/g, ' ');
  return STOP_KEYWORDS.has(normalized);
}

/**
 * Constant-time verification of Meta's X-Hub-Signature-256 header against raw request bytes.
 */
export function verifyMetaWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  appSecret: string | undefined,
): boolean {
  if (!appSecret?.trim() || !signatureHeader?.trim()) return false;
  if (!signatureHeader.startsWith('sha256=')) return false;

  const expectedHex = crypto
    .createHmac('sha256', appSecret.trim())
    .update(rawBody)
    .digest('hex');
  const receivedHex = signatureHeader.slice('sha256='.length).trim().toLowerCase();

  if (
    expectedHex.length !== receivedHex.length ||
    !/^[0-9a-f]{64}$/.test(receivedHex)
  ) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const receivedBuf = Buffer.from(receivedHex, 'hex');
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Constant-time verification for Meta GET webhook handshake.
 */
export function verifyMetaWebhookChallengeToken(
  providedToken: string | undefined,
  expectedToken: string | undefined,
): boolean {
  if (!providedToken || !expectedToken?.trim()) return false;
  const a = Buffer.from(providedToken.trim(), 'utf8');
  const b = Buffer.from(expectedToken.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Only permit relative workspace hash paths or https:// URLs in outbound message links.
 */
export function sanitizeResearchLink(rawPath: string | null | undefined): string | null {
  if (!rawPath) return null;
  const trimmed = rawPath.trim();
  if (trimmed.startsWith('/#/') || trimmed.startsWith('#/') || /^\/[a-zA-Z0-9/?#=&._-]+$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isWithinQuietHoursIst(
  nowIso: string,
  startHHMM: string,
  endHHMM: string,
): boolean {
  const matchStart = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(startHHMM);
  const matchEnd = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(endHHMM);
  if (!matchStart || !matchEnd) return false;

  const utcMs = Date.parse(nowIso);
  if (Number.isNaN(utcMs)) return false;
  // Convert to IST (+05:30 = +330 minutes)
  const istDate = new Date(utcMs + 330 * 60_000);
  const currentMin = istDate.getUTCHours() * 60 + istDate.getUTCMinutes();
  const startMin = Number(matchStart[1]) * 60 + Number(matchStart[2]);
  const endMin = Number(matchEnd[1]) * 60 + Number(matchEnd[2]);

  if (startMin === endMin) return false;
  if (startMin < endMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight quiet hours (e.g., 22:00 -> 07:30)
  return currentMin >= startMin || currentMin < endMin;
}

export function buildConciseResearchSummary(
  input: ResearchSummaryPayload,
  language: NotificationLanguage,
): { summaryText: string; researchUrl: string | null } {
  const meta = getEventMeta(input.eventType);
  const safeUrl = sanitizeResearchLink(input.researchPath);
  const ticker = input.symbol ? `${input.symbol} — ` : '';
  const factsText = input.keyFacts.slice(0, 2).join('; ') || 'Verified summary pending';
  const risksText = input.keyRisks.slice(0, 2).join('; ') || 'Market & execution risk apply';
  const ts = input.dataAsOfIso ? input.dataAsOfIso.slice(0, 16).replace('T', ' ') + ' UTC' : 'Timestamp unavailable';

  const summaryText =
    language === 'hi'
      ? `${meta.localizedHeadlines.hi}: ${ticker}${input.headline}. तथ्य: ${factsText}. मुख्य जोखिम: ${risksText}. डेटा समय: ${ts}.${safeUrl ? ` पूरा शोध: ${safeUrl}` : ''} (केवल शोध जानकारी, निवेश सलाह नहीं। STOP भेजें बंद करने हेतु।)`
      : language === 'mr'
        ? `${meta.localizedHeadlines.mr}: ${ticker}${input.headline}. माहिती: ${factsText}. मुख्य जोखीम: ${risksText}. डेटा वेळ: ${ts}.${safeUrl ? ` पूर्ण संशोधन: ${safeUrl}` : ''} (केवळ संशोधन अपडेट, गुंतवणूक सल्ला नाही. STOP पाठवा.)`
        : `${meta.localizedHeadlines.en}: ${ticker}${input.headline}. Verified facts: ${factsText}. Key risks: ${risksText}. Data as of: ${ts}.${safeUrl ? ` Full research: ${safeUrl}` : ''} (Analytical update only, not investment advice. Reply STOP to opt out.)`;

  return {
    summaryText: summaryText.slice(0, 900),
    researchUrl: safeUrl,
  };
}

export function computeNotificationDedupKey(params: {
  eventType: NotificationEventType;
  symbol?: string | null;
  dateBucket: string; // YYYY-MM-DD
  language: NotificationLanguage;
}): string {
  const raw = [
    params.eventType,
    (params.symbol ?? 'PORTFOLIO').toUpperCase().trim(),
    params.dateBucket,
    params.language,
  ].join('|');
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

export function computeRetryBackoffMs(retryCount: number): number {
  const baseMs = 60_000; // 1 minute
  const maxMs = 60 * 60_000; // 1 hour cap
  return Math.min(maxMs, baseMs * 2 ** Math.max(0, retryCount));
}

export function evaluateNotificationDispatchGate(params: {
  settings: WhatsAppAutomationSettings;
  preferences: WhatsAppAutomationPreferences;
  metaDiagnostics: WhatsAppMetaDiagnostics;
  eventType: NotificationEventType;
  priority: NotificationPriority;
  researchApproved: boolean;
  dataVerifiedAndFresh: boolean;
  isDuplicate: boolean;
  sentTodayCount: number;
  nowIso: string;
}): {
  status: NotificationJobStatus;
  reason: string;
  canDispatchLive: boolean;
} {
  const eventMeta = getEventMeta(params.eventType);

  if (params.settings.masterKillSwitch) {
    return {
      status: 'BLOCKED_KILL_SWITCH',
      reason: 'Master messaging kill switch is ON. All outbound WhatsApp notifications are halted.',
      canDispatchLive: false,
    };
  }
  if (params.isDuplicate) {
    return {
      status: 'DEDUPLICATED',
      reason: 'Identical notification key was already queued or sent for this period.',
      canDispatchLive: false,
    };
  }
  if (
    !params.preferences.optedIn ||
    params.preferences.unsubscribedAt ||
    params.preferences.stopCommandReceivedAt ||
    !params.preferences.consentRecordedAt ||
    !params.preferences.recipientPhoneE164 ||
    !normalizeE164Phone(params.preferences.recipientPhoneE164)
  ) {
    return {
      status: 'BLOCKED_NO_CONSENT',
      reason: 'Valid explicit opt-in consent and E.164 recipient number are required (or user sent STOP).',
      canDispatchLive: false,
    };
  }
  if (!params.preferences.enabledEventTypes.includes(params.eventType)) {
    return {
      status: 'BLOCKED_NO_CONSENT',
      reason: `Event type ${params.eventType} is disabled in recipient preferences.`,
      canDispatchLive: false,
    };
  }
  if (eventMeta.requiresApprovedResearch && !params.researchApproved) {
    return {
      status: 'BLOCKED_UNVERIFIED_DATA',
      reason: 'Stock-specific alert blocked: owner-approved research is required before notification.',
      canDispatchLive: false,
    };
  }
  if (eventMeta.requiresStockFreshness && !params.dataVerifiedAndFresh) {
    return {
      status: 'BLOCKED_UNVERIFIED_DATA',
      reason: 'Alert blocked: underlying financial/market data is stale, incomplete, or unverified.',
      canDispatchLive: false,
    };
  }
  if (params.sentTodayCount >= params.settings.maxMessagesPerDay && params.priority !== 'CRITICAL') {
    return {
      status: 'CANCELLED',
      reason: `Daily message cap (${params.settings.maxMessagesPerDay}) reached to prevent notification overload.`,
      canDispatchLive: false,
    };
  }
  const inQuiet = isWithinQuietHoursIst(
    params.nowIso,
    params.preferences.quietHoursStartIst,
    params.preferences.quietHoursEndIst,
  );
  if (inQuiet && !(params.priority === 'CRITICAL' && params.preferences.allowCriticalDuringQuietHours)) {
    return {
      status: 'BLOCKED_QUIET_HOURS',
      reason: `Deferred due to IST quiet hours (${params.preferences.quietHoursStartIst}–${params.preferences.quietHoursEndIst}).`,
      canDispatchLive: false,
    };
  }
  if (params.settings.sandboxMode) {
    return {
      status: 'SANDBOX_HELD',
      reason: 'Sandbox testing mode is ON. Payload validated & held without invoking live Meta Cloud API.',
      canDispatchLive: false,
    };
  }
  if (!params.metaDiagnostics.configured) {
    return {
      status: 'UNCONFIGURED',
      reason: `Meta WhatsApp Cloud API credentials missing: ${params.metaDiagnostics.missingEnvVars.join(', ')}.`,
      canDispatchLive: false,
    };
  }

  return {
    status: 'QUEUED',
    reason: 'All consent, research-approval, freshness, and safety gates passed.',
    canDispatchLive: true,
  };
}
