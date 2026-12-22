import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDemoMonitoringSeed,
  classifyAnnouncementImportance,
  computeAnnouncementDedupHash,
  deduplicateAnnouncements,
  filterAnnouncements,
  sanitizeExternalFilingUrl,
  validateAlertPreferencesPayload,
} from './monitoringEngine';

test('computeAnnouncementDedupHash normalizes whitespace and casing deterministically', () => {
  const h1 = computeAnnouncementDedupHash({
    companyId: 'demo-tcs',
    exchange: 'NSE',
    category: 'DIVIDEND',
    headline: 'Board Approves   Interim Dividend',
    publishedDate: '2026-11-24',
  });
  const h2 = computeAnnouncementDedupHash({
    companyId: 'demo-tcs',
    exchange: 'NSE',
    category: 'DIVIDEND',
    headline: 'board approves interim dividend ',
    publishedDate: '2026-11-24T12:00:00Z',
  });
  assert.equal(h1, h2);
  assert.equal(h1.length, 32);
});

test('deduplicateAnnouncements prevents duplicate insertion and reports duplicatesSkipped', () => {
  const seed = buildDemoMonitoringSeed();
  const firstScan = deduplicateAnnouncements(seed.announcements, seed.scanCandidateIncoming);
  assert.equal(firstScan.added.length, 1);
  assert.equal(firstScan.duplicatesSkipped, 1);

  const secondScan = deduplicateAnnouncements(firstScan.merged, seed.scanCandidateIncoming);
  assert.equal(secondScan.added.length, 0);
  assert.equal(secondScan.duplicatesSkipped, 2);
});

test('classifyAnnouncementImportance elevates governance and pledge hikes to CRITICAL', () => {
  assert.equal(
    classifyAnnouncementImportance(
      'AUDITOR_GOVERNANCE',
      'Statutory auditor resigns citing audit scope limitations',
    ),
    'CRITICAL',
  );
  assert.equal(
    classifyAnnouncementImportance(
      'PROMOTER_PLEDGING',
      'Promoter created pledge on 2.5% equity shares',
    ),
    'CRITICAL',
  );
  assert.equal(
    classifyAnnouncementImportance('DIVIDEND', 'Board declares INR 10 interim dividend'),
    'MEDIUM',
  );
});

test('sanitizeExternalFilingUrl allows http/https and rejects javascript/data schemes', () => {
  assert.equal(
    sanitizeExternalFilingUrl('https://www.nseindia.com/filings/123'),
    'https://www.nseindia.com/filings/123',
  );
  assert.equal(sanitizeExternalFilingUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalFilingUrl('data:text/html,<script>'), null);
});

test('filterAnnouncements and validateAlertPreferencesPayload enforce rules cleanly', () => {
  const seed = buildDemoMonitoringSeed();
  const portfolioOnly = filterAnnouncements(seed.announcements, {
    scope: 'PORTFOLIO',
    exchange: 'ALL',
    category: 'ALL',
    importance: 'ALL',
    companyId: 'ALL',
    search: '',
  });
  assert.ok(portfolioOnly.length > 0);
  assert.ok(portfolioOnly.every((a) => a.isPortfolioHolding));

  const validPref = validateAlertPreferencesPayload({
    monitorPortfolioHoldings: true,
    monitorWatchlist: false,
    minImportance: 'HIGH',
    enabledCategories: ['PROMOTER_PLEDGING', 'AUDITOR_GOVERNANCE'],
    notifyOnlyMaterialChanges: true,
    scanIntervalMinutes: 30,
  });
  assert.equal(validPref.valid, true);

  const invalidPref = validateAlertPreferencesPayload({
    minImportance: 'INVALID',
    enabledCategories: [],
    scanIntervalMinutes: 5,
  });
  assert.equal(invalidPref.valid, false);
});
