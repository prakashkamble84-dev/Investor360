import { ArrowLeft, Database, Layers, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { requestAiResearchBrief } from '../services/api';
import type { ExchangeCode, ExchangeScope, SystemHealthStatus } from '../types/market';
import type { DataContractField, PlatformModuleDefinition } from '../types/navigation';
import type { ScreenerStockRow } from '../types/screener';
import { formatInrPerShare, formatPercentage } from '../utils/formatters';
import {
  buildExchangeQuoteUrl,
  formatMarketCapCrores,
  formatRatioMultiple,
} from '../utils/screener';
import { DataTable, type DataColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Surface } from '../components/ui/Surface';

interface ModuleScaffoldProps {
  module: PlatformModuleDefinition;
  exchangeScope: ExchangeScope;
  health: SystemHealthStatus | null;
  selectedCompany?: ScreenerStockRow | null;
  onBackToDashboard: () => void;
  onBackToScreener?: () => void;
  onOpenFinancialAnalysis?: (company: ScreenerStockRow) => void;
}

export function ModuleScaffold({
  module,
  exchangeScope,
  health,
  selectedCompany = null,
  onBackToDashboard,
  onBackToScreener,
  onOpenFinancialAnalysis,
}: ModuleScaffoldProps) {
  const [symbol, setSymbol] = useState(
    selectedCompany?.nseSymbol ?? selectedCompany?.bseScripCode ?? '',
  );
  const [exchange, setExchange] = useState<ExchangeCode>(
    selectedCompany?.primaryExchange ?? (exchangeScope === 'BSE' ? 'BSE' : 'NSE'),
  );
  const [thesisPrompt, setThesisPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<string | null>(null);

  const contractColumns: ReadonlyArray<DataColumn<DataContractField>> = [
    {
      key: 'column',
      header: 'Field / Column',
      render: (field) => (
        <span className="font-mono text-xs font-medium text-slate-100">{field.column}</span>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (field) => <span className="font-mono text-xs text-blue-300">{field.type}</span>,
    },
    {
      key: 'unit',
      header: 'Unit / Format',
      render: (field) => (
        <span className="font-mono text-xs text-slate-300">{field.unitOrFormat}</span>
      ),
    },
    {
      key: 'notes',
      header: 'Architectural Notes',
      render: (field) => <span className="text-xs text-slate-400">{field.notes}</span>,
    },
  ];

  async function handleTestAiBrief(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAiError(null);
    setAiResult(null);

    if (!symbol.trim() || !thesisPrompt.trim()) {
      setAiError('Enter both an NSE/BSE ticker symbol and a research question.');
      return;
    }

    setAiLoading(true);
    try {
      const response = await requestAiResearchBrief({
        symbol: symbol.trim().toUpperCase(),
        exchange,
        thesisPrompt: thesisPrompt.trim(),
      });
      setAiResult(response.brief);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI endpoint.');
    } finally {
      setAiLoading(false);
    }
  }

  const exchangeLabel = exchangeScope === 'ALL' ? 'NSE & BSE' : `${exchangeScope} Only`;
  const exchangeFlowLabel = exchangeScope === 'ALL' ? 'NSE & BSE' : exchangeScope;
  const externalQuoteUrl = selectedCompany ? buildExchangeQuoteUrl(selectedCompany) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onBackToDashboard}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors focus-visible:outline-2 focus-visible:outline-blue-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Dashboard
            </button>
            {onBackToScreener && selectedCompany ? (
              <button
                type="button"
                onClick={onBackToScreener}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors focus-visible:outline-2 focus-visible:outline-blue-500"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to Screener
              </button>
            ) : null}
          </div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono text-sm tabular-nums text-blue-400">{module.index}</span>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100">
              {module.title}
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-400 max-w-2xl leading-relaxed">
            {module.summary}
          </p>
        </div>

        <div className="text-xs text-slate-400 shrink-0">
          <span>{module.category}</span>
          <span className="mx-1.5 text-slate-600" aria-hidden="true">
            ·
          </span>
          <span>{exchangeLabel}</span>
          <span className="mx-1.5 text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-200 font-medium">Foundation Blueprint</span>
        </div>
      </div>

      {selectedCompany ? (
        <Surface>
          <div className="p-4 sm:p-5 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <div className="text-xs text-slate-400">
                Linked Security Profile
                {selectedCompany.isDemo ? ' · DEMO Sample Record' : ''}
              </div>
              <h2 className="mt-0.5 font-display text-lg font-semibold text-slate-100">
                {selectedCompany.companyName}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="font-mono text-slate-200">ISIN: {selectedCompany.isin}</span>
                {selectedCompany.nseSymbol ? (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="font-mono text-slate-200">NSE:{selectedCompany.nseSymbol}</span>
                  </>
                ) : null}
                {selectedCompany.bseScripCode ? (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="font-mono text-slate-200">BSE:{selectedCompany.bseScripCode}</span>
                  </>
                ) : null}
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span>{selectedCompany.sector}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span>{selectedCompany.industry}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              {onOpenFinancialAnalysis ? (
                <button
                  type="button"
                  onClick={() => onOpenFinancialAnalysis(selectedCompany)}
                  className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
                >
                  Open Financial Analysis
                </button>
              ) : null}
              {externalQuoteUrl ? (
                <a
                  href={externalQuoteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-blue-300 hover:bg-slate-800 whitespace-nowrap"
                >
                  Open {selectedCompany.primaryExchange} Exchange Page
                </a>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80 text-xs">
            <div className="p-3.5">
              <div className="text-slate-500">Last Price ({selectedCompany.priceDataTier})</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {formatInrPerShare(selectedCompany.lastPriceInr)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-slate-500">Market Cap</div>
              <div className="mt-1 font-mono text-sm tabular-nums text-slate-200">
                {formatMarketCapCrores(selectedCompany.marketCapCr)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-slate-500">P/E · P/B</div>
              <div className="mt-1 font-mono text-sm tabular-nums text-slate-200">
                {selectedCompany.peRatio !== null ? selectedCompany.peRatio.toFixed(1) : '—'} ·{' '}
                {selectedCompany.pbRatio !== null ? selectedCompany.pbRatio.toFixed(1) : '—'}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-slate-500">ROE · ROCE</div>
              <div className="mt-1 font-mono text-sm tabular-nums text-slate-200">
                {formatPercentage(selectedCompany.roePct)} ·{' '}
                {formatPercentage(selectedCompany.rocePct)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-slate-500">Debt / Equity</div>
              <div className="mt-1 font-mono text-sm tabular-nums text-slate-200">
                {formatRatioMultiple(selectedCompany.debtToEquity)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-slate-500">Source & Basis</div>
              <div className="mt-1 text-slate-300 truncate">
                {selectedCompany.fundamentalSource ?? selectedCompany.marketDataSource ?? 'Unavailable'}
              </div>
            </div>
          </div>
        </Surface>
      ) : null}

      {/* Honest Empty Workspace Preview */}
      <Surface>
        <div className="p-4 sm:p-5 border-b border-slate-800/80">
          <SectionHeader
            title={`${module.title} Workspace`}
            description="Foundation scaffold reserved for upcoming build phase. No live financial data is fabricated."
          />
        </div>
        <EmptyState
          icon={<Layers className="h-5 w-5" aria-hidden="true" />}
          title={`${module.title} workspace queued for upcoming build phase`}
          description={`Architecture, navigation routing, and Supabase table bindings (${module.supabaseTables.join(', ')}) are initialized and ready. Live ${exchangeFlowLabel} workflows will attach directly to this surface.`}
        />
      </Surface>

      {/* Capabilities & Supabase Bindings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Surface className="p-5">
          <SectionHeader
            title="Planned Module Capabilities"
            description="Target analytical scope for long-term Indian equity workflows."
          />
          <ul className="mt-4 divide-y divide-slate-800/70 text-sm">
            {module.plannedCapabilities.map((item, idx) => (
              <li key={item} className="py-3 flex items-start gap-3">
                <span className="font-mono text-xs tabular-nums text-slate-500 mt-0.5">
                  0{idx + 1}
                </span>
                <span className="text-slate-200 leading-relaxed">{item}</span>
              </li>
            ))}
          </ul>
        </Surface>

        <Surface className="p-5">
          <SectionHeader
            title="Infrastructure Bindings"
            description="Database persistence and AI orchestration dependencies."
          />
          <div className="mt-4 divide-y divide-slate-800/70 text-sm">
            <div className="py-3">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Supabase Tables</span>
              </div>
              <div className="mt-1.5 font-mono text-xs text-slate-200">
                {module.supabaseTables.map((t) => `public.${t}`).join(' · ')}
              </div>
            </div>

            <div className="py-3">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Gemini API Integration</span>
              </div>
              <div className="mt-1.5 text-xs text-slate-200 leading-relaxed">
                {module.aiIntegration ?? 'Pure deterministic calculation & database persistence module (no LLM required).'}
              </div>
            </div>
          </div>
        </Surface>
      </div>

      {/* Data Contract Table */}
      <Surface>
        <div className="p-4 sm:p-5 border-b border-slate-800/80">
          <SectionHeader
            title="Database & TypeScript Data Contract"
            description="Canonical field definitions enforced across src/types/database.ts and PostgreSQL."
          />
        </div>
        <DataTable
          caption={`${module.title} data contract`}
          columns={contractColumns}
          rows={module.dataContract}
          getRowKey={(field) => `${module.id}-${field.column}`}
        />
      </Surface>

      {/* Module 09 Server-Side Gemini Proxy Contract Verification */}
      {module.id === 'ai-research-reports' ? (
        <Surface className="p-5">
          <SectionHeader
            title="Server-Side Gemini Proxy Endpoint (/api/ai/research-brief)"
            description={`Backend proxy status: ${
              health?.integrations.geminiServerProxy
                ? 'Configured via server environment'
                : 'Awaiting server GEMINI_API_KEY'
            }. Requests execute strictly on the Express server without exposing API keys to the browser.`}
          />

          <form onSubmit={handleTestAiBrief} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="ai-exchange"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Exchange
                </label>
                <select
                  id="ai-exchange"
                  value={exchange}
                  onChange={(e) => setExchange(e.target.value as ExchangeCode)}
                  className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="NSE">NSE</option>
                  <option value="BSE">BSE</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="ai-symbol"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Ticker / Scrip Code
                </label>
                <input
                  id="ai-symbol"
                  type="text"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  placeholder="e.g. TCS or 532540"
                  className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="ai-prompt"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Analytical Framework Question
              </label>
              <textarea
                id="ai-prompt"
                rows={3}
                value={thesisPrompt}
                onChange={(e) => setThesisPrompt(e.target.value)}
                placeholder="Outline key capital allocation and governance questions to evaluate before investing..."
                className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500">
                Model: gemini-4-hydrogen · Non-fabricating research framework mode
              </span>
              <button
                type="submit"
                disabled={aiLoading}
                className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-400"
              >
                {aiLoading ? 'Generating Framework...' : 'Test Server Proxy'}
              </button>
            </div>
          </form>

          {aiError ? (
            <div className="mt-4 rounded-md border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-300">
              {aiError}
            </div>
          ) : null}

          {aiResult ? (
            <div className="mt-4 rounded-md border border-slate-800 bg-[#0B0F14] p-4 text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
              {aiResult}
            </div>
          ) : null}
        </Surface>
      ) : null}
    </div>
  );
}
