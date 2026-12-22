import { BarChart3, Calculator, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  HoldingValuationPosition,
  PortfolioAnalyticsSummary,
  PortfolioCompanyOption,
  PortfolioTransactionRecord,
  PortfolioTransactionType,
} from '../../types/portfolio';
import type { ScreenerStockRow } from '../../types/screener';
import {
  formatExchangeIdentifier,
  formatInrPerShare,
  formatPercentage,
} from '../../utils/formatters';
import { Surface } from '../ui/Surface';

interface HoldingsTableAndLedgerProps {
  analytics: PortfolioAnalyticsSummary;
  transactions: PortfolioTransactionRecord[];
  companies: PortfolioCompanyOption[];
  deletingTxId: string | null;
  onDeleteTransaction: (tx: PortfolioTransactionRecord) => void;
  onOpenCompanyProfile?: (company: ScreenerStockRow) => void;
  onOpenFinancialAnalysis?: (company: ScreenerStockRow) => void;
  onOpenIntrinsicValuation?: (company: ScreenerStockRow) => void;
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatInr(value: number | null | undefined, signed = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const formatted = inrFormatter.format(Math.abs(value));
  if (value < 0) return `-₹${formatted}`;
  if (signed && value > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

function formatQty(value: number): string {
  return Number.isInteger(value)
    ? value.toLocaleString('en-IN')
    : value.toLocaleString('en-IN', { maximumFractionDigits: 4 });
}

function toScreenerProxy(
  h: HoldingValuationPosition,
  companyOpt: PortfolioCompanyOption | undefined,
): ScreenerStockRow {
  return {
    id: h.companyId,
    isin: h.isin,
    nseSymbol: companyOpt?.nseSymbol ?? (h.primaryExchange === 'NSE' ? h.tickerLabel : null),
    bseScripCode: companyOpt?.bseScripCode ?? (h.primaryExchange === 'BSE' ? h.tickerLabel : null),
    primaryExchange: h.primaryExchange,
    companyName: h.companyName,
    sector: h.sector,
    industry: h.industry,
    marketCapCategory: null,
    lastPriceInr: h.currentPriceInr,
    marketCapCr: null,
    peRatio: null,
    pbRatio: null,
    roePct: null,
    rocePct: null,
    debtToEquity: h.debtToEquity,
    revenueGrowthPct: null,
    profitGrowthPct: null,
    priceDataTier: h.priceDataTier,
    marketDataSource: h.marketDataSource,
    marketDataUpdatedAt: h.marketDataUpdatedAt,
    fundamentalDataTier: 'UNAVAILABLE',
    fiscalYear: null,
    accountingBasis: null,
    fundamentalSource: null,
    fundamentalUpdatedAt: null,
    isDemo: companyOpt?.isDemo ?? false,
  };
}

function scoreToneClass(rating: string): string {
  if (rating === 'Strong') return 'text-emerald-400';
  if (rating === 'Good') return 'text-blue-300';
  if (rating === 'Average') return 'text-amber-300';
  if (rating === 'Weak' || rating === 'Avoid') return 'text-red-400';
  return 'text-slate-500';
}

const TX_FILTER_TYPES: ReadonlyArray<'ALL' | PortfolioTransactionType> = [
  'ALL',
  'BUY',
  'SELL',
  'DIVIDEND',
  'SPLIT',
  'BONUS',
  'RIGHTS',
];

export function HoldingsTableAndLedger({
  analytics,
  transactions,
  companies,
  deletingTxId,
  onDeleteTransaction,
  onOpenCompanyProfile,
  onOpenFinancialAnalysis,
  onOpenIntrinsicValuation,
}: HoldingsTableAndLedgerProps) {
  const [activeTab, setActiveTab] = useState<'holdings' | 'transactions' | 'closed'>('holdings');
  const [txTypeFilter, setTxTypeFilter] = useState<'ALL' | PortfolioTransactionType>('ALL');
  const [txSearch, setTxSearch] = useState('');

  const companiesById = useMemo(
    () => new Map(companies.map((c) => [c.id, c])),
    [companies],
  );

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (txTypeFilter !== 'ALL' && tx.transactionType !== txTypeFilter) return false;
      if (!q) return true;
      return (
        tx.companyName.toLowerCase().includes(q) ||
        tx.tickerLabel.toLowerCase().includes(q) ||
        tx.portfolioName.toLowerCase().includes(q) ||
        (tx.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [transactions, txTypeFilter, txSearch]);

  return (
    <Surface className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800/80 pb-3">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Portfolio ledger views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'holdings'}
            onClick={() => setActiveTab('holdings')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'holdings'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Holdings ({analytics.holdings.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'transactions'}
            onClick={() => setActiveTab('transactions')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'transactions'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Transactions &amp; Dividends ({transactions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'closed'}
            onClick={() => setActiveTab('closed')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'closed'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Closed Positions ({analytics.closedPositions.length})
          </button>
        </div>

        {activeTab === 'transactions' ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder="Filter ticker or note..."
                aria-label="Filter transactions by ticker or note"
                className="h-8 rounded-md border border-slate-800 bg-[#0B0F14] pl-8 pr-2.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter transaction type"
              value={txTypeFilter}
              onChange={(e) => setTxTypeFilter(e.target.value as 'ALL' | PortfolioTransactionType)}
              className="h-8 rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              {TX_FILTER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t === 'ALL' ? 'All Types' : t}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {activeTab === 'holdings' ? (
        analytics.holdings.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No active equity holdings in this portfolio scope. Record a BUY or RIGHTS transaction or import a CSV ledger.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[960px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400 whitespace-nowrap">
                  <th className="py-2 pr-3">Security &amp; Provenance</th>
                  <th className="py-2 px-2 text-right">Qty</th>
                  <th className="py-2 px-2 text-right">Avg Cost</th>
                  <th className="py-2 px-2 text-right">Invested</th>
                  <th className="py-2 px-2 text-right">Verified LTP</th>
                  <th className="py-2 px-2 text-right">Current Value</th>
                  <th className="py-2 px-2 text-right">Unrealized P/L</th>
                  <th className="py-2 px-2 text-right">Realized / Div</th>
                  <th className="py-2 px-2 text-right">XIRR</th>
                  <th className="py-2 px-2 text-right">Weight</th>
                  <th className="py-2 px-2 text-right">Inv. Score</th>
                  <th className="py-2 pl-2 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {analytics.holdings.map((h) => {
                  const companyOpt = companiesById.get(h.companyId);
                  const proxy = toScreenerProxy(h, companyOpt);
                  const exLabel = formatExchangeIdentifier(
                    h.primaryExchange,
                    companyOpt?.nseSymbol ?? (h.primaryExchange === 'NSE' ? h.tickerLabel : null),
                    companyOpt?.bseScripCode ?? (h.primaryExchange === 'BSE' ? h.tickerLabel : null),
                  );
                  return (
                    <tr key={h.companyId} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 pr-3 align-top min-w-[210px]">
                        <div className="font-medium text-slate-100">{h.companyName}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-slate-300">{exLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{h.sector}</span>
                          {h.taxBucketHint ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="whitespace-nowrap">{h.taxBucketHint}</span>
                            </>
                          ) : null}
                          {h.corporateActionsApplied > 0 ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-blue-300 whitespace-nowrap">
                                {h.corporateActionsApplied} corp. action{h.corporateActionsApplied === 1 ? '' : 's'}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </td>

                      <td className="py-3 px-2 text-right align-top font-mono tabular-nums text-slate-200 whitespace-nowrap">
                        {formatQty(h.quantity)}
                      </td>
                      <td className="py-3 px-2 text-right align-top font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {formatInrPerShare(h.averageCostInr)}
                      </td>
                      <td className="py-3 px-2 text-right align-top font-mono tabular-nums text-slate-200 whitespace-nowrap">
                        {formatInr(h.investedCapitalInr)}
                      </td>

                      <td className="py-3 px-2 text-right align-top whitespace-nowrap">
                        <div className="font-mono tabular-nums text-slate-100">
                          {h.isPriceAvailable ? formatInrPerShare(h.currentPriceInr) : 'Unavailable'}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          {h.priceDataTier}
                          {h.marketDataUpdatedAt ? ` · ${h.marketDataUpdatedAt.slice(0, 10)}` : ''}
                        </div>
                      </td>

                      <td className="py-3 px-2 text-right align-top font-mono tabular-nums text-slate-100 font-medium whitespace-nowrap">
                        {h.currentValueInr !== null ? formatInr(h.currentValueInr) : 'Unavailable'}
                      </td>

                      <td className="py-3 px-2 text-right align-top font-mono tabular-nums whitespace-nowrap">
                        {h.unrealizedPlInr !== null ? (
                          <div>
                            <div
                              className={
                                h.unrealizedPlInr >= 0 ? 'text-emerald-400' : 'text-red-400'
                              }
                            >
                              {formatInr(h.unrealizedPlInr, true)}
                            </div>
                            <div
                              className={`text-[11px] ${
                                (h.unrealizedPlPct ?? 0) >= 0 ? 'text-emerald-400/80' : 'text-red-400/80'
                              }`}
                            >
                              {formatPercentage(h.unrealizedPlPct, { signed: true })}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-500">Unavailable</span>
                        )}
                      </td>

                      <td className="py-3 px-2 text-right align-top font-mono tabular-nums whitespace-nowrap">
                        <div
                          className={
                            h.realizedPlInr > 0
                              ? 'text-emerald-400'
                              : h.realizedPlInr < 0
                                ? 'text-red-400'
                                : 'text-slate-400'
                          }
                        >
                          {formatInr(h.realizedPlInr, true)}
                        </div>
                        <div className="text-[11px] text-blue-300">
                          Div {formatInr(h.dividendIncomeInr)}
                        </div>
                      </td>

                      <td
                        className={`py-3 px-2 text-right align-top font-mono tabular-nums whitespace-nowrap ${
                          h.xirrPct === null
                            ? 'text-slate-500'
                            : h.xirrPct >= 0
                              ? 'text-emerald-400'
                              : 'text-red-400'
                        }`}
                      >
                        {formatPercentage(h.xirrPct, { signed: true })}
                      </td>

                      <td className="py-3 px-2 text-right align-top font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {h.allocationPct !== null ? `${h.allocationPct.toFixed(1)}%` : '—'}
                      </td>

                      <td className="py-3 px-2 text-right align-top whitespace-nowrap">
                        {h.investmentScore.compositeScore !== null ? (
                          <div>
                            <div
                              className={`font-mono font-semibold tabular-nums ${scoreToneClass(
                                h.investmentScore.rating,
                              )}`}
                            >
                              {h.investmentScore.compositeScore.toFixed(1)}/100
                            </div>
                            <div className={`text-[11px] ${scoreToneClass(h.investmentScore.rating)}`}>
                              {h.investmentScore.rating}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-500">Unavailable</span>
                        )}
                      </td>

                      <td className="py-3 pl-2 text-right align-top">
                        <div className="inline-flex items-center gap-1">
                          {onOpenFinancialAnalysis ? (
                            <button
                              type="button"
                              onClick={() => onOpenFinancialAnalysis(proxy)}
                              aria-label={`Financial analysis for ${h.companyName}`}
                              title="Financial Analysis"
                              className="p-1.5 rounded text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                            >
                              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                          {onOpenIntrinsicValuation ? (
                            <button
                              type="button"
                              onClick={() => onOpenIntrinsicValuation(proxy)}
                              aria-label={`Intrinsic valuation for ${h.companyName}`}
                              title="Intrinsic Valuation"
                              className="p-1.5 rounded text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                            >
                              <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                          {onOpenCompanyProfile ? (
                            <button
                              type="button"
                              onClick={() => onOpenCompanyProfile(proxy)}
                              aria-label={`Company research profile for ${h.companyName}`}
                              className="px-2 py-1 text-[11px] text-blue-400 hover:text-blue-300 hover:underline whitespace-nowrap"
                            >
                              Profile
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : activeTab === 'transactions' ? (
        filteredTransactions.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No transactions match your current filter.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[880px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 px-2">Portfolio</th>
                  <th className="py-2 px-2">Security</th>
                  <th className="py-2 px-2">Type</th>
                  <th className="py-2 px-2 text-right">Qty / Ratio</th>
                  <th className="py-2 px-2 text-right">Price / Gross</th>
                  <th className="py-2 px-2 text-right">Brokerage &amp; Tax</th>
                  <th className="py-2 px-2 text-right">Net Cash Flow</th>
                  <th className="py-2 px-2">Notes</th>
                  <th className="py-2 pl-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {filteredTransactions.map((tx) => {
                  const totalCharges = tx.brokerageInr + tx.taxesAndChargesInr;
                  return (
                    <tr key={tx.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {tx.transactionDate}
                      </td>
                      <td className="py-2.5 px-2 text-slate-300 whitespace-nowrap">
                        {tx.portfolioName}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-medium text-slate-100">{tx.tickerLabel}</div>
                        <div className="text-[11px] text-slate-500">
                          {tx.exchange} · {tx.companyName}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] font-semibold">
                        <span
                          className={
                            tx.transactionType === 'BUY' || tx.transactionType === 'RIGHTS'
                              ? 'text-blue-300'
                              : tx.transactionType === 'SELL'
                                ? 'text-amber-300'
                                : tx.transactionType === 'DIVIDEND'
                                  ? 'text-emerald-400'
                                  : 'text-violet-300'
                          }
                        >
                          {tx.transactionType}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                        {tx.quantity !== null
                          ? formatQty(tx.quantity)
                          : tx.splitRatioNumerator !== null && tx.splitRatioDenominator !== null
                            ? `${tx.splitRatioNumerator}:${tx.splitRatioDenominator}`
                            : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                        {tx.transactionType === 'DIVIDEND'
                          ? formatInr(tx.grossAmountInr)
                          : tx.priceInr !== null
                            ? formatInrPerShare(tx.priceInr)
                            : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                        {totalCharges > 0 ? formatInr(totalCharges) : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums font-medium ${
                          tx.netCashFlowInr > 0
                            ? 'text-emerald-400'
                            : tx.netCashFlowInr < 0
                              ? 'text-slate-200'
                              : 'text-slate-500'
                        }`}
                      >
                        {tx.netCashFlowInr === 0 ? '—' : formatInr(tx.netCashFlowInr, true)}
                      </td>
                      <td className="py-2.5 px-2 text-slate-400 max-w-[220px] truncate">
                        {tx.notes ?? '—'}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <button
                          type="button"
                          disabled={deletingTxId === tx.id}
                          onClick={() => onDeleteTransaction(tx)}
                          aria-label={`Delete ${tx.transactionType} transaction for ${tx.tickerLabel} on ${tx.transactionDate}`}
                          className="p-1.5 rounded text-slate-400 hover:bg-red-950/40 hover:text-red-300 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : analytics.closedPositions.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400">
          No completely exited positions in this portfolio scope.
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[540px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400">
                <th className="py-2 pr-3">Security</th>
                <th className="py-2 px-2 text-right">Realized P/L</th>
                <th className="py-2 pl-2 text-right">Dividend Income</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {analytics.closedPositions.map((cp) => (
                <tr key={cp.companyId} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-100">{cp.companyName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{cp.tickerLabel}</div>
                  </td>
                  <td
                    className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                      cp.realizedPlInr >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {formatInr(cp.realizedPlInr, true)}
                  </td>
                  <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-blue-300">
                    {formatInr(cp.dividendIncomeInr)}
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
