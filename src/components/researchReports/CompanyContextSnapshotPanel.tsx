import { AlertTriangle, Calculator, Database, FileCheck2 } from 'lucide-react';
import type { GroundedCompanyContext } from '../../types/researchReport';
import {
  formatInrCrores,
  formatInrPerShare,
  formatPercentage,
} from '../../utils/formatters';
import { Surface } from '../ui/Surface';

interface CompanyContextSnapshotPanelProps {
  context: GroundedCompanyContext;
}

export function CompanyContextSnapshotPanel({ context }: CompanyContextSnapshotPanelProps) {
  const {
    company,
    activeBasis,
    completenessStatus,
    dataAsOfDate,
    dataWarnings,
    citations,
    financialAnalysis,
    qualityDossier,
    valuationWorkspace,
    scoringWorkspace,
    recentAnnouncements,
  } = context;

  const baseScenario = valuationWorkspace.calculation.scenarios.BASE;
  const ev = scoringWorkspace.evaluation;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Reported Facts */}
        <Surface className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-emerald-400" />
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Verified Reported Facts
              </h3>
            </div>
            <span className="whitespace-nowrap text-[11px] font-mono text-slate-400">
              Data As Of: {dataAsOfDate ?? 'Unavailable'}
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <dt className="text-[11px] text-slate-400">Market Price ({company.priceDataTier})</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-100">
                {formatInrPerShare(company.lastPriceInr)}
              </dd>
              <dd className="text-[10px] text-slate-500 truncate">
                {company.marketDataSource ?? 'Source unavailable'}
              </dd>
            </div>

            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <dt className="text-[11px] text-slate-400">Financial History ({activeBasis})</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-100">
                {financialAnalysis.annualStatements.length} / 10 Annual Years
              </dd>
              <dd className="text-[10px] text-slate-500 truncate">
                {financialAnalysis.statementSource ?? 'Filing ref unavailable'}
              </dd>
            </div>

            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <dt className="text-[11px] text-slate-400">Market Cap</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-100">
                {formatInrCrores(company.marketCapCr)}
              </dd>
            </div>

            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <dt className="text-[11px] text-slate-400">Monitored Filings</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-100">
                {recentAnnouncements.length} Disclosures
              </dd>
            </div>
          </dl>
        </Surface>

        {/* Deterministic Calculated Metrics */}
        <Surface className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-blue-400" />
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Deterministic Calculated Metrics
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              Completeness: {completenessStatus}
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <dt className="text-[11px] text-slate-400">Base Intrinsic Value</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-100">
                {formatInrPerShare(baseScenario.primaryIntrinsicValuePerShareInr)}
              </dd>
              <dd className="text-[10px] text-slate-400">
                MoS: {formatPercentage(baseScenario.primaryMarginOfSafetyPct, { signed: true })} ({baseScenario.primaryVerdict})
              </dd>
            </div>

            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <dt className="text-[11px] text-slate-400">Composite Investment Score</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-100">
                {ev.compositeScore.toFixed(1)} / 100 ({ev.rating})
              </dd>
              <dd className="text-[10px] text-slate-400">
                BQ {ev.businessQuality.score.toFixed(0)} · FS {ev.financialStrength.score.toFixed(0)} · Val {ev.valuationAttractiveness.score.toFixed(0)}
              </dd>
            </div>

            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <dt className="text-[11px] text-slate-400">5Y Rev / PAT CAGR</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-100">
                {formatPercentage(financialAnalysis.summaryMetrics.revenueCagr5YrPct)} /{' '}
                {formatPercentage(financialAnalysis.summaryMetrics.patCagr5YrPct)}
              </dd>
            </div>

            <div className="rounded border border-slate-800 bg-[#0B0F14] p-2.5">
              <dt className="text-[11px] text-slate-400">Phase 5 Dossier Scores</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-100">
                Biz {qualityDossier.businessQuality.score ?? 'N/A'} · Mgmt {qualityDossier.managementQuality.score ?? 'N/A'}
              </dd>
            </div>
          </dl>
        </Surface>
      </div>

      {/* Data Gaps & Conflicts */}
      <Surface className="p-4 space-y-2.5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          <h3 className="font-display text-sm font-semibold text-slate-100">
            Data Completeness, Staleness &amp; Conflict Flags ({dataWarnings.length})
          </h3>
        </div>
        {dataWarnings.length === 0 ? (
          <p className="text-xs text-emerald-300">
            All core 10-year financials, market pricing, quality evidence, and disclosures are present with no critical conflicts detected.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {dataWarnings.map((w) => (
              <div
                key={w.code}
                className={`rounded-md border p-2.5 text-xs ${
                  w.severity === 'CRITICAL'
                    ? 'border-red-500/40 bg-red-950/20 text-red-200'
                    : w.severity === 'WARNING'
                      ? 'border-amber-500/35 bg-amber-950/15 text-amber-200'
                      : 'border-slate-800 bg-[#0B0F14] text-slate-300'
                }`}
              >
                <div className="font-semibold">
                  [{w.kind}] {w.title}
                </div>
                <p className="mt-1 text-[11px] opacity-90 leading-relaxed">{w.detail}</p>
              </div>
            ))}
          </div>
        )}
      </Surface>

      {/* Grounded Citations */}
      <Surface className="p-4 space-y-2.5">
        <div className="flex items-center gap-2">
          <FileCheck2 className="h-4 w-4 text-slate-400" />
          <h3 className="font-display text-sm font-semibold text-slate-100">
            Verified Source Citations ({citations.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-800/70 text-xs">
          {citations.slice(0, 12).map((cit) => (
            <div key={cit.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <span className="font-mono text-[10px] text-blue-300 mr-2">[{cit.domain}]</span>
                <span className="font-medium text-slate-200">{cit.sourceName}</span>
                {cit.reference ? (
                  <span className="ml-2 text-slate-400">{cit.reference}</span>
                ) : null}
              </div>
              <span className="font-mono text-[11px] text-slate-500 shrink-0">
                {cit.sourceDate ?? 'No date'}
              </span>
            </div>
          ))}
        </div>
      </Surface>
    </div>
  );
}
