import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDemoDashboardOverview,
  filterByExchangeScope,
  formatIndexLevel,
  formatSignedPoints,
  MAJOR_INDEX_PLACEHOLDERS,
} from './dashboard';

test('MAJOR_INDEX_PLACEHOLDERS includes NIFTY 50, SENSEX and keeps live prices unavailable', () => {
  const names = MAJOR_INDEX_PLACEHOLDERS.map((i) => i.name);
  assert.ok(names.includes('NIFTY 50'));
  assert.ok(names.includes('BSE SENSEX'));

  for (const idx of MAJOR_INDEX_PLACEHOLDERS) {
    assert.equal(idx.lastLevel, null);
    assert.equal(idx.dailyChangePoints, null);
    assert.equal(idx.dailyChangePct, null);
    assert.equal(idx.feedStatus, 'unavailable');
  }
});

test('filterByExchangeScope filters indices and watchlist rows accurately', () => {
  const nseOnly = filterByExchangeScope(MAJOR_INDEX_PLACEHOLDERS, 'NSE');
  assert.ok(nseOnly.every((item) => item.exchange === 'NSE'));
  assert.equal(nseOnly.length, 3);

  const bseOnly = filterByExchangeScope(MAJOR_INDEX_PLACEHOLDERS, 'BSE');
  assert.ok(bseOnly.every((item) => item.exchange === 'BSE'));
  assert.equal(bseOnly.length, 2);

  const all = filterByExchangeScope(MAJOR_INDEX_PLACEHOLDERS, 'ALL');
  assert.equal(all.length, MAJOR_INDEX_PLACEHOLDERS.length);
});

test('formatIndexLevel and formatSignedPoints handle null values cleanly', () => {
  assert.equal(formatIndexLevel(24188.65), '24,188.65');
  assert.equal(formatIndexLevel(null), '—');
  assert.equal(formatSignedPoints(142.3), '+142.30');
  assert.equal(formatSignedPoints(-116.2), '-116.20');
  assert.equal(formatSignedPoints(null), '—');
});

test('buildDemoDashboardOverview explicitly tags every record as demo mode', () => {
  const demo = buildDemoDashboardOverview();
  assert.equal(demo.mode, 'demo');
  assert.ok(demo.indices.every((idx) => idx.feedStatus === 'demo'));
  assert.ok(demo.watchlist.every((item) => item.priceStatus === 'demo'));
  assert.equal(demo.portfolioSummary.mode, 'demo');
});
