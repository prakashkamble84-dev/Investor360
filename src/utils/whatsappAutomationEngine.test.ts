import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  buildConciseResearchSummary,
  buildTemplateCatalog,
  computeRetryBackoffMs,
  evaluateNotificationDispatchGate,
  getWhatsAppMetaDiagnostics,
  NOTIFICATION_EVENT_CATALOG,
  parseInboundStopCommand,
  sanitizeResearchLink,
  verifyMetaWebhookChallengeToken,
  verifyMetaWebhookSignature,
  isWithinQuietHoursIst,
} from './whatsappAutomationEngine.ts';

test('catalog registers all 8 notification events and 24 localized templates (EN/HI/MR)', () => {
  assert.equal(NOTIFICATION_EVENT_CATALOG.length, 8);
  const templates = buildTemplateCatalog({});
  assert.equal(templates.length, 24);
  assert.equal(templates.filter((t) => t.language === 'en').length, 8);
  assert.equal(templates.filter((t) => t.language === 'hi').length, 8);
  assert.equal(templates.filter((t) => t.language === 'mr').length, 8);
});

test('parseInboundStopCommand recognizes EN, HI, and MR opt-out commands', () => {
  assert.equal(parseInboundStopCommand('STOP'), true);
  assert.equal(parseInboundStopCommand('stop!'), true);
  assert.equal(parseInboundStopCommand('Unsubscribe'), true);
  assert.equal(parseInboundStopCommand('रोकें'), true);
  assert.equal(parseInboundStopCommand('थांबा'), true);
  assert.equal(parseInboundStopCommand('बंद करा'), true);
  assert.equal(parseInboundStopCommand('Show TCS valuation'), false);
});

test('verifyMetaWebhookSignature validates HMAC-SHA256 in constant time and rejects invalid signatures', () => {
  const secret = 'test-meta-app-secret-123';
  const body = JSON.stringify({ entry: [] });
  const digest = crypto.createHmac('sha256', secret).update(body).digest('hex');

  assert.equal(verifyMetaWebhookSignature(body, `sha256=${digest}`, secret), true);
  assert.equal(verifyMetaWebhookSignature(body, `sha256=${'0'.repeat(64)}`, secret), false);
  assert.equal(verifyMetaWebhookSignature(body, 'invalid', secret), false);
  assert.equal(verifyMetaWebhookSignature(body, `sha256=${digest}`, undefined), false);
});

test('verifyMetaWebhookChallengeToken matches exact tokens only', () => {
  assert.equal(verifyMetaWebhookChallengeToken('verify-abc', 'verify-abc'), true);
  assert.equal(verifyMetaWebhookChallengeToken('verify-xyz', 'verify-abc'), false);
  assert.equal(verifyMetaWebhookChallengeToken(undefined, 'verify-abc'), false);
});

test('sanitizeResearchLink blocks javascript: and data: URIs while permitting relative paths and https', () => {
  assert.equal(sanitizeResearchLink('/#/opportunity-desk'), '/#/opportunity-desk');
  assert.equal(sanitizeResearchLink('https://investor360.example/research/tcs'), 'https://investor360.example/research/tcs');
  assert.equal(sanitizeResearchLink('javascript:alert(1)'), null);
  assert.equal(sanitizeResearchLink('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeResearchLink('http://insecure.example'), null);
});

test('isWithinQuietHoursIst handles overnight IST quiet windows accurately', () => {
  // 2026-01-01T18:00:00Z = 23:30 IST (inside 22:00-07:30)
  assert.equal(isWithinQuietHoursIst('2026-01-01T18:00:00.000Z', '22:00', '07:30'), true);
  // 2026-01-01T01:00:00Z = 06:30 IST (inside 22:00-07:30)
  assert.equal(isWithinQuietHoursIst('2026-01-01T01:00:00.000Z', '22:00', '07:30'), true);
  // 2026-01-01T06:00:00Z = 11:30 IST (outside 22:00-07:30)
  assert.equal(isWithinQuietHoursIst('2026-01-01T06:00:00.000Z', '22:00', '07:30'), false);
});

test('buildConciseResearchSummary outputs localized EN/HI/MR text including risks and timestamp', () => {
  const payload = {
    eventType: 'APPROVED_NEW_OPPORTUNITY' as const,
    symbol: 'TCS',
    headline: 'Margin of safety alert',
    keyFacts: ['ROCE above 50%'],
    keyRisks: ['Currency volatility'],
    dataAsOfIso: '2026-04-01T10:00:00.000Z',
    researchPath: '/#/opportunity-desk',
    researchApproved: true,
    dataVerifiedAndFresh: true,
  };
  assert.ok(buildConciseResearchSummary(payload, 'en').summaryText.includes('Verified facts'));
  assert.ok(buildConciseResearchSummary(payload, 'hi').summaryText.includes('मुख्य जोखिम'));
  assert.ok(buildConciseResearchSummary(payload, 'mr').summaryText.includes('केवळ संशोधन अपडेट'));
});

test('evaluateNotificationDispatchGate enforces kill switch, consent, research approval, freshness, sandbox, and unconfigured gates', () => {
  const basePrefs = {
    optedIn: true,
    recipientPhoneE164: '+919876543210',
    recipientPhoneMasked: '+91******3210',
    preferredLanguage: 'en' as const,
    frequency: 'DAILY' as const,
    enabledEventTypes: NOTIFICATION_EVENT_CATALOG.map((e) => e.id),
    enabledOpportunityCategories: [],
    quietHoursStartIst: '22:00',
    quietHoursEndIst: '07:30',
    allowCriticalDuringQuietHours: true,
    consentText: 'ok',
    consentRecordedAt: '2026-01-01T00:00:00.000Z',
    unsubscribedAt: null,
    stopCommandReceivedAt: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const unconfiguredMeta = getWhatsAppMetaDiagnostics({});
  const configuredMeta = getWhatsAppMetaDiagnostics({
    WHATSAPP_ACCESS_TOKEN: 'tok',
    WHATSAPP_PHONE_NUMBER_ID: '12345',
  });
  const baseInput = {
    settings: { masterKillSwitch: false, sandboxMode: false, maxMessagesPerDay: 5, maxRetries: 3, updatedAt: '' },
    preferences: basePrefs,
    metaDiagnostics: configuredMeta,
    eventType: 'APPROVED_NEW_OPPORTUNITY' as const,
    priority: 'HIGH' as const,
    researchApproved: true,
    dataVerifiedAndFresh: true,
    isDuplicate: false,
    sentTodayCount: 0,
    nowIso: '2026-01-01T06:00:00.000Z', // 11:30 IST
  };

  assert.equal(evaluateNotificationDispatchGate({ ...baseInput, settings: { ...baseInput.settings, masterKillSwitch: true } }).status, 'BLOCKED_KILL_SWITCH');
  assert.equal(evaluateNotificationDispatchGate({ ...baseInput, isDuplicate: true }).status, 'DEDUPLICATED');
  assert.equal(evaluateNotificationDispatchGate({ ...baseInput, preferences: { ...basePrefs, stopCommandReceivedAt: '2026-01-01T00:00:00Z' } }).status, 'BLOCKED_NO_CONSENT');
  assert.equal(evaluateNotificationDispatchGate({ ...baseInput, researchApproved: false }).status, 'BLOCKED_UNVERIFIED_DATA');
  assert.equal(evaluateNotificationDispatchGate({ ...baseInput, dataVerifiedAndFresh: false }).status, 'BLOCKED_UNVERIFIED_DATA');
  assert.equal(evaluateNotificationDispatchGate({ ...baseInput, sentTodayCount: 5 }).status, 'CANCELLED');
  assert.equal(evaluateNotificationDispatchGate({ ...baseInput, nowIso: '2026-01-01T18:00:00.000Z' }).status, 'BLOCKED_QUIET_HOURS');
  assert.equal(evaluateNotificationDispatchGate({ ...baseInput, settings: { ...baseInput.settings, sandboxMode: true } }).status, 'SANDBOX_HELD');
  assert.equal(evaluateNotificationDispatchGate({ ...baseInput, metaDiagnostics: unconfiguredMeta }).status, 'UNCONFIGURED');
  assert.equal(evaluateNotificationDispatchGate(baseInput).canDispatchLive, true);
  assert.ok(computeRetryBackoffMs(2) > computeRetryBackoffMs(1));
});
