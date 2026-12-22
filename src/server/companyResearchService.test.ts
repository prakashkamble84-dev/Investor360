import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CompanyResearchNotFoundError,
  CompanyResearchValidationError,
  GeminiNotConfiguredError,
  getCompanyResearchDossier,
  interpretCompanyResearchWithGemini,
  listResearchCompanies,
  resetCompanyResearchStoreForTesting,
  saveCompanyResearchAssessment,
} from './companyResearchService.ts';
import type { AuthenticatedPrincipal } from './supabaseAdmin.ts';

const userA: AuthenticatedPrincipal = {
  id: '11111111-1111-4111-8111-111111111111',
  email: null,
  provider: 'supabase',
};

const userB: AuthenticatedPrincipal = {
  id: '22222222-2222-4222-8222-222222222222',
  email: null,
  provider: 'supabase',
};

test('company research service enforces caller authentication and strict input validation', async () => {
  await assert.rejects(() => listResearchCompanies(null, 'demo'), /UNAUTHORIZED_SERVICE_ROLE_ACCESS/);
  await assert.rejects(
    () => getCompanyResearchDossier(null, 'demo', 'demo-tcs'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
  await assert.rejects(
    () => getCompanyResearchDossier(userA, 'demo', 'bad/id?x=1'),
    CompanyResearchValidationError,
  );
  await assert.rejects(
    () => getCompanyResearchDossier(userA, 'demo', 'missing-company'),
    CompanyResearchNotFoundError,
  );
});

test('live mode never fabricates records when Supabase is unconfigured', async () => {
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    const liveList = await listResearchCompanies(userA, 'live');
    assert.equal(liveList.mode, 'live');
    assert.equal(liveList.databaseConnected, false);
    assert.equal(liveList.companies.length, 0);

    await assert.rejects(
      () => getCompanyResearchDossier(userA, 'live', 'demo-tcs'),
      CompanyResearchNotFoundError,
    );
  } finally {
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

test('saveCompanyResearchAssessment isolates user edits and updates deterministic scores', async () => {
  resetCompanyResearchStoreForTesting();

  const updated = await saveCompanyResearchAssessment(userA, 'demo', 'demo-tcs', {
    criteria: [
      {
        key: 'auditor_integrity',
        rating: 'RED_FLAG',
        analystNote: 'Auditor flagged inventory reconciliation concern.',
        customEvidence: [
          {
            factSummary: 'Statutory auditor issued qualified opinion on subsidiary receivables.',
            sourceName: 'BSE Exchange Filing',
            sourceDate: '2026-11-10',
            sourceUrl: 'https://www.bseindia.com/filing/123',
            confidenceLevel: 'HIGH',
            isGovernanceRedFlag: true,
          },
        ],
      },
    ],
  });

  assert.ok(updated.penaltiesApplied.some((p) => p.code === 'AUDITOR_QUALIFICATION_OR_EXIT'));
  assert.ok(
    updated.criteria
      .find((c) => c.key === 'auditor_integrity')
      ?.evidence.some((e) => e.sourceName === 'BSE Exchange Filing'),
  );

  // User B must remain unaffected by User A's assessment edits
  const userBDossier = await getCompanyResearchDossier(userB, 'demo', 'demo-tcs');
  assert.equal(userBDossier.penaltiesApplied.length, 0);
});

test('Gemini interpretation fails explicitly when GEMINI_API_KEY is missing without fabricating output', async () => {
  resetCompanyResearchStoreForTesting();
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  try {
    await assert.rejects(
      () => interpretCompanyResearchWithGemini(userA, 'demo', 'demo-tcs', 'Moat durability?'),
      GeminiNotConfiguredError,
    );
  } finally {
    if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
  }
});
