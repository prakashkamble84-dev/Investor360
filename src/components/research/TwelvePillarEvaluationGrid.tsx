import { AlertOctagon, ExternalLink, Plus, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type {
  CriterionEvaluation,
  CriterionRating,
  EvidenceConfidenceLevel,
  EvidenceRecord,
  ResearchCriterionKey,
} from '../../types/companyResearch';
import { RATING_SCORE_MAP } from '../../utils/businessQuality';
import { SectionHeader } from '../ui/SectionHeader';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Surface } from '../ui/Surface';

type PillarFilter = 'ALL' | 'BUSINESS_QUALITY' | 'MANAGEMENT_GOVERNANCE';

export interface EditableCriterionDraft {
  rating: CriterionRating;
  analystNote: string;
  customEvidence: EvidenceRecord[];
}

interface TwelvePillarEvaluationGridProps {
  criteria: CriterionEvaluation[];
  drafts: Record<ResearchCriterionKey, EditableCriterionDraft>;
  hasUnsavedChanges: boolean;
  saving: boolean;
  onUpdateDraft: (key: ResearchCriterionKey, next: EditableCriterionDraft) => void;
  onSaveAssessment: () => void;
}

const PILLAR_FILTER_OPTIONS = [
  { value: 'ALL' as const, label: 'All 12 Criteria' },
  { value: 'BUSINESS_QUALITY' as const, label: 'Business Quality (7)' },
  { value: 'MANAGEMENT_GOVERNANCE' as const, label: 'Management & Governance (5)' },
];

const RATING_OPTIONS: ReadonlyArray<{ value: CriterionRating; label: string }> = [
  { value: 'STRONG', label: 'Strong (90)' },
  { value: 'ADEQUATE', label: 'Adequate (74)' },
  { value: 'MIXED', label: 'Mixed (54)' },
  { value: 'WEAK', label: 'Weak (32)' },
  { value: 'RED_FLAG', label: 'Red Flag (10)' },
  { value: 'UNAVAILABLE', label: 'Unavailable (N/A)' },
];

function getRatingBadgeClass(rating: CriterionRating): string {
  switch (rating) {
    case 'STRONG':
      return 'border-emerald-800/70 bg-emerald-950/35 text-emerald-300';
    case 'ADEQUATE':
      return 'border-blue-800/70 bg-blue-950/35 text-blue-300';
    case 'MIXED':
      return 'border-amber-800/70 bg-amber-950/30 text-amber-200';
    case 'WEAK':
      return 'border-orange-800/70 bg-orange-950/30 text-orange-300';
    case 'RED_FLAG':
      return 'border-red-800/80 bg-red-950/40 text-red-300';
    case 'UNAVAILABLE':
      return 'border-slate-700 bg-slate-900/70 text-slate-400';
  }
}

function getSignalToneClass(tone: string): string {
  switch (tone) {
    case 'POSITIVE':
      return 'text-emerald-400';
    case 'WATCH':
      return 'text-amber-300';
    case 'RISK':
      return 'text-red-400';
    case 'UNAVAILABLE':
      return 'text-slate-500';
    default:
      return 'text-slate-200';
  }
}

export function TwelvePillarEvaluationGrid({
  criteria,
  drafts,
  hasUnsavedChanges,
  saving,
  onUpdateDraft,
  onSaveAssessment,
}: TwelvePillarEvaluationGridProps) {
  const [pillarFilter, setPillarFilter] = useState<PillarFilter>('ALL');
  const [openAddFormKey, setOpenAddFormKey] = useState<ResearchCriterionKey | null>(null);

  // Add evidence form state
  const [factSummary, setFactSummary] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [sourceDate, setSourceDate] = useState(new Date().toISOString().slice(0, 10));
  const [sourceUrl, setSourceUrl] = useState('');
  const [confidenceLevel, setConfidenceLevel] = useState<EvidenceConfidenceLevel>('HIGH');
  const [isRedFlag, setIsRedFlag] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const visibleCriteria =
    pillarFilter === 'ALL'
      ? criteria
      : criteria.filter((c) => c.pillar === pillarFilter);

  function openFormFor(key: ResearchCriterionKey) {
    setOpenAddFormKey((prev) => (prev === key ? null : key));
    setFactSummary('');
    setSourceName('');
    setSourceDate(new Date().toISOString().slice(0, 10));
    setSourceUrl('');
    setConfidenceLevel('HIGH');
    setIsRedFlag(false);
    setFormError(null);
  }

  function handleAddEvidence(criterionKey: ResearchCriterionKey) {
    const trimmedFact = factSummary.trim();
    const trimmedSource = sourceName.trim();
    const trimmedDate = sourceDate.trim();
    const trimmedUrl = sourceUrl.trim();

    if (trimmedFact.length < 10) {
      setFormError('Fact summary must be at least 10 characters.');
      return;
    }
    if (trimmedSource.length < 3) {
      setFormError('Provide a source reference (e.g. Annual Report FY2026, SEBI Reg 31).');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
      setFormError('Source date must be YYYY-MM-DD.');
      return;
    }
    let validatedUrl: string | null = null;
    if (trimmedUrl) {
      try {
        const parsed = new URL(trimmedUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setFormError('Source URL must start with http:// or https://');
          return;
        }
        validatedUrl = parsed.toString();
      } catch {
        setFormError('Enter a valid http:// or https:// URL or leave blank.');
        return;
      }
    }

    const currentDraft = drafts[criterionKey];
    const newRecord: EvidenceRecord = {
      id: `local-${Date.now()}`,
      criterionKey,
      factSummary: trimmedFact,
      sourceName: trimmedSource,
      sourceDate: trimmedDate,
      sourceUrl: validatedUrl,
      confidenceLevel,
      isGovernanceRedFlag: isRedFlag,
      isVerifiedFact: true,
      origin: 'ANALYST_LOGGED',
    };

    onUpdateDraft(criterionKey, {
      ...currentDraft,
      rating:
        isRedFlag
          ? 'RED_FLAG'
          : currentDraft.rating === 'UNAVAILABLE'
            ? 'ADEQUATE'
            : currentDraft.rating,
      customEvidence: [...currentDraft.customEvidence, newRecord],
    });
    setOpenAddFormKey(null);
    setFormError(null);
  }

  return (
    <Surface>
      <div className="p-4 sm:p-5 border-b border-slate-800/80 space-y-3">
        <SectionHeader
          title="12-Dimension Business Quality & Governance Rubric"
          description="Transparent weighted criteria grounded in reported filings, SEBI Reg 31 shareholding, and verifiable disclosures. Insufficient evidence remains Unavailable."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                ariaLabel="Filter 12 research criteria by pillar"
                options={PILLAR_FILTER_OPTIONS}
                value={pillarFilter}
                onChange={setPillarFilter}
                size="sm"
              />
              <button
                type="button"
                onClick={onSaveAssessment}
                disabled={saving}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  hasUnsavedChanges
                    ? 'bg-blue-600 text-white hover:bg-blue-500'
                    : 'border border-slate-700 bg-[#0B0F14] text-slate-200 hover:bg-slate-800'
                } disabled:opacity-50`}
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {saving ? 'Saving...' : hasUnsavedChanges ? 'Save Assessment' : 'Saved'}
              </button>
            </div>
          }
        />
      </div>

      <div className="divide-y divide-slate-800/80">
        {visibleCriteria.map((criterion) => {
          const draft = drafts[criterion.key] ?? {
            rating: criterion.rating,
            analystNote: criterion.analystNote ?? '',
            customEvidence: [],
          };
          const draftRawScore = RATING_SCORE_MAP[draft.rating];
          const baseEvidence = criterion.evidence.filter(
            (e) => e.origin !== 'ANALYST_LOGGED',
          );
          const allEvidence = [...baseEvidence, ...draft.customEvidence];
          const showAddForm = openAddFormKey === criterion.key;

          return (
            <div key={criterion.key} className="p-4 sm:p-5 space-y-3">
              {/* Criterion Header */}
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                      {String(criterion.order).padStart(2, '0')}
                    </span>
                    <h3 className="text-sm font-semibold text-slate-100">
                      {criterion.title}
                    </h3>
                    <span className="rounded border border-slate-800 bg-[#0B0F14] px-1.5 py-0.5 font-mono text-[10px] text-slate-300 tabular-nums">
                      Weight {criterion.weightPct}% ·{' '}
                      {criterion.pillar === 'BUSINESS_QUALITY' ? 'Business' : 'Governance'}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${getRatingBadgeClass(draft.rating)}`}
                    >
                      {draft.rating === 'UNAVAILABLE'
                        ? 'UNAVAILABLE'
                        : `${draft.rating.replace('_', ' ')} (${draftRawScore})`}
                    </span>
                    {criterion.hasRedFlag || draft.rating === 'RED_FLAG' ? (
                      <span className="inline-flex items-center gap-1 rounded border border-red-800/80 bg-red-950/40 px-1.5 py-0.5 font-mono text-[10px] font-medium text-red-300">
                        <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                        RED FLAG
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {criterion.description}
                  </p>
                </div>

                {/* Rating Selector & Add Evidence Trigger */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label htmlFor={`rating-${criterion.key}`} className="sr-only">
                    Rating for {criterion.title}
                  </label>
                  <select
                    id={`rating-${criterion.key}`}
                    value={draft.rating}
                    onChange={(e) =>
                      onUpdateDraft(criterion.key, {
                        ...draft,
                        rating: e.target.value as CriterionRating,
                      })
                    }
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    {RATING_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => openFormFor(criterion.key)}
                    aria-label={`Add verified evidence for ${criterion.title}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Evidence
                  </button>
                </div>
              </div>

              {/* Quantitative Signals grounded in Financial / Shareholding Filings */}
              {criterion.quantitativeSignals.length > 0 ? (
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2 sm:gap-x-5 sm:gap-y-1.5 rounded border border-slate-800/80 bg-[#0B0F14] px-3 py-2 text-xs">
                  {criterion.quantitativeSignals.map((sig) => (
                    <div
                      key={`${criterion.key}-${sig.label}`}
                      className="flex items-baseline justify-between sm:justify-start gap-2"
                    >
                      <span className="text-slate-400 shrink-0">{sig.label}:</span>
                      <div className="flex items-baseline gap-1.5 text-right sm:text-left">
                        <span
                          className={`font-mono font-medium tabular-nums ${getSignalToneClass(sig.tone)}`}
                        >
                          {sig.value}
                        </span>
                        {sig.sourcePeriod ? (
                          <span className="font-mono text-[10px] text-slate-500 shrink-0">
                            ({sig.sourcePeriod})
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Inline Add Verified Evidence Form */}
              {showAddForm ? (
                <div className="rounded-md border border-blue-900/60 bg-[#0B0F14] p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-blue-200">
                      Log Verified Filing Evidence — {criterion.shortTitle}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenAddFormKey(null)}
                      className="text-xs text-slate-400 hover:text-slate-200"
                    >
                      Cancel
                    </button>
                  </div>

                  {formError ? (
                    <div role="alert" className="text-xs text-red-300">
                      {formError}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="sm:col-span-2 lg:col-span-4">
                      <label
                        htmlFor={`ev-fact-${criterion.key}`}
                        className="block text-[11px] font-medium text-slate-400 mb-1"
                      >
                        Verified Fact Summary (no speculation)
                      </label>
                      <textarea
                        id={`ev-fact-${criterion.key}`}
                        rows={2}
                        value={factSummary}
                        onChange={(e) => setFactSummary(e.target.value)}
                        placeholder="e.g. FY2026 Annual Report Note 36 discloses zero promoter share pledge and unmodified Big-4 audit report."
                        className="w-full rounded border border-slate-700 bg-[#111620] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`ev-source-${criterion.key}`}
                        className="block text-[11px] font-medium text-slate-400 mb-1"
                      >
                        Source Filing / Reference
                      </label>
                      <input
                        id={`ev-source-${criterion.key}`}
                        type="text"
                        value={sourceName}
                        onChange={(e) => setSourceName(e.target.value)}
                        placeholder="Annual Report FY2026 / SEBI Reg 31"
                        className="w-full rounded border border-slate-700 bg-[#111620] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`ev-date-${criterion.key}`}
                        className="block text-[11px] font-medium text-slate-400 mb-1"
                      >
                        Source Date
                      </label>
                      <input
                        id={`ev-date-${criterion.key}`}
                        type="date"
                        value={sourceDate}
                        onChange={(e) => setSourceDate(e.target.value)}
                        className="w-full rounded border border-slate-700 bg-[#111620] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`ev-conf-${criterion.key}`}
                        className="block text-[11px] font-medium text-slate-400 mb-1"
                      >
                        Confidence Level
                      </label>
                      <select
                        id={`ev-conf-${criterion.key}`}
                        value={confidenceLevel}
                        onChange={(e) =>
                          setConfidenceLevel(e.target.value as EvidenceConfidenceLevel)
                        }
                        className="w-full rounded border border-slate-700 bg-[#111620] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="HIGH">HIGH (Audited / Exchange Filing)</option>
                        <option value="MEDIUM">MEDIUM (Concall / Investor Deck)</option>
                        <option value="LOW">LOW (Industry / Secondary Check)</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor={`ev-url-${criterion.key}`}
                        className="block text-[11px] font-medium text-slate-400 mb-1"
                      >
                        Filing URL (Optional https://)
                      </label>
                      <input
                        id={`ev-url-${criterion.key}`}
                        type="url"
                        value={sourceUrl}
                        onChange={(e) => setSourceUrl(e.target.value)}
                        placeholder="https://www.bseindia.com/..."
                        className="w-full rounded border border-slate-700 bg-[#111620] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isRedFlag}
                        onChange={(e) => setIsRedFlag(e.target.checked)}
                        className="rounded border-slate-600 bg-[#111620]"
                      />
                      Flag as Governance / Financial Red Flag
                    </label>

                    <button
                      type="button"
                      onClick={() => handleAddEvidence(criterion.key)}
                      className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                    >
                      Attach Evidence Item
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Evidence List */}
              {allEvidence.length > 0 ? (
                <div className="space-y-1.5">
                  {allEvidence.map((ev) => (
                    <div
                      key={ev.id}
                      className={`rounded border px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 ${
                        ev.isGovernanceRedFlag
                          ? 'border-red-900/50 bg-red-950/15'
                          : 'border-slate-800/80 bg-[#0B0F14]/70'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-slate-200 leading-relaxed">{ev.factSummary}</p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[10px] text-slate-400">
                          <span className="text-slate-300">{ev.sourceName}</span>
                          <span>·</span>
                          <span>Date: {ev.sourceDate}</span>
                          <span>·</span>
                          <span
                            className={
                              ev.confidenceLevel === 'HIGH'
                                ? 'text-emerald-400'
                                : ev.confidenceLevel === 'MEDIUM'
                                  ? 'text-blue-300'
                                  : 'text-amber-300'
                            }
                          >
                            {ev.confidenceLevel} CONFIDENCE
                          </span>
                          <span>·</span>
                          <span className="text-slate-500">
                            {ev.origin === 'ANALYST_LOGGED' ? 'Analyst Logged' : 'Verified Filing'}
                          </span>
                          {ev.sourceUrl ? (
                            <>
                              <span>·</span>
                              <a
                                href={ev.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-blue-400 hover:text-blue-300 underline"
                              >
                                Source
                                <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                              </a>
                            </>
                          ) : null}
                        </div>
                      </div>

                      {ev.origin === 'ANALYST_LOGGED' ? (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDraft(criterion.key, {
                              ...draft,
                              customEvidence: draft.customEvidence.filter(
                                (item) => item.id !== ev.id,
                              ),
                            })
                          }
                          aria-label={`Remove evidence from ${criterion.shortTitle}`}
                          className="self-start text-slate-500 hover:text-red-400 p-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded border border-dashed border-slate-800 px-3 py-2 text-xs text-slate-500">
                  No verified filing evidence recorded for this dimension yet. Attach disclosure evidence or leave rated Unavailable.
                </div>
              )}

              {/* Analyst Note */}
              <div>
                <label htmlFor={`note-${criterion.key}`} className="sr-only">
                  Analyst note for {criterion.title}
                </label>
                <input
                  id={`note-${criterion.key}`}
                  type="text"
                  value={draft.analystNote}
                  onChange={(e) =>
                    onUpdateDraft(criterion.key, {
                      ...draft,
                      analystNote: e.target.value,
                    })
                  }
                  placeholder="Optional analyst context or monitorable trigger..."
                  className="w-full rounded border border-slate-800/90 bg-[#0B0F14] px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
          );
        })}
      </div>
    </Surface>
  );
}
