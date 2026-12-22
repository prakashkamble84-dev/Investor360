import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { isBlockedInternalHostname, validateVerifiedFeedUrl } from '../utils/ingestionEngine.ts';
import { SlidingWindowRateLimiter } from '../utils/platformRbacEngine.ts';
import { computePortfolioAnalytics } from '../utils/portfolioEngine.ts';
import { extractReportedBenchmarks } from '../utils/valuationEngine.ts';
import { verifyMetaWebhookSignature } from '../utils/whatsappAutomationEngine.ts';
import type { OpportunityCategory } from '../types/opportunityDesk.ts';
import type { PortfolioCompanyOption } from '../types/portfolio.ts';
import {
  enqueueNotificationJob,
  getWhatsAppAutomationDashboard,
  handleIncomingMetaWebhook,
  resetWhatsAppAutomationStoreForTesting,
  updateAutomationPreferences,
  updateAutomationSettings,
} from './whatsappAutomationService.ts';
import {
  getAdminControlCentreDashboard,
  PlatformRbacError,
  recordUserConsent,
  resetPlatformRbacStoreForTesting,
} from './platformRbacService.ts';
import type { AuthenticatedPrincipal } from './supabaseAdmin.ts';

const OWNER_A: AuthenticatedPrincipal = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'owner-a@investor360.test',
  provider: 'supabase',
};

const OWNER_B: AuthenticatedPrincipal = {
  id: '00000000-0000-4000-8000-00000000000b',
  email: 'owner-b@investor360.test',
  provider: 'supabase',
};

test('verifyMetaWebhookSignature returns false without throwing on 64 non-hex chars', () => {
  const payload = JSON.stringify({ entry: [] });
  const nonHex64 = 'z'.repeat(64);
  assert.equal(verifyMetaWebhookSignature(payload, `sha256=${nonHex64}`, 'secret-key'), false);

  const shortHex = 'abcd1234';
  assert.equal(verifyMetaWebhookSignature(payload, `sha256=${shortHex}`, 'secret-key'), false);

  const validSig = crypto.createHmac('sha256', 'secret-key').update(payload).digest('hex');
  assert.equal(verifyMetaWebhookSignature(payload, `sha256=${validSig}`, 'secret-key'), true);
});

test('isBlockedInternalHostname blocks IPv4-mapped IPv6 and obfuscated numeric loopbacks', () => {
  assert.equal(isBlockedInternalHostname('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedInternalHostname('::ffff:7f00:1'), true);
  assert.equal(isBlockedInternalHostname('0:0:0:0:0:ffff:127.0.0.1'), true);
  assert.equal(isBlockedInternalHostname('2130706433'), true);
  assert.equal(isBlockedInternalHostname('0x7f000001'), true);
  assert.equal(isBlockedInternalHostname('::'), true);
  assert.equal(isBlockedInternalHostname('0.0.0.1'), true);

  assert.equal(validateVerifiedFeedUrl('https://[::ffff:127.0.0.1]/quotes').valid, false);
  assert.equal(validateVerifiedFeedUrl('https://2130706433/quotes').valid, false);
  assert.equal(validateVerifiedFeedUrl('https://api.nseindia.com/quotes').valid, true);
});

test('handleIncomingMetaWebhook isolates delivery statuses and STOP commands to the owning user', () => {
  resetWhatsAppAutomationStoreForTesting();
  const prevSecret = process.env.WHATSAPP_APP_SECRET;
  process.env.WHATSAPP_APP_SECRET = 'wh-test-secret';

  try {
    updateAutomationPreferences(OWNER_A, {
      optedIn: true,
      consentAccepted: true,
      phoneNumber: '+919876543210',
      preferredLanguage: 'en',
      frequency: 'DAILY',
      enabledEventTypes: ['DAILY_MARKET_BRIEFING'],
      enabledOpportunityCategories: [
        'LONG_TERM_COMPOUNDERS',
        'INVALID_CATEGORY' as unknown as OpportunityCategory,
      ],
      quietHoursStartIst: '22:00',
      quietHoursEndIst: '07:30',
      allowCriticalDuringQuietHours: true,
    });
    updateAutomationPreferences(OWNER_B, {
      optedIn: true,
      consentAccepted: true,
      phoneNumber: '+919999900000',
      preferredLanguage: 'en',
      frequency: 'DAILY',
      enabledEventTypes: ['DAILY_MARKET_BRIEFING'],
      enabledOpportunityCategories: [],
      quietHoursStartIst: '22:00',
      quietHoursEndIst: '07:30',
      allowCriticalDuringQuietHours: true,
    });

    // Invalid category stripped by allowlist
    const dashA = getWhatsAppAutomationDashboard(OWNER_A);
    assert.deepEqual(dashA.preferences.enabledOpportunityCategories, ['LONG_TERM_COMPOUNDERS']);

    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    id: 'wamid.stop.1',
                    from: '919876543210',
                    text: { body: 'STOP' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const rawBody = JSON.stringify(payload);
    const sig = crypto.createHmac('sha256', 'wh-test-secret').update(rawBody).digest('hex');

    const result = handleIncomingMetaWebhook({
      rawBody,
      signatureHeader: `sha256=${sig}`,
      payload,
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.stopCommandsProcessed, 1);
    }

    const afterA = getWhatsAppAutomationDashboard(OWNER_A);
    const afterB = getWhatsAppAutomationDashboard(OWNER_B);
    assert.equal(afterA.preferences.optedIn, false);
    assert.equal(afterA.webhookEvents.length, 1);
    assert.equal(afterB.preferences.optedIn, true);
    assert.equal(afterB.webhookEvents.length, 0);
  } finally {
    if (prevSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
    else process.env.WHATSAPP_APP_SECRET = prevSecret;
  }
});

test('whatsappAutomation allows retrying after prior BLOCKED_NO_CONSENT once user opts in', () => {
  resetWhatsAppAutomationStoreForTesting();
  updateAutomationSettings(OWNER_A, { masterKillSwitch: false, sandboxMode: true });

  const first = enqueueNotificationJob(OWNER_A, {
    summary: {
      eventType: 'DAILY_MARKET_BRIEFING',
      symbol: 'NIFTY50',
      headline: 'Morning briefing',
      keyFacts: ['NIFTY flat'],
      keyRisks: ['Macro volatility'],
      dataAsOfIso: new Date().toISOString(),
      researchPath: '#/dashboard',
      researchApproved: true,
      dataVerifiedAndFresh: true,
    },
    scheduledForIso: '2026-12-20T09:00:00.000Z',
  });
  assert.equal(first.status, 'BLOCKED_NO_CONSENT');

  updateAutomationPreferences(OWNER_A, {
    optedIn: true,
    consentAccepted: true,
    phoneNumber: '+919876543210',
    preferredLanguage: 'en',
    frequency: 'DAILY',
    enabledEventTypes: ['DAILY_MARKET_BRIEFING'],
    enabledOpportunityCategories: [],
    quietHoursStartIst: '22:00',
    quietHoursEndIst: '07:30',
    allowCriticalDuringQuietHours: true,
  });

  const second = enqueueNotificationJob(OWNER_A, {
    summary: {
      eventType: 'DAILY_MARKET_BRIEFING',
      symbol: 'NIFTY50',
      headline: 'Morning briefing',
      keyFacts: ['NIFTY flat'],
      keyRisks: ['Macro volatility'],
      dataAsOfIso: new Date().toISOString(),
      researchPath: '#/dashboard',
      researchApproved: true,
      dataVerifiedAndFresh: true,
    },
    scheduledForIso: '2026-12-20T09:00:00.000Z',
  });
  assert.notEqual(second.status, 'DEDUPLICATED');
  assert.equal(second.status, 'SANDBOX_HELD');
});

test('platformRbacService reflects live kill switch and rejects invalid consentType', () => {
  resetPlatformRbacStoreForTesting();
  resetWhatsAppAutomationStoreForTesting();

  updateAutomationSettings(OWNER_A, { masterKillSwitch: false, sandboxMode: true });
  const dash = getAdminControlCentreDashboard(OWNER_A);
  assert.equal(dash.platformHealthSummary.whatsappKillSwitchOn, false);

  assert.throws(
    () =>
      recordUserConsent(OWNER_A, {
        consentType: 'INVALID_CONSENT' as never,
        policyVersion: '1.0',
        granted: true,
        consentText: 'test',
      }),
    (err: unknown) => err instanceof PlatformRbacError && err.code === 'INVALID_CONSENT_TYPE',
  );
});

test('SlidingWindowRateLimiter bounds stored keys to maxEntries', () => {
  const limiter = new SlidingWindowRateLimiter(5, 60_000, 3);
  limiter.check('ip-1', 1000);
  limiter.check('ip-2', 1001);
  limiter.check('ip-3', 1002);
  limiter.check('ip-4', 1003);
  const size = (limiter as unknown as { hits: Map<string, number[]> }).hits.size;
  assert.equal(size, 3);
});

test('computePortfolioAnalytics marks sector marketValueInr null when any sector holding lacks price', () => {
  const companiesById = new Map<string, PortfolioCompanyOption>([
    [
      'c1',
      {
        id: 'c1',
        isin: 'INE001A01001',
        nseSymbol: 'AAA',
        bseScripCode: null,
        primaryExchange: 'NSE',
        companyName: 'AAA Ltd',
        sector: 'IT',
        industry: 'Software',
        lastPriceInr: 1000,
        priceDataTier: 'LIVE',
        marketDataSource: 'NSE',
        marketDataUpdatedAt: '2026-12-20T10:00:00Z',
        debtToEquity: 0.1,
        isDemo: false,
      },
    ],
    [
      'c2',
      {
        id: 'c2',
        isin: 'INE002A01002',
        nseSymbol: 'BBB',
        bseScripCode: null,
        primaryExchange: 'NSE',
        companyName: 'BBB Ltd',
        sector: 'IT',
        industry: 'Software',
        lastPriceInr: null,
        priceDataTier: 'UNAVAILABLE',
        marketDataSource: null,
        marketDataUpdatedAt: null,
        debtToEquity: 0.1,
        isDemo: false,
      },
    ],
  ]);

  const analytics = computePortfolioAnalytics({
    mode: 'live',
    portfolioScopeId: 'p1',
    portfolioScopeLabel: 'Test Portfolio',
    companiesById,
    transactions: [
      {
        id: 't1',
        portfolioId: 'p1',
        portfolioName: 'Test Portfolio',
        companyId: 'c1',
        companyName: 'AAA Ltd',
        tickerLabel: 'AAA',
        exchange: 'NSE',
        transactionType: 'BUY',
        transactionDate: '2025-01-10',
        quantity: 10,
        priceInr: 800,
        brokerageInr: 0,
        taxesAndChargesInr: 0,
        grossAmountInr: 8000,
        netCashFlowInr: -8000,
        splitRatioNumerator: null,
        splitRatioDenominator: null,
        notes: null,
        createdAt: '2025-01-10T10:00:00Z',
        isDemo: false,
      },
      {
        id: 't2',
        portfolioId: 'p1',
        portfolioName: 'Test Portfolio',
        companyId: 'c2',
        companyName: 'BBB Ltd',
        tickerLabel: 'BBB',
        exchange: 'NSE',
        transactionType: 'BUY',
        transactionDate: '2025-01-10',
        quantity: 5,
        priceInr: 500,
        brokerageInr: 0,
        taxesAndChargesInr: 0,
        grossAmountInr: 2500,
        netCashFlowInr: -2500,
        splitRatioNumerator: null,
        splitRatioDenominator: null,
        notes: null,
        createdAt: '2025-01-10T10:00:00Z',
        isDemo: false,
      },
    ],
    scoresByCompanyId: new Map(),
    asOfDate: '2026-12-20',
  });

  const itSector = analytics.sectorAllocations.find((s) => s.label === 'IT');
  assert.ok(itSector);
  assert.equal(itSector.marketValueInr, null);
  assert.equal(itSector.allocationPct, null);
});

test('extractReportedBenchmarks pairs FCF and PAT years and uses primaryStmt CFO-CapEx fallback', () => {
  const mkAnnual = (
    fy: string,
    patCr: number | null,
    fcfCr: number | null,
    cfoCr: number | null,
    capexCr: number | null,
  ) => ({
    id: fy,
    companyId: 'c1',
    fiscalYear: fy,
    periodType: 'ANNUAL' as const,
    periodLabel: fy,
    accountingBasis: 'CONSOLIDATED' as const,
    reportingPeriodEnd: `${fy.slice(2)}-03-31`,
    revenueCr: 1000,
    ebitdaCr: 250,
    ebitCr: 200,
    patCr,
    epsInr: null,
    cfoCr,
    capexCr,
    freeCashFlowCr: fcfCr,
    totalDebtCr: 0,
    cashAndEquivalentsCr: 100,
    netDebtCr: -100,
    shareholdersEquityCr: null,
    workingCapitalCr: null,
    sharesOutstandingCr: 10,
    roePct: null,
    rocePct: null,
    ebitdaMarginPct: 25,
    ebitMarginPct: 20,
    netMarginPct: patCr !== null ? (patCr / 1000) * 100 : null,
    debtToEquity: 0,
    cfoToPatRatio: null,
    workingCapitalPctOfRevenue: null,
    revenueYoYPct: null,
    ebitdaYoYPct: null,
    patYoYPct: null,
    epsYoYPct: null,
    sourceFilingRef: 'Ind AS',
    updatedAt: '2026-06-01T00:00:00Z',
  });

  const annuals = [
    mkAnnual('FY2022', 100, 80, 120, 40),
    mkAnnual('FY2023', 100, 80, 120, 40),
    mkAnnual('FY2024', 100, 80, 120, 40),
    // Missing FCF in FY2025 must NOT inflate pat5YSum denominator
    mkAnnual('FY2025', 500, null, null, null),
  ];

  const primary = {
    ...mkAnnual('FY2026', 150, null, 220, -60),
    periodType: 'TTM' as const,
    periodLabel: 'TTM Q4 FY26',
  };

  const bench = extractReportedBenchmarks(annuals, primary, []);
  assert.equal(bench.historicalFcfConversion5YPct, 80);
  assert.equal(bench.reportedFcfCr, 160);
});
