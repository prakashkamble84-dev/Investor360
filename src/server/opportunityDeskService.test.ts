import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  askOpportunityAssistant,
  deleteUnpublishedOpportunity,
  getOpportunityDeskWorkspace,
  OpportunityDeskValidationError,
  OpportunityGeminiNotConfiguredError,
  resetOpportunityDeskStoreForTesting,
  sendWhatsAppOpportunityAlert,
  transitionOpportunityStatus,
  unsubscribeWhatsApp,
  updateOpportunityResearch,
  updateWhatsAppConsent,
} from './opportunityDeskService.ts';

const OWNER_A = {
  id: 'owner-a-session',
  email: 'owner-a@example.com',
  provider: 'supabase' as const,
};

const OWNER_B = {
  id: 'owner-b-session',
  email: 'owner-b@example.com',
  provider: 'supabase' as const,
};

describe('opportunityDeskService security, workflow, and honesty guards', () => {
  beforeEach(() => {
    resetOpportunityDeskStoreForTesting();
    delete process.env.GEMINI_API_KEY;
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  });

  it('rejects unauthenticated access before touching state', async () => {
    await assert.rejects(
      () => getOpportunityDeskWorkspace(null, 'demo'),
      /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
    );
  });

  it('seeds discovered candidates as unpublished NEW ideas awaiting owner approval', async () => {
    const ws = await getOpportunityDeskWorkspace(OWNER_A, 'demo');
    assert.ok(ws.opportunities.length > 0);
    assert.ok(ws.opportunities.every((o) => o.status === 'NEW' && o.isPublished === false));
    assert.ok(ws.opportunities.every((o) => o.performance.performanceType === 'UNPUBLISHED'));
  });

  it('locks entry price/rationale on approval, preserves unsuccessful ideas, and blocks deletion', async () => {
    const ws = await getOpportunityDeskWorkspace(OWNER_A, 'demo');
    const target = ws.opportunities[0];
    assert.ok(target);

    const approvedWs = await transitionOpportunityStatus(OWNER_A, 'demo', target.id, {
      toStatus: 'ACTIVE',
      rationale: 'Approved after reviewing 10Y cash flows and margin of safety.',
      entryPriceInr: 1250,
    });
    const published = approvedWs.opportunities.find((o) => o.id === target.id);
    assert.ok(published);
    assert.equal(published.status, 'ACTIVE');
    assert.equal(published.isPublished, true);
    assert.equal(published.originalEntryPriceInr, 1250);
    assert.ok(published.originalPublishedAt);
    assert.equal(
      published.originalResearchRationale,
      'Approved after reviewing 10Y cash flows and margin of safety.',
    );

    // Attempting to delete a published opportunity must fail
    await assert.rejects(
      () => deleteUnpublishedOpportunity(OWNER_A, 'demo', target.id),
      OpportunityDeskValidationError,
    );

    // Marking an idea THESIS_BROKEN preserves the record and appends history
    const brokenWs = await transitionOpportunityStatus(OWNER_A, 'demo', target.id, {
      toStatus: 'THESIS_BROKEN',
      rationale: 'Margin deterioration invalidated core reinvestment assumptions.',
    });
    const broken = brokenWs.opportunities.find((o) => o.id === target.id);
    assert.ok(broken);
    assert.equal(broken.status, 'THESIS_BROKEN');
    assert.equal(broken.isPublished, true);
    assert.ok(broken.statusHistory.length >= 3);
    assert.equal(broken.originalEntryPriceInr, 1250);
  });

  it('allows discarding unpublished drafts and editing research thesis notes', async () => {
    const ws = await getOpportunityDeskWorkspace(OWNER_A, 'demo');
    const draft = ws.opportunities[0];
    assert.ok(draft);

    const editedWs = await updateOpportunityResearch(OWNER_A, 'demo', draft.id, {
      thesisSummary: 'Updated analyst conviction thesis.',
      growthTriggers: ['New manufacturing capex ramp-up'],
    });
    const edited = editedWs.opportunities.find((o) => o.id === draft.id);
    assert.equal(edited?.thesisSummary, 'Updated analyst conviction thesis.');

    const afterDelete = await deleteUnpublishedOpportunity(OWNER_A, 'demo', draft.id);
    assert.equal(afterDelete.opportunities.some((o) => o.id === draft.id), false);
  });

  it('fails honestly with OpportunityGeminiNotConfiguredError when GEMINI_API_KEY is unset', async () => {
    const ws = await getOpportunityDeskWorkspace(OWNER_A, 'demo');
    const draft = ws.opportunities[0];
    assert.ok(draft);

    await assert.rejects(
      () => askOpportunityAssistant(OWNER_A, 'demo', draft.id, 'Summarize key risks.'),
      OpportunityGeminiNotConfiguredError,
    );
  });

  it('enforces explicit WhatsApp consent and never simulates delivery when UNCONFIGURED', async () => {
    // Without opt-in consent, delivery is blocked
    const blocked = await sendWhatsAppOpportunityAlert(OWNER_A, 'demo', {
      category: 'NEW_OPPORTUNITY',
    });
    assert.equal(blocked.log.status, 'BLOCKED_NO_CONSENT');

    // Explicit opt-in consent required
    await assert.rejects(
      () =>
        updateWhatsAppConsent(OWNER_A, 'demo', {
          optedIn: true,
          phoneNumber: '+919876543210',
          enabledCategories: ['NEW_OPPORTUNITY'],
          consentAccepted: false,
        }),
      OpportunityDeskValidationError,
    );

    const optedIn = await updateWhatsAppConsent(OWNER_A, 'demo', {
      optedIn: true,
      phoneNumber: '+919876543210',
      enabledCategories: ['NEW_OPPORTUNITY'],
      consentAccepted: true,
    });
    assert.equal(optedIn.preferences.optedIn, true);
    assert.equal(optedIn.preferences.recipientPhoneMasked, '+91 ••••••3210');

    // Even with consent, missing Meta Cloud API env vars logs UNCONFIGURED honestly
    const unconfigured = await sendWhatsAppOpportunityAlert(OWNER_A, 'demo', {
      category: 'NEW_OPPORTUNITY',
      summaryLine: 'Test opportunity update',
    });
    assert.equal(unconfigured.log.status, 'UNCONFIGURED');

    // Instant unsubscribe revokes consent immediately
    const unsub = await unsubscribeWhatsApp(OWNER_A, 'demo');
    assert.equal(unsub.preferences.optedIn, false);
    assert.deepEqual(unsub.preferences.enabledCategories, []);
  });

  it('isolates state across workspace principals', async () => {
    const wsA = await getOpportunityDeskWorkspace(OWNER_A, 'demo');
    const draftA = wsA.opportunities[0];
    assert.ok(draftA);

    await transitionOpportunityStatus(OWNER_A, 'demo', draftA.id, {
      toStatus: 'ACTIVE',
      rationale: 'Approved exclusively in Owner A session.',
      entryPriceInr: 1500,
    });

    const wsB = await getOpportunityDeskWorkspace(OWNER_B, 'demo');
    assert.ok(wsB.opportunities.every((o) => o.isPublished === false));
  });
});
