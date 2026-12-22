import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  appendThesisRevisionApi,
  closePaperPositionApi,
  createPaperPositionApi,
  explainBacktestRunApi,
  fetchBacktestingWorkspaceApi,
  runStrategyBacktestApi,
  updateStrategyApprovalApi,
} from '../services/api';
import type { DashboardDataMode } from '../types/market';
import type { OpportunityCategory } from '../types/opportunityDesk';
import type {
  BacktestBenchmarkSymbol,
  BacktestEquityPoint,
  BacktestRunResult,
  BacktestingWorkspaceResponse,
  PositionSizingMode,
  RebalanceFrequency,
  StrategyApprovalStatus,
} from '../types/backtesting';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl, type SegmentedOption } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';

type BacktestTab = 'backtests' | 'validation' | 'paper' | 'published';

const TAB_OPTIONS: ReadonlyArray<SegmentedOption<BacktestTab>> = [
  { value: 'backtests', label: 'Historical Backtests' },
  { value: 'validation', label: 'Validation & Regimes' },
  { value: 'paper', label: 'Paper Portfolio' },
  { value: 'published', label: 'Published Idea Ledger' },
];

function fmtPct(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'Unavailable';
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}%`;
}

function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'Unavailable';
  return v.toFixed(digits);
}

function fmtInr(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'Unavailable';
  return `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function pctColor(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'text-slate-400';
  return v >= 0 ? 'text-emerald-300' : 'text-rose-400';
}

function EquityCurveSvg({ points, benchmarkLabel }: { points: BacktestEquityPoint[]; benchmarkLabel: string }) {
  if (points.length < 2) {
    return (
      <div className="flex h-48 items-center justify-center rounded-md border border-slate-800 bg-[#0B0F14] text-xs text-slate-400">
        No equity curve available for this run.
      </div>
    );
  }
  const w = 720;
  const h = 210;
  const padL = 48;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const values = points.flatMap((p) => [p.strategyIndexed, p.benchmarkIndexed]);
  const minV = Math.min(...values) * 0.96;
  const maxV = Math.max(...values) * 1.04;
  const span = Math.max(1, maxV - minV);
  const xOf = (i: number) => padL + (i / (points.length - 1)) * (w - padL - padR);
  const yOf = (v: number) => padT + (1 - (v - minV) / span) * (h - padT - padB);

  const stratPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.strategyIndexed).toFixed(1)}`).join(' ');
  const benchPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.benchmarkIndexed).toFixed(1)}`).join(' ');
  const ticks = 4;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span className="font-medium text-slate-200">Indexed Equity Curve (Base = 100)</span>
        <div className="flex items-center gap-4 font-mono">
          <span className="text-sky-300">— Strategy</span>
          <span className="text-amber-300">-- {benchmarkLabel}</span>
        </div>
      </div>
      <div className="overflow-x-auto rounded-md border border-slate-800 bg-[#0B0F14] p-2">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-52 w-full min-w-[460px]" role="img" aria-label="Strategy vs benchmark equity curve">
          {Array.from({ length: ticks + 1 }).map((_, idx) => {
            const val = minV + (span * idx) / ticks;
            const y = yOf(val);
            return (
              <g key={idx}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#1E293B" strokeWidth="1" />
                <text x={padL - 6} y={y + 4} textAnchor="end" fill="#64748B" fontSize="10" fontFamily="monospace">
                  {val.toFixed(0)}
                </text>
              </g>
            );
          })}
          <path d={benchPath} fill="none" stroke="#FBBF24" strokeWidth="1.6" strokeDasharray="5 4" opacity="0.85" />
          <path d={stratPath} fill="none" stroke="#38BDF8" strokeWidth="2.2" />
          <text x={padL} y={h - 6} fill="#64748B" fontSize="10" fontFamily="monospace">
            {points[0]?.date}
          </text>
          <text x={w - padR} y={h - 6} textAnchor="end" fill="#64748B" fontSize="10" fontFamily="monospace">
            {points[points.length - 1]?.date}
          </text>
        </svg>
      </div>
    </div>
  );
}

function DrawdownSvg({ points }: { points: BacktestEquityPoint[] }) {
  if (points.length < 2) return null;
  const w = 720;
  const h = 135;
  const padL = 48;
  const padR = 14;
  const padT = 10;
  const padB = 22;
  const minDd = Math.min(-5, ...points.map((p) => Math.min(p.strategyDrawdownPct, p.benchmarkDrawdownPct))) * 1.1;
  const xOf = (i: number) => padL + (i / (points.length - 1)) * (w - padL - padR);
  const yOf = (v: number) => padT + (v / minDd) * (h - padT - padB);
  const zeroY = yOf(0);

  const areaPath =
    `M${xOf(0).toFixed(1)},${zeroY.toFixed(1)} ` +
    points.map((p, i) => `L${xOf(i).toFixed(1)},${yOf(p.strategyDrawdownPct).toFixed(1)}`).join(' ') +
    ` L${xOf(points.length - 1).toFixed(1)},${zeroY.toFixed(1)} Z`;
  const benchPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.benchmarkDrawdownPct).toFixed(1)}`).join(' ');

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-medium text-slate-200">Underwater Drawdown (%)</span>
        <span className="font-mono text-rose-400">Peak-to-trough decline</span>
      </div>
      <div className="overflow-x-auto rounded-md border border-slate-800 bg-[#0B0F14] p-2">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-36 w-full min-w-[460px]" role="img" aria-label="Drawdown chart">
          <line x1={padL} y1={zeroY} x2={w - padR} y2={zeroY} stroke="#334155" strokeWidth="1" />
          <line x1={padL} y1={yOf(minDd)} x2={w - padR} y2={yOf(minDd)} stroke="#1E293B" strokeWidth="1" />
          <text x={padL - 6} y={zeroY + 4} textAnchor="end" fill="#64748B" fontSize="10" fontFamily="monospace">
            0%
          </text>
          <text x={padL - 6} y={yOf(minDd) + 3} textAnchor="end" fill="#64748B" fontSize="10" fontFamily="monospace">
            {minDd.toFixed(0)}%
          </text>
          <path d={areaPath} fill="#F43F5E" opacity="0.24" stroke="#FB7185" strokeWidth="1.2" />
          <path d={benchPath} fill="none" stroke="#FBBF24" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.7" />
        </svg>
      </div>
    </div>
  );
}

interface BacktestingModuleProps {
  dataMode: DashboardDataMode;
  onDataModeChange: (mode: DashboardDataMode) => void;
}

export function BacktestingModule({ dataMode, onDataModeChange }: BacktestingModuleProps) {
  const [activeTab, setActiveTab] = useState<BacktestTab>('backtests');
  const [workspace, setWorkspace] = useState<BacktestingWorkspaceResponse | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Strategy config form state
  const [category, setCategory] = useState<OpportunityCategory>('LONG_TERM_COMPOUNDERS');
  const [benchmarkSymbol, setBenchmarkSymbol] = useState<BacktestBenchmarkSymbol>('NIFTY 50 TRI');
  const [rebalanceFrequency, setRebalanceFrequency] = useState<RebalanceFrequency>('SEMI_ANNUAL');
  const [positionSizing, setPositionSizing] = useState<PositionSizingMode>('CONVICTION_WEIGHTED');
  const [initialCapitalInr, setInitialCapitalInr] = useState(1_000_000);
  const [stopLossPct, setStopLossPct] = useState<string>('');
  const [takeProfitPct, setTakeProfitPct] = useState<string>('');
  const [maxDrawdownHaltPct, setMaxDrawdownHaltPct] = useState(30);
  const [enforcePit, setEnforcePit] = useState(true);
  const [includeDelisted, setIncludeDelisted] = useState(true);
  const [reinvestDividends, setReinvestDividends] = useState(true);

  // Owner approval state
  const [approvalRationale, setApprovalRationale] = useState('');
  const [overrideAccepted, setOverrideAccepted] = useState(false);

  // Paper portfolio form state
  const [ppSymbol, setPpSymbol] = useState('');
  const [ppCompany, setPpCompany] = useState('');
  const [ppPrice, setPpPrice] = useState('');
  const [ppQty, setPpQty] = useState('');
  const [ppNotes, setPpNotes] = useState('');
  const [closingPositionId, setClosingPositionId] = useState<string | null>(null);
  const [closingExitPrice, setClosingExitPrice] = useState('');

  // Thesis revision draft
  const [revisionIdeaId, setRevisionIdeaId] = useState<string | null>(null);
  const [revisionNote, setRevisionNote] = useState('');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchBacktestingWorkspaceApi(dataMode);
      setWorkspace(data);
      if (data.backtestRuns.length > 0 && !selectedRunId) {
        setSelectedRunId(data.backtestRuns[0]!.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Backtesting workspace.');
    } finally {
      setLoading(false);
    }
  }, [dataMode, selectedRunId]);

  useEffect(() => {
    setSelectedRunId(null);
    void loadWorkspace();
  }, [dataMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeRun: BacktestRunResult | null = useMemo(() => {
    if (!workspace) return null;
    if (selectedRunId) {
      const found = workspace.backtestRuns.find((r) => r.id === selectedRunId);
      if (found) return found;
    }
    return workspace.backtestRuns[0] ?? null;
  }, [workspace, selectedRunId]);

  const activeApproval = useMemo(() => {
    if (!workspace) return null;
    const targetCat = activeRun?.config.strategyCategory ?? category;
    return workspace.strategyApprovals.find((a) => a.strategyCategory === targetCat) ?? null;
  }, [workspace, activeRun, category]);

  const applyPreset = (nextCat: OpportunityCategory) => {
    setCategory(nextCat);
    const preset = workspace?.presets.find((p) => p.category === nextCat);
    if (preset) {
      setBenchmarkSymbol(preset.defaultConfig.benchmarkSymbol);
      setRebalanceFrequency(preset.defaultConfig.rebalanceFrequency);
      setPositionSizing(preset.defaultConfig.positionSizing);
      setStopLossPct(preset.defaultConfig.stopLossPct !== null ? String(preset.defaultConfig.stopLossPct) : '');
      setTakeProfitPct(preset.defaultConfig.takeProfitPct !== null ? String(preset.defaultConfig.takeProfitPct) : '');
      setMaxDrawdownHaltPct(preset.defaultConfig.maxPortfolioDrawdownHaltPct);
    }
  };

  const handleRunBacktest = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await runStrategyBacktestApi(dataMode, {
        strategyCategory: category,
        benchmarkSymbol,
        rebalanceFrequency,
        positionSizing,
        initialCapitalInr,
        stopLossPct: stopLossPct.trim() ? Number(stopLossPct) : null,
        takeProfitPct: takeProfitPct.trim() ? Number(takeProfitPct) : null,
        maxPortfolioDrawdownHaltPct: maxDrawdownHaltPct,
        enforcePointInTime: enforcePit,
        includeDelisted,
        reinvestDividends,
      });
      setSelectedRunId(result.id);
      await loadWorkspace();
      setNotice(
        result.dataStatus === 'INSUFFICIENT_DATA'
          ? 'Live run completed honestly with INSUFFICIENT_DATA — no metrics were fabricated.'
          : `Backtest executed (${result.dataStatus}) for ${result.config.label}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest execution failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproval = async (status: StrategyApprovalStatus) => {
    const targetCat = activeRun?.config.strategyCategory ?? category;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await updateStrategyApprovalApi(dataMode, targetCat, {
        status,
        rationale: approvalRationale,
        overrideAccepted,
      });
      setApprovalRationale('');
      setOverrideAccepted(false);
      await loadWorkspace();
      setNotice(`Strategy ${targetCat} updated to ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update strategy approval.');
    } finally {
      setBusy(false);
    }
  };

  const handleExplainWithGemini = async () => {
    if (!activeRun) return;
    setBusy(true);
    setError(null);
    try {
      await explainBacktestRunApi(dataMode, activeRun.id);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run Gemini explanation.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddPaperPosition = async () => {
    setBusy(true);
    setError(null);
    try {
      await createPaperPositionApi(dataMode, {
        strategyCategory: category,
        symbol: ppSymbol,
        companyName: ppCompany || ppSymbol,
        entryPriceInr: Number(ppPrice),
        quantity: Number(ppQty),
        notes: ppNotes,
      });
      setPpSymbol('');
      setPpCompany('');
      setPpPrice('');
      setPpQty('');
      setPpNotes('');
      await loadWorkspace();
      setNotice('Paper portfolio position recorded separately from backtests and published live ideas.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record paper position.');
    } finally {
      setBusy(false);
    }
  };

  const handleClosePaper = async (id: string) => {
    const price = Number(closingExitPrice);
    if (!Number.isFinite(price) || price <= 0) {
      setError('Enter a valid positive exit price (INR).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await closePaperPositionApi(dataMode, id, price);
      setClosingPositionId(null);
      setClosingExitPrice('');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close paper position.');
    } finally {
      setBusy(false);
    }
  };

  const handleAppendRevision = async (ideaId: string) => {
    setBusy(true);
    setError(null);
    try {
      await appendThesisRevisionApi(dataMode, ideaId, { revisionNote });
      setRevisionIdeaId(null);
      setRevisionNote('');
      await loadWorkspace();
      setNotice('Append-only thesis revision recorded. Original research & entry price remain immutable.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to append thesis revision.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Surface className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-400">
              <TrendingUp className="h-3.5 w-3.5 shrink-0 text-blue-400" />
              <span>Performance Validation</span>
              <span className="text-slate-600">·</span>
              <span className={dataMode === 'demo' ? 'text-amber-300' : workspace?.liveHistoricalDataReady ? 'text-emerald-300' : 'text-amber-300'}>
                {dataMode === 'demo' ? 'DEMO SAMPLE MODE' : workspace?.liveHistoricalDataReady ? 'VERIFIED LIVE DATA' : 'LIVE UNCONFIGURED'}
              </span>
              <span className="text-slate-600">·</span>
              <span>3 Tracks Strictly Separated</span>
            </div>
            <h1 className="mt-1 font-display text-xl font-semibold tracking-tight text-slate-100">
              Backtesting &amp; Strategy Validation Engine
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onDataModeChange(dataMode === 'live' ? 'demo' : 'live')}
              className="min-h-[38px] rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500"
            >
              {dataMode === 'live' ? 'Switch to DEMO Sample' : 'Switch to Live Mode'}
            </button>
            <button
              type="button"
              onClick={() => void loadWorkspace()}
              disabled={loading || busy}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
          <SegmentedControl
            options={TAB_OPTIONS}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="Backtesting engine sections"
          />
          <div className="text-[11px] font-mono text-slate-400">
            Track labels: Backtests · Paper Portfolio · Published Live Ideas
          </div>
        </div>
      </Surface>

      {error ? (
        <div role="alert" className="rounded-md border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-md border border-sky-500/40 bg-sky-950/30 px-4 py-3 text-xs text-sky-200">
          {notice}
        </div>
      ) : null}
      {dataMode === 'live' && workspace && !workspace.liveHistoricalDataReady ? (
        <div className="flex items-start gap-2.5 rounded-md border border-amber-500/40 bg-amber-950/25 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <span className="font-semibold">LIVE HISTORICAL DATA UNCONFIGURED: </span>
            {workspace.liveDataStatusNote} Live backtests will honestly return <span className="font-mono">INSUFFICIENT_DATA</span> rather than simulating prices.
          </div>
        </div>
      ) : null}

      {activeTab === 'backtests' ? (
        <div className="space-y-5">
          {/* Strategy Builder */}
          <Surface className="p-4 sm:p-5">
            <SectionHeader
              title="Run Strategy Backtest"
              description="Configurable horizon, sizing, rebalancing, Indian equity costs/taxes, point-in-time filters, and delisted security handling."
            />
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1 text-xs">
                <span className="text-slate-400">Opportunity Desk Strategy</span>
                <select
                  value={category}
                  onChange={(e) => applyPreset(e.target.value as OpportunityCategory)}
                  className="min-h-[38px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 text-slate-200"
                >
                  {(workspace?.presets ?? []).map((p) => (
                    <option key={p.category} value={p.category}>{p.name}</option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-400">Benchmark (Total Return Index)</span>
                <select
                  value={benchmarkSymbol}
                  onChange={(e) => setBenchmarkSymbol(e.target.value as BacktestBenchmarkSymbol)}
                  className="min-h-[38px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 text-slate-200"
                >
                  <option value="NIFTY 50 TRI">NIFTY 50 TRI</option>
                  <option value="NIFTY 500 TRI">NIFTY 500 TRI</option>
                  <option value="NIFTY MIDCAP 150 TRI">NIFTY MIDCAP 150 TRI</option>
                  <option value="NIFTY SMALLCAP 250 TRI">NIFTY SMALLCAP 250 TRI</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-400">Rebalance Frequency</span>
                <select
                  value={rebalanceFrequency}
                  onChange={(e) => setRebalanceFrequency(e.target.value as RebalanceFrequency)}
                  className="min-h-[38px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 text-slate-200"
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Quarterly</option>
                  <option value="SEMI_ANNUAL">Semi-Annual</option>
                  <option value="ANNUAL">Annual</option>
                  <option value="NONE">Buy &amp; Hold</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-400">Position Sizing</span>
                <select
                  value={positionSizing}
                  onChange={(e) => setPositionSizing(e.target.value as PositionSizingMode)}
                  className="min-h-[38px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 text-slate-200"
                >
                  <option value="EQUAL_WEIGHT">Equal Weight</option>
                  <option value="CONVICTION_WEIGHTED">Conviction Weighted</option>
                  <option value="VOLATILITY_TARGET">Inverse Volatility</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-400">Initial Capital (INR)</span>
                <input
                  type="number"
                  min={10000}
                  step={50000}
                  value={initialCapitalInr}
                  onChange={(e) => setInitialCapitalInr(Number(e.target.value))}
                  className="min-h-[38px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 font-mono text-slate-200"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-400">Stop Loss (%)</span>
                <input
                  type="number"
                  placeholder="Optional"
                  value={stopLossPct}
                  onChange={(e) => setStopLossPct(e.target.value)}
                  className="min-h-[38px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 font-mono text-slate-200"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-400">Take Profit (%)</span>
                <input
                  type="number"
                  placeholder="Optional"
                  value={takeProfitPct}
                  onChange={(e) => setTakeProfitPct(e.target.value)}
                  className="min-h-[38px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 font-mono text-slate-200"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-400">Max Drawdown Halt (%)</span>
                <input
                  type="number"
                  min={5}
                  max={90}
                  value={maxDrawdownHaltPct}
                  onChange={(e) => setMaxDrawdownHaltPct(Number(e.target.value))}
                  className="min-h-[38px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 font-mono text-slate-200"
                />
              </label>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={enforcePit} onChange={(e) => setEnforcePit(e.target.checked)} />
                  Point-in-time (zero look-ahead)
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={includeDelisted} onChange={(e) => setIncludeDelisted(e.target.checked)} />
                  Include delisted stocks
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={reinvestDividends} onChange={(e) => setReinvestDividends(e.target.checked)} />
                  Reinvest dividends
                </label>
              </div>
              <button
                type="button"
                onClick={() => void handleRunBacktest()}
                disabled={busy}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {busy ? 'Running...' : 'Run Deterministic Backtest'}
              </button>
            </div>
          </Surface>

          {activeRun ? (
            <>
              {/* Provenance Banner & Run Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#111620] px-4 py-2.5 text-xs">
                <div className="text-slate-300">
                  <span className="font-mono font-semibold text-amber-300">{activeRun.dataStatus}</span>
                  <span className="mx-2 text-slate-600">·</span>
                  <span>{activeRun.dataProvenanceLabel}</span>
                </div>
                {workspace && workspace.backtestRuns.length > 1 ? (
                  <select
                    value={activeRun.id}
                    onChange={(e) => setSelectedRunId(e.target.value)}
                    aria-label="Select backtest run"
                    className="rounded border border-slate-700 bg-[#0B0F14] px-2 py-1 font-mono text-xs text-slate-200"
                  >
                    {workspace.backtestRuns.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.config.label} ({r.dataStatus})
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: 'Strategy CAGR', val: fmtPct(activeRun.metrics.cagrPct), cls: pctColor(activeRun.metrics.cagrPct) },
                  { label: 'Total Return', val: fmtPct(activeRun.metrics.totalReturnPct), cls: pctColor(activeRun.metrics.totalReturnPct) },
                  { label: 'Benchmark Return', val: fmtPct(activeRun.metrics.benchmarkTotalReturnPct), cls: 'text-amber-300' },
                  { label: 'Max Drawdown', val: fmtPct(activeRun.metrics.maxDrawdownPct), cls: 'text-rose-400' },
                  { label: 'Sharpe / Sortino', val: `${fmtNum(activeRun.metrics.sharpeRatio)} / ${fmtNum(activeRun.metrics.sortinoRatio)}`, cls: 'text-slate-100' },
                  { label: 'Alpha / Profit Factor', val: `${fmtPct(activeRun.metrics.alphaPct)} / ${fmtNum(activeRun.metrics.profitFactor)}`, cls: pctColor(activeRun.metrics.alphaPct) },
                ].map((kpi) => (
                  <Surface key={kpi.label} className="p-3.5">
                    <div className="text-[11px] text-slate-400">{kpi.label}</div>
                    <div className={`mt-1 font-mono text-sm font-semibold tabular-nums ${kpi.cls}`}>{kpi.val}</div>
                  </Surface>
                ))}
              </div>

              {/* Costs / Taxes / Win Rate strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Surface className="p-3">
                  <div className="text-[11px] text-slate-400">Win Rate / Trades</div>
                  <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-200">
                    {fmtPct(activeRun.metrics.winRatePct, 1)} ({activeRun.metrics.winningTrades}W / {activeRun.metrics.losingTrades}L)
                  </div>
                </Surface>
                <Surface className="p-3">
                  <div className="text-[11px] text-slate-400">Costs &amp; Slippage</div>
                  <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-200">{fmtInr(activeRun.metrics.totalCostsInr)}</div>
                </Surface>
                <Surface className="p-3">
                  <div className="text-[11px] text-slate-400">Est. STCG / LTCG Taxes</div>
                  <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-200">{fmtInr(activeRun.metrics.totalTaxesInr)}</div>
                </Surface>
                <Surface className="p-3">
                  <div className="text-[11px] text-slate-400">Dividends / Delisted Exits</div>
                  <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-200">
                    {fmtInr(activeRun.metrics.totalDividendsInr)} · {activeRun.metrics.delistedTradesCount}
                  </div>
                </Surface>
              </div>

              {/* Equity Curve + Drawdown */}
              <Surface className="space-y-4 p-4 sm:p-5">
                <EquityCurveSvg points={activeRun.equityCurve} benchmarkLabel={activeRun.config.benchmarkSymbol} />
                <DrawdownSvg points={activeRun.equityCurve} />
              </Surface>

              {/* Annual Returns + Gemini Explainer */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Surface className="p-4 sm:p-5">
                  <SectionHeader title="Annual Returns vs Benchmark" description="Calendar-year strategy return, benchmark TRI return, and excess spread." />
                  {activeRun.annualReturns.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-400">Unavailable — run requires verified multi-period history.</p>
                  ) : (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400">
                            <th className="py-2 pr-3 font-medium">Year</th>
                            <th className="py-2 pr-3 text-right font-medium">Strategy</th>
                            <th className="py-2 pr-3 text-right font-medium">Benchmark</th>
                            <th className="py-2 pr-3 text-right font-medium">Excess</th>
                            <th className="py-2 text-right font-medium">Max DD</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                          {activeRun.annualReturns.map((row) => (
                            <tr key={row.year}>
                              <td className="py-2 pr-3 text-slate-200">{row.year}</td>
                              <td className={`py-2 pr-3 text-right ${pctColor(row.strategyReturnPct)}`}>{fmtPct(row.strategyReturnPct)}</td>
                              <td className="py-2 pr-3 text-right text-amber-300">{fmtPct(row.benchmarkReturnPct)}</td>
                              <td className={`py-2 pr-3 text-right ${pctColor(row.excessReturnPct)}`}>{fmtPct(row.excessReturnPct)}</td>
                              <td className="py-2 text-right text-rose-400">{fmtPct(row.maxDrawdownPct)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Surface>

                <Surface className="p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <SectionHeader
                      title="AI Risk-Review Explanation"
                      description="Grounded strictly in deterministic JSON metrics; never alters numbers."
                    />
                    <button
                      type="button"
                      onClick={() => void handleExplainWithGemini()}
                      disabled={busy || !workspace?.geminiConfigured}
                      className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 text-xs text-slate-200 hover:border-slate-500 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-blue-400" />
                      Explain
                    </button>
                  </div>
                  {!workspace?.geminiConfigured ? (
                    <p className="mt-3 text-xs text-amber-300">
                      UNCONFIGURED — Set <span className="font-mono">GEMINI_API_KEY</span> on the server to enable optional grounded explanations.
                    </p>
                  ) : activeRun.aiExplanation ? (
                    <div className="mt-3 space-y-2 text-xs text-slate-300">
                      <p>{activeRun.aiExplanation.summary}</p>
                      {activeRun.aiExplanation.weaknessesAndRisks.length > 0 ? (
                        <div>
                          <div className="font-semibold text-amber-300">Risks &amp; Caveats</div>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-400">
                            {activeRun.aiExplanation.weaknessesAndRisks.map((w, i) => <li key={i}>{w}</li>)}
                          </ul>
                        </div>
                      ) : null}
                      <p className="text-[11px] text-slate-500">{activeRun.aiExplanation.disclaimer}</p>
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-slate-400">Click Explain to generate a grounded institutional risk-review commentary.</p>
                  )}
                </Surface>
              </div>

              {/* Failed Opportunities & Historical Selections */}
              <Surface className="p-4 sm:p-5">
                <SectionHeader
                  title="Historical Selections & Failed Opportunities"
                  description="Full closed trade ledger including losing trades, stop-outs, and delistings (never hidden)."
                />
                {activeRun.trades.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-400">No closed trades recorded.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 pr-3 font-medium">Symbol</th>
                          <th className="py-2 pr-3 font-medium">Entry → Exit</th>
                          <th className="py-2 pr-3 text-right font-medium">Days</th>
                          <th className="py-2 pr-3 text-right font-medium">Net Ret</th>
                          <th className="py-2 pr-3 text-right font-medium">Costs+Tax</th>
                          <th className="py-2 pr-3 font-medium">Reason</th>
                          <th className="py-2 font-medium">PIT / Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                        {activeRun.trades.slice(0, 24).map((t) => (
                          <tr key={t.id}>
                            <td className="py-2 pr-3 font-sans font-medium text-slate-100">{t.symbol}</td>
                            <td className="py-2 pr-3 text-slate-400">{t.entryDate} → {t.exitDate}</td>
                            <td className="py-2 pr-3 text-right text-slate-300">{t.holdingDays}</td>
                            <td className={`py-2 pr-3 text-right ${pctColor(t.netReturnPct)}`}>{fmtPct(t.netReturnPct)}</td>
                            <td className="py-2 pr-3 text-right text-slate-400">{fmtInr(t.costsInr + t.taxesInr)}</td>
                            <td className={`py-2 pr-3 ${t.exitReason === 'DELISTED' || t.exitReason === 'STOP_LOSS' ? 'text-rose-400' : 'text-slate-300'}`}>
                              {t.exitReason}
                            </td>
                            <td className="py-2 font-sans text-[11px] text-slate-400">
                              {t.pitFiscalYear ?? 'N/A'}
                              {t.corporateActionsApplied.length > 0 ? ` · ${t.corporateActionsApplied.join(', ')}` : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Surface>
            </>
          ) : null}
        </div>
      ) : null}

      {activeTab === 'validation' ? (
        <div className="space-y-5">
          {/* Validation Flags + Owner Activation Gate */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Surface className="p-4 sm:p-5">
              <SectionHeader title="Validation Flags & Warnings" description="Automatic checks for insufficient data, drawdown breach, weak Sharpe, negative alpha, survivorship bias, and overfitting." />
              <div className="mt-3 space-y-2">
                {(activeRun?.validationFlags ?? []).length === 0 ? (
                  <p className="text-xs text-slate-400">Run a backtest to populate validation flags.</p>
                ) : (
                  activeRun!.validationFlags.map((flag) => (
                    <div key={flag.code} className="rounded-md border border-slate-800 bg-[#0B0F14] p-3 text-xs">
                      <div className="flex items-center gap-2 font-medium">
                        <ShieldAlert className={`h-3.5 w-3.5 ${flag.severity === 'CRITICAL' ? 'text-rose-400' : 'text-amber-300'}`} />
                        <span className={flag.severity === 'CRITICAL' ? 'text-rose-300' : 'text-amber-200'}>
                          {flag.severity} · {flag.title}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-400">{flag.detail}</p>
                    </div>
                  ))
                )}
              </div>
            </Surface>

            <Surface className="p-4 sm:p-5">
              <SectionHeader title="Owner Strategy Activation Gate" description="Unvalidated or flagged strategies cannot be activated without explicit owner approval and audit rationale." />
              <div className="mt-3 space-y-3 text-xs">
                <div className="flex items-center justify-between rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2">
                  <span className="text-slate-400">Current status ({activeApproval?.strategyCategory ?? category})</span>
                  <span className="font-mono font-semibold text-amber-300">{activeApproval?.status ?? 'DRAFT'}</span>
                </div>
                <textarea
                  rows={3}
                  value={approvalRationale}
                  onChange={(e) => setApprovalRationale(e.target.value)}
                  placeholder="Enter owner review rationale (min 10 chars; min 20 chars if overriding critical flags)..."
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F14] p-2.5 text-xs text-slate-200"
                />
                {activeApproval?.hasCriticalFlags ? (
                  <label className="flex items-center gap-2 text-rose-300">
                    <input type="checkbox" checked={overrideAccepted} onChange={(e) => setOverrideAccepted(e.target.checked)} />
                    Acknowledge critical validation flags &amp; record explicit owner override
                  </label>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApproval('APPROVED_ACTIVE')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-xs font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve &amp; Activate
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApproval('REJECTED')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 text-xs font-medium text-rose-300 hover:border-rose-500/60 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            </Surface>
          </div>

          {/* Out-of-Sample & Walk-Forward */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Surface className="p-4 sm:p-5">
              <SectionHeader title="Out-of-Sample Split" description="Compares in-sample calibration period against untouched out-of-sample history." />
              {activeRun?.outOfSample ? (
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                    <div className="text-slate-400">In-Sample ({activeRun.outOfSample.inSampleRatioPct}%)</div>
                    <div className={`mt-1 font-mono text-sm ${pctColor(activeRun.outOfSample.inSampleMetrics.cagrPct)}`}>
                      CAGR {fmtPct(activeRun.outOfSample.inSampleMetrics.cagrPct)}
                    </div>
                    <div className="mt-0.5 font-mono text-slate-400">Sharpe {fmtNum(activeRun.outOfSample.inSampleMetrics.sharpeRatio)}</div>
                  </div>
                  <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                    <div className="text-slate-400">Out-of-Sample (from {activeRun.outOfSample.splitDate})</div>
                    <div className={`mt-1 font-mono text-sm ${pctColor(activeRun.outOfSample.outOfSampleMetrics.cagrPct)}`}>
                      CAGR {fmtPct(activeRun.outOfSample.outOfSampleMetrics.cagrPct)}
                    </div>
                    <div className="mt-0.5 font-mono text-slate-400">
                      Overfitting: <span className="text-amber-300">{activeRun.outOfSample.overfittingRisk}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-400">Unavailable — insufficient historical bars.</p>
              )}
            </Surface>

            <Surface className="p-4 sm:p-5">
              <SectionHeader title="Walk-Forward Validation Folds" description="Rolling train/test windows verifying out-of-sample consistency across time." />
              {(activeRun?.walkForwardFolds ?? []).length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">Unavailable — insufficient bars for rolling folds.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 pr-2 font-medium">Fold</th>
                        <th className="py-2 pr-2 font-medium">Test Window</th>
                        <th className="py-2 pr-2 text-right font-medium">IS CAGR</th>
                        <th className="py-2 pr-2 text-right font-medium">OOS CAGR</th>
                        <th className="py-2 text-right font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                      {activeRun!.walkForwardFolds.map((f) => (
                        <tr key={f.foldIndex}>
                          <td className="py-2 pr-2 text-slate-200">#{f.foldIndex}</td>
                          <td className="py-2 pr-2 text-slate-400">{f.testStart} → {f.testEnd}</td>
                          <td className={`py-2 pr-2 text-right ${pctColor(f.inSampleCagrPct)}`}>{fmtPct(f.inSampleCagrPct)}</td>
                          <td className={`py-2 pr-2 text-right ${pctColor(f.outOfSampleCagrPct)}`}>{fmtPct(f.outOfSampleCagrPct)}</td>
                          <td className={`py-2 text-right ${f.passed ? 'text-emerald-300' : 'text-rose-400'}`}>{f.passed ? 'PASS' : 'FAIL'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Surface>
          </div>

          {/* Market Regimes */}
          <Surface className="p-4 sm:p-5">
            <SectionHeader title="Market-Regime Analysis" description="Performance breakdown across Bullish, Bearish, and Sideways benchmark regimes." />
            {(activeRun?.regimeAnalysis ?? []).length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">Unavailable — insufficient benchmark regime history.</p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                {activeRun!.regimeAnalysis.map((r) => (
                  <div key={r.regime} className="rounded-md border border-slate-800 bg-[#0B0F14] p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-slate-100">{r.regime}</span>
                      <span className="font-mono text-slate-400">{r.shareOfTimePct.toFixed(0)}% of periods</span>
                    </div>
                    <div className="mt-2 space-y-1 font-mono tabular-nums">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Strategy</span>
                        <span className={pctColor(r.strategyCumulativeReturnPct)}>{fmtPct(r.strategyCumulativeReturnPct)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Benchmark</span>
                        <span className="text-amber-300">{fmtPct(r.benchmarkCumulativeReturnPct)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Excess</span>
                        <span className={pctColor(r.excessReturnPct)}>{fmtPct(r.excessReturnPct)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Surface>

          {/* Data Dependencies & Known Limitations */}
          <Surface className="p-4 sm:p-5">
            <SectionHeader title="Data Dependencies & Known Limitations" description="Required verified tables for live production backtesting." />
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3 font-medium">Dataset</th>
                    <th className="py-2 pr-3 font-medium">Required For</th>
                    <th className="py-2 pr-3 font-medium">Table(s)</th>
                    <th className="py-2 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(workspace?.dataDependencies ?? []).map((d) => (
                    <tr key={d.dataset}>
                      <td className="py-2 pr-3 text-slate-200">{d.dataset}</td>
                      <td className="py-2 pr-3 text-slate-400">{d.requiredFor}</td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-slate-400">{d.sourceTables}</td>
                      <td className="py-2 text-right font-mono text-amber-300">{d.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Surface>
        </div>
      ) : null}

      {activeTab === 'paper' ? (
        <div className="space-y-5">
          <div className="rounded-md border border-sky-500/30 bg-sky-950/20 px-4 py-2.5 text-xs text-sky-200">
            <span className="font-mono font-semibold">PAPER PORTFOLIO TRACK</span> — Simulated forward allocations recorded strictly apart from historical backtests and published live ideas.
          </div>

          <Surface className="p-4 sm:p-5">
            <SectionHeader title="Add Paper Position" description="Track forward simulated entries before committing real capital." />
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <input value={ppSymbol} onChange={(e) => setPpSymbol(e.target.value)} placeholder="Symbol (e.g. TCS)" className="min-h-[38px] rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 text-xs text-slate-200" />
              <input value={ppCompany} onChange={(e) => setPpCompany(e.target.value)} placeholder="Company name" className="min-h-[38px] rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 text-xs text-slate-200" />
              <input type="number" value={ppPrice} onChange={(e) => setPpPrice(e.target.value)} placeholder="Entry INR" className="min-h-[38px] rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 font-mono text-xs text-slate-200" />
              <input type="number" value={ppQty} onChange={(e) => setPpQty(e.target.value)} placeholder="Quantity" className="min-h-[38px] rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 font-mono text-xs text-slate-200" />
              <button
                type="button"
                disabled={busy || !ppSymbol || !ppPrice || !ppQty}
                onClick={() => void handleAddPaperPosition()}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Record Paper Trade
              </button>
            </div>
            <input value={ppNotes} onChange={(e) => setPpNotes(e.target.value)} placeholder="Optional entry thesis note..." className="mt-2 min-h-[36px] w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 text-xs text-slate-200" />
          </Surface>

          <Surface className="p-4 sm:p-5">
            <SectionHeader title="Paper Positions Ledger" description="Zero real capital at risk; separate from published live idea track record." />
            {(workspace?.paperPortfolio ?? []).length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">No paper positions recorded yet.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3 font-medium">Symbol</th>
                      <th className="py-2 pr-3 font-medium">Strategy</th>
                      <th className="py-2 pr-3 text-right font-medium">Entry</th>
                      <th className="py-2 pr-3 text-right font-medium">Qty</th>
                      <th className="py-2 pr-3 text-right font-medium">Status</th>
                      <th className="py-2 pr-3 text-right font-medium">Realized</th>
                      <th className="py-2 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                    {workspace!.paperPortfolio.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-3 font-sans font-medium text-slate-100">{p.symbol}</td>
                        <td className="py-2 pr-3 font-sans text-slate-400">{p.strategyCategory}</td>
                        <td className="py-2 pr-3 text-right text-slate-200">₹{p.entryPriceInr}</td>
                        <td className="py-2 pr-3 text-right text-slate-300">{p.quantity}</td>
                        <td className="py-2 pr-3 text-right text-slate-300">{p.status}</td>
                        <td className={`py-2 pr-3 text-right ${pctColor(p.realizedReturnPct)}`}>{fmtPct(p.realizedReturnPct)}</td>
                        <td className="py-2 text-right">
                          {p.status === 'OPEN' ? (
                            closingPositionId === p.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="number"
                                  value={closingExitPrice}
                                  onChange={(e) => setClosingExitPrice(e.target.value)}
                                  placeholder="Exit ₹"
                                  className="w-20 rounded border border-slate-700 bg-[#0B0F14] px-1.5 py-0.5 text-right font-mono text-xs text-slate-200"
                                />
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleClosePaper(p.id)}
                                  className="text-emerald-300 hover:underline"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setClosingPositionId(null); setClosingExitPrice(''); }}
                                  className="text-slate-400 hover:underline"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => { setClosingPositionId(p.id); setClosingExitPrice(String(p.entryPriceInr)); }}
                                className="text-sky-300 hover:underline"
                              >
                                Close
                              </button>
                            )
                          ) : (
                            <span className="text-slate-500">Closed</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Surface>
        </div>
      ) : null}

      {activeTab === 'published' ? (
        <div className="space-y-5">
          <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-950/20 px-4 py-2.5 text-xs text-emerald-200">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              <span className="font-mono font-semibold">IMMUTABLE PUBLISHED LIVE IDEAS LEDGER</span> — Original research, publication timestamp, and entry price are SHA-256 hashed and cannot be deleted or altered. Thesis changes are append-only.
            </span>
          </div>

          <Surface className="p-4 sm:p-5">
            <SectionHeader title="Owner-Approved Published Ideas" description="Actual published track record strictly separated from backtests and paper trades." />
            {(workspace?.publishedIdeasLedger ?? []).length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                No owner-approved published ideas recorded in this mode yet. Approve an opportunity inside the Opportunity Desk to create an immutable ledger record.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {workspace!.publishedIdeasLedger.map((idea) => (
                  <div key={idea.id} className="rounded-md border border-slate-800 bg-[#0B0F14] p-4 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-100">
                          {idea.symbol} · {idea.companyName}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                          Published {idea.originalPublishedAt ?? 'N/A'} · Entry ₹{idea.originalEntryPriceInr ?? 'N/A'} · Hash {idea.immutableHash.slice(0, 12)}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className={pctColor(idea.absoluteReturnPct)}>{fmtPct(idea.absoluteReturnPct)} ({idea.performanceType})</div>
                        <div className="text-[11px] text-slate-400">Alpha vs {idea.benchmarkSymbol}: {fmtPct(idea.alphaVsBenchmarkPct)}</div>
                      </div>
                    </div>
                    <p className="mt-2 text-slate-300">{idea.originalResearchRationale}</p>

                    <div className="mt-3 border-t border-slate-800 pt-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-400">Append-Only Thesis History ({idea.thesisRevisions.length})</span>
                        <button
                          type="button"
                          onClick={() => setRevisionIdeaId(revisionIdeaId === idea.id ? null : idea.id)}
                          className="text-sky-300 hover:underline"
                        >
                          + Append Thesis Note
                        </button>
                      </div>
                      {revisionIdeaId === idea.id ? (
                        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                          <input
                            value={revisionNote}
                            onChange={(e) => setRevisionNote(e.target.value)}
                            placeholder="Record thesis update (original entry stays immutable)..."
                            className="min-h-[36px] flex-1 rounded-md border border-slate-700 bg-[#111620] px-2.5 text-xs text-slate-200"
                          />
                          <button
                            type="button"
                            disabled={busy || revisionNote.trim().length < 5}
                            onClick={() => void handleAppendRevision(idea.id)}
                            className="min-h-[36px] rounded-md bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                          >
                            Save Revision
                          </button>
                        </div>
                      ) : null}
                      {idea.thesisRevisions.length > 0 ? (
                        <div className="mt-2 space-y-1 text-[11px] text-slate-400">
                          {idea.thesisRevisions.slice(0, 5).map((rev) => (
                            <div key={rev.id}>
                              <span className="font-mono text-slate-500">{rev.recordedAt.slice(0, 10)}</span> · {rev.revisionNote}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Surface>
        </div>
      ) : null}
    </div>
  );
}
