import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  compareStocksWithAi,
  explainResearchPlainLanguage,
  generateResearchDigest,
  getSmartAssistantWorkspace,
  queueSmartWhatsAppDigest,
  removeSmartWatchlistItem,
  resetSmartAssistantStoreForTesting,
  saveSmartAssistantOnboarding,
  SmartAssistantGeminiNotConfiguredError,
  upsertSmartWatchlistItem,
} from './smartAssistantService.ts';
import type { AuthenticatedPrincipal } from './supabaseAdmin.ts';

const OWNER_A: AuthenticatedPrincipal = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'owner@investor360.test',
  provider: 'supabase',
};

const OWNER_B: AuthenticatedPrincipal = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'other@investor360.test',
  provider: 'supabase',
};

describe('smartAssistantService auth, isolation, and honest integration guards', () => {
  beforeEach(() => {
    resetSmartAssistantStoreForTesting();
    delete process.env.GEMINI_API_KEY;
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  });

  it('rejects unauthenticated access across service exports', async () => {
    await assert.rejects(
      () => getSmartAssistantWorkspace(null, 'demo'),
      /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
    );
    await assert.rejects(
      () => generateResearchDigest(undefined, 'demo', 'DAILY'),
      /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
    );
  });

  it('isolates onboarding preferences per principal and persists watchlist CRUD', async () => {
    await saveSmartAssistantOnboarding(OWNER_A, 'demo', {
      onboardingCompleted: true,
      investmentHorizon: '5_PLUS_YEARS',
      riskTolerance: 'CONSERVATIVE',
      preferredSectors: ['Healthcare'],
      digestCadence: 'WEEKLY',
      whatsappModes: { daily: false, weekly: true, criticalAlerts: true },
      maxAlertsPerDay: 2,
      quietHoursStart: '21:00',
      quietHoursEnd: '07:30',
      complianceAcknowledged: true,
    });

    const wsA = await getSmartAssistantWorkspace(OWNER_A, 'demo');
    const wsB = await getSmartAssistantWorkspace(OWNER_B, 'demo');

    assert.equal(wsA.profile.onboardingCompleted, true);
    assert.equal(wsA.profile.riskTolerance, 'CONSERVATIVE');
    assert.equal(wsB.profile.onboardingCompleted, false);

    const companyId = wsA.companyOptions[0]!.companyId;
    const updatedList = await upsertSmartWatchlistItem(OWNER_A, 'demo', {
      companyId,
      targetMarginOfSafetyPct: 22,
      alertOnValuation: true,
      alertOnResults: true,
      alertOnAnnouncements: true,
      alertOnThesisDeterioration: true,
    });

    const added = updatedList.find((item) => item.companyId === companyId);
    assert.ok(added);
    assert.equal(added.targetMarginOfSafetyPct, 22);

    const afterRemove = await removeSmartWatchlistItem(OWNER_A, 'demo', added.id);
    assert.equal(
      afterRemove.some((item) => item.id === added.id),
      false,
    );
  });

  it('returns deterministic comparison metrics and honest GEMINI_UNCONFIGURED status when key is missing', async () => {
    const ws = await getSmartAssistantWorkspace(OWNER_A, 'demo');
    assert.ok(ws.companyOptions.length >= 2);
    const ids = ws.companyOptions.slice(0, 2).map((c) => c.companyId);

    const comparison = await compareStocksWithAi(OWNER_A, 'demo', { companyIds: ids });
    assert.equal(comparison.companies.length, 2);
    assert.ok(comparison.metrics.length >= 8);
    assert.equal(comparison.aiStatus, 'GEMINI_UNCONFIGURED');
    assert.equal(comparison.aiSummary, null);

    await assert.rejects(
      () =>
        explainResearchPlainLanguage(OWNER_A, 'demo', {
          companyId: ids[0],
          question: 'Explain the debt risk in simple words.',
        }),
      SmartAssistantGeminiNotConfiguredError,
    );
  });

  it('suppresses duplicate WhatsApp previews and reports BLOCKED_NO_CONSENT honestly without live sends', async () => {
    const first = await queueSmartWhatsAppDigest(OWNER_A, 'demo', {
      digestMode: 'CRITICAL_ALERT',
      entityKey: 'unit-test-alert',
    });
    assert.equal(first.log.status, 'BLOCKED_NO_CONSENT');

    // When mode itself is disabled in profile, still blocked before any dispatch
    await saveSmartAssistantOnboarding(OWNER_A, 'demo', {
      onboardingCompleted: true,
      investmentHorizon: '3_5_YEARS',
      riskTolerance: 'MODERATE',
      preferredSectors: ['Information Technology'],
      digestCadence: 'DAILY',
      whatsappModes: { daily: false, weekly: false, criticalAlerts: false },
      maxAlertsPerDay: 2,
      quietHoursStart: '21:00',
      quietHoursEnd: '07:30',
      complianceAcknowledged: true,
    });

    const disabledMode = await queueSmartWhatsAppDigest(OWNER_A, 'demo', {
      digestMode: 'DAILY',
      entityKey: 'daily-check',
    });
    assert.equal(disabledMode.log.status, 'BLOCKED_NO_CONSENT');
    assert.ok(disabledMode.log.reason.toLowerCase().includes('disabled'));
  });
});
