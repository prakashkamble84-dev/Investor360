import { BookmarkPlus, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { Surface } from '../ui/Surface';
import type { SavedInvestmentScoreRecord } from '../../types/investmentScoring';

interface SavedScoresHistoryPanelProps {
  savedScores: SavedInvestmentScoreRecord[];
  storageMode: 'supabase' | 'workspace-session' | 'demo-session';
  companyName: string;
  saving: boolean;
  deletingId: string | null;
  saveError: string | null;
  saveSuccess: string | null;
  onSaveScore: (analystThesisNote: string) => Promise<void>;
  onLoadWeights: (record: SavedInvestmentScoreRecord) => void;
  onDeleteScore: (scoreId: string) => Promise<void>;
}

function getStorageLabel(mode: 'supabase' | 'workspace-session' | 'demo-session'): string {
  switch (mode) {
    case 'supabase':
      return 'Supabase RLS Vault';
    case 'workspace-session':
      return 'Private Session Store';
    case 'demo-session':
      return 'DEMO Session Store';
  }
}

export function SavedScoresHistoryPanel({
  savedScores,
  storageMode,
  companyName,
  saving,
  deletingId,
  saveError,
  saveSuccess,
  onSaveScore,
  onLoadWeights,
  onDeleteScore,
}: SavedScoresHistoryPanelProps) {
  const [note, setNote] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveScore(note.trim());
    setNote('');
  };

  return (
    <Surface className="p-4 sm:p-5 space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800/80 pb-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-100">
            Saved Investment Score Ledger
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Persist point-in-time investment scorecards for {companyName} and compare companies across your private workspace.
          </p>
        </div>
        <span className="font-mono text-[11px] text-slate-400 border border-slate-800 rounded px-2 py-1 bg-[#0B0F14]">
          Storage: {getStorageLabel(storageMode)}
        </span>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
        <div className="sm:col-span-9">
          <input
            type="text"
            maxLength={300}
            aria-label="Investment Score Thesis Note"
            placeholder={`Optional committee note for ${companyName} (e.g., High quality IT compounder; awaiting better margin of safety)...`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded border border-slate-800 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Score Snapshot'}
          </button>
        </div>
      </form>

      {saveError ? (
        <div className="rounded border border-red-800/80 bg-red-950/35 px-3 py-2 text-xs text-red-200">
          {saveError}
        </div>
      ) : null}
      {saveSuccess ? (
        <div className="rounded border border-emerald-800/70 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          {saveSuccess}
        </div>
      ) : null}

      {savedScores.length === 0 ? (
        <div className="rounded border border-slate-800/80 bg-[#0B0F14] py-6 text-center text-xs text-slate-400">
          No saved investment score snapshots yet. Save an evaluation above to build a historical audit ledger.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 text-left font-medium">Company</th>
                <th className="py-2 text-right font-medium">BQ / 100</th>
                <th className="py-2 text-right font-medium">FS / 100</th>
                <th className="py-2 text-right font-medium">VA / 100</th>
                <th className="py-2 text-right font-medium">Penalties</th>
                <th className="py-2 text-right font-medium">Composite</th>
                <th className="py-2 pl-3 text-left font-medium">Rating</th>
                <th className="py-2 text-left font-medium">Weights / Note</th>
                <th className="py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {savedScores.map((s) => (
                <tr key={s.id} className="border-b border-slate-800/60 hover:bg-slate-900/40">
                  <td className="py-2 pr-2">
                    <div className="font-medium text-slate-100">{s.companyName}</div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {s.tickerLabel} · {s.accountingBasis} · {s.scoredAt.slice(0, 10)}
                    </div>
                  </td>
                  <td className="py-2 text-right font-mono tabular-nums text-slate-200">
                    {s.businessQualityScore.toFixed(1)}
                  </td>
                  <td className="py-2 text-right font-mono tabular-nums text-slate-200">
                    {s.financialStrengthScore.toFixed(1)}
                  </td>
                  <td className="py-2 text-right font-mono tabular-nums text-slate-200">
                    {s.valuationAttractivenessScore.toFixed(1)}
                  </td>
                  <td className="py-2 text-right font-mono tabular-nums text-red-300">
                    -{s.totalPenaltyPoints.toFixed(1)}
                  </td>
                  <td className="py-2 text-right font-mono tabular-nums font-semibold text-slate-100">
                    {s.compositeScore.toFixed(1)}
                  </td>
                  <td className="py-2 pl-3 font-mono font-semibold text-slate-200">{s.rating}</td>
                  <td className="py-2 pr-2 max-w-[220px]">
                    <div className="font-mono text-[10px] text-slate-400">
                      {s.weights.businessQualityPct}/{s.weights.financialStrengthPct}/
                      {s.weights.valuationAttractivenessPct} · Cov {s.overallDataCoveragePct.toFixed(0)}%
                    </div>
                    {s.analystThesisNote ? (
                      <div className="text-[11px] text-slate-300 truncate">{s.analystThesisNote}</div>
                    ) : null}
                  </td>
                  <td className="py-2 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onLoadWeights(s)}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F14] px-2 py-1 text-[11px] text-slate-200 hover:border-slate-500"
                      >
                        <Upload className="h-3 w-3" />
                        Load
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === s.id}
                        onClick={() => void onDeleteScore(s.id)}
                        aria-label={`Delete score for ${s.companyName}`}
                        className="inline-flex items-center rounded border border-slate-800 bg-[#0B0F14] p-1 text-slate-400 hover:border-red-800 hover:text-red-300 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Surface>
  );
}
