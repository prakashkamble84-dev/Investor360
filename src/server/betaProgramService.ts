import crypto from 'node:crypto';
import type {
  AppLogLevel,
  AutomatedHealthCheckResult,
  BetaAccessRequestRecord,
  BetaAnalyticsEventRecord,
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
  HealthCheckItem,
  PublicBetaStatusResponse,
  QuotaServiceName,
  StructuredAppLogEntry,
  UsageQuotaConfig,
  UsageServiceSnapshot,
} from '../types/betaProgram.ts';
import type { OpportunityCategory } from '../types/opportunityDesk.ts';
import {
  anonymizeUserId,
  BETA_ENVIRONMENTS,
  computeConfigManifestChecksum,
  computePrivacyAnalyticsSummary,
  constantTimeHashMatch,
  createDefaultEmergencyControls,
  DEFAULT_USAGE_QUOTAS,
  evaluateEmergencyBlock,
  evaluateInviteEligibility,
  evaluateUsageQuota,
  generateSecureInviteCode,
  getDefaultFeatureFlags,
  hashInviteCode,
  redactSensitiveLogMessage,
  sanitizeFeedbackText,
} from '../utils/betaProgramEngine.ts';
import { OPPORTUNITY_CATEGORIES } from '../utils/opportunityDeskEngine.ts';
import { SlidingWindowRateLimiter, validateEmailAddress } from '../utils/platformRbacEngine.ts';
import { getSafeEnvironmentDiagnostics } from './envConfig.ts';
import { ensureOwnerMigratedProfile } from './platformRbacService.ts';
import type { AuthenticatedPrincipal } from './supabaseAdmin.ts';
import { getWhatsAppAutomationDashboard } from './whatsappAutomationService.ts';

export class BetaProgramError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'BetaProgramError';
    this.status = status;
    this.code = code;
  }
}

interface QuotaBucket {
  dayKey: string;
  monthKey: string;
  dailyCalls: number;
  monthlyEstimatedCostUsd: number;
  blocked24h: number;
  perUserDailyCalls: Map<string, number>;
}

interface BetaStoreState {
  environmentFlags: EnvironmentFeatureFlags;
  emergencyControls: BetaEmergencyControls;
  usageQuotas: UsageQuotaConfig;
  invites: Map<string, BetaInviteRecord>;
  accessRequests: Map<string, BetaAccessRequestRecord>;
  feedback: Map<string, BetaFeedbackRecord>;
  surveys: BetaSatisfactionSurveyRecord[];
  analyticsEvents: BetaAnalyticsEventRecord[];
  onboardingByUser: Map<string, BetaOnboardingState>;
  logs: StructuredAppLogEntry[];
  snapshots: BetaConfigSnapshotRecord[];
  quotaBuckets: Record<QuotaServiceName, QuotaBucket>;
  activeBetaUserIds: Set<string>;
}

const VALID_FEEDBACK_TYPES: ReadonlyArray<FeedbackType> = [
  'BUG',
  'FEATURE_REQUEST',
  'GENERAL_FEEDBACK',
  'UX_IMPROVEMENT',
];
const VALID_SEVERITIES: ReadonlyArray<FeedbackSeverity> = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const VALID_FEEDBACK_STATUSES: ReadonlyArray<FeedbackStatus> = [
  'NEW',
  'TRIAGED',
  'IN_PROGRESS',
  'RESOLVED',
  'WONT_FIX',
];
const VALID_ANALYTICS_EVENTS: ReadonlyArray<BetaAnalyticsEventType> = [
  'ONBOARDING_STARTED',
  'ONBOARDING_COMPLETED',
  'RESEARCH_VIEWED',
  'OPPORTUNITY_OPENED',
  'NOTIFICATION_OPT_IN',
  'NOTIFICATION_OPENED',
  'ERROR_BOUNDARY',
  'API_ERROR',
  'SESSION_ACTIVE',
];

const VALID_OPPORTUNITY_CATEGORIES = new Set<string>(OPPORTUNITY_CATEGORIES.map((c) => c.id));
const PROCESS_STARTED_AT_MS = Date.now();
const MAX_LOGS = 500;
const MAX_ANALYTICS_EVENTS = 2500;
const MAX_SURVEYS = 500;
const MAX_SNAPSHOTS = 30;

export const betaAccessRequestRateLimiter = new SlidingWindowRateLimiter(5, 15 * 60_000);
export const betaInviteVerifyRateLimiter = new SlidingWindowRateLimiter(10, 15 * 60_000);

function currentKeys(nowMs = Date.now()): { dayKey: string; monthKey: string } {
  const iso = new Date(nowMs).toISOString();
  return { dayKey: iso.slice(0, 10), monthKey: iso.slice(0, 7) };
}

function createEmptyBucket(): QuotaBucket {
  const { dayKey, monthKey } = currentKeys();
  return {
    dayKey,
    monthKey,
    dailyCalls: 0,
    monthlyEstimatedCostUsd: 0,
    blocked24h: 0,
    perUserDailyCalls: new Map(),
  };
}

function resolveInitialEnvironment(): DeploymentEnvironment {
  const raw = process.env.INVESTOR360_ENV?.trim().toUpperCase();
  if (raw === 'PRIVATE' || raw === 'BETA' || raw === 'PRODUCTION') return raw;
  return 'BETA';
}

function createInitialBetaState(): BetaStoreState {
  const nowIso = new Date().toISOString();
  return {
    environmentFlags: getDefaultFeatureFlags(resolveInitialEnvironment(), nowIso),
    emergencyControls: createDefaultEmergencyControls(nowIso),
    usageQuotas: {
      ...DEFAULT_USAGE_QUOTAS,
      updatedAt: nowIso,
    },
    invites: new Map(),
    accessRequests: new Map(),
    feedback: new Map(),
    surveys: [],
    analyticsEvents: [],
    onboardingByUser: new Map(),
    logs: [],
    snapshots: [],
    quotaBuckets: {
      GEMINI_API: createEmptyBucket(),
      MARKET_DATA: createEmptyBucket(),
      WHATSAPP: createEmptyBucket(),
    },
    activeBetaUserIds: new Set(),
  };
}

const betaState: BetaStoreState = createInitialBetaState();

export function resetBetaProgramStoreForTesting(env: DeploymentEnvironment = 'BETA'): void {
  const fresh = createInitialBetaState();
  fresh.environmentFlags = getDefaultFeatureFlags(env);
  betaState.environmentFlags = fresh.environmentFlags;
  betaState.emergencyControls = fresh.emergencyControls;
  betaState.usageQuotas = fresh.usageQuotas;
  betaState.invites = fresh.invites;
  betaState.accessRequests = fresh.accessRequests;
  betaState.feedback = fresh.feedback;
  betaState.surveys = fresh.surveys;
  betaState.analyticsEvents = fresh.analyticsEvents;
  betaState.onboardingByUser = fresh.onboardingByUser;
  betaState.logs = fresh.logs;
  betaState.snapshots = fresh.snapshots;
  betaState.quotaBuckets = fresh.quotaBuckets;
  betaState.activeBetaUserIds = fresh.activeBetaUserIds;
  betaAccessRequestRateLimiter.reset();
  betaInviteVerifyRateLimiter.reset();
}

function requireBetaAdmin(principal: AuthenticatedPrincipal | null | undefined, ip?: string) {
  const profile = ensureOwnerMigratedProfile(principal, ip);
  if (profile.role !== 'SUPER_ADMIN') {
    recordAppLog({
      level: 'WARN',
      source: 'beta-rbac',
      message: `Denied beta admin action for role ${profile.role}`,
      statusCode: 403,
    });
    throw new BetaProgramError(
      403,
      'ADMIN_ROLE_REQUIRED',
      'Only Super Admin accounts can manage controlled beta controls.',
    );
  }
  return profile;
}

export function recordAppLog(input: {
  level: AppLogLevel;
  source: string;
  message: string;
  correlationId?: string | null;
  statusCode?: number | null;
}): StructuredAppLogEntry {
  const entry: StructuredAppLogEntry = {
    id: crypto.randomUUID(),
    level: input.level,
    source: sanitizeFeedbackText(input.source, 64) || 'server',
    correlationId: input.correlationId ?? null,
    message: redactSensitiveLogMessage(input.message),
    statusCode: input.statusCode ?? null,
    recordedAt: new Date().toISOString(),
  };
  betaState.logs.unshift(entry);
  if (betaState.logs.length > MAX_LOGS) {
    betaState.logs.length = MAX_LOGS;
  }
  return entry;
}

function rollBucketIfNeeded(service: QuotaServiceName): QuotaBucket {
  const bucket = betaState.quotaBuckets[service];
  const { dayKey, monthKey } = currentKeys();
  if (bucket.dayKey !== dayKey) {
    bucket.dayKey = dayKey;
    bucket.dailyCalls = 0;
    bucket.blocked24h = 0;
    bucket.perUserDailyCalls.clear();
  }
  if (bucket.monthKey !== monthKey) {
    bucket.monthKey = monthKey;
    bucket.monthlyEstimatedCostUsd = 0;
  }
  return bucket;
}

export function consumeServiceQuota(params: {
  service: QuotaServiceName;
  userId?: string;
  estimatedCostUsd?: number;
}): { allowed: boolean; code: string; reason: string; warningTriggered: boolean } {
  const bucket = rollBucketIfNeeded(params.service);
  const quotas = betaState.usageQuotas;
  const userHash = params.userId ? anonymizeUserId(params.userId) : undefined;
  const perUserUsed = userHash ? bucket.perUserDailyCalls.get(userHash) ?? 0 : undefined;

  const limits =
    params.service === 'GEMINI_API'
      ? {
          dailyLimit: quotas.geminiDailyCallsLimit,
          monthlyBudget: quotas.geminiMonthlyBudgetUsd,
          perUserLimit: quotas.perUserDailyGeminiCallsLimit,
        }
      : params.service === 'MARKET_DATA'
        ? {
            dailyLimit: quotas.marketDataDailyCallsLimit,
            monthlyBudget: quotas.marketDataMonthlyBudgetUsd,
            perUserLimit: undefined,
          }
        : {
            dailyLimit: quotas.whatsappDailyMessagesLimit,
            monthlyBudget: quotas.whatsappMonthlyBudgetUsd,
            perUserLimit: undefined,
          };

  const check = evaluateUsageQuota({
    service: params.service,
    dailyCallsUsed: bucket.dailyCalls,
    dailyCallsLimit: limits.dailyLimit,
    monthlyEstimatedCostUsd: bucket.monthlyEstimatedCostUsd,
    monthlyBudgetUsd: limits.monthlyBudget,
    perUserDailyCallsUsed: perUserUsed,
    perUserDailyCallsLimit: limits.perUserLimit,
  });

  if (!check.allowed) {
    bucket.blocked24h += 1;
    recordAppLog({
      level: 'WARN',
      source: `quota:${params.service}`,
      message: check.reason,
      statusCode: 429,
    });
    return {
      allowed: false,
      code: check.code,
      reason: check.reason,
      warningTriggered: true,
    };
  }

  bucket.dailyCalls += 1;
  bucket.monthlyEstimatedCostUsd =
    Math.round((bucket.monthlyEstimatedCostUsd + Math.max(0, params.estimatedCostUsd ?? 0)) * 10000) /
    10000;
  if (userHash) {
    bucket.perUserDailyCalls.set(userHash, (perUserUsed ?? 0) + 1);
  }
  return {
    allowed: true,
    code: 'OK',
    reason: check.reason,
    warningTriggered: check.warningTriggered,
  };
}

function getUsageSnapshots(): UsageServiceSnapshot[] {
  const services: QuotaServiceName[] = ['GEMINI_API', 'MARKET_DATA', 'WHATSAPP'];
  const q = betaState.usageQuotas;
  return services.map((service) => {
    const bucket = rollBucketIfNeeded(service);
    const dailyLimit =
      service === 'GEMINI_API'
        ? q.geminiDailyCallsLimit
        : service === 'MARKET_DATA'
          ? q.marketDataDailyCallsLimit
          : q.whatsappDailyMessagesLimit;
    const monthlyBudget =
      service === 'GEMINI_API'
        ? q.geminiMonthlyBudgetUsd
        : service === 'MARKET_DATA'
          ? q.marketDataMonthlyBudgetUsd
          : q.whatsappMonthlyBudgetUsd;
    const check = evaluateUsageQuota({
      service,
      dailyCallsUsed: bucket.dailyCalls,
      dailyCallsLimit: dailyLimit,
      monthlyEstimatedCostUsd: bucket.monthlyEstimatedCostUsd,
      monthlyBudgetUsd: monthlyBudget,
    });
    return {
      service,
      dailyCallsUsed: bucket.dailyCalls,
      dailyCallsLimit: dailyLimit,
      dailyUtilizationPct: check.dailyUtilizationPct,
      monthlyEstimatedCostUsd: Math.round(bucket.monthlyEstimatedCostUsd * 100) / 100,
      monthlyBudgetUsd: monthlyBudget,
      monthlyUtilizationPct: check.monthlyUtilizationPct,
      blockedCount24h: bucket.blocked24h,
      warningTriggered: check.warningTriggered,
      limitExceeded: !check.allowed,
    };
  });
}

export function getPublicBetaStatus(): PublicBetaStatusResponse {
  const activeCount = getActiveBetaUsersCount();
  return {
    environment: betaState.environmentFlags.environment,
    inviteOnly: true,
    publicRegistrationEnabled: false,
    inviteOnlyRegistrationEnabled: betaState.environmentFlags.inviteOnlyRegistrationEnabled,
    registrationSuspended: betaState.emergencyControls.registrationSuspended,
    globalMaintenanceMode: betaState.emergencyControls.globalMaintenanceMode,
    maintenanceMessage: betaState.emergencyControls.maintenanceMessage,
    opportunityDeskPrimary: betaState.environmentFlags.opportunityDeskPrimary,
    simplifiedOnboardingEnabled: betaState.environmentFlags.simplifiedOnboardingEnabled,
    feedbackWidgetEnabled: betaState.environmentFlags.feedbackWidgetEnabled,
    regulatedRecommendationsEnabled: false,
    personalisedAdviceEnabled: false,
    paidServicesEnabled: false,
    spotsRemaining: Math.max(0, betaState.usageQuotas.maxBetaUsers - activeCount),
    maxBetaUsers: betaState.usageQuotas.maxBetaUsers,
    checkedAt: new Date().toISOString(),
  };
}

export function getEmergencyControlStatus() {
  return { ...betaState.emergencyControls };
}

export function isStrategySuspended(category: OpportunityCategory): boolean {
  return evaluateEmergencyBlock(betaState.emergencyControls, { kind: 'STRATEGY', category }).blocked;
}

export function isWhatsAppSuspendedByEmergencyControl(): boolean {
  return evaluateEmergencyBlock(betaState.emergencyControls, { kind: 'WHATSAPP' }).blocked;
}

export function isResearchPublicationSuspended(): boolean {
  return evaluateEmergencyBlock(betaState.emergencyControls, { kind: 'RESEARCH_PUBLICATION' }).blocked;
}

function getActiveBetaUsersCount(): number {
  const approvedRequests = [...betaState.accessRequests.values()].filter(
    (r) => r.status === 'APPROVED',
  ).length;
  return Math.max(betaState.activeBetaUserIds.size, 0) + approvedRequests;
}

export function registerActiveBetaUser(principal: AuthenticatedPrincipal | null | undefined): void {
  if (principal?.id) {
    betaState.activeBetaUserIds.add(principal.id);
  }
}

export function findInviteByRawCode(rawCode: string): BetaInviteRecord | null {
  if (!rawCode.trim()) return null;
  const candidateHash = hashInviteCode(rawCode);
  for (const invite of betaState.invites.values()) {
    if (constantTimeHashMatch(invite.codeHash, candidateHash)) {
      return invite;
    }
  }
  return null;
}

export function verifyInviteCodePublic(params: {
  inviteCode: string;
  email: string;
  ip?: string;
}): { valid: boolean; code: string; reason: string } {
  const rate = betaInviteVerifyRateLimiter.check(params.ip || 'unknown');
  if (!rate.allowed) {
    throw new BetaProgramError(
      429,
      'RATE_LIMITED',
      `Too many invite verification attempts. Retry in ${rate.retryAfterSeconds}s.`,
    );
  }
  const invite = findInviteByRawCode(params.inviteCode);
  const check = evaluateInviteEligibility({
    invite,
    applicantEmail: params.email,
    activeBetaUsersCount: getActiveBetaUsersCount(),
    maxBetaUsers: betaState.usageQuotas.maxBetaUsers,
    registrationSuspended: betaState.emergencyControls.registrationSuspended,
    inviteOnlyRegistrationEnabled: betaState.environmentFlags.inviteOnlyRegistrationEnabled,
  });
  return { valid: check.allowed, code: check.code, reason: check.reason };
}

export function submitBetaAccessRequest(params: {
  email: string;
  displayName?: string;
  investorNote?: string;
  inviteCode?: string;
  ip?: string;
}): BetaAccessRequestRecord {
  const rate = betaAccessRequestRateLimiter.check(params.ip || 'unknown');
  if (!rate.allowed) {
    throw new BetaProgramError(
      429,
      'RATE_LIMITED',
      `Too many beta access requests. Retry in ${rate.retryAfterSeconds}s.`,
    );
  }

  const emergency = evaluateEmergencyBlock(betaState.emergencyControls, { kind: 'REGISTRATION' });
  if (emergency.blocked) {
    throw new BetaProgramError(
      503,
      'REGISTRATION_SUSPENDED',
      emergency.reason || 'Registration is suspended.',
    );
  }
  if (!betaState.environmentFlags.inviteOnlyRegistrationEnabled) {
    throw new BetaProgramError(
      403,
      'INVITE_ONLY_CLOSED',
      'Invite-only beta intake is currently closed in this environment.',
    );
  }

  const normalizedEmail = params.email.trim().toLowerCase();
  if (!validateEmailAddress(normalizedEmail)) {
    throw new BetaProgramError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
  }

  for (const existing of betaState.accessRequests.values()) {
    if (
      existing.email === normalizedEmail &&
      (existing.status === 'PENDING_APPROVAL' || existing.status === 'APPROVED')
    ) {
      throw new BetaProgramError(
        409,
        'REQUEST_ALREADY_EXISTS',
        'An active beta access request already exists for this email.',
      );
    }
  }

  if (getActiveBetaUsersCount() >= betaState.usageQuotas.maxBetaUsers) {
    throw new BetaProgramError(
      403,
      'BETA_CAPACITY_REACHED',
      `Controlled private beta capacity (${betaState.usageQuotas.maxBetaUsers} users) has been reached.`,
    );
  }

  let matchedInvite: BetaInviteRecord | null = null;
  let inviteCodeVerified = false;
  if (params.inviteCode && params.inviteCode.trim()) {
    matchedInvite = findInviteByRawCode(params.inviteCode);
    const check = evaluateInviteEligibility({
      invite: matchedInvite,
      applicantEmail: normalizedEmail,
      activeBetaUsersCount: getActiveBetaUsersCount(),
      maxBetaUsers: betaState.usageQuotas.maxBetaUsers,
      registrationSuspended: betaState.emergencyControls.registrationSuspended,
      inviteOnlyRegistrationEnabled: betaState.environmentFlags.inviteOnlyRegistrationEnabled,
    });
    if (!check.allowed) {
      throw new BetaProgramError(400, check.code, check.reason);
    }
    inviteCodeVerified = true;
  }

  const record: BetaAccessRequestRecord = {
    id: crypto.randomUUID(),
    email: normalizedEmail,
    displayName: sanitizeFeedbackText(params.displayName ?? '', 80) || normalizedEmail.split('@')[0]!,
    investorNote: sanitizeFeedbackText(params.investorNote ?? '', 500),
    inviteCodeVerified,
    matchedInviteId: matchedInvite?.id ?? null,
    status: 'PENDING_APPROVAL',
    reviewedByUserId: null,
    reviewNote: null,
    requestedAt: new Date().toISOString(),
    reviewedAt: null,
  };
  betaState.accessRequests.set(record.id, record);
  recordAppLog({
    level: 'INFO',
    source: 'beta-access',
    message: `New invite-only access request submitted (inviteVerified=${inviteCodeVerified})`,
  });
  return { ...record };
}

export function createBetaInvite(
  principal: AuthenticatedPrincipal | null | undefined,
  params: {
    emailRestriction?: string | null;
    note?: string;
    expiresInDays?: number;
  },
  ip?: string,
): { invite: Omit<BetaInviteRecord, 'codeHash'>; rawCode: string } {
  const admin = requireBetaAdmin(principal, ip);
  const emailRestriction = params.emailRestriction?.trim().toLowerCase() || null;
  if (emailRestriction && !validateEmailAddress(emailRestriction)) {
    throw new BetaProgramError(400, 'INVALID_EMAIL', 'Restricted email address is invalid.');
  }
  const expiresDays = Math.min(90, Math.max(1, Math.round(params.expiresInDays ?? 14)));
  const nowMs = Date.now();
  const { rawCode, codeHash, codeHint } = generateSecureInviteCode();

  const record: BetaInviteRecord = {
    id: crypto.randomUUID(),
    codeHint,
    codeHash,
    emailRestriction,
    note: sanitizeFeedbackText(params.note ?? '', 200),
    status: 'ACTIVE',
    createdByUserId: admin.id,
    redeemedByEmail: null,
    redeemedAt: null,
    expiresAt: new Date(nowMs + expiresDays * 24 * 60 * 60_000).toISOString(),
    createdAt: new Date(nowMs).toISOString(),
  };
  betaState.invites.set(record.id, record);
  recordAppLog({
    level: 'INFO',
    source: 'beta-invites',
    message: `Issued single-use beta invite ${record.codeHint} (expires in ${expiresDays}d)`,
  });
  const { codeHash: _omitted, ...publicInvite } = record;
  return { invite: publicInvite, rawCode };
}

export function revokeBetaInvite(
  principal: AuthenticatedPrincipal | null | undefined,
  inviteId: string,
  ip?: string,
): Omit<BetaInviteRecord, 'codeHash'> {
  requireBetaAdmin(principal, ip);
  const record = betaState.invites.get(inviteId);
  if (!record) {
    throw new BetaProgramError(404, 'INVITE_NOT_FOUND', 'Beta invite not found.');
  }
  if (record.status === 'REDEEMED') {
    throw new BetaProgramError(409, 'ALREADY_REDEEMED', 'Cannot revoke an already redeemed invite.');
  }
  record.status = 'REVOKED';
  recordAppLog({
    level: 'INFO',
    source: 'beta-invites',
    message: `Revoked beta invite ${record.codeHint}`,
  });
  const { codeHash: _omitted, ...publicInvite } = record;
  return publicInvite;
}

export function decideBetaAccessRequest(
  principal: AuthenticatedPrincipal | null | undefined,
  requestId: string,
  params: { decision: 'APPROVE' | 'REJECT' | 'REVOKE'; reviewNote?: string },
  ip?: string,
): BetaAccessRequestRecord {
  const admin = requireBetaAdmin(principal, ip);
  const reqRecord = betaState.accessRequests.get(requestId);
  if (!reqRecord) {
    throw new BetaProgramError(404, 'REQUEST_NOT_FOUND', 'Beta access request not found.');
  }

  const nowIso = new Date().toISOString();
  if (params.decision === 'APPROVE') {
    if (reqRecord.status === 'APPROVED') {
      return { ...reqRecord };
    }
    if (getActiveBetaUsersCount() >= betaState.usageQuotas.maxBetaUsers) {
      throw new BetaProgramError(
        409,
        'BETA_CAPACITY_REACHED',
        `Cannot approve request: beta capacity (${betaState.usageQuotas.maxBetaUsers}) is full.`,
      );
    }
    if (reqRecord.matchedInviteId) {
      const invite = betaState.invites.get(reqRecord.matchedInviteId);
      if (!invite || invite.status !== 'ACTIVE') {
        throw new BetaProgramError(
          409,
          'INVITE_NO_LONGER_AVAILABLE',
          'Matched invite code was already redeemed, expired, or revoked.',
        );
      }
      invite.status = 'REDEEMED';
      invite.redeemedByEmail = reqRecord.email;
      invite.redeemedAt = nowIso;
    }
    reqRecord.status = 'APPROVED';
  } else if (params.decision === 'REJECT') {
    reqRecord.status = 'REJECTED';
  } else {
    reqRecord.status = 'REVOKED';
  }

  reqRecord.reviewedByUserId = admin.id;
  reqRecord.reviewNote = sanitizeFeedbackText(params.reviewNote ?? '', 300) || null;
  reqRecord.reviewedAt = nowIso;

  recordAppLog({
    level: 'INFO',
    source: 'beta-access',
    message: `Beta access request ${requestId.slice(0, 8)} marked ${reqRecord.status}`,
  });
  return { ...reqRecord };
}

export function updateEnvironmentFlags(
  principal: AuthenticatedPrincipal | null | undefined,
  patch: Partial<{
    environment: DeploymentEnvironment;
    inviteOnlyRegistrationEnabled: boolean;
    publicRegistrationEnabled: boolean;
    opportunityDeskPrimary: boolean;
    simplifiedOnboardingEnabled: boolean;
    feedbackWidgetEnabled: boolean;
    privacyAnalyticsEnabled: boolean;
    aiAssistantEnabled: boolean;
    marketDataAutoSyncEnabled: boolean;
    whatsappSandboxOnly: boolean;
    regulatedRecommendationsEnabled: boolean;
    personalisedAdviceEnabled: boolean;
    paidServicesEnabled: boolean;
  }>,
  ip?: string,
): EnvironmentFeatureFlags {
  const admin = requireBetaAdmin(principal, ip);

  // HARD REGULATORY & LAUNCH SAFETY LOCKS
  if (patch.publicRegistrationEnabled === true) {
    throw new BetaProgramError(
      403,
      'PUBLIC_REGISTRATION_LOCKED',
      'Public registration is disabled during private beta and cannot be enabled without explicit launch approval.',
    );
  }
  if (patch.regulatedRecommendationsEnabled === true || patch.personalisedAdviceEnabled === true) {
    throw new BetaProgramError(
      403,
      'LEGAL_APPROVAL_REQUIRED',
      'Regulated recommendations and personalised investment advice remain locked OFF until independent legal/SEBI review.',
    );
  }
  if (patch.paidServicesEnabled === true) {
    throw new BetaProgramError(
      403,
      'PAID_SERVICES_LOCKED',
      'Paid services cannot be activated during controlled private beta without explicit approval.',
    );
  }

  const nowIso = new Date().toISOString();
  if (patch.environment && BETA_ENVIRONMENTS.includes(patch.environment)) {
    const base = getDefaultFeatureFlags(patch.environment, nowIso);
    betaState.environmentFlags = {
      ...base,
      updatedByUserId: admin.id,
      updatedAt: nowIso,
    };
  }

  const f = betaState.environmentFlags;
  if (typeof patch.inviteOnlyRegistrationEnabled === 'boolean') {
    f.inviteOnlyRegistrationEnabled = patch.inviteOnlyRegistrationEnabled;
  }
  if (typeof patch.opportunityDeskPrimary === 'boolean') {
    f.opportunityDeskPrimary = patch.opportunityDeskPrimary;
  }
  if (typeof patch.simplifiedOnboardingEnabled === 'boolean') {
    f.simplifiedOnboardingEnabled = patch.simplifiedOnboardingEnabled;
  }
  if (typeof patch.feedbackWidgetEnabled === 'boolean') {
    f.feedbackWidgetEnabled = patch.feedbackWidgetEnabled;
  }
  if (typeof patch.privacyAnalyticsEnabled === 'boolean') {
    f.privacyAnalyticsEnabled = patch.privacyAnalyticsEnabled;
  }
  if (typeof patch.aiAssistantEnabled === 'boolean') {
    f.aiAssistantEnabled = patch.aiAssistantEnabled;
  }
  if (typeof patch.marketDataAutoSyncEnabled === 'boolean') {
    f.marketDataAutoSyncEnabled = patch.marketDataAutoSyncEnabled;
  }
  if (typeof patch.whatsappSandboxOnly === 'boolean') {
    f.whatsappSandboxOnly = patch.whatsappSandboxOnly;
  }

  // Always enforce locked flags
  f.publicRegistrationEnabled = false;
  f.regulatedRecommendationsEnabled = false;
  f.personalisedAdviceEnabled = false;
  f.paidServicesEnabled = false;
  f.updatedAt = nowIso;
  f.updatedByUserId = admin.id;

  recordAppLog({
    level: 'INFO',
    source: 'beta-flags',
    message: `Updated environment flags (env=${f.environment}, inviteOnly=${f.inviteOnlyRegistrationEnabled})`,
  });
  return { ...f };
}

export function updateUsageQuotas(
  principal: AuthenticatedPrincipal | null | undefined,
  patch: Partial<UsageQuotaConfig>,
  ip?: string,
): UsageQuotaConfig {
  const admin = requireBetaAdmin(principal, ip);
  const q = betaState.usageQuotas;

  const clampInt = (value: unknown, min: number, max: number, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(max, Math.max(min, Math.round(value)))
      : fallback;
  const clampUsd = (value: unknown, min: number, max: number, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(max, Math.max(min, Math.round(value * 100) / 100))
      : fallback;

  q.maxBetaUsers = clampInt(patch.maxBetaUsers, 1, 500, q.maxBetaUsers);
  q.geminiDailyCallsLimit = clampInt(patch.geminiDailyCallsLimit, 0, 100_000, q.geminiDailyCallsLimit);
  q.perUserDailyGeminiCallsLimit = clampInt(
    patch.perUserDailyGeminiCallsLimit,
    0,
    10_000,
    q.perUserDailyGeminiCallsLimit,
  );
  q.geminiMonthlyBudgetUsd = clampUsd(patch.geminiMonthlyBudgetUsd, 0, 50_000, q.geminiMonthlyBudgetUsd);
  q.marketDataDailyCallsLimit = clampInt(
    patch.marketDataDailyCallsLimit,
    0,
    500_000,
    q.marketDataDailyCallsLimit,
  );
  q.marketDataMonthlyBudgetUsd = clampUsd(
    patch.marketDataMonthlyBudgetUsd,
    0,
    50_000,
    q.marketDataMonthlyBudgetUsd,
  );
  q.whatsappDailyMessagesLimit = clampInt(
    patch.whatsappDailyMessagesLimit,
    0,
    50_000,
    q.whatsappDailyMessagesLimit,
  );
  q.whatsappMonthlyBudgetUsd = clampUsd(
    patch.whatsappMonthlyBudgetUsd,
    0,
    25_000,
    q.whatsappMonthlyBudgetUsd,
  );
  q.updatedAt = new Date().toISOString();
  q.updatedByUserId = admin.id;

  recordAppLog({
    level: 'INFO',
    source: 'beta-quotas',
    message: `Updated quotas (maxUsers=${q.maxBetaUsers}, geminiDaily=${q.geminiDailyCallsLimit}, whatsappDaily=${q.whatsappDailyMessagesLimit})`,
  });
  return { ...q };
}

export function updateEmergencyControls(
  principal: AuthenticatedPrincipal | null | undefined,
  patch: Partial<{
    registrationSuspended: boolean;
    researchPublicationSuspended: boolean;
    whatsappSuspended: boolean;
    suspendedStrategies: string[];
    globalMaintenanceMode: boolean;
    maintenanceMessage: string;
  }>,
  ip?: string,
): BetaEmergencyControls {
  const admin = requireBetaAdmin(principal, ip);
  const c = betaState.emergencyControls;

  if (typeof patch.registrationSuspended === 'boolean') {
    c.registrationSuspended = patch.registrationSuspended;
  }
  if (typeof patch.researchPublicationSuspended === 'boolean') {
    c.researchPublicationSuspended = patch.researchPublicationSuspended;
  }
  if (typeof patch.whatsappSuspended === 'boolean') {
    c.whatsappSuspended = patch.whatsappSuspended;
  }
  if (Array.isArray(patch.suspendedStrategies)) {
    c.suspendedStrategies = patch.suspendedStrategies.filter((s): s is OpportunityCategory =>
      VALID_OPPORTUNITY_CATEGORIES.has(s),
    );
  }
  if (typeof patch.globalMaintenanceMode === 'boolean') {
    c.globalMaintenanceMode = patch.globalMaintenanceMode;
  }
  if (typeof patch.maintenanceMessage === 'string') {
    c.maintenanceMessage = sanitizeFeedbackText(patch.maintenanceMessage, 280) || c.maintenanceMessage;
  }

  c.regulatedRecommendationsLockedOff = true;
  c.personalisedAdviceLockedOff = true;
  c.updatedAt = new Date().toISOString();
  c.updatedByUserId = admin.id;

  recordAppLog({
    level: 'WARN',
    source: 'beta-emergency',
    message: `Emergency controls updated (reg=${c.registrationSuspended}, pub=${c.researchPublicationSuspended}, wa=${c.whatsappSuspended}, maint=${c.globalMaintenanceMode}, pausedStrategies=${c.suspendedStrategies.length})`,
  });
  return { ...c, suspendedStrategies: [...c.suspendedStrategies] };
}

export function submitBetaFeedback(
  principal: AuthenticatedPrincipal | null | undefined,
  payload: {
    type: FeedbackType;
    severity?: FeedbackSeverity;
    moduleId?: string;
    title: string;
    description: string;
    contactOptIn?: boolean;
  },
): BetaFeedbackRecord {
  if (!principal?.id) {
    throw new BetaProgramError(401, 'UNAUTHORIZED', 'Sign in required to submit feedback.');
  }
  if (!betaState.environmentFlags.feedbackWidgetEnabled) {
    throw new BetaProgramError(403, 'FEEDBACK_DISABLED', 'Feedback intake is currently paused.');
  }

  const type = VALID_FEEDBACK_TYPES.includes(payload.type) ? payload.type : 'GENERAL_FEEDBACK';
  const severity =
    payload.severity && VALID_SEVERITIES.includes(payload.severity) ? payload.severity : 'MEDIUM';
  const title = sanitizeFeedbackText(payload.title, 120);
  const description = sanitizeFeedbackText(payload.description, 2000);
  if (title.length < 3 || description.length < 5) {
    throw new BetaProgramError(
      400,
      'INVALID_FEEDBACK',
      'Provide a concise title (min 3 chars) and description (min 5 chars).',
    );
  }

  const nowIso = new Date().toISOString();
  const record: BetaFeedbackRecord = {
    id: crypto.randomUUID(),
    userHash: anonymizeUserId(principal.id),
    contactOptInEmail: payload.contactOptIn && principal.email ? principal.email.toLowerCase() : null,
    type,
    severity,
    moduleId: sanitizeFeedbackText(payload.moduleId ?? 'opportunity-desk', 48) || 'opportunity-desk',
    title,
    description,
    status: 'NEW',
    adminNote: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  betaState.feedback.set(record.id, record);
  return { ...record };
}

export function triageBetaFeedback(
  principal: AuthenticatedPrincipal | null | undefined,
  feedbackId: string,
  payload: { status: FeedbackStatus; adminNote?: string },
  ip?: string,
): BetaFeedbackRecord {
  requireBetaAdmin(principal, ip);
  const record = betaState.feedback.get(feedbackId);
  if (!record) {
    throw new BetaProgramError(404, 'FEEDBACK_NOT_FOUND', 'Feedback record not found.');
  }
  if (!VALID_FEEDBACK_STATUSES.includes(payload.status)) {
    throw new BetaProgramError(400, 'INVALID_STATUS', 'Unsupported feedback status.');
  }
  record.status = payload.status;
  if (payload.adminNote !== undefined) {
    record.adminNote = sanitizeFeedbackText(payload.adminNote, 500) || null;
  }
  record.updatedAt = new Date().toISOString();
  return { ...record };
}

export function submitSatisfactionSurvey(
  principal: AuthenticatedPrincipal | null | undefined,
  payload: {
    csatScore: number;
    npsScore: number;
    easeOfUseScore: number;
    mostValuableModule?: string;
    comment?: string;
  },
): BetaSatisfactionSurveyRecord {
  if (!principal?.id) {
    throw new BetaProgramError(401, 'UNAUTHORIZED', 'Sign in required to submit satisfaction survey.');
  }
  const csat = Number(payload.csatScore);
  const nps = Number(payload.npsScore);
  const ease = Number(payload.easeOfUseScore);
  if (
    !Number.isInteger(csat) || csat < 1 || csat > 5 ||
    !Number.isInteger(nps) || nps < 0 || nps > 10 ||
    !Number.isInteger(ease) || ease < 1 || ease > 5
  ) {
    throw new BetaProgramError(
      400,
      'INVALID_SURVEY_SCORES',
      'CSAT and Ease of Use must be 1–5 integers, and NPS must be a 0–10 integer.',
    );
  }
  const record: BetaSatisfactionSurveyRecord = {
    id: crypto.randomUUID(),
    userHash: anonymizeUserId(principal.id),
    csatScore: csat,
    npsScore: nps,
    easeOfUseScore: ease,
    mostValuableModule: sanitizeFeedbackText(payload.mostValuableModule ?? 'opportunity-desk', 48),
    comment: sanitizeFeedbackText(payload.comment ?? '', 1000),
    createdAt: new Date().toISOString(),
  };
  betaState.surveys.unshift(record);
  if (betaState.surveys.length > MAX_SURVEYS) {
    betaState.surveys.length = MAX_SURVEYS;
  }
  return { ...record };
}

export function recordPrivacyAnalyticsEvent(
  principal: AuthenticatedPrincipal | null | undefined,
  payload: {
    eventType: BetaAnalyticsEventType;
    moduleId?: string;
    metadataSafe?: Record<string, unknown>;
  },
): BetaAnalyticsEventRecord | null {
  if (!principal?.id || !betaState.environmentFlags.privacyAnalyticsEnabled) {
    return null;
  }
  if (!VALID_ANALYTICS_EVENTS.includes(payload.eventType)) {
    throw new BetaProgramError(400, 'INVALID_EVENT_TYPE', 'Unsupported analytics event type.');
  }

  betaState.activeBetaUserIds.add(principal.id);

  // Strip any PII-like keys from client-supplied metadata
  const safeMeta: Record<string, string | number | boolean | null> = {};
  if (payload.metadataSafe && typeof payload.metadataSafe === 'object') {
    for (const [k, v] of Object.entries(payload.metadataSafe).slice(0, 8)) {
      const lower = k.toLowerCase();
      if (lower.includes('email') || lower.includes('phone') || lower.includes('token') || lower.includes('ip')) {
        continue;
      }
      if (typeof v === 'string') safeMeta[k] = sanitizeFeedbackText(v, 80);
      else if (typeof v === 'number' && Number.isFinite(v)) safeMeta[k] = v;
      else if (typeof v === 'boolean' || v === null) safeMeta[k] = v;
    }
  }

  const record: BetaAnalyticsEventRecord = {
    id: crypto.randomUUID(),
    userHash: anonymizeUserId(principal.id),
    eventType: payload.eventType,
    moduleId: sanitizeFeedbackText(payload.moduleId ?? 'opportunity-desk', 48) || 'opportunity-desk',
    metadataSafe: safeMeta,
    recordedAt: new Date().toISOString(),
  };
  betaState.analyticsEvents.push(record);
  if (betaState.analyticsEvents.length > MAX_ANALYTICS_EVENTS) {
    betaState.analyticsEvents.splice(0, betaState.analyticsEvents.length - MAX_ANALYTICS_EVENTS);
  }
  return record;
}

export function getOnboardingState(
  principal: AuthenticatedPrincipal | null | undefined,
): BetaOnboardingState {
  if (!principal?.id) {
    return {
      completed: false,
      horizonPreference: null,
      riskTolerance: null,
      complianceAcknowledged: false,
      completedAt: null,
    };
  }
  return (
    betaState.onboardingByUser.get(principal.id) ?? {
      completed: false,
      horizonPreference: null,
      riskTolerance: null,
      complianceAcknowledged: false,
      completedAt: null,
    }
  );
}

export function completeSimplifiedOnboarding(
  principal: AuthenticatedPrincipal | null | undefined,
  payload: {
    horizonPreference: BetaOnboardingState['horizonPreference'];
    riskTolerance: BetaOnboardingState['riskTolerance'];
    complianceAcknowledged: boolean;
  },
): BetaOnboardingState {
  if (!principal?.id) {
    throw new BetaProgramError(401, 'UNAUTHORIZED', 'Sign in required.');
  }
  if (!payload.complianceAcknowledged) {
    throw new BetaProgramError(
      400,
      'COMPLIANCE_ACK_REQUIRED',
      'Acknowledge that INVESTOR360 provides general research only (not personalised investment advice).',
    );
  }
  const state: BetaOnboardingState = {
    completed: true,
    horizonPreference: payload.horizonPreference ?? 'LONG_TERM',
    riskTolerance: payload.riskTolerance ?? 'MODERATE',
    complianceAcknowledged: true,
    completedAt: new Date().toISOString(),
  };
  betaState.onboardingByUser.set(principal.id, state);
  betaState.activeBetaUserIds.add(principal.id);
  recordPrivacyAnalyticsEvent(principal, {
    eventType: 'ONBOARDING_COMPLETED',
    moduleId: 'opportunity-desk',
    metadataSafe: {
      horizon: state.horizonPreference,
      risk: state.riskTolerance,
    },
  });
  return state;
}

export function runAutomatedHealthChecks(): AutomatedHealthCheckResult {
  const startMs = Date.now();
  const diagnostics = getSafeEnvironmentDiagnostics();
  const memoryRssMb = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10;
  const errors24h = betaState.logs.filter(
    (l) =>
      (l.level === 'ERROR' || l.level === 'CRITICAL') &&
      Date.now() - Date.parse(l.recordedAt) <= 24 * 60 * 60_000,
  ).length;
  const quotaSnapshots = getUsageSnapshots();
  const anyQuotaExceeded = quotaSnapshots.some((q) => q.limitExceeded);
  const anyQuotaWarn = quotaSnapshots.some((q) => q.warningTriggered);

  const checks: HealthCheckItem[] = [
    {
      name: 'Supabase Auth & Service Role',
      status: diagnostics.supabaseServer && diagnostics.supabaseUrlValid ? 'PASS' : 'WARN',
      detail: diagnostics.supabaseServer
        ? 'Configured with valid HTTPS URL.'
        : diagnostics.supabaseKeyError || 'Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.',
      latencyMs: null,
    },
    {
      name: 'Session Secret Hygiene',
      status: diagnostics.sessionSecretConfigured ? 'PASS' : 'FAIL',
      detail: diagnostics.sessionSecretConfigured
        ? 'Strong SESSION_SECRET loaded.'
        : diagnostics.sessionSecretError || 'SESSION_SECRET not configured.',
      latencyMs: null,
    },
    {
      name: 'Gemini AI Server Proxy',
      status: diagnostics.geminiServerProxy ? 'PASS' : 'WARN',
      detail: diagnostics.geminiServerProxy
        ? 'Key configured server-side (zero client exposure).'
        : diagnostics.geminiMisconfiguredReason || 'Optional: GEMINI_API_KEY not set.',
      latencyMs: null,
    },
    {
      name: 'Authorised NSE/BSE Feed',
      status: diagnostics.nseBseFeedConfigured ? 'PASS' : 'WARN',
      detail: diagnostics.nseBseFeedConfigured
        ? 'Feed URL configured.'
        : 'Not connected — beta operates on verified stored/demo snapshots only.',
      latencyMs: null,
    },
    {
      name: 'WhatsApp Cloud API Gate',
      status: betaState.emergencyControls.whatsappSuspended
        ? 'PASS'
        : diagnostics.whatsappConfigured
          ? 'PASS'
          : 'WARN',
      detail: betaState.emergencyControls.whatsappSuspended
        ? 'Safely suspended by emergency control.'
        : diagnostics.whatsappConfigured
          ? 'Credentials configured.'
          : 'WhatsApp credentials missing.',
      latencyMs: null,
    },
    {
      name: 'Regulatory Locks',
      status:
        !betaState.environmentFlags.publicRegistrationEnabled &&
        !betaState.environmentFlags.regulatedRecommendationsEnabled &&
        !betaState.environmentFlags.personalisedAdviceEnabled
          ? 'PASS'
          : 'FAIL',
      detail: 'Public registration, regulated recommendations, and personalised advice locked OFF.',
      latencyMs: null,
    },
    {
      name: 'Application Error Rate (24h)',
      status: errors24h >= 20 ? 'FAIL' : errors24h >= 5 ? 'WARN' : 'PASS',
      detail: `${errors24h} error/critical log events in last 24h.`,
      latencyMs: null,
    },
    {
      name: 'Usage Quota Headroom',
      status: anyQuotaExceeded ? 'FAIL' : anyQuotaWarn ? 'WARN' : 'PASS',
      detail: anyQuotaExceeded
        ? 'One or more service quotas reached 100%.'
        : anyQuotaWarn
          ? 'One or more service quotas above 80% utilization.'
          : 'All service quotas within safe limits.',
      latencyMs: null,
    },
    {
      name: 'Node Process Memory',
      status: memoryRssMb > 1024 ? 'WARN' : 'PASS',
      detail: `RSS memory usage: ${memoryRssMb} MB.`,
      latencyMs: Date.now() - startMs,
    },
  ];

  const hasFail = checks.some((c) => c.status === 'FAIL');
  const hasWarn = checks.some((c) => c.status === 'WARN');

  return {
    overallStatus: hasFail ? 'CRITICAL' : hasWarn ? 'DEGRADED' : 'HEALTHY',
    checkedAt: new Date().toISOString(),
    uptimeSeconds: Math.floor((Date.now() - PROCESS_STARTED_AT_MS) / 1000),
    memoryRssMb,
    checks,
  };
}

export function createConfigSnapshot(
  principal: AuthenticatedPrincipal | null | undefined,
  label: string,
  ip?: string,
): BetaConfigSnapshotRecord {
  const admin = requireBetaAdmin(principal, ip);
  const envCopy = { ...betaState.environmentFlags };
  const emgCopy = {
    ...betaState.emergencyControls,
    suspendedStrategies: [...betaState.emergencyControls.suspendedStrategies],
  };
  const quotaCopy = { ...betaState.usageQuotas };

  const snapshot: BetaConfigSnapshotRecord = {
    id: crypto.randomUUID(),
    label: sanitizeFeedbackText(label, 80) || `Snapshot ${new Date().toISOString().slice(0, 16)}`,
    createdByUserId: admin.id,
    manifestChecksum: computeConfigManifestChecksum({
      environmentFlags: envCopy,
      emergencyControls: emgCopy,
      usageQuotas: quotaCopy,
    }),
    environmentFlags: envCopy,
    emergencyControls: emgCopy,
    usageQuotas: quotaCopy,
    createdAt: new Date().toISOString(),
  };
  betaState.snapshots.unshift(snapshot);
  if (betaState.snapshots.length > MAX_SNAPSHOTS) {
    betaState.snapshots.length = MAX_SNAPSHOTS;
  }
  recordAppLog({
    level: 'INFO',
    source: 'beta-backup',
    message: `Created configuration snapshot "${snapshot.label}" (${snapshot.manifestChecksum.slice(0, 12)})`,
  });
  return snapshot;
}

export function rollbackToConfigSnapshot(
  principal: AuthenticatedPrincipal | null | undefined,
  snapshotId: string,
  ip?: string,
): BetaConfigSnapshotRecord {
  const admin = requireBetaAdmin(principal, ip);
  const snapshot = betaState.snapshots.find((s) => s.id === snapshotId);
  if (!snapshot) {
    throw new BetaProgramError(404, 'SNAPSHOT_NOT_FOUND', 'Configuration snapshot not found.');
  }

  const verifiedChecksum = computeConfigManifestChecksum({
    environmentFlags: snapshot.environmentFlags,
    emergencyControls: snapshot.emergencyControls,
    usageQuotas: snapshot.usageQuotas,
  });
  if (verifiedChecksum !== snapshot.manifestChecksum) {
    throw new BetaProgramError(
      409,
      'CHECKSUM_MISMATCH',
      'Snapshot integrity verification failed; rollback aborted.',
    );
  }

  const nowIso = new Date().toISOString();
  betaState.environmentFlags = {
    ...snapshot.environmentFlags,
    publicRegistrationEnabled: false,
    regulatedRecommendationsEnabled: false,
    personalisedAdviceEnabled: false,
    paidServicesEnabled: false,
    updatedAt: nowIso,
    updatedByUserId: admin.id,
  };
  betaState.emergencyControls = {
    ...snapshot.emergencyControls,
    suspendedStrategies: [...snapshot.emergencyControls.suspendedStrategies],
    regulatedRecommendationsLockedOff: true,
    personalisedAdviceLockedOff: true,
    updatedAt: nowIso,
    updatedByUserId: admin.id,
  };
  betaState.usageQuotas = {
    ...snapshot.usageQuotas,
    updatedAt: nowIso,
    updatedByUserId: admin.id,
  };

  recordAppLog({
    level: 'WARN',
    source: 'beta-rollback',
    message: `Rolled back beta configuration to snapshot "${snapshot.label}"`,
  });
  return snapshot;
}

export function getBetaManagementDashboard(
  principal: AuthenticatedPrincipal | null | undefined,
  ip?: string,
): BetaManagementDashboardResponse {
  requireBetaAdmin(principal, ip);
  const diagnostics = getSafeEnvironmentDiagnostics();
  let waSummary = {
    killSwitchOn: betaState.emergencyControls.whatsappSuspended,
    sandboxMode: betaState.environmentFlags.whatsappSandboxOnly,
    queuedCount: 0,
    deliveredCount: 0,
    failedCount: 0,
    blockedCount: 0,
  };

  try {
    const wa = getWhatsAppAutomationDashboard(principal);
    const jobs = wa.queue ?? [];
    waSummary = {
      killSwitchOn: wa.settings.masterKillSwitch || betaState.emergencyControls.whatsappSuspended,
      sandboxMode: wa.settings.sandboxMode,
      queuedCount: jobs.filter((j) => j.status === 'QUEUED' || j.status === 'RETRYING').length,
      deliveredCount: jobs.filter((j) => j.status === 'SENT' || j.status === 'DELIVERED').length,
      failedCount: jobs.filter((j) => j.status === 'FAILED').length,
      blockedCount: jobs.filter((j) => j.status.startsWith('BLOCKED_')).length,
    };
  } catch {
    // WhatsApp dashboard unavailable; keep conservative defaults
  }

  const surveys = betaState.surveys;
  const avg = (values: number[]) =>
    values.length > 0 ? Math.round((values.reduce((s, n) => s + n, 0) / values.length) * 10) / 10 : null;

  const invites = [...betaState.invites.values()]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map(({ codeHash: _omitted, ...rest }) => rest);

  const accessRequests = [...betaState.accessRequests.values()].sort(
    (a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt),
  );

  const feedbackItems = [...betaState.feedback.values()].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );

  return {
    environmentFlags: { ...betaState.environmentFlags },
    emergencyControls: {
      ...betaState.emergencyControls,
      suspendedStrategies: [...betaState.emergencyControls.suspendedStrategies],
    },
    usageQuotas: { ...betaState.usageQuotas },
    usageSnapshots: getUsageSnapshots(),
    activeBetaUsersCount: getActiveBetaUsersCount(),
    maxBetaUsers: betaState.usageQuotas.maxBetaUsers,
    pendingRequestsCount: accessRequests.filter((r) => r.status === 'PENDING_APPROVAL').length,
    invites,
    accessRequests,
    feedbackItems,
    surveySummary: {
      responseCount: surveys.length,
      avgCsat: avg(surveys.map((s) => s.csatScore)),
      avgNps: avg(surveys.map((s) => s.npsScore)),
      avgEaseOfUse: avg(surveys.map((s) => s.easeOfUseScore)),
      recentResponses: surveys.slice(0, 10),
    },
    analytics: computePrivacyAnalyticsSummary(betaState.analyticsEvents),
    dataFreshnessSummary: {
      latestQuoteTimestamp: null,
      providerConnected: diagnostics.nseBseFeedConfigured,
      staleDomains: diagnostics.nseBseFeedConfigured ? [] : ['LIVE_QUOTES', 'INTRADAY_FEEDS'],
    },
    notificationDeliverySummary: waSummary,
    healthCheck: runAutomatedHealthChecks(),
    recentLogs: betaState.logs.slice(0, 50),
    snapshots: betaState.snapshots.slice(0, 20),
    fetchedAt: new Date().toISOString(),
  };
}
