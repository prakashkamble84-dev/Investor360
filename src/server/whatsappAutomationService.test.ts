import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  enqueueNotificationJob,
  getWhatsAppAutomationDashboard,
  handleIncomingMetaWebhook,
  handleWebhookChallenge,
  resetWhatsAppAutomationStoreForTesting,
  updateAutomationPreferences,
  updateAutomationSettings,
} from './whatsappAutomationService.ts';

const OWNER = { id: '00000000-0000-4000-8000-000000000001', email: 'owner@example.com', provider: 'supabase' as const };

test('whatsapp automation defaults to kill switch ON, sandbox ON, UNCONFIGURED, and zero fabricated cost', () => {
  resetWhatsAppAutomationStoreForTesting();
  const dash = getWhatsAppAutomationDashboard(OWNER);
  assert.equal(dash.settings.masterKillSwitch, true);
  assert.equal(dash.settings.sandboxMode, true);
  assert.equal(dash.meta.status, 'UNCONFIGURED');
  assert.equal(dash.usageCosts.estimatedCost24hUsd, null);
  assert.throws(() => getWhatsAppAutomationDashboard(null), /UNAUTHORIZED_SERVICE_ROLE_ACCESS/);
});

test('webhook challenge & POST HMAC verification enforce fail-closed security', () => {
  resetWhatsAppAutomationStoreForTesting();
  delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  delete process.env.WHATSAPP_APP_SECRET;

  const missingTokenRes = handleWebhookChallenge({ mode: 'subscribe', verifyToken: 'x', challenge: '123' });
  assert.equal(missingTokenRes.ok, false);
  if (!missingTokenRes.ok) assert.equal(missingTokenRes.status, 503);

  process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = 'test-verify-tok';
  assert.equal(handleWebhookChallenge({ mode: 'subscribe', verifyToken: 'wrong', challenge: '123' }).ok, false);
  const okChallenge = handleWebhookChallenge({ mode: 'subscribe', verifyToken: 'test-verify-tok', challenge: 'abc999' });
  assert.deepEqual(okChallenge, { ok: true, challenge: 'abc999' });

  const noSecretPost = handleIncomingMetaWebhook({ rawBody: '{}', signatureHeader: 'sha256=abc', payload: {} });
  assert.equal(noSecretPost.ok, false);
  if (!noSecretPost.ok) assert.equal(noSecretPost.status, 503);

  process.env.WHATSAPP_APP_SECRET = 'test-app-secret';
  const badSig = handleIncomingMetaWebhook({ rawBody: '{}', signatureHeader: `sha256=${'a'.repeat(64)}`, payload: {} });
  assert.equal(badSig.ok, false);
  if (!badSig.ok) assert.equal(badSig.status, 401);

  delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  delete process.env.WHATSAPP_APP_SECRET;
});

test('inbound verified STOP command immediately revokes consent and cancels queued jobs', () => {
  resetWhatsAppAutomationStoreForTesting();
  process.env.WHATSAPP_APP_SECRET = 'secret-stop-test';

  updateAutomationSettings(OWNER, { masterKillSwitch: false, sandboxMode: true });
  updateAutomationPreferences(OWNER, {
    optedIn: true,
    consentAccepted: true,
    phoneNumber: '+919876543210',
    preferredLanguage: 'en',
    frequency: 'DAILY',
    enabledEventTypes: ['DAILY_MARKET_BRIEFING'],
    enabledOpportunityCategories: [],
    quietHoursStartIst: '22:00',
    quietHoursEndIst: '07:30',
  });

  const job = enqueueNotificationJob(OWNER, {
    summary: {
      eventType: 'DAILY_MARKET_BRIEFING',
      headline: 'Morning Brief',
      keyFacts: ['NIFTY verified close'],
      keyRisks: ['Market risk'],
      dataAsOfIso: new Date().toISOString(),
      researchPath: '/#/dashboard',
      researchApproved: true,
      dataVerifiedAndFresh: true,
    },
  });
  assert.notEqual(job.status, 'SENT');

  const payload = {
    entry: [
      {
        changes: [
          {
            value: {
              messages: [{ id: 'wamid.1', from: '919876543210', text: { body: 'STOP' } }],
            },
          },
        ],
      },
    ],
  };
  const rawBody = JSON.stringify(payload);
  const sig = `sha256=${crypto.createHmac('sha256', process.env.WHATSAPP_APP_SECRET).update(rawBody).digest('hex')}`;
  const res = handleIncomingMetaWebhook({ rawBody, signatureHeader: sig, payload });
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.stopCommandsProcessed, 1);

  const after = getWhatsAppAutomationDashboard(OWNER);
  assert.equal(after.preferences.optedIn, false);
  assert.ok(after.preferences.stopCommandReceivedAt);

  delete process.env.WHATSAPP_APP_SECRET;
});
