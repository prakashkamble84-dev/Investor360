import type {
  WhatsAppConsentPreferences,
  WhatsAppNotificationCategory,
  WhatsAppPlatformConfigStatus,
} from '../types/opportunityDesk.ts';

export const WHATSAPP_NOTIFICATION_CATEGORIES: ReadonlyArray<{
  id: WhatsAppNotificationCategory;
  label: string;
  description: string;
  defaultTemplate: string;
}> = [
  {
    id: 'NEW_OPPORTUNITY',
    label: 'New Opportunities',
    description: 'Alert when the workspace owner approves and publishes a new opportunity.',
    defaultTemplate: 'investor360_new_opportunity',
  },
  {
    id: 'VALUATION_ALERT',
    label: 'Valuation Alerts',
    description: 'Alert when margin of safety crosses your configured threshold.',
    defaultTemplate: 'investor360_valuation_alert',
  },
  {
    id: 'QUARTERLY_RESULT_CHANGE',
    label: 'Material Quarterly Results',
    description: 'Alert on verified NSE/BSE quarterly earnings filings affecting tracked ideas.',
    defaultTemplate: 'investor360_quarterly_result',
  },
  {
    id: 'CORPORATE_RISK',
    label: 'Corporate Risks',
    description: 'Alert on promoter pledge jumps, auditor exits, or regulatory notices.',
    defaultTemplate: 'investor360_corporate_risk',
  },
  {
    id: 'THESIS_CHANGE',
    label: 'Thesis Changes',
    description: 'Alert when an idea moves to Under Review, Downgraded, Exited, or Thesis Broken.',
    defaultTemplate: 'investor360_thesis_change',
  },
];

export const DEFAULT_WHATSAPP_CONSENT_TEXT =
  'I explicitly opt in to receive INVESTOR360 research alerts on the WhatsApp Business Platform for the categories I select. I understand messages contain analytical updates only (never investment advice) and I can unsubscribe at any time.';

export function normalizeE164Phone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\s()-]+/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function maskPhoneNumber(e164: string | null | undefined): string | null {
  if (!e164) return null;
  const normalized = normalizeE164Phone(e164);
  if (!normalized) return null;
  const last4 = normalized.slice(-4);
  const ccEnd = normalized.startsWith('+91') ? 3 : 2;
  return `${normalized.slice(0, ccEnd)} ••••••${last4}`;
}

export function getWhatsAppPlatformConfigStatus(
  env: Record<string, string | undefined> = process.env,
): WhatsAppPlatformConfigStatus {
  const token = env.WHATSAPP_ACCESS_TOKEN?.trim() ?? '';
  const phoneId = env.WHATSAPP_PHONE_NUMBER_ID?.trim() ?? '';
  const graphApiVersion = env.WHATSAPP_GRAPH_API_VERSION?.trim() || 'v21.0';
  const missingEnvVars: string[] = [];

  if (!token) missingEnvVars.push('WHATSAPP_ACCESS_TOKEN');
  if (!phoneId) missingEnvVars.push('WHATSAPP_PHONE_NUMBER_ID');

  const approvedTemplates: Record<WhatsAppNotificationCategory, string> = {
    NEW_OPPORTUNITY:
      env.WHATSAPP_TEMPLATE_NEW_OPPORTUNITY?.trim() || 'investor360_new_opportunity',
    VALUATION_ALERT:
      env.WHATSAPP_TEMPLATE_VALUATION_ALERT?.trim() || 'investor360_valuation_alert',
    QUARTERLY_RESULT_CHANGE:
      env.WHATSAPP_TEMPLATE_QUARTERLY_RESULT?.trim() || 'investor360_quarterly_result',
    CORPORATE_RISK:
      env.WHATSAPP_TEMPLATE_CORPORATE_RISK?.trim() || 'investor360_corporate_risk',
    THESIS_CHANGE:
      env.WHATSAPP_TEMPLATE_THESIS_CHANGE?.trim() || 'investor360_thesis_change',
  };

  const configured = missingEnvVars.length === 0;
  return {
    configured,
    status: configured ? 'CONFIGURED' : 'UNCONFIGURED',
    provider: 'Meta WhatsApp Business Platform (Cloud API)',
    missingEnvVars,
    graphApiVersion,
    approvedTemplates,
  };
}

export function canSendWhatsAppNotification(
  prefs: WhatsAppConsentPreferences,
  category: WhatsAppNotificationCategory,
): { allowed: true } | { allowed: false; reason: string } {
  if (!prefs.optedIn) {
    return { allowed: false, reason: 'User has not opted in to WhatsApp notifications.' };
  }
  if (prefs.unsubscribedAt) {
    return { allowed: false, reason: 'User has unsubscribed from WhatsApp notifications.' };
  }
  if (!prefs.consentRecordedAt || !prefs.consentText) {
    return { allowed: false, reason: 'No recorded explicit consent timestamp found.' };
  }
  if (!prefs.recipientPhoneE164 || !normalizeE164Phone(prefs.recipientPhoneE164)) {
    return { allowed: false, reason: 'Valid E.164 WhatsApp recipient number is missing.' };
  }
  if (!prefs.enabledCategories.includes(category)) {
    return { allowed: false, reason: `Category ${category} is not enabled in user preferences.` };
  }
  return { allowed: true };
}

export function resolveTemplateName(
  status: WhatsAppPlatformConfigStatus,
  prefs: WhatsAppConsentPreferences,
  category: WhatsAppNotificationCategory,
): string {
  const override = prefs.templateOverrides[category]?.trim();
  if (override && /^[a-z0-9_]{3,64}$/.test(override)) {
    return override;
  }
  return status.approvedTemplates[category];
}

export function buildWhatsAppTemplatePayload(params: {
  recipientE164: string;
  templateName: string;
  languageCode?: string;
  bodyParameters: string[];
}) {
  return {
    messaging_product: 'whatsapp',
    to: params.recipientE164,
    type: 'template',
    template: {
      name: params.templateName,
      language: { code: params.languageCode ?? 'en' },
      components: [
        {
          type: 'body',
          parameters: params.bodyParameters.map((text) => ({
            type: 'text',
            text: text.slice(0, 240),
          })),
        },
      ],
    },
  };
}
