import crypto from 'node:crypto';
import type {
  BetaAnalyticsEventRecord,
  BetaEmergencyControls,
  BetaInviteRecord,
  DeploymentEnvironment,
  EnvironmentFeatureFlags,
  PrivacyAnalyticsSummary,
  QuotaServiceName,
  UsageQuotaConfig,
} from '../types/betaProgram.ts';
import type { OpportunityCategory } from '../types/opportunityDesk.ts';

export const BETA_ENVIRONMENTS: ReadonlyArray<DeploymentEnvironment> = [
  'PRIVATE',
  'BETA',
  'PRODUCTION',
];

export const DEFAULT_USAGE_QUOTAS: Readonly<UsageQuotaConfig> = {
  maxBetaUsers: 25,
  geminiDailyCallsLimit: 150,
  perUserDailyGeminiCallsLimit: 20,
  geminiMonthlyBudgetUsd: 25,
  marketDataDailyCallsLimit: 500,
  marketDataMonthlyBudgetUsd: 50,
  whatsappDailyMessagesLimit: 100,
  whatsappMonthlyBudgetUsd: 20,
  updatedAt: new Date(0).toISOString(),
  updatedByUserId: null,
};

export function getDefaultFeatureFlags(
  environment: DeploymentEnvironment,
  nowIso = new Date().toISOString(),
): EnvironmentFeatureFlags {
  switch (environment) {
    case 'PRIVATE':
      return {
        environment: 'PRIVATE',
        inviteOnlyRegistrationEnabled: false,
        publicRegistrationEnabled: false,
        opportunityDeskPrimary: true,
        simplifiedOnboardingEnabled: true,
        feedbackWidgetEnabled: true,
        privacyAnalyticsEnabled: true,
        aiAssistantEnabled: true,
        marketDataAutoSyncEnabled: false,
        whatsappSandboxOnly: true,
        regulatedRecommendationsEnabled: false,
        personalisedAdviceEnabled: false,
        paidServicesEnabled: false,
        updatedAt: nowIso,
        updatedByUserId: null,
      };
    case 'BETA':
      return {
        environment: 'BETA',
        inviteOnlyRegistrationEnabled: true,
        publicRegistrationEnabled: false,
        opportunityDeskPrimary: true,
        simplifiedOnboardingEnabled: true,
        feedbackWidgetEnabled: true,
        privacyAnalyticsEnabled: true,
        aiAssistantEnabled: true,
        marketDataAutoSyncEnabled: false,
        whatsappSandboxOnly: true,
        regulatedRecommendationsEnabled: false,
        personalisedAdviceEnabled: false,
        paidServicesEnabled: false,
        updatedAt: nowIso,
        updatedByUserId: null,
      };
    case 'PRODUCTION':
      return {
        environment: 'PRODUCTION',
        inviteOnlyRegistrationEnabled: true,
        publicRegistrationEnabled: false, // Locked off until explicit launch approval
        opportunityDeskPrimary: true,
        simplifiedOnboardingEnabled: true,
        feedbackWidgetEnabled: true,
        privacyAnalyticsEnabled: true,
        aiAssistantEnabled: true,
        marketDataAutoSyncEnabled: false, // Locked off until commercial feeds are licensed
        whatsappSandboxOnly: true,
        regulatedRecommendationsEnabled: false, // Locked off until legal/SEBI review
        personalisedAdviceEnabled: false, // Locked off until legal/SEBI review
        paidServicesEnabled: false, // Locked off until explicit launch approval
        updatedAt: nowIso,
        updatedByUserId: null,
      };
  }
}

export function createDefaultEmergencyControls(
  nowIso = new Date().toISOString(),
): BetaEmergencyControls {
  return {
    registrationSuspended: false,
    researchPublicationSuspended: false,
    whatsappSuspended: true, // Safe default for private beta: sandbox/paused until explicitly resumed
    suspendedStrategies: [],
    globalMaintenanceMode: false,
    maintenanceMessage:
      'INVESTOR360 is undergoing scheduled maintenance. Read-only access will resume shortly.',
    regulatedRecommendationsLockedOff: true,
    personalisedAdviceLockedOff: true,
    updatedAt: nowIso,
    updatedByUserId: null,
  };
}

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

export function generateSecureInviteCode(): { rawCode: string; codeHash: string; codeHint: string } {
  const randomBytes = crypto.randomBytes(9).toString('base64url').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const segmentA = (randomBytes.slice(0, 4) + 'ABCD').slice(0, 4);
  const segmentB = (randomBytes.slice(4, 8) + 'EFGH').slice(0, 4);
  const segmentC = (randomBytes.slice(8, 12) + 'JKLM').slice(0, 4);
  const rawCode = `INV360-${segmentA}-${segmentB}-${segmentC}`;
  return {
    rawCode,
    codeHash: hashInviteCode(rawCode),
    codeHint: `INV360-${segmentA}-••••-••••`,
  };
}

export function hashInviteCode(rawCode: string): string {
  const normalized = normalizeInviteCode(rawCode);
  return crypto.createHash('sha256').update(`investor360-invite-v1:${normalized}`, 'utf8').digest('hex');
}

export function constantTimeHashMatch(a: string, b: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(a) || !/^[0-9a-f]{64}$/.test(b)) {
    return false;
  }
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function evaluateInviteEligibility(params: {
  invite: BetaInviteRecord | null;
  applicantEmail: string;
  activeBetaUsersCount: number;
  maxBetaUsers: number;
  registrationSuspended: boolean;
  inviteOnlyRegistrationEnabled: boolean;
  nowMs?: number;
}): { allowed: boolean; code: string; reason: string } {
  if (params.registrationSuspended) {
    return {
      allowed: false,
      code: 'REGISTRATION_SUSPENDED',
      reason: 'Beta registration is temporarily suspended by the administrator.',
    };
  }
  if (!params.inviteOnlyRegistrationEnabled) {
    return {
      allowed: false,
      code: 'INVITES_DISABLED',
      reason: 'Invite-only registration is disabled in the active environment.',
    };
  }
  if (params.activeBetaUsersCount >= params.maxBetaUsers) {
    return {
      allowed: false,
      code: 'BETA_CAPACITY_REACHED',
      reason: `Private beta capacity (${params.maxBetaUsers} users) has been reached.`,
    };
  }
  if (!params.invite) {
    return {
      allowed: false,
      code: 'INVALID_INVITE',
      reason: 'Invite code was not recognized.',
    };
  }
  if (params.invite.status === 'REVOKED') {
    return {
      allowed: false,
      code: 'INVITE_REVOKED',
      reason: 'This invite code has been revoked by an administrator.',
    };
  }
  if (params.invite.status === 'REDEEMED') {
    return {
      allowed: false,
      code: 'INVITE_ALREADY_USED',
      reason: 'This single-use invite code has already been redeemed.',
    };
  }
  const nowMs = params.nowMs ?? Date.now();
  const expiresMs = Date.parse(params.invite.expiresAt);
  if (params.invite.status === 'EXPIRED' || (Number.isFinite(expiresMs) && expiresMs <= nowMs)) {
    return {
      allowed: false,
      code: 'INVITE_EXPIRED',
      reason: 'This invite code has expired.',
    };
  }
  const normalizedApplicant = params.applicantEmail.trim().toLowerCase();
  if (
    params.invite.emailRestriction &&
    params.invite.emailRestriction.trim().toLowerCase() !== normalizedApplicant
  ) {
    return {
      allowed: false,
      code: 'INVITE_EMAIL_MISMATCH',
      reason: 'This invite code is assigned to a different email address.',
    };
  }
  return { allowed: true, code: 'OK', reason: 'Invite is valid and eligible for admin approval.' };
}

export function anonymizeUserId(userId: string, salt = 'investor360-beta-analytics-v1'): string {
  return crypto
    .createHmac('sha256', salt)
    .update(userId.trim().toLowerCase(), 'utf8')
    .digest('hex')
    .slice(0, 24);
}

export function sanitizeFeedbackText(raw: string, maxLength = 2000): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function redactSensitiveLogMessage(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, 'Bearer [REDACTED]')
    .replace(/sb_secret_[A-Za-z0-9_\-]+/gi, 'sb_secret_[REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, '[JWT_REDACTED]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[API_KEY_REDACTED]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_REDACTED]')
    .replace(/\+?\d[\d\s-]{8,14}\d/g, '[PHONE_REDACTED]')
    .slice(0, 500);
}

export function evaluateUsageQuota(params: {
  service: QuotaServiceName;
  dailyCallsUsed: number;
  dailyCallsLimit: number;
  monthlyEstimatedCostUsd: number;
  monthlyBudgetUsd: number;
  perUserDailyCallsUsed?: number;
  perUserDailyCallsLimit?: number;
}): {
  allowed: boolean;
  code: string;
  reason: string;
  dailyUtilizationPct: number;
  monthlyUtilizationPct: number;
  warningTriggered: boolean;
} {
  const dailyUtilizationPct =
    params.dailyCallsLimit > 0
      ? Math.min(100, Math.round((params.dailyCallsUsed / params.dailyCallsLimit) * 1000) / 10)
      : 100;
  const monthlyUtilizationPct =
    params.monthlyBudgetUsd > 0
      ? Math.min(100, Math.round((params.monthlyEstimatedCostUsd / params.monthlyBudgetUsd) * 1000) / 10)
      : 100;
  const warningTriggered = dailyUtilizationPct >= 80 || monthlyUtilizationPct >= 80;

  if (
    params.perUserDailyCallsLimit !== undefined &&
    params.perUserDailyCallsUsed !== undefined &&
    params.perUserDailyCallsUsed >= params.perUserDailyCallsLimit
  ) {
    return {
      allowed: false,
      code: 'PER_USER_QUOTA_EXCEEDED',
      reason: `Daily per-user limit (${params.perUserDailyCallsLimit}) reached for ${params.service}.`,
      dailyUtilizationPct,
      monthlyUtilizationPct,
      warningTriggered: true,
    };
  }
  if (params.dailyCallsUsed >= params.dailyCallsLimit) {
    return {
      allowed: false,
      code: 'DAILY_QUOTA_EXCEEDED',
      reason: `Daily platform quota (${params.dailyCallsLimit}) reached for ${params.service}.`,
      dailyUtilizationPct,
      monthlyUtilizationPct,
      warningTriggered: true,
    };
  }
  if (params.monthlyEstimatedCostUsd >= params.monthlyBudgetUsd) {
    return {
      allowed: false,
      code: 'MONTHLY_BUDGET_EXCEEDED',
      reason: `Monthly estimated cost cap ($${params.monthlyBudgetUsd}) reached for ${params.service}.`,
      dailyUtilizationPct,
      monthlyUtilizationPct,
      warningTriggered: true,
    };
  }
  return {
    allowed: true,
    code: 'OK',
    reason: 'Within configured usage limits.',
    dailyUtilizationPct,
    monthlyUtilizationPct,
    warningTriggered,
  };
}

export function evaluateEmergencyBlock(
  controls: BetaEmergencyControls,
  target:
    | { kind: 'REGISTRATION' }
    | { kind: 'RESEARCH_PUBLICATION' }
    | { kind: 'WHATSAPP' }
    | { kind: 'STRATEGY'; category: OpportunityCategory }
    | { kind: 'MAINTENANCE' },
): { blocked: boolean; reason: string | null } {
  if (controls.globalMaintenanceMode && target.kind !== 'MAINTENANCE') {
    return { blocked: true, reason: controls.maintenanceMessage };
  }
  switch (target.kind) {
    case 'MAINTENANCE':
      return {
        blocked: controls.globalMaintenanceMode,
        reason: controls.globalMaintenanceMode ? controls.maintenanceMessage : null,
      };
    case 'REGISTRATION':
      return {
        blocked: controls.registrationSuspended,
        reason: controls.registrationSuspended
          ? 'New beta registrations are suspended by administrator control.'
          : null,
      };
    case 'RESEARCH_PUBLICATION':
      return {
        blocked: controls.researchPublicationSuspended,
        reason: controls.researchPublicationSuspended
          ? 'Research publication is suspended by administrator emergency control.'
          : null,
      };
    case 'WHATSAPP':
      return {
        blocked: controls.whatsappSuspended,
        reason: controls.whatsappSuspended
          ? 'WhatsApp notifications are suspended by administrator emergency control.'
          : null,
      };
    case 'STRATEGY':
      return {
        blocked: controls.suspendedStrategies.includes(target.category),
        reason: controls.suspendedStrategies.includes(target.category)
          ? `Strategy "${target.category}" is temporarily suspended by administrator control.`
          : null,
      };
  }
}

export function computePrivacyAnalyticsSummary(
  events: ReadonlyArray<BetaAnalyticsEventRecord>,
  nowMs = Date.now(),
): PrivacyAnalyticsSummary {
  const dayMs = 24 * 60 * 60_000;
  const sevenDaysMs = 7 * dayMs;
  const active24h = new Set<string>();
  const active7d = new Set<string>();
  const onboardingStartUsers = new Set<string>();
  const onboardingDoneUsers = new Set<string>();
  const notificationOptInUsers = new Set<string>();
  const userDays = new Map<string, Set<number>>();
  const userFirstDay = new Map<string, number>();

  let researchViews7d = 0;
  let opportunityOpens7d = 0;
  let notificationOpens7d = 0;
  let errors24h = 0;

  for (const event of events) {
    const ts = Date.parse(event.recordedAt);
    if (!Number.isFinite(ts)) continue;
    const ageMs = nowMs - ts;
    const dayBucket = Math.floor(ts / dayMs);

    if (ageMs <= sevenDaysMs) active7d.add(event.userHash);
    if (ageMs <= dayMs) active24h.add(event.userHash);

    if (!userDays.has(event.userHash)) userDays.set(event.userHash, new Set());
    userDays.get(event.userHash)!.add(dayBucket);

    const prevFirst = userFirstDay.get(event.userHash);
    if (prevFirst === undefined || dayBucket < prevFirst) {
      userFirstDay.set(event.userHash, dayBucket);
    }

    switch (event.eventType) {
      case 'ONBOARDING_STARTED':
        onboardingStartUsers.add(event.userHash);
        break;
      case 'ONBOARDING_COMPLETED':
        onboardingDoneUsers.add(event.userHash);
        break;
      case 'RESEARCH_VIEWED':
        if (ageMs <= sevenDaysMs) researchViews7d += 1;
        break;
      case 'OPPORTUNITY_OPENED':
        if (ageMs <= sevenDaysMs) opportunityOpens7d += 1;
        break;
      case 'NOTIFICATION_OPT_IN':
        notificationOptInUsers.add(event.userHash);
        break;
      case 'NOTIFICATION_OPENED':
        if (ageMs <= sevenDaysMs) notificationOpens7d += 1;
        break;
      case 'ERROR_BOUNDARY':
      case 'API_ERROR':
        if (ageMs <= dayMs) errors24h += 1;
        break;
      case 'SESSION_ACTIVE':
        break;
    }
  }

  let day1Eligible = 0;
  let day1Retained = 0;
  let day7Eligible = 0;
  let day7Retained = 0;
  const todayBucket = Math.floor(nowMs / dayMs);

  for (const [userHash, firstDay] of userFirstDay.entries()) {
    const days = userDays.get(userHash)!;
    if (todayBucket - firstDay >= 1) {
      day1Eligible += 1;
      if (days.has(firstDay + 1)) day1Retained += 1;
    }
    if (todayBucket - firstDay >= 7) {
      day7Eligible += 1;
      if (days.has(firstDay + 7)) day7Retained += 1;
    }
  }

  const onboardingDenom = Math.max(onboardingStartUsers.size, onboardingDoneUsers.size);
  const onboardingCompletionRatePct =
    onboardingDenom > 0
      ? Math.round((onboardingDoneUsers.size / onboardingDenom) * 1000) / 10
      : null;

  const notificationEngagementRatePct =
    notificationOptInUsers.size > 0
      ? Math.min(100, Math.round((notificationOpens7d / notificationOptInUsers.size) * 1000) / 10)
      : null;

  return {
    totalEvents: events.length,
    activeUsers24h: active24h.size,
    activeUsers7d: active7d.size,
    onboardingStarted: onboardingStartUsers.size,
    onboardingCompleted: onboardingDoneUsers.size,
    onboardingCompletionRatePct,
    researchViews7d,
    opportunityOpens7d,
    notificationOptIns: notificationOptInUsers.size,
    notificationOpens7d,
    notificationEngagementRatePct,
    errors24h,
    retentionDay1Pct:
      day1Eligible > 0 ? Math.round((day1Retained / day1Eligible) * 1000) / 10 : null,
    retentionDay7Pct:
      day7Eligible > 0 ? Math.round((day7Retained / day7Eligible) * 1000) / 10 : null,
    cohortCount: userFirstDay.size,
  };
}

export function computeConfigManifestChecksum(payload: {
  environmentFlags: EnvironmentFeatureFlags;
  emergencyControls: BetaEmergencyControls;
  usageQuotas: UsageQuotaConfig;
}): string {
  const canonical = JSON.stringify({
    environmentFlags: payload.environmentFlags,
    emergencyControls: payload.emergencyControls,
    usageQuotas: payload.usageQuotas,
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}
