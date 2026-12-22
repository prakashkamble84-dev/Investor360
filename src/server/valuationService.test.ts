import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateValuationPreview,
  deleteValuationModel,
  getCompanyValuationWorkspace,
  listValuationCompanies,
  resetValuationModelsStoreForTesting,
  saveValuationModel,
  ValuationNotFoundError,
  ValuationValidationError,
} from './valuationService';

const PRINCIPAL_A = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'analyst-a@investor360.local',
  provider: 'supabase' as const,
};

const PRINCIPAL_B = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'analyst-b@investor360.local',
  provider: 'supabase' as const,
};

test('valuationService enforces authentication on every endpoint helper', async () => {
  await assert.rejects(
    () => listValuationCompanies(null, 'demo'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
  await assert.rejects(
    () => getCompanyValuationWorkspace(undefined, 'demo', 'demo-tcs', 'CONSOLIDATED'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
  await assert.rejects(
    () => saveValuationModel(null, 'demo', 'demo-tcs', {}),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
});

test('live mode never fabricates valuation figures when Supabase is unconfigured', async () => {
  const list = await listValuationCompanies(PRINCIPAL_A, 'live');
  assert.equal(list.mode, 'live');
  assert.equal(list.databaseConnected, false);
  assert.equal(list.companies.length, 0);
});

test('calculateValuationPreview validates WACC <= terminal growth on server', async () => {
  const ws = await getCompanyValuationWorkspace(
    PRINCIPAL_A,
    'demo',
    'demo-tcs',
    'CONSOLIDATED',
  );
  const badAssumptions = {
    ...ws.defaultAssumptions,
    scenarios: {
      ...ws.defaultAssumptions.scenarios,
      BASE: {
        ...ws.defaultAssumptions.scenarios.BASE,
        discountRatePct: 5,
        terminalGrowthPct: 5.5,
      },
    },
  };

  await assert.rejects(
    () =>
      calculateValuationPreview(PRINCIPAL_A, 'demo', 'demo-tcs', {
        accountingBasis: 'CONSOLIDATED',
        assumptions: badAssumptions,
      }),
    (err: unknown) => err instanceof ValuationValidationError,
  );
});

test('saveValuationModel and deleteValuationModel strictly isolate models per principal', async () => {
  resetValuationModelsStoreForTesting();
  const ws = await getCompanyValuationWorkspace(
    PRINCIPAL_A,
    'demo',
    'demo-tcs',
    'CONSOLIDATED',
  );

  const saved = await saveValuationModel(PRINCIPAL_A, 'demo', 'demo-tcs', {
    modelName: 'TCS Long-Term Base Case',
    accountingBasis: 'CONSOLIDATED',
    assumptions: ws.defaultAssumptions,
    notes: '10Y FCFF baseline',
  });

  assert.equal(saved.savedModel.modelName, 'TCS Long-Term Base Case');
  assert.equal(saved.savedModels.length, 1);
  assert.ok(saved.savedModel.intrinsicValuePerShareInr !== null);

  // Principal B must not see or delete Principal A's saved valuation model
  const wsB = await getCompanyValuationWorkspace(
    PRINCIPAL_B,
    'demo',
    'demo-tcs',
    'CONSOLIDATED',
  );
  assert.equal(wsB.savedModels.length, 0);

  await assert.rejects(
    () => deleteValuationModel(PRINCIPAL_B, 'demo', saved.savedModel.id),
    (err: unknown) => err instanceof ValuationNotFoundError,
  );

  const deleted = await deleteValuationModel(PRINCIPAL_A, 'demo', saved.savedModel.id);
  assert.equal(deleted.savedModels.length, 0);
});
