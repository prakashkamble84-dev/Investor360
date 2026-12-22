import test from 'node:test';
import assert from 'node:assert/strict';
import type { HoldingScoreSnapshot, PortfolioCompanyOption } from '../types/portfolio';
import { buildDemoScreenerUniverse } from './screener';
import {
  buildDemoSeedPortfolios,
  calculateXirr,
  computePortfolioAnalytics,
  formatPortfolioHoldingsCsv,
  formatPortfolioTransactionsCsv,
  parsePortfolioCsvImport,
  toPortfolioCompanyOption,
  validateChronologicalLedgerSequence,
  validateTransactionPayload,
} from './portfolioEngine';

test('calculateXirr matches exact annualized compound return across irregular cash flows', () => {
  // Invest 100,000 on 2024-01-01, receive 121,000 on 2025-12-31 (~2 years = 10% CAGR)
  const xirr = calculateXirr([
    { date: '2024-01-01', amount: -100000 },
    { date: '2025-12-31', amount: 121000 },
  ]);
  assert.ok(xirr !== null);
  assert.ok(Math.abs(xirr - 10.0) < 0.15, `Expected ~10% XIRR, got ${xirr}`);

  // Single-sign flows must return null instead of guessing
  assert.equal(
    calculateXirr([
      { date: '2024-01-01', amount: -50000 },
      { date: '2025-01-01', amount: -20000 },
    ]),
    null,
  );
});

test('replay handles splits, bonuses, partial sells, brokerage, and dividends accurately', () => {
  const demoUniverse = buildDemoScreenerUniverse().map(toPortfolioCompanyOption);
  const companiesById = new Map<string, PortfolioCompanyOption>(
    demoUniverse.map((c) => [c.id, c]),
  );
  const scores = new Map<string, HoldingScoreSnapshot>([
    [
      'demo-persistent',
      {
        compositeScore: 81.5,
        rating: 'Strong',
        source: 'deterministic-live',
        scoredAt: '2026-11-26T00:00:00Z',
        dataCoveragePct: 96,
      },
    ],
  ]);

  const { transactions } = buildDemoSeedPortfolios();
  const persistentTxs = transactions.filter((t) => t.companyId === 'demo-persistent');

  // Buy 20 @ 4400 + 42 + 105 = 88,147 -> 2:1 split => 40 shares @ 2203.675
  // Sell 10 @ 5100 - 24 - 68 = 50,908 proceeds; cost removed = 22,036.75; realized = +28,871.25
  // Remaining: 30 shares, cost = 66,110.25, dividend = 960 - 96 = 864
  const summary = computePortfolioAnalytics({
    mode: 'demo',
    portfolioScopeId: 'demo-portfolio-satellite',
    portfolioScopeLabel: 'Midcap Satellite',
    transactions: persistentTxs,
    companiesById,
    scoresByCompanyId: scores,
    asOfDate: '2026-11-26',
  });

  assert.equal(summary.holdings.length, 1);
  const pos = summary.holdings[0];
  assert.equal(pos.quantity, 30);
  assert.ok(Math.abs(pos.investedCapitalInr - 66110.25) < 0.2);
  assert.ok(Math.abs(pos.realizedPlInr - 28871.25) < 0.2);
  assert.equal(pos.dividendIncomeInr, 864);
  assert.equal(pos.corporateActionsApplied, 1);
  assert.equal(pos.investmentScore.compositeScore, 81.5);
  assert.ok(pos.xirrPct !== null && pos.xirrPct > 0);
  assert.equal(summary.benchmarkComparison.status, 'available');
  assert.ok(summary.benchmarkComparison.benchmarkPmeXirrPct !== null);
});

test('missing market price is NEVER coerced to 0 and flags unpriced exposure clearly', () => {
  const demoUniverse = buildDemoScreenerUniverse().map(toPortfolioCompanyOption);
  const companiesById = new Map(demoUniverse.map((c) => [c.id, c]));

  const summary = computePortfolioAnalytics({
    mode: 'live',
    portfolioScopeId: 'p1',
    portfolioScopeLabel: 'Test Live Portfolio',
    transactions: [
      {
        id: 'tx-unpriced',
        portfolioId: 'p1',
        portfolioName: 'Test Live Portfolio',
        companyId: 'demo-missing-metrics',
        companyName: 'Bharat Precision Forgings Ltd.',
        tickerLabel: '543990',
        exchange: 'BSE',
        transactionType: 'BUY',
        transactionDate: '2025-05-10',
        quantity: 100,
        priceInr: 250,
        brokerageInr: 20,
        taxesAndChargesInr: 30,
        grossAmountInr: 25000,
        netCashFlowInr: -25050,
        splitRatioNumerator: null,
        splitRatioDenominator: null,
        notes: null,
        createdAt: '2025-05-10T10:00:00Z',
        isDemo: false,
      },
    ],
    companiesById,
    scoresByCompanyId: new Map(),
    asOfDate: '2026-11-26',
  });

  assert.equal(summary.hasUnpricedHoldings, true);
  assert.equal(summary.currentMarketValueInr, null);
  assert.equal(summary.unrealizedPlInr, null);
  assert.equal(summary.portfolioXirrPct, null);
  assert.equal(summary.holdings[0].currentPriceInr, null);
  assert.equal(summary.holdings[0].currentValueInr, null);
  assert.equal(summary.holdings[0].isPriceAvailable, false);
  assert.equal(summary.benchmarkComparison.status, 'unavailable');
});

test('validateChronologicalLedgerSequence rejects overselling or bonus on 0 shares', () => {
  const oversellErr = validateChronologicalLedgerSequence([
    {
      transactionType: 'BUY',
      transactionDate: '2025-01-10',
      createdAt: '2025-01-10T10:00:00Z',
      quantity: 10,
      splitRatioNumerator: null,
      splitRatioDenominator: null,
    },
    {
      transactionType: 'SELL',
      transactionDate: '2025-03-10',
      createdAt: '2025-03-10T10:00:00Z',
      quantity: 12,
      splitRatioNumerator: null,
      splitRatioDenominator: null,
    },
  ]);
  assert.ok(oversellErr && oversellErr.includes('exceeds available holding'));

  const bonusZeroErr = validateChronologicalLedgerSequence([
    {
      transactionType: 'BONUS',
      transactionDate: '2025-02-01',
      createdAt: '2025-02-01T10:00:00Z',
      quantity: null,
      splitRatioNumerator: 1,
      splitRatioDenominator: 1,
    },
  ]);
  assert.ok(bonusZeroErr && bonusZeroErr.includes('0 shares'));

  const badPayload = validateTransactionPayload({
    companyId: 'demo-tcs',
    exchange: 'NSE',
    transactionType: 'BUY',
    transactionDate: '2025-02-30', // invalid date
    quantity: -5,
    priceInr: 100,
  });
  assert.equal(badPayload.valid, false);
});

test('CSV import parser validates tickers/dates and CSV export neutralizes formula injection', () => {
  const demoUniverse = buildDemoScreenerUniverse().map(toPortfolioCompanyOption);
  const csvInput = [
    'ticker,exchange,type,date,quantity,price,brokerage,taxes,gross_amount,ratio,notes',
    'TCS,NSE,BUY,2025-01-15,10,3950,20,35,,,Initial buy',
    'UNKNOWN_CO,NSE,BUY,2025-01-15,5,100,0,0,,,Invalid ticker',
    '532268,BSE,DIVIDEND,2025-09-10,,,0,120,1200,,Annual dividend',
  ].join('\n');

  const preview = parsePortfolioCsvImport(csvInput, demoUniverse);
  assert.equal(preview.totalRows, 3);
  assert.equal(preview.validRowsCount, 2);
  assert.equal(preview.invalidRowsCount, 1);
  assert.equal(preview.rows[0].matchedCompanyId, 'demo-tcs');
  assert.equal(preview.rows[2].matchedCompanyId, 'demo-bse-accelya');

  const companiesById = new Map(demoUniverse.map((c) => [c.id, c]));
  const { portfolios, transactions } = buildDemoSeedPortfolios();
  const injectionTx = {
    ...transactions[0],
    notes: '=CMD|calc',
  };
  const txCsv = formatPortfolioTransactionsCsv([injectionTx], 'demo');
  assert.ok(txCsv.includes("'=CMD|calc"), 'Formula injection prefix must be neutralized');

  const analytics = computePortfolioAnalytics({
    mode: 'demo',
    portfolioScopeId: portfolios[0].id,
    portfolioScopeLabel: portfolios[0].name,
    transactions: transactions.filter((t) => t.portfolioId === portfolios[0].id),
    companiesById,
    scoresByCompanyId: new Map(),
  });
  const holdingsCsv = formatPortfolioHoldingsCsv(analytics, 'demo');
  assert.ok(holdingsCsv.includes('Tata Consultancy Services Ltd.'));
});
