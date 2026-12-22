import { FileText, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { DigestEntryLine, ResearchDigest } from '../../types/smartAssistant';
import { EmptyState } from '../ui/EmptyState';
import { SectionHeader } from '../ui/SectionHeader';
import { Surface } from '../ui/Surface';

const FACT_TAG_STYLE = {
  VERIFIED_FACT: { label: 'Verified Fact', cls: 'text-emerald-300' },
  ESTIMATE: { label: 'Estimate', cls: 'text-blue-300' },
  AI_INTERPRETATION: { label: 'AI Interpretation', cls: 'text-violet-300' },
  MISSING_DATA: { label: 'Missing Data', cls: 'text-slate-400' },
} as const;

function DigestSection({
  title,
  entries,
}: {
  title: string;
  entries: DigestEntryLine[];
}) {
  if (entries.length === 0) return null;
  return (
    <div>
      <h4 className="text-xs font-mono uppercase tracking-wider text-slate-400">{title}</h4>
      <ul className="mt-2 divide-y divide-slate-800/70">
        {entries.map((entry, idx) => {
          const tag = FACT_TAG_STYLE[entry.factLabel];
          return (
            <li key={`${title}-${idx}`} className="py-2.5 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium text-slate-100">{entry.label}</span>
                <span className={`font-mono text-[11px] ${tag.cls}`}>
                  {tag.label}
                  {entry.timestamp ? ` · ${entry.timestamp.slice(0, 10)}` : ''}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-300 leading-relaxed">{entry.detail}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface DigestPanelProps {
  digests: ResearchDigest[];
  generating: boolean;
  onGenerate: (cadence: 'DAILY' | 'WEEKLY') => Promise<void>;
}

export function DigestPanel({ digests, generating, onGenerate }: DigestPanelProps) {
  const [selectedId, setSelectedId] = useState<string>(digests[0]?.id ?? '');
  const activeDigest = digests.find((d) => d.id === selectedId) ?? digests[0] ?? null;

  return (
    <div className="space-y-4">
      <Surface className="p-4 sm:p-5">
        <SectionHeader
          title="Automated Research Digests"
          description="Generate daily and weekly briefings grounded strictly in stored NSE/BSE data, separating verified facts, valuation estimates, and missing disclosures."
          action={
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={generating}
                onClick={() => void onGenerate('DAILY')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
                Generate Daily
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => void onGenerate('WEEKLY')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                Generate Weekly
              </button>
            </div>
          }
        />

        {digests.length > 1 ? (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800/80 pt-3">
            {digests.map((digest) => {
              const active = activeDigest?.id === digest.id;
              return (
                <button
                  key={digest.id}
                  type="button"
                  onClick={() => setSelectedId(digest.id)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-mono whitespace-nowrap transition-colors ${
                    active
                      ? 'border-blue-500/70 bg-blue-500/10 text-slate-100'
                      : 'border-slate-800 bg-[#0B0F14] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {digest.cadence} · {digest.dataAsOf.slice(0, 10)}
                </button>
              );
            })}
          </div>
        ) : null}
      </Surface>

      <Surface className="p-4 sm:p-6">
        {!activeDigest ? (
          <EmptyState
            icon={<FileText className="h-5 w-5" />}
            title="No research digests generated yet"
            description="Run a Daily or Weekly digest above to assemble verified facts, valuation estimates, portfolio developments, and Risk Radar alerts."
          />
        ) : (
          <div className="space-y-5">
            <div className="border-b border-slate-800/80 pb-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-slate-100">
                  {activeDigest.title}
                </h3>
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  Verified Facts: {activeDigest.verifiedFactsCount} · Estimates:{' '}
                  {activeDigest.estimatesCount}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-slate-200 leading-relaxed">
                {activeDigest.marketBriefing}
              </p>
              <p className="mt-2 text-xs text-slate-400">
                Source: {activeDigest.sourceLabel} · Generated{' '}
                {activeDigest.generatedAt.slice(0, 16).replace('T', ' ')} UTC
              </p>
            </div>

            <DigestSection title="Executive Summary" entries={activeDigest.summaryBullets} />
            <DigestSection
              title="Top Research Opportunities (Owner Approval Preserved)"
              entries={activeDigest.topOpportunities}
            />
            <DigestSection
              title="Attractive Valuation Candidates"
              entries={activeDigest.valuationCandidates}
            />
            <DigestSection
              title="Portfolio Developments"
              entries={activeDigest.portfolioDevelopments}
            />
            <DigestSection title="Risk Warnings" entries={activeDigest.riskWarnings} />

            {activeDigest.missingDataNotes.length > 0 ? (
              <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3.5">
                <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  Missing Data Disclosures
                </p>
                <ul className="mt-1.5 list-disc pl-4 space-y-1 text-xs text-slate-400">
                  {activeDigest.missingDataNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="border-t border-slate-800/80 pt-3 text-xs text-slate-500 leading-relaxed">
              {activeDigest.factVsInterpretationNote} {activeDigest.complianceNote}
            </p>
          </div>
        )}
      </Surface>
    </div>
  );
}
