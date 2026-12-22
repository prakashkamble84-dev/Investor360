import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createResearchPublicationDraft,
  enrollAdminMfa,
  ensureOwnerMigratedProfile,
  exportPersonalDataForUser,
  fileInvestorGrievance,
  getAdminControlCentreDashboard,
  getPublicPlatformStatus,
  handlePublicRegistrationRequest,
  PlatformRbacError,
  requestAccountDeletion,
  resetPlatformRbacStoreForTesting,
  revokeUserSession,
  seedUserProfileForTesting,
  transitionResearchPublication,
  updateInvestorGrievanceStatus,
  updatePlatformGovernance,
  updateUserRole,
  verifyAndActivateAdminMfa,
} from './platformRbacService.ts';
import { generateTotpCode } from '../utils/platformRbacEngine.ts';

const OWNER = { id: '00000000-0000-4000-8000-000000000001', email: 'owner@investor360.in', provider: 'supabase' as const };
const ANALYST = { id: '00000000-0000-4000-8000-000000000002', email: 'analyst@investor360.in', provider: 'supabase' as const };
const COMPLIANCE = { id: '00000000-0000-4000-8000-000000000003', email: 'compliance@investor360.in', provider: 'supabase' as const };
const INVESTOR = { id: '00000000-0000-4000-8000-000000000004', email: 'investor@investor360.in', provider: 'supabase' as const };

function seedAllRoles() {
  resetPlatformRbacStoreForTesting();
  ensureOwnerMigratedProfile(OWNER);
  for (const [u, role] of [
    [ANALYST, 'RESEARCH_ANALYST'],
    [COMPLIANCE, 'COMPLIANCE_REVIEWER'],
    [INVESTOR, 'INVESTOR'],
  ] as const) {
    seedUserProfileForTesting({
      id: u.id,
      email: u.email,
      displayName: role,
      role,
      accountStatus: 'ACTIVE',
      emailVerified: true,
      mfaEnabled: false,
      mfaEnforced: role === 'COMPLIANCE_REVIEWER',
      migratedFromOwnerLock: false,
      dataRetentionDays: 2555,
      lastLoginAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }
}

test('owner migration preserves SUPER_ADMIN and public registration remains disabled with rate limit', () => {
  seedAllRoles();
  const status = getPublicPlatformStatus();
  assert.equal(status.publicRegistrationEnabled, false);
  assert.equal(status.personalisedAdviceEnabled, false);
  assert.equal(status.sebiComplianceClaimed, false);

  const dash = getAdminControlCentreDashboard(OWNER);
  assert.equal(dash.currentUser.role, 'SUPER_ADMIN');
  assert.equal(dash.currentUser.migratedFromOwnerLock, true);
  assert.equal(dash.auditChainValid, true);

  for (let i = 0; i < 5; i += 1) {
    const r = handlePublicRegistrationRequest({ email: 'new@example.com', ip: '10.0.0.1' });
    assert.equal(r.status, 403);
  }
  const limited = handlePublicRegistrationRequest({ email: 'new@example.com', ip: '10.0.0.1' });
  assert.equal(limited.status, 429);
});

test('prevents privilege escalation, cross-user export, cross-user session revoke, and last admin demotion', () => {
  seedAllRoles();
  // Investor cannot assign roles or modify governance
  assert.throws(() => updateUserRole(INVESTOR, INVESTOR.id, 'SUPER_ADMIN'), (err: unknown) => err instanceof PlatformRbacError && err.status === 403);
  assert.throws(() => updatePlatformGovernance(ANALYST, { emergencyLockdown: true }), (err: unknown) => err instanceof PlatformRbacError && err.status === 403);
  // Cannot demote or delete the sole SUPER_ADMIN
  assert.throws(() => updateUserRole(OWNER, OWNER.id, 'INVESTOR'), (err: unknown) => err instanceof PlatformRbacError && err.status === 409);
  assert.throws(() => requestAccountDeletion(OWNER, 'DELETE MY ACCOUNT'), (err: unknown) => err instanceof PlatformRbacError && err.status === 409);
  // Regulated flags require explicit legal approval reference
  assert.throws(() => updatePlatformGovernance(OWNER, { publicRegistrationEnabled: true }), (err: unknown) => err instanceof PlatformRbacError && err.code === 'LEGAL_APPROVAL_REQUIRED');
  // Cross-user personal data export denied
  assert.throws(() => exportPersonalDataForUser(INVESTOR, ANALYST.id), (err: unknown) => err instanceof PlatformRbacError && err.status === 403);
  // Cross-user session revocation denied
  const ownerSession = getAdminControlCentreDashboard(OWNER).sessions[0]!;
  assert.throws(() => revokeUserSession(INVESTOR, ownerSession.id), (err: unknown) => err instanceof PlatformRbacError && err.status === 403);
});

test('enforces full 7-stage publication workflow, blocks unauthorized publishing, and tracks grievances/MFA', () => {
  seedAllRoles();
  // Investor cannot draft research
  assert.throws(
    () => createResearchPublicationDraft(INVESTOR, { symbol: 'TCS', companyName: 'TCS', title: 'Unauthorized Draft', summary: 'Should fail immediately.' }),
    (err: unknown) => err instanceof PlatformRbacError && err.status === 403,
  );

  const pub = createResearchPublicationDraft(ANALYST, {
    symbol: 'TCS',
    companyName: 'Tata Consultancy Services',
    title: 'TCS Long-Term Research Note',
    summary: 'Verified cash-flow quality and ROIC assessment.',
    methodologyDisclosure: 'Ind AS DCF',
    conflictOfInterestDisclosure: 'None',
    riskDisclosure: 'IT spend slowdown risk',
  });

  // Author cannot approve own draft; advance via roles
  transitionResearchPublication(ANALYST, pub.id, { toStatus: 'RESEARCH_REVIEW' });
  assert.throws(() => transitionResearchPublication(ANALYST, pub.id, { toStatus: 'COMPLIANCE_REVIEW' }), (err: unknown) => err instanceof PlatformRbacError && err.code === 'SEPARATION_OF_DUTIES');
  transitionResearchPublication(OWNER, pub.id, { toStatus: 'COMPLIANCE_REVIEW' });
  transitionResearchPublication(COMPLIANCE, pub.id, { toStatus: 'APPROVED' });
  // Compliance reviewer cannot publish directly
  assert.throws(() => transitionResearchPublication(COMPLIANCE, pub.id, { toStatus: 'PUBLISHED' }), (err: unknown) => err instanceof PlatformRbacError && err.status === 403);
  const published = transitionResearchPublication(OWNER, pub.id, { toStatus: 'PUBLISHED' });
  assert.equal(published.status, 'PUBLISHED');

  // Investor sees grievance they filed, cannot triage it
  const grv = fileInvestorGrievance(INVESTOR, { subject: 'Disclosure check', description: 'Please verify conflict disclosure version.', category: 'DISCLOSURE' });
  assert.throws(() => updateInvestorGrievanceStatus(INVESTOR, grv.id, { status: 'RESOLVED' }), (err: unknown) => err instanceof PlatformRbacError && err.status === 403);
  assert.equal(updateInvestorGrievanceStatus(COMPLIANCE, grv.id, { status: 'RESOLVED', resolutionNote: 'Verified.' }).status, 'RESOLVED');

  // Admin MFA enrollment & verification
  const enrolled = enrollAdminMfa(OWNER);
  assert.throws(() => verifyAndActivateAdminMfa(OWNER, '000000'), (err: unknown) => err instanceof PlatformRbacError && err.code === 'INVALID_TOTP_CODE');
  const validCode = generateTotpCode(enrolled.secretBase32);
  assert.equal(verifyAndActivateAdminMfa(OWNER, validCode).mfaEnabled, true);

  // Audit chain remains valid across all allowed + denied operations
  const finalDash = getAdminControlCentreDashboard(OWNER);
  assert.equal(finalDash.auditChainValid, true);
  assert.ok(finalDash.platformHealthSummary.activeSecurityAlerts >= 4);
});
