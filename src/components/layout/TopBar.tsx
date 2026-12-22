import { Menu, Search } from 'lucide-react';
import type { ExchangeScope } from '../../types/market';
import type { PlatformModuleDefinition } from '../../types/navigation';
import { SegmentedControl } from '../ui/SegmentedControl';

interface TopBarProps {
  activeModule: PlatformModuleDefinition;
  exchangeScope: ExchangeScope;
  onExchangeScopeChange: (scope: ExchangeScope) => void;
  onOpenMobileNav: () => void;
  onOpenCommandPalette: () => void;
  onOpenArchitectureSpec: () => void;
}

const EXCHANGE_OPTIONS = [
  { value: 'ALL' as const, label: 'All Exchanges' },
  { value: 'NSE' as const, label: 'NSE' },
  { value: 'BSE' as const, label: 'BSE' },
];

export function TopBar({
  activeModule,
  exchangeScope,
  onExchangeScopeChange,
  onOpenMobileNav,
  onOpenCommandPalette,
  onOpenArchitectureSpec,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 sm:gap-6 border-b border-slate-800/90 bg-[#0B0F14]/95 px-4 sm:px-6 backdrop-blur-sm">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="flex h-10 w-10 items-center justify-center rounded-md border border-slate-800 bg-[#111620] text-slate-300 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 lg:hidden shrink-0"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="font-display font-semibold text-slate-300 whitespace-nowrap hidden sm:inline">
            INVESTOR360
          </span>
          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <span className="font-mono text-xs tabular-nums text-slate-400 whitespace-nowrap shrink-0">
            {activeModule.index}
          </span>
          <span className="font-display font-semibold text-slate-100 truncate">
            {activeModule.title}
          </span>
        </div>
      </div>

      <div className="hidden md:flex items-center shrink-0">
        <SegmentedControl
          ariaLabel="Filter market exchange scope"
          options={EXCHANGE_OPTIONS}
          value={exchangeScope}
          onChange={onExchangeScopeChange}
          size="sm"
        />
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open command palette and stock search (Ctrl+K)"
          title="Quick Jump & Stock Search (Ctrl+K)"
          className="flex items-center gap-2 rounded-md border border-slate-700/90 bg-[#111620] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 hover:bg-[#161B26] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
        >
          <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Quick Jump</span>
          <span className="sm:hidden">Search</span>
          <kbd className="hidden xl:inline rounded border border-slate-700 bg-[#0B0F14] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            Ctrl+K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onOpenArchitectureSpec}
          className="rounded-md bg-blue-600 px-3 sm:px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
        >
          <span className="hidden sm:inline">Architecture Spec</span>
          <span className="sm:hidden">Spec</span>
        </button>
      </div>
    </header>
  );
}
