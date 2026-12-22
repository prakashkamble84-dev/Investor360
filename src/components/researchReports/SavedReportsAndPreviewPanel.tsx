import {
  Download,
  FileSpreadsheet,
  FileText,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import type {
  GroundedCompanyContext,
  SavedResearchReportRecord,
} from '../../types/researchReport';
import { EmptyState } from '../ui/EmptyState';
import { Surface } from '../ui/Surface';

interface SavedReportsAndPreviewPanelProps {
  context: GroundedCompanyContext;
  savedReports: SavedResearchReportRecord[];
  activeReport: SavedResearchReportRecord | null;
  onSelectReport: (report: SavedResearchReportRecord) => void;
  onGenerateReport: (includeAiSynthesis: boolean, thesisFocus: string) => void;
  onDownloadPdf: (reportId: string) => void;
  onDeleteReport: (reportId: string) => void;
  generatingAi: boolean;
  generatingFactPack: boolean;
  downloadingId: string | null;
  deletingId: string | null;
}

export function SavedReportsAndPreviewPanel({
  context,
  savedReports,
  activeReport,
  onSelectReport,
  onGenerateReport,
  onDownloadPdf,
  onDeleteReport,
  generatingAi,
  generatingFactPack,
  downloadingId,
  deletingId,
}: SavedReportsAndPreviewPanelProps) {
  const [thesisFocus, setThesisFocus] = useState('');

  return (
    <div className="space-y-4">
      {/* Generator Toolbar */}
      <Surface className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Generate Institutional 14-Section Equity Research Report
            </h3>
            <p className="text-xs text-slate-400">
              Compiles all verified facts, 10-year statements, DCF/Owner Earnings scenarios, 3 independent scores, and monitoring disclosures into a downloadable PDF.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={generatingAi || generatingFactPack}
              onClick={() => onGenerateReport(false, thesisFocus)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-blue-400" />
              <span>
                {generatingFactPack ? 'Compiling Fact-Pack...' : 'Generate Fact-Pack PDF'}
              </span>
            </button>

            <button
              type="button"
              disabled={generatingAi || generatingFactPack}
              onClick={() => onGenerateReport(true, thesisFocus)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {generatingAi ? 'Synthesizing AI Report...' : 'Generate AI Research Report'}
              </span>
            </button>
          </div>
        </div>

        <input
          type="text"
          value={thesisFocus}
          onChange={(e) => setThesisFocus(e.target.value)}
          placeholder={`Optional analyst focus note for ${context.company.companyName} (e.g., margin durability, capex cycle, promoter pledging)...`}
          aria-label="Optional report thesis focus"
          className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
        />
      </Surface>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Saved Reports Archive */}
        <Surface className="p-4 lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-300">
              Saved Research Reports ({savedReports.length})
            </h4>
          </div>

          {savedReports.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-5 w-5 text-slate-400" />}
              title="No saved reports yet"
              description="Generate a Fact-Pack or Gemini AI Research Report above to archive and export as a formatted PDF."
              className="py-5 px-2"
            />
          ) : (
            <div className="space-y-2">
              {savedReports.map((rpt) => {
                const isSelected = activeReport?.id === rpt.id;
                const isDownloading = downloadingId === rpt.id;
                const isDeleting = deletingId === rpt.id;

                return (
                  <div
                    key={rpt.id}
                    className={`rounded-md border p-3 text-xs transition-colors ${
                      isSelected
                        ? 'border-blue-500/50 bg-blue-950/20'
                        : 'border-slate-800 bg-[#0B0F14] hover:border-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectReport(rpt)}
                      className="w-full text-left space-y-1"
                    >
                      <div className="font-semibold text-slate-100 leading-snug">
                        {rpt.companyName} ({rpt.tickerLabel})
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400 font-mono">
                        <span>{rpt.accountingBasis}</span>
                        <span>·</span>
                        <span>{rpt.modelUsed}</span>
                        <span>·</span>
                        <span>{rpt.createdAt.slice(0, 10)}</span>
                      </div>
                    </button>

                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => onDownloadPdf(rpt.id)}
                        className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        <Download className="h-3 w-3" />
                        <span>{isDownloading ? 'Exporting...' : 'Download PDF'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => onDeleteReport(rpt.id)}
                        aria-label={`Delete report ${rpt.reportTitle}`}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:border-red-500/40 hover:text-red-300 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>{isDeleting ? '...' : 'Delete'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Surface>

        {/* Full 14-Section Report Viewer */}
        <Surface className="p-4 lg:col-span-8 space-y-4">
          {!activeReport ? (
            <EmptyState
              icon={<FileText className="h-5 w-5 text-slate-400" />}
              title="Select or generate a report to preview"
              description="Reports include all 14 institutional sections with explicit separation of reported facts, deterministic calculations, and AI interpretations."
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
                <div className="min-w-0 space-y-1">
                  <h3 className="font-display text-base font-semibold text-slate-100">
                    {activeReport.document.reportTitle}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-mono">
                    <span>Generated {activeReport.createdAt.slice(0, 19).replace('T', ' ')}Z</span>
                    <span>·</span>
                    <span>Completeness: {activeReport.completenessStatus}</span>
                    <span>·</span>
                    <span>Mode: {activeReport.modelUsed}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={downloadingId === activeReport.id}
                  onClick={() => onDownloadPdf(activeReport.id)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    {downloadingId === activeReport.id ? 'Generating PDF...' : 'Download PDF'}
                  </span>
                </button>
              </div>

              <div className="space-y-4">
                {activeReport.document.sections.map((section) => (
                  <div
                    key={section.id}
                    className="rounded-md border border-slate-800/90 bg-[#0B0F14] p-3.5 space-y-2.5"
                  >
                    <h4 className="font-display text-sm font-semibold text-slate-100">
                      {section.title}
                    </h4>

                    {section.reportedFacts.length > 0 ? (
                      <div className="space-y-1">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                          Reported Facts
                        </div>
                        <ul className="space-y-1 text-xs text-slate-300">
                          {section.reportedFacts.map((fact, idx) => (
                            <li key={idx}>• {fact}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {section.calculatedMetrics.length > 0 ? (
                      <div className="space-y-1">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-400">
                          Calculated Metrics
                        </div>
                        <ul className="space-y-1 text-xs text-slate-200 font-mono">
                          {section.calculatedMetrics.map((metric, idx) => (
                            <li key={idx}>• {metric}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {section.tableHeaders && section.tableRows && section.tableRows.length > 0 ? (
                      <div className="overflow-x-auto pt-1">
                        <table className="w-full text-left text-[11px] font-mono tabular-nums">
                          <thead>
                            <tr className="border-b border-slate-800 text-slate-400">
                              {section.tableHeaders.map((h, idx) => (
                                <th
                                  key={h}
                                  className={`py-1.5 pr-2 ${idx === 0 ? 'text-left' : 'text-right'}`}
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60">
                            {section.tableRows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`py-1 pr-2 ${
                                      cIdx === 0 ? 'text-left text-slate-200' : 'text-right text-slate-300'
                                    }`}
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : null}

                    {section.aiOpinions.length > 0 ? (
                      <div className="space-y-1 border-t border-slate-800/80 pt-2">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-violet-400">
                          {activeReport.document.synthesisMode === 'AI_SYNTHESIS'
                            ? 'AI Analytical Interpretation'
                            : 'Analytical & Methodology Notice'}
                        </div>
                        <ul className="space-y-1 text-xs text-slate-300 italic">
                          {section.aiOpinions.map((op, idx) => (
                            <li key={idx}>• {op}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}
