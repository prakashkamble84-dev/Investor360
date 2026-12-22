import { Fragment } from 'react';
import type { FinancialStatementRecord } from '../../types/financialAnalysis';
import { formatPercentage } from '../../utils/formatters';
import { formatRatioMultiple } from '../../utils/screener';

interface FinancialStatementsTableProps {
  columns: ReadonlyArray<FinancialStatementRecord>;
  emptyTitle: string;
  emptyDescription: string;
}

interface MetricRowSpec {
  key: string;
  label: string;
  sectionHeader?: string;
  emphasis?: boolean;
  format: (row: FinancialStatementRecord) => { text: string; tone?: 'positive' | 'negative' | 'muted' | 'normal' };
}

const inrCompact = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 1,
});

function fmtCr(val: number | null): { text: string; tone?: 'positive' | 'negative' | 'muted' | 'normal' } {
  if (val === null || !Number.isFinite(val)) {
    return { text: '—', tone: 'muted' };
  }
  return {
    text: inrCompact.format(val),
    tone: val < 0 ? 'negative' : 'normal',
  };
}

function fmtPct(
  val: number | null,
  signed = false,
): { text: string; tone?: 'positive' | 'negative' | 'muted' | 'normal' } {
  if (val === null || !Number.isFinite(val)) {
    return { text: '—', tone: 'muted' };
  }
  return {
    text: formatPercentage(val, { signed }),
    tone: signed ? (val > 0 ? 'positive' : val < 0 ? 'negative' : 'normal') : 'normal',
  };
}

function fmtInr(val: number | null): { text: string; tone?: 'positive' | 'negative' | 'muted' | 'normal' } {
  if (val === null || !Number.isFinite(val)) {
    return { text: '—', tone: 'muted' };
  }
  return { text: `₹${val.toFixed(2)}`, tone: val < 0 ? 'negative' : 'normal' };
}

const METRIC_ROWS: ReadonlyArray<MetricRowSpec> = [
  {
    key: 'revenueCr',
    sectionHeader: 'Income Statement (INR Crores)',
    label: 'Operating Revenue',
    emphasis: true,
    format: (r) => fmtCr(r.revenueCr),
  },
  {
    key: 'revenueYoYPct',
    label: 'Revenue Growth YoY (%)',
    format: (r) => fmtPct(r.revenueYoYPct, true),
  },
  {
    key: 'ebitdaCr',
    label: 'EBITDA',
    format: (r) => fmtCr(r.ebitdaCr),
  },
  {
    key: 'ebitdaMarginPct',
    label: 'EBITDA Margin (%)',
    format: (r) => fmtPct(r.ebitdaMarginPct),
  },
  {
    key: 'ebitCr',
    label: 'EBIT (Operating Profit)',
    format: (r) => fmtCr(r.ebitCr),
  },
  {
    key: 'ebitMarginPct',
    label: 'EBIT Margin (%)',
    format: (r) => fmtPct(r.ebitMarginPct),
  },
  {
    key: 'patCr',
    label: 'Net Profit (PAT)',
    emphasis: true,
    format: (r) => fmtCr(r.patCr),
  },
  {
    key: 'patYoYPct',
    label: 'Net Profit Growth YoY (%)',
    format: (r) => fmtPct(r.patYoYPct, true),
  },
  {
    key: 'netMarginPct',
    label: 'Net Profit Margin (%)',
    format: (r) => fmtPct(r.netMarginPct),
  },
  {
    key: 'epsInr',
    label: 'Diluted EPS (INR)',
    format: (r) => fmtInr(r.epsInr),
  },
  {
    key: 'roePct',
    sectionHeader: 'Capital Efficiency, Leverage & Working Capital',
    label: 'Return on Equity (ROE %)',
    format: (r) => fmtPct(r.roePct),
  },
  {
    key: 'rocePct',
    label: 'Return on Capital Employed (ROCE %)',
    format: (r) => fmtPct(r.rocePct),
  },
  {
    key: 'totalDebtCr',
    label: 'Total Debt (INR Cr)',
    format: (r) => fmtCr(r.totalDebtCr),
  },
  {
    key: 'cashAndEquivalentsCr',
    label: 'Cash & Equivalents (INR Cr)',
    format: (r) => fmtCr(r.cashAndEquivalentsCr),
  },
  {
    key: 'netDebtCr',
    label: 'Net Debt (INR Cr)',
    format: (r) => fmtCr(r.netDebtCr),
  },
  {
    key: 'shareholdersEquityCr',
    label: "Shareholders' Equity (INR Cr)",
    format: (r) => fmtCr(r.shareholdersEquityCr),
  },
  {
    key: 'debtToEquity',
    label: 'Debt / Equity (x)',
    format: (r) => ({
      text: formatRatioMultiple(r.debtToEquity),
      tone: r.debtToEquity === null ? 'muted' : r.debtToEquity >= 0.75 ? 'negative' : 'normal',
    }),
  },
  {
    key: 'workingCapitalCr',
    label: 'Net Working Capital (INR Cr)',
    format: (r) => fmtCr(r.workingCapitalCr),
  },
  {
    key: 'workingCapitalPctOfRevenue',
    label: 'Working Capital / Revenue (%)',
    format: (r) => fmtPct(r.workingCapitalPctOfRevenue),
  },
  {
    key: 'sharesOutstandingCr',
    label: 'Shares Outstanding (Cr)',
    format: (r) =>
      r.sharesOutstandingCr !== null
        ? { text: r.sharesOutstandingCr.toFixed(2), tone: 'normal' }
        : { text: '—', tone: 'muted' },
  },
  {
    key: 'cfoCr',
    sectionHeader: 'Cash Flow & Capital Expenditure (INR Crores)',
    label: 'Operating Cash Flow (CFO)',
    emphasis: true,
    format: (r) => fmtCr(r.cfoCr),
  },
  {
    key: 'cfoToPatRatio',
    label: 'CFO / Net Profit (x)',
    format: (r) => ({
      text: formatRatioMultiple(r.cfoToPatRatio),
      tone:
        r.cfoToPatRatio === null
          ? 'muted'
          : r.cfoToPatRatio < 0.7
            ? 'negative'
            : r.cfoToPatRatio >= 0.9
              ? 'positive'
              : 'normal',
    }),
  },
  {
    key: 'capexCr',
    label: 'Capital Expenditure (CapEx)',
    format: (r) => fmtCr(r.capexCr),
  },
  {
    key: 'freeCashFlowCr',
    label: 'Free Cash Flow (FCF)',
    emphasis: true,
    format: (r) => fmtCr(r.freeCashFlowCr),
  },
];

export function FinancialStatementsTable({
  columns,
  emptyTitle,
  emptyDescription,
}: FinancialStatementsTableProps) {
  if (columns.length === 0) {
    return (
      <div className="px-6 py-10 text-center">
        <h3 className="text-sm font-medium text-slate-200">{emptyTitle}</h3>
        <p className="mt-1.5 text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
          {emptyDescription}
        </p>
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Multi-period Ind AS financial statements in INR Crores</caption>
        <thead>
          <tr className="border-b border-slate-800 bg-[#0D1219] text-[11px] font-medium text-slate-400">
            <th
              scope="col"
              className="sticky left-0 z-10 bg-[#0D1219] py-2 px-3 text-left font-medium min-w-[195px] border-r border-slate-800/80"
            >
              Line Item (Ind AS)
            </th>
            {columns.map((col) => (
              <th
                key={`${col.accountingBasis}-${col.periodType}-${col.fiscalYear}`}
                scope="col"
                className={`py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap ${
                  col.periodType === 'TTM' ? 'text-blue-300 bg-blue-950/20' : 'text-slate-300'
                }`}
              >
                <div>{col.periodType === 'TTM' ? 'TTM' : col.periodLabel}</div>
                <div className="text-[10px] font-normal text-slate-500">
                  {col.reportingPeriodEnd ? col.reportingPeriodEnd.slice(0, 7) : 'Period N/A'}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/60 text-[11px]">
          {METRIC_ROWS.map((spec) => (
            <Fragment key={spec.key}>
              {spec.sectionHeader ? (
                <tr className="bg-[#0B0F14]/70">
                  <th
                    colSpan={columns.length + 1}
                    scope="colgroup"
                    className="py-1.5 px-3 text-left text-[11px] font-semibold tracking-wide text-slate-400"
                  >
                    {spec.sectionHeader}
                  </th>
                </tr>
              ) : null}
              <tr className="hover:bg-slate-800/25 transition-colors">
                <th
                  scope="row"
                  className={`sticky left-0 z-10 bg-[#111620] py-1.5 px-3 text-left border-r border-slate-800/80 whitespace-nowrap ${
                    spec.emphasis ? 'font-semibold text-slate-100' : 'font-normal text-slate-300'
                  }`}
                >
                  {spec.label}
                </th>
                {columns.map((col) => {
                  const formatted = spec.format(col);
                  const toneClass =
                    formatted.tone === 'positive'
                      ? 'text-emerald-400'
                      : formatted.tone === 'negative'
                        ? 'text-red-400'
                        : formatted.tone === 'muted'
                          ? 'text-slate-500'
                          : spec.emphasis
                            ? 'text-slate-100 font-medium'
                            : 'text-slate-200';
                  return (
                    <td
                      key={`${spec.key}-${col.periodType}-${col.fiscalYear}`}
                      className={`py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${
                        col.periodType === 'TTM' ? 'bg-blue-950/10' : ''
                      } ${toneClass}`}
                    >
                      {formatted.text}
                    </td>
                  );
                })}
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
