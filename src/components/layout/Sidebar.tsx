import {
  Activity,
  Award,
  BarChart3,
  Briefcase,
  Building2,
  Calculator,
  Compass,
  Database,
  FileText,
  Filter,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { groupModulesByCategory } from '../../utils/routing';
import type { ModuleId } from '../../types/navigation';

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

interface SidebarProps {
  activeModuleId: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onLogout?: () => void;
}

function SidebarContent({
  activeModuleId,
  onSelectModule,
  onCloseMobile,
  showCloseButton,
  collapsed,
  onToggleCollapse,
  onLogout,
}: {
  activeModuleId: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onCloseMobile: () => void;
  showCloseButton: boolean;
  collapsed: boolean;
  onToggleCollapse?: () => void;
  onLogout?: () => void;
}) {
  const groups = groupModulesByCategory();

  return (
    <div className="flex h-full flex-col bg-[#0D121B] border-r border-slate-800/90">
      <div
        className={`flex h-14 items-center border-b border-slate-800/90 shrink-0 ${
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        {!collapsed ? (
          <div className="min-w-0">
            <div className="font-display text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">
              INVESTOR360
            </div>
            <div className="text-[11px] text-slate-400 whitespace-nowrap">
              Indian Equity Research · NSE / BSE
            </div>
          </div>
        ) : null}

        {showCloseButton ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex h-10 w-10 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar navigation' : 'Collapse sidebar navigation'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-blue-500 shrink-0"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      <nav
        aria-label="Primary research modules"
        className={`flex-1 overflow-y-auto py-4 space-y-5 ${collapsed ? 'px-2' : 'px-3'}`}
      >
        {groups.map((group) => (
          <div key={group.category}>
            {!collapsed ? (
              <div className="px-2.5 pb-1.5 text-[11px] font-medium text-slate-500">
                {group.category}
              </div>
            ) : null}
            <ul className="space-y-0.5">
              {group.items.map((mod) => {
                const Icon = MODULE_ICONS[mod.id];
                const isActive = mod.id === activeModuleId;
                return (
                  <li key={mod.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectModule(mod.id);
                        onCloseMobile();
                      }}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={`${mod.index} ${mod.shortTitle}`}
                      title={collapsed ? `${mod.index}. ${mod.title}` : undefined}
                      className={`group flex w-full items-center rounded-md text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-blue-500 ${
                        collapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-2.5 py-2 text-left'
                      } ${
                        isActive
                          ? 'bg-blue-600/15 text-blue-300 font-medium border border-blue-500/30'
                          : 'text-slate-300 border border-transparent hover:bg-slate-800/60 hover:text-slate-100'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? 'text-blue-400' : 'text-slate-500 group-hover:text-slate-300'
                        }`}
                        aria-hidden="true"
                      />
                      {!collapsed ? (
                        <>
                          <span className="font-mono text-[11px] tabular-nums text-slate-500 shrink-0">
                            {mod.index}
                          </span>
                          <span className="truncate whitespace-nowrap">{mod.shortTitle}</span>
                        </>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div
        className={`border-t border-slate-800/90 py-3 text-xs text-slate-400 shrink-0 flex items-center ${
          collapsed ? 'justify-center px-2' : 'justify-between gap-2 px-4'
        }`}
      >
        {!collapsed ? (
          <div className="min-w-0">
            <div className="font-medium text-slate-300">Private Research Terminal</div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Single-tenant · No public access
            </div>
          </div>
        ) : null}
        {onLogout ? (
          <button
            type="button"
            onClick={onLogout}
            aria-label="Lock private workspace session"
            title="Lock Session"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-800 bg-[#0B0F14] text-slate-400 hover:text-slate-100 hover:border-slate-700 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function Sidebar({
  activeModuleId,
  onSelectModule,
  mobileOpen,
  onCloseMobile,
  collapsed,
  onToggleCollapse,
  onLogout,
}: SidebarProps) {
  return (
    <>
      <aside
        className={`hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:shrink-0 lg:flex-col transition-[width] duration-150 ${
          collapsed ? 'lg:w-16' : 'lg:w-64'
        }`}
      >
        <SidebarContent
          activeModuleId={activeModuleId}
          onSelectModule={onSelectModule}
          onCloseMobile={onCloseMobile}
          showCloseButton={false}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          onLogout={onLogout}
        />
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              onCloseMobile();
            }
          }}
        >
          <button
            type="button"
            aria-label="Dismiss navigation backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/70"
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">
            <SidebarContent
              activeModuleId={activeModuleId}
              onSelectModule={onSelectModule}
              onCloseMobile={onCloseMobile}
              showCloseButton={true}
              collapsed={false}
              onLogout={onLogout}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
