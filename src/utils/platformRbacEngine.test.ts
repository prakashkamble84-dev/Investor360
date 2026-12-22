import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertCrossUserAccessAllowed,
  computeAuditEntryHash,
  evaluateAdminMfaRequirement,
  evaluateResearchTransition,
  GENESIS_AUDIT_HASH,
  generateTotpCode,
  hasPermission,
  SlidingWindowRateLimiter,
  validateAccountDeletionConfirmation,
  validatePasswordPolicy,
  verifyAuditChain,
  verifyTotpCode,
} from './platformRbacEngine.ts';

const BASE_GOVERNANCE = {
  publicRegistrationEnabled: false,
  personalisedAdviceEnabled: false,
  paidServicesEnabled: false,
  liveAutomatedAlertsEnabled: false,
  enforceAdminMfa: true,
  emergencyLockdown: false,
  publicationFreeze: false,
  retentionPolicyDays: 2555,
  sebiRaRegistrationNumber: null,
  sebiIaRegistrationNumber: null,
  sebiComplianceStatus: 'PENDING_LEGAL_AND_REGULATORY_APPROVAL' as const,
  legalApprovalReference: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedByUserId: null,
};

test('RBAC permissions enforce strict role boundaries and disable regulated advice by default', () => {
  assert.equal(hasPermission('SUPER_ADMIN', 'roles:assign'), true);
  assert.equal(hasPermission('INVESTOR', 'roles:assign'), false);
  assert.equal(hasPermission('RESEARCH_ANALYST', 'compliance:review'), false);
  assert.equal(hasPermission('COMPLIANCE_REVIEWER', 'compliance:review'), true);
  assert.equal(hasPermission('COMPLIANCE_REVIEWER', 'research:publish'), false);
  assert.equal(hasPermission('SUPER_ADMIN', 'regulated_advice:provide', BASE_GOVERNANCE), false);
});

test('cross-user access check prevents horizontal privilege escalation', () => {
  assert.equal(
    assertCrossUserAccessAllowed({
      actorUserId: 'user-a',
      actorRole: 'INVESTOR',
      targetUserId: 'user-b',
    }).allowed,
    false,
  );
  assert.equal(
    assertCrossUserAccessAllowed({
      actorUserId: 'user-a',
      actorRole: 'RESEARCH_ANALYST',
      targetUserId: 'user-b',
    }).allowed,
    false,
  );
  assert.equal(
    assertCrossUserAccessAllowed({
      actorUserId: 'user-a',
      actorRole: 'INVESTOR',
      targetUserId: 'user-a',
    }).allowed,
    true,
  );
});

test('research workflow enforces sequence, separation of duties, disclosures, lockdown, and regulated-advice block', () => {
  const base = {
    fromStatus: 'DRAFT' as const,
    toStatus: 'PUBLISHED' as const,
    actorUserId: 'admin-1',
    actorRole: 'SUPER_ADMIN' as const,
    authorUserId: 'analyst-1',
    classification: 'GENERAL_RESEARCH' as const,
    methodologyDisclosure: 'Ind AS DCF',
    conflictOfInterestDisclosure: 'None',
    riskDisclosure: 'Market risks apply',
    governance: BASE_GOVERNANCE,
    enforceSeparationOfDuties: true,
  };

  // Skip stages blocked
  assert.equal(evaluateResearchTransition(base).code, 'INVALID_WORKFLOW_TRANSITION');

  // Self-review blocked for Research Analyst
  assert.equal(
    evaluateResearchTransition({
      ...base,
      fromStatus: 'RESEARCH_REVIEW',
      toStatus: 'COMPLIANCE_REVIEW',
      actorUserId: 'analyst-1',
      actorRole: 'RESEARCH_ANALYST',
    }).code,
    'SEPARATION_OF_DUTIES',
  );

  // Missing disclosures block Compliance Approval
  assert.equal(
    evaluateResearchTransition({
      ...base,
      fromStatus: 'COMPLIANCE_REVIEW',
      toStatus: 'APPROVED',
      actorUserId: 'comp-1',
      actorRole: 'COMPLIANCE_REVIEWER',
      conflictOfInterestDisclosure: '   ',
    }).code,
    'DISCLOSURES_REQUIRED',
  );

  // Personalised advice blocked while disabled
  assert.equal(
    evaluateResearchTransition({
      ...base,
      fromStatus: 'COMPLIANCE_REVIEW',
      toStatus: 'APPROVED',
      actorUserId: 'comp-1',
      actorRole: 'COMPLIANCE_REVIEWER',
      classification: 'PERSONALISED_ADVICE',
    }).code,
    'REGULATED_SERVICE_DISABLED',
  );

  // Emergency lockdown blocks publishing
  assert.equal(
    evaluateResearchTransition({
      ...base,
      fromStatus: 'APPROVED',
      toStatus: 'PUBLISHED',
      governance: { ...BASE_GOVERNANCE, emergencyLockdown: true },
    }).code,
    'EMERGENCY_LOCKDOWN',
  );

  // Withdrawal requires reason
  assert.equal(
    evaluateResearchTransition({
      ...base,
      fromStatus: 'PUBLISHED',
      toStatus: 'WITHDRAWN',
      withdrawnReason: '',
    }).code,
    'REASON_REQUIRED',
  );
});

test('TOTP MFA, password policy, deletion confirmation, rate limiting, and audit hash chain work deterministically', () => {
  const secret = 'JBSWY3DPEHPK3PXP';
  const now = 1_700_000_000_000;
  const code = generateTotpCode(secret, now);
  assert.equal(verifyTotpCode(secret, code, now), true);
  assert.equal(verifyTotpCode(secret, '000000', now), false);
  assert.equal(evaluateAdminMfaRequirement('SUPER_ADMIN', false, true).satisfied, false);
  assert.equal(evaluateAdminMfaRequirement('INVESTOR', false, true).satisfied, true);

  assert.equal(validatePasswordPolicy('weak').valid, false);
  assert.equal(validatePasswordPolicy('Str0ng!Pass#2026').valid, true);
  assert.equal(validateAccountDeletionConfirmation('DELETE'), false);
  assert.equal(validateAccountDeletionConfirmation('DELETE MY ACCOUNT'), true);

  const limiter = new SlidingWindowRateLimiter(2, 60_000);
  assert.equal(limiter.check('ip-1', now).allowed, true);
  assert.equal(limiter.check('ip-1', now + 100).allowed, true);
  assert.equal(limiter.check('ip-1', now + 200).allowed, false);

  const entry1 = {
    id: 'a1',
    seq: 1,
    actorUserId: 'u1',
    actorRole: 'SUPER_ADMIN' as const,
    action: 'TEST',
    resourceType: 'test',
    resourceId: null,
    outcome: 'ALLOWED' as const,
    summary: 'first',
    prevHash: GENESIS_AUDIT_HASH,
    recordedAt: '2026-01-01T00:00:00.000Z',
    entryHash: '',
  };
  entry1.entryHash = computeAuditEntryHash(entry1.prevHash, {
    seq: entry1.seq,
    actorUserId: entry1.actorUserId,
    actorRole: entry1.actorRole,
    action: entry1.action,
    resourceType: entry1.resourceType,
    resourceId: entry1.resourceId,
    outcome: entry1.outcome,
    summary: entry1.summary,
    recordedAt: entry1.recordedAt,
  });
  assert.equal(verifyAuditChain([entry1]), true);
  assert.equal(verifyAuditChain([{ ...entry1, summary: 'tampered' }]), false);
});
