import type {
  SectorPeerRow,
  ShareholdingQuarterRecord,
} from '../../types/financialAnalysis';
import { formatInrCrores, formatInrPerShare, formatPercentage } from '../../utils/formatters';
import { formatMarketCapCrores, formatRatioMultiple } from '../../utils/screener';
import { DataTable, type DataColumn } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { SectionHeader } from '../ui/SectionHeader';
import { Surface } from '../ui/Surface';

interface ShareholdingAndPeersPanelProps {
  sector: string;
  shareholdingPatterns: ReadonlyArray<ShareholdingQuarterRecord>;
  shareholdingSource: string | null;
  shareholdingUpdatedAt: string | null;
  peers: ReadonlyArray<SectorPeerRow>;
  selectableCompanyIds: ReadonlySet<string>;
  onSelectPeerCompany: (companyId: string) => void;
}

function fmtShortDate(iso: string | null): string {
  if (!iso) return 'No date';
  return iso.replace('T', ' ').slice(0, 16);
}

export function ShareholdingAndPeersPanel({
  sector,
  shareholdingPatterns,
  shareholdingSource,
  shareholdingUpdatedAt,
  peers,
  selectableCompanyIds,
  onSelectPeerCompany,
}: ShareholdingAndPeersPanelProps) {
  const latestSh = shareholdingPatterns[shareholdingPatterns.length - 1] ?? null;

  const shareholdingColumns: ReadonlyArray<DataColumn<ShareholdingQuarterRecord>> = [
    {
      key: 'quarter',
      header: 'Quarter',
      render: (row) => (
        <div>
          <div className="font-mono text-xs font-medium text-slate-200">{row.quarterLabel}</div>
          <div className="font-mono text-[10px] text-slate-500">{row.quarterEndDate}</div>
        </div>
      ),
    },
    {
      key: 'promoter',
      header: 'Promoter %',
      align: 'right',
      render: (row) => (
        <span className={row.promoterPct === null ? 'text-slate-500' : 'text-slate-100'}>
          {formatPercentage(row.promoterPct)}
        </span>
      ),
    },
    {
      key: 'pledge',
      header: 'Pledged %',
      align: 'right',
      render: (row) => {
        if (row.promoterPledgedPct === null) {
          return <span className="text-slate-500">—</span>;
        }
        return (
          <span
            className={
              row.promoterPledgedPct >= 15
                ? 'text-red-400 font-semibold'
                : row.promoterPledgedPct > 0
                  ? 'text-amber-300'
                  : 'text-emerald-400'
            }
          >
            {formatPercentage(row.promoterPledgedPct)}
          </span>
        );
      },
    },
    {
      key: 'fii',
      header: 'FII / FPI %',
      align: 'right',
      render: (row) => (
        <span className={row.fiiPct === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatPercentage(row.fiiPct)}
        </span>
      ),
    },
    {
      key: 'dii',
      header: 'DII %',
      align: 'right',
      render: (row) => (
        <span className={row.diiPct === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatPercentage(row.diiPct)}
        </span>
      ),
    },
    {
      key: 'public',
      header: 'Public %',
      align: 'right',
      render: (row) => (
        <span className={row.publicPct === null ? 'text-slate-500' : 'text-slate-300'}>
          {formatPercentage(row.publicPct)}
        </span>
      ),
    },
    {
      key: 'shares',
      header: 'Shares (Cr)',
      align: 'right',
      render: (row) => (
        <span className={row.totalSharesCr === null ? 'text-slate-500' : 'text-slate-300'}>
          {row.totalSharesCr !== null ? row.totalSharesCr.toFixed(2) : '—'}
        </span>
      ),
    },
  ];

  const peerColumns: ReadonlyArray<DataColumn<SectorPeerRow>> = [
    {
      key: 'company',
      header: 'Sector Peer',
      render: (row) => {
        const canSelect = selectableCompanyIds.has(row.companyId) && !row.isCurrentCompany;
        const ticker = row.nseSymbol
          ? `NSE:${row.nseSymbol}`
          : row.bseScripCode
            ? `BSE:${row.bseScripCode}`
            : row.isin;
        return (
          <div className="min-w-[155px] max-w-[200px]">
            <div className="flex items-center gap-1.5">
              {canSelect ? (
                <button
                  type="button"
                  onClick={() => onSelectPeerCompany(row.companyId)}
                  className="text-left text-xs font-medium text-blue-300 hover:text-blue-200 transition-colors focus-visible:outline-2 focus-visible:outline-blue-500"
                >
                  {row.companyName}
                </button>
              ) : (
                <span className="text-xs font-semibold text-slate-100">{row.companyName}</span>
              )}
              {row.isCurrentCompany ? (
                <span className="font-mono text-[10px] text-blue-400">ACTIVE</span>
              ) : null}
              {row.isDemo ? (
                <span className="font-mono text-[10px] text-amber-400">DEMO</span>
              ) : null}
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              {ticker} · <span className="font-sans">{row.industry}</span>
            </div>
          </div>
        );
      },
    },
    {
      key: 'price',
      header: 'Price (INR)',
      align: 'right',
      render: (row) => (
        <span className={row.lastPriceInr === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatInrPerShare(row.lastPriceInr)}
        </span>
      ),
    },
    {
      key: 'mcap',
      header: 'Mkt Cap',
      align: 'right',
      render: (row) => (
        <span className={`whitespace-nowrap ${row.marketCapCr === null ? 'text-slate-500' : 'text-slate-200'}`}>
          {formatMarketCapCrores(row.marketCapCr)}
        </span>
      ),
    },
    {
      key: 'revenue',
      header: 'Revenue',
      align: 'right',
      render: (row) => (
        <span className={`whitespace-nowrap ${row.revenueCr === null ? 'text-slate-500' : 'text-slate-200'}`}>
          {formatInrCrores(row.revenueCr)}
        </span>
      ),
    },
    {
      key: 'ebitdaM',
      header: 'EBITDA %',
      align: 'right',
      render: (row) => (
        <span className={row.ebitdaMarginPct === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatPercentage(row.ebitdaMarginPct)}
        </span>
      ),
    },
    {
      key: 'netM',
      header: 'Net %',
      align: 'right',
      render: (row) => (
        <span className={row.netMarginPct === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatPercentage(row.netMarginPct)}
        </span>
      ),
    },
    {
      key: 'roe',
      header: 'ROE %',
      align: 'right',
      render: (row) => (
        <span className={row.roePct === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatPercentage(row.roePct)}
        </span>
      ),
    },
    {
      key: 'roce',
      header: 'ROCE %',
      align: 'right',
      render: (row) => (
        <span className={row.rocePct === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatPercentage(row.rocePct)}
        </span>
      ),
    },
    {
      key: 'de',
      header: 'D/E',
      align: 'right',
      render: (row) => (
        <span className={row.debtToEquity === null ? 'text-slate-500' : 'text-slate-200'}>
          {formatRatioMultiple(row.debtToEquity)}
        </span>
      ),
    },
    {
      key: 'cfoPat',
      header: 'CFO/PAT',
      align: 'right',
      render: (row) => (
        <span
          className={
            row.cfoToPatRatio === null
              ? 'text-slate-500'
              : row.cfoToPatRatio < 0.7
                ? 'text-red-400'
                : 'text-slate-200'
          }
        >
          {formatRatioMultiple(row.cfoToPatRatio)}
        </span>
      ),
    },
    {
      key: 'pledge',
      header: 'Pledge %',
      align: 'right',
      render: (row) => (
        <span
          className={
            row.promoterPledgedPct === null
              ? 'text-slate-500'
              : row.promoterPledgedPct >= 15
                ? 'text-red-400'
                : row.promoterPledgedPct > 0
                  ? 'text-amber-300'
                  : 'text-emerald-400'
          }
        >
          {formatPercentage(row.promoterPledgedPct)}
        </span>
      ),
    },
    {
      key: 'basis',
      header: 'Basis & Source',
      render: (row) => (
        <div className="min-w-[115px] max-w-[140px] text-[11px] text-slate-400">
          <div className="font-mono text-slate-300 truncate">
            {row.accountingBasis ? row.accountingBasis.slice(0, 6) : '—'} · {row.latestPeriodLabel ?? '—'}
          </div>
          <div className="truncate text-slate-500">
            {row.sourceLabel ?? 'Unavailable'}
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Shareholding & Promoter Pledging */}
      <Surface>
        <div className="p-4 sm:p-5 border-b border-slate-800/80">
          <SectionHeader
            title="Shareholding Pattern & Promoter Pledging"
            description={
              shareholdingSource
                ? `Source: ${shareholdingSource} · Updated ${fmtShortDate(shareholdingUpdatedAt)}`
                : 'Exchange shareholding filings (Promoter, FII, DII, Public & encumbered promoter shares).'
            }
          />
          {latestSh ? (
            <div className="mt-3 space-y-1.5">
              <div className="h-2.5 w-full overflow-hidden rounded-sm bg-slate-800 flex">
                {latestSh.promoterPct !== null && latestSh.promoterPct > 0 ? (
                  <div
                    style={{ width: `${Math.min(100, latestSh.promoterPct)}%` }}
                    className="bg-blue-500"
                    title={`Promoter: ${latestSh.promoterPct}%`}
                  />
                ) : null}
                {latestSh.fiiPct !== null && latestSh.fiiPct > 0 ? (
                  <div
                    style={{ width: `${Math.min(100, latestSh.fiiPct)}%` }}
                    className="bg-emerald-500"
                    title={`FII: ${latestSh.fiiPct}%`}
                  />
                ) : null}
                {latestSh.diiPct !== null && latestSh.diiPct > 0 ? (
                  <div
                    style={{ width: `${Math.min(100, latestSh.diiPct)}%` }}
                    className="bg-amber-500"
                    title={`DII: ${latestSh.diiPct}%`}
                  />
                ) : null}
                {latestSh.publicPct !== null && latestSh.publicPct > 0 ? (
                  <div
                    style={{ width: `${Math.min(100, latestSh.publicPct)}%` }}
                    className="bg-slate-500"
                    title={`Public: ${latestSh.publicPct}%`}
                  />
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400 font-mono tabular-nums">
                <span>Latest ({latestSh.quarterLabel}):</span>
                <span className="text-blue-300">Promoter {formatPercentage(latestSh.promoterPct)}</span>
                <span className="text-emerald-300">FII {formatPercentage(latestSh.fiiPct)}</span>
                <span className="text-amber-300">DII {formatPercentage(latestSh.diiPct)}</span>
                <span className="text-slate-300">Public {formatPercentage(latestSh.publicPct)}</span>
                <span
                  className={
                    latestSh.promoterPledgedPct !== null && latestSh.promoterPledgedPct >= 15
                      ? 'text-red-400 font-semibold'
                      : latestSh.promoterPledgedPct !== null && latestSh.promoterPledgedPct > 0
                        ? 'text-amber-300'
                        : 'text-slate-400'
                  }
                >
                  Pledged {formatPercentage(latestSh.promoterPledgedPct)}
                </span>
              </div>
            </div>
          ) : null}
        </div>

        <DataTable
          caption="Quarterly shareholding pattern and promoter pledging"
          columns={shareholdingColumns}
          rows={[...shareholdingPatterns].reverse()}
          getRowKey={(row) => row.id}
          emptyState={
            <EmptyState
              title="Shareholding & promoter pledge disclosures unavailable"
              description="No SEBI Regulation 31 shareholding filings are recorded for this company. Missing values are flagged rather than estimated."
            />
          }
        />
      </Surface>

      {/* Same-Sector Peer Comparison */}
      <Surface>
        <div className="p-4 sm:p-5 border-b border-slate-800/80">
          <SectionHeader
            title={`Sector Peer Comparison · ${sector}`}
            description="Reported profitability, leverage, cash conversion, and promoter pledging across same-sector peers. Click a peer with stored statements to inspect its full financial dossier."
          />
        </div>
        <DataTable
          caption={`Peer comparison within ${sector}`}
          columns={peerColumns}
          rows={peers}
          getRowKey={(row) => row.companyId}
          compact
          emptyState={
            <EmptyState
              title={`No additional ${sector} peers loaded`}
              description="Additional companies in the same sector will appear here automatically once ingested into Supabase."
            />
          }
        />
      </Surface>
    </div>
  );
}
