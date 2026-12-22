import { useState, type ReactNode } from 'react';
import type { ExchangeScope } from '../../types/market';
import type { ModuleId, PlatformModuleDefinition } from '../../types/navigation';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface TerminalLayoutProps {
  activeModule: PlatformModuleDefinition;
  exchangeScope: ExchangeScope;
  onExchangeScopeChange: (scope: ExchangeScope) => void;
  onSelectModule: (id: ModuleId) => void;
  onOpenCommandPalette: () => void;
  onOpenArchitectureSpec: () => void;
  onLogout?: () => void;
  children: ReactNode;
}

export function TerminalLayout({
  activeModule,
  exchangeScope,
  onExchangeScopeChange,
  onSelectModule,
  onOpenCommandPalette,
  onOpenArchitectureSpec,
  onLogout,
  children,
}: TerminalLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="min-h-screen flex bg-[#0B0F14] text-slate-100">
      <Sidebar
        activeModuleId={activeModule.id}
        onSelectModule={onSelectModule}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        onLogout={onLogout}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeModule={activeModule}
          exchangeScope={exchangeScope}
          onExchangeScopeChange={onExchangeScopeChange}
          onOpenMobileNav={() => setMobileOpen(true)}
          onOpenCommandPalette={onOpenCommandPalette}
          onOpenArchitectureSpec={onOpenArchitectureSpec}
        />

        <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
