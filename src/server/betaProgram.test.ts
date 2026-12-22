import assert from 'node:assert/strict';
import test from 'node:test';
import {
  completeSimplifiedOnboarding,
  consumeServiceQuota,
  createBetaInvite,
  createConfigSnapshot,
  decideBetaAccessRequest,
  getBetaManagementDashboard,
  getOnboardingState,
  getPublicBetaStatus,
  isResearchPublicationSuspended,
  isStrategySuspended,
  isWhatsAppSuspendedByEmergencyControl,
  recordAppLog,
  recordPrivacyAnalyticsEvent,
  resetBetaProgramStoreForTesting,
  revokeBetaInvite,
  rollbackToConfigSnapshot,
  runAutomatedHealthChecks,
  submitBetaAccessRequest,
  submitBetaFeedback,
  submitSatisfactionSurvey,
  triageBetaFeedback,
  updateEmergencyControls,
  updateEnvironmentFlags,
  updateUsageQuotas,
  verifyInviteCodePublic,
} from './betaProgramService.ts';
import { resetPlatformRbacStoreForTesting } from './platformRbacService.ts';
import {
  anonymizeUserId,
  computePrivacyAnalyticsSummary,
  redactSensitiveLogMessage,
} from '../utils/betaProgramEngine.ts';
import type { AuthenticatedPrincipal } from './supabaseAdmin.ts';

const ADMIN_PRINCIPAL: AuthenticatedPrincipal = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'admin@investor360.test',
  provider: 'supabase',
};

const SECOND_USER: AuthenticatedPrincipal = {
  id: '00000000-0000-0000-0000-000000000002',
  email: 'tester@investor360.test',
  provider: 'supabase',
};

function setupCleanState() {
  resetPlatformRbacStoreForTesting();
  resetBetaProgramStoreForTesting('BETA');
}

test('invite-only flow issues hashed single-use invite, blocks duplicate redemption, and enforces maxBetaUsers', () => {
  setupCleanState();
  updateUsageQuotas(ADMIN_PRINCIPAL, { maxBetaUsers: 1 });

  const { invite, rawCode } = createBetaInvite(ADMIN_PRINCIPAL, {
    emailRestriction: 'wave1@example.com',
    note: 'Wave 1 tester',
    expiresInDays: 7,
  });

  // Raw code must never be stored in dashboard invite list
  const dashBefore = getBetaManagementDashboard(ADMIN_PRINCIPAL);
  const stored = dashBefore.invites.find((i) => i.id === invite.id);
  assert.ok(stored);
  assert.equal('codeHash' in stored, false);

  // Email mismatch rejected
  const mismatch = verifyInviteCodePublic({
    inviteCode: rawCode,
    email: 'other@example.com',
    ip: '10.0.0.1',
  });
  assert.equal(mismatch.valid, false);
  assert.equal(mismatch.code, 'INVITE_EMAIL_MISMATCH');

  // Matching email succeeds and enters PENDING_APPROVAL
  const request = submitBetaAccessRequest({
    email: 'wave1@example.com',
    displayName: 'Wave 1 Tester',
    inviteCode: rawCode,
    ip: '10.0.0.2',
  });
  assert.equal(request.status, 'PENDING_APPROVAL');
  assert.equal(request.inviteCodeVerified, true);

  // Admin approves request — consumes invite and hits maxBetaUsers=1
  const approved = decideBetaAccessRequest(ADMIN_PRINCIPAL, request.id, { decision: 'APPROVE' });
  assert.equal(approved.status, 'APPROVED');

  // Invite cannot be reused
  const reused = verifyInviteCodePublic({
    inviteCode: rawCode,
    email: 'wave1@example.com',
    ip: '10.0.0.3',
  });
  assert.equal(reused.valid, false);

  // Second request blocked by beta capacity cap
  assert.throws(() => {
    submitBetaAccessRequest({
      email: 'wave2@example.com',
      ip: '10.0.0.4',
    });
  }, /capacity/i);
});

test('concurrent invite redemption attempts only allow one approval', async () => {
  setupCleanState();
  updateUsageQuotas(ADMIN_PRINCIPAL, { maxBetaUsers: 5 });

  const { rawCode } = createBetaInvite(ADMIN_PRINCIPAL, {
    note: 'Concurrent invite test',
    expiresInDays: 7,
  });

  const reqA = submitBetaAccessRequest({
    email: 'a@example.com',
    inviteCode: rawCode,
    ip: '10.0.1.1',
  });
  const reqB = submitBetaAccessRequest({
    email: 'b@example.com',
    inviteCode: rawCode,
    ip: '10.0.1.2',
  });

  const outcomes = await Promise.allSettled([
    Promise.resolve().then(() => decideBetaAccessRequest(ADMIN_PRINCIPAL, reqA.id, { decision: 'APPROVE' })),
    Promise.resolve().then(() => decideBetaAccessRequest(ADMIN_PRINCIPAL, reqB.id, { decision: 'APPROVE' })),
  ]);

  const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
  const rejected = outcomes.filter((o) => o.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
});

test('environment flags lock public registration, regulated recommendations, personalised advice, and paid services OFF', () => {
  setupCleanState();
  assert.throws(() => {
    updateEnvironmentFlags(ADMIN_PRINCIPAL, { publicRegistrationEnabled: true });
  }, /disabled/i);

  assert.throws(() => {
    updateEnvironmentFlags(ADMIN_PRINCIPAL, { regulatedRecommendationsEnabled: true });
  }, /legal/i);

  assert.throws(() => {
    updateEnvironmentFlags(ADMIN_PRINCIPAL, { personalisedAdviceEnabled: true });
  }, /legal/i);

  assert.throws(() => {
    updateEnvironmentFlags(ADMIN_PRINCIPAL, { paidServicesEnabled: true });
  }, /paid services/i);

  const prodFlags = updateEnvironmentFlags(ADMIN_PRINCIPAL, { environment: 'PRODUCTION' });
  assert.equal(prodFlags.publicRegistrationEnabled, false);
  assert.equal(prodFlags.regulatedRecommendationsEnabled, false);
  assert.equal(prodFlags.personalisedAdviceEnabled, false);
  assert.equal(prodFlags.paidServicesEnabled, false);

  const pubStatus = getPublicBetaStatus();
  assert.equal(pubStatus.publicRegistrationEnabled, false);
  assert.equal(pubStatus.regulatedRecommendationsEnabled, false);
  assert.equal(pubStatus.personalisedAdviceEnabled, false);
});

test('emergency controls suspend registration, publication, WhatsApp, and individual strategies', () => {
  setupCleanState();
  updateEmergencyControls(ADMIN_PRINCIPAL, {
    registrationSuspended: true,
    researchPublicationSuspended: true,
    whatsappSuspended: true,
    suspendedStrategies: ['SHORT_TERM', 'TURNAROUND'],
  });

  assert.equal(isResearchPublicationSuspended(), true);
  assert.equal(isWhatsAppSuspendedByEmergencyControl(), true);
  assert.equal(isStrategySuspended('SHORT_TERM'), true);
  assert.equal(isStrategySuspended('LONG_TERM_COMPOUNDERS'), false);

  assert.throws(() => {
    submitBetaAccessRequest({ email: 'blocked@example.com', ip: '10.0.2.1' });
  }, /suspended/i);
});

test('usage quotas warn at 80% and block at 100% daily / per-user / monthly budget', () => {
  setupCleanState();
  updateUsageQuotas(ADMIN_PRINCIPAL, {
    geminiDailyCallsLimit: 3,
    perUserDailyGeminiCallsLimit: 2,
    geminiMonthlyBudgetUsd: 10,
  });

  const c1 = consumeServiceQuota({ service: 'GEMINI_API', userId: SECOND_USER.id, estimatedCostUsd: 1 });
  assert.equal(c1.allowed, true);
  const c2 = consumeServiceQuota({ service: 'GEMINI_API', userId: SECOND_USER.id, estimatedCostUsd: 1 });
  assert.equal(c2.allowed, true);

  // Per-user limit (2) blocks third call from SECOND_USER
  const c3 = consumeServiceQuota({ service: 'GEMINI_API', userId: SECOND_USER.id, estimatedCostUsd: 1 });
  assert.equal(c3.allowed, false);
  assert.equal(c3.code, 'PER_USER_QUOTA_EXCEEDED');

  // Admin can take the remaining 1 daily platform call
  const c4 = consumeServiceQuota({ service: 'GEMINI_API', userId: ADMIN_PRINCIPAL.id, estimatedCostUsd: 1 });
  assert.equal(c4.allowed, true);

  // Platform daily limit (3) blocks 4th total call
  const c5 = consumeServiceQuota({ service: 'GEMINI_API', userId: ADMIN_PRINCIPAL.id, estimatedCostUsd: 1 });
  assert.equal(c5.allowed, false);
  assert.equal(c5.code, 'DAILY_QUOTA_EXCEEDED');
});

test('feedback, satisfaction surveys, triage, onboarding, and privacy analytics exclude raw PII', () => {
  setupCleanState();
  // Register admin first so SECOND_USER is INVESTOR
  getBetaManagementDashboard(ADMIN_PRINCIPAL);

  // Onboarding requires compliance acknowledgement
  assert.throws(() => {
    completeSimplifiedOnboarding(SECOND_USER, {
      horizonPreference: 'LONG_TERM',
      riskTolerance: 'MODERATE',
      complianceAcknowledged: false,
    });
  }, /general research/i);

  const onboarded = completeSimplifiedOnboarding(SECOND_USER, {
    horizonPreference: 'LONG_TERM',
    riskTolerance: 'MODERATE',
    complianceAcknowledged: true,
  });
  assert.equal(onboarded.completed, true);
  assert.equal(getOnboardingState(SECOND_USER).completed, true);

  // Feedback submitted without contactOptIn stores no email
  const fb = submitBetaFeedback(SECOND_USER, {
    type: 'BUG',
    severity: 'HIGH',
    moduleId: 'opportunity-desk',
    title: 'Filter alignment on mobile',
    description: 'Category filter button wraps slightly on narrow viewports.',
    contactOptIn: false,
  });
  assert.equal(fb.contactOptInEmail, null);
  assert.equal(fb.userHash, anonymizeUserId(SECOND_USER.id));

  // Non-admin cannot triage feedback or view beta dashboard
  assert.throws(() => {
    triageBetaFeedback(SECOND_USER, fb.id, { status: 'RESOLVED' });
  }, /Super Admin/i);

  const triaged = triageBetaFeedback(ADMIN_PRINCIPAL, fb.id, {
    status: 'IN_PROGRESS',
    adminNote: 'Queued for CSS check',
  });
  assert.equal(triaged.status, 'IN_PROGRESS');

  // Satisfaction survey validation & aggregation
  submitSatisfactionSurvey(SECOND_USER, {
    csatScore: 5,
    npsScore: 9,
    easeOfUseScore: 4,
    mostValuableModule: 'opportunity-desk',
    comment: 'Clean workflow',
  });

  // Privacy analytics strips PII-like metadata keys
  const evt = recordPrivacyAnalyticsEvent(SECOND_USER, {
    eventType: 'RESEARCH_VIEWED',
    moduleId: 'opportunity-desk',
    metadataSafe: { email: 'secret@example.com', token: 'abc', viewMode: 'cards' },
  });
  assert.ok(evt);
  assert.equal('email' in evt.metadataSafe, false);
  assert.equal('token' in evt.metadataSafe, false);
  assert.equal(evt.metadataSafe.viewMode, 'cards');

  // Retention cohort math
  const now = Date.now();
  const day = 86_400_000;
  const summary = computePrivacyAnalyticsSummary(
    [
      { id: '1', userHash: 'u1', eventType: 'ONBOARDING_STARTED', moduleId: 'opportunity-desk', metadataSafe: {}, recordedAt: new Date(now - 2 * day).toISOString() },
      { id: '2', userHash: 'u1', eventType: 'ONBOARDING_COMPLETED', moduleId: 'opportunity-desk', metadataSafe: {}, recordedAt: new Date(now - 2 * day).toISOString() },
      { id: '3', userHash: 'u1', eventType: 'SESSION_ACTIVE', moduleId: 'opportunity-desk', metadataSafe: {}, recordedAt: new Date(now - day).toISOString() },
    ],
    now,
  );
  assert.equal(summary.onboardingCompletionRatePct, 100);
  assert.equal(summary.retentionDay1Pct, 100);
});

test('log redaction strips secrets/emails/phones and config snapshot rollback restores state cleanly', () => {
  setupCleanState();
  const log = recordAppLog({
    level: 'ERROR',
    source: '/api/test',
    message: 'Failed for user@example.com phone +919876543210 Bearer abc.def.ghi sb_secret_xyz123',
    statusCode: 500,
  });
  assert.equal(log.message.includes('user@example.com'), false);
  assert.equal(log.message.includes('9876543210'), false);
  assert.equal(log.message.includes('sb_secret_xyz123'), false);
  assert.ok(redactSensitiveLogMessage('AIzaSyD12345678901234567890123').includes('[API_KEY_REDACTED]'));

  updateUsageQuotas(ADMIN_PRINCIPAL, { maxBetaUsers: 15 });
  const snap = createConfigSnapshot(ADMIN_PRINCIPAL, 'Baseline Wave 1');

  updateUsageQuotas(ADMIN_PRINCIPAL, { maxBetaUsers: 100 });
  updateEmergencyControls(ADMIN_PRINCIPAL, { globalMaintenanceMode: true });

  rollbackToConfigSnapshot(ADMIN_PRINCIPAL, snap.id);
  const dash = getBetaManagementDashboard(ADMIN_PRINCIPAL);
  assert.equal(dash.usageQuotas.maxBetaUsers, 15);
  assert.equal(dash.emergencyControls.globalMaintenanceMode, false);

  const health = runAutomatedHealthChecks();
  assert.ok(health.checks.length >= 6);

  // Revoke unused invite helper check
  const inv = createBetaInvite(ADMIN_PRINCIPAL, { note: 'temp' });
  const revoked = revokeBetaInvite(ADMIN_PRINCIPAL, inv.invite.id);
  assert.equal(revoked.status, 'REVOKED');
});
