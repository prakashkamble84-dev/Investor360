import crypto from 'node:crypto';
import type {
  AdminControlCentreDashboardResponse,
  ComplianceDisclosureRecord,
  GrievanceStatus,
  ImmutableAuditLogEntry,
  InvestorGrievanceRecord,
  PlatformGovernanceSettings,
  PlatformRole,
  PlatformUserProfile,
  PrivacyDataRequestRecord,
  ResearchClassification,
  ResearchPublicationRecord,
  ResearchWorkflowStatus,
  UserConsentRecord,
  UserSessionRecord,
} from '../types/platformRbac.ts';
import {
  ALL_PLATFORM_ROLES,
  assertCrossUserAccessAllowed,
  computeAuditEntryHash,
  DEFAULT_COMPLIANCE_DISCLOSURES,
  encodeBase32,
  evaluateAdminMfaRequirement,
  evaluateResearchTransition,
  GENESIS_AUDIT_HASH,
  getPermissionsForRole,
  hasPermission,
  isElevatedStaffRole,
  maskIpAddress,
  SlidingWindowRateLimiter,
  validateAccountDeletionConfirmation,
  validateEmailAddress,
  validatePasswordPolicy,
  verifyAuditChain,
  verifyTotpCode,
} from '../utils/platformRbacEngine.ts';
import { getWhatsAppMetaDiagnostics } from '../utils/whatsappAutomationEngine.ts';
import { getWhatsAppAutomationDashboard } from './whatsappAutomationService.ts';
import {
  createServiceRoleClient,
  isSupabaseAdminConfigured,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

export class PlatformRbacError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'PlatformRbacError';
    this.status = status;
    this.code = code;
  }
}

interface PlatformStoreState {
  governance: PlatformGovernanceSettings;
  users: Map<string, PlatformUserProfile>;
  mfaPendingSecrets: Map<string, string>; // server-only memory, NEVER exposed in GET lists
  mfaActiveSecrets: Map<string, string>; // server-only memory, NEVER exposed in GET lists
  publications: Map<string, ResearchPublicationRecord>;
  disclosures: ComplianceDisclosureRecord[];
  grievances: Map<string, InvestorGrievanceRecord>;
  consents: UserConsentRecord[];
  privacyRequests: PrivacyDataRequestRecord[];
  sessions: Map<string, UserSessionRecord>;
  auditLogs: ImmutableAuditLogEntry[];
  auditSeq: number;
}

const platformState: PlatformStoreState = createInitialPlatformState();

export const registrationRateLimiter = new SlidingWindowRateLimiter(5, 15 * 60_000);
export const recoveryRateLimiter = new SlidingWindowRateLimiter(5, 15 * 60_000);
export const adminMutationRateLimiter = new SlidingWindowRateLimiter(30, 60_000);

function createInitialPlatformState(): PlatformStoreState {
  const nowIso = new Date().toISOString();
  return {
    governance: {
      publicRegistrationEnabled: false, // STRICT SAFE DEFAULT: disabled until launch approval
      personalisedAdviceEnabled: false, // STRICT SAFE DEFAULT: disabled pending regulatory approval
      paidServicesEnabled: false, // STRICT SAFE DEFAULT: disabled until launch approval
      liveAutomatedAlertsEnabled: false, // STRICT SAFE DEFAULT: disabled
      enforceAdminMfa: true,
      emergencyLockdown: false,
      publicationFreeze: false,
      retentionPolicyDays: 2555,
      sebiRaRegistrationNumber: null,
      sebiIaRegistrationNumber: null,
      sebiComplianceStatus: 'PENDING_LEGAL_AND_REGULATORY_APPROVAL',
      legalApprovalReference: null,
      updatedAt: nowIso,
      updatedByUserId: null,
    },
    users: new Map(),
    mfaPendingSecrets: new Map(),
    mfaActiveSecrets: new Map(),
    publications: new Map(),
    disclosures: [...DEFAULT_COMPLIANCE_DISCLOSURES],
    grievances: new Map(),
    consents: [],
    privacyRequests: [],
    sessions: new Map(),
    auditLogs: [],
    auditSeq: 0,
  };
}

export function resetPlatformRbacStoreForTesting(): void {
  const fresh = createInitialPlatformState();
  platformState.governance = fresh.governance;
  platformState.users = fresh.users;
  platformState.mfaPendingSecrets = fresh.mfaPendingSecrets;
  platformState.mfaActiveSecrets = fresh.mfaActiveSecrets;
  platformState.publications = fresh.publications;
  platformState.disclosures = fresh.disclosures;
  platformState.grievances = fresh.grievances;
  platformState.consents = fresh.consents;
  platformState.privacyRequests = fresh.privacyRequests;
  platformState.sessions = fresh.sessions;
  platformState.auditLogs = fresh.auditLogs;
  platformState.auditSeq = 0;
  registrationRateLimiter.reset();
  recoveryRateLimiter.reset();
  adminMutationRateLimiter.reset();
}

function appendAuditLog(params: {
  actorUserId: string | null;
  actorRole: PlatformRole | 'SYSTEM';
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: 'ALLOWED' | 'DENIED' | 'ERROR';
  summary: string;
}): ImmutableAuditLogEntry {
  platformState.auditSeq += 1;
  const seq = platformState.auditSeq;
  const prevHash =
    platformState.auditLogs.length > 0
      ? platformState.auditLogs[0]!.entryHash
      : GENESIS_AUDIT_HASH;
  const recordedAt = new Date().toISOString();
  const entryHash = computeAuditEntryHash(prevHash, {
    seq,
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    outcome: params.outcome,
    summary: params.summary,
    recordedAt,
  });

  const entry: ImmutableAuditLogEntry = {
    id: `aud_${crypto.randomUUID().slice(0, 12)}`,
    seq,
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    outcome: params.outcome,
    summary: params.summary,
    prevHash,
    entryHash,
    recordedAt,
  };
  platformState.auditLogs.unshift(entry);
  if (platformState.auditLogs.length > 500) {
    platformState.auditLogs.length = 500;
  }
  return entry;
}

/**
 * Ensures the verified workspace owner principal is safely represented as SUPER_ADMIN
 * without altering existing workspace_owner_lock records.
 */
export function ensureOwnerMigratedProfile(
  principal: AuthenticatedPrincipal | null | undefined,
  requestIp?: string,
): PlatformUserProfile {
  if (!principal || !principal.id) {
    throw new PlatformRbacError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  let profile = platformState.users.get(principal.id);
  const nowIso = new Date().toISOString();

  if (!profile) {
    const email = principal.email?.trim().toLowerCase() ?? 'owner@investor360.local';
    // First authenticated account from the legacy single-owner lock safely migrates as SUPER_ADMIN
    const isFirstOwner = platformState.users.size === 0;
    const role: PlatformRole = isFirstOwner ? 'SUPER_ADMIN' : 'INVESTOR';
    profile = {
      id: principal.id,
      email,
      displayName: email.split('@')[0] || 'Investor',
      role,
      accountStatus: 'ACTIVE',
      emailVerified: isFirstOwner,
      mfaEnabled: false,
      mfaEnforced: isFirstOwner,
      migratedFromOwnerLock: isFirstOwner,
      dataRetentionDays: platformState.governance.retentionPolicyDays,
      lastLoginAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    platformState.users.set(principal.id, profile);

    if (isFirstOwner) {
      appendAuditLog({
        actorUserId: principal.id,
        actorRole: 'SUPER_ADMIN',
        action: 'OWNER_PERMISSION_MIGRATION',
        resourceType: 'user_profiles',
        resourceId: principal.id,
        outcome: 'ALLOWED',
        summary: 'Existing single workspace owner safely mapped to SUPER_ADMIN role (owner lock preserved).',
      });
    }
  } else {
    profile.lastLoginAt = nowIso;
  }

  // Ensure an active session audit row exists for the current principal
  const hasActiveSession = [...platformState.sessions.values()].some(
    (s) => s.userId === principal.id && !s.revokedAt && Date.parse(s.expiresAt) > Date.now(),
  );
  if (!hasActiveSession) {
    const sid = `sess_${crypto.randomUUID().slice(0, 10)}`;
    platformState.sessions.set(sid, {
      id: sid,
      userId: principal.id,
      deviceLabel: 'Web Research Terminal',
      ipMasked: maskIpAddress(requestIp),
      createdAt: nowIso,
      lastActiveAt: nowIso,
      expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
      revokedAt: null,
      isCurrent: true,
    });
  }

  return profile;
}

export function seedUserProfileForTesting(profile: PlatformUserProfile): void {
  platformState.users.set(profile.id, { ...profile });
}

export function getPublicPlatformStatus(): {
  publicRegistrationEnabled: boolean;
  personalisedAdviceEnabled: boolean;
  paidServicesEnabled: boolean;
  emergencyLockdown: boolean;
  sebiComplianceStatus: PlatformGovernanceSettings['sebiComplianceStatus'];
  sebiComplianceClaimed: false;
} {
  return {
    publicRegistrationEnabled: platformState.governance.publicRegistrationEnabled,
    personalisedAdviceEnabled: platformState.governance.personalisedAdviceEnabled,
    paidServicesEnabled: platformState.governance.paidServicesEnabled,
    emergencyLockdown: platformState.governance.emergencyLockdown,
    sebiComplianceStatus: platformState.governance.sebiComplianceStatus,
    sebiComplianceClaimed: false,
  };
}

export function handlePublicRegistrationRequest(params: {
  email?: string;
  password?: string;
  displayName?: string;
  ip?: string;
}): { ok: false; status: number; code: string; error: string } {
  const limit = registrationRateLimiter.check(params.ip || 'global');
  if (!limit.allowed) {
    appendAuditLog({
      actorUserId: null,
      actorRole: 'SYSTEM',
      action: 'PUBLIC_REGISTRATION_RATE_LIMITED',
      resourceType: 'auth',
      resourceId: null,
      outcome: 'DENIED',
      summary: 'Registration attempt blocked by sliding-window rate limiter.',
    });
    return {
      ok: false,
      status: 429,
      code: 'RATE_LIMITED',
      error: `Too many requests. Try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  if (!platformState.governance.publicRegistrationEnabled) {
    appendAuditLog({
      actorUserId: null,
      actorRole: 'SYSTEM',
      action: 'PUBLIC_REGISTRATION_BLOCKED',
      resourceType: 'auth',
      resourceId: null,
      outcome: 'DENIED',
      summary: 'Public registration rejected because launch approval flag is disabled.',
    });
    return {
      ok: false,
      status: 403,
      code: 'REGISTRATION_DISABLED',
      error: 'Public registration is disabled until launch and regulatory approval.',
    };
  }

  if (!params.email || !validateEmailAddress(params.email)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_EMAIL',
      error: 'Provide a valid email address.',
    };
  }

  const pwdCheck = validatePasswordPolicy(params.password ?? '');
  if (!pwdCheck.valid) {
    return {
      ok: false,
      status: 400,
      code: 'WEAK_PASSWORD',
      error: pwdCheck.errors.join(' '),
    };
  }

  // Even if flag toggled, require real Supabase Auth configuration (never fake user creation)
  if (!isSupabaseAdminConfigured()) {
    return {
      ok: false,
      status: 503,
      code: 'SUPABASE_AUTH_UNCONFIGURED',
      error: 'Supabase Auth server credentials are required for email-verified registration.',
    };
  }

  return {
    ok: false,
    status: 503,
    code: 'LAUNCH_APPROVAL_REQUIRED',
    error: 'Public onboarding requires legal approval and migration 0013 deployment before accepting registrations.',
  };
}

export async function handlePasswordRecoveryRequest(params: {
  email?: string;
  ip?: string;
}): Promise<{ ok: true; status: 'REQUEST_ACCEPTED' | 'UNCONFIGURED'; message: string } | { ok: false; status: number; code: string; error: string }> {
  const limit = recoveryRateLimiter.check(params.ip || 'global');
  if (!limit.allowed) {
    return {
      ok: false,
      status: 429,
      code: 'RATE_LIMITED',
      error: `Too many password recovery attempts. Retry in ${limit.retryAfterSeconds}s.`,
    };
  }
  const email = params.email?.trim().toLowerCase() ?? '';
  if (!validateEmailAddress(email)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_EMAIL',
      error: 'Enter a valid email address.',
    };
  }

  const client = createServiceRoleClient();
  if (!client) {
    appendAuditLog({
      actorUserId: null,
      actorRole: 'SYSTEM',
      action: 'PASSWORD_RECOVERY_UNCONFIGURED',
      resourceType: 'auth',
      resourceId: null,
      outcome: 'ERROR',
      summary: 'Password recovery attempted while Supabase Auth server credentials are unconfigured.',
    });
    return {
      ok: true,
      status: 'UNCONFIGURED',
      message: 'Supabase Auth email delivery is not configured in this environment. No recovery email was sent.',
    };
  }

  try {
    const redirectTo = process.env.APP_URL?.trim() ? `${process.env.APP_URL.trim().replace(/\/$/, '')}/` : undefined;
    await client.auth.resetPasswordForEmail(email, redirectTo ? { redirectTo } : undefined);
    // Always non-enumerating response
    appendAuditLog({
      actorUserId: null,
      actorRole: 'SYSTEM',
      action: 'PASSWORD_RECOVERY_REQUESTED',
      resourceType: 'auth',
      resourceId: null,
      outcome: 'ALLOWED',
      summary: 'Password recovery email flow invoked via Supabase Auth (non-enumerating response).',
    });
    return {
      ok: true,
      status: 'REQUEST_ACCEPTED',
      message: 'If an authorized account exists for this email, a password recovery link has been dispatched.',
    };
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'AUTH_PROVIDER_ERROR',
      error: 'Unable to dispatch recovery link via Supabase Auth.',
    };
  }
}

export function getAdminControlCentreDashboard(
  principal: AuthenticatedPrincipal | null | undefined,
  requestIp?: string,
): AdminControlCentreDashboardResponse {
  const actor = ensureOwnerMigratedProfile(principal, requestIp);
  const isStaff = isElevatedStaffRole(actor.role);
  const canSeeAudit = hasPermission(actor.role, 'audit:read');
  const canManageUsers =
    actor.role === 'SUPER_ADMIN' || actor.role === 'COMPLIANCE_REVIEWER';

  const allPublications = [...platformState.publications.values()];
  const visiblePublications = isStaff
    ? allPublications
    : allPublications.filter((p) => p.status === 'PUBLISHED' || p.status === 'WITHDRAWN');

  const visibleGrievances = canManageUsers
    ? [...platformState.grievances.values()]
    : [...platformState.grievances.values()].filter((g) => g.userId === actor.id);

  const mfaStatus = evaluateAdminMfaRequirement(
    actor.role,
    actor.mfaEnabled,
    platformState.governance.enforceAdminMfa,
  );
  const metaDiag = getWhatsAppMetaDiagnostics();

  const auditLogs = canSeeAudit ? [...platformState.auditLogs].slice(0, 100) : [];
  const deniedCount = platformState.auditLogs.filter((l) => l.outcome === 'DENIED').length;

  return {
    currentUser: { ...actor },
    permissions: getPermissionsForRole(actor.role),
    mfaRequirementSatisfied: mfaStatus.satisfied,
    governance: { ...platformState.governance },
    users: canManageUsers ? [...platformState.users.values()] : [{ ...actor }],
    publications: visiblePublications,
    disclosures: [...platformState.disclosures],
    grievances: visibleGrievances,
    consents: platformState.consents.filter((c) => c.userId === actor.id),
    privacyRequests:
      actor.role === 'SUPER_ADMIN'
        ? [...platformState.privacyRequests]
        : platformState.privacyRequests.filter((r) => r.userId === actor.id),
    sessions: [...platformState.sessions.values()].filter((s) => s.userId === actor.id),
    auditLogs,
    auditChainValid: verifyAuditChain(platformState.auditLogs),
    platformHealthSummary: {
      supabaseConfigured: isSupabaseAdminConfigured(),
      migrationNote:
        'Migration 0013_multi_user_platform_rbac.sql is prepared locally and NOT deployed. Existing owner lock & records remain preserved.',
      whatsappKillSwitchOn: (() => {
        try {
          return getWhatsAppAutomationDashboard(principal).settings.masterKillSwitch;
        } catch {
          return true;
        }
      })(),
      whatsappMetaStatus: metaDiag.status,
      activeSecurityAlerts: deniedCount,
      estimatedApiCost24hUsd: null,
    },
    fetchedAt: new Date().toISOString(),
  };
}

export function updateUserRole(
  principal: AuthenticatedPrincipal | null | undefined,
  targetUserId: string,
  newRole: PlatformRole,
): PlatformUserProfile {
  const actor = ensureOwnerMigratedProfile(principal);
  if (!hasPermission(actor.role, 'roles:assign')) {
    appendAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'ROLE_ASSIGN_DENIED',
      resourceType: 'user_profiles',
      resourceId: targetUserId,
      outcome: 'DENIED',
      summary: `Role ${actor.role} attempted unauthorized privilege change to ${newRole}.`,
    });
    throw new PlatformRbacError(403, 'FORBIDDEN', 'Only SUPER_ADMIN may assign or change user roles.');
  }

  if (!ALL_PLATFORM_ROLES.includes(newRole)) {
    throw new PlatformRbacError(400, 'INVALID_ROLE', 'Unsupported role identifier.');
  }

  const target = platformState.users.get(targetUserId);
  if (!target) {
    throw new PlatformRbacError(404, 'USER_NOT_FOUND', 'Target user profile not found.');
  }

  // Prevent removing the last SUPER_ADMIN
  if (target.role === 'SUPER_ADMIN' && newRole !== 'SUPER_ADMIN') {
    const adminCount = [...platformState.users.values()].filter(
      (u) => u.role === 'SUPER_ADMIN' && u.accountStatus === 'ACTIVE',
    ).length;
    if (adminCount <= 1) {
      throw new PlatformRbacError(
        409,
        'LAST_SUPER_ADMIN',
        'Cannot demote the last active SUPER_ADMIN account.',
      );
    }
  }

  const previousRole = target.role;
  target.role = newRole;
  target.mfaEnforced = newRole === 'SUPER_ADMIN' || newRole === 'COMPLIANCE_REVIEWER';
  target.updatedAt = new Date().toISOString();

  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'ROLE_UPDATED',
    resourceType: 'user_profiles',
    resourceId: target.id,
    outcome: 'ALLOWED',
    summary: `Role changed from ${previousRole} to ${newRole}.`,
  });

  return { ...target };
}

export function updatePlatformGovernance(
  principal: AuthenticatedPrincipal | null | undefined,
  patch: Partial<{
    publicRegistrationEnabled: boolean;
    personalisedAdviceEnabled: boolean;
    paidServicesEnabled: boolean;
    liveAutomatedAlertsEnabled: boolean;
    enforceAdminMfa: boolean;
    emergencyLockdown: boolean;
    publicationFreeze: boolean;
    retentionPolicyDays: number;
    sebiRaRegistrationNumber: string | null;
    sebiIaRegistrationNumber: string | null;
    legalApprovalReference: string | null;
  }>,
): PlatformGovernanceSettings {
  const actor = ensureOwnerMigratedProfile(principal);
  if (!hasPermission(actor.role, 'platform:settings')) {
    appendAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'GOVERNANCE_UPDATE_DENIED',
      resourceType: 'platform_governance_settings',
      resourceId: 'singleton',
      outcome: 'DENIED',
      summary: `Role ${actor.role} attempted unauthorized governance modification.`,
    });
    throw new PlatformRbacError(403, 'FORBIDDEN', 'Only SUPER_ADMIN may update platform governance settings.');
  }

  const limit = adminMutationRateLimiter.check(actor.id);
  if (!limit.allowed) {
    throw new PlatformRbacError(429, 'RATE_LIMITED', 'Admin governance update rate limit exceeded.');
  }

  // Enabling regulated services requires an explicit legal approval reference string
  if (
    (patch.personalisedAdviceEnabled === true ||
      patch.paidServicesEnabled === true ||
      patch.publicRegistrationEnabled === true) &&
    !(patch.legalApprovalReference?.trim() || platformState.governance.legalApprovalReference)
  ) {
    appendAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'REGULATED_GATE_BLOCKED',
      resourceType: 'platform_governance_settings',
      resourceId: 'singleton',
      outcome: 'DENIED',
      summary: 'Refused enabling regulated or public-launch flag without legal approval reference.',
    });
    throw new PlatformRbacError(
      400,
      'LEGAL_APPROVAL_REQUIRED',
      'A documented legal/regulatory approval reference is required before enabling public registration, paid services, or personalised advice.',
    );
  }

  if (typeof patch.publicRegistrationEnabled === 'boolean') {
    platformState.governance.publicRegistrationEnabled = patch.publicRegistrationEnabled;
  }
  if (typeof patch.personalisedAdviceEnabled === 'boolean') {
    platformState.governance.personalisedAdviceEnabled = patch.personalisedAdviceEnabled;
  }
  if (typeof patch.paidServicesEnabled === 'boolean') {
    platformState.governance.paidServicesEnabled = patch.paidServicesEnabled;
  }
  if (typeof patch.liveAutomatedAlertsEnabled === 'boolean') {
    platformState.governance.liveAutomatedAlertsEnabled = patch.liveAutomatedAlertsEnabled;
  }
  if (typeof patch.enforceAdminMfa === 'boolean') {
    platformState.governance.enforceAdminMfa = patch.enforceAdminMfa;
  }
  if (typeof patch.emergencyLockdown === 'boolean') {
    platformState.governance.emergencyLockdown = patch.emergencyLockdown;
  }
  if (typeof patch.publicationFreeze === 'boolean') {
    platformState.governance.publicationFreeze = patch.publicationFreeze;
  }
  if (typeof patch.retentionPolicyDays === 'number' && Number.isFinite(patch.retentionPolicyDays)) {
    platformState.governance.retentionPolicyDays = Math.max(
      30,
      Math.min(3650, Math.round(patch.retentionPolicyDays)),
    );
  }
  if (patch.sebiRaRegistrationNumber !== undefined) {
    platformState.governance.sebiRaRegistrationNumber = patch.sebiRaRegistrationNumber?.trim() || null;
  }
  if (patch.sebiIaRegistrationNumber !== undefined) {
    platformState.governance.sebiIaRegistrationNumber = patch.sebiIaRegistrationNumber?.trim() || null;
  }
  if (patch.legalApprovalReference !== undefined) {
    platformState.governance.legalApprovalReference = patch.legalApprovalReference?.trim() || null;
  }
  // Never automatically mark SEBI compliance approved
  platformState.governance.updatedAt = new Date().toISOString();
  platformState.governance.updatedByUserId = actor.id;

  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: patch.emergencyLockdown ? 'EMERGENCY_LOCKDOWN_ACTIVATED' : 'GOVERNANCE_UPDATED',
    resourceType: 'platform_governance_settings',
    resourceId: 'singleton',
    outcome: 'ALLOWED',
    summary: `Governance settings updated (lockdown=${platformState.governance.emergencyLockdown}, freeze=${platformState.governance.publicationFreeze}).`,
  });

  return { ...platformState.governance };
}

export function enrollAdminMfa(
  principal: AuthenticatedPrincipal | null | undefined,
): { secretBase32: string; otpAuthUri: string; issuer: string } {
  const actor = ensureOwnerMigratedProfile(principal);
  const secretBase32 = encodeBase32(crypto.randomBytes(20));
  platformState.mfaPendingSecrets.set(actor.id, secretBase32);
  const issuer = 'INVESTOR360';
  const otpAuthUri = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(actor.email)}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'MFA_ENROLLMENT_STARTED',
    resourceType: 'user_profiles',
    resourceId: actor.id,
    outcome: 'ALLOWED',
    summary: 'TOTP MFA enrollment secret generated (kept server-side after verification).',
  });

  return { secretBase32, otpAuthUri, issuer };
}

export function verifyAndActivateAdminMfa(
  principal: AuthenticatedPrincipal | null | undefined,
  totpCode: string,
  timestampMs = Date.now(),
): { mfaEnabled: boolean } {
  const actor = ensureOwnerMigratedProfile(principal);
  const pendingSecret = platformState.mfaPendingSecrets.get(actor.id);
  if (!pendingSecret) {
    throw new PlatformRbacError(400, 'MFA_NOT_ENROLLED', 'Start MFA enrollment before verifying a code.');
  }
  if (!verifyTotpCode(pendingSecret, totpCode, timestampMs)) {
    appendAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'MFA_VERIFICATION_FAILED',
      resourceType: 'user_profiles',
      resourceId: actor.id,
      outcome: 'DENIED',
      summary: 'Invalid TOTP code supplied during MFA verification.',
    });
    throw new PlatformRbacError(400, 'INVALID_TOTP_CODE', 'Invalid 6-digit authenticator code.');
  }

  platformState.mfaActiveSecrets.set(actor.id, pendingSecret);
  platformState.mfaPendingSecrets.delete(actor.id);
  actor.mfaEnabled = true;
  actor.updatedAt = new Date().toISOString();

  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'MFA_ENABLED',
    resourceType: 'user_profiles',
    resourceId: actor.id,
    outcome: 'ALLOWED',
    summary: 'TOTP multi-factor authentication verified and enabled.',
  });

  return { mfaEnabled: true };
}

export function revokeUserSession(
  principal: AuthenticatedPrincipal | null | undefined,
  sessionId: string,
): UserSessionRecord {
  const actor = ensureOwnerMigratedProfile(principal);
  const session = platformState.sessions.get(sessionId);
  if (!session) {
    throw new PlatformRbacError(404, 'SESSION_NOT_FOUND', 'Session record not found.');
  }

  const check = assertCrossUserAccessAllowed({
    actorUserId: actor.id,
    actorRole: actor.role,
    targetUserId: session.userId,
    allowedElevatedRoles: ['SUPER_ADMIN'],
  });
  if (!check.allowed) {
    appendAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'SESSION_REVOKE_DENIED',
      resourceType: 'user_sessions_audit',
      resourceId: sessionId,
      outcome: 'DENIED',
      summary: 'Blocked cross-user session revocation attempt.',
    });
    throw new PlatformRbacError(403, 'FORBIDDEN', check.reason);
  }

  session.revokedAt = new Date().toISOString();
  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'SESSION_REVOKED',
    resourceType: 'user_sessions_audit',
    resourceId: sessionId,
    outcome: 'ALLOWED',
    summary: 'User session revoked.',
  });
  return { ...session };
}

export function createResearchPublicationDraft(
  principal: AuthenticatedPrincipal | null | undefined,
  input: {
    symbol: string;
    companyName: string;
    title: string;
    summary: string;
    classification?: ResearchClassification;
    methodologyDisclosure?: string;
    conflictOfInterestDisclosure?: string;
    riskDisclosure?: string;
    historicalPerformanceRef?: string | null;
  },
): ResearchPublicationRecord {
  const actor = ensureOwnerMigratedProfile(principal);
  if (!hasPermission(actor.role, 'research:draft')) {
    appendAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'RESEARCH_DRAFT_DENIED',
      resourceType: 'research_publications',
      resourceId: null,
      outcome: 'DENIED',
      summary: `Role ${actor.role} attempted unauthorized draft creation.`,
    });
    throw new PlatformRbacError(403, 'FORBIDDEN', 'Only RESEARCH_ANALYST or SUPER_ADMIN may create research drafts.');
  }

  const symbol = input.symbol?.trim().toUpperCase();
  const title = input.title?.trim();
  const summary = input.summary?.trim();
  if (!symbol || !title || title.length < 5 || !summary || summary.length < 10) {
    throw new PlatformRbacError(
      400,
      'INVALID_INPUT',
      'Symbol, title (min 5 chars), and summary (min 10 chars) are required.',
    );
  }

  const nowIso = new Date().toISOString();
  const id = `pub_${crypto.randomUUID().slice(0, 10)}`;
  const publication: ResearchPublicationRecord = {
    id,
    symbol,
    companyName: input.companyName?.trim() || symbol,
    title,
    summary,
    classification:
      input.classification === 'PERSONALISED_ADVICE' ? 'PERSONALISED_ADVICE' : 'GENERAL_RESEARCH',
    status: 'DRAFT',
    authorUserId: actor.id,
    researchReviewerUserId: null,
    complianceReviewerUserId: null,
    methodologyDisclosure: input.methodologyDisclosure?.trim() ?? '',
    conflictOfInterestDisclosure: input.conflictOfInterestDisclosure?.trim() ?? '',
    riskDisclosure: input.riskDisclosure?.trim() ?? '',
    registrationDisclosure:
      platformState.governance.sebiRaRegistrationNumber
        ? `SEBI RA Registration: ${platformState.governance.sebiRaRegistrationNumber}`
        : 'Regulatory Status: Pending Legal & Regulatory Approval (not SEBI-registered).',
    historicalPerformanceRef: input.historicalPerformanceRef?.trim() || null,
    publishedAt: null,
    withdrawnReason: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    revisions: [
      {
        id: `rev_${crypto.randomUUID().slice(0, 8)}`,
        publicationId: id,
        fromStatus: null,
        toStatus: 'DRAFT',
        actorUserId: actor.id,
        actorRole: actor.role,
        note: 'Initial draft created.',
        recordedAt: nowIso,
      },
    ],
  };

  platformState.publications.set(id, publication);
  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'RESEARCH_DRAFT_CREATED',
    resourceType: 'research_publications',
    resourceId: id,
    outcome: 'ALLOWED',
    summary: `Draft created for ${symbol} (${publication.classification}).`,
  });
  return { ...publication, revisions: [...publication.revisions] };
}

export function transitionResearchPublication(
  principal: AuthenticatedPrincipal | null | undefined,
  publicationId: string,
  input: {
    toStatus: ResearchWorkflowStatus;
    note?: string;
    withdrawnReason?: string | null;
    enforceSeparationOfDuties?: boolean;
  },
): ResearchPublicationRecord {
  const actor = ensureOwnerMigratedProfile(principal);
  const pub = platformState.publications.get(publicationId);
  if (!pub) {
    throw new PlatformRbacError(404, 'PUBLICATION_NOT_FOUND', 'Research publication not found.');
  }

  const check = evaluateResearchTransition({
    fromStatus: pub.status,
    toStatus: input.toStatus,
    actorUserId: actor.id,
    actorRole: actor.role,
    authorUserId: pub.authorUserId,
    classification: pub.classification,
    methodologyDisclosure: pub.methodologyDisclosure,
    conflictOfInterestDisclosure: pub.conflictOfInterestDisclosure,
    riskDisclosure: pub.riskDisclosure,
    governance: platformState.governance,
    enforceSeparationOfDuties: input.enforceSeparationOfDuties ?? true,
    withdrawnReason: input.withdrawnReason,
  });

  if (!check.allowed) {
    appendAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: `RESEARCH_TRANSITION_${check.code}`,
      resourceType: 'research_publications',
      resourceId: publicationId,
      outcome: 'DENIED',
      summary: check.reason,
    });
    const status = check.code === 'FORBIDDEN_ROLE' || check.code === 'SEPARATION_OF_DUTIES' ? 403 : 400;
    throw new PlatformRbacError(status, check.code, check.reason);
  }

  const nowIso = new Date().toISOString();
  const prevStatus = pub.status;
  pub.status = input.toStatus;
  if (input.toStatus === 'COMPLIANCE_REVIEW') pub.researchReviewerUserId = actor.id;
  if (input.toStatus === 'APPROVED') pub.complianceReviewerUserId = actor.id;
  if (input.toStatus === 'PUBLISHED' && !pub.publishedAt) pub.publishedAt = nowIso;
  if (input.toStatus === 'WITHDRAWN') pub.withdrawnReason = input.withdrawnReason?.trim() ?? null;
  pub.updatedAt = nowIso;
  pub.revisions.push({
    id: `rev_${crypto.randomUUID().slice(0, 8)}`,
    publicationId: pub.id,
    fromStatus: prevStatus,
    toStatus: input.toStatus,
    actorUserId: actor.id,
    actorRole: actor.role,
    note: input.note?.trim() || `Transitioned from ${prevStatus} to ${input.toStatus}.`,
    recordedAt: nowIso,
  });

  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: `RESEARCH_${input.toStatus}`,
    resourceType: 'research_publications',
    resourceId: pub.id,
    outcome: 'ALLOWED',
    summary: `${pub.symbol}: ${prevStatus} -> ${input.toStatus}.`,
  });

  return { ...pub, revisions: [...pub.revisions] };
}

export function fileInvestorGrievance(
  principal: AuthenticatedPrincipal | null | undefined,
  input: {
    subject: string;
    description: string;
    category: InvestorGrievanceRecord['category'];
  },
): InvestorGrievanceRecord {
  const actor = ensureOwnerMigratedProfile(principal);
  const subject = input.subject?.trim();
  const description = input.description?.trim();
  if (!subject || subject.length < 4 || !description || description.length < 10) {
    throw new PlatformRbacError(
      400,
      'INVALID_GRIEVANCE',
      'Subject (min 4 chars) and description (min 10 chars) are required.',
    );
  }
  const now = new Date();
  const slaDue = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7-day target resolution SLA
  const id = `grv_${crypto.randomUUID().slice(0, 10)}`;
  const record: InvestorGrievanceRecord = {
    id,
    userId: actor.id,
    subject: subject.slice(0, 160),
    description: description.slice(0, 2000),
    category: input.category ?? 'OTHER',
    status: 'OPEN',
    slaDueAt: slaDue.toISOString(),
    assignedToUserId: null,
    resolutionNote: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  platformState.grievances.set(id, record);

  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'GRIEVANCE_FILED',
    resourceType: 'investor_grievances',
    resourceId: id,
    outcome: 'ALLOWED',
    summary: `Grievance filed (${record.category}).`,
  });
  return { ...record };
}

export function updateInvestorGrievanceStatus(
  principal: AuthenticatedPrincipal | null | undefined,
  grievanceId: string,
  input: { status: GrievanceStatus; resolutionNote?: string },
): InvestorGrievanceRecord {
  const actor = ensureOwnerMigratedProfile(principal);
  if (!hasPermission(actor.role, 'grievances:manage')) {
    appendAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'GRIEVANCE_MANAGE_DENIED',
      resourceType: 'investor_grievances',
      resourceId: grievanceId,
      outcome: 'DENIED',
      summary: `Role ${actor.role} attempted unauthorized grievance triage.`,
    });
    throw new PlatformRbacError(
      403,
      'FORBIDDEN',
      'Only COMPLIANCE_REVIEWER or SUPER_ADMIN may update grievance status.',
    );
  }
  const grv = platformState.grievances.get(grievanceId);
  if (!grv) {
    throw new PlatformRbacError(404, 'GRIEVANCE_NOT_FOUND', 'Grievance ticket not found.');
  }
  grv.status = input.status;
  grv.assignedToUserId = actor.id;
  if (input.resolutionNote !== undefined) {
    grv.resolutionNote = input.resolutionNote.trim().slice(0, 1000) || null;
  }
  grv.updatedAt = new Date().toISOString();

  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'GRIEVANCE_UPDATED',
    resourceType: 'investor_grievances',
    resourceId: grv.id,
    outcome: 'ALLOWED',
    summary: `Grievance status updated to ${grv.status}.`,
  });
  return { ...grv };
}

export function recordUserConsent(
  principal: AuthenticatedPrincipal | null | undefined,
  input: {
    consentType: UserConsentRecord['consentType'];
    policyVersion: string;
    granted: boolean;
    consentText: string;
  },
): UserConsentRecord {
  const actor = ensureOwnerMigratedProfile(principal);
  const allowedConsentTypes: ReadonlyArray<UserConsentRecord['consentType']> = [
    'GENERAL_RESEARCH_DISCLAIMER',
    'PRIVACY_POLICY',
    'DATA_RETENTION',
    'WHATSAPP_ALERTS',
  ];
  if (!allowedConsentTypes.includes(input.consentType)) {
    throw new PlatformRbacError(400, 'INVALID_CONSENT_TYPE', 'Unsupported consent type.');
  }
  const record: UserConsentRecord = {
    id: `cns_${crypto.randomUUID().slice(0, 10)}`,
    userId: actor.id,
    consentType: input.consentType,
    policyVersion: input.policyVersion?.trim() || '1.0',
    granted: Boolean(input.granted),
    consentText: input.consentText?.trim() || 'Explicit user consent recorded.',
    recordedAt: new Date().toISOString(),
  };
  platformState.consents.unshift(record);
  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: record.granted ? 'CONSENT_GRANTED' : 'CONSENT_REVOKED',
    resourceType: 'user_consent_records',
    resourceId: record.id,
    outcome: 'ALLOWED',
    summary: `${record.consentType} v${record.policyVersion}: ${record.granted ? 'GRANTED' : 'REVOKED'}.`,
  });
  return record;
}

export function exportPersonalDataForUser(
  principal: AuthenticatedPrincipal | null | undefined,
  targetUserId?: string,
): {
  exportedAt: string;
  profile: PlatformUserProfile;
  consents: UserConsentRecord[];
  grievances: InvestorGrievanceRecord[];
  sessions: UserSessionRecord[];
  privacyRequests: PrivacyDataRequestRecord[];
} {
  const actor = ensureOwnerMigratedProfile(principal);
  const resolvedTarget = targetUserId?.trim() || actor.id;
  const check = assertCrossUserAccessAllowed({
    actorUserId: actor.id,
    actorRole: actor.role,
    targetUserId: resolvedTarget,
  });
  if (!check.allowed) {
    appendAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'DATA_EXPORT_CROSS_USER_DENIED',
      resourceType: 'privacy_data_requests',
      resourceId: resolvedTarget,
      outcome: 'DENIED',
      summary: 'Blocked cross-user personal data export attempt.',
    });
    throw new PlatformRbacError(403, 'FORBIDDEN', check.reason);
  }

  const profile = platformState.users.get(resolvedTarget);
  if (!profile) {
    throw new PlatformRbacError(404, 'USER_NOT_FOUND', 'Profile not found.');
  }

  const nowIso = new Date().toISOString();
  platformState.privacyRequests.unshift({
    id: `prv_${crypto.randomUUID().slice(0, 10)}`,
    userId: resolvedTarget,
    requestType: 'DATA_EXPORT',
    status: 'COMPLETED',
    confirmationText: null,
    createdAt: nowIso,
    processedAt: nowIso,
  });

  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'PERSONAL_DATA_EXPORTED',
    resourceType: 'privacy_data_requests',
    resourceId: resolvedTarget,
    outcome: 'ALLOWED',
    summary: 'Personal data package exported strictly for verified owner.',
  });

  return {
    exportedAt: nowIso,
    profile: { ...profile },
    consents: platformState.consents.filter((c) => c.userId === resolvedTarget),
    grievances: [...platformState.grievances.values()].filter((g) => g.userId === resolvedTarget),
    sessions: [...platformState.sessions.values()].filter((s) => s.userId === resolvedTarget),
    privacyRequests: platformState.privacyRequests.filter((r) => r.userId === resolvedTarget),
  };
}

export function requestAccountDeletion(
  principal: AuthenticatedPrincipal | null | undefined,
  confirmationText: string,
): PrivacyDataRequestRecord {
  const actor = ensureOwnerMigratedProfile(principal);
  if (!validateAccountDeletionConfirmation(confirmationText)) {
    throw new PlatformRbacError(
      400,
      'CONFIRMATION_MISMATCH',
      'Type exactly "DELETE MY ACCOUNT" to submit an account deletion request.',
    );
  }
  if (actor.role === 'SUPER_ADMIN') {
    const activeAdmins = [...platformState.users.values()].filter(
      (u) => u.role === 'SUPER_ADMIN' && u.accountStatus === 'ACTIVE',
    ).length;
    if (activeAdmins <= 1) {
      throw new PlatformRbacError(
        409,
        'LAST_SUPER_ADMIN',
        'Transfer SUPER_ADMIN ownership before requesting deletion of the sole administrator account.',
      );
    }
  }

  const nowIso = new Date().toISOString();
  actor.accountStatus = 'DELETION_REQUESTED';
  actor.updatedAt = nowIso;
  const reqRecord: PrivacyDataRequestRecord = {
    id: `prv_${crypto.randomUUID().slice(0, 10)}`,
    userId: actor.id,
    requestType: 'ACCOUNT_DELETION',
    status: 'PENDING_REVIEW',
    confirmationText: 'DELETE MY ACCOUNT',
    createdAt: nowIso,
    processedAt: null,
  };
  platformState.privacyRequests.unshift(reqRecord);

  appendAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'ACCOUNT_DELETION_REQUESTED',
    resourceType: 'privacy_data_requests',
    resourceId: reqRecord.id,
    outcome: 'ALLOWED',
    summary: 'Account deletion request queued for compliance retention review.',
  });
  return reqRecord;
}
