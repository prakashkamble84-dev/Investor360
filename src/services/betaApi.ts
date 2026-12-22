import { getInMemoryAuthToken } from './api';
import type {
  AutomatedHealthCheckResult,
  BetaAccessRequestRecord,
  BetaAnalyticsEventType,
  BetaConfigSnapshotRecord,
  BetaEmergencyControls,
  BetaFeedbackRecord,
  BetaInviteRecord,
  BetaManagementDashboardResponse,
  BetaOnboardingState,
  BetaSatisfactionSurveyRecord,
  DeploymentEnvironment,
  EnvironmentFeatureFlags,
  FeedbackSeverity,
  FeedbackStatus,
  FeedbackType,
  PublicBetaStatusResponse,
  UsageQuotaConfig,
} from '../types/betaProgram';

function authHeaders(): HeadersInit {
  const token = getInMemoryAuthToken();
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseOrThrow<T>(response: Response, fallbackMsg: string): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `${fallbackMsg} (${response.status})`);
  }
  return data;
}

export async function fetchPublicBetaStatusApi(): Promise<PublicBetaStatusResponse> {
  const res = await fetch('/api/beta/status', { headers: { Accept: 'application/json' } });
  return parseOrThrow<PublicBetaStatusResponse>(res, 'Unable to load beta status');
}

export async function submitBetaAccessRequestApi(payload: {
  email: string;
  displayName?: string;
  investorNote?: string;
  inviteCode?: string;
}): Promise<BetaAccessRequestRecord> {
  const res = await fetch('/api/beta/request-access', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseOrThrow<BetaAccessRequestRecord>(res, 'Unable to submit beta access request');
}

export async function verifyBetaInviteApi(payload: {
  inviteCode: string;
  email: string;
}): Promise<{ valid: boolean; code: string; reason: string }> {
  const res = await fetch('/api/beta/invites/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseOrThrow<{ valid: boolean; code: string; reason: string }>(
    res,
    'Unable to verify invite code',
  );
}

export async function fetchOnboardingStateApi(): Promise<BetaOnboardingState> {
  const res = await fetch('/api/beta/onboarding-state', { headers: authHeaders() });
  return parseOrThrow<BetaOnboardingState>(res, 'Unable to load onboarding state');
}

export async function completeOnboardingApi(payload: {
  horizonPreference: BetaOnboardingState['horizonPreference'];
  riskTolerance: BetaOnboardingState['riskTolerance'];
  complianceAcknowledged: boolean;
}): Promise<BetaOnboardingState> {
  const res = await fetch('/api/beta/onboarding-complete', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseOrThrow<BetaOnboardingState>(res, 'Unable to save onboarding preferences');
}

export async function submitBetaFeedbackApi(payload: {
  type: FeedbackType;
  severity?: FeedbackSeverity;
  moduleId?: string;
  title: string;
  description: string;
  contactOptIn?: boolean;
}): Promise<BetaFeedbackRecord> {
  const res = await fetch('/api/beta/feedback', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseOrThrow<BetaFeedbackRecord>(res, 'Unable to submit feedback');
}

export async function submitSatisfactionSurveyApi(payload: {
  csatScore: number;
  npsScore: number;
  easeOfUseScore: number;
  mostValuableModule?: string;
  comment?: string;
}): Promise<BetaSatisfactionSurveyRecord> {
  const res = await fetch('/api/beta/survey', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseOrThrow<BetaSatisfactionSurveyRecord>(res, 'Unable to submit survey');
}

export async function trackBetaAnalyticsEventApi(payload: {
  eventType: BetaAnalyticsEventType;
  moduleId?: string;
  metadataSafe?: Record<string, string | number | boolean | null>;
}): Promise<void> {
  if (!getInMemoryAuthToken()) return;
  try {
    await fetch('/api/beta/analytics/event', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking privacy-conscious telemetry
  }
}

export async function fetchBetaManagementDashboardApi(): Promise<BetaManagementDashboardResponse> {
  const res = await fetch('/api/beta/admin/dashboard', { headers: authHeaders() });
  return parseOrThrow<BetaManagementDashboardResponse>(res, 'Unable to load Beta Management Dashboard');
}

export async function updateBetaEnvironmentFlagsApi(
  patch: Partial<{
    environment: DeploymentEnvironment;
    inviteOnlyRegistrationEnabled: boolean;
    opportunityDeskPrimary: boolean;
    simplifiedOnboardingEnabled: boolean;
    feedbackWidgetEnabled: boolean;
    privacyAnalyticsEnabled: boolean;
    aiAssistantEnabled: boolean;
    marketDataAutoSyncEnabled: boolean;
    whatsappSandboxOnly: boolean;
  }>,
): Promise<EnvironmentFeatureFlags> {
  const res = await fetch('/api/beta/admin/environment', {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(patch),
  });
  return parseOrThrow<EnvironmentFeatureFlags>(res, 'Unable to update environment flags');
}

export async function updateBetaUsageQuotasApi(
  patch: Partial<UsageQuotaConfig>,
): Promise<UsageQuotaConfig> {
  const res = await fetch('/api/beta/admin/limits', {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(patch),
  });
  return parseOrThrow<UsageQuotaConfig>(res, 'Unable to update usage quotas');
}

export async function updateBetaEmergencyControlsApi(
  patch: Partial<{
    registrationSuspended: boolean;
    researchPublicationSuspended: boolean;
    whatsappSuspended: boolean;
    suspendedStrategies: string[];
    globalMaintenanceMode: boolean;
    maintenanceMessage: string;
  }>,
): Promise<BetaEmergencyControls> {
  const res = await fetch('/api/beta/admin/emergency', {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(patch),
  });
  return parseOrThrow<BetaEmergencyControls>(res, 'Unable to update emergency controls');
}

export async function issueBetaInviteApi(payload: {
  emailRestriction?: string | null;
  note?: string;
  expiresInDays?: number;
}): Promise<{ invite: Omit<BetaInviteRecord, 'codeHash'>; rawCode: string }> {
  const res = await fetch('/api/beta/admin/invites', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseOrThrow<{ invite: Omit<BetaInviteRecord, 'codeHash'>; rawCode: string }>(
    res,
    'Unable to generate beta invite',
  );
}

export async function revokeBetaInviteApi(
  inviteId: string,
): Promise<Omit<BetaInviteRecord, 'codeHash'>> {
  const res = await fetch(`/api/beta/admin/invites/${encodeURIComponent(inviteId)}/revoke`, {
    method: 'POST',
    headers: authHeaders(),
  });
  return parseOrThrow<Omit<BetaInviteRecord, 'codeHash'>>(res, 'Unable to revoke invite');
}

export async function decideBetaAccessRequestApi(
  requestId: string,
  payload: { decision: 'APPROVE' | 'REJECT' | 'REVOKE'; reviewNote?: string },
): Promise<BetaAccessRequestRecord> {
  const res = await fetch(`/api/beta/admin/requests/${encodeURIComponent(requestId)}/decision`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseOrThrow<BetaAccessRequestRecord>(res, 'Unable to process access request');
}

export async function triageBetaFeedbackApi(
  feedbackId: string,
  payload: { status: FeedbackStatus; adminNote?: string },
): Promise<BetaFeedbackRecord> {
  const res = await fetch(`/api/beta/admin/feedback/${encodeURIComponent(feedbackId)}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseOrThrow<BetaFeedbackRecord>(res, 'Unable to update feedback status');
}

export async function runAutomatedHealthChecksApi(): Promise<AutomatedHealthCheckResult> {
  const res = await fetch('/api/beta/admin/health/run', {
    method: 'POST',
    headers: authHeaders(),
  });
  return parseOrThrow<AutomatedHealthCheckResult>(res, 'Unable to run health checks');
}

export async function createBetaConfigSnapshotApi(
  label: string,
): Promise<BetaConfigSnapshotRecord> {
  const res = await fetch('/api/beta/admin/backups/snapshot', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ label }),
  });
  return parseOrThrow<BetaConfigSnapshotRecord>(res, 'Unable to create config snapshot');
}

export async function rollbackBetaConfigSnapshotApi(
  snapshotId: string,
): Promise<BetaConfigSnapshotRecord> {
  const res = await fetch(
    `/api/beta/admin/backups/${encodeURIComponent(snapshotId)}/rollback`,
    {
      method: 'POST',
      headers: authHeaders(),
    },
  );
  return parseOrThrow<BetaConfigSnapshotRecord>(res, 'Unable to rollback config snapshot');
}
