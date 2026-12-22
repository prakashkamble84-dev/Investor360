import type { DashboardDataMode, ExchangeScope } from '../types/market.ts';
import type { ModuleId, PlatformModuleDefinition } from '../types/navigation.ts';
import type { ScreenerStockRow } from '../types/screener.ts';

export type StockTargetModule =
  | 'opportunity-desk'
  | 'company-research'
  | 'financial-analysis'
  | 'business-quality'
  | 'intrinsic-valuation'
  | 'investment-scoring'
  | 'corporate-monitoring'
  | 'ai-research-reports';

export interface ModuleShortcutSpec {
  moduleId: ModuleId;
  chordKey: string;
  chordLabel: string;
  keywords: string[];
}

export const MODULE_SHORTCUTS: ReadonlyArray<ModuleShortcutSpec> = [
  {
    moduleId: 'dashboard',
    chordKey: 'd',
    chordLabel: 'g d',
    keywords: ['home', 'overview', 'summary', 'schema', 'readiness'],
  },
  {
    moduleId: 'smart-assistant',
    chordKey: 'h',
    chordLabel: 'g h',
    keywords: ['assistant', 'digest', 'daily', 'weekly', 'risk radar', 'watchlist', 'compare', 'onboarding', 'hub'],
  },
  {
    moduleId: 'data-health',
    chordKey: 't',
    chordLabel: 'g t',
    keywords: ['data health', 'engine', 'ingestion', 'providers', 'stale', 'failed jobs', 'api usage', 'cost', 'nse', 'bse', 'admin'],
  },
  {
    moduleId: 'whatsapp-automation',
    chordKey: 'w',
    chordLabel: 'g w',
    keywords: ['whatsapp', 'notifications', 'templates', 'webhook', 'kill switch', 'campaigns', 'hindi', 'marathi', 'stop', 'alerts', 'sandbox'],
  },
  {
    moduleId: 'admin-control-centre',
    chordKey: 'u',
    chordLabel: 'g u',
    keywords: ['admin', 'rbac', 'users', 'roles', 'mfa', 'compliance', 'sebi', 'grievance', 'audit', 'privacy', 'lockdown', 'export', 'consent'],
  },
  {
    moduleId: 'opportunity-desk',
    chordKey: 'o',
    chordLabel: 'g o',
    keywords: ['opportunities', 'ideas', 'compounders', 'swing', 'turnaround', 'dividend', 'multibagger', 'undervalued', 'whatsapp'],
  },
  {
    moduleId: 'backtesting',
    chordKey: 'x',
    chordLabel: 'g x',
    keywords: ['backtest', 'validation', 'walk-forward', 'sharpe', 'sortino', 'drawdown', 'cagr', 'alpha', 'paper portfolio', 'regime', 'out-of-sample'],
  },
  {
    moduleId: 'screener',
    chordKey: 's',
    chordLabel: 'g s',
    keywords: ['filter', 'search', 'nse', 'bse', 'stocks', 'roe', 'roce', 'pe'],
  },
  {
    moduleId: 'company-research',
    chordKey: 'c',
    chordLabel: 'g c',
    keywords: ['profile', 'dossier', 'thesis', 'notes', 'research'],
  },
  {
    moduleId: 'business-quality',
    chordKey: 'b',
    chordLabel: 'g b',
    keywords: ['moat', 'management', 'governance', 'promoter', 'pledge', 'quality'],
  },
  {
    moduleId: 'financial-analysis',
    chordKey: 'f',
    chordLabel: 'g f',
    keywords: ['statements', 'ind as', 'income', 'balance sheet', 'cash flow', 'dupont', 'ratios'],
  },
  {
    moduleId: 'intrinsic-valuation',
    chordKey: 'v',
    chordLabel: 'g v',
    keywords: ['dcf', 'owner earnings', 'wacc', 'margin of safety', 'fair value'],
  },
  {
    moduleId: 'investment-scoring',
    chordKey: 'i',
    chordLabel: 'g i',
    keywords: ['score', 'rubric', 'pillars', 'composite', 'rating'],
  },
  {
    moduleId: 'portfolio-tracking',
    chordKey: 'p',
    chordLabel: 'g p',
    keywords: ['holdings', 'xirr', 'nifty', 'allocation', 'dividends', 'transactions'],
  },
  {
    moduleId: 'corporate-monitoring',
    chordKey: 'm',
    chordLabel: 'g m',
    keywords: ['alerts', 'filings', 'announcements', 'insider', 'results', 'splits'],
  },
  {
    moduleId: 'ai-research-reports',
    chordKey: 'r',
    chordLabel: 'g r',
    keywords: ['gemini', 'pdf', 'report', 'assistant', 'memo', 'export'],
  },
];

export const STOCK_TARGET_OPTIONS: ReadonlyArray<{
  moduleId: StockTargetModule;
  label: string;
  shortLabel: string;
}> = [
  { moduleId: 'opportunity-desk', label: 'Opportunity Desk', shortLabel: 'Opportunities' },
  { moduleId: 'company-research', label: 'Company Research', shortLabel: 'Profile' },
  { moduleId: 'financial-analysis', label: 'Financial Analysis', shortLabel: 'Financials' },
  { moduleId: 'business-quality', label: 'Business Quality', shortLabel: 'Quality' },
  { moduleId: 'intrinsic-valuation', label: 'Intrinsic Valuation', shortLabel: 'Valuation' },
  { moduleId: 'investment-scoring', label: 'Investment Scoring', shortLabel: 'Scoring' },
  { moduleId: 'corporate-monitoring', label: 'Corporate Monitoring', shortLabel: 'Filings' },
  { moduleId: 'ai-research-reports', label: 'AI Research Reports', shortLabel: 'AI Report' },
];

export interface WorkspaceActionDefinition {
  id:
    | 'toggle-data-mode'
    | 'scope-all'
    | 'scope-nse'
    | 'scope-bse'
    | 'open-architecture-spec'
    | 'open-shortcuts-help'
    | 'lock-workspace';
  title: string;
  subtitle: string;
  shortcutLabel?: string;
  keywords: string[];
}

export interface EditableTargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

export function isEditableTarget(target: EditableTargetLike | EventTarget | null | undefined): boolean {
  if (!target || typeof target !== 'object') {
    return false;
  }

  const el = target as EditableTargetLike;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }

  if (el.isContentEditable) {
    return true;
  }

  if (typeof el.getAttribute === 'function') {
    const contentEditable = el.getAttribute('contenteditable');
    if (contentEditable === '' || contentEditable === 'true') {
      return true;
    }
  }

  if (typeof el.closest === 'function') {
    if (el.closest('[contenteditable="true"], [contenteditable=""]')) {
      return true;
    }
  }

  return false;
}

export interface KeydownLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: EditableTargetLike | EventTarget | null;
}

export type ShortcutDecision =
  | { type: 'toggle-palette' }
  | { type: 'open-palette' }
  | { type: 'close-modal' }
  | { type: 'open-help' }
  | { type: 'start-g-chord' }
  | { type: 'navigate-module'; moduleId: ModuleId }
  | { type: 'open-architecture-spec' }
  | { type: 'cycle-exchange-scope' }
  | { type: 'toggle-data-mode' }
  | { type: 'none' };

export function classifyGlobalShortcutKeydown(
  event: KeydownLike,
  options: {
    paletteOpen: boolean;
    helpOpen: boolean;
    pendingGChord: boolean;
  },
): ShortcutDecision {
  const keyLower = (event.key || '').toLowerCase();
  const hasPrimaryModifier = Boolean(event.ctrlKey || event.metaKey);

  // Ctrl+K / Cmd+K always toggles the command palette, even if focus is inside an input
  if (hasPrimaryModifier && !event.altKey && keyLower === 'k') {
    return { type: 'toggle-palette' };
  }

  if (event.key === 'Escape') {
    if (options.paletteOpen || options.helpOpen) {
      return { type: 'close-modal' };
    }
    return { type: 'none' };
  }

  // If either modal is open, let modal-local handlers manage arrows/Enter/Tab/typing
  if (options.paletteOpen || options.helpOpen) {
    return { type: 'none' };
  }

  // Never hijack typing inside editable inputs/textareas/selects
  if (isEditableTarget(event.target)) {
    return { type: 'none' };
  }

  // Ignore shortcuts with Ctrl/Meta/Alt held (except Shift+? for help)
  if (hasPrimaryModifier || event.altKey) {
    return { type: 'none' };
  }

  if (options.pendingGChord) {
    if (keyLower === 'a') {
      return { type: 'open-architecture-spec' };
    }
    if (keyLower === 'e') {
      return { type: 'cycle-exchange-scope' };
    }
    if (keyLower === 'l') {
      return { type: 'toggle-data-mode' };
    }
    const matchedModule = MODULE_SHORTCUTS.find((entry) => entry.chordKey === keyLower);
    if (matchedModule) {
      return { type: 'navigate-module', moduleId: matchedModule.moduleId };
    }
    return { type: 'none' };
  }

  if (event.key === '?' || (event.shiftKey && event.key === '/')) {
    return { type: 'open-help' };
  }

  if (event.key === '/' && !event.shiftKey) {
    return { type: 'open-palette' };
  }

  if (keyLower === 'g' && !event.shiftKey) {
    return { type: 'start-g-chord' };
  }

  return { type: 'none' };
}

export function getModuleShortcutLabel(moduleId: ModuleId): string | undefined {
  return MODULE_SHORTCUTS.find((item) => item.moduleId === moduleId)?.chordLabel;
}

export function nextExchangeScope(current: ExchangeScope): ExchangeScope {
  if (current === 'ALL') return 'NSE';
  if (current === 'NSE') return 'BSE';
  return 'ALL';
}

export function buildWorkspaceActions(
  dataMode: DashboardDataMode,
  exchangeScope: ExchangeScope,
): WorkspaceActionDefinition[] {
  return [
    {
      id: 'toggle-data-mode',
      title:
        dataMode === 'live'
          ? 'Switch Workspace to DEMO Sample Mode'
          : 'Switch Workspace to Live Feed Mode',
      subtitle:
        dataMode === 'live'
          ? 'Preview deterministic sample NSE/BSE datasets across all modules'
          : 'Return to verified live backend and database datasets',
      shortcutLabel: 'g l',
      keywords: ['mode', 'demo', 'live', 'sample', 'feed', 'data'],
    },
    {
      id: 'scope-all',
      title: 'Set Exchange Scope: All Exchanges (NSE + BSE)',
      subtitle:
        exchangeScope === 'ALL' ? 'Currently active scope' : 'Include dual-listed NSE & BSE equities',
      shortcutLabel: 'g e',
      keywords: ['exchange', 'all', 'nse', 'bse', 'scope'],
    },
    {
      id: 'scope-nse',
      title: 'Set Exchange Scope: NSE Only',
      subtitle:
        exchangeScope === 'NSE' ? 'Currently active scope' : 'Filter workspace stock scope to NSE',
      keywords: ['exchange', 'nse', 'national stock exchange', 'scope'],
    },
    {
      id: 'scope-bse',
      title: 'Set Exchange Scope: BSE Only',
      subtitle:
        exchangeScope === 'BSE' ? 'Currently active scope' : 'Filter workspace stock scope to BSE',
      keywords: ['exchange', 'bse', 'bombay stock exchange', 'scope'],
    },
    {
      id: 'open-architecture-spec',
      title: 'Open Architecture & Schema Spec',
      subtitle: 'Inspect database contract tables and data-pipeline topology',
      shortcutLabel: 'g a',
      keywords: ['architecture', 'spec', 'schema', 'supabase', 'tables', 'contract'],
    },
    {
      id: 'open-shortcuts-help',
      title: 'View Keyboard Shortcuts Guide',
      subtitle: 'Full list of navigation chords and command palette controls',
      shortcutLabel: '?',
      keywords: ['shortcuts', 'hotkeys', 'help', 'keyboard', 'commands', 'keys'],
    },
    {
      id: 'lock-workspace',
      title: 'Lock Private Workspace',
      subtitle: 'Clear in-memory session token and return to entry screen',
      keywords: ['logout', 'lock', 'sign out', 'exit', 'session'],
    },
  ];
}

export type CommandPaletteItem =
  | {
      kind: 'stock';
      key: string;
      stock: ScreenerStockRow;
      score: number;
    }
  | {
      kind: 'module';
      key: string;
      module: PlatformModuleDefinition;
      shortcutLabel?: string;
      score: number;
    }
  | {
      kind: 'action';
      key: string;
      action: WorkspaceActionDefinition;
      score: number;
    };

function scoreStockMatch(stock: ScreenerStockRow, queryLower: string): number {
  if (!queryLower) {
    return 10;
  }

  const nse = (stock.nseSymbol ?? '').toLowerCase();
  const bse = (stock.bseScripCode ?? '').toLowerCase();
  const isin = stock.isin.toLowerCase();
  const name = stock.companyName.toLowerCase();
  const sector = stock.sector.toLowerCase();
  const industry = stock.industry.toLowerCase();

  if (nse === queryLower || bse === queryLower || isin === queryLower) {
    return 1000;
  }
  if (nse.startsWith(queryLower) || bse.startsWith(queryLower)) {
    return 850;
  }
  if (name.startsWith(queryLower)) {
    return 750;
  }
  if (nse.includes(queryLower) || bse.includes(queryLower) || isin.includes(queryLower)) {
    return 650;
  }

  const words = name.split(/\s+/);
  if (words.some((w) => w.startsWith(queryLower))) {
    return 580;
  }
  if (name.includes(queryLower)) {
    return 500;
  }
  if (sector.includes(queryLower) || industry.includes(queryLower)) {
    return 320;
  }

  return 0;
}

function scoreModuleMatch(mod: PlatformModuleDefinition, queryLower: string): number {
  if (!queryLower) {
    return 50;
  }

  const spec = MODULE_SHORTCUTS.find((s) => s.moduleId === mod.id);
  const title = mod.title.toLowerCase();
  const shortTitle = mod.shortTitle.toLowerCase();
  const index = mod.index.toLowerCase();
  const summary = mod.summary.toLowerCase();
  const category = mod.category.toLowerCase();
  const chord = (spec?.chordLabel ?? '').toLowerCase();
  const keywords = (spec?.keywords ?? []).join(' ').toLowerCase();

  if (index === queryLower || chord === queryLower) {
    return 950;
  }
  if (title.startsWith(queryLower) || shortTitle.startsWith(queryLower)) {
    return 800;
  }
  if (title.includes(queryLower) || shortTitle.includes(queryLower)) {
    return 620;
  }
  if (keywords.includes(queryLower)) {
    return 480;
  }
  if (summary.includes(queryLower) || category.includes(queryLower)) {
    return 340;
  }
  return 0;
}

function scoreActionMatch(action: WorkspaceActionDefinition, queryLower: string): number {
  if (!queryLower) {
    return 25;
  }
  const title = action.title.toLowerCase();
  const subtitle = action.subtitle.toLowerCase();
  const shortcut = (action.shortcutLabel ?? '').toLowerCase();
  const keywords = action.keywords.join(' ').toLowerCase();

  if (shortcut === queryLower) {
    return 820;
  }
  if (title.startsWith(queryLower)) {
    return 700;
  }
  if (title.includes(queryLower)) {
    return 520;
  }
  if (keywords.includes(queryLower) || subtitle.includes(queryLower)) {
    return 360;
  }
  return 0;
}

export interface SearchPaletteResult {
  stocks: Array<Extract<CommandPaletteItem, { kind: 'stock' }>>;
  modules: Array<Extract<CommandPaletteItem, { kind: 'module' }>>;
  actions: Array<Extract<CommandPaletteItem, { kind: 'action' }>>;
  flat: CommandPaletteItem[];
}

export function searchCommandPalette(params: {
  query: string;
  modules: ReadonlyArray<PlatformModuleDefinition>;
  stocks: ReadonlyArray<ScreenerStockRow>;
  actions: ReadonlyArray<WorkspaceActionDefinition>;
  maxStocks?: number;
}): SearchPaletteResult {
  const queryLower = params.query.trim().toLowerCase();
  const maxStocks = params.maxStocks ?? (queryLower ? 8 : 5);

  const matchedStocks = params.stocks
    .map((stock) => ({
      kind: 'stock' as const,
      key: `stock:${stock.id}`,
      stock,
      score: scoreStockMatch(stock, queryLower),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const capA = a.stock.marketCapCr ?? -1;
      const capB = b.stock.marketCapCr ?? -1;
      if (capB !== capA) return capB - capA;
      return a.stock.companyName.localeCompare(b.stock.companyName);
    })
    .slice(0, maxStocks);

  const matchedModules = params.modules
    .map((module) => ({
      kind: 'module' as const,
      key: `module:${module.id}`,
      module,
      shortcutLabel: getModuleShortcutLabel(module.id),
      score: scoreModuleMatch(module, queryLower),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      if (!queryLower) return 0; // preserve canonical module order when query is empty
      return b.score - a.score;
    });

  const matchedActions = params.actions
    .map((action) => ({
      kind: 'action' as const,
      key: `action:${action.id}`,
      action,
      score: scoreActionMatch(action, queryLower),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      if (!queryLower) return 0;
      return b.score - a.score;
    });

  // When searching, rank highest-scoring category first; when empty, show Modules first, then Stocks, then Actions
  const flat: CommandPaletteItem[] = queryLower
    ? [...matchedStocks, ...matchedModules, ...matchedActions].sort((a, b) => b.score - a.score)
    : [...matchedStocks, ...matchedModules, ...matchedActions];

  return {
    stocks: matchedStocks,
    modules: matchedModules,
    actions: matchedActions,
    flat,
  };
}
