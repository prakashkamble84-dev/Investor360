import crypto from 'node:crypto';
import type {
  ComplianceDisclosureRecord,
  ImmutableAuditLogEntry,
  PlatformGovernanceSettings,
  PlatformPermission,
  PlatformRole,
  ResearchClassification,
  ResearchWorkflowStatus,
} from '../types/platformRbac.ts';

export const ALL_PLATFORM_ROLES: ReadonlyArray<PlatformRole> = [
  'SUPER_ADMIN',
  'RESEARCH_ANALYST',
  'COMPLIANCE_REVIEWER',
  'INVESTOR',
];

export const ROLE_PERMISSIONS: Readonly<Record<PlatformRole, ReadonlyArray<PlatformPermission>>> = {
  SUPER_ADMIN: [
    'users:manage',
    'roles:assign',
    'research:draft',
    'research:review',
    'compliance:review',
    'research:publish',
    'research:withdraw',
    'grievances:file',
    'grievances:manage',
    'platform:settings',
    'audit:read',
    'emergency:lockdown',
    'privacy:self',
    'portfolio:self',
  ],
  RESEARCH_ANALYST: [
    'research:draft',
    'research:review',
    'grievances:file',
    'privacy:self',
    'portfolio:self',
  ],
  COMPLIANCE_REVIEWER: [
    'compliance:review',
    'research:withdraw',
    'grievances:file',
    'grievances:manage',
    'audit:read',
    'privacy:self',
    'portfolio:self',
  ],
  INVESTOR: [
    'grievances:file',
    'privacy:self',
    'portfolio:self',
  ],
};

export function getPermissionsForRole(role: PlatformRole): PlatformPermission[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

export function hasPermission(
  role: PlatformRole,
  permission: PlatformPermission,
  governance?: Pick<PlatformGovernanceSettings, 'personalisedAdviceEnabled'>,
): boolean {
  if (permission === 'regulated_advice:provide') {
    return Boolean(governance?.personalisedAdviceEnabled && role === 'SUPER_ADMIN');
  }
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isElevatedStaffRole(role: PlatformRole): boolean {
  return role === 'SUPER_ADMIN' || role === 'RESEARCH_ANALYST' || role === 'COMPLIANCE_REVIEWER';
}

export function assertCrossUserAccessAllowed(params: {
  actorUserId: string;
  actorRole: PlatformRole;
  targetUserId: string;
  allowedElevatedRoles?: PlatformRole[];
}): { allowed: boolean; reason: string } {
  if (!params.actorUserId || !params.targetUserId) {
    return { allowed: false, reason: 'Missing user identity for ownership check.' };
  }
  if (params.actorUserId === params.targetUserId) {
    return { allowed: true, reason: 'Resource owner verified.' };
  }
  if (params.allowedElevatedRoles?.includes(params.actorRole)) {
    return { allowed: true, reason: `Elevated access granted for ${params.actorRole}.` };
  }
  return {
    allowed: false,
    reason: 'Cross-user access denied: callers may only access their own private records.',
  };
}

export const RESEARCH_WORKFLOW_TRANSITIONS: Readonly<
  Record<ResearchWorkflowStatus, ReadonlyArray<ResearchWorkflowStatus>>
> = {
  DRAFT: ['RESEARCH_REVIEW'],
  RESEARCH_REVIEW: ['COMPLIANCE_REVIEW', 'DRAFT'],
  COMPLIANCE_REVIEW: ['APPROVED', 'DRAFT'],
  APPROVED: ['PUBLISHED', 'WITHDRAWN'],
  PUBLISHED: ['UPDATED', 'WITHDRAWN'],
  UPDATED: ['RESEARCH_REVIEW', 'WITHDRAWN'],
  WITHDRAWN: [],
};

export function evaluateResearchTransition(params: {
  fromStatus: ResearchWorkflowStatus;
  toStatus: ResearchWorkflowStatus;
  actorUserId: string;
  actorRole: PlatformRole;
  authorUserId: string;
  classification: ResearchClassification;
  methodologyDisclosure: string;
  conflictOfInterestDisclosure: string;
  riskDisclosure: string;
  governance: PlatformGovernanceSettings;
  enforceSeparationOfDuties?: boolean;
  withdrawnReason?: string | null;
}): { allowed: boolean; code: string; reason: string } {
  const allowedTargets = RESEARCH_WORKFLOW_TRANSITIONS[params.fromStatus] ?? [];
  if (!allowedTargets.includes(params.toStatus)) {
    return {
      allowed: false,
      code: 'INVALID_WORKFLOW_TRANSITION',
      reason: `Cannot move publication from ${params.fromStatus} to ${params.toStatus}. Follow Draft -> Research Review -> Compliance Review -> Approved -> Published -> Updated or Withdrawn.`,
    };
  }

  if (params.governance.emergencyLockdown && params.toStatus === 'PUBLISHED') {
    return {
      allowed: false,
      code: 'EMERGENCY_LOCKDOWN',
      reason: 'Publishing is halted while emergency platform lockdown is active.',
    };
  }

  if (params.governance.publicationFreeze && params.toStatus === 'PUBLISHED') {
    return {
      allowed: false,
      code: 'PUBLICATION_FREEZE',
      reason: 'Publishing is suspended while administrative publication freeze is enabled.',
    };
  }

  if (params.classification === 'PERSONALISED_ADVICE' && !params.governance.personalisedAdviceEnabled) {
    if (params.toStatus === 'APPROVED' || params.toStatus === 'PUBLISHED') {
      return {
        allowed: false,
        code: 'REGULATED_SERVICE_DISABLED',
        reason:
          'Personalised investment advice is disabled until applicable legal and regulatory approval is confirmed.',
      };
    }
  }

  // Role authorization per target state
  if (params.toStatus === 'RESEARCH_REVIEW' || params.toStatus === 'UPDATED') {
    if (!hasPermission(params.actorRole, 'research:draft')) {
      return {
        allowed: false,
        code: 'FORBIDDEN_ROLE',
        reason: `Role ${params.actorRole} cannot submit or update research drafts.`,
      };
    }
  }

  if (params.toStatus === 'COMPLIANCE_REVIEW') {
    if (!hasPermission(params.actorRole, 'research:review')) {
      return {
        allowed: false,
        code: 'FORBIDDEN_ROLE',
        reason: `Role ${params.actorRole} cannot complete Research Review.`,
      };
    }
    if (params.enforceSeparationOfDuties && params.actorUserId === params.authorUserId && params.actorRole !== 'SUPER_ADMIN') {
      return {
        allowed: false,
        code: 'SEPARATION_OF_DUTIES',
        reason: 'The author cannot act as their own Research Reviewer.',
      };
    }
  }

  if (params.toStatus === 'APPROVED') {
    if (!hasPermission(params.actorRole, 'compliance:review')) {
      return {
        allowed: false,
        code: 'FORBIDDEN_ROLE',
        reason: `Role ${params.actorRole} cannot perform Compliance Review approval.`,
      };
    }
    if (params.enforceSeparationOfDuties && params.actorUserId === params.authorUserId && params.actorRole !== 'SUPER_ADMIN') {
      return {
        allowed: false,
        code: 'SEPARATION_OF_DUTIES',
        reason: 'The author cannot approve their own publication for compliance.',
      };
    }
    if (
      !params.methodologyDisclosure.trim() ||
      !params.conflictOfInterestDisclosure.trim() ||
      !params.riskDisclosure.trim()
    ) {
      return {
        allowed: false,
        code: 'DISCLOSURES_REQUIRED',
        reason:
          'Methodology, analyst conflict-of-interest, and risk disclosures are mandatory before Compliance Approval.',
      };
    }
  }

  if (params.toStatus === 'PUBLISHED') {
    if (!hasPermission(params.actorRole, 'research:publish')) {
      return {
        allowed: false,
        code: 'FORBIDDEN_ROLE',
        reason: `Role ${params.actorRole} is not authorized to publish research.`,
      };
    }
  }

  if (params.toStatus === 'WITHDRAWN') {
    if (!hasPermission(params.actorRole, 'research:withdraw')) {
      return {
        allowed: false,
        code: 'FORBIDDEN_ROLE',
        reason: `Role ${params.actorRole} is not authorized to withdraw publications.`,
      };
    }
    if (!params.withdrawnReason?.trim()) {
      return {
        allowed: false,
        code: 'REASON_REQUIRED',
        reason: 'A clear compliance or thesis reason is required when withdrawing research.',
      };
    }
  }

  return { allowed: true, code: 'OK', reason: 'Transition permitted.' };
}

export function evaluateAdminMfaRequirement(
  role: PlatformRole,
  mfaEnabled: boolean,
  enforceAdminMfa: boolean,
): { required: boolean; satisfied: boolean } {
  const required =
    enforceAdminMfa && (role === 'SUPER_ADMIN' || role === 'COMPLIANCE_REVIEWER');
  return { required, satisfied: !required || mfaEnabled };
}

export function validatePasswordPolicy(password: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (password.length < 12) errors.push('Password must be at least 12 characters.');
  if (!/[A-Z]/.test(password)) errors.push('Include at least one uppercase letter.');
  if (!/[a-z]/.test(password)) errors.push('Include at least one lowercase letter.');
  if (!/[0-9]/.test(password)) errors.push('Include at least one digit.');
  if (!/[^A-Za-z0-9]/.test(password)) errors.push('Include at least one special character.');
  return { valid: errors.length === 0, errors };
}

export function validateEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase());
}

export function validateAccountDeletionConfirmation(text: string): boolean {
  return text.trim() === 'DELETE MY ACCOUNT';
}

export function maskIpAddress(ip: string | null | undefined): string {
  if (!ip) return 'unknown';
  const trimmed = ip.trim();
  if (trimmed.includes('.')) {
    const parts = trimmed.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.***.***`;
  }
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    return `${parts.slice(0, 2).join(':')}:****`;
  }
  return 'masked';
}

/**
 * RFC 3548 Base32 encoder for TOTP enrollment URIs (no external dependency needed).
 */
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function encodeBase32(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i += 1) {
    value = (value << 8) | buffer[i]!;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]!;
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]!;
  }
  return output;
}

export function decodeBase32(encoded: string): Buffer {
  const clean = encoded.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(secretBase32: string, timestampMs = Date.now()): string {
  const key = decodeBase32(secretBase32);
  const counter = Math.floor(timestampMs / 30_000);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  code: string,
  timestampMs = Date.now(),
): boolean {
  const normalized = code.trim();
  if (!/^\d{6}$/.test(normalized)) return false;
  const providedBuf = Buffer.from(normalized, 'utf8');
  for (const windowOffset of [-1, 0, 1]) {
    const expected = generateTotpCode(secretBase32, timestampMs + windowOffset * 30_000);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

export function computeAuditEntryHash(
  prevHash: string,
  payload: {
    seq: number;
    actorUserId: string | null;
    actorRole: string;
    action: string;
    resourceType: string;
    resourceId: string | null;
    outcome: string;
    summary: string;
    recordedAt: string;
  },
): string {
  const canonical = JSON.stringify({ prevHash, ...payload });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function verifyAuditChain(entries: ReadonlyArray<ImmutableAuditLogEntry>): boolean {
  const ascending = [...entries].sort((a, b) => a.seq - b.seq);
  let expectedPrev = GENESIS_AUDIT_HASH;
  for (const entry of ascending) {
    if (entry.prevHash !== expectedPrev) return false;
    const recomputed = computeAuditEntryHash(entry.prevHash, {
      seq: entry.seq,
      actorUserId: entry.actorUserId,
      actorRole: entry.actorRole,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      outcome: entry.outcome,
      summary: entry.summary,
      recordedAt: entry.recordedAt,
    });
    if (recomputed !== entry.entryHash) return false;
    expectedPrev = entry.entryHash;
  }
  return true;
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxEntries: number;

  constructor(maxRequests: number, windowMs: number, maxEntries = 10_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.maxEntries = maxEntries;
  }

  check(key: string, nowMs = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
    const cutoff = nowMs - this.windowMs;
    const list = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (list.length >= this.maxRequests) {
      const oldest = list[0]!;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      this.hits.set(key, list);
      return { allowed: false, retryAfterSeconds };
    }
    if (!this.hits.has(key) && this.hits.size >= this.maxEntries) {
      for (const [existingKey, timestamps] of this.hits.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          this.hits.delete(existingKey);
        }
      }
      if (this.hits.size >= this.maxEntries) {
        const oldestKey = this.hits.keys().next().value;
        if (oldestKey !== undefined) this.hits.delete(oldestKey);
      }
    }
    list.push(nowMs);
    this.hits.set(key, list);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  reset(): void {
    this.hits.clear();
  }
}

export const DEFAULT_COMPLIANCE_DISCLOSURES: ReadonlyArray<ComplianceDisclosureRecord> = [
  {
    id: 'disc-methodology-v1',
    disclosureType: 'RESEARCH_METHODOLOGY',
    version: '1.0',
    title: 'Research Methodology Disclosure',
    content:
      'INVESTOR360 evaluates NSE/BSE listed equities using deterministic Ind AS financial ratios, cash-flow quality checks, governance flags, and multi-stage valuation models. Missing or stale market data is explicitly labeled UNAVAILABLE or STALE and never fabricated.',
    isActive: true,
    effectiveFrom: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'disc-conflict-v1',
    disclosureType: 'CONFLICT_OF_INTEREST',
    version: '1.0',
    title: 'Analyst Conflict-of-Interest Disclosure',
    content:
      'Before publication, analysts must disclose financial interests, material holdings, compensation received from subject companies, and family holdings where applicable. Unverified disclosures block Compliance Approval.',
    isActive: true,
    effectiveFrom: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'disc-risk-v1',
    disclosureType: 'RISK_DISCLOSURE',
    version: '1.0',
    title: 'Standard Equity Market Risk Disclosure',
    content:
      'Investments in Indian securities markets are subject to market, liquidity, governance, macro-economic, and regulatory risks. Historical performance and backtests are informational only and do not guarantee future returns.',
    isActive: true,
    effectiveFrom: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'disc-distinction-v1',
    disclosureType: 'GENERAL_VS_ADVICE',
    version: '1.0',
    title: 'General Research vs Personalised Investment Advice',
    content:
      'Content published inside INVESTOR360 is strictly General Equity Research & Educational Analysis. Personalised Investment Advice (portfolio-tailored buy/sell/hold advice) is DISABLED until applicable legal and regulatory approvals are confirmed.',
    isActive: true,
    effectiveFrom: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'disc-registration-v1',
    disclosureType: 'REGISTRATION_STATUS',
    version: '1.0',
    title: 'Regulatory Registration Status (Pending Approval)',
    content:
      'Regulatory Status: Pending Legal & Regulatory Approval. INVESTOR360 does NOT automatically claim SEBI Research Analyst (RA) or Investment Adviser (IA) registration. Enter verified registration numbers only after legal confirmation.',
    isActive: true,
    effectiveFrom: '2026-01-01T00:00:00.000Z',
  },
];
