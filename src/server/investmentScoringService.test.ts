import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deleteSavedInvestmentScore,
  evaluateCompanyScoreWithWeights,
  explainInvestmentScoreWithAi,
  getCompanyInvestmentScoringWorkspace,
  InvestmentScoringNotFoundError,
  InvestmentScoringValidationError,
  listScoringCompanies,
  resetInvestmentScoringStoreForTesting,
  saveCompanyInvestmentScore,
  ScoringGeminiNotConfiguredError,
} from './investmentScoringService.ts';
import type { AuthenticatedPrincipal } from './supabaseAdmin.ts';

const principalA: AuthenticatedPrincipal = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'a@example.com',
  provider: 'supabase',
};

const principalB: AuthenticatedPrincipal = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'b@example.com',
  provider: 'supabase',
};

test('investmentScoringService enforces authentication on every helper', async () => {
  await assert.rejects(
    () => listScoringCompanies(null, 'demo'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
  await assert.rejects(
    () => getCompanyInvestmentScoringWorkspace(undefined, 'demo', 'demo-tcs', 'CONSOLIDATED'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
  await assert.rejects(
    () => saveCompanyInvestmentScore(null, 'demo', 'demo-tcs', {}),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
  await assert.rejects(
    () => deleteSavedInvestmentScore(null, 'demo', 'score-1'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
});

test('live mode never fabricates scores when Supabase is unconfigured', async () => {
  const res = await listScoringCompanies(principalA, 'live');
  assert.equal(res.mode, 'live');
  assert.equal(res.databaseConnected, false);
  assert.equal(res.companies.length, 0);
});

test('evaluateCompanyScoreWithWeights rejects invalid weights summing != 100', async () => {
  await assert.rejects(
    () =>
      evaluateCompanyScoreWithWeights(principalA, 'demo', 'demo-tcs', {
        accountingBasis: 'CONSOLIDATED',
        weights: {
          businessQualityPct: 50,
          financialStrengthPct: 50,
          valuationAttractivenessPct: 20,
        },
      }),
    InvestmentScoringValidationError,
  );
});

test('saveCompanyInvestmentScore and deleteSavedInvestmentScore strictly isolate per principal', async () => {
  resetInvestmentScoringStoreForTesting();

  const saved = await saveCompanyInvestmentScore(principalA, 'demo', 'demo-tcs', {
    accountingBasis: 'CONSOLIDATED',
    weights: {
      businessQualityPct: 45,
      financialStrengthPct: 35,
      valuationAttractivenessPct: 20,
    },
    analystThesisNote: 'Core IT compounder',
  });

  assert.equal(saved.savedScore.companyId, 'demo-tcs');
  assert.equal(saved.savedScore.analystThesisNote, 'Core IT compounder');

  // Principal B must not see or delete Principal A's saved score
  const wsB = await getCompanyInvestmentScoringWorkspace(
    principalB,
    'demo',
    'demo-tcs',
    'CONSOLIDATED',
  );
  assert.equal(wsB.savedScores.length, 0);

  await assert.rejects(
    () => deleteSavedInvestmentScore(principalB, 'demo', saved.savedScore.id),
    InvestmentScoringNotFoundError,
  );

  const deleted = await deleteSavedInvestmentScore(principalA, 'demo', saved.savedScore.id);
  assert.equal(deleted.deletedId, saved.savedScore.id);
  assert.equal(deleted.savedScores.length, 0);
});

test('explainInvestmentScoreWithAi fails cleanly with ScoringGeminiNotConfiguredError when GEMINI_API_KEY is absent', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    await assert.rejects(
      () =>
        explainInvestmentScoreWithAi(principalA, 'demo', 'demo-tcs', {
          accountingBasis: 'CONSOLIDATED',
        }),
      ScoringGeminiNotConfiguredError,
    );
  } finally {
    if (prevKey !== undefined) {
      process.env.GEMINI_API_KEY = prevKey;
    }
  }
});
