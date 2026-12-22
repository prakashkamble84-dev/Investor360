import {
  AlertTriangle,
  Database,
  FileText,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AiResearchAssistantPanel } from '../components/researchReports/AiResearchAssistantPanel';
import { CompanyContextSnapshotPanel } from '../components/researchReports/CompanyContextSnapshotPanel';
import { SavedReportsAndPreviewPanel } from '../components/researchReports/SavedReportsAndPreviewPanel';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import {
  askResearchAssistantApi,
  deleteSavedResearchReportApi,
  downloadResearchReportPdfApi,
  fetchResearchReportsWorkspaceApi,
  generateResearchReportApi,
} from '../services/api';
import type { AccountingBasis, DashboardDataMode } from '../types/market';
import type {
  AiAssistantTurn,
  ResearchReportsWorkspaceResponse,
  SavedResearchReportRecord,
} from '../types/researchReport';
import type { ScreenerStockRow } from '../types/screener';
import { formatExchangeIdentifier } from '../utils/formatters';

interface AiResearchReportsModuleProps {
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  selectedCompany: ScreenerStockRow | null;
  onBackToScreener?: () => void;
}

const DATA_MODE_OPTIONS = [
  { value: 'live' as const, label: 'Live Feed' },
  { value: 'demo' as const, label: 'DEMO Sample' },
];

const BASIS_OPTIONS = [
  { value: 'CONSOLIDATED' as const, label: 'Consolidated' },
  { value: 'STANDALONE' as const, label: 'Standalone' },
];

export function AiResearchReportsModule({
  dataMode,
  onDataModeChange,
  selectedCompany,
  onBackToScreener,
}: AiResearchReportsModuleProps) {
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(
    selectedCompany?.id ?? '',
  );
  const [basis, setBasis] = useState<AccountingBasis>('CONSOLIDATED');
  const [workspace, setWorkspace] = useState<ResearchReportsWorkspaceResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'reports' | 'assistant' | 'context'>('reports');
  const [activeReport, setActiveReport] = useState<SavedResearchReportRecord | null>(null);
  const [assistantTurns, setAssistantTurns] = useState<AiAssistantTurn[]>([]);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [askingAssistant, setAskingAssistant] = useState<boolean>(false);

  const [generatingAi, setGeneratingAi] = useState<boolean>(false);
  const [generatingFactPack, setGeneratingFactPack] = useState<boolean>(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadWorkspace = useCallback(
    async (mode: DashboardDataMode, companyId?: string, acctBasis: AccountingBasis = 'CONSOLIDATED') => {
      setLoading(true);
      setError(null);
      try {
        const ws = await fetchResearchReportsWorkspaceApi(
          mode,
          companyId || undefined,
          acctBasis,
        );
        setWorkspace(ws);
        if (ws.selectedCompanyId && ws.selectedCompanyId !== companyId) {
          setSelectedCompanyId(ws.selectedCompanyId);
        }
        setActiveReport((prev) => {
          if (prev && ws.savedReports.some((r) => r.id === prev.id)) {
            return ws.savedReports.find((r) => r.id === prev.id) ?? null;
          }
          return ws.savedReports[0] ?? null;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load AI Research Reports.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    setAssistantTurns([]);
    setAssistantError(null);
    void loadWorkspace(dataMode, selectedCompanyId, basis);
  }, [dataMode, selectedCompanyId, basis, loadWorkspace]);

  const handleAskQuestion = async (question: string) => {
    if (!workspace?.context) return;
    setAskingAssistant(true);
    setAssistantError(null);
    try {
      const turn = await askResearchAssistantApi(dataMode, {
        companyId: workspace.context.company.id,
        accountingBasis: workspace.context.activeBasis,
        question,
      });
      setAssistantTurns((prev) => [turn, ...prev]);
    } catch (err) {
      setAssistantError(err instanceof Error ? err.message : 'AI Research Assistant failed.');
    } finally {
      setAskingAssistant(false);
    }
  };

  const handleGenerateReport = async (includeAiSynthesis: boolean, thesisFocus: string) => {
    if (!workspace?.context) return;
    if (includeAiSynthesis) setGeneratingAi(true);
    else setGeneratingFactPack(true);

    setError(null);
    setActionNotice(null);
    try {
      const res = await generateResearchReportApi(dataMode, {
        companyId: workspace.context.company.id,
        accountingBasis: workspace.context.activeBasis,
        includeAiSynthesis,
        thesisFocus,
      });
      setWorkspace((prev) => (prev ? { ...prev, savedReports: res.savedReports } : prev));
      setActiveReport(res.report);
      setActionNotice(
        `Saved ${includeAiSynthesis ? 'AI Research Report' : 'Deterministic Fact-Pack Report'} for ${res.report.companyName}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report generation failed.');
    } finally {
      setGeneratingAi(false);
      setGeneratingFactPack(false);
    }
  };

  const handleDownloadPdf = async (reportId: string) => {
    setDownloadingId(reportId);
    setError(null);
    try {
      const { filename } = await downloadResearchReportPdfApi(dataMode, reportId);
      setActionNotice(`Downloaded institutional PDF report: ${filename}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export report PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    setDeletingId(reportId);
    setError(null);
    try {
      const res = await deleteSavedResearchReportApi(dataMode, reportId);
      setWorkspace((prev) => (prev ? { ...prev, savedReports: res.savedReports } : prev));
      setActiveReport((prev) =>
        prev?.id === reportId ? res.savedReports[0] ?? null : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete saved report.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="AI Research Assistant & Institutional Reports"
        description="Grounded NSE/BSE equity research synthesis and 14-section downloadable PDF reports separating reported facts, deterministic financial models, and AI opinions."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              value={dataMode}
              onChange={(nextMode) => {
                setSelectedCompanyId('');
                onDataModeChange(nextMode);
              }}
              options={DATA_MODE_OPTIONS}
              ariaLabel="Research reports data mode"
            />
            <SegmentedControl
              value={basis}
              onChange={setBasis}
              options={BASIS_OPTIONS}
              ariaLabel="Accounting basis"
            />
          </div>
        }
      />

      {error ? (
        <Surface className="border-red-500/40 bg-red-950/25 px-4 py-3 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </Surface>
      ) : null}

      {actionNotice ? (
        <Surface className="border-emerald-500/30 bg-emerald-950/20 px-4 py-2.5 text-xs text-emerald-200">
          {actionNotice}
        </Surface>
      ) : null}

      {workspace?.databaseNotice ? (
        <Surface className="border-slate-800 bg-slate-900/70 px-4 py-2.5 text-xs text-slate-300">
          {workspace.databaseNotice}
        </Surface>
      ) : null}

      {/* Company Picker Strip */}
      {workspace && workspace.companies.length > 0 ? (
        <Surface className="p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor="report-company-select" className="text-xs font-medium text-slate-300">
              Research Target:
            </label>
            <select
              id="report-company-select"
              value={workspace.selectedCompanyId ?? ''}
              onChange={(e) => setSelectedCompanyId(e.target.value)}
              className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {workspace.companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName} (
                  {formatExchangeIdentifier(c.primaryExchange, c.nseSymbol, c.bseScripCode)})
                </option>
              ))}
            </select>
          </div>

          {workspace.context ? (
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-400">
              <span>Basis: {workspace.context.activeBasis}</span>
              <span>·</span>
              <span>Completeness: {workspace.context.completenessStatus}</span>
              <span>·</span>
              <span>Warnings: {workspace.context.dataWarnings.length}</span>
            </div>
          ) : null}
        </Surface>
      ) : null}

      {/* Module Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('reports')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'reports'
              ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          <span>14-Section Reports &amp; PDF</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('assistant')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'assistant'
              ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>AI Research Assistant</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('context')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'context'
              ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          <Database className="h-3.5 w-3.5" />
          <span>Verified Facts &amp; Data Warnings</span>
        </button>
      </div>

      {loading ? (
        <Surface className="p-8 text-center text-xs text-slate-400">
          Assembling 10-year financial dossier, intrinsic valuation, scores, and disclosures...
        </Surface>
      ) : !workspace || !workspace.context ? (
        <Surface>
          <EmptyState
            title="No company records loaded"
            description="Connect your live Supabase NSE/BSE dataset or switch to DEMO Sample to research companies and export 14-section institutional PDF reports."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                {dataMode === 'live' ? (
                  <button
                    type="button"
                    onClick={() => onDataModeChange('demo')}
                    className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                  >
                    Switch to DEMO Sample
                  </button>
                ) : null}
                {onBackToScreener ? (
                  <button
                    type="button"
                    onClick={onBackToScreener}
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    Open Stock Screener
                  </button>
                ) : null}
              </div>
            }
          />
        </Surface>
      ) : activeTab === 'reports' ? (
        <SavedReportsAndPreviewPanel
          context={workspace.context}
          savedReports={workspace.savedReports}
          activeReport={activeReport}
          onSelectReport={setActiveReport}
          onGenerateReport={(includeAi, focus) => void handleGenerateReport(includeAi, focus)}
          onDownloadPdf={(id) => void handleDownloadPdf(id)}
          onDeleteReport={(id) => void handleDeleteReport(id)}
          generatingAi={generatingAi}
          generatingFactPack={generatingFactPack}
          downloadingId={downloadingId}
          deletingId={deletingId}
        />
      ) : activeTab === 'assistant' ? (
        <AiResearchAssistantPanel
          context={workspace.context}
          turns={assistantTurns}
          asking={askingAssistant}
          error={assistantError}
          onAskQuestion={(q) => void handleAskQuestion(q)}
        />
      ) : (
        <CompanyContextSnapshotPanel context={workspace.context} />
      )}
    </div>
  );
}
