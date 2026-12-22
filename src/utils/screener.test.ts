import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDemoScreenerUniverse,
  computeDebtToEquity,
  computeYoYGrowthPct,
  createDefaultScreenerFilters,
  filterScreenerStocks,
  formatScreenerCsv,
  sortScreenerStocks,
  validateScreenerQuery,
} from './screener';

test('validateScreenerQuery rejects inverted bounds, NaN, and unknown operators', () => {
  const badRange = validateScreenerQuery({ peMin: 30, peMax: 10 });
  assert.equal(badRange.valid, false);

  const badNaN = validateScreenerQuery({ roeMinPct: Number.NaN });
  assert.equal(badNaN.valid, false);

  const badCustom = validateScreenerQuery({
    customCriteria: [{ id: '1', metric: 'peRatio', operator: 'regex', value: 10 }],
  });
  assert.equal(badCustom.valid, false);

  const valid = validateScreenerQuery({
    exchangeScope: 'NSE',
    roceMinPct: 20,
    debtToEquityMax: 0.5,
    customCriteria: [{ id: 'c1', metric: 'roePct', operator: 'between', value: 15, valueTo: 45 }],
  });
  assert.equal(valid.valid, true);
});

test('missing financial metrics are never treated as zero during filtering or math', () => {
  assert.equal(computeDebtToEquity(null, 500), null);
  assert.equal(computeDebtToEquity(100, 0), null);
  assert.equal(computeDebtToEquity(100, null), null);
  assert.equal(computeDebtToEquity(50, 200), 0.25);

  assert.equal(computeYoYGrowthPct(120, null), null);
  assert.equal(computeYoYGrowthPct(120, 0), null);
  assert.equal(computeYoYGrowthPct(120, 100), 20);

  const universe = buildDemoScreenerUniverse();
  const missingDebtStock = universe.find((r) => r.id === 'demo-missing-metrics');
  assert.ok(missingDebtStock);
  assert.equal(missingDebtStock.debtToEquity, null);

  // Applying debtToEquityMax: 1 must EXCLUDE companies where debtToEquity is null
  const filters = {
    ...createDefaultScreenerFilters('ALL'),
    debtToEquityMax: 1,
  };
  const matched = filterScreenerStocks(universe, filters);
  assert.equal(
    matched.some((r) => r.id === 'demo-missing-metrics'),
    false,
    'Missing debtToEquity must not be coerced to 0 to satisfy <= 1',
  );
  assert.equal(
    matched.some((r) => r.id === 'demo-hdfcbank'),
    false,
    'Missing bank debtToEquity must not be coerced to 0',
  );
});

test('multi-filter combinations, exchange coverage, custom criteria, and null-last sorting', () => {
  const universe = buildDemoScreenerUniverse();
  const filters = {
    ...createDefaultScreenerFilters('BSE'),
    roceMinPct: 25,
    customCriteria: [
      { id: 'r1', metric: 'peRatio' as const, operator: 'lte' as const, value: 35 },
    ],
  };

  const filtered = filterScreenerStocks(universe, filters);
  assert.ok(filtered.length > 0);
  for (const row of filtered) {
    assert.ok(row.primaryExchange === 'BSE' || row.bseScripCode !== null);
    assert.ok((row.rocePct ?? -1) >= 25);
    assert.ok((row.peRatio ?? Infinity) <= 35);
  }

  // Null values always sort to the end regardless of asc or desc
  const ascSorted = sortScreenerStocks(universe, 'debtToEquity', 'asc');
  const descSorted = sortScreenerStocks(universe, 'debtToEquity', 'desc');
  assert.equal(ascSorted.at(-1)?.debtToEquity, null);
  assert.equal(descSorted.at(-1)?.debtToEquity, null);
  assert.equal(ascSorted[0]?.debtToEquity, 0);
});

test('formatScreenerCsv includes provenance, leaves missing values blank, and neutralizes formulas', () => {
  const universe = buildDemoScreenerUniverse();
  const missingRow = {
    ...universe.find((r) => r.id === 'demo-missing-metrics')!,
    companyName: '=HYPERLINK("http://evil.example","Click")',
  };

  const csv = formatScreenerCsv([missingRow]);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('Price Data Tier'));
  assert.ok(lines[0].includes('Fundamental Source'));
  // Neutralized formula cell begins with single quote
  assert.ok(lines[1].startsWith(`"'=HYPERLINK`));
  // Missing lastPriceInr/marketCapCr/peRatio/pbRatio are blank, never 0
  assert.ok(lines[1].includes(',,,,'));
});
