import {
  Activity,
  ArrowRight,
  Award,
  BarChart3,
  Briefcase,
  Building2,
  Calculator,
  Command,
  Compass,
  Database,
  FileText,
  Filter,
  HelpCircle,
  LayoutDashboard,
  Lock,
  MessageSquare,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { PLATFORM_MODULES } from '../../config/modules';
import { runStockScreener } from '../../services/api';
import type { DashboardDataMode, ExchangeScope } from '../../types/market';
import type { ModuleId } from '../../types/navigation';
import type { ScreenerStockRow } from '../../types/screener';
import {
  buildWorkspaceActions,
  searchCommandPalette,
  STOCK_TARGET_OPTIONS,
  type CommandPaletteItem,
  type StockTargetModule,
  type WorkspaceActionDefinition,
} from '../../utils/commandPalette';
import { formatInrPerShare } from '../../utils/formatters';
import { createDefaultScreenerFilters, formatMarketCapCrores } from '../../utils/screener';

const MODULE_ICONS: Record<ModuleId, ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  'smart-assistant': Sparkles,
  'data-health': Database,
  'whatsapp-automation': MessageSquare,
  'admin-control-centre': Shield,
  'opportunity-desk': Compass,
  backtesting: TrendingUp,
  screener: Filter,
  'company-research': Building2,
  'business-quality': Award,
  'financial-analysis': BarChart3,
  'intrinsic-valuation': Calculator,
  'investment-scoring': ShieldCheck,
  'portfolio-tracking': Briefcase,
  'corporate-monitoring': Activity,
  'ai-research-reports': FileText,
};

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  activeModuleId: ModuleId;
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  exchangeScope: ExchangeScope;
  onExchangeScopeChange: (scope: ExchangeScope) => void;
  selectedCompany: ScreenerStockRow | null;
  onSelectModule: (id: ModuleId) => void;
  onSelectStockForModule: (company: ScreenerStockRow, target: StockTargetModule) => void;
  onOpenArchitectureSpec: () => void;
  onOpenShortcutsHelp: () => void;
  onLogout?: () => void;
}

export function CommandPalette({
  open,
  onClose,
  activeModuleId,
  dataMode,
  onDataModeChange,
  exchangeScope,
  onExchangeScopeChange,
  selectedCompany,
  onSelectModule,
  onSelectStockForModule,
  onOpenArchitectureSpec,
  onOpenShortcutsHelp,
  onLogout,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [stockTarget, setStockTarget] = useState<StockTargetModule>('company-research');
  const [stocks, setStocks] = useState<ScreenerStockRow[]>([]);
  const [stocksLoading, setStocksLoading] = useState(false);
  const [stocksNotice, setStocksNotice] = useState<string | null>(null);
  const [catalogKey, setCatalogKey] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const matchingTarget = STOCK_TARGET_OPTIONS.find((opt) => opt.moduleId === activeModuleId);
    if (matchingTarget) {
      setStockTarget(matchingTarget.moduleId);
    } else {
      setStockTarget('company-research');
    }
    const frameId = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [open, activeModuleId]);

  useEffect(() => {
    if (!open) return;
    const requestedKey = `${dataMode}:${exchangeScope}`;
    if (catalogKey === requestedKey && stocks.length > 0) {
      return;
    }

    let cancelled = false;
    setStocksLoading(true);
    setStocksNotice(null);

    void runStockScreener(dataMode, createDefaultScreenerFilters(exchangeScope))
      .then((res) => {
        if (cancelled) return;
        setStocks(res.rows);
        setCatalogKey(requestedKey);
        if (res.rows.length === 0) {
          setStocksNotice(
            res.databaseNotice ??
              (dataMode === 'live'
                ? 'Live database has no synced equities yet. Switch to DEMO Sample to search sample NSE/BSE stocks.'
                : 'No stocks match the active exchange scope.'),
          );
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setStocks([]);
        setStocksNotice(
          err instanceof Error ? err.message : 'Unable to load equity universe for quick search.',
        );
      })
      .finally(() => {
        if (!cancelled) {
          setStocksLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, dataMode, exchangeScope, catalogKey, stocks.length]);

  const actions = useMemo(
    () => buildWorkspaceActions(dataMode, exchangeScope),
    [dataMode, exchangeScope],
  );

  const searchResult = useMemo(
    () =>
      searchCommandPalette({
        query,
        modules: PLATFORM_MODULES,
        stocks,
        actions,
        maxStocks: query.trim() ? 10 : 5,
      }),
    [query, stocks, actions],
  );

  const flatItems = searchResult.flat;

  useEffect(() => {
    setActiveIndex((prev) => {
      if (flatItems.length === 0) return 0;
      return prev >= flatItems.length ? 0 : prev;
    });
  }, [flatItems.length]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-palette-index="${activeIndex}"]`,
    );
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  const executeAction = useCallback(
    (actionId: WorkspaceActionDefinition['id']) => {
      onClose();
      switch (actionId) {
        case 'toggle-data-mode':
          onDataModeChange(dataMode === 'live' ? 'demo' : 'live');
          break;
        case 'scope-all':
          onExchangeScopeChange('ALL');
          break;
        case 'scope-nse':
          onExchangeScopeChange('NSE');
          break;
        case 'scope-bse':
          onExchangeScopeChange('BSE');
          break;
        case 'open-architecture-spec':
          onOpenArchitectureSpec();
          break;
        case 'open-shortcuts-help':
          onOpenShortcutsHelp();
          break;
        case 'lock-workspace':
          onLogout?.();
          break;
      }
    },
    [
      dataMode,
      onClose,
      onDataModeChange,
      onExchangeScopeChange,
      onLogout,
      onOpenArchitectureSpec,
      onOpenShortcutsHelp,
    ],
  );

  const executeItem = useCallback(
    (item: CommandPaletteItem) => {
      if (item.kind === 'stock') {
        onClose();
        onSelectStockForModule(item.stock, stockTarget);
      } else if (item.kind === 'module') {
        onClose();
        onSelectModule(item.module.id);
      } else {
        executeAction(item.action.id);
      }
    },
    [executeAction, onClose, onSelectModule, onSelectStockForModule, stockTarget],
  );

  const cycleStockTarget = useCallback((direction: 1 | -1) => {
    setStockTarget((prev) => {
      const idx = STOCK_TARGET_OPTIONS.findIndex((o) => o.moduleId === prev);
      const nextIdx = (idx + direction + STOCK_TARGET_OPTIONS.length) % STOCK_TARGET_OPTIONS.length;
      return STOCK_TARGET_OPTIONS[nextIdx].moduleId;
    });
  }, []);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatItems.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatItems.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      return;
    }

    if (e.key === 'Home') {
      if (flatItems.length > 0) {
        e.preventDefault();
        setActiveIndex(0);
      }
      return;
    }

    if (e.key === 'End') {
      if (flatItems.length > 0) {
        e.preventDefault();
        setActiveIndex(flatItems.length - 1);
      }
      return;
    }

    if (e.key === 'Tab') {
      const highlighted = flatItems[activeIndex];
      if (highlighted?.kind === 'stock' || searchResult.stocks.length > 0) {
        e.preventDefault();
        cycleStockTarget(e.shiftKey ? -1 : 1);
      }
      return;
    }

    if (e.key === 'Enter') {
      const highlighted = flatItems[activeIndex];
      if (highlighted) {
        e.preventDefault();
        executeItem(highlighted);
      }
    }
  };

  if (!open) {
    return null;
  }

  const indexMap = new Map<string, number>();
  flatItems.forEach((item, idx) => indexMap.set(item.key, idx));

  const highlightedItem = flatItems[activeIndex];
  const showStockTargetBar =
    searchResult.stocks.length > 0 || highlightedItem?.kind === 'stock';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-12 sm:px-4 sm:pt-20"
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette and Stock Search"
      onKeyDown={handleKeyDown}
    >
      <button
        type="button"
        aria-label="Close command palette"
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-lg border border-slate-700/90 bg-[#111620] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-800/90 bg-[#0D121B] px-4 py-3">
          <Search className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search NSE/BSE ticker, ISIN, company, module, or command..."
            aria-label="Search stocks, modules, and commands"
            className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search query"
              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200 whitespace-nowrap shrink-0"
            >
              Clear
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="flex h-7 w-7 items-center justify-center rounded border border-slate-800 bg-[#111620] text-slate-400 hover:text-slate-100 shrink-0"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 bg-[#0B0F14] px-4 py-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-3 min-w-0">
            <span className="whitespace-nowrap">
              Mode:{' '}
              <span className="font-medium text-slate-200">
                {dataMode === 'demo' ? 'DEMO Sample' : 'Live Feed'}
              </span>
            </span>
            <span className="text-slate-700" aria-hidden="true">
              |
            </span>
            <span className="whitespace-nowrap">
              Scope: <span className="font-mono text-slate-200">{exchangeScope}</span>
            </span>
            {selectedCompany ? (
              <>
                <span className="text-slate-700 hidden sm:inline" aria-hidden="true">
                  |
                </span>
                <span className="hidden sm:inline truncate">
                  Active:{' '}
                  <span className="font-mono text-blue-300">
                    {selectedCompany.nseSymbol ?? selectedCompany.bseScripCode}
                  </span>
                </span>
              </>
            ) : null}
          </div>
          <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap shrink-0">
            {stocksLoading
              ? 'Loading stocks...'
              : `${stocks.length} ${stocks.length === 1 ? 'equity' : 'equities'} indexed`}
          </span>
        </div>

        {showStockTargetBar ? (
          <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-800/70 bg-[#0E141E] px-4 py-2">
            <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0 mr-1">
              Open stock in:
            </span>
            {STOCK_TARGET_OPTIONS.map((opt) => {
              const selected = stockTarget === opt.moduleId;
              return (
                <button
                  key={opt.moduleId}
                  type="button"
                  onClick={() => {
                    setStockTarget(opt.moduleId);
                    inputRef.current?.focus();
                  }}
                  className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    selected
                      ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                      : 'text-slate-400 border border-transparent hover:bg-slate-800/70 hover:text-slate-200'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>
        ) : null}

        <div ref={listRef} className="max-h-[55vh] overflow-y-auto divide-y divide-slate-800/60">
          {stocksNotice && searchResult.stocks.length === 0 && !stocksLoading ? (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0D131C] px-4 py-2.5 text-xs text-slate-400">
              <span>{stocksNotice}</span>
              {dataMode === 'live' ? (
                <button
                  type="button"
                  onClick={() => onDataModeChange('demo')}
                  className="rounded border border-blue-500/40 bg-blue-600/15 px-2.5 py-1 text-[11px] font-medium text-blue-300 hover:bg-blue-600/25 whitespace-nowrap shrink-0"
                >
                  Switch to DEMO Sample
                </button>
              ) : null}
            </div>
          ) : null}

          {flatItems.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-slate-400">
              No matching stocks, modules, or workspace commands for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <>
              {searchResult.stocks.length > 0 ? (
                <div className="py-1.5">
                  <div className="px-4 py-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    Equities (NSE / BSE)
                  </div>
                  {searchResult.stocks.map((item) => {
                    const idx = indexMap.get(item.key) ?? -1;
                    const isActive = idx === activeIndex;
                    const { stock } = item;
                    const symbolDisplay = stock.nseSymbol
                      ? stock.nseSymbol
                      : stock.bseScripCode
                        ? `BSE:${stock.bseScripCode}`
                        : stock.isin;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-palette-index={idx}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeItem(item)}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                          isActive ? 'bg-blue-600/15 text-slate-100' : 'hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-20 sm:w-24 shrink-0 font-mono text-xs font-semibold text-blue-300 truncate">
                            {symbolDisplay}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-100 truncate">
                              {stock.companyName}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {stock.sector}
                              {stock.bseScripCode && stock.nseSymbol
                                ? ` · BSE ${stock.bseScripCode}`
                                : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="font-mono text-xs tabular-nums text-slate-200 whitespace-nowrap">
                              {stock.lastPriceInr !== null
                                ? formatInrPerShare(stock.lastPriceInr)
                                : 'Price N/A'}
                            </div>
                            <div className="font-mono text-[11px] tabular-nums text-slate-500 whitespace-nowrap">
                              {stock.marketCapCr !== null
                                ? formatMarketCapCrores(stock.marketCapCr)
                                : stock.isin}
                            </div>
                          </div>
                          {isActive ? (
                            <ArrowRight
                              className="h-3.5 w-3.5 text-blue-400 shrink-0"
                              aria-hidden="true"
                            />
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {searchResult.modules.length > 0 ? (
                <div className="py-1.5">
                  <div className="px-4 py-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    Workspace Modules
                  </div>
                  {searchResult.modules.map((item) => {
                    const idx = indexMap.get(item.key) ?? -1;
                    const isActive = idx === activeIndex;
                    const Icon = MODULE_ICONS[item.module.id];
                    const isCurrentModule = item.module.id === activeModuleId;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-palette-index={idx}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeItem(item)}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                          isActive ? 'bg-blue-600/15 text-slate-100' : 'hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive || isCurrentModule ? 'text-blue-400' : 'text-slate-500'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="font-mono text-xs tabular-nums text-slate-500 w-7 shrink-0">
                            {item.module.index}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-slate-100 truncate">
                                {item.module.title}
                              </span>
                              {isCurrentModule ? (
                                <span className="text-[11px] font-medium text-blue-400 whitespace-nowrap">
                                  Active
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {item.module.category}
                            </div>
                          </div>
                        </div>

                        {item.shortcutLabel ? (
                          <kbd className="rounded border border-slate-700 bg-[#0B0F14] px-1.5 py-0.5 font-mono text-[11px] text-slate-300 whitespace-nowrap shrink-0">
                            {item.shortcutLabel}
                          </kbd>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {searchResult.actions.length > 0 ? (
                <div className="py-1.5">
                  <div className="px-4 py-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    Workspace Commands
                  </div>
                  {searchResult.actions.map((item) => {
                    const idx = indexMap.get(item.key) ?? -1;
                    const isActive = idx === activeIndex;
                    const ActionIcon =
                      item.action.id === 'lock-workspace'
                        ? Lock
                        : item.action.id === 'open-shortcuts-help'
                          ? HelpCircle
                          : item.action.id === 'open-architecture-spec'
                            ? Command
                            : SlidersHorizontal;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-palette-index={idx}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeItem(item)}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                          isActive ? 'bg-blue-600/15 text-slate-100' : 'hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ActionIcon
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-blue-400' : 'text-slate-500'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-100 truncate">
                              {item.action.title}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {item.action.subtitle}
                            </div>
                          </div>
                        </div>

                        {item.action.shortcutLabel ? (
                          <kbd className="rounded border border-slate-700 bg-[#0B0F14] px-1.5 py-0.5 font-mono text-[11px] text-slate-300 whitespace-nowrap shrink-0">
                            {item.action.shortcutLabel}
                          </kbd>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/90 bg-[#0D121B] px-4 py-2 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              <kbd className="rounded border border-slate-700 bg-[#0B0F14] px-1 py-0.5 font-mono text-[10px] text-slate-300">
                ↑↓
              </kbd>{' '}
              Navigate
            </span>
            <span>
              <kbd className="rounded border border-slate-700 bg-[#0B0F14] px-1 py-0.5 font-mono text-[10px] text-slate-300">
                Enter
              </kbd>{' '}
              Open
            </span>
            {showStockTargetBar ? (
              <span>
                <kbd className="rounded border border-slate-700 bg-[#0B0F14] px-1 py-0.5 font-mono text-[10px] text-slate-300">
                  Tab
                </kbd>{' '}
                Switch Stock Target
              </span>
            ) : null}
            <span>
              <kbd className="rounded border border-slate-700 bg-[#0B0F14] px-1 py-0.5 font-mono text-[10px] text-slate-300">
                Esc
              </kbd>{' '}
              Close
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenShortcutsHelp();
            }}
            className="text-[11px] font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
          >
            All Shortcuts (?)
          </button>
        </div>
      </div>
    </div>
  );
}
