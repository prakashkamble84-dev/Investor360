import type { OpportunityCategory } from './opportunityDesk.ts';

export type DeploymentEnvironment = 'PRIVATE' | 'BETA' | 'PRODUCTION';

export type BetaInviteStatus = 'ACTIVE' | 'REDEEMED' | 'REVOKED' | 'EXPIRED';

export type BetaAccessRequestStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'REVOKED';

export type FeedbackType =
  | 'BUG'
  | 'FEATURE_REQUEST'
  | 'GENERAL_FEEDBACK'
  | 'UX_IMPROVEMENT';

export type FeedbackSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type FeedbackStatus = 'NEW' | 'TRIAGED' | 'IN_PROGRESS' | 'RESOLVED' | 'WONT_FIX';

export type BetaAnalyticsEventType =
  | 'ONBOARDING_STARTED'
  | 'ONBOARDING_COMPLETED'
  | 'RESEARCH_VIEWED'
  | 'OPPORTUNITY_OPENED'
  | 'NOTIFICATION_OPT_IN'
  | 'NOTIFICATION_OPENED'
  | 'ERROR_BOUNDARY'
  | 'API_ERROR'
  | 'SESSION_ACTIVE';

export type AppLogLevel = 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL';

export type QuotaServiceName = 'GEMINI_API' | 'MARKET_DATA' | 'WHATSAPP';

export interface EnvironmentFeatureFlags {
  environment: DeploymentEnvironment;
  inviteOnlyRegistrationEnabled: boolean;
  /** Strictly locked false until explicit launch approval */
  publicRegistrationEnabled: boolean;
  opportunityDeskPrimary: boolean;
  simplifiedOnboardingEnabled: boolean;
  feedbackWidgetEnabled: boolean;
  privacyAnalyticsEnabled: boolean;
  aiAssistantEnabled: boolean;
  marketDataAutoSyncEnabled: boolean;
  whatsappSandboxOnly: boolean;
  /** Strictly locked false until independent legal/SEBI review */
  regulatedRecommendationsEnabled: boolean;
  /** Strictly locked false until independent legal/SEBI review */
  personalisedAdviceEnabled: boolean;
  /** Strictly locked false until explicit launch approval */
  paidServicesEnabled: boolean;
  updatedAt: string;
  updatedByUserId: string | null;
}

export interface BetaEmergencyControls {
  registrationSuspended: boolean;
  researchPublicationSuspended: boolean;
  whatsappSuspended: boolean;
  suspendedStrategies: OpportunityCategory[];
  globalMaintenanceMode: boolean;
  maintenanceMessage: string;
  /** Hard regulatory locks mirrored in emergency panel */
  regulatedRecommendationsLockedOff: true;
  personalisedAdviceLockedOff: true;
  updatedAt: string;
  updatedByUserId: string | null;
}

export interface UsageQuotaConfig {
  maxBetaUsers: number;
  geminiDailyCallsLimit: number;
  perUserDailyGeminiCallsLimit: number;
  geminiMonthlyBudgetUsd: number;
  marketDataDailyCallsLimit: number;
  marketDataMonthlyBudgetUsd: number;
  whatsappDailyMessagesLimit: number;
  whatsappMonthlyBudgetUsd: number;
  updatedAt: string;
  updatedByUserId: string | null;
}

export interface UsageServiceSnapshot {
  service: QuotaServiceName;
  dailyCallsUsed: number;
  dailyCallsLimit: number;
  dailyUtilizationPct: number;
  monthlyEstimatedCostUsd: number;
  monthlyBudgetUsd: number;
  monthlyUtilizationPct: number;
  blockedCount24h: number;
  warningTriggered: boolean;
  limitExceeded: boolean;
}

export interface BetaInviteRecord {
  id: string;
  codeHint: string;
  /** SHA-256 hex digest of normalized invite code; raw code is never stored */
  codeHash: string;
  emailRestriction: string | null;
  note: string;
  status: BetaInviteStatus;
  createdByUserId: string;
  redeemedByEmail: string | null;
  redeemedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface BetaAccessRequestRecord {
  id: string;
  email: string;
  displayName: string;
  investorNote: string;
  inviteCodeVerified: boolean;
  matchedInviteId: string | null;
  status: BetaAccessRequestStatus;
  reviewedByUserId: string | null;
  reviewNote: string | null;
  requestedAt: string;
  reviewedAt: string | null;
}

export interface BetaFeedbackRecord {
  id: string;
  /** Anonymized SHA-256 hash — never exposes raw email unless user opts in */
  userHash: string;
  contactOptInEmail: string | null;
  type: FeedbackType;
  severity: FeedbackSeverity;
  moduleId: string;
  title: string;
  description: string;
  status: FeedbackStatus;
  adminNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BetaSatisfactionSurveyRecord {
  id: string;
  userHash: string;
  csatScore: number; // 1-5
  npsScore: number; // 0-10
  easeOfUseScore: number; // 1-5
  mostValuableModule: string;
  comment: string;
  createdAt: string;
}

export interface BetaAnalyticsEventRecord {
  id: string;
  userHash: string;
  eventType: BetaAnalyticsEventType;
  moduleId: string;
  metadataSafe: Record<string, string | number | boolean | null>;
  recordedAt: string;
}

export interface PrivacyAnalyticsSummary {
  totalEvents: number;
  activeUsers24h: number;
  activeUsers7d: number;
  onboardingStarted: number;
  onboardingCompleted: number;
  onboardingCompletionRatePct: number | null;
  researchViews7d: number;
  opportunityOpens7d: number;
  notificationOptIns: number;
  notificationOpens7d: number;
  notificationEngagementRatePct: number | null;
  errors24h: number;
  retentionDay1Pct: number | null;
  retentionDay7Pct: number | null;
  cohortCount: number;
}

export interface StructuredAppLogEntry {
  id: string;
  level: AppLogLevel;
  source: string;
  correlationId: string | null;
  message: string;
  statusCode: number | null;
  recordedAt: string;
}

export interface HealthCheckItem {
  name: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  detail: string;
  latencyMs: number | null;
}

export interface AutomatedHealthCheckResult {
  overallStatus: 'HEALTHY' | 'DEGRADED' | 'CRITICAL';
  checkedAt: string;
  uptimeSeconds: number;
  memoryRssMb: number;
  checks: HealthCheckItem[];
}

export interface BetaConfigSnapshotRecord {
  id: string;
  label: string;
  createdByUserId: string;
  manifestChecksum: string;
  environmentFlags: EnvironmentFeatureFlags;
  emergencyControls: BetaEmergencyControls;
  usageQuotas: UsageQuotaConfig;
  createdAt: string;
}

export interface BetaOnboardingState {
  completed: boolean;
  horizonPreference: 'SHORT_TERM' | 'SWING' | 'LONG_TERM' | 'DIVIDEND' | null;
  riskTolerance: 'CONSERVATIVE' | 'MODERATE' | 'GROWTH' | null;
  complianceAcknowledged: boolean;
  completedAt: string | null;
}

export interface PublicBetaStatusResponse {
  environment: DeploymentEnvironment;
  inviteOnly: true;
  publicRegistrationEnabled: false;
  inviteOnlyRegistrationEnabled: boolean;
  registrationSuspended: boolean;
  globalMaintenanceMode: boolean;
  maintenanceMessage: string;
  opportunityDeskPrimary: boolean;
  simplifiedOnboardingEnabled: boolean;
  feedbackWidgetEnabled: boolean;
  regulatedRecommendationsEnabled: false;
  personalisedAdviceEnabled: false;
  paidServicesEnabled: false;
  spotsRemaining: number;
  maxBetaUsers: number;
  checkedAt: string;
}

export interface BetaManagementDashboardResponse {
  environmentFlags: EnvironmentFeatureFlags;
  emergencyControls: BetaEmergencyControls;
  usageQuotas: UsageQuotaConfig;
  usageSnapshots: UsageServiceSnapshot[];
  activeBetaUsersCount: number;
  maxBetaUsers: number;
  pendingRequestsCount: number;
  invites: Omit<BetaInviteRecord, 'codeHash'>[];
  accessRequests: BetaAccessRequestRecord[];
  feedbackItems: BetaFeedbackRecord[];
  surveySummary: {
    responseCount: number;
    avgCsat: number | null;
    avgNps: number | null;
    avgEaseOfUse: number | null;
    recentResponses: BetaSatisfactionSurveyRecord[];
  };
  analytics: PrivacyAnalyticsSummary;
  dataFreshnessSummary: {
    latestQuoteTimestamp: string | null;
    providerConnected: boolean;
    staleDomains: string[];
  };
  notificationDeliverySummary: {
    killSwitchOn: boolean;
    sandboxMode: boolean;
    queuedCount: number;
    deliveredCount: number;
    failedCount: number;
    blockedCount: number;
  };
  healthCheck: AutomatedHealthCheckResult;
  recentLogs: StructuredAppLogEntry[];
  snapshots: BetaConfigSnapshotRecord[];
  fetchedAt: string;
}
