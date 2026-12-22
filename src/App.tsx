import { useCallback, useEffect, useRef, useState } from 'react';
import { PrivateLoginGate } from './components/auth/PrivateLoginGate';
import { LandingPage } from './components/landing/LandingPage';
import { CommandPalette } from './components/layout/CommandPalette';
import { ShortcutHelpModal } from './components/layout/ShortcutHelpModal';
import { TerminalLayout } from './components/layout/TerminalLayout';
import { AiResearchReportsModule } from './modules/AiResearchReportsModule';
import { BacktestingModule } from './modules/BacktestingModule';
import { BusinessQualityModule } from './modules/BusinessQualityModule';
import { CompanyResearchModule } from './modules/CompanyResearchModule';
import { CorporateMonitoringModule } from './modules/CorporateMonitoringModule';
import { DataHealthModule } from './modules/DataHealthModule';
import { DashboardModule, type DashboardTab } from './modules/DashboardModule';
import { FinancialAnalysisModule } from './modules/FinancialAnalysisModule';
import { IntrinsicValuationModule } from './modules/IntrinsicValuationModule';
import { InvestmentScoringModule } from './modules/InvestmentScoringModule';
import { ModuleScaffold } from './modules/ModuleScaffold';
import { OpportunityDeskModule } from './modules/OpportunityDeskModule';
import { PortfolioTrackingModule } from './modules/PortfolioTrackingModule';
import { ScreenerModule } from './modules/ScreenerModule';
import { SmartAssistantModule } from './modules/SmartAssistantModule';
import { AdminControlCentreModule } from './modules/AdminControlCentreModule';
import { WhatsAppAutomationModule } from './modules/WhatsAppAutomationModule';
import { AppErrorBoundary } from './components/beta/AppErrorBoundary';
import { FeedbackWidget } from './components/beta/FeedbackWidget';
import { SimplifiedOnboardingModal } from './components/beta/SimplifiedOnboardingModal';
import {
  fetchOnboardingStateApi,
  trackBetaAnalyticsEventApi,
} from './services/betaApi';
import {
  fetchAuthStatus,
  fetchDashboardOverview,
  fetchSystemHealth,
  logoutPrivateWorkspace,
  setInMemoryAuthToken,
  type AuthenticatedSessionUser,
  type AuthLoginResponse,
  type AuthStatusResponse,
} from './services/api';
import type {
  DashboardDataMode,
  DashboardOverviewResponse,
  ExchangeScope,
  SystemHealthStatus,
} from './types/market';
import type { ModuleId } from './types/navigation';
import type { ScreenerStockRow } from './types/screener';
import {
  classifyGlobalShortcutKeydown,
  nextExchangeScope,
  type StockTargetModule,
} from './utils/commandPalette';
import { getModuleById, resolveModuleIdFromHash } from './utils/routing';

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authStatusError, setAuthStatusError] = useState<string | null>(null);
  const [sessionUser, setSessionUser] = useState<AuthenticatedSessionUser | null>(null);
  const [entryView, setEntryView] = useState<'landing' | 'auth'>('landing');

  const [activeModuleId, setActiveModuleId] = useState<ModuleId>(() =>
    resolveModuleIdFromHash(window.location.hash),
  );
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('overview');
  const [exchangeScope, setExchangeScope] = useState<ExchangeScope>('ALL');
  const [dataMode, setDataMode] = useState<DashboardDataMode>('live');
  const [selectedCompany, setSelectedCompany] = useState<ScreenerStockRow | null>(null);

  const [health, setHealth] = useState<SystemHealthStatus | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState<boolean>(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState<boolean>(false);
  const [pendingGChord, setPendingGChord] = useState<boolean>(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(false);
  const chordTimerRef = useRef<number | null>(null);

  const loadAuthStatus = useCallback(async () => {
    setAuthStatusError(null);
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
    } catch (err) {
      setAuthStatusError(err instanceof Error ? err.message : 'Unable to reach auth service');
    }
  }, []);

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const status = await fetchSystemHealth();
      setHealth(status);
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : 'Health check unavailable');
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const loadOverview = useCallback(async (mode: DashboardDataMode) => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const data = await fetchDashboardOverview(mode);
      setOverview(data);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Dashboard overview unavailable');
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAuthStatus();
  }, [loadAuthStatus]);

  useEffect(() => {
    if (sessionUser) {
      void loadHealth();
      void loadOverview(dataMode);
    }
  }, [sessionUser, dataMode, loadHealth, loadOverview]);

  useEffect(() => {
    if (!sessionUser) return;
    void fetchOnboardingStateApi()
      .then((state) => {
        if (!state.completed) {
          setOnboardingOpen(true);
        }
      })
      .catch(() => {
        // Non-blocking fallback
      });
    void trackBetaAnalyticsEventApi({
      eventType: 'SESSION_ACTIVE',
      moduleId: 'opportunity-desk',
    });
  }, [sessionUser]);

  useEffect(() => {
    const handleHashChange = () => {
      setActiveModuleId(resolveModuleIdFromHash(window.location.hash));
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleAuthenticated = useCallback((session: AuthLoginResponse) => {
    setInMemoryAuthToken(session.token);
    setSessionUser(session.user);
    // Prioritize Opportunity Desk as the main investor dashboard for controlled private beta
    setActiveModuleId('opportunity-desk');
    setDashboardTab('overview');
    window.location.hash = '#/opportunity-desk';
  }, []);

  const handleLogout = useCallback(() => {
    void logoutPrivateWorkspace().finally(() => {
      setInMemoryAuthToken(null);
      setSessionUser(null);
      setOverview(null);
      setSelectedCompany(null);
      setEntryView('landing');
      if (window.location.hash) {
        window.history.replaceState(null, '', '/');
      }
      void loadAuthStatus();
    });
  }, [loadAuthStatus]);

  const handleSelectModule = useCallback((id: ModuleId) => {
    setActiveModuleId(id);
    window.location.hash = `#/${id}`;
    void trackBetaAnalyticsEventApi({
      eventType: id === 'opportunity-desk' ? 'OPPORTUNITY_OPENED' : 'RESEARCH_VIEWED',
      moduleId: id,
    });
  }, []);

  const handleOpenCompanyProfile = useCallback((company: ScreenerStockRow) => {
    setSelectedCompany(company);
    setActiveModuleId('company-research');
    window.location.hash = '#/company-research';
  }, []);

  const handleOpenFinancialAnalysis = useCallback((company: ScreenerStockRow) => {
    setSelectedCompany(company);
    setActiveModuleId('financial-analysis');
    window.location.hash = '#/financial-analysis';
  }, []);

  const handleOpenBusinessQuality = useCallback((company: ScreenerStockRow) => {
    setSelectedCompany(company);
    setActiveModuleId('business-quality');
    window.location.hash = '#/business-quality';
  }, []);

  const handleOpenIntrinsicValuation = useCallback((company: ScreenerStockRow) => {
    setSelectedCompany(company);
    setActiveModuleId('intrinsic-valuation');
    window.location.hash = '#/intrinsic-valuation';
  }, []);

  const handleOpenArchitectureSpec = useCallback(() => {
    setActiveModuleId('dashboard');
    setDashboardTab('schema');
    window.location.hash = '#/dashboard';
  }, []);

  const handleSelectStockForModule = useCallback(
    (company: ScreenerStockRow, target: StockTargetModule) => {
      setSelectedCompany(company);
      setActiveModuleId(target);
      window.location.hash = `#/${target}`;
    },
    [],
  );

  const clearGChord = useCallback(() => {
    if (chordTimerRef.current !== null) {
      window.clearTimeout(chordTimerRef.current);
      chordTimerRef.current = null;
    }
    setPendingGChord(false);
  }, []);

  const startGChord = useCallback(() => {
    if (chordTimerRef.current !== null) {
      window.clearTimeout(chordTimerRef.current);
    }
    setPendingGChord(true);
    chordTimerRef.current = window.setTimeout(() => {
      setPendingGChord(false);
      chordTimerRef.current = null;
    }, 900);
  }, []);

  useEffect(() => {
    return () => {
      if (chordTimerRef.current !== null) {
        window.clearTimeout(chordTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!sessionUser) {
      setCommandPaletteOpen(false);
      setShortcutHelpOpen(false);
      clearGChord();
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }

      const decision = classifyGlobalShortcutKeydown(event, {
        paletteOpen: commandPaletteOpen,
        helpOpen: shortcutHelpOpen,
        pendingGChord,
      });

      if (decision.type === 'none') {
        if (pendingGChord && event.key.toLowerCase() !== 'g') {
          clearGChord();
        }
        return;
      }

      event.preventDefault();

      switch (decision.type) {
        case 'toggle-palette':
          clearGChord();
          setShortcutHelpOpen(false);
          setCommandPaletteOpen((prev) => !prev);
          break;
        case 'open-palette':
          clearGChord();
          setShortcutHelpOpen(false);
          setCommandPaletteOpen(true);
          break;
        case 'close-modal':
          clearGChord();
          setCommandPaletteOpen(false);
          setShortcutHelpOpen(false);
          break;
        case 'open-help':
          clearGChord();
          setCommandPaletteOpen(false);
          setShortcutHelpOpen((prev) => !prev);
          break;
        case 'start-g-chord':
          startGChord();
          break;
        case 'navigate-module':
          clearGChord();
          handleSelectModule(decision.moduleId);
          break;
        case 'open-architecture-spec':
          clearGChord();
          handleOpenArchitectureSpec();
          break;
        case 'cycle-exchange-scope':
          clearGChord();
          setExchangeScope((prev) => nextExchangeScope(prev));
          break;
        case 'toggle-data-mode':
          clearGChord();
          setDataMode((prev) => (prev === 'live' ? 'demo' : 'live'));
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    clearGChord,
    commandPaletteOpen,
    handleOpenArchitectureSpec,
    handleSelectModule,
    pendingGChord,
    sessionUser,
    shortcutHelpOpen,
    startGChord,
  ]);

  if (!sessionUser) {
    if (entryView === 'landing') {
      return (
        <LandingPage
          onEnterWorkspace={() => {
            setEntryView('auth');
            if (!authStatus && !authStatusError) {
              void loadAuthStatus();
            }
          }}
        />
      );
    }

    if (authStatusError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#0B0F14] px-4 text-slate-200">
          <div className="w-full max-w-md rounded-lg border border-slate-800 bg-[#111620] p-6 text-center space-y-3">
            <div className="font-display text-base font-semibold">INVESTOR360</div>
            <p className="text-xs text-red-300">{authStatusError}</p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setEntryView('landing')}
                className="rounded-md border border-slate-700 bg-[#0B0F14] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Back to Overview
              </button>
              <button
                type="button"
                onClick={() => void loadAuthStatus()}
                className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                Retry Connection
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (!authStatus) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#0B0F14] px-4 text-xs text-slate-400">
          Verifying private workspace security status...
        </div>
      );
    }

    return (
      <PrivateLoginGate
        authStatus={authStatus}
        onAuthenticated={handleAuthenticated}
        onBackToLanding={() => setEntryView('landing')}
      />
    );
  }

  const activeModule = getModuleById(activeModuleId);

  return (
    <>
      <TerminalLayout
        activeModule={activeModule}
        exchangeScope={exchangeScope}
        onExchangeScopeChange={setExchangeScope}
        onSelectModule={handleSelectModule}
        onOpenCommandPalette={() => {
          setShortcutHelpOpen(false);
          setCommandPaletteOpen(true);
        }}
        onOpenArchitectureSpec={handleOpenArchitectureSpec}
        onLogout={handleLogout}
      >
      <AppErrorBoundary activeModuleId={activeModule.id}>
      {activeModule.id === 'dashboard' ? (
        <DashboardModule
          activeTab={dashboardTab}
          onTabChange={setDashboardTab}
          exchangeScope={exchangeScope}
          onExchangeScopeChange={setExchangeScope}
          onSelectModule={handleSelectModule}
          health={health}
          healthLoading={healthLoading}
          healthError={healthError}
          onRefreshHealth={() => void loadHealth()}
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          overview={overview}
          overviewLoading={overviewLoading}
          overviewError={overviewError}
          onRefreshOverview={() => void loadOverview(dataMode)}
        />
      ) : activeModule.id === 'smart-assistant' ? (
        <SmartAssistantModule
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          onOpenStockModule={handleSelectStockForModule}
        />
      ) : activeModule.id === 'data-health' ? (
        <DataHealthModule />
      ) : activeModule.id === 'whatsapp-automation' ? (
        <WhatsAppAutomationModule />
      ) : activeModule.id === 'admin-control-centre' ? (
        <AdminControlCentreModule />
      ) : activeModule.id === 'opportunity-desk' ? (
        <OpportunityDeskModule
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          onOpenStockModule={handleSelectStockForModule}
        />
      ) : activeModule.id === 'screener' ? (
        <ScreenerModule
          exchangeScope={exchangeScope}
          onExchangeScopeChange={setExchangeScope}
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          onOpenCompanyProfile={handleOpenCompanyProfile}
          onOpenFinancialAnalysis={handleOpenFinancialAnalysis}
          onOpenIntrinsicValuation={handleOpenIntrinsicValuation}
        />
      ) : activeModule.id === 'backtesting' ? (
        <BacktestingModule
          dataMode={dataMode}
          onDataModeChange={setDataMode}
        />
      ) : activeModule.id === 'company-research' ? (
        <CompanyResearchModule
          exchangeScope={exchangeScope}
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          selectedCompany={selectedCompany}
          onOpenFinancialAnalysis={handleOpenFinancialAnalysis}
          onBackToScreener={() => handleSelectModule('screener')}
        />
      ) : activeModule.id === 'business-quality' ? (
        <BusinessQualityModule
          exchangeScope={exchangeScope}
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          selectedCompany={selectedCompany}
          onOpenFinancialAnalysis={handleOpenFinancialAnalysis}
          onOpenCompanyResearch={handleOpenCompanyProfile}
          onOpenIntrinsicValuation={handleOpenIntrinsicValuation}
          onBackToScreener={() => handleSelectModule('screener')}
        />
      ) : activeModule.id === 'financial-analysis' ? (
        <FinancialAnalysisModule
          exchangeScope={exchangeScope}
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          selectedCompany={selectedCompany}
          onOpenIntrinsicValuation={handleOpenIntrinsicValuation}
          onBackToScreener={() => handleSelectModule('screener')}
        />
      ) : activeModule.id === 'intrinsic-valuation' ? (
        <IntrinsicValuationModule
          exchangeScope={exchangeScope}
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          selectedCompany={selectedCompany}
          onOpenFinancialAnalysis={handleOpenFinancialAnalysis}
          onOpenBusinessQuality={handleOpenBusinessQuality}
          onBackToScreener={() => handleSelectModule('screener')}
        />
      ) : activeModule.id === 'investment-scoring' ? (
        <InvestmentScoringModule
          exchangeScope={exchangeScope}
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          selectedCompany={selectedCompany}
          onOpenFinancialAnalysis={handleOpenFinancialAnalysis}
          onOpenBusinessQuality={handleOpenBusinessQuality}
          onOpenIntrinsicValuation={handleOpenIntrinsicValuation}
          onBackToScreener={() => handleSelectModule('screener')}
        />
      ) : activeModule.id === 'portfolio-tracking' ? (
        <PortfolioTrackingModule
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          onOpenCompanyProfile={handleOpenCompanyProfile}
          onOpenFinancialAnalysis={handleOpenFinancialAnalysis}
          onOpenIntrinsicValuation={handleOpenIntrinsicValuation}
        />
      ) : activeModule.id === 'corporate-monitoring' ? (
        <CorporateMonitoringModule
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          selectedCompany={selectedCompany}
          onOpenCompanyResearch={handleOpenCompanyProfile}
        />
      ) : activeModule.id === 'ai-research-reports' ? (
        <AiResearchReportsModule
          dataMode={dataMode}
          onDataModeChange={setDataMode}
          selectedCompany={selectedCompany}
          onBackToScreener={() => handleSelectModule('screener')}
        />
      ) : (
        <ModuleScaffold
          module={activeModule}
          exchangeScope={exchangeScope}
          health={health}
          selectedCompany={selectedCompany}
          onBackToDashboard={() => handleSelectModule('dashboard')}
          onBackToScreener={() => handleSelectModule('screener')}
          onOpenFinancialAnalysis={handleOpenFinancialAnalysis}
        />
      )}
      </AppErrorBoundary>
      </TerminalLayout>

      <SimplifiedOnboardingModal
        open={onboardingOpen}
        onCompleted={() => {
          setOnboardingOpen(false);
          setActiveModuleId('opportunity-desk');
          window.location.hash = '#/opportunity-desk';
        }}
        onSkip={() => setOnboardingOpen(false)}
      />

      <FeedbackWidget activeModuleId={activeModule.id} />

      {pendingGChord ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-40 rounded-md border border-blue-500/40 bg-[#111620] px-3 py-2 text-xs text-slate-200 shadow-lg"
        >
          <span className="font-mono font-semibold text-blue-300">g</span>{' '}
          <span className="text-slate-400">
            → d Dashboard · h Assistant · t Data Health · w WhatsApp · u Admin · o Opp. Desk · x Backtest · s Screener · c Profile · b Quality · f Financials · v Valuation · i Scoring · p Portfolio · m Monitor · r Reports
          </span>
        </div>
      ) : null}

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        activeModuleId={activeModule.id}
        dataMode={dataMode}
        onDataModeChange={setDataMode}
        exchangeScope={exchangeScope}
        onExchangeScopeChange={setExchangeScope}
        selectedCompany={selectedCompany}
        onSelectModule={handleSelectModule}
        onSelectStockForModule={handleSelectStockForModule}
        onOpenArchitectureSpec={handleOpenArchitectureSpec}
        onOpenShortcutsHelp={() => setShortcutHelpOpen(true)}
        onLogout={handleLogout}
      />

      <ShortcutHelpModal
        open={shortcutHelpOpen}
        onClose={() => setShortcutHelpOpen(false)}
      />
    </>
  );
}
