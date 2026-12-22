import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  adjustEntryPriceForCorporateActions,
  canDeleteOpportunity,
  classifyOpportunityRisk,
  collectDataWarningsAndMissing,
  computeCandidateRankScore,
  computeOpportunityPerformance,
  DEFAULT_DISCOVERY_CONFIG,
  discoverAndRankOpportunities,
  OPPORTUNITY_CATEGORIES,
  summarizeOpportunityPerformance,
  validateDiscoveryConfig,
  validateOpportunityTransition,
  type OpportunityCandidateInput,
} from './opportunityDeskEngine.ts';
import {
  buildWhatsAppTemplatePayload,
  canSendWhatsAppNotification,
  DEFAULT_WHATSAPP_CONSENT_TEXT,
  getWhatsAppPlatformConfigStatus,
  maskPhoneNumber,
  normalizeE164Phone,
} from './whatsappEngine.ts';

function makeCandidate(overrides: Partial<OpportunityCandidateInput> = {}): OpportunityCandidateInput {
  return {
    companyId: 'cmp_tcs',
    isin: 'INE467B01029',
    nseSymbol: 'TCS',
    bseScripCode: '532540',
    primaryExchange: 'NSE',
    companyName: 'Tata Consultancy Services Ltd',
    sector: 'Information Technology',
    industry: 'IT Services',
    marketCapCr: 1400000,
    marketCapCategory: 'Large Cap',
    lastPriceInr: 3900,
    peRatio: 26,
    pbRatio: 12,
    roePct: 48,
    rocePct: 60,
    debtToEquity: 0.08,
    revenueGrowthPct: 16,
    profitGrowthPct: 22,
    priceDataTier: 'LIVE',
    marketDataSource: 'NSE_OFFICIAL',
    marketDataUpdatedAt: new Date().toISOString(),
    fundamentalSource: 'IND_AS_FILINGS',
    fundamentalUpdatedAt: new Date().toISOString(),
    fiscalYear: 'FY2026',
    accountingBasis: 'CONSOLIDATED',
    annualStatementsCount: 10,
    hasPositiveFcf: true,
    fcfConversionPct: 92,
    promoterPledgedPct: 0,
    governanceRedFlags: [],
    recentCatalystHeadlines: ['Q4 FY26 net profit up 14% YoY; board approved dividend'],
    hasVerifiedDividendEvent: true,
    hasRecentMaterialEvent: true,
    hasTurnaroundSignal: false,
    scores: {
      businessQualityScore: 86,
      financialStrengthScore: 90,
      valuationAttractivenessScore: 68,
      compositeScore: 82,
      dataCoveragePct: 90,
      totalPenaltyPoints: 0,
      ratingLabel: 'Strong Candidate',
    },
    valuation: {
      methodology: 'DCF',
      intrinsicValueLowInr: 4100,
      intrinsicValueBaseInr: 4600,
      intrinsicValueHighInr: 5200,
      marginOfSafetyPct: 15.2,
      verdict: 'UNDERVALUED',
    },
    corporateActions: [],
    isDemo: true,
    ...overrides,
  };
}

describe('Opportunity Desk deterministic discovery engine', () => {
  it('registers all 7 required opportunity categories with default horizons', () => {
    const ids = OPPORTUNITY_CATEGORIES.map((c) => c.id);
    assert.deepEqual(ids, [
      'SHORT_TERM',
      'SWING',
      'LONG_TERM_COMPOUNDERS',
      'MULTIBAGGER_WATCHLIST',
      'UNDERVALUED',
      'DIVIDEND',
      'TURNAROUND',
    ]);
    for (const id of ids) {
      assert.ok(DEFAULT_DISCOVERY_CONFIG.defaultHorizons[id]);
    }
  });

  it('validates discovery configuration bounds strictly', () => {
    const valid = validateDiscoveryConfig({
      exchangeScope: 'NSE',
      minMarketCapCr: 1000,
      maxDebtToEquity: 1.0,
      minDataCoveragePct: 50,
      stalePriceAfterDays: 5,
      minMarginOfSafetyPct: 15,
      benchmarkSymbol: 'NIFTY 50',
    });
    assert.equal(valid.valid, true);

    const invalid = validateDiscoveryConfig({
      maxDebtToEquity: -2,
      minDataCoveragePct: 150,
    });
    assert.equal(invalid.valid, false);
  });

  it('ranks higher-quality, stronger-MoS candidates deterministically ahead of weaker ones', () => {
    const strong = makeCandidate({ companyId: 'cmp_strong', nseSymbol: 'STRONG' });
    const weak = makeCandidate({
      companyId: 'cmp_weak',
      nseSymbol: 'WEAK',
      roePct: 9,
      rocePct: 11,
      debtToEquity: 1.4,
      scores: {
        businessQualityScore: 42,
        financialStrengthScore: 40,
        valuationAttractivenessScore: 35,
        compositeScore: 39,
        dataCoveragePct: 45,
        totalPenaltyPoints: 12,
        ratingLabel: 'Watchlist Only',
      },
      valuation: {
        methodology: 'DCF',
        intrinsicValueLowInr: 2000,
        intrinsicValueBaseInr: 2200,
        intrinsicValueHighInr: 2400,
        marginOfSafetyPct: -25,
        verdict: 'OVERVALUED',
      },
    });

    const strongDiscovered = discoverAndRankOpportunities([strong], DEFAULT_DISCOVERY_CONFIG).find(
      (r) => r.category === 'UNDERVALUED',
    );
    const weakDiscovered = discoverAndRankOpportunities([weak], DEFAULT_DISCOVERY_CONFIG).find(
      (r) => r.category === 'UNDERVALUED',
    );
    assert.ok(strongDiscovered);
    assert.ok(weakDiscovered);
    const strongScore = computeCandidateRankScore(
      strong,
      strongDiscovered.criterionChecks,
      strongDiscovered.dataWarnings,
    );
    const weakScore = computeCandidateRankScore(
      weak,
      weakDiscovered.criterionChecks,
      weakDiscovered.dataWarnings,
    );
    assert.ok(strongScore > weakScore);

    const firstRun = discoverAndRankOpportunities([weak, strong], DEFAULT_DISCOVERY_CONFIG);
    const secondRun = discoverAndRankOpportunities([strong, weak], DEFAULT_DISCOVERY_CONFIG);
    assert.deepEqual(
      firstRun.map((r) => `${r.companyId}:${r.category}:${r.rankScore}`),
      secondRun.map((r) => `${r.companyId}:${r.category}:${r.rankScore}`),
    );
  });

  it('never fabricates missing fields and flags stale price data explicitly', () => {
    const staleDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString();
    const missing = makeCandidate({
      lastPriceInr: null,
      peRatio: null,
      marketDataUpdatedAt: staleDate,
      priceDataTier: 'UNAVAILABLE',
      scores: {
        businessQualityScore: null,
        financialStrengthScore: null,
        valuationAttractivenessScore: null,
        compositeScore: null,
        dataCoveragePct: 20,
        totalPenaltyPoints: 0,
        ratingLabel: null,
      },
      valuation: {
        methodology: null,
        intrinsicValueLowInr: null,
        intrinsicValueBaseInr: null,
        intrinsicValueHighInr: null,
        marginOfSafetyPct: null,
        verdict: 'UNAVAILABLE',
      },
    });

    const { warnings, missingFields } = collectDataWarningsAndMissing(
      missing,
      DEFAULT_DISCOVERY_CONFIG,
      'SHORT_TERM',
    );
    assert.ok(missingFields.length >= 2);
    assert.ok(warnings.some((w) => w.code === 'PRICE_UNAVAILABLE' || w.code === 'STALE_PRICE'));
  });

  it('escalates risk classification on governance red flags, high pledge, and leverage', () => {
    const risky = makeCandidate({
      debtToEquity: 2.4,
      promoterPledgedPct: 38,
      governanceRedFlags: ['Auditor resignation in FY26'],
    });
    const res = classifyOpportunityRisk(risky, 'TURNAROUND', 0);
    assert.ok(res.riskLevel === 'HIGH' || res.riskLevel === 'VERY_HIGH');
    assert.ok(res.riskReasons.length >= 2);
  });

  it('enforces approval workflow transitions and blocks deleting published ideas', () => {
    assert.equal(validateOpportunityTransition('NEW', 'ACTIVE', 'Verified strong cash flows and MoS.').valid, true);
    assert.equal(validateOpportunityTransition('NEW', 'ACTIVE', 'ok').valid, false);
    assert.equal(validateOpportunityTransition('NEW', 'EXITED', 'Cannot exit unpublished draft').valid, false);
    assert.equal(validateOpportunityTransition('EXITED', 'ACTIVE', 'Must move under review first').valid, false);
    assert.equal(canDeleteOpportunity({ isPublished: false }), true);
    assert.equal(canDeleteOpportunity({ isPublished: true }), false);
  });
});

describe('Opportunity Desk performance tracking and corporate actions', () => {
  it('adjusts entry price accurately for splits and bonuses after publication', () => {
    const split = adjustEntryPriceForCorporateActions(1000, '2026-01-01T00:00:00.000Z', [
      {
        actionType: 'SPLIT',
        effectiveDate: '2026-03-01',
        ratioNumerator: 2,
        ratioDenominator: 1,
        note: '2:1 stock split',
      },
    ]);
    assert.equal(split.adjustedEntryPriceInr, 500);
    assert.equal(split.applied.length, 1);

    const bonus = adjustEntryPriceForCorporateActions(1000, '2026-01-01T00:00:00.000Z', [
      {
        actionType: 'BONUS',
        effectiveDate: '2026-03-01',
        ratioNumerator: 1,
        ratioDenominator: 1,
        note: '1:1 bonus issue',
      },
    ]);
    assert.equal(bonus.adjustedEntryPriceInr, 500);
  });

  it('distinguishes realized vs unrealized returns and reports unavailable benchmark honestly', () => {
    const realized = computeOpportunityPerformance(
      {
        status: 'EXITED',
        isPublished: true,
        originalEntryPriceInr: 1000,
        originalPublishedAt: '2026-01-01T00:00:00.000Z',
        originalBenchmarkPrice: 22000,
        lastPriceInr: 1300,
        exitPriceInr: 1200,
        exitedAt: '2026-06-01T00:00:00.000Z',
        exitBenchmarkPrice: 23100,
        corporateActions: [],
      },
      'NIFTY 50',
      null,
    );
    assert.equal(realized.performanceType, 'REALIZED');
    assert.equal(realized.absoluteReturnPct, 20);
    assert.equal(realized.benchmarkReturnPct, 5);
    assert.equal(realized.alphaVsBenchmarkPct, 15);
    assert.equal(realized.outcomeBucket, 'WINNER');

    const unrealizedNoBench = computeOpportunityPerformance(
      {
        status: 'ACTIVE',
        isPublished: true,
        originalEntryPriceInr: 1000,
        originalPublishedAt: '2026-01-01T00:00:00.000Z',
        originalBenchmarkPrice: null,
        lastPriceInr: 900,
        exitPriceInr: null,
        exitedAt: null,
        exitBenchmarkPrice: null,
        corporateActions: [],
      },
      'NIFTY 50',
      null,
    );
    assert.equal(unrealizedNoBench.performanceType, 'UNREALIZED');
    assert.equal(unrealizedNoBench.absoluteReturnPct, -10);
    assert.equal(unrealizedNoBench.benchmarkReturnPct, null);
    assert.equal(unrealizedNoBench.alphaVsBenchmarkPct, null);
    assert.equal(unrealizedNoBench.outcomeBucket, 'LOSER');

    const summary = summarizeOpportunityPerformance([], 'NIFTY 50');
    assert.equal(summary.benchmarkStatus, 'UNAVAILABLE');
  });
});

describe('Official WhatsApp Business Platform engine', () => {
  it('normalizes and masks E.164 phone numbers cleanly', () => {
    assert.equal(normalizeE164Phone('+91 98765-43210'), '+919876543210');
    assert.equal(normalizeE164Phone('9876543210'), null);
    assert.equal(maskPhoneNumber('+919876543210'), '+91 ••••••3210');
  });

  it('reports UNCONFIGURED when server env vars are missing and enforces explicit consent', () => {
    const status = getWhatsAppPlatformConfigStatus({});
    assert.equal(status.configured, false);
    assert.equal(status.status, 'UNCONFIGURED');
    assert.deepEqual(status.missingEnvVars, ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID']);

    const noConsent = canSendWhatsAppNotification(
      {
        optedIn: false,
        recipientPhoneE164: '+919876543210',
        recipientPhoneMasked: '+91 ••••••3210',
        enabledCategories: ['NEW_OPPORTUNITY'],
        consentText: null,
        consentRecordedAt: null,
        unsubscribedAt: null,
        templateOverrides: {},
        updatedAt: null,
      },
      'NEW_OPPORTUNITY',
    );
    assert.equal(noConsent.allowed, false);

    const withConsent = canSendWhatsAppNotification(
      {
        optedIn: true,
        recipientPhoneE164: '+919876543210',
        recipientPhoneMasked: '+91 ••••••3210',
        enabledCategories: ['NEW_OPPORTUNITY'],
        consentText: DEFAULT_WHATSAPP_CONSENT_TEXT,
        consentRecordedAt: new Date().toISOString(),
        unsubscribedAt: null,
        templateOverrides: {},
        updatedAt: new Date().toISOString(),
      },
      'NEW_OPPORTUNITY',
    );
    assert.equal(withConsent.allowed, true);

    const payload = buildWhatsAppTemplatePayload({
      recipientE164: '+919876543210',
      templateName: 'investor360_new_opportunity',
      bodyParameters: ['TCS approved in Compounders'],
    });
    assert.equal(payload.messaging_product, 'whatsapp');
    assert.equal(payload.type, 'template');
  });
});
