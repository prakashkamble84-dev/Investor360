import test from 'node:test';
import assert from 'node:assert/strict';
import type { AuthenticatedPrincipal } from './supabaseAdmin';
import {
  addPortfolioTransaction,
  commitPortfolioCsvImport,
  createPortfolio,
  deletePortfolio,
  deletePortfolioTransaction,
  exportPortfolioCsv,
  getPortfolioWorkspace,
  PortfolioNotFoundError,
  PortfolioValidationError,
  previewPortfolioCsvImport,
  resetPortfolioStoreForTesting,
  updatePortfolio,
} from './portfolioService';

const userA: AuthenticatedPrincipal = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'a@investor360.local',
  provider: 'supabase',
};

const userB: AuthenticatedPrincipal = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'b@investor360.local',
  provider: 'supabase',
};

test('portfolioService requires authenticated principal for all operations', async () => {
  await assert.rejects(
    () => getPortfolioWorkspace(null, 'demo'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
  await assert.rejects(
    () => createPortfolio(undefined, 'live', { name: 'Alpha' }),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
});

test('portfolioService enforces strict principal isolation across users', async () => {
  resetPortfolioStoreForTesting();

  const created = await createPortfolio(userA, 'live', {
    name: 'User A Long Term',
    description: 'Isolated test portfolio',
  });
  assert.equal(created.portfolio.name, 'User A Long Term');

  const wsA = await getPortfolioWorkspace(userA, 'live');
  assert.equal(wsA.portfolios.length, 1);

  const wsB = await getPortfolioWorkspace(userB, 'live');
  assert.equal(wsB.portfolios.length, 0);

  await assert.rejects(
    () => updatePortfolio(userB, 'live', created.portfolio.id, { name: 'Hijacked' }),
    PortfolioNotFoundError,
  );
  await assert.rejects(
    () => deletePortfolio(userB, 'live', created.portfolio.id),
    PortfolioNotFoundError,
  );
});

test('DEMO mode workspace loads seeded portfolios with XIRR, NIFTY 50 PME, investment scores, and transaction lifecycle', async () => {
  resetPortfolioStoreForTesting();

  const ws = await getPortfolioWorkspace(userA, 'demo', 'ALL');
  assert.equal(ws.portfolios.length, 2);
  assert.equal(ws.analytics.activeHoldingsCount, 5);
  assert.ok(ws.analytics.totalInvestedCapitalInr > 0);
  assert.ok(ws.analytics.currentMarketValueInr !== null && ws.analytics.currentMarketValueInr > 0);
  assert.ok(ws.analytics.portfolioXirrPct !== null);
  assert.equal(ws.analytics.benchmarkComparison.status, 'available');
  assert.ok(ws.analytics.holdings.every((h) => h.investmentScore.compositeScore !== null));

  // Create a new portfolio in DEMO mode, buy, dividend, split, oversell check, delete
  const { portfolio } = await createPortfolio(userA, 'demo', { name: 'Test Growth Bucket' });
  await addPortfolioTransaction(userA, 'demo', portfolio.id, {
    companyId: 'demo-kfin',
    exchange: 'NSE',
    transactionType: 'BUY',
    transactionDate: '2025-01-10',
    quantity: 50,
    priceInr: 920,
    brokerageInr: 25,
    taxesAndChargesInr: 50,
  });

  await assert.rejects(
    () =>
      addPortfolioTransaction(userA, 'demo', portfolio.id, {
        companyId: 'demo-kfin',
        exchange: 'NSE',
        transactionType: 'SELL',
        transactionDate: '2025-02-10',
        quantity: 60,
        priceInr: 1050,
      }),
    PortfolioValidationError,
  );

  const splitRes = await addPortfolioTransaction(userA, 'demo', portfolio.id, {
    companyId: 'demo-kfin',
    exchange: 'NSE',
    transactionType: 'SPLIT',
    transactionDate: '2025-04-01',
    splitRatioNumerator: 2,
    splitRatioDenominator: 1,
  });
  assert.equal(splitRes.workspace.analytics.holdings[0].quantity, 100);

  // CSV Preview + Commit
  const csv = [
    'ticker,exchange,type,date,quantity,price,brokerage,taxes,gross_amount,ratio,notes',
    'NEULANDLAB,NSE,BUY,2025-06-01,5,11200,30,45,,,CDMO entry',
  ].join('\n');
  const preview = await previewPortfolioCsvImport(userA, 'demo', portfolio.id, csv);
  assert.equal(preview.validRowsCount, 1);

  const commitRes = await commitPortfolioCsvImport(userA, 'demo', portfolio.id, csv);
  assert.equal(commitRes.insertedCount, 1);
  assert.equal(commitRes.workspace.analytics.activeHoldingsCount, 2);

  // Export CSV
  const exported = await exportPortfolioCsv(userA, 'demo', portfolio.id, 'holdings');
  assert.ok(exported.csv.includes('KFINTECH'));
  assert.ok(exported.csv.includes('NEULANDLAB'));

  // Clean up transaction & portfolio
  await deletePortfolioTransaction(userA, 'demo', splitRes.transaction.id, portfolio.id);
  const afterDel = await deletePortfolio(userA, 'demo', portfolio.id);
  assert.equal(afterDel.workspace.portfolios.length, 2);
});
