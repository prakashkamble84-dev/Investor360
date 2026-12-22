import { Briefcase, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { HoldingsTableAndLedger } from '../components/portfolio/HoldingsTableAndLedger';
import { PortfolioAllocationAndRisk } from '../components/portfolio/PortfolioAllocationAndRisk';
import {
  CsvImportModal,
  PortfolioFormModal,
  RecordTransactionModal,
} from '../components/portfolio/PortfolioModals';
import { PortfolioSummaryAndBenchmark } from '../components/portfolio/PortfolioSummaryAndBenchmark';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import {
  addPortfolioTransactionApi,
  commitPortfolioCsvImportApi,
  createPortfolioApi,
  deletePortfolioApi,
  deletePortfolioTransactionApi,
  downloadPortfolioCsvApi,
  fetchPortfolioWorkspaceApi,
  previewPortfolioCsvImportApi,
  updatePortfolioApi,
} from '../services/api';
import type { DashboardDataMode } from '../types/market';
import type {
  CreatePortfolioPayload,
  CreateTransactionPayload,
  PortfolioCsvImportPreviewResponse,
  PortfolioRecord,
  PortfolioTransactionRecord,
  PortfolioWorkspaceResponse,
} from '../types/portfolio';
import type { ScreenerStockRow } from '../types/screener';

interface PortfolioTrackingModuleProps {
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  onOpenCompanyProfile?: (company: ScreenerStockRow) => void;
  onOpenFinancialAnalysis?: (company: ScreenerStockRow) => void;
  onOpenIntrinsicValuation?: (company: ScreenerStockRow) => void;
}

const DATA_MODE_OPTIONS = [
  { value: 'live' as const, label: 'Live Feed' },
  { value: 'demo' as const, label: 'DEMO Sample' },
];

export function PortfolioTrackingModule({
  dataMode,
  onDataModeChange,
  onOpenCompanyProfile,
  onOpenFinancialAnalysis,
  onOpenIntrinsicValuation,
}: PortfolioTrackingModuleProps) {
  const [selectedPortfolioId, setSelectedPortfolioId] = useState<string>('ALL');
  const [workspace, setWorkspace] = useState<PortfolioWorkspaceResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [portfolioModalState, setPortfolioModalState] = useState<{
    open: boolean;
    mode: 'create' | 'rename';
    target: PortfolioRecord | null;
  }>({ open: false, mode: 'create', target: null });
  const [portfolioSubmitting, setPortfolioSubmitting] = useState(false);
  const [portfolioModalError, setPortfolioModalError] = useState<string | null>(null);

  const [pendingDeletePortfolio, setPendingDeletePortfolio] = useState<PortfolioRecord | null>(null);
  const [deletingPortfolio, setDeletingPortfolio] = useState(false);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txSubmitting, setTxSubmitting] = useState(false);
  const [txModalError, setTxModalError] = useState<string | null>(null);
  const [deletingTxId, setDeletingTxId] = useState<string | null>(null);

  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvPreview, setCsvPreview] = useState<PortfolioCsvImportPreviewResponse | null>(null);
  const [csvPreviewing, setCsvPreviewing] = useState(false);
  const [csvCommitting, setCsvCommitting] = useState(false);
  const [csvModalError, setCsvModalError] = useState<string | null>(null);

  const [exportingType, setExportingType] = useState<'holdings' | 'transactions' | null>(null);

  const loadWorkspace = useCallback(
    async (mode: DashboardDataMode, portfolioId: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchPortfolioWorkspaceApi(mode, portfolioId);
        setWorkspace(res);
        setSelectedPortfolioId(res.selectedPortfolioId);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load portfolio workspace.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadWorkspace(dataMode, 'ALL');
  }, [dataMode, loadWorkspace]);

  const handleSelectPortfolio = useCallback(
    (portfolioId: string) => {
      setSelectedPortfolioId(portfolioId);
      setPendingDeletePortfolio(null);
      void loadWorkspace(dataMode, portfolioId);
    },
    [dataMode, loadWorkspace],
  );

  const handleSubmitPortfolioForm = async (payload: CreatePortfolioPayload) => {
    setPortfolioSubmitting(true);
    setPortfolioModalError(null);
    try {
      if (portfolioModalState.mode === 'create') {
        const res = await createPortfolioApi(dataMode, payload);
        setWorkspace(res.workspace);
        setSelectedPortfolioId(res.workspace.selectedPortfolioId);
        setActionMessage(`Created portfolio "${res.portfolio.name}".`);
      } else if (portfolioModalState.target) {
        const res = await updatePortfolioApi(dataMode, portfolioModalState.target.id, payload);
        setWorkspace(res.workspace);
        setSelectedPortfolioId(res.workspace.selectedPortfolioId);
        setActionMessage(`Updated portfolio "${res.portfolio.name}".`);
      }
      setPortfolioModalState({ open: false, mode: 'create', target: null });
    } catch (err) {
      setPortfolioModalError(
        err instanceof Error ? err.message : 'Unable to save portfolio.',
      );
    } finally {
      setPortfolioSubmitting(false);
    }
  };

  const handleConfirmDeletePortfolio = async () => {
    if (!pendingDeletePortfolio) return;
    setDeletingPortfolio(true);
    setError(null);
    try {
      const deletedName = pendingDeletePortfolio.name;
      const res = await deletePortfolioApi(dataMode, pendingDeletePortfolio.id);
      setWorkspace(res.workspace);
      setSelectedPortfolioId(res.workspace.selectedPortfolioId);
      setPendingDeletePortfolio(null);
      setActionMessage(`Deleted portfolio "${deletedName}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete portfolio.');
    } finally {
      setDeletingPortfolio(false);
    }
  };

  const handleRecordTransaction = async (
    portfolioId: string,
    payload: CreateTransactionPayload,
  ) => {
    setTxSubmitting(true);
    setTxModalError(null);
    try {
      const res = await addPortfolioTransactionApi(dataMode, portfolioId, payload);
      setWorkspace(res.workspace);
      setSelectedPortfolioId(res.workspace.selectedPortfolioId);
      setTxModalOpen(false);
      setActionMessage(
        `Recorded ${res.transaction.transactionType} for ${res.transaction.tickerLabel} on ${res.transaction.transactionDate}.`,
      );
    } catch (err) {
      setTxModalError(err instanceof Error ? err.message : 'Unable to record transaction.');
    } finally {
      setTxSubmitting(false);
    }
  };

  const handleDeleteTransaction = async (tx: PortfolioTransactionRecord) => {
    setDeletingTxId(tx.id);
    setError(null);
    try {
      const res = await deletePortfolioTransactionApi(
        dataMode,
        tx.id,
        selectedPortfolioId,
      );
      setWorkspace(res.workspace);
      setSelectedPortfolioId(res.workspace.selectedPortfolioId);
      setActionMessage(
        `Removed ${tx.transactionType} transaction for ${tx.tickerLabel} (${tx.transactionDate}).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete transaction.');
    } finally {
      setDeletingTxId(null);
    }
  };

  const handlePreviewCsv = async (portfolioId: string, csvText: string) => {
    setCsvPreviewing(true);
    setCsvModalError(null);
    try {
      const res = await previewPortfolioCsvImportApi(dataMode, portfolioId, csvText);
      setCsvPreview(res);
    } catch (err) {
      setCsvModalError(err instanceof Error ? err.message : 'Unable to validate CSV rows.');
      setCsvPreview(null);
    } finally {
      setCsvPreviewing(false);
    }
  };

  const handleCommitCsv = async (portfolioId: string, csvText: string) => {
    setCsvCommitting(true);
    setCsvModalError(null);
    try {
      const res = await commitPortfolioCsvImportApi(dataMode, portfolioId, csvText);
      setWorkspace(res.workspace);
      setSelectedPortfolioId(res.workspace.selectedPortfolioId);
      setCsvModalOpen(false);
      setCsvPreview(null);
      setActionMessage(
        `Imported ${res.insertedCount} transaction(s)${
          res.skippedInvalidCount > 0 ? ` (${res.skippedInvalidCount} invalid row(s) skipped)` : ''
        }.`,
      );
    } catch (err) {
      setCsvModalError(err instanceof Error ? err.message : 'Unable to commit CSV import.');
    } finally {
      setCsvCommitting(false);
    }
  };

  const handleExportCsv = async (type: 'holdings' | 'transactions') => {
    setExportingType(type);
    setError(null);
    try {
      const res = await downloadPortfolioCsvApi(dataMode, selectedPortfolioId, type);
      setActionMessage(`Downloaded ${res.filename}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export CSV.');
    } finally {
      setExportingType(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <SectionHeader
          title="Personal Portfolio Management"
          description="Multi-portfolio NSE & BSE equity ledger with XIRR, corporate actions, concentration risk, NIFTY 50 benchmarking, and holding investment scores."
        />

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <SegmentedControl<DashboardDataMode>
            ariaLabel="Portfolio Data Feed Mode"
            value={dataMode}
            options={DATA_MODE_OPTIONS}
            onChange={(nextMode) => {
              setActionMessage(null);
              setPendingDeletePortfolio(null);
              onDataModeChange(nextMode);
            }}
          />
          <button
            type="button"
            onClick={() => void loadWorkspace(dataMode, selectedPortfolioId)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#111620] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-700 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {workspace?.databaseNotice ? (
        <div className="rounded-md border border-slate-800 bg-[#111620] px-3.5 py-2.5 text-xs text-slate-300">
          {workspace.databaseNotice}
        </div>
      ) : null}

      {actionMessage ? (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center justify-between gap-3">
          <span>{actionMessage}</span>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-[11px] text-emerald-200 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-md border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-[11px] text-red-200 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {pendingDeletePortfolio ? (
        <div className="rounded-md border border-red-500/40 bg-red-950/25 px-4 py-3 text-xs text-red-200 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            Delete portfolio <span className="font-semibold">{pendingDeletePortfolio.name}</span> and all of its recorded transactions? This cannot be undone.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPendingDeletePortfolio(null)}
              className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs text-slate-200 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deletingPortfolio}
              onClick={() => void handleConfirmDeletePortfolio()}
              className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
            >
              {deletingPortfolio ? 'Deleting...' : 'Confirm Delete'}
            </button>
          </div>
        </div>
      ) : null}

      {loading && !workspace ? (
        <Surface className="p-6 space-y-4">
          <div className="h-6 w-56 rounded bg-slate-800/80 animate-pulse" />
          <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-14 rounded bg-slate-800/60 animate-pulse" />
            ))}
          </div>
          <div className="h-44 rounded bg-slate-800/40 animate-pulse" />
        </Surface>
      ) : workspace && workspace.portfolios.length === 0 ? (
        <Surface className="p-8">
          <EmptyState
            icon={<Briefcase className="h-5 w-5" aria-hidden="true" />}
            title={
              dataMode === 'live'
                ? 'No Private Portfolios Created Yet'
                : 'No Portfolios in Workspace'
            }
            description={
              dataMode === 'live'
                ? 'Create your first private NSE/BSE equity portfolio to log buys, sells, dividends, splits, and bonuses with deterministic XIRR and risk analytics, or explore the DEMO Sample ledger.'
                : 'Create a portfolio to begin tracking transactions.'
            }
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPortfolioModalError(null);
                    setPortfolioModalState({ open: true, mode: 'create', target: null });
                  }}
                  className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Create First Portfolio
                </button>
                {dataMode === 'live' ? (
                  <button
                    type="button"
                    onClick={() => onDataModeChange('demo')}
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-4 py-2 text-xs font-medium text-slate-200 hover:border-slate-600 hover:text-white"
                  >
                    Explore DEMO Sample
                  </button>
                ) : null}
              </div>
            }
          />
        </Surface>
      ) : workspace ? (
        <>
          <PortfolioSummaryAndBenchmark
            mode={dataMode}
            portfolios={workspace.portfolios}
            selectedPortfolioId={selectedPortfolioId}
            onSelectPortfolio={handleSelectPortfolio}
            onOpenCreatePortfolio={() => {
              setPortfolioModalError(null);
              setPortfolioModalState({ open: true, mode: 'create', target: null });
            }}
            onOpenRenamePortfolio={(portfolio) => {
              setPortfolioModalError(null);
              setPortfolioModalState({ open: true, mode: 'rename', target: portfolio });
            }}
            onDeletePortfolio={(portfolio) => setPendingDeletePortfolio(portfolio)}
            onOpenRecordTransaction={() => {
              setTxModalError(null);
              setTxModalOpen(true);
            }}
            onOpenCsvImport={() => {
              setCsvModalError(null);
              setCsvPreview(null);
              setCsvModalOpen(true);
            }}
            onExportCsv={(type) => void handleExportCsv(type)}
            exportingType={exportingType}
            analytics={workspace.analytics}
          />

          <PortfolioAllocationAndRisk analytics={workspace.analytics} />

          <HoldingsTableAndLedger
            analytics={workspace.analytics}
            transactions={workspace.transactions}
            companies={workspace.companies}
            deletingTxId={deletingTxId}
            onDeleteTransaction={(tx) => void handleDeleteTransaction(tx)}
            onOpenCompanyProfile={onOpenCompanyProfile}
            onOpenFinancialAnalysis={onOpenFinancialAnalysis}
            onOpenIntrinsicValuation={onOpenIntrinsicValuation}
          />
        </>
      ) : null}

      {portfolioModalState.open ? (
        <PortfolioFormModal
          mode={portfolioModalState.mode}
          initialPortfolio={portfolioModalState.target}
          submitting={portfolioSubmitting}
          error={portfolioModalError}
          onClose={() =>
            setPortfolioModalState({ open: false, mode: 'create', target: null })
          }
          onSubmit={handleSubmitPortfolioForm}
        />
      ) : null}

      {txModalOpen && workspace ? (
        <RecordTransactionModal
          portfolios={workspace.portfolios}
          defaultPortfolioId={selectedPortfolioId}
          companies={workspace.companies}
          submitting={txSubmitting}
          error={txModalError}
          onClose={() => setTxModalOpen(false)}
          onSubmit={handleRecordTransaction}
        />
      ) : null}

      {csvModalOpen && workspace ? (
        <CsvImportModal
          portfolios={workspace.portfolios}
          defaultPortfolioId={selectedPortfolioId}
          preview={csvPreview}
          previewing={csvPreviewing}
          committing={csvCommitting}
          error={csvModalError}
          onClose={() => setCsvModalOpen(false)}
          onPreview={handlePreviewCsv}
          onCommit={handleCommitCsv}
        />
      ) : null}
    </div>
  );
}
