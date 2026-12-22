import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDataHealthDashboard,
  resetMarketDataEngineStateForTesting,
  runPostUpdateRecalculationCascade,
  triggerProviderDomainSync,
  validateProviderSamplePayload,
} from './marketDataEngineService.ts';
import {
  resetOpportunityDeskStoreForTesting,
  runOpportunityDiscovery,
  sendWhatsAppOpportunityAlert,
  transitionOpportunityStatus,
} from './opportunityDeskService.ts';
import type { AuthenticatedPrincipal } from './supabaseAdmin.ts';

const OWNER_PRINCIPAL: AuthenticatedPrincipal = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'owner@investor360.test',
  provider: 'supabase',
};

const ENV_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'VITE_SUPABASE_URL',
  'NSE_QUOTE_FEED_URL',
  'BSE_QUOTE_FEED_URL',
  'NSE_BSE_FEED_URL',
  'NSE_DATA_API_URL',
  'NSE_DATA_API_KEY',
  'BSE_DATA_API_URL',
  'BSE_DATA_API_KEY',
  'FUNDAMENTALS_PROVIDER_URL',
  'FUNDAMENTALS_PROVIDER_API_KEY',
  'TRUEDATA_API_URL',
  'TRUEDATA_API_KEY',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
];

function withClearedProviderEnv(fn: () => Promise<void> | void): Promise<void> {
  const backup = new Map<string, string | undefined>();
  for (const key of ENV_KEYS) {
    backup.set(key, process.env[key]);
    delete process.env[key];
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [key, val] of backup.entries()) {
        if (val === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = val;
        }
      }
    });
}

test('marketDataEngineService rejects unauthenticated access across protected functions', async () => {
  await assert.rejects(() => getDataHealthDashboard(null), /UNAUTHORIZED_SERVICE_ROLE_ACCESS/);
  await assert.rejects(() => triggerProviderDomainSync(undefined), /UNAUTHORIZED_SERVICE_ROLE_ACCESS/);
  await assert.rejects(() => runPostUpdateRecalculationCascade(null), /UNAUTHORIZED_SERVICE_ROLE_ACCESS/);
});

test('getDataHealthDashboard and triggerProviderDomainSync report honest UNCONFIGURED state with zero fabricated usage/costs', async () => {
  resetMarketDataEngineStateForTesting();
  await withClearedProviderEnv(async () => {
    const dashboard = await getDataHealthDashboard(OWNER_PRINCIPAL);
    assert.equal(dashboard.engineStatus, 'UNCONFIGURED');
    assert.equal(dashboard.databaseConnected, false);
    assert.equal(dashboard.historyTargetYears, 10);
    assert.equal(dashboard.domainCoverage.length, 8);
    assert.ok(dashboard.providers.every((p) => p.connectivityStatus === 'UNCONFIGURED'));
    assert.ok(dashboard.apiUsageCosts.every((c) => c.requestsLast24h === 0 && c.billingStatus === 'UNCONFIGURED'));
    assert.equal(dashboard.publicationSafetyGate.allowed, false);
    assert.equal(dashboard.whatsappSafetyGate.allowed, false);

    const syncRes = await triggerProviderDomainSync(OWNER_PRINCIPAL, {
      domain: 'ALL',
      backfillYears: 10,
      incrementalOnly: true,
    });
    assert.equal(syncRes.status, 'UNCONFIGURED');
    assert.equal(syncRes.recordsAttempted, 0);
    assert.equal(syncRes.recordsUpdated, 0);
    assert.equal(syncRes.recalculation, null);

    const cascade = await runPostUpdateRecalculationCascade(OWNER_PRINCIPAL, {
      validatedUpdatesCount: 0,
    });
    assert.equal(cascade.status, 'SKIPPED_NO_VERIFIED_DATA');
    assert.equal(cascade.ratiosUpdated, 0);
    assert.equal(cascade.opportunityRankingsRefreshed, 0);
  });
});

test('validateProviderSamplePayload rejects invalid rows and deduplicates identical records', () => {
  const res = validateProviderSamplePayload('HISTORICAL_PRICES', [
    {
      isin: 'INE467B01029',
      nseSymbol: 'TCS',
      exchange: 'NSE',
      tradeDate: '2026-03-31',
      openInr: 3900,
      highInr: 3950,
      lowInr: 3890,
      closeInr: 3920,
      volume: 1000000,
      publishedAt: '2026-03-31T10:30:00.000Z',
      sourceName: 'UNIT_TEST',
    },
    {
      // Duplicate of first record
      isin: 'INE467B01029',
      nseSymbol: 'TCS',
      exchange: 'NSE',
      tradeDate: '2026-03-31',
      openInr: 3900,
      highInr: 3950,
      lowInr: 3890,
      closeInr: 3920,
      volume: 1000000,
      publishedAt: '2026-03-31T10:30:00.000Z',
      sourceName: 'UNIT_TEST',
    },
    {
      // Invalid negative close & inverted OHLC
      isin: 'INE009A01021',
      nseSymbol: 'INFY',
      exchange: 'NSE',
      tradeDate: '2026-03-31',
      openInr: 1500,
      highInr: 1400,
      lowInr: 1600,
      closeInr: -5,
      volume: 500000,
      publishedAt: '2026-03-31T10:30:00.000Z',
      sourceName: 'UNIT_TEST',
    },
  ]);

  assert.equal(res.validCount, 1);
  assert.equal(res.rejectedCount, 2);
  assert.equal(res.dedupHashes.length, 1);
  assert.ok(res.issues.some((i) => i.ruleCode === 'INVALID_CLOSE_PRICE'));
  assert.ok(res.issues.some((i) => i.ruleCode === 'OHLC_RANGE_ERROR'));
});

test('opportunityDeskService safety gates block publishing and WhatsApp alerts when data is unconsented, unconfigured, or unreliable', async () => {
  resetOpportunityDeskStoreForTesting();
  await withClearedProviderEnv(async () => {
    const discovered = await runOpportunityDiscovery(OWNER_PRINCIPAL, 'demo');
    assert.ok(discovered.opportunities.length > 0);
    const sample = discovered.opportunities[0]!;

    // Transitioning NEW -> UNDER_REVIEW succeeds with valid rationale
    const reviewed = await transitionOpportunityStatus(
      OWNER_PRINCIPAL,
      'demo',
      sample.id,
      {
        toStatus: 'UNDER_REVIEW',
        rationale: 'Analyst checking data reliability gate.',
      },
    );
    assert.ok(reviewed.opportunities.some((o) => o.id === sample.id && o.status === 'UNDER_REVIEW'));

    // WhatsApp alert never simulates delivery when consent/credentials are missing
    const waRes = await sendWhatsAppOpportunityAlert(OWNER_PRINCIPAL, 'demo', {
      opportunityId: sample.id,
      category: 'NEW_OPPORTUNITY',
      summaryLine: 'Test safety gate check',
    });
    assert.ok(
      waRes.log.status === 'BLOCKED_NO_CONSENT' ||
        waRes.log.status === 'UNCONFIGURED' ||
        waRes.log.status === 'FAILED',
    );
    assert.equal(waRes.log.providerMessageId, null);
  });
});
