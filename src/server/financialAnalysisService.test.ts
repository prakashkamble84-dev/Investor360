import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FinancialAnalysisNotFoundError,
  FinancialAnalysisValidationError,
  getCompanyFinancialAnalysis,
  listFinancialCompanies,
  validateAccountingBasis,
  validateCompanyId,
} from './financialAnalysisService.ts';
import type { AuthenticatedPrincipal } from './supabaseAdmin.ts';

const principal: AuthenticatedPrincipal = {
  id: '11111111-1111-4111-8111-111111111111',
  email: null,
  provider: 'supabase',
};

test('financial analysis service rejects unauthenticated callers and malformed inputs', async () => {
  await assert.rejects(
    () => listFinancialCompanies(null, 'demo'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );

  await assert.rejects(
    () => getCompanyFinancialAnalysis(null, 'demo', 'demo-tcs', 'CONSOLIDATED'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );

  assert.throws(() => validateCompanyId(''), FinancialAnalysisValidationError);
  assert.throws(() => validateCompanyId('bad/id?select=*'), FinancialAnalysisValidationError);
  assert.equal(validateCompanyId('demo-tcs'), 'demo-tcs');

  assert.equal(validateAccountingBasis(undefined), 'CONSOLIDATED');
  assert.equal(validateAccountingBasis('STANDALONE'), 'STANDALONE');
  assert.throws(() => validateAccountingBasis('COMBINED'), FinancialAnalysisValidationError);
});

test('financial analysis service returns explicit DEMO data and never fabricates live records', async () => {
  const demoList = await listFinancialCompanies(principal, 'demo');
  assert.equal(demoList.mode, 'demo');
  assert.ok(demoList.companies.length >= 6);
  assert.ok(demoList.companies.every((c) => c.isDemo === true));

  const tcs = await getCompanyFinancialAnalysis(principal, 'demo', 'demo-tcs', 'CONSOLIDATED');
  assert.equal(tcs.mode, 'demo');
  assert.equal(tcs.company.nseSymbol, 'TCS');
  assert.equal(tcs.annualStatements.length, 10);
  assert.ok(tcs.peers.some((p) => p.nseSymbol === 'PERSISTENT'));
  assert.ok(tcs.peers.some((p) => p.bseScripCode === '532268'));

  await assert.rejects(
    () => getCompanyFinancialAnalysis(principal, 'demo', 'non-existent-id', 'CONSOLIDATED'),
    FinancialAnalysisNotFoundError,
  );

  // Verify live mode never fabricates demo companies or statements when Supabase is unconfigured
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    const liveList = await listFinancialCompanies(principal, 'live');
    assert.equal(liveList.mode, 'live');
    assert.equal(liveList.databaseConnected, false);
    assert.equal(liveList.companies.length, 0);

    await assert.rejects(
      () => getCompanyFinancialAnalysis(principal, 'live', 'demo-tcs', 'CONSOLIDATED'),
      FinancialAnalysisNotFoundError,
    );
  } finally {
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});
