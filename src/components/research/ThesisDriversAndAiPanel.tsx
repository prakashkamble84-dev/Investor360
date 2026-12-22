import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import type {
  AiResearchInterpretation,
  ResearchFindingItem,
} from '../../types/companyResearch';
import { SectionHeader } from '../ui/SectionHeader';
import { Surface } from '../ui/Surface';

interface ThesisDriversAndAiPanelProps {
  companyName: string;
  strengths: ResearchFindingItem[];
  weaknesses: ResearchFindingItem[];
  growthDrivers: ResearchFindingItem[];
  keyRisks: ResearchFindingItem[];
  governanceRedFlags: ResearchFindingItem[];
  aiInterpretation: AiResearchInterpretation | null;
  aiLoading: boolean;
  aiError: string | null;
  onGenerateInterpretation: (focusQuestion?: string) => void;
}

function FindingList({
  title,
  icon,
  items,
  emptyLabel,
  toneClass,
}: {
  title: string;
  icon: React.ReactNode;
  items: ResearchFindingItem[];
  emptyLabel: string;
  toneClass: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-200">
        {icon}
        <span>{title}</span>
        <span className="font-mono text-[11px] font-normal text-slate-500">
          ({items.length})
        </span>
      </div>

      {items.length === 0 ? (
        <div className="rounded border border-slate-800/80 bg-[#0B0F14] px-3 py-2.5 text-xs text-slate-500">
          {emptyLabel}
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className={`rounded border px-3 py-2.5 text-xs space-y-1 ${toneClass}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-slate-100">{item.title}</span>
                <span className="font-mono text-[10px] text-slate-400">
                  {item.isVerifiedFact ? 'VERIFIED FACT' : 'ANALYST NOTE'} ·{' '}
                  {item.confidenceLevel}
                </span>
              </div>
              <p className="text-slate-300 leading-relaxed">{item.detail}</p>
              <div className="font-mono text-[10px] text-slate-400">
                Source: {item.sourceName}
                {item.sourceDate ? ` · ${item.sourceDate}` : ''}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ThesisDriversAndAiPanel({
  companyName,
  strengths,
  weaknesses,
  growthDrivers,
  keyRisks,
  governanceRedFlags,
  aiInterpretation,
  aiLoading,
  aiError,
  onGenerateInterpretation,
}: ThesisDriversAndAiPanelProps) {
  const [focusQuestion, setFocusQuestion] = useState('');

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
      {/* Left: Verified Facts Synthesis */}
      <Surface className="xl:col-span-7 p-4 sm:p-5 space-y-5">
        <SectionHeader
          title="Verified Findings: Strengths, Weaknesses, Drivers & Risks"
          description="Aggregated deterministically from documented filing evidence and governance checks—strictly separated from AI interpretation."
        />

        {governanceRedFlags.length > 0 ? (
          <FindingList
            title="Governance Red Flags & Penalties"
            icon={<ShieldAlert className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />}
            items={governanceRedFlags}
            emptyLabel="No governance red flags detected."
            toneClass="border-red-900/60 bg-red-950/20"
          />
        ) : null}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FindingList
            title="Strengths"
            icon={<CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />}
            items={strengths}
            emptyLabel="No Strong-rated criteria with verified evidence yet."
            toneClass="border-emerald-900/40 bg-[#0B0F14]"
          />
          <FindingList
            title="Weaknesses"
            icon={<AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />}
            items={weaknesses}
            emptyLabel="No Weak or Mixed disclosures logged yet."
            toneClass="border-amber-900/40 bg-[#0B0F14]"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FindingList
            title="Long-Term Growth Drivers"
            icon={<TrendingUp className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />}
            items={growthDrivers}
            emptyLabel="Insufficient evidence on scalability or market share drivers."
            toneClass="border-slate-800 bg-[#0B0F14]"
          />
          <FindingList
            title="Key Risks & Threats"
            icon={<AlertTriangle className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />}
            items={keyRisks}
            emptyLabel="No key structural or subsidiary risks logged yet."
            toneClass="border-slate-800 bg-[#0B0F14]"
          />
        </div>
      </Surface>

      {/* Right: Separate Gemini Research Interpretation */}
      <Surface className="xl:col-span-5 p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-blue-300">
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              AI Interpretation · Separate from Verified Facts
            </div>
            <h2 className="mt-1 font-display text-base font-semibold text-slate-100">
              Gemini Research Interpretation
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 leading-relaxed">
              Synthesizes only the verified evidence logged for {companyName}. Never invents management quotes or undisclosed figures.
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <label htmlFor="gemini-focus-question" className="block text-xs font-medium text-slate-300">
            Optional Analyst Focus Question
          </label>
          <input
            id="gemini-focus-question"
            type="text"
            value={focusQuestion}
            onChange={(e) => setFocusQuestion(e.target.value)}
            placeholder="e.g. Evaluate moat durability vs. GenAI disruption and capital allocation..."
            className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />

          <button
            type="button"
            onClick={() => onGenerateInterpretation(focusQuestion)}
            disabled={aiLoading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {aiLoading ? 'Interpreting Verified Evidence...' : 'Generate Gemini Interpretation'}
          </button>
        </div>

        {aiError ? (
          <div
            role="alert"
            className="rounded-md border border-amber-800/70 bg-amber-950/25 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed"
          >
            {aiError}
          </div>
        ) : null}

        {aiInterpretation ? (
          <div className="space-y-3 text-xs border-t border-slate-800/80 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
              <span>Model: {aiInterpretation.modelUsed}</span>
              <span>
                Interpreted: {aiInterpretation.interpretedAt.replace('T', ' ').slice(0, 16)}
              </span>
            </div>

            <div className="rounded border border-slate-800 bg-[#0B0F14] p-3 space-y-1.5">
              <div className="font-semibold text-slate-200">Executive Interpretation</div>
              <p className="text-slate-300 leading-relaxed">
                {aiInterpretation.executiveInterpretation}
              </p>
            </div>

            <div className="rounded border border-slate-800 bg-[#0B0F14] p-3 space-y-1.5">
              <div className="font-semibold text-slate-200">Moat Durability View</div>
              <p className="text-slate-300 leading-relaxed">
                {aiInterpretation.moatDurabilityView}
              </p>
            </div>

            <div className="rounded border border-slate-800 bg-[#0B0F14] p-3 space-y-1.5">
              <div className="font-semibold text-slate-200">Governance & Stewardship View</div>
              <p className="text-slate-300 leading-relaxed">
                {aiInterpretation.governanceInterpretation}
              </p>
            </div>

            {aiInterpretation.questionsForManagement.length > 0 ? (
              <div className="rounded border border-slate-800 bg-[#0B0F14] p-3 space-y-1.5">
                <div className="font-semibold text-slate-200">
                  Diligence Questions for Management
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-300">
                  {aiInterpretation.questionsForManagement.map((q, idx) => (
                    <li key={idx}>{q}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {aiInterpretation.insufficientDataWarnings.length > 0 ? (
              <div className="rounded border border-amber-900/60 bg-amber-950/20 p-3 space-y-1.5">
                <div className="font-semibold text-amber-300">
                  Insufficient Evidence Warnings
                </div>
                <ul className="list-disc pl-4 space-y-1 text-amber-200/90">
                  {aiInterpretation.insufficientDataWarnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="text-[11px] text-slate-500 leading-relaxed">
              {aiInterpretation.disclaimer}
            </p>
          </div>
        ) : (
          <div className="rounded border border-dashed border-slate-800 p-4 text-xs text-slate-500 leading-relaxed">
            No Gemini interpretation generated for this session yet. Click{' '}
            <span className="text-slate-300">Generate Gemini Interpretation</span> to analyze the
            verified evidence above via the server-side proxy.
          </div>
        )}
      </Surface>
    </div>
  );
}
