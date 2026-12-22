import { Plus, RotateCcw, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ExchangeScope, MarketCapCategory } from '../../types/market';
import type {
  CustomCriterion,
  DataTierFilter,
  ScreenerFilterState,
  ScreenerMetricKey,
  ScreenerOperator,
} from '../../types/screener';
import {
  DATA_TIER_FILTERS,
  MARKET_CAP_CATEGORIES,
  SCREENER_METRIC_DEFINITIONS,
  SCREENER_OPERATORS,
} from '../../utils/screener';

interface ScreenerFilterPanelProps {
  filters: ScreenerFilterState;
  availableSectors: string[];
  isLoading: boolean;
  validationError: string | null;
  onChangeFilters: (next: ScreenerFilterState) => void;
  onApply: (nextFilters?: ScreenerFilterState) => void;
  onReset: () => void;
}

function parseInputNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function RangePairInput({
  idPrefix,
  label,
  minValue,
  maxValue,
  step = '0.1',
  onMinChange,
  onMaxChange,
}: {
  idPrefix: string;
  label: string;
  minValue: number | null;
  maxValue: number | null;
  step?: string;
  onMinChange: (value: number | null) => void;
  onMaxChange: (value: number | null) => void;
}) {
  return (
    <div className="space-y-1.5 min-w-0">
      <div className="text-xs font-medium text-slate-300 truncate">{label}</div>
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label htmlFor={`${idPrefix}-min`} className="sr-only">
            {label} minimum
          </label>
          <input
            id={`${idPrefix}-min`}
            type="number"
            step={step}
            value={minValue ?? ''}
            onChange={(e) => onMinChange(parseInputNumber(e.target.value))}
            placeholder="Min"
            className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-max`} className="sr-only">
            {label} maximum
          </label>
          <input
            id={`${idPrefix}-max`}
            type="number"
            step={step}
            value={maxValue ?? ''}
            onChange={(e) => onMaxChange(parseInputNumber(e.target.value))}
            placeholder="Max"
            className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}

export function ScreenerFilterPanel({
  filters,
  availableSectors,
  isLoading,
  validationError,
  onChangeFilters,
  onApply,
  onReset,
}: ScreenerFilterPanelProps) {
  const [customMetric, setCustomMetric] = useState<ScreenerMetricKey>('rocePct');
  const [customOperator, setCustomOperator] = useState<ScreenerOperator>('gte');
  const [customValue, setCustomValue] = useState<string>('');
  const [customValueTo, setCustomValueTo] = useState<string>('');
  const [customRuleError, setCustomRuleError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply(filters);
  }

  function handleAddCustomRule() {
    setCustomRuleError(null);
    const numVal = parseInputNumber(customValue);
    if (numVal === null) {
      setCustomRuleError('Enter a numeric threshold for the custom criterion.');
      return;
    }

    let numValTo: number | null = null;
    if (customOperator === 'between') {
      numValTo = parseInputNumber(customValueTo);
      if (numValTo === null) {
        setCustomRuleError('Enter both lower and upper bounds for "Between".');
        return;
      }
      if (numVal > numValTo) {
        setCustomRuleError('Lower bound cannot exceed upper bound.');
        return;
      }
    }

    if (filters.customCriteria.length >= 10) {
      setCustomRuleError('Maximum of 10 custom criteria allowed per screen.');
      return;
    }

    const newRule: CustomCriterion = {
      id: `rule-${Date.now()}`,
      metric: customMetric,
      operator: customOperator,
      value: numVal,
      valueTo: numValTo,
    };

    const next: ScreenerFilterState = {
      ...filters,
      customCriteria: [...filters.customCriteria, newRule],
    };
    onChangeFilters(next);
    onApply(next);
    setCustomValue('');
    setCustomValueTo('');
  }

  function handleRemoveCustomRule(ruleId: string) {
    const next: ScreenerFilterState = {
      ...filters,
      customCriteria: filters.customCriteria.filter((r) => r.id !== ruleId),
    };
    onChangeFilters(next);
    onApply(next);
  }

  const activeNumericFiltersCount = [
    filters.marketCapMinCr,
    filters.marketCapMaxCr,
    filters.peMin,
    filters.peMax,
    filters.pbMin,
    filters.pbMax,
    filters.roeMinPct,
    filters.roeMaxPct,
    filters.roceMinPct,
    filters.roceMaxPct,
    filters.debtToEquityMin,
    filters.debtToEquityMax,
    filters.revenueGrowthMinPct,
    filters.revenueGrowthMaxPct,
    filters.profitGrowthMinPct,
    filters.profitGrowthMaxPct,
  ].filter((v) => v !== null).length;

  const activeCount =
    (filters.search.trim() ? 1 : 0) +
    (filters.exchangeScope !== 'ALL' ? 1 : 0) +
    (filters.sector !== 'ALL' ? 1 : 0) +
    (filters.marketCapCategory !== 'ALL' ? 1 : 0) +
    (filters.dataTier !== 'ALL' ? 1 : 0) +
    activeNumericFiltersCount +
    filters.customCriteria.length;

  return (
    <form onSubmit={handleSubmit} className="divide-y divide-slate-800/80">
      {/* Primary Search & Universe Selectors */}
      <div className="px-4 py-3 sm:px-5 space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
            <SlidersHorizontal className="h-3.5 w-3.5 text-blue-400 shrink-0" aria-hidden="true" />
            <h2>Fundamental & Market Filters</h2>
            {activeCount > 0 ? (
              <span className="font-mono font-normal text-slate-400">
                · {activeCount} active
              </span>
            ) : null}
          </div>
          <span className="text-[11px] text-slate-500">
            Missing metrics remain uncoerced (never treated as 0)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          <div className="lg:col-span-4">
            <label
              htmlFor="screener-search"
              className="block text-[11px] font-medium text-slate-400 mb-1"
            >
              Company Name, Ticker, or ISIN
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                id="screener-search"
                type="search"
                value={filters.search}
                onChange={(e) =>
                  onChangeFilters({ ...filters, search: e.target.value })
                }
                placeholder="Search TCS, 500875, Pidilite..."
                className="w-full rounded-md border border-slate-800 bg-[#0B0F14] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="screener-exchange"
              className="block text-[11px] font-medium text-slate-400 mb-1"
            >
              Exchange
            </label>
            <select
              id="screener-exchange"
              value={filters.exchangeScope}
              onChange={(e) => {
                const next = {
                  ...filters,
                  exchangeScope: e.target.value as ExchangeScope,
                };
                onChangeFilters(next);
                onApply(next);
              }}
              className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL">All (NSE & BSE)</option>
              <option value="NSE">NSE Covered</option>
              <option value="BSE">BSE Covered</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="screener-sector"
              className="block text-[11px] font-medium text-slate-400 mb-1"
            >
              Sector
            </label>
            <select
              id="screener-sector"
              value={filters.sector}
              onChange={(e) => {
                const next = { ...filters, sector: e.target.value };
                onChangeFilters(next);
                onApply(next);
              }}
              className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL">All Sectors</option>
              {availableSectors.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="screener-mcap-tier"
              className="block text-[11px] font-medium text-slate-400 mb-1"
            >
              Market Cap Tier
            </label>
            <select
              id="screener-mcap-tier"
              value={filters.marketCapCategory}
              onChange={(e) => {
                const next = {
                  ...filters,
                  marketCapCategory: e.target.value as 'ALL' | MarketCapCategory,
                };
                onChangeFilters(next);
                onApply(next);
              }}
              className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL">All Cap Tiers</option>
              {MARKET_CAP_CATEGORIES.map((tier) => (
                <option key={tier} value={tier}>
                  {tier}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="screener-data-tier"
              className="block text-[11px] font-medium text-slate-400 mb-1"
            >
              Price Data Tier
            </label>
            <select
              id="screener-data-tier"
              value={filters.dataTier}
              onChange={(e) => {
                const next = {
                  ...filters,
                  dataTier: e.target.value as DataTierFilter,
                };
                onChangeFilters(next);
                onApply(next);
              }}
              className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {DATA_TIER_FILTERS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Multi-Factor Quantitative Ranges */}
      <div className="px-4 py-3 sm:px-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <RangePairInput
            idPrefix="filter-mcap"
            label="Market Cap (INR Cr)"
            step="100"
            minValue={filters.marketCapMinCr}
            maxValue={filters.marketCapMaxCr}
            onMinChange={(v) => onChangeFilters({ ...filters, marketCapMinCr: v })}
            onMaxChange={(v) => onChangeFilters({ ...filters, marketCapMaxCr: v })}
          />
          <RangePairInput
            idPrefix="filter-pe"
            label="P/E Ratio (x)"
            minValue={filters.peMin}
            maxValue={filters.peMax}
            onMinChange={(v) => onChangeFilters({ ...filters, peMin: v })}
            onMaxChange={(v) => onChangeFilters({ ...filters, peMax: v })}
          />
          <RangePairInput
            idPrefix="filter-pb"
            label="P/B Ratio (x)"
            minValue={filters.pbMin}
            maxValue={filters.pbMax}
            onMinChange={(v) => onChangeFilters({ ...filters, pbMin: v })}
            onMaxChange={(v) => onChangeFilters({ ...filters, pbMax: v })}
          />
          <RangePairInput
            idPrefix="filter-de"
            label="Debt / Equity (x)"
            step="0.05"
            minValue={filters.debtToEquityMin}
            maxValue={filters.debtToEquityMax}
            onMinChange={(v) => onChangeFilters({ ...filters, debtToEquityMin: v })}
            onMaxChange={(v) => onChangeFilters({ ...filters, debtToEquityMax: v })}
          />
          <RangePairInput
            idPrefix="filter-roe"
            label="ROE (%)"
            minValue={filters.roeMinPct}
            maxValue={filters.roeMaxPct}
            onMinChange={(v) => onChangeFilters({ ...filters, roeMinPct: v })}
            onMaxChange={(v) => onChangeFilters({ ...filters, roeMaxPct: v })}
          />
          <RangePairInput
            idPrefix="filter-roce"
            label="ROCE (%)"
            minValue={filters.roceMinPct}
            maxValue={filters.roceMaxPct}
            onMinChange={(v) => onChangeFilters({ ...filters, roceMinPct: v })}
            onMaxChange={(v) => onChangeFilters({ ...filters, roceMaxPct: v })}
          />
          <RangePairInput
            idPrefix="filter-rev-growth"
            label="Revenue Growth YoY (%)"
            minValue={filters.revenueGrowthMinPct}
            maxValue={filters.revenueGrowthMaxPct}
            onMinChange={(v) => onChangeFilters({ ...filters, revenueGrowthMinPct: v })}
            onMaxChange={(v) => onChangeFilters({ ...filters, revenueGrowthMaxPct: v })}
          />
          <RangePairInput
            idPrefix="filter-pat-growth"
            label="Profit Growth YoY (%)"
            minValue={filters.profitGrowthMinPct}
            maxValue={filters.profitGrowthMaxPct}
            onMinChange={(v) => onChangeFilters({ ...filters, profitGrowthMinPct: v })}
            onMaxChange={(v) => onChangeFilters({ ...filters, profitGrowthMaxPct: v })}
          />
        </div>
      </div>

      {/* Custom Screening Criteria Builder */}
      <div className="px-4 py-3 sm:px-5 space-y-2.5 bg-[#0E131C]">
        <div className="flex flex-col lg:flex-row lg:items-end gap-2.5">
          <div className="lg:mr-2 shrink-0 self-start lg:self-center">
            <h3 className="text-xs font-semibold text-slate-200">Custom Criteria</h3>
          </div>

          <div className="sm:w-52">
            <label
              htmlFor="custom-rule-metric"
              className="block text-[11px] font-medium text-slate-400 mb-1"
            >
              Metric
            </label>
            <select
              id="custom-rule-metric"
              value={customMetric}
              onChange={(e) => setCustomMetric(e.target.value as ScreenerMetricKey)}
              className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {SCREENER_METRIC_DEFINITIONS.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:w-28">
            <label
              htmlFor="custom-rule-operator"
              className="block text-[11px] font-medium text-slate-400 mb-1"
            >
              Operator
            </label>
            <select
              id="custom-rule-operator"
              value={customOperator}
              onChange={(e) => setCustomOperator(e.target.value as ScreenerOperator)}
              className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {SCREENER_OPERATORS.map((op) => (
                <option key={op.value} value={op.value}>
                  {op.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:w-28">
            <label
              htmlFor="custom-rule-value"
              className="block text-[11px] font-medium text-slate-400 mb-1"
            >
              {customOperator === 'between' ? 'From Value' : 'Threshold'}
            </label>
            <input
              id="custom-rule-value"
              type="number"
              step="0.01"
              value={customValue}
              onChange={(e) => setCustomValue(e.target.value)}
              placeholder="e.g. 20"
              className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {customOperator === 'between' ? (
            <div className="sm:w-28">
              <label
                htmlFor="custom-rule-value-to"
                className="block text-[11px] font-medium text-slate-400 mb-1"
              >
                To Value
              </label>
              <input
                id="custom-rule-value-to"
                type="number"
                step="0.01"
                value={customValueTo}
                onChange={(e) => setCustomValueTo(e.target.value)}
                placeholder="e.g. 50"
                className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
              />
            </div>
          ) : null}

          <button
            type="button"
            onClick={handleAddCustomRule}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Criterion
          </button>
        </div>

        {customRuleError ? (
          <p className="text-xs text-red-300" role="alert">
            {customRuleError}
          </p>
        ) : null}

        {filters.customCriteria.length > 0 ? (
          <div className="pt-1 divide-y divide-slate-800/70 border-t border-slate-800/70">
            {filters.customCriteria.map((rule, idx) => {
              const def = SCREENER_METRIC_DEFINITIONS.find((m) => m.key === rule.metric);
              const opLabel =
                SCREENER_OPERATORS.find((o) => o.value === rule.operator)?.label ?? rule.operator;
              return (
                <div
                  key={rule.id}
                  className="py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2 text-slate-200 min-w-0">
                    <span className="font-mono text-slate-500">#{idx + 1}</span>
                    <span className="font-medium truncate">{def?.label ?? rule.metric}</span>
                    <span className="font-mono text-blue-300">{opLabel}</span>
                    <span className="font-mono tabular-nums text-slate-100">
                      {rule.value}
                      {rule.operator === 'between' && rule.valueTo !== null
                        ? ` to ${rule.valueTo}`
                        : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveCustomRule(rule.id)}
                    aria-label={`Remove custom rule ${def?.shortLabel ?? rule.metric}`}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-red-300 transition-colors shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Filter Actions & Validation */}
      <div className="px-4 py-3 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          {validationError ? (
            <p className="text-xs text-red-300" role="alert">
              {validationError}
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              All filters and custom criteria are validated on the Express backend before execution.
            </p>
          )}
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onReset}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset Filters
          </button>
          <button
            type="submit"
            disabled={isLoading}
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
          >
            {isLoading ? 'Running Screen...' : 'Apply Filters'}
          </button>
        </div>
      </div>
    </form>
  );
}
