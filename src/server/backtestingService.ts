import crypto from 'node:crypto';
import type { DashboardDataMode } from '../types/market.ts';
import type { OpportunityCategory } from '../types/opportunityDesk.ts';
import type {
  BacktestAiExplanation,
  BacktestRunResult,
  BacktestStrategyConfig,
  BacktestingWorkspaceResponse,
  BenchmarkSeriesPoint,
  ImmutablePublishedIdeaRecord,
  PaperPortfolioPosition,
  PointInTimeUniverseSecurity,
  PublishedIdeaThesisRevision,
  StrategyApprovalRecord,
  StrategyApprovalStatus,
} from '../types/backtesting.ts';
import {
  buildDemoHistoricalDataset,
  computeImmutableIdeaHash,
  getStrategyPreset,
  runBacktestSimulation,
  STRATEGY_PRESETS,
  validateBacktestConfig,
} from '../utils/backtestingEngine.ts';
import { DEFAULT_GEMINI_MODEL, getGeminiClient, isGeminiConfigured } from './geminiClient.ts';
import { getOpportunityDeskWorkspace } from './opportunityDeskService.ts';
import {
  executeAuthorizedServiceRoleOp,
  isSupabaseAdminConfigured,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

export class BacktestValidationError extends Error {
  public readonly errors: string[];
  constructor(errors: string[]) {
    super(errors[0] ?? 'Invalid backtesting request.');
    this.name = 'BacktestValidationError';
    this.errors = errors;
  }
}

export class BacktestNotFoundError extends Error {
  constructor(message = 'Requested backtest run or record was not found.') {
    super(message);
    this.name = 'BacktestNotFoundError';
  }
}

export class BacktestGeminiNotConfiguredError extends Error {
  constructor(
    message = 'Gemini server integration is not configured. Set GEMINI_API_KEY in server environment variables to generate explanations.',
  ) {
    super(message);
    this.name = 'BacktestGeminiNotConfiguredError';
  }
}

interface WorkspaceSessionStore {
  runs: BacktestRunResult[];
  approvals: Map<OpportunityCategory, StrategyApprovalRecord>;
  paperPositions: PaperPortfolioPosition[];
  thesisRevisions: Map<string, PublishedIdeaThesisRevision[]>;
}

const sessionStores = new Map<string, WorkspaceSessionStore>();

export function resetBacktestingStoreForTesting(): void {
  sessionStores.clear();
}

function getSessionKey(principalId: string, mode: DashboardDataMode): string {
  return `${principalId}:${mode}`;
}

function getOrCreateSessionStore(
  principalId: string,
  mode: DashboardDataMode,
): WorkspaceSessionStore {
  const key = getSessionKey(principalId, mode);
  let store = sessionStores.get(key);
  if (!store) {
    const nowIso = new Date().toISOString();
    const approvals = new Map<OpportunityCategory, StrategyApprovalRecord>();
    for (const preset of STRATEGY_PRESETS) {
      approvals.set(preset.category, {
        strategyCategory: preset.category,
        status: 'DRAFT',
        lastBacktestRunId: null,
        hasCriticalFlags: false,
        approvedByEmail: null,
        approvedAt: null,
        rationale: 'Not yet validated or activated by workspace owner.',
        overrideAccepted: false,
        updatedAt: nowIso,
      });
    }
    store = {
      runs: [],
      approvals,
      paperPositions: [],
      thesisRevisions: new Map(),
    };
    sessionStores.set(key, store);
  }
  return store;
}

function isMissingMigrationTable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /does not exist|schema cache|relation.*not found|42P01|PGRST205/i.test(msg);
}

async function loadLiveHistoricalInputs(
  principal: AuthenticatedPrincipal,
  config: BacktestStrategyConfig,
): Promise<{
  universe: PointInTimeUniverseSecurity[];
  benchmark: BenchmarkSeriesPoint[];
  notice: string | null;
}> {
  if (!isSupabaseAdminConfigured()) {
    return {
      universe: [],
      benchmark: [],
      notice:
        'Live historical database is not configured in this environment. Switch to DEMO mode to inspect sample validation or configure Supabase + authorised historical data feeds.',
    };
  }

  try {
    return await executeAuthorizedServiceRoleOp(principal, async (client) => {
      const [compRes, histRes, benchRes, pitRes, finRes] = await Promise.all([
        client
          .from('companies')
          .select('id, isin, nse_symbol, bse_scrip_code, company_name, sector')
          .limit(500),
        client
          .from('equity_historical_prices')
          .select('company_id, trade_date, close_inr, adjusted_close_inr, volume')
          .gte('trade_date', config.startDate)
          .lte('trade_date', config.endDate)
          .order('trade_date', { ascending: true })
          .limit(10000),
        client
          .from('benchmark_index_history')
          .select('trade_date, close_level, dividend_yield_pct')
          .ilike('index_symbol', `%${config.benchmarkSymbol.replace(' TRI', '')}%`)
          .gte('trade_date', config.startDate)
          .lte('trade_date', config.endDate)
          .order('trade_date', { ascending: true })
          .limit(5000),
        client
          .from('historical_universe_members')
          .select('company_id, listing_date, delisted_date, delisting_recovery_price_inr')
          .limit(1000)
          .then((r) => r, () => ({ data: null, error: null })),
        client
          .from('financial_statements')
          .select('company_id, fiscal_year, reporting_period_end, roe_pct, total_debt_cr, shareholders_equity_cr')
          .limit(4000)
          .then((r) => r, () => ({ data: null, error: null })),
      ]);

      if (compRes.error || histRes.error) {
        return {
          universe: [],
          benchmark: [],
          notice:
            'Migration 0010/0011 historical tables are not deployed yet or returned an error. No live simulation was fabricated.',
        };
      }

      const pricesByComp = new Map<string, PointInTimeUniverseSecurity['prices']>();
      for (const row of histRes.data ?? []) {
        const list = pricesByComp.get(row.company_id) ?? [];
        list.push({
          tradeDate: row.trade_date,
          closeInr: Number(row.close_inr),
          adjustedCloseInr: row.adjusted_close_inr === null ? null : Number(row.adjusted_close_inr),
          volumeValueCr: null,
        });
        pricesByComp.set(row.company_id, list);
      }

      const pitByComp = new Map<string, { listing_date: string; delisted_date: string | null; recovery: number | null }>();
      for (const row of (pitRes.data ?? []) as Array<{
        company_id: string;
        listing_date: string;
        delisted_date: string | null;
        delisting_recovery_price_inr: number | null;
      }>) {
        pitByComp.set(row.company_id, {
          listing_date: row.listing_date,
          delisted_date: row.delisted_date,
          recovery:
            row.delisting_recovery_price_inr === null ? null : Number(row.delisting_recovery_price_inr),
        });
      }

      const finByComp = new Map<string, PointInTimeUniverseSecurity['financialSnapshots']>();
      for (const row of finRes.data ?? []) {
        const list = finByComp.get(row.company_id) ?? [];
        const debtToEquity =
          row.total_debt_cr !== null &&
          row.shareholders_equity_cr !== null &&
          Number(row.shareholders_equity_cr) > 0
            ? Number((Number(row.total_debt_cr) / Number(row.shareholders_equity_cr)).toFixed(2))
            : null;
        list.push({
          fiscalYear: row.fiscal_year,
          publishedAt: row.reporting_period_end ? row.reporting_period_end.slice(0, 10) : '2000-01-01',
          compositeScore: null,
          marginOfSafetyPct: null,
          debtToEquity,
          roePct: row.roe_pct === null ? null : Number(row.roe_pct),
          dividendYieldPct: null,
          volatilityPct: null,
        });
        finByComp.set(row.company_id, list);
      }

      const universe: PointInTimeUniverseSecurity[] = [];
      for (const c of compRes.data ?? []) {
        const prices = pricesByComp.get(c.id) ?? [];
        if (prices.length === 0) continue;
        const pit = pitByComp.get(c.id);
        universe.push({
          securityId: c.id,
          isin: c.isin,
          symbol: c.nse_symbol ?? c.bse_scrip_code ?? c.isin,
          companyName: c.company_name,
          sector: c.sector,
          categoryTags: [config.strategyCategory],
          listingDate: pit?.listing_date ?? prices[0]!.tradeDate,
          delistedDate: pit?.delisted_date ?? null,
          delistingRecoveryPriceInr: pit?.recovery ?? null,
          prices,
          financialSnapshots: finByComp.get(c.id) ?? [],
        });
      }

      const benchmark: BenchmarkSeriesPoint[] = (benchRes.data ?? []).map((b) => ({
        tradeDate: b.trade_date,
        totalReturnIndex: Number(b.close_level),
        isTotalReturnBenchmark: false,
      }));

      return {
        universe,
        benchmark,
        notice:
          universe.length === 0 || benchmark.length < 2
            ? 'Verified live historical OHLCV or Nifty TRI rows are not populated yet. Connect an authorised NSE/BSE historical provider first.'
            : null,
      };
    });
  } catch (err) {
    return {
      universe: [],
      benchmark: [],
      notice: isMissingMigrationTable(err)
        ? 'Migrations 0010/0011 are not deployed yet. No live historical simulation was executed.'
        : err instanceof Error
          ? err.message
          : 'Unable to load verified historical universe.',
    };
  }
}

async function buildImmutablePublishedLedger(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
  store: WorkspaceSessionStore,
): Promise<ImmutablePublishedIdeaRecord[]> {
  const oppWorkspace = await getOpportunityDeskWorkspace(principal, mode);
  return oppWorkspace.opportunities
    .filter((o) => o.isPublished && o.originalEntryPriceInr !== null)
    .map((o) => {
      const rationale = o.originalResearchRationale ?? o.thesisSummary;
      const hash = computeImmutableIdeaHash([
        o.id,
        o.isin,
        o.originalPublishedAt,
        o.originalEntryPriceInr,
        rationale,
      ]);
      const baseRevisions: PublishedIdeaThesisRevision[] = o.statusHistory.map((h) => ({
        id: h.id,
        ideaId: o.id,
        revisionNote: h.rationale,
        previousStatus: h.fromStatus,
        newStatus: h.toStatus,
        recordedByEmail: h.changedByEmail,
        recordedAt: h.changedAt,
      }));
      const appended = store.thesisRevisions.get(o.id) ?? [];
      return {
        id: o.id,
        trackType: 'PUBLISHED_LIVE_IDEAS' as const,
        symbol: o.nseSymbol ?? o.bseScripCode ?? o.isin,
        companyName: o.companyName,
        category: o.category,
        status: o.status,
        originalPublishedAt: o.originalPublishedAt,
        originalEntryPriceInr: o.originalEntryPriceInr,
        originalResearchRationale: rationale,
        currentOrExitPriceInr: o.performance.currentOrExitPriceInr,
        absoluteReturnPct: o.performance.absoluteReturnPct,
        benchmarkSymbol: o.performance.benchmarkSymbol,
        benchmarkReturnPct: o.performance.benchmarkReturnPct,
        alphaVsBenchmarkPct: o.performance.alphaVsBenchmarkPct,
        performanceType: o.performance.performanceType,
        immutableHash: hash,
        thesisRevisions: [...baseRevisions, ...appended].sort((a, b) =>
          b.recordedAt.localeCompare(a.recordedAt),
        ),
      };
    });
}

export async function getBacktestingWorkspace(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<BacktestingWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const store = getOrCreateSessionStore(principal.id, mode);

  // In demo mode, pre-compute one transparent baseline run for Long-Term Compounders if empty
  if (mode === 'demo' && store.runs.length === 0) {
    const preset = getStrategyPreset('LONG_TERM_COMPOUNDERS');
    const demoData = buildDemoHistoricalDataset(preset.defaultConfig.benchmarkSymbol);
    const baselineRun = runBacktestSimulation({
      config: preset.defaultConfig,
      universe: demoData.universe,
      benchmark: demoData.benchmark,
      dataMode: 'demo',
      dataStatus: 'DEMO_SAMPLE',
      dataProvenanceLabel: 'DEMO SAMPLE — Deterministic 48-Month Indian Equity Simulation (Not Live NSE/BSE Data)',
    });
    store.runs.push(baselineRun);
    const app = store.approvals.get(preset.category);
    if (app) {
      app.lastBacktestRunId = baselineRun.id;
      app.hasCriticalFlags = baselineRun.validationFlags.some((f) => f.severity === 'CRITICAL');
      app.status = app.hasCriticalFlags ? 'FLAGGED' : 'PENDING_OWNER_APPROVAL';
      app.updatedAt = baselineRun.createdAt;
    }
  }

  const publishedIdeasLedger = await buildImmutablePublishedLedger(principal, mode, store);

  let databaseConnected = false;
  let databaseNotice: string | null = null;
  let liveHistoricalDataReady = false;

  if (isSupabaseAdminConfigured()) {
    try {
      await executeAuthorizedServiceRoleOp(principal, async (client) => {
        const [histRes, benchRes] = await Promise.all([
          client.from('equity_historical_prices').select('id', { count: 'exact', head: true }),
          client.from('benchmark_index_history').select('id', { count: 'exact', head: true }),
        ]);
        databaseConnected = !histRes.error && !benchRes.error;
        liveHistoricalDataReady = (histRes.count ?? 0) > 100 && (benchRes.count ?? 0) > 12;
      });
    } catch (err) {
      databaseNotice = isMissingMigrationTable(err)
        ? 'Migration 0010/0011 is not deployed yet. Running in isolated workspace-session mode.'
        : err instanceof Error
          ? err.message
          : 'Database unavailable.';
    }
  } else {
    databaseNotice =
      'Supabase database credentials are not active in this runtime. Changes persist in workspace session memory only.';
  }

  return {
    mode,
    persistenceMode: databaseConnected ? 'supabase' : 'workspace-session',
    databaseConnected,
    databaseNotice,
    liveHistoricalDataReady,
    liveDataStatusNote: liveHistoricalDataReady
      ? 'Verified historical price and benchmark tables contain records.'
      : 'UNCONFIGURED — Verified multi-year NSE/BSE OHLCV, Nifty TRI benchmarks, and delisted universe records are not yet populated in live mode.',
    geminiConfigured: isGeminiConfigured(),
    presets: [...STRATEGY_PRESETS],
    backtestRuns: [...store.runs],
    strategyApprovals: [...store.approvals.values()],
    paperPortfolio: [...store.paperPositions],
    publishedIdeasLedger,
    dataDependencies: [
      {
        dataset: '10Y Adjusted & Raw Daily OHLCV + ADTV',
        requiredFor: 'Backtest price execution, corporate action adjustment, liquidity caps',
        status: liveHistoricalDataReady ? 'READY_DEMO_ONLY' : 'UNCONFIGURED',
        sourceTables: 'equity_historical_prices',
      },
      {
        dataset: 'Nifty Total Return Index (TRI) History',
        requiredFor: 'Benchmark alpha, beta, and bull/bear/sideways regime classification',
        status: liveHistoricalDataReady ? 'READY_DEMO_ONLY' : 'UNCONFIGURED',
        sourceTables: 'benchmark_index_history',
      },
      {
        dataset: 'Point-in-Time Statements & Publication Dates',
        requiredFor: 'Zero look-ahead bias fundamental selection (publishedAt <= tradeDate)',
        status: 'UNCONFIGURED',
        sourceTables: 'financial_statements',
      },
      {
        dataset: 'Historical Universe Listing & Delisting Ledger',
        requiredFor: 'Survivorship-bias-free backtests including delisting recoveries',
        status: 'UNCONFIGURED',
        sourceTables: 'historical_universe_members',
      },
      {
        dataset: 'Dividend & Corporate Actions Ledger',
        requiredFor: 'Split/bonus adjustments and cash dividend reinvestment',
        status: 'UNCONFIGURED',
        sourceTables: 'dividend_history, corporate_actions_ledger',
      },
    ],
    knownLimitations: [
      'DEMO mode uses a deterministic 48-month illustrative dataset (8 stocks incl. 1 delisted stock, 1 split, and dividends) and NEVER reflects live NSE/BSE returns.',
      'Monthly-bar demo runs approximate intra-month stop-loss/take-profit triggers at bar close rather than tick-level execution.',
      'Capital gains tax calculation models simplified annual LTCG exemption resets and flat STCG/LTCG percentages without individual carry-forward losses.',
      'Unvalidated, INSUFFICIENT_DATA, or critically flagged strategies cannot activate without explicit owner approval and audit rationale.',
    ],
    generatedAt: new Date().toISOString(),
  };
}

export async function executeStrategyBacktest(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawConfig: Partial<BacktestStrategyConfig>,
): Promise<BacktestRunResult> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const category = rawConfig.strategyCategory ?? 'LONG_TERM_COMPOUNDERS';
  const preset = getStrategyPreset(category);
  const merged: BacktestStrategyConfig = {
    ...preset.defaultConfig,
    ...rawConfig,
    strategyCategory: preset.category,
    costs: { ...preset.defaultConfig.costs, ...(rawConfig.costs ?? {}) },
    liquidity: { ...preset.defaultConfig.liquidity, ...(rawConfig.liquidity ?? {}) },
  };

  const errors = validateBacktestConfig(merged);
  if (errors.length > 0) {
    throw new BacktestValidationError(errors);
  }

  let runResult: BacktestRunResult;
  if (mode === 'demo') {
    const demoData = buildDemoHistoricalDataset(merged.benchmarkSymbol);
    runResult = runBacktestSimulation({
      config: merged,
      universe: demoData.universe,
      benchmark: demoData.benchmark,
      dataMode: 'demo',
      dataStatus: 'DEMO_SAMPLE',
      dataProvenanceLabel: 'DEMO SAMPLE — Deterministic 48-Month Indian Equity Simulation (Not Live NSE/BSE Data)',
    });
  } else {
    const liveData = await loadLiveHistoricalInputs(principal, merged);
    runResult = runBacktestSimulation({
      config: merged,
      universe: liveData.universe,
      benchmark: liveData.benchmark,
      dataMode: 'live',
      dataStatus: liveData.universe.length > 0 && liveData.benchmark.length >= 2 ? 'VERIFIED_HISTORY' : 'INSUFFICIENT_DATA',
      dataProvenanceLabel: liveData.notice ?? 'Verified Supabase Historical Market Data',
    });
    if (liveData.notice) {
      runResult.unavailableReasons = [liveData.notice, ...runResult.unavailableReasons];
    }
  }

  const store = getOrCreateSessionStore(principal.id, mode);
  store.runs.unshift(runResult);
  if (store.runs.length > 30) store.runs.length = 30;

  const approval = store.approvals.get(preset.category);
  if (approval) {
    const hasCritical = runResult.validationFlags.some((f) => f.severity === 'CRITICAL');
    approval.lastBacktestRunId = runResult.id;
    approval.hasCriticalFlags = hasCritical;
    approval.status =
      runResult.dataStatus === 'INSUFFICIENT_DATA' || hasCritical
        ? 'FLAGGED'
        : 'PENDING_OWNER_APPROVAL';
    approval.approvedAt = null;
    approval.approvedByEmail = null;
    approval.overrideAccepted = false;
    approval.updatedAt = new Date().toISOString();
  }

  return runResult;
}

export async function transitionStrategyApproval(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  strategyCategory: OpportunityCategory,
  payload: {
    status: StrategyApprovalStatus;
    rationale: string;
    overrideAccepted?: boolean;
  },
): Promise<StrategyApprovalRecord> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const rationale = (payload.rationale ?? '').trim();
  if (rationale.length < 10) {
    throw new BacktestValidationError(['Approval/rejection rationale must be at least 10 characters.']);
  }

  const store = getOrCreateSessionStore(principal.id, mode);
  const current = store.approvals.get(strategyCategory);
  if (!current) {
    throw new BacktestNotFoundError(`Unknown strategy category: ${strategyCategory}`);
  }

  if (payload.status === 'APPROVED_ACTIVE') {
    const latestRun = current.lastBacktestRunId
      ? store.runs.find((r) => r.id === current.lastBacktestRunId) ?? null
      : null;

    if (!latestRun) {
      throw new BacktestValidationError([
        'Run a historical backtest before activating this strategy.',
      ]);
    }
    if (latestRun.dataStatus === 'INSUFFICIENT_DATA') {
      throw new BacktestValidationError([
        'Cannot activate a strategy with INSUFFICIENT_DATA. Connect verified historical data first.',
      ]);
    }
    const hasCritical = latestRun.validationFlags.some((f) => f.severity === 'CRITICAL');
    if (hasCritical && (!payload.overrideAccepted || rationale.length < 20)) {
      throw new BacktestValidationError([
        'Strategy carries CRITICAL validation flags (e.g., overfitting or drawdown breach). Owner override checkbox and >=20 character rationale are required.',
      ]);
    }
    current.overrideAccepted = hasCritical && Boolean(payload.overrideAccepted);
    current.approvedByEmail = principal.email;
    current.approvedAt = new Date().toISOString();
  } else {
    current.overrideAccepted = false;
    current.approvedByEmail = null;
    current.approvedAt = null;
  }

  current.status = payload.status;
  current.rationale = rationale;
  current.updatedAt = new Date().toISOString();
  return { ...current };
}

export function createPaperPortfolioPosition(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  input: {
    strategyCategory: OpportunityCategory;
    symbol: string;
    companyName: string;
    entryPriceInr: number;
    quantity: number;
    stopLossInr?: number | null;
    targetPriceInr?: number | null;
    notes?: string;
  },
): PaperPortfolioPosition {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const symbol = (input.symbol ?? '').trim().toUpperCase();
  const companyName = (input.companyName ?? symbol).trim();
  if (!symbol || !Number.isFinite(input.entryPriceInr) || input.entryPriceInr <= 0 || !Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new BacktestValidationError(['Valid symbol, positive entry price, and positive quantity are required for paper positions.']);
  }

  const nowIso = new Date().toISOString();
  const position: PaperPortfolioPosition = {
    id: `pp_${crypto.randomUUID().slice(0, 10)}`,
    trackType: 'PAPER_PORTFOLIO',
    strategyCategory: input.strategyCategory,
    symbol,
    companyName,
    entryDate: nowIso.slice(0, 10),
    entryPriceInr: Number(input.entryPriceInr.toFixed(2)),
    currentPriceInr: null,
    quantity: Number(input.quantity.toFixed(4)),
    stopLossInr: input.stopLossInr ?? null,
    targetPriceInr: input.targetPriceInr ?? null,
    unrealizedPnlInr: null,
    unrealizedReturnPct: null,
    status: 'OPEN',
    exitDate: null,
    exitPriceInr: null,
    realizedReturnPct: null,
    notes: (input.notes ?? '').trim().slice(0, 500),
    createdAt: nowIso,
  };
  const store = getOrCreateSessionStore(principal.id, mode);
  store.paperPositions.unshift(position);
  return position;
}

export function closePaperPortfolioPosition(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  positionId: string,
  exitPriceInr: number,
): PaperPortfolioPosition {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (!Number.isFinite(exitPriceInr) || exitPriceInr <= 0) {
    throw new BacktestValidationError(['Exit price must be a positive INR value.']);
  }
  const store = getOrCreateSessionStore(principal.id, mode);
  const pos = store.paperPositions.find((p) => p.id === positionId);
  if (!pos) throw new BacktestNotFoundError('Paper portfolio position not found.');

  pos.status = 'CLOSED';
  pos.exitDate = new Date().toISOString().slice(0, 10);
  pos.exitPriceInr = Number(exitPriceInr.toFixed(2));
  pos.realizedReturnPct = Number(
    (((pos.exitPriceInr - pos.entryPriceInr) / pos.entryPriceInr) * 100).toFixed(2),
  );
  return { ...pos };
}

export function appendPublishedIdeaThesisRevision(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  ideaId: string,
  input: { revisionNote: string; newStatus?: string },
): PublishedIdeaThesisRevision {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const note = (input.revisionNote ?? '').trim();
  if (note.length < 5) {
    throw new BacktestValidationError(['Thesis revision note must be at least 5 characters.']);
  }
  const store = getOrCreateSessionStore(principal.id, mode);
  const rev: PublishedIdeaThesisRevision = {
    id: `rev_${crypto.randomUUID().slice(0, 10)}`,
    ideaId,
    revisionNote: note.slice(0, 1000),
    previousStatus: null,
    newStatus: input.newStatus ?? 'THESIS_NOTE_APPENDED',
    recordedByEmail: principal.email,
    recordedAt: new Date().toISOString(),
  };
  const list = store.thesisRevisions.get(ideaId) ?? [];
  list.push(rev);
  store.thesisRevisions.set(ideaId, list);
  return rev;
}

export async function explainBacktestWithGemini(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  runId: string,
  question?: string,
): Promise<BacktestAiExplanation> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const store = getOrCreateSessionStore(principal.id, mode);
  const run = store.runs.find((r) => r.id === runId);
  if (!run) {
    throw new BacktestNotFoundError('Backtest run not found.');
  }

  const ai = getGeminiClient();
  if (!ai) {
    throw new BacktestGeminiNotConfiguredError();
  }

  const groundedContext = {
    strategy: run.config.label,
    dataStatus: run.dataStatus,
    benchmark: run.config.benchmarkSymbol,
    metrics: run.metrics,
    outOfSample: run.outOfSample
      ? {
          splitDate: run.outOfSample.splitDate,
          inSampleCagrPct: run.outOfSample.inSampleMetrics.cagrPct,
          outOfSampleCagrPct: run.outOfSample.outOfSampleMetrics.cagrPct,
          overfittingRisk: run.outOfSample.overfittingRisk,
        }
      : null,
    regimes: run.regimeAnalysis,
    validationFlags: run.validationFlags.map((f) => `${f.severity}:${f.code} - ${f.detail}`),
    failedOpportunitiesCount: run.failedOpportunities.length,
    worstTrade: run.failedOpportunities[0]
      ? {
          symbol: run.failedOpportunities[0].symbol,
          netReturnPct: run.failedOpportunities[0].netReturnPct,
          exitReason: run.failedOpportunities[0].exitReason,
        }
      : null,
  };

  const prompt = [
    'You are an institutional risk-review assistant explaining deterministic backtest output.',
    'STRICT RULES:',
    '1. NEVER invent, alter, round differently, or extrapolate any performance figure.',
    '2. Cite ONLY the exact numbers provided in the JSON context.',
    '3. Explicitly disclose DEMO_SAMPLE or INSUFFICIENT_DATA status if present.',
    '4. Never give personalized buy/sell advice or guarantee future returns.',
    '5. Respond strictly as JSON with keys: summary (string), strengths (string[]), weaknessesAndRisks (string[]), questionsForOwner (string[]).',
    `Context JSON: ${JSON.stringify(groundedContext)}`,
    `User question: ${(question ?? 'Explain what these validation results show and whether any overfitting or risk flags warrant caution.').slice(0, 400)}`,
  ].join('\n\n');

  const response = await ai.models.generateContent({
    model: DEFAULT_GEMINI_MODEL,
    contents: prompt,
  });

  const text = (response.text ?? '').trim();
  let parsed: {
    summary?: string;
    strengths?: string[];
    weaknessesAndRisks?: string[];
    questionsForOwner?: string[];
  } = {};
  try {
    const clean = text.replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim();
    parsed = JSON.parse(clean) as typeof parsed;
  } catch {
    parsed = {
      summary: text.slice(0, 600) || 'Unable to parse structured explanation from model output.',
      strengths: [],
      weaknessesAndRisks: [],
      questionsForOwner: [],
    };
  }

  const explanation: BacktestAiExplanation = {
    summary: String(parsed.summary ?? '').trim() || 'Explanation unavailable.',
    strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String).slice(0, 5) : [],
    weaknessesAndRisks: Array.isArray(parsed.weaknessesAndRisks)
      ? parsed.weaknessesAndRisks.map(String).slice(0, 5)
      : [],
    questionsForOwner: Array.isArray(parsed.questionsForOwner)
      ? parsed.questionsForOwner.map(String).slice(0, 5)
      : [],
    modelUsed: DEFAULT_GEMINI_MODEL,
    generatedAt: new Date().toISOString(),
    disclaimer:
      'AI interpretation only — grounded strictly in deterministic backend metrics. Does not alter calculations or constitute investment advice.',
  };

  run.aiExplanation = explanation;
  return explanation;
}
