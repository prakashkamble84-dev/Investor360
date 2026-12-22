import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PLATFORM_MODULES } from '../config/modules.ts';
import type { ScreenerStockRow } from '../types/screener.ts';
import {
  buildWorkspaceActions,
  classifyGlobalShortcutKeydown,
  isEditableTarget,
  nextExchangeScope,
  searchCommandPalette,
} from './commandPalette.ts';

function createMockStock(overrides: Partial<ScreenerStockRow>): ScreenerStockRow {
  return {
    id: overrides.id ?? 'id-1',
    isin: overrides.isin ?? 'INE467B01029',
    nseSymbol: overrides.nseSymbol ?? 'TCS',
    bseScripCode: overrides.bseScripCode ?? '532540',
    primaryExchange: overrides.primaryExchange ?? 'NSE',
    companyName: overrides.companyName ?? 'Tata Consultancy Services Ltd',
    sector: overrides.sector ?? 'Information Technology',
    industry: overrides.industry ?? 'IT Services & Consulting',
    marketCapCategory: overrides.marketCapCategory ?? 'Large Cap',
    lastPriceInr: overrides.lastPriceInr ?? 3920.5,
    marketCapCr: overrides.marketCapCr ?? 1418000,
    peRatio: overrides.peRatio ?? 28.4,
    pbRatio: overrides.pbRatio ?? 14.1,
    roePct: overrides.roePct ?? 51.2,
    rocePct: overrides.rocePct ?? 64.1,
    debtToEquity: overrides.debtToEquity ?? 0.08,
    revenueGrowthPct: overrides.revenueGrowthPct ?? 6.8,
    profitGrowthPct: overrides.profitGrowthPct ?? 8.4,
    priceDataTier: overrides.priceDataTier ?? 'HISTORICAL',
    marketDataSource: overrides.marketDataSource ?? 'DEMO_FIXTURE',
    marketDataUpdatedAt: overrides.marketDataUpdatedAt ?? '2026-03-31T10:00:00.000Z',
    fundamentalDataTier: overrides.fundamentalDataTier ?? 'TTM',
    fiscalYear: overrides.fiscalYear ?? 'FY2026',
    accountingBasis: overrides.accountingBasis ?? 'CONSOLIDATED',
    fundamentalSource: overrides.fundamentalSource ?? 'DEMO_FIXTURE',
    fundamentalUpdatedAt: overrides.fundamentalUpdatedAt ?? '2026-03-31T10:00:00.000Z',
    isDemo: true,
  };
}

describe('commandPalette shortcut classification', () => {
  it('detects editable targets cleanly and leaves buttons/divs non-editable', () => {
    assert.equal(isEditableTarget({ tagName: 'INPUT' }), true);
    assert.equal(isEditableTarget({ tagName: 'textarea' }), true);
    assert.equal(isEditableTarget({ tagName: 'SELECT' }), true);
    assert.equal(isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);
    assert.equal(
      isEditableTarget({ tagName: 'SPAN', closest: () => ({}) }),
      true,
    );
    assert.equal(isEditableTarget({ tagName: 'BUTTON' }), false);
    assert.equal(isEditableTarget({ tagName: 'BODY' }), false);
    assert.equal(isEditableTarget(null), false);
  });

  it('toggles palette on Ctrl+K and Cmd+K even while typing inside an input', () => {
    const ctrlK = classifyGlobalShortcutKeydown(
      { key: 'k', ctrlKey: true, target: { tagName: 'INPUT' } },
      { paletteOpen: false, helpOpen: false, pendingGChord: false },
    );
    assert.deepEqual(ctrlK, { type: 'toggle-palette' });

    const cmdK = classifyGlobalShortcutKeydown(
      { key: 'K', metaKey: true, target: { tagName: 'TEXTAREA' } },
      { paletteOpen: true, helpOpen: false, pendingGChord: false },
    );
    assert.deepEqual(cmdK, { type: 'toggle-palette' });
  });

  it('blocks bare shortcuts and g-chords while typing inside an input', () => {
    const typingG = classifyGlobalShortcutKeydown(
      { key: 'g', target: { tagName: 'INPUT' } },
      { paletteOpen: false, helpOpen: false, pendingGChord: false },
    );
    assert.deepEqual(typingG, { type: 'none' });

    const typingSlash = classifyGlobalShortcutKeydown(
      { key: '/', target: { tagName: 'INPUT' } },
      { paletteOpen: false, helpOpen: false, pendingGChord: false },
    );
    assert.deepEqual(typingSlash, { type: 'none' });

    const typingHelp = classifyGlobalShortcutKeydown(
      { key: '?', shiftKey: true, target: { tagName: 'TEXTAREA' } },
      { paletteOpen: false, helpOpen: false, pendingGChord: false },
    );
    assert.deepEqual(typingHelp, { type: 'none' });
  });

  it('routes g-chords across all 10 modules and workspace actions when outside inputs', () => {
    const startChord = classifyGlobalShortcutKeydown(
      { key: 'g', target: { tagName: 'BODY' } },
      { paletteOpen: false, helpOpen: false, pendingGChord: false },
    );
    assert.deepEqual(startChord, { type: 'start-g-chord' });

    const chordCases: Array<[string, string]> = [
      ['d', 'dashboard'],
      ['h', 'smart-assistant'],
      ['t', 'data-health'],
      ['w', 'whatsapp-automation'],
      ['u', 'admin-control-centre'],
      ['o', 'opportunity-desk'],
      ['x', 'backtesting'],
      ['s', 'screener'],
      ['c', 'company-research'],
      ['b', 'business-quality'],
      ['f', 'financial-analysis'],
      ['v', 'intrinsic-valuation'],
      ['i', 'investment-scoring'],
      ['p', 'portfolio-tracking'],
      ['m', 'corporate-monitoring'],
      ['r', 'ai-research-reports'],
    ];

    for (const [chordKey, expectedModuleId] of chordCases) {
      const decision = classifyGlobalShortcutKeydown(
        { key: chordKey, target: { tagName: 'BODY' } },
        { paletteOpen: false, helpOpen: false, pendingGChord: true },
      );
      assert.deepEqual(decision, { type: 'navigate-module', moduleId: expectedModuleId });
    }

    assert.deepEqual(
      classifyGlobalShortcutKeydown(
        { key: 'a', target: { tagName: 'BODY' } },
        { paletteOpen: false, helpOpen: false, pendingGChord: true },
      ),
      { type: 'open-architecture-spec' },
    );
    assert.deepEqual(
      classifyGlobalShortcutKeydown(
        { key: 'e', target: { tagName: 'BODY' } },
        { paletteOpen: false, helpOpen: false, pendingGChord: true },
      ),
      { type: 'cycle-exchange-scope' },
    );
    assert.deepEqual(
      classifyGlobalShortcutKeydown(
        { key: 'l', target: { tagName: 'BODY' } },
        { paletteOpen: false, helpOpen: false, pendingGChord: true },
      ),
      { type: 'toggle-data-mode' },
    );
  });

  it('cycles exchange scopes deterministically', () => {
    assert.equal(nextExchangeScope('ALL'), 'NSE');
    assert.equal(nextExchangeScope('NSE'), 'BSE');
    assert.equal(nextExchangeScope('BSE'), 'ALL');
  });
});

describe('commandPalette search ranking', () => {
  const stocks = [
    createMockStock({
      id: 'tcs',
      nseSymbol: 'TCS',
      bseScripCode: '532540',
      isin: 'INE467B01029',
      companyName: 'Tata Consultancy Services Ltd',
      sector: 'Information Technology',
      marketCapCr: 1418000,
    }),
    createMockStock({
      id: 'infy',
      nseSymbol: 'INFY',
      bseScripCode: '500209',
      isin: 'INE009A01021',
      companyName: 'Infosys Ltd',
      sector: 'Information Technology',
      marketCapCr: 650000,
    }),
    createMockStock({
      id: 'hdfc',
      nseSymbol: 'HDFCBANK',
      bseScripCode: '500180',
      isin: 'INE040A01034',
      companyName: 'HDFC Bank Ltd',
      sector: 'Financial Services',
      marketCapCr: 1290000,
    }),
  ];
  const actions = buildWorkspaceActions('demo', 'ALL');

  it('prioritizes exact NSE symbol and BSE scrip code matches for stocks', () => {
    const bySymbol = searchCommandPalette({
      query: 'tcs',
      modules: PLATFORM_MODULES,
      stocks,
      actions,
    });
    assert.equal(bySymbol.stocks[0]?.stock.nseSymbol, 'TCS');
    assert.equal(bySymbol.flat[0]?.kind, 'stock');

    const byBseCode = searchCommandPalette({
      query: '500209',
      modules: PLATFORM_MODULES,
      stocks,
      actions,
    });
    assert.equal(byBseCode.stocks[0]?.stock.nseSymbol, 'INFY');
  });

  it('matches modules by title, index, or domain keywords like DCF and XIRR', () => {
    const byKeyword = searchCommandPalette({
      query: 'dcf',
      modules: PLATFORM_MODULES,
      stocks,
      actions,
    });
    assert.equal(byKeyword.modules[0]?.module.id, 'intrinsic-valuation');

    const byIndex = searchCommandPalette({
      query: '03b',
      modules: PLATFORM_MODULES,
      stocks,
      actions,
    });
    assert.equal(byIndex.modules[0]?.module.id, 'business-quality');

    const byXirr = searchCommandPalette({
      query: 'xirr',
      modules: PLATFORM_MODULES,
      stocks,
      actions,
    });
    assert.equal(byXirr.modules[0]?.module.id, 'portfolio-tracking');
  });

  it('returns modules and actions cleanly when stock list is empty in unconfigured live mode', () => {
    const liveEmpty = searchCommandPalette({
      query: 'screener',
      modules: PLATFORM_MODULES,
      stocks: [],
      actions: buildWorkspaceActions('live', 'ALL'),
    });
    assert.equal(liveEmpty.stocks.length, 0);
    assert.equal(liveEmpty.modules[0]?.module.id, 'screener');
  });
});
