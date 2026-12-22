import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { OpportunityRecord } from '../types/opportunityDesk.ts';
import type { WhatsAppDigestDispatchLog } from '../types/smartAssistant.ts';
import {
  buildPersonalizedDigest,
  computeNotificationDedupKey,
  createDefaultAssistantProfile,
  detectRiskRadarAlerts,
  evaluateSmartWatchlistTriggers,
  isWithinQuietHours,
  rankPersonalizedOpportunities,
  shouldAllowNotificationDispatch,
  validateAssistantProfile,
} from './smartAssistantEngine.ts';

function makeOpp(overrides: Partial<OpportunityRecord>): OpportunityRecord {
  return {
    id: overrides.id ?? 'opp-1',
    companyId: overrides.companyId ?? 'comp-1',
    isin: overrides.isin ?? 'INE001A01001',
    nseSymbol: overrides.nseSymbol ?? 'TESTCO',
    bseScripCode: null,
    primaryExchange: 'NSE',
    companyName: overrides.companyName ?? 'Test Company Ltd',
    sector: overrides.sector ?? 'Information Technology',
    industry: 'Software',
    marketCapCr: 15000,
    category: overrides.category ?? 'LONG_TERM_COMPOUNDERS',
    horizon: overrides.horizon ?? '3_5_YEARS',
    status: overrides.status ?? 'NEW',
    isPublished: overrides.isPublished ?? false,
    riskLevel: overrides.riskLevel ?? 'LOW',
    riskReasons: [],
    rankScore: overrides.rankScore ?? 70,
    rankPosition: 1,
    lastPriceInr: overrides.lastPriceInr ?? 500,
    priceDataTier: 'HISTORICAL',
    marketDataSource: 'TEST',
    marketDataUpdatedAt: '2026-12-01T00:00:00.000Z',
    fundamentalSource: 'TEST',
    fundamentalUpdatedAt: '2026-12-01T00:00:00.000Z',
    fiscalYear: 'FY2026',
    accountingBasis: 'CONSOLIDATED',
    scores: {
      businessQualityScore: 78,
      financialStrengthScore: 80,
      valuationAttractivenessScore: 65,
      compositeScore: 74,
      dataCoveragePct: 90,
      totalPenaltyPoints: 0,
      ratingLabel: 'Strong',
    },
    valuation: overrides.valuation ?? {
      methodology: 'DCF',
      intrinsicValueLowInr: 550,
      intrinsicValueBaseInr: 625,
      intrinsicValueHighInr: 700,
      marginOfSafetyPct: 20,
      verdict: 'UNDERVALUED',
    },
    thesisSummary: '',
    supportingEvidence: [],
    growthTriggers: [],
    keyRisks: [],
    invalidationConditions: [],
    criterionChecks: [],
    dataWarnings: [],
    missingFields: [],
    originalEntryPriceInr: null,
    originalPublishedAt: null,
    originalBenchmarkPrice: null,
    originalResearchRationale: null,
    exitPriceInr: null,
    exitedAt: null,
    exitBenchmarkPrice: null,
    corporateActions: [],
    performance: {
      entryPriceInr: null,
      adjustedEntryPriceInr: null,
      currentOrExitPriceInr: 500,
      publishedAt: null,
      exitedAt: null,
      performanceType: 'UNPUBLISHED',
      absoluteReturnPct: null,
      annualizedReturnPct: null,
      holdingDays: null,
      benchmarkSymbol: 'NIFTY 50',
      benchmarkEntryPrice: null,
      benchmarkCurrentOrExitPrice: null,
      benchmarkReturnPct: null,
      alphaVsBenchmarkPct: null,
      corporateActionsApplied: [],
      outcomeBucket: 'PENDING',
      unavailableReason: null,
    },
    statusHistory: [],
    aiBrief: null,
    lastResearchUpdatedAt: '2026-12-01T00:00:00.000Z',
    isDemo: true,
  };
}

describe('smartAssistantEngine onboarding & personalization', () => {
  it('requires compliance acknowledgement when completing onboarding', () => {
    const res = validateAssistantProfile({
      onboardingCompleted: true,
      investmentHorizon: '3_5_YEARS',
      riskTolerance: 'MODERATE',
      preferredSectors: ['Information Technology'],
      digestCadence: 'DAILY',
      whatsappModes: { daily: false, weekly: false, criticalAlerts: true },
      maxAlertsPerDay: 3,
      quietHoursStart: '21:00',
      quietHoursEnd: '07:30',
      complianceAcknowledged: false,
    });
    assert.equal(res.valid, false);
  });

  it('ranks opportunities by horizon, sector, and risk while preserving unpublished status', () => {
    const profile = createDefaultAssistantProfile('u1');
    profile.riskTolerance = 'CONSERVATIVE';
    profile.preferredSectors = ['Healthcare'];
    profile.investmentHorizon = '5_PLUS_YEARS';

    const ranked = rankPersonalizedOpportunities(
      [
        makeOpp({
          id: 'high-risk',
          companyId: 'c1',
          nseSymbol: 'RISKY',
          sector: 'Metals & Mining',
          riskLevel: 'HIGH',
          horizon: '0_3_MONTHS',
          rankScore: 76,
          isPublished: false,
        }),
        makeOpp({
          id: 'fit-match',
          companyId: 'c2',
          nseSymbol: 'FITCO',
          sector: 'Healthcare',
          riskLevel: 'LOW',
          horizon: '5_PLUS_YEARS',
          rankScore: 72,
          isPublished: false,
        }),
      ],
      profile,
      5,
    );

    assert.equal(ranked[0]?.tickerLabel, 'FITCO');
    assert.equal(ranked[0]?.isPublished, false);
    assert.equal(ranked[0]?.approvalRequired, true);
  });
});

describe('smartAssistantEngine Risk Radar', () => {
  it('detects all 5 risk signal types and skips missing fields without coercing to 0', () => {
    const { alerts, summary } = detectRiskRadarAlerts([
      {
        companyId: 'risk-co',
        companyName: 'Risk Test Corp',
        tickerLabel: 'RISKCO',
        exchange: 'NSE',
        sector: 'Capital Goods',
        dataSource: 'TEST_FILINGS',
        observedAt: '2026-12-01T00:00:00.000Z',
        isDemo: true,
        currentPatCr: 70,
        priorPatCr: 100, // -30% YoY -> CRITICAL DECLINING_PROFITABILITY
        currentOperatingMarginPct: 12,
        priorOperatingMarginPct: 16,
        currentDebtToEquity: 1.6,
        priorDebtToEquity: 1.1, // +0.5x -> CRITICAL RISING_DEBT
        currentTotalDebtCr: 800,
        priorTotalDebtCr: 500,
        currentPromoterPledgePct: 28, // >=25% -> CRITICAL PROMOTER_PLEDGING
        priorPromoterPledgePct: 18,
        currentCfoCr: -15, // negative -> CRITICAL DETERIORATING_CASH_FLOW
        priorCfoCr: 90,
        currentFcfCr: -40,
        priorFcfCr: 50,
        governanceRedFlags: [
          {
            title: 'Auditor resignation noted',
            severity: 'HIGH',
            observedAt: '2026-11-15',
            source: 'BSE Filing',
          },
        ],
      },
      {
        companyId: 'missing-co',
        companyName: 'Missing Data Corp',
        tickerLabel: 'MISSCO',
        exchange: 'BSE',
        sector: 'Chemicals',
        dataSource: 'TEST',
        observedAt: null,
        isDemo: false,
        currentPatCr: null,
        priorPatCr: null,
        currentOperatingMarginPct: null,
        priorOperatingMarginPct: null,
        currentDebtToEquity: null,
        priorDebtToEquity: null,
        currentTotalDebtCr: null,
        priorTotalDebtCr: null,
        currentPromoterPledgePct: null,
        priorPromoterPledgePct: null,
        currentCfoCr: null,
        priorCfoCr: null,
        currentFcfCr: null,
        priorFcfCr: null,
        governanceRedFlags: [],
      },
    ]);

    assert.equal(summary.bySignal.DECLINING_PROFITABILITY, 1);
    assert.equal(summary.bySignal.RISING_DEBT, 1);
    assert.equal(summary.bySignal.PROMOTER_PLEDGING, 1);
    assert.equal(summary.bySignal.GOVERNANCE_CONCERN, 1);
    assert.equal(summary.bySignal.DETERIORATING_CASH_FLOW, 1);
    assert.equal(summary.missingDataChecks, 4);
    assert.ok(alerts.every((a) => a.tickerLabel === 'RISKCO'));
  });
});

describe('smartAssistantEngine watchlists, digests & notification guards', () => {
  it('evaluates watchlist triggers and records missing valuation disclosures transparently', () => {
    const result = evaluateSmartWatchlistTriggers(
      {
        targetMarginOfSafetyPct: 15,
        alertOnValuation: true,
        alertOnResults: true,
        alertOnAnnouncements: true,
        alertOnThesisDeterioration: true,
      },
      {
        marginOfSafetyPct: null,
        valuationVerdict: 'UNAVAILABLE',
        hasRecentQuarterlyResult: true,
        latestResultHeadline: 'Q2 FY26 earnings declared',
        latestResultDate: '2026-11-12',
        latestAnnouncementHeadline: 'Board approved acquisition',
        latestAnnouncementDate: '2026-11-20',
        latestAnnouncementImportance: 'HIGH',
        thesisStatus: 'DOWNGRADED',
        riskAlerts: [],
      },
    );

    assert.equal(result.triggers.length, 3);
    assert.equal(result.missingDataNotes.length, 1);
  });

  it('separates verified facts, estimates, and missing-data caveats in digests', () => {
    const profile = createDefaultAssistantProfile('u1');
    const opps = rankPersonalizedOpportunities([makeOpp({})], profile, 5);
    const digest = buildPersonalizedDigest({
      cadence: 'DAILY',
      dataAsOf: '2026-12-20T08:00:00.000Z',
      topOpportunities: opps,
      valuationCandidates: [
        {
          companyId: 'comp-1',
          companyName: 'Test Company Ltd',
          tickerLabel: 'TESTCO',
          sector: 'Information Technology',
          currentPriceInr: 500,
          intrinsicValueBaseInr: 625,
          marginOfSafetyPct: 20,
          methodology: 'DCF',
          priceDataTier: 'HISTORICAL',
          marketDataUpdatedAt: '2026-12-01T00:00:00.000Z',
          isPublishedIdea: false,
          factLabel: 'ESTIMATE',
        },
      ],
      portfolioDevelopments: [],
      riskAlerts: [],
      briefing: {
        headline: 'Daily test briefing',
        asOfDate: '2026-12-20',
        trackedCompaniesCount: 1,
        verifiedPriceCount: 1,
        staleOrUnavailablePriceCount: 0,
        recentFilingsCount: 0,
        activeRiskAlertsCount: 0,
        pendingApprovalCount: 1,
        keyObservations: [],
        missingDataCaveats: ['No live BSE feed connected.'],
        sourceLabel: 'TEST',
      },
      sourceLabel: 'TEST',
    });

    assert.ok(digest.verifiedFactsCount > 0);
    assert.equal(digest.estimatesCount, 1);
    assert.equal(digest.missingDataNotes[0], 'No live BSE feed connected.');
    assert.ok(digest.topOpportunities[0]?.detail.includes('[Pending Owner Approval]'));
  });

  it('suppresses duplicate keys, enforces daily cap, and respects overnight quiet hours', () => {
    assert.equal(isWithinQuietHours('22:30', '21:00', '07:30'), true);
    assert.equal(isWithinQuietHours('12:00', '21:00', '07:30'), false);

    const profile = createDefaultAssistantProfile('u1');
    profile.whatsappModes = { daily: true, weekly: true, criticalAlerts: true };
    profile.maxAlertsPerDay = 2;

    const dedupKey = computeNotificationDedupKey('u1', 'DAILY', '2026-12-20', 'daily');
    const existingLog: WhatsAppDigestDispatchLog = {
      id: 'log-1',
      dedupKey,
      mode: 'DAILY',
      status: 'UNCONFIGURED',
      reason: 'Logged preview',
      summaryPreview: 'Summary',
      recipientMasked: null,
      providerMessageId: null,
      attemptedAt: '2026-12-20T12:00:00.000Z',
    };

    const dup = shouldAllowNotificationDispatch({
      profile,
      mode: 'DAILY',
      dedupKey,
      recentLogs: [existingLog],
      nowIso: '2026-12-20T14:00:00.000Z',
    });
    assert.equal(dup.allowed, false);
    if (!dup.allowed) assert.equal(dup.status, 'DEDUPLICATED');

    const capped = shouldAllowNotificationDispatch({
      profile,
      mode: 'DAILY',
      dedupKey: 'other-key',
      recentLogs: [
        existingLog,
        { ...existingLog, id: 'log-2', dedupKey: 'another-key' },
      ],
      nowIso: '2026-12-20T14:00:00.000Z',
    });
    assert.equal(capped.allowed, false);
    if (!capped.allowed) assert.equal(capped.status, 'THROTTLED');

    const quiet = shouldAllowNotificationDispatch({
      profile,
      mode: 'DAILY',
      dedupKey: 'fresh-key',
      recentLogs: [],
      nowIso: '2026-12-20T23:00:00.000Z',
    });
    assert.equal(quiet.allowed, false);
    if (!quiet.allowed) assert.equal(quiet.status, 'THROTTLED');
  });
});
