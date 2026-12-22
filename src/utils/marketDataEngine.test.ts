import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCorporateActionsToPriceSeries,
  computeHistoricalWindowStartDate,
  computeRecordDedupHash,
  detectUnexplainedPriceJumps,
  evaluateDataSafetyGate,
  getProviderDefinition,
  MARKET_DATA_DOMAINS,
  PROVIDER_CATALOG,
  resolveProviderCredentials,
  TokenBucketRateLimiter,
  validateBenchmarkBar,
  validateDividendRecord,
  validateFinancialStatementRecord,
  validateHistoricalPriceBar,
  withRetryBackoff,
} from './marketDataEngine.ts';
import type { CorporateActionRecord, HistoricalPriceBar } from '../types/marketDataEngine.ts';

test('PROVIDER_CATALOG and MARKET_DATA_DOMAINS cover all 8 domains and report UNCONFIGURED when env missing', () => {
  assert.equal(MARKET_DATA_DOMAINS.length, 8);
  assert.equal(PROVIDER_CATALOG.length, 5);

  const nse = getProviderDefinition('NSE_DOTEX');
  assert.ok(nse);
  assert.equal(nse.requiresPaidLicense, true);

  const missingCheck = resolveProviderCredentials(nse, {});
  assert.equal(missingCheck.configured, false);
  assert.deepEqual(missingCheck.missingEnvVars, ['NSE_DATA_API_URL', 'NSE_DATA_API_KEY']);

  const partialCheck = resolveProviderCredentials(nse, { NSE_DATA_API_URL: 'https://example.com' });
  assert.equal(partialCheck.configured, false);
  assert.deepEqual(partialCheck.missingEnvVars, ['NSE_DATA_API_KEY']);

  const configuredCheck = resolveProviderCredentials(nse, {
    NSE_DATA_API_URL: 'https://example.com',
    NSE_DATA_API_KEY: 'test-key-placeholder',
  });
  assert.equal(configuredCheck.configured, true);
  assert.equal(configuredCheck.missingEnvVars.length, 0);
});

test('computeHistoricalWindowStartDate clamps history depth between 1 and 10 years', () => {
  const fixedNow = Date.parse('2026-06-15T12:00:00.000Z');
  assert.equal(computeHistoricalWindowStartDate(10, fixedNow), '2016-06-15');
  assert.equal(computeHistoricalWindowStartDate(25, fixedNow), '2016-06-15');
  assert.equal(computeHistoricalWindowStartDate(0, fixedNow), '2025-06-15');
  assert.equal(computeHistoricalWindowStartDate(5, fixedNow), '2021-06-15');
});

test('TokenBucketRateLimiter consumes, exhausts, and refills tokens accurately', () => {
  const limiter = new TokenBucketRateLimiter(60, 0);
  assert.equal(limiter.getAvailableTokens(), 60);
  assert.equal(limiter.tryConsume(60, 0), true);
  assert.equal(limiter.tryConsume(1, 0), false);
  assert.equal(limiter.tryConsume(1, 1_000), true);
  assert.equal(limiter.tryConsume(1, 1_000), false);
});

test('withRetryBackoff retries transient errors and aborts immediately on 401/403', async () => {
  let calls = 0;
  const sleepCalls: number[] = [];
  const res = await withRetryBackoff(
    async () => {
      calls += 1;
      if (calls < 3) throw new Error('503 Service Unavailable');
      return 'ok';
    },
    { maxRetries: 3, baseDelayMs: 10, sleepFn: async (ms) => { sleepCalls.push(ms); } },
  );
  assert.equal(res.result, 'ok');
  assert.equal(res.attempts, 3);
  assert.equal(sleepCalls.length, 2);

  let authCalls = 0;
  await assert.rejects(
    () =>
      withRetryBackoff(
        async () => {
          authCalls += 1;
          throw new Error('HTTP 401 Unauthorized');
        },
        { maxRetries: 3, baseDelayMs: 10, sleepFn: async () => undefined },
      ),
    /401/,
  );
  assert.equal(authCalls, 1);
});

test('computeRecordDedupHash is deterministic and normalizes whitespace and casing', () => {
  const h1 = computeRecordDedupHash(['NSE', 'INE467B01029', '2026-03-31']);
  const h2 = computeRecordDedupHash([' nse ', 'ine467b01029', '2026-03-31']);
  const h3 = computeRecordDedupHash(['BSE', 'INE467B01029', '2026-03-31']);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.equal(h1.length, 64);
});

test('validateFinancialStatementRecord catches balance sheet mismatches, negative values, missing dates, and old FY warnings', () => {
  const invalid = validateFinancialStatementRecord(
    {
      entityKey: 'TCS',
      fiscalYear: 'FY2026',
      accountingBasis: 'CONSOLIDATED',
      revenueCr: -100,
      patCr: 500,
      totalAssetsCr: 1000,
      totalLiabilitiesCr: 400,
      totalEquityCr: 400,
      totalDebtCr: -10,
      sharesOutstandingCr: 0,
      publishedAt: null,
      sourceName: 'UNIT_TEST',
    },
    2017,
  );
  assert.equal(invalid.valid, false);
  const codes = new Set(invalid.issues.map((i) => i.ruleCode));
  assert.ok(codes.has('MISSING_PUBLICATION_DATE'));
  assert.ok(codes.has('NEGATIVE_REVENUE'));
  assert.ok(codes.has('NEGATIVE_DEBT'));
  assert.ok(codes.has('INVALID_SHARE_COUNT'));
  assert.ok(codes.has('BALANCE_SHEET_MISMATCH'));

  const oldValid = validateFinancialStatementRecord(
    {
      entityKey: 'INFY',
      fiscalYear: 'FY2014',
      accountingBasis: 'CONSOLIDATED',
      revenueCr: 50000,
      patCr: 10000,
      totalAssetsCr: 60000,
      totalLiabilitiesCr: 15000,
      totalEquityCr: 45000,
      totalDebtCr: 0,
      sharesOutstandingCr: 410,
      publishedAt: '2014-05-15T10:00:00.000Z',
      sourceName: 'UNIT_TEST',
    },
    2017,
  );
  assert.equal(oldValid.valid, true);
  assert.equal(oldValid.issues.length, 1);
  assert.equal(oldValid.issues[0].ruleCode, 'OUTSIDE_10Y_WINDOW');
  assert.equal(oldValid.issues[0].severity, 'WARNING');
});

test('validateHistoricalPriceBar, validateBenchmarkBar, and validateDividendRecord enforce data integrity', () => {
  const badBar: HistoricalPriceBar = {
    isin: 'INE467B01029',
    nseSymbol: 'TCS',
    bseScripCode: null,
    exchange: 'NSE',
    tradeDate: '2026-03-31',
    openInr: 100,
    highInr: 90,
    lowInr: 110,
    closeInr: -5,
    adjustedCloseInr: null,
    volume: -10,
    sourceName: 'UNIT_TEST',
    publishedAt: '',
    ingestedAt: '2026-03-31T10:00:00.000Z',
  };
  const barRes = validateHistoricalPriceBar(badBar, '2016-03-31');
  assert.equal(barRes.valid, false);
  const barCodes = new Set(barRes.issues.map((i) => i.ruleCode));
  assert.ok(barCodes.has('INVALID_CLOSE_PRICE'));
  assert.ok(barCodes.has('OHLC_RANGE_ERROR'));
  assert.ok(barCodes.has('NEGATIVE_VOLUME'));
  assert.ok(barCodes.has('MISSING_TIMESTAMP'));

  const benchRes = validateBenchmarkBar({
    indexSymbol: '',
    exchange: 'NSE',
    tradeDate: 'bad-date',
    openLevel: null,
    highLevel: null,
    lowLevel: null,
    closeLevel: 0,
    peRatio: null,
    pbRatio: null,
    dividendYieldPct: null,
    sourceName: 'UNIT_TEST',
    publishedAt: '2026-03-31T10:00:00.000Z',
    ingestedAt: '2026-03-31T10:00:00.000Z',
  });
  assert.equal(benchRes.valid, false);
  assert.equal(benchRes.issues.length, 3);

  const divRes = validateDividendRecord({
    isin: 'INE467B01029',
    nseSymbol: 'TCS',
    bseScripCode: null,
    exchange: 'NSE',
    exDate: '2026/03/31',
    recordDate: null,
    dividendType: 'FINAL',
    dividendPerShareInr: -2,
    faceValueInr: 1,
    sourceName: 'UNIT_TEST',
    publishedAt: '2026-03-31T10:00:00.000Z',
    ingestedAt: '2026-03-31T10:00:00.000Z',
  });
  assert.equal(divRes.valid, false);
  assert.equal(divRes.issues.length, 2);
});

test('applyCorporateActionsToPriceSeries adjusts pre-action bars for splits and bonuses and suppresses false jump warnings', () => {
  const bars: HistoricalPriceBar[] = [
    {
      isin: 'INE001A01036',
      nseSymbol: 'SAMPLE',
      bseScripCode: null,
      exchange: 'NSE',
      tradeDate: '2024-01-01',
      openInr: 1000,
      highInr: 1000,
      lowInr: 1000,
      closeInr: 1000,
      adjustedCloseInr: null,
      volume: 1000,
      sourceName: 'TEST',
      publishedAt: '2024-01-01T10:00:00.000Z',
      ingestedAt: '2024-01-01T10:00:00.000Z',
    },
    {
      isin: 'INE001A01036',
      nseSymbol: 'SAMPLE',
      bseScripCode: null,
      exchange: 'NSE',
      tradeDate: '2024-06-01',
      openInr: 500,
      highInr: 500,
      lowInr: 500,
      closeInr: 500,
      adjustedCloseInr: null,
      volume: 2000,
      sourceName: 'TEST',
      publishedAt: '2024-06-01T10:00:00.000Z',
      ingestedAt: '2024-06-01T10:00:00.000Z',
    },
    {
      isin: 'INE001A01036',
      nseSymbol: 'SAMPLE',
      bseScripCode: null,
      exchange: 'NSE',
      tradeDate: '2025-01-01',
      openInr: 100,
      highInr: 100,
      lowInr: 100,
      closeInr: 100,
      adjustedCloseInr: null,
      volume: 10000,
      sourceName: 'TEST',
      publishedAt: '2025-01-01T10:00:00.000Z',
      ingestedAt: '2025-01-01T10:00:00.000Z',
    },
  ];
  const actions: CorporateActionRecord[] = [
    {
      isin: 'INE001A01036',
      nseSymbol: 'SAMPLE',
      bseScripCode: null,
      exchange: 'NSE',
      actionType: 'BONUS',
      exDate: '2024-06-01',
      ratioNumerator: 2,
      ratioDenominator: 1,
      description: '1:1 Bonus',
      sourceName: 'TEST',
      publishedAt: '2024-05-01T10:00:00.000Z',
      ingestedAt: '2024-05-01T10:00:00.000Z',
    },
    {
      isin: 'INE001A01036',
      nseSymbol: 'SAMPLE',
      bseScripCode: null,
      exchange: 'NSE',
      actionType: 'SPLIT',
      exDate: '2025-01-01',
      ratioNumerator: 5,
      ratioDenominator: 1,
      description: '10-to-2 Split',
      sourceName: 'TEST',
      publishedAt: '2024-12-01T10:00:00.000Z',
      ingestedAt: '2024-12-01T10:00:00.000Z',
    },
  ];

  const adjusted = applyCorporateActionsToPriceSeries(bars, actions);
  assert.equal(adjusted[0].adjustedCloseInr, 100);
  assert.equal(adjusted[1].adjustedCloseInr, 100);
  assert.equal(adjusted[2].adjustedCloseInr, 100);
  assert.equal(detectUnexplainedPriceJumps(adjusted, actions).length, 0);

  // An unexplained 60% drop with no corporate action emits a warning
  const spiked: HistoricalPriceBar[] = [
    ...adjusted,
    {
      ...adjusted[2],
      tradeDate: '2025-02-01',
      closeInr: 180,
      adjustedCloseInr: 180,
    },
  ];
  const warnings = detectUnexplainedPriceJumps(spiked, actions);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].ruleCode, 'UNEXPLAINED_PRICE_JUMP');
});

test('evaluateDataSafetyGate blocks missing, stale, low-coverage, or critical-issue data and allows fresh verified data', () => {
  const nowMs = Date.parse('2026-06-15T12:00:00.000Z');

  const blocked = evaluateDataSafetyGate({
    action: 'PUBLISH_OPPORTUNITY',
    price: null,
    priceDataTier: 'UNAVAILABLE',
    marketDataUpdatedAt: '2026-05-01T00:00:00.000Z',
    dataCoveragePct: 15,
    criticalValidationIssuesCount: 2,
    nowMs,
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.blockers.length, 5);
  assert.equal(blocked.freshnessStatus, 'FAILED');

  const allowed = evaluateDataSafetyGate({
    action: 'SEND_WHATSAPP_ALERT',
    price: 3920.5,
    priceDataTier: 'DELAYED',
    marketDataUpdatedAt: '2026-06-15T06:00:00.000Z',
    dataCoveragePct: 85,
    criticalValidationIssuesCount: 0,
    nowMs,
  });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.blockers.length, 0);
  assert.equal(allowed.freshnessStatus, 'FRESH');
});
