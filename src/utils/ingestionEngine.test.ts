import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFeedFreshnessStatus,
  isScheduledJobDue,
  parseVerifiedQuoteFeedPayload,
  resolveEffectivePriceTier,
  toDashboardPriceStatus,
  validateVerifiedFeedUrl,
} from './ingestionEngine';

test('validateVerifiedFeedUrl enforces HTTPS and blocks SSRF loopback/private/metadata targets', () => {
  assert.equal(validateVerifiedFeedUrl(undefined).valid, false);
  assert.equal(validateVerifiedFeedUrl('http://api.nseindia.example.com/quotes').valid, false);
  assert.equal(validateVerifiedFeedUrl('https://localhost/quotes').valid, false);
  assert.equal(validateVerifiedFeedUrl('https://127.0.0.1/quotes').valid, false);
  assert.equal(validateVerifiedFeedUrl('https://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateVerifiedFeedUrl('https://10.0.0.5/feed').valid, false);
  assert.equal(validateVerifiedFeedUrl('https://192.168.1.10/feed').valid, false);

  const ok = validateVerifiedFeedUrl('https://feeds.exchange-gateway.example.com/nse/quotes.json');
  assert.equal(ok.valid, true);
});

test('resolveEffectivePriceTier ensures missing, undated, or stale data never appears as LIVE', () => {
  const now = Date.parse('2026-11-30T10:00:00Z');

  assert.equal(resolveEffectivePriceTier('LIVE', null, '2026-11-30T09:59:00Z', now), 'UNAVAILABLE');
  assert.equal(resolveEffectivePriceTier('LIVE', 0, '2026-11-30T09:59:00Z', now), 'UNAVAILABLE');
  assert.equal(resolveEffectivePriceTier('UNAVAILABLE', 1200, '2026-11-30T09:59:00Z', now), 'UNAVAILABLE');

  // Undated price cannot masquerade as LIVE
  assert.equal(resolveEffectivePriceTier('LIVE', 1200, null, now), 'HISTORICAL');

  // Fresh (<= 15m) stays LIVE
  assert.equal(resolveEffectivePriceTier('LIVE', 1200, '2026-11-30T09:50:00Z', now), 'LIVE');

  // 2 hours old downgrades LIVE -> DELAYED
  assert.equal(resolveEffectivePriceTier('LIVE', 1200, '2026-11-30T08:00:00Z', now), 'DELAYED');

  // 3 days old downgrades LIVE -> HISTORICAL
  assert.equal(resolveEffectivePriceTier('LIVE', 1200, '2026-11-27T08:00:00Z', now), 'HISTORICAL');

  assert.equal(toDashboardPriceStatus('UNAVAILABLE'), 'unavailable');
  assert.equal(toDashboardPriceStatus('HISTORICAL'), 'historical');
  assert.equal(toDashboardPriceStatus('DELAYED'), 'delayed');
  assert.equal(toDashboardPriceStatus('LIVE'), 'live');
});

test('computeFeedFreshnessStatus distinguishes UNCONFIGURED, FAILED, STALE, DELAYED, and FRESH', () => {
  const now = Date.parse('2026-11-30T10:00:00Z');

  assert.equal(
    computeFeedFreshnessStatus({
      configured: false,
      lastSuccessAtIso: null,
      lastAttemptAtIso: null,
      lastError: null,
      staleAfterMinutes: 1440,
      nowMs: now,
    }),
    'UNCONFIGURED',
  );

  assert.equal(
    computeFeedFreshnessStatus({
      configured: true,
      lastSuccessAtIso: '2026-11-30T08:00:00Z',
      lastAttemptAtIso: '2026-11-30T09:30:00Z',
      lastError: 'HTTP 503',
      staleAfterMinutes: 1440,
      nowMs: now,
    }),
    'FAILED',
  );

  assert.equal(
    computeFeedFreshnessStatus({
      configured: true,
      lastSuccessAtIso: '2026-11-28T09:00:00Z',
      lastAttemptAtIso: '2026-11-28T09:00:00Z',
      lastError: null,
      staleAfterMinutes: 1440,
      nowMs: now,
    }),
    'STALE',
  );

  assert.equal(
    computeFeedFreshnessStatus({
      configured: true,
      lastSuccessAtIso: '2026-11-30T09:50:00Z',
      lastAttemptAtIso: '2026-11-30T09:50:00Z',
      lastError: null,
      staleAfterMinutes: 1440,
      nowMs: now,
    }),
    'FRESH',
  );
});

test('isScheduledJobDue respects enabled flag, active lease lock, and due timestamp', () => {
  const now = Date.parse('2026-11-30T10:00:00Z');
  assert.equal(isScheduledJobDue('2026-11-30T09:00:00Z', null, false, now), false);
  assert.equal(isScheduledJobDue('2026-11-30T09:00:00Z', '2026-11-30T10:03:00Z', true, now), false);
  assert.equal(isScheduledJobDue('2026-11-30T10:30:00Z', null, true, now), false);
  assert.equal(isScheduledJobDue('2026-11-30T09:45:00Z', null, true, now), true);
});

test('parseVerifiedQuoteFeedPayload skips undated/invalid quotes and assigns effective freshness tier', () => {
  const now = Date.parse('2026-11-30T10:00:00Z');
  const parsed = parseVerifiedQuoteFeedPayload(
    {
      quotes: [
        {
          nseSymbol: 'TCS',
          lastPriceInr: 4125.5,
          updatedAt: '2026-11-30T09:55:00Z',
          priceDataTier: 'LIVE',
          sourceName: 'NSE Feed',
        },
        {
          nseSymbol: 'INFY',
          lastPriceInr: 1850,
          // Missing timestamp must be skipped
        },
        {
          nseSymbol: 'HDFCBANK',
          lastPriceInr: -10,
          updatedAt: '2026-11-30T09:55:00Z',
        },
      ],
    },
    'NSE',
    now,
  );

  assert.equal(parsed.validQuotes.length, 1);
  assert.equal(parsed.skippedInvalid, 2);
  assert.equal(parsed.validQuotes[0].nseSymbol, 'TCS');
  assert.equal(parsed.validQuotes[0].priceDataTier, 'LIVE');
});
