import type { OpportunityCategory } from './opportunityDesk.ts';

export type NotificationEventType =
  | 'DAILY_MARKET_BRIEFING'
  | 'APPROVED_NEW_OPPORTUNITY'
  | 'VALUATION_ALERT'
  | 'QUARTERLY_RESULT'
  | 'CORPORATE_ANNOUNCEMENT'
  | 'PORTFOLIO_RISK_WARNING'
  | 'THESIS_CHANGE'
  | 'WEEKLY_RESEARCH_DIGEST';

export type NotificationLanguage = 'en' | 'hi' | 'mr';

export type NotificationFrequency = 'REALTIME' | 'DAILY' | 'WEEKLY' | 'CRITICAL_ONLY';

export type NotificationPriority = 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';

export type NotificationJobStatus =
  | 'QUEUED'
  | 'SCHEDULED'
  | 'RETRYING'
  | 'SENT'
  | 'DELIVERED'
  | 'READ'
  | 'FAILED'
  | 'DEAD_LETTER'
  | 'CANCELLED'
  | 'BLOCKED_KILL_SWITCH'
  | 'BLOCKED_NO_CONSENT'
  | 'BLOCKED_UNVERIFIED_DATA'
  | 'BLOCKED_QUIET_HOURS'
  | 'DEDUPLICATED'
  | 'UNCONFIGURED'
  | 'SANDBOX_HELD';

export type TemplateApprovalStatus = 'APPROVED' | 'PENDING_META_REVIEW' | 'DRAFT';

export interface NotificationEventMeta {
  id: NotificationEventType;
  label: string;
  description: string;
  defaultPriority: NotificationPriority;
  requiresApprovedResearch: boolean;
  requiresStockFreshness: boolean;
  metaCategory: 'UTILITY' | 'MARKETING';
  defaultTemplateName: string;
  localizedHeadlines: Record<NotificationLanguage, string>;
}

export interface WhatsAppTemplateSpec {
  id: string;
  eventType: NotificationEventType;
  templateName: string;
  language: NotificationLanguage;
  metaCategory: 'UTILITY' | 'MARKETING';
  approvalStatus: TemplateApprovalStatus;
  bodyPreview: string;
  footerText: string;
}

export interface WhatsAppAutomationSettings {
  masterKillSwitch: boolean; // true = ALL outbound messaging blocked (safe default)
  sandboxMode: boolean; // true = holds outbound payloads without live Meta API call (safe default)
  maxMessagesPerDay: number;
  maxRetries: number;
  updatedAt: string;
}

export interface WhatsAppAutomationPreferences {
  optedIn: boolean;
  recipientPhoneE164: string | null;
  recipientPhoneMasked: string | null;
  preferredLanguage: NotificationLanguage;
  frequency: NotificationFrequency;
  enabledEventTypes: NotificationEventType[];
  enabledOpportunityCategories: OpportunityCategory[];
  quietHoursStartIst: string; // HH:MM
  quietHoursEndIst: string; // HH:MM
  allowCriticalDuringQuietHours: boolean;
  consentText: string | null;
  consentRecordedAt: string | null;
  unsubscribedAt: string | null;
  stopCommandReceivedAt: string | null;
  updatedAt: string | null;
}

export interface ResearchSummaryPayload {
  eventType: NotificationEventType;
  headline: string;
  symbol?: string | null;
  companyName?: string | null;
  keyFacts: string[];
  keyRisks: string[];
  dataAsOfIso: string | null;
  researchPath: string; // validated relative path or https URL only
  researchApproved: boolean;
  dataVerifiedAndFresh: boolean;
}

export interface WhatsAppNotificationJob {
  id: string;
  dedupKey: string;
  eventType: NotificationEventType;
  priority: NotificationPriority;
  language: NotificationLanguage;
  templateName: string;
  recipientMasked: string | null;
  status: NotificationJobStatus;
  summaryText: string;
  researchUrl: string | null;
  scheduledFor: string;
  retryCount: number;
  maxRetries: number;
  nextRetryAt: string | null;
  metaMessageId: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppCampaignRecord {
  id: string;
  name: string;
  eventType: NotificationEventType;
  language: NotificationLanguage;
  scheduledFor: string;
  status: 'SCHEDULED' | 'PAUSED_KILL_SWITCH' | 'SANDBOX_HELD' | 'COMPLETED' | 'CANCELLED';
  recipientCount: number;
  createdAt: string;
}

export interface WhatsAppWebhookEventRecord {
  id: string;
  eventKind: 'DELIVERY_STATUS' | 'INBOUND_STOP' | 'INBOUND_MESSAGE' | 'VERIFICATION_FAILED';
  metaMessageId: string | null;
  senderMasked: string | null;
  statusOrCommand: string;
  signatureVerified: boolean;
  summary: string;
  receivedAt: string;
}

export interface WhatsAppUsageCostSummary {
  totalApiAttempts24h: number;
  totalSent24h: number;
  totalDelivered24h: number;
  totalFailed24h: number;
  utilityConversations24h: number;
  marketingConversations24h: number;
  estimatedCost24hUsd: number | null;
  billingStatus: 'UNCONFIGURED' | 'NO_USAGE_RECORDED' | 'TRACKED';
}

export interface WhatsAppMetaDiagnostics {
  configured: boolean;
  status: 'CONFIGURED' | 'UNCONFIGURED';
  webhookVerifyConfigured: boolean;
  appSecretConfigured: boolean;
  graphApiVersion: string;
  webhookCallbackPath: string;
  missingEnvVars: string[];
  requiredCredentialsChecklist: Array<{
    envVar: string;
    configured: boolean;
    purpose: string;
  }>;
}

export interface WhatsAppAutomationDashboardResponse {
  databaseConnected: boolean;
  databaseNotice: string | null;
  meta: WhatsAppMetaDiagnostics;
  settings: WhatsAppAutomationSettings;
  preferences: WhatsAppAutomationPreferences;
  templates: WhatsAppTemplateSpec[];
  queue: WhatsAppNotificationJob[];
  failedMessages: WhatsAppNotificationJob[];
  campaigns: WhatsAppCampaignRecord[];
  webhookEvents: WhatsAppWebhookEventRecord[];
  usageCosts: WhatsAppUsageCostSummary;
  metaSetupSteps: string[];
  fetchedAt: string;
}
