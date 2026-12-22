import {
  AlertTriangle,
  Award,
  BookOpen,
  Calculator,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { QualityScoreSummaryCards } from '../components/research/QualityScoreSummaryCards';
import { ThesisDriversAndAiPanel } from '../components/research/ThesisDriversAndAiPanel';
import {
  type EditableCriterionDraft,
  TwelvePillarEvaluationGrid,
} from '../components/research/TwelvePillarEvaluationGrid';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import {
  fetchCompanyResearchDossier,
  fetchResearchCompanies,
  requestCompanyResearchInterpretationApi,
  saveCompanyResearchAssessmentApi,
} from '../services/api';
import type {
  CompanyResearchDossierResponse,
  CriterionEvaluation,
  CriterionRating,
  ResearchCompanySummary,
  ResearchCriterionKey,
} from '../types/companyResearch';
import type { DashboardDataMode, ExchangeScope } from '../types/market';
import type { ScreenerStockRow } from '../types/screener';
import { CRITERION_DEFINITIONS, RATING_SCORE_MAP } from '../utils/businessQuality';

interface BusinessQualityModuleProps {
  exchangeScope: ExchangeScope;
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
  selectedCompany: ScreenerStockRow | null;
  onOpenFinancialAnalysis?: (company: ScreenerStockRow) => void;
  onOpenCompanyResearch?: (company: ScreenerStockRow) => void;
  onOpenIntrinsicValuation?: (company: ScreenerStockRow) => void;
  onBackToScreener?: () => void;
}

const DATA_MODE_OPTIONS = [
  { value: 'live' as const, label: 'Live Feed' },
  { value: 'demo' as const, label: 'DEMO Sample' },
];

const MOAT_KEYS: ReadonlySet<ResearchCriterionKey> = new Set([
  'competitive_moat',
  'industry_position',
  'pricing_power',
]);

const GOVERNANCE_TRACKED_KEYS: ReadonlySet<ResearchCriterionKey> = new Set([
  'promoter_holding_pledging',
  'management_credibility',
  'related_party_transactions',
  'auditor_integrity',
  'governance_controversies',
  'subsidiary_risks',
]);

function buildDraftsFromDossier(
  dossier: CompanyResearchDossierResponse,
): Record<ResearchCriterionKey, EditableCriterionDraft> {
  const result = {} as Record<ResearchCriterionKey, EditableCriterionDraft>;
  for (const def of CRITERION_DEFINITIONS) {
    const found = dossier.criteria.find((c) => c.key === def.key);
    result[def.key] = {
      rating: found?.rating ?? 'UNAVAILABLE',
      analystNote: found?.analystNote ?? '',
      customEvidence: found?.evidence.filter((e) => e.origin === 'ANALYST_LOGGED') ?? [],
    };
  }
  return result;
}

function toScreenerRowProxy(summary: ResearchCompanySummary): ScreenerStockRow {
  return {
    id: summary.id,
    isin: summary.isin,
    nseSymbol: summary.nseSymbol,
    bseScripCode: summary.bseScripCode,
    primaryExchange: summary.primaryExchange,
    companyName: summary.companyName,
    sector: summary.sector,
    industry: summary.industry,
    marketCapCategory: summary.marketCapCategory,
    lastPriceInr: null,
    marketCapCr: null,
    peRatio: null,
    pbRatio: null,
    roePct: null,
    rocePct: null,
    debtToEquity: null,
    revenueGrowthPct: null,
    profitGrowthPct: null,
    priceDataTier: 'UNAVAILABLE',
    marketDataSource: null,
    marketDataUpdatedAt: null,
    fundamentalDataTier: 'UNAVAILABLE',
    fiscalYear: null,
    accountingBasis: null,
    fundamentalSource: null,
    fundamentalUpdatedAt: null,
    isDemo: summary.isDemo,
  };
}

function getGovernanceFlagStatus(
  criterion: CriterionEvaluation,
  draftRating: CriterionRating,
  hasDraftRedFlagEvidence: boolean,
): { label: 'RED FLAG' | 'WATCH' | 'CLEAR' | 'UNAVAILABLE'; toneClass: string } {
  if (criterion.hasRedFlag || draftRating === 'RED_FLAG' || hasDraftRedFlagEvidence) {
    return {
      label: 'RED FLAG',
      toneClass: 'border-red-800/80 bg-red-950/35 text-red-300',
    };
  }
  if (draftRating === 'WEAK' || draftRating === 'MIXED') {
    return {
      label: 'WATCH',
      toneClass: 'border-amber-800/70 bg-amber-950/30 text-amber-200',
    };
  }
  if (draftRating === 'UNAVAILABLE') {
    return {
      label: 'UNAVAILABLE',
      toneClass: 'border-slate-700 bg-slate-900/70 text-slate-400',
    };
  }
  return {
    label: 'CLEAR',
    toneClass: 'border-emerald-800/70 bg-emerald-950/30 text-emerald-300',
  };
}

export function BusinessQualityModule({
  exchangeScope,
  dataMode,
  onDataModeChange,
  selectedCompany,
  onOpenFinancialAnalysis,
  onOpenCompanyResearch,
  onOpenIntrinsicValuation,
  onBackToScreener,
}: BusinessQualityModuleProps) {
  const [companies, setCompanies] = useState<ResearchCompanySummary[]>([]);
  const [companiesLoading, setCompaniesLoading] = useState(true);
  const [companiesNotice, setCompaniesNotice] = useState<string | null>(null);
  const [companiesError, setCompaniesError] = useState<string | null>(null);
  const [databaseConnected, setDatabaseConnected] = useState(false);

  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(
    selectedCompany?.id ?? null,
  );
  const [selectionFallbackNote, setSelectionFallbackNote] = useState<string | null>(null);

  const [dossier, setDossier] = useState<CompanyResearchDossierResponse | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossierError, setDossierError] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<Record<ResearchCriterionKey, EditableCriterionDraft> | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadCompanies = useCallback(async (mode: DashboardDataMode) => {
    setCompaniesLoading(true);
    setCompaniesError(null);
    try {
      const res = await fetchResearchCompanies(mode);
      setCompanies(res.companies);
      setCompaniesNotice(res.databaseNotice);
      setDatabaseConnected(res.databaseConnected);
    } catch (err) {
      setCompaniesError(
        err instanceof Error
          ? err.message
          : 'Unable to load companies for business quality evaluation.',
      );
      setCompanies([]);
    } finally {
      setCompaniesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCompanies(dataMode);
  }, [dataMode, loadCompanies]);

  useEffect(() => {
    if (companies.length === 0) {
      setActiveCompanyId(null);
      setDossier(null);
      setDrafts(null);
      setSelectionFallbackNote(null);
      return;
    }

    if (selectedCompany) {
      const matched = companies.find(
        (c) => c.id === selectedCompany.id || c.isin === selectedCompany.isin,
      );
      if (matched) {
        setActiveCompanyId(matched.id);
        setSelectionFallbackNote(null);
        return;
      }
      setSelectionFallbackNote(
        `Business quality dossier for ${selectedCompany.companyName} is unavailable in ${dataMode === 'demo' ? 'DEMO' : 'Live'} storage; displaying ${companies[0].companyName}.`,
      );
    } else {
      setSelectionFallbackNote(null);
    }

    setActiveCompanyId((prev) => {
      if (prev && companies.some((c) => c.id === prev)) {
        return prev;
      }
      if (exchangeScope !== 'ALL') {
        const scoped = companies.find((c) =>
          exchangeScope === 'NSE' ? Boolean(c.nseSymbol) : Boolean(c.bseScripCode),
        );
        if (scoped) return scoped.id;
      }
      return companies[0].id;
    });
  }, [companies, selectedCompany, exchangeScope, dataMode]);

  const loadDossier = useCallback(async (companyId: string, mode: DashboardDataMode) => {
    setDossierLoading(true);
    setDossierError(null);
    setSaveNotice(null);
    setSaveError(null);
    setAiError(null);
    try {
      const res = await fetchCompanyResearchDossier(companyId, mode);
      setDossier(res);
      setDrafts(buildDraftsFromDossier(res));
    } catch (err) {
      setDossierError(
        err instanceof Error ? err.message : 'Unable to load business quality assessment.',
      );
    } finally {
      setDossierLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeCompanyId) return;
    void loadDossier(activeCompanyId, dataMode);
  }, [activeCompanyId, dataMode, loadDossier]);

  const hasUnsavedChanges = useMemo(() => {
    if (!dossier || !drafts) return false;
    for (const c of dossier.criteria) {
      const d = drafts[c.key];
      if (!d) continue;
      if (d.rating !== c.rating) return true;
      if ((d.analystNote || '') !== (c.analystNote || '')) return true;
      const committedAnalystEv = c.evidence.filter((e) => e.origin === 'ANALYST_LOGGED');
      if (d.customEvidence.length !== committedAnalystEv.length) return true;
      for (let i = 0; i < d.customEvidence.length; i += 1) {
        if (d.customEvidence[i].id !== committedAnalystEv[i]?.id) return true;
      }
    }
    return false;
  }, [dossier, drafts]);

  async function handleSaveAssessment() {
    if (!activeCompanyId || !drafts) return;
    setSaving(true);
    setSaveError(null);
    setSaveNotice(null);
    try {
      const criteriaPayload = CRITERION_DEFINITIONS.map((def) => {
        const d = drafts[def.key];
        return {
          key: def.key,
          rating: d.rating,
          analystNote: d.analystNote.trim() ? d.analystNote.trim() : null,
          customEvidence: d.customEvidence.map((ev) => ({
            id: ev.id,
            factSummary: ev.factSummary,
            sourceName: ev.sourceName,
            sourceDate: ev.sourceDate,
            sourceUrl: ev.sourceUrl,
            confidenceLevel: ev.confidenceLevel,
            isGovernanceRedFlag: ev.isGovernanceRedFlag,
          })),
        };
      });

      const updated = await saveCompanyResearchAssessmentApi(activeCompanyId, dataMode, {
        criteria: criteriaPayload,
      });
      setDossier(updated);
      setDrafts(buildDraftsFromDossier(updated));
      setSaveNotice(
        `Saved business quality & governance assessment for ${updated.company.companyName} (${updated.storageMode === 'supabase' ? 'Supabase RLS' : 'Session Store'}).`,
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save assessment.');
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateInterpretation(focusQuestion?: string) {
    if (!activeCompanyId) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const interpretation = await requestCompanyResearchInterpretationApi(
        activeCompanyId,
        dataMode,
        focusQuestion,
      );
      setDossier((prev) => (prev ? { ...prev, aiInterpretation: interpretation } : prev));
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Unable to generate Gemini quality & governance interpretation.',
      );
    } finally {
      setAiLoading(false);
    }
  }

  const moatCriteria = useMemo(
    () => (dossier ? dossier.criteria.filter((c) => MOAT_KEYS.has(c.key)) : []),
    [dossier],
  );

  const governanceCriteria = useMemo(
    () => (dossier ? dossier.criteria.filter((c) => GOVERNANCE_TRACKED_KEYS.has(c.key)) : []),
    [dossier],
  );

  const activeGovernanceFlagCount = useMemo(() => {
    if (!dossier || !drafts) return 0;
    return governanceCriteria.filter((c) => {
      const d = drafts[c.key];
      const hasCustomRedFlag = d?.customEvidence.some((e) => e.isGovernanceRedFlag) ?? false;
      const status = getGovernanceFlagStatus(c, d?.rating ?? c.rating, hasCustomRedFlag);
      return status.label === 'RED FLAG' || status.label === 'WATCH';
    }).length;
  }, [dossier, drafts, governanceCriteria]);

  const currentCompany =
    dossier?.company ?? companies.find((c) => c.id === activeCompanyId) ?? null;
  const isDemo = dataMode === 'demo';

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-400">
            03B · Business Quality & Management Assessment · Moat & Governance Flag Tracking
            {isDemo ? ' · DEMO Sample Mode' : ''}
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-semibold tracking-tight text-slate-100 text-balance">
            {currentCompany
              ? currentCompany.companyName
              : 'Business Quality & Management Assessment'}
          </h1>
          {currentCompany ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              {currentCompany.nseSymbol ? (
                <span className="font-mono text-slate-200">NSE:{currentCompany.nseSymbol}</span>
              ) : null}
              {currentCompany.nseSymbol && currentCompany.bseScripCode ? (
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
              ) : null}
              {currentCompany.bseScripCode ? (
                <span className="font-mono text-slate-200">BSE:{currentCompany.bseScripCode}</span>
              ) : null}
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="font-mono">ISIN:{currentCompany.isin}</span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span>{currentCompany.sector}</span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span>{currentCompany.industry}</span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full shrink-0">
          {companies.length > 0 ? (
            <div className="w-full sm:w-auto sm:max-w-[260px]">
              <label htmlFor="bq-company-select" className="sr-only">
                Select NSE or BSE company for business quality and governance scoring
              </label>
              <select
                id="bq-company-select"
                value={activeCompanyId ?? ''}
                onChange={(e) => {
                  setSelectionFallbackNote(null);
                  setActiveCompanyId(e.target.value);
                }}
                className="w-full rounded-md border border-slate-700 bg-[#111620] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none truncate"
              >
                {companies.map((c) => {
                  const code = c.nseSymbol ?? c.bseScripCode ?? c.isin;
                  return (
                    <option key={c.id} value={c.id}>
                      {code} · {c.companyName} ({c.evidenceCount} filings)
                    </option>
                  );
                })}
              </select>
            </div>
          ) : null}

          <SegmentedControl
            ariaLabel="Select business quality data mode"
            options={DATA_MODE_OPTIONS}
            value={dataMode}
            onChange={onDataModeChange}
            size="sm"
          />

          {currentCompany && onOpenCompanyResearch ? (
            <button
              type="button"
              onClick={() => onOpenCompanyResearch(toScreenerRowProxy(currentCompany))}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111620] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
              Dossier
            </button>
          ) : null}

          {currentCompany && onOpenFinancialAnalysis ? (
            <button
              type="button"
              onClick={() => onOpenFinancialAnalysis(toScreenerRowProxy(currentCompany))}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111620] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <TrendingUp className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
              Financials
            </button>
          ) : null}

          {currentCompany && onOpenIntrinsicValuation ? (
            <button
              type="button"
              onClick={() => onOpenIntrinsicValuation(toScreenerRowProxy(currentCompany))}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111620] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Calculator className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Valuation
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              if (activeCompanyId) {
                void loadDossier(activeCompanyId, dataMode);
              } else {
                void loadCompanies(dataMode);
              }
            }}
            disabled={companiesLoading || dossierLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111620] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${companiesLoading || dossierLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      {/* Explicit DEMO Notice */}
      {isDemo ? (
        <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 px-4 py-2.5 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <span className="font-mono font-semibold text-amber-300 mr-2">DEMO</span>
            Displaying illustrative NSE/BSE business quality & governance assessments. Deterministic scores (0–100) mark insufficient evidence as Unavailable, never zero, and remain strictly separated from Gemini AI interpretation.
          </div>
          <button
            type="button"
            onClick={() => onDataModeChange('live')}
            className="self-start sm:self-auto rounded-md border border-amber-700/60 bg-[#0B0F14] px-3 py-1 text-xs font-medium text-amber-200 hover:bg-amber-950/40 whitespace-nowrap"
          >
            Switch to Live Feed
          </button>
        </div>
      ) : null}

      {selectionFallbackNote ? (
        <div className="rounded-lg border border-slate-700 bg-[#111620] px-4 py-2 text-xs text-slate-300">
          {selectionFallbackNote}
        </div>
      ) : null}

      {saveNotice ? (
        <div className="rounded-lg border border-emerald-800/60 bg-emerald-950/20 px-4 py-2 text-xs text-emerald-200">
          {saveNotice}
        </div>
      ) : null}

      {companiesError || dossierError || saveError ? (
        <div
          role="alert"
          className="rounded-lg border border-red-900/60 bg-red-950/25 px-4 py-2.5 text-xs text-red-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
        >
          <span>{saveError ?? dossierError ?? companiesError}</span>
          <button
            type="button"
            onClick={() => {
              if (activeCompanyId) {
                void loadDossier(activeCompanyId, dataMode);
              } else {
                void loadCompanies(dataMode);
              }
            }}
            className="self-start sm:self-auto rounded-md border border-red-800/60 bg-[#0B0F14] px-3 py-1 text-xs font-medium text-red-200 hover:bg-red-950/40 whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Empty Live State */}
      {!companiesLoading && companies.length === 0 && !companiesError ? (
        <Surface>
          <EmptyState
            icon={<Award className="h-5 w-5" aria-hidden="true" />}
            title={
              databaseConnected
                ? 'No NSE/BSE company filings stored for quality assessment yet'
                : 'Supabase quality & governance repository not connected'
            }
            description={
              companiesNotice ??
              'Ingest company filings into public.company_research_evidence and public.companies in Supabase, or switch to DEMO Sample to inspect Business Quality scoring (0–100), Moat Analysis, and Governance Flag Tracking.'
            }
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onDataModeChange('demo')}
                  className="rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
                >
                  Preview DEMO Quality Assessment
                </button>
                {onBackToScreener ? (
                  <button
                    type="button"
                    onClick={onBackToScreener}
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Open Stock Screener
                  </button>
                ) : null}
              </div>
            }
          />
        </Surface>
      ) : null}

      {/* Active Assessment Workspace */}
      {dossier && drafts ? (
        <>
          {/* 1. Business Quality (0-100) & Management Quality (0-100) + Penalty Ledger */}
          <QualityScoreSummaryCards
            businessQuality={dossier.businessQuality}
            managementQuality={dossier.managementQuality}
            penaltiesApplied={dossier.penaltiesApplied}
            latestFilingDate={dossier.latestFilingDate}
            lastAssessedAt={dossier.lastAssessedAt}
          />

          {/* 2. Competitive Advantage Analysis & Governance Flag Tracker */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
            {/* Competitive Advantage & Moat Matrix */}
            <Surface className="flex flex-col">
              <div className="p-4 sm:p-5 border-b border-slate-800/80">
                <SectionHeader
                  title="Competitive Advantage & Moat Analysis"
                  description="Evaluates switching costs, segment market share, and pricing power from audited disclosures."
                />
              </div>

              <div className="divide-y divide-slate-800/80 flex-1">
                {moatCriteria.map((criterion) => {
                  const draft = drafts[criterion.key];
                  const effectiveRating = draft?.rating ?? criterion.rating;
                  const scoreVal = RATING_SCORE_MAP[effectiveRating];
                  const topEvidence = criterion.evidence[0] ?? draft?.customEvidence[0] ?? null;

                  return (
                    <div key={criterion.key} className="p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {String(criterion.order).padStart(2, '0')}
                          </span>
                          <span className="text-xs font-semibold text-slate-100">
                            {criterion.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-xs tabular-nums shrink-0">
                          <span className="text-slate-400">Wt {criterion.weightPct}%</span>
                          <span
                            className={
                              scoreVal === null
                                ? 'text-slate-500'
                                : scoreVal >= 75
                                  ? 'text-emerald-400 font-semibold'
                                  : scoreVal >= 55
                                    ? 'text-blue-300 font-semibold'
                                    : 'text-amber-300 font-semibold'
                            }
                          >
                            {scoreVal === null
                              ? 'Unavailable'
                              : `${effectiveRating} (${scoreVal}/100)`}
                          </span>
                        </div>
                      </div>

                      {criterion.quantitativeSignals.length > 0 ? (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
                          {criterion.quantitativeSignals.map((sig) => (
                            <span key={`${criterion.key}-moat-${sig.label}`} className="font-mono tabular-nums">
                              {sig.label}:{' '}
                              <span className="text-slate-200">{sig.value}</span>
                            </span>
                          ))}
                        </div>
                      ) : null}

                      {topEvidence ? (
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {topEvidence.factSummary}{' '}
                          <span className="font-mono text-[10px] text-slate-500">
                            ({topEvidence.sourceName} · {topEvidence.sourceDate} ·{' '}
                            {topEvidence.confidenceLevel})
                          </span>
                        </p>
                      ) : (
                        <p className="text-xs text-slate-500">
                          No moat evidence logged for this pillar yet.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </Surface>

            {/* Governance Flag Tracker */}
            <Surface className="flex flex-col">
              <div className="p-4 sm:p-5 border-b border-slate-800/80">
                <SectionHeader
                  title="Governance Flag Tracker"
                  description="Monitors promoter pledging, management credibility, RPTs, auditor integrity, controversies, and subsidiary risks."
                  action={
                    <span
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-[11px] whitespace-nowrap ${
                        activeGovernanceFlagCount > 0
                          ? 'border-amber-800/70 bg-amber-950/30 text-amber-200'
                          : 'border-emerald-800/70 bg-emerald-950/30 text-emerald-300'
                      }`}
                    >
                      {activeGovernanceFlagCount > 0 ? (
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      )}
                      {activeGovernanceFlagCount} Active Flag
                      {activeGovernanceFlagCount === 1 ? '' : 's'}
                    </span>
                  }
                />
              </div>

              <div className="divide-y divide-slate-800/80 flex-1">
                {governanceCriteria.map((criterion) => {
                  const draft = drafts[criterion.key];
                  const effectiveRating = draft?.rating ?? criterion.rating;
                  const hasCustomRedFlag =
                    draft?.customEvidence.some((e) => e.isGovernanceRedFlag) ?? false;
                  const flagStatus = getGovernanceFlagStatus(
                    criterion,
                    effectiveRating,
                    hasCustomRedFlag,
                  );
                  const flaggedEv =
                    [...criterion.evidence, ...(draft?.customEvidence ?? [])].find(
                      (e) => e.isGovernanceRedFlag,
                    ) ??
                    criterion.evidence[0] ??
                    null;

                  return (
                    <div
                      key={criterion.key}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {String(criterion.order).padStart(2, '0')}
                          </span>
                          <span className="text-xs font-semibold text-slate-100">
                            {criterion.shortTitle}
                          </span>
                        </div>
                        {flaggedEv ? (
                          <p className="text-[11px] text-slate-300 leading-relaxed">
                            {flaggedEv.factSummary}{' '}
                            <span className="font-mono text-[10px] text-slate-500">
                              ({flaggedEv.sourceDate})
                            </span>
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-500">
                            No verified governance filing recorded yet.
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-start">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-medium whitespace-nowrap ${flagStatus.toneClass}`}
                        >
                          {flagStatus.label === 'RED FLAG' || flagStatus.label === 'WATCH' ? (
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          ) : null}
                          {flagStatus.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Surface>
          </div>

          {/* 3. Full 12-Dimension Assessment & Evidence Persistence */}
          <TwelvePillarEvaluationGrid
            criteria={dossier.criteria}
            drafts={drafts}
            hasUnsavedChanges={hasUnsavedChanges}
            saving={saving}
            onUpdateDraft={(key, next) =>
              setDrafts((prev) => (prev ? { ...prev, [key]: next } : prev))
            }
            onSaveAssessment={() => void handleSaveAssessment()}
          />

          {/* 4. Verified Strengths/Weaknesses/Risks vs Separate Gemini AI Interpretation */}
          <ThesisDriversAndAiPanel
            companyName={dossier.company.companyName}
            strengths={dossier.strengths}
            weaknesses={dossier.weaknesses}
            growthDrivers={dossier.growthDrivers}
            keyRisks={dossier.keyRisks}
            governanceRedFlags={dossier.governanceRedFlags}
            aiInterpretation={dossier.aiInterpretation}
            aiLoading={aiLoading}
            aiError={aiError}
            onGenerateInterpretation={(q) => void handleGenerateInterpretation(q)}
          />
        </>
      ) : dossierLoading && activeCompanyId ? (
        <Surface>
          <div className="p-8 text-center text-xs text-slate-400">
            Loading business quality, moat & management governance assessment...
          </div>
        </Surface>
      ) : null}
    </div>
  );
}
