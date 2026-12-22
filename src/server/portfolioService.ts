import crypto from 'node:crypto';
import type { DashboardDataMode, ExchangeCode } from '../types/market.ts';
import type {
  HoldingScoreSnapshot,
  PortfolioCompanyOption,
  PortfolioCsvImportPreviewResponse,
  PortfolioRecord,
  PortfolioTransactionRecord,
  PortfolioTransactionType,
  PortfolioWorkspaceResponse,
} from '../types/portfolio.ts';
import { resolveEffectivePriceTier } from '../utils/ingestionEngine.ts';
import {
  buildDemoSeedPortfolios,
  computeNetCashFlowInr,
  computePortfolioAnalytics,
  formatPortfolioHoldingsCsv,
  formatPortfolioTransactionsCsv,
  parsePortfolioCsvImport,
  toPortfolioCompanyOption,
  validateChronologicalLedgerSequence,
  validatePortfolioPayload,
  validateTransactionPayload,
} from '../utils/portfolioEngine.ts';
import { buildDemoScreenerUniverse, computeDebtToEquity } from '../utils/screener.ts';
import { getCompanyInvestmentScoringWorkspace } from './investmentScoringService.ts';
import {
  executeAuthorizedServiceRoleOp,
  isSupabaseAdminConfigured,
  isUuid,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

export class PortfolioValidationError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(errors[0] ?? 'Invalid portfolio request.');
    this.name = 'PortfolioValidationError';
    this.errors = errors;
  }
}

export class PortfolioNotFoundError extends Error {
  constructor(message = 'Portfolio or transaction record not found.') {
    super(message);
    this.name = 'PortfolioNotFoundError';
  }
}

// Principal-isolated in-memory stores for passphrase/DEMO workspace sessions
const workspacePortfolios = new Map<string, PortfolioRecord[]>();
const workspaceTransactions = new Map<string, PortfolioTransactionRecord[]>();

export function resetPortfolioStoreForTesting(): void {
  workspacePortfolios.clear();
  workspaceTransactions.clear();
}

function storeKey(principalId: string, mode: DashboardDataMode): string {
  return `${principalId}:${mode}`;
}

function canPersistToSupabase(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
): boolean {
  return (
    mode === 'live' &&
    isSupabaseAdminConfigured() &&
    principal.provider === 'supabase' &&
    isUuid(principal.id)
  );
}

function parseNumeric(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : null;
}

function ensureDemoInitialized(principalId: string): void {
  const key = storeKey(principalId, 'demo');
  if (!workspacePortfolios.has(key)) {
    const seeded = buildDemoSeedPortfolios();
    workspacePortfolios.set(
      key,
      seeded.portfolios.map((p) => ({ ...p })),
    );
    workspaceTransactions.set(
      key,
      seeded.transactions.map((t) => ({ ...t })),
    );
  }
}

async function loadCompaniesCatalog(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
): Promise<{
  databaseConnected: boolean;
  databaseNotice: string | null;
  companies: PortfolioCompanyOption[];
}> {
  if (mode === 'demo') {
    return {
      databaseConnected: false,
      databaseNotice:
        'DEMO mode active — displaying illustrative NSE & BSE holdings, corporate actions, and NIFTY 50 PME benchmark.',
      companies: buildDemoScreenerUniverse().map(toPortfolioCompanyOption),
    };
  }

  if (!isSupabaseAdminConfigured()) {
    return {
      databaseConnected: false,
      databaseNotice:
        'Supabase database credentials are not active yet. Portfolio transactions are isolated to this private session; market prices show Unavailable until connected.',
      companies: [],
    };
  }

  return executeAuthorizedServiceRoleOp(principal, async (client) => {
    const [companiesRes, snapshotsRes, stmtsRes] = await Promise.all([
      client
        .from('companies')
        .select(
          'id, isin, nse_symbol, bse_scrip_code, primary_exchange, company_name, sector, industry',
        )
        .order('company_name', { ascending: true })
        .limit(500),
      client
        .from('equity_market_snapshots')
        .select(
          'company_id, last_price_inr, price_data_tier, market_data_source, market_data_updated_at',
        )
        .limit(500),
      client
        .from('financial_statements')
        .select('company_id, fiscal_year, period_type, accounting_basis, total_debt_cr, shareholders_equity_cr')
        .in('period_type', ['TTM', 'ANNUAL'])
        .order('fiscal_year', { ascending: false })
        .limit(1500),
    ]);

    if (companiesRes.error) {
      return {
        databaseConnected: false,
        databaseNotice: `Database query error: ${companiesRes.error.message}`,
        companies: [],
      };
    }

    const snapMap = new Map((snapshotsRes.data ?? []).map((s) => [s.company_id, s]));
    const stmtMap = new Map<string, { debt: number | null; equity: number | null }>();
    for (const s of stmtsRes.data ?? []) {
      if (!stmtMap.has(s.company_id)) {
        stmtMap.set(s.company_id, {
          debt: parseNumeric(s.total_debt_cr),
          equity: parseNumeric(s.shareholders_equity_cr),
        });
      }
    }

    const companies: PortfolioCompanyOption[] = (companiesRes.data ?? []).map((c) => {
      const snap = snapMap.get(c.id) ?? null;
      const lastPrice = parseNumeric(snap?.last_price_inr);
      const effectiveTier = resolveEffectivePriceTier(
        snap?.price_data_tier,
        lastPrice,
        snap?.market_data_updated_at,
      );
      const bs = stmtMap.get(c.id);
      const de = bs ? computeDebtToEquity(bs.debt, bs.equity) : null;
      return {
        id: c.id,
        isin: c.isin,
        nseSymbol: c.nse_symbol,
        bseScripCode: c.bse_scrip_code,
        primaryExchange: c.primary_exchange as ExchangeCode,
        companyName: c.company_name,
        sector: c.sector,
        industry: c.industry,
        lastPriceInr: effectiveTier === 'UNAVAILABLE' ? null : lastPrice,
        priceDataTier: effectiveTier,
        marketDataSource: snap?.market_data_source ?? null,
        marketDataUpdatedAt: snap?.market_data_updated_at ?? null,
        debtToEquity: de,
        isDemo: false,
      };
    });

    const notice =
      snapshotsRes.error
        ? `Market snapshots unavailable (${snapshotsRes.error.message}); holdings will appear unpriced until price feeds are ingested.`
        : principal.provider !== 'supabase'
          ? 'Connected in private passphrase session; portfolios remain isolated to your active session (Supabase Auth required for persistent cloud ledger).'
          : null;

    return {
      databaseConnected: true,
      databaseNotice: notice,
      companies,
    };
  });
}

async function loadPortfoliosAndTransactions(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
  companiesById: ReadonlyMap<string, PortfolioCompanyOption>,
): Promise<{
  storageMode: PortfolioWorkspaceResponse['storageMode'];
  portfolios: PortfolioRecord[];
  transactions: PortfolioTransactionRecord[];
}> {
  if (canPersistToSupabase(principal, mode)) {
    return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const [portfoliosRes, txRes] = await Promise.all([
        client
          .from('portfolios')
          .select('*')
          .eq('user_id', user.id)
          .order('is_default', { ascending: false })
          .order('created_at', { ascending: true }),
        client
          .from('portfolio_transactions')
          .select('*')
          .eq('user_id', user.id)
          .order('transaction_date', { ascending: true })
          .order('created_at', { ascending: true }),
      ]);

      if (portfoliosRes.error) {
        throw new Error(`Failed to read portfolios: ${portfoliosRes.error.message}`);
      }
      if (txRes.error) {
        throw new Error(`Failed to read portfolio transactions: ${txRes.error.message}`);
      }

      const portfolios: PortfolioRecord[] = (portfoliosRes.data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description ?? null,
        benchmarkSymbol: p.benchmark_symbol ?? 'NIFTY 50',
        isDefault: Boolean(p.is_default),
        storageMode: 'supabase',
        createdAt: p.created_at,
        updatedAt: p.updated_at,
        isDemo: false,
      }));

      const portfolioNameMap = new Map(portfolios.map((p) => [p.id, p.name]));

      const transactions: PortfolioTransactionRecord[] = (txRes.data ?? []).map((t) => {
        const comp = companiesById.get(t.company_id);
        const qty = parseNumeric(t.quantity);
        const price = parseNumeric(t.price_inr);
        const brokerage = parseNumeric(t.brokerage_inr) ?? 0;
        const charges = parseNumeric(t.taxes_and_charges_inr) ?? 0;
        const gross = parseNumeric(t.gross_amount_inr);
        const txType = t.transaction_type as PortfolioTransactionType;
        return {
          id: t.id,
          portfolioId: t.portfolio_id,
          portfolioName: portfolioNameMap.get(t.portfolio_id) ?? 'Portfolio',
          companyId: t.company_id,
          companyName: comp?.companyName ?? 'Listed Company',
          tickerLabel: comp?.nseSymbol ?? comp?.bseScripCode ?? t.company_id,
          exchange: t.exchange as ExchangeCode,
          transactionType: txType,
          transactionDate: t.transaction_date,
          quantity: qty,
          priceInr: price,
          brokerageInr: brokerage,
          taxesAndChargesInr: charges,
          grossAmountInr: gross,
          netCashFlowInr: computeNetCashFlowInr({
            transactionType: txType,
            quantity: qty,
            priceInr: price,
            brokerageInr: brokerage,
            taxesAndChargesInr: charges,
            grossAmountInr: gross,
          }),
          splitRatioNumerator: parseNumeric(t.split_ratio_numerator),
          splitRatioDenominator: parseNumeric(t.split_ratio_denominator),
          notes: t.notes ?? null,
          createdAt: t.created_at,
          isDemo: false,
        };
      });

      return { storageMode: 'supabase', portfolios, transactions };
    });
  }

  if (mode === 'demo') {
    ensureDemoInitialized(principal.id);
    const key = storeKey(principal.id, 'demo');
    return {
      storageMode: 'demo-session',
      portfolios: [...(workspacePortfolios.get(key) ?? [])],
      transactions: [...(workspaceTransactions.get(key) ?? [])],
    };
  }

  const key = storeKey(principal.id, 'live');
  return {
    storageMode: 'workspace-session',
    portfolios: [...(workspacePortfolios.get(key) ?? [])],
    transactions: [...(workspaceTransactions.get(key) ?? [])],
  };
}

async function resolveScoresForHeldCompanies(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
  companyIds: ReadonlyArray<string>,
): Promise<Map<string, HoldingScoreSnapshot>> {
  const uniqueIds = Array.from(new Set(companyIds)).slice(0, 40);
  const scoreMap = new Map<string, HoldingScoreSnapshot>();
  if (uniqueIds.length === 0) {
    return scoreMap;
  }

  // Prefer saved scores from Supabase in live mode when available
  if (canPersistToSupabase(principal, mode)) {
    try {
      const savedRows = await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
        const res = await client
          .from('investment_scores')
          .select('company_id, composite_score, rubric_notes, scored_at')
          .eq('user_id', user.id)
          .in('company_id', uniqueIds)
          .order('scored_at', { ascending: false });
        return res.data ?? [];
      });

      for (const row of savedRows) {
        if (scoreMap.has(row.company_id)) continue;
        const notes =
          row.rubric_notes && typeof row.rubric_notes === 'object'
            ? (row.rubric_notes as Record<string, unknown>)
            : {};
        const scoreVal = parseNumeric(row.composite_score);
        const rating =
          notes.rating === 'Strong' ||
          notes.rating === 'Good' ||
          notes.rating === 'Average' ||
          notes.rating === 'Weak' ||
          notes.rating === 'Avoid'
            ? notes.rating
            : scoreVal !== null
              ? scoreVal >= 80
                ? 'Strong'
                : scoreVal >= 65
                  ? 'Good'
                  : scoreVal >= 50
                    ? 'Average'
                    : scoreVal >= 35
                      ? 'Weak'
                      : 'Avoid'
              : 'Unavailable';
        scoreMap.set(row.company_id, {
          compositeScore: scoreVal,
          rating,
          source: 'saved-score',
          scoredAt: row.scored_at,
          dataCoveragePct: parseNumeric(notes.overallDataCoveragePct),
        });
      }
    } catch {
      // Non-fatal; fallback to deterministic scoring computation below
    }
  }

  const remaining = uniqueIds.filter((id) => !scoreMap.has(id));
  await Promise.all(
    remaining.map(async (companyId) => {
      try {
        const ws = await getCompanyInvestmentScoringWorkspace(
          principal,
          mode,
          companyId,
          'CONSOLIDATED',
        );
        scoreMap.set(companyId, {
          compositeScore: ws.evaluation.compositeScore,
          rating: ws.evaluation.rating,
          source: 'deterministic-live',
          scoredAt: ws.evaluation.evaluatedAt,
          dataCoveragePct: ws.evaluation.overallDataCoveragePct,
        });
      } catch {
        scoreMap.set(companyId, {
          compositeScore: null,
          rating: 'Unavailable',
          source: 'unavailable',
          scoredAt: null,
          dataCoveragePct: null,
        });
      }
    }),
  );

  return scoreMap;
}

/**
 * Keeps 0001 portfolio_holdings in sync with computed ledger positions for Supabase users
 * so 01 Dashboard remains automatically up-to-date.
 */
async function syncSupabasePortfolioHoldings(
  principal: AuthenticatedPrincipal,
  portfolio: PortfolioRecord,
  companiesById: ReadonlyMap<string, PortfolioCompanyOption>,
): Promise<void> {
  if (!canPersistToSupabase(principal, 'live')) return;

  await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
    const txRes = await client
      .from('portfolio_transactions')
      .select('*')
      .eq('user_id', user.id)
      .eq('portfolio_id', portfolio.id)
      .order('transaction_date', { ascending: true })
      .order('created_at', { ascending: true });

    if (txRes.error) return;

    const txs: PortfolioTransactionRecord[] = (txRes.data ?? []).map((t) => {
      const comp = companiesById.get(t.company_id);
      const qty = parseNumeric(t.quantity);
      const price = parseNumeric(t.price_inr);
      const brokerage = parseNumeric(t.brokerage_inr) ?? 0;
      const charges = parseNumeric(t.taxes_and_charges_inr) ?? 0;
      const gross = parseNumeric(t.gross_amount_inr);
      const txType = t.transaction_type as PortfolioTransactionType;
      return {
        id: t.id,
        portfolioId: t.portfolio_id,
        portfolioName: portfolio.name,
        companyId: t.company_id,
        companyName: comp?.companyName ?? 'Listed Company',
        tickerLabel: comp?.nseSymbol ?? comp?.bseScripCode ?? t.company_id,
        exchange: t.exchange as ExchangeCode,
        transactionType: txType,
        transactionDate: t.transaction_date,
        quantity: qty,
        priceInr: price,
        brokerageInr: brokerage,
        taxesAndChargesInr: charges,
        grossAmountInr: gross,
        netCashFlowInr: computeNetCashFlowInr({
          transactionType: txType,
          quantity: qty,
          priceInr: price,
          brokerageInr: brokerage,
          taxesAndChargesInr: charges,
          grossAmountInr: gross,
        }),
        splitRatioNumerator: parseNumeric(t.split_ratio_numerator),
        splitRatioDenominator: parseNumeric(t.split_ratio_denominator),
        notes: t.notes ?? null,
        createdAt: t.created_at,
        isDemo: false,
      };
    });

    const summary = computePortfolioAnalytics({
      mode: 'live',
      portfolioScopeId: portfolio.id,
      portfolioScopeLabel: portfolio.name,
      transactions: txs,
      companiesById,
      scoresByCompanyId: new Map(),
    });

    await client
      .from('portfolio_holdings')
      .delete()
      .eq('user_id', user.id)
      .eq('account_label', portfolio.name);

    if (summary.holdings.length > 0) {
      await client.from('portfolio_holdings').upsert(
        summary.holdings.map((h) => ({
          user_id: user.id,
          company_id: h.companyId,
          account_label: portfolio.name,
          quantity: h.quantity,
          average_cost_inr: h.averageCostInr,
          target_allocation_pct: null,
          first_acquired_on: h.firstAcquiredOn,
          notes: 'Synced from portfolio transaction ledger',
        })),
        { onConflict: 'user_id,company_id,account_label' },
      );
    }
  });
}

export async function getPortfolioWorkspace(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawPortfolioId?: unknown,
): Promise<PortfolioWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const catalog = await loadCompaniesCatalog(principal, mode);
  const companiesById = new Map(catalog.companies.map((c) => [c.id, c]));
  const { storageMode, portfolios, transactions } = await loadPortfoliosAndTransactions(
    principal,
    mode,
    companiesById,
  );

  let selectedPortfolioId = 'ALL';
  if (typeof rawPortfolioId === 'string' && rawPortfolioId.trim() && rawPortfolioId !== 'ALL') {
    const found = portfolios.find((p) => p.id === rawPortfolioId.trim());
    if (found) {
      selectedPortfolioId = found.id;
    }
  }

  const scopedTransactions =
    selectedPortfolioId === 'ALL'
      ? transactions
      : transactions.filter((t) => t.portfolioId === selectedPortfolioId);

  const selectedPortfolio = portfolios.find((p) => p.id === selectedPortfolioId) ?? null;
  const scopeLabel = selectedPortfolio
    ? selectedPortfolio.name
    : portfolios.length > 0
      ? 'Consolidated All Portfolios'
      : 'Personal Portfolios';

  const scoresByCompanyId = await resolveScoresForHeldCompanies(
    principal,
    mode,
    scopedTransactions.map((t) => t.companyId),
  );

  const asOfDate = mode === 'demo' ? '2026-11-26' : new Date().toISOString().slice(0, 10);
  const analytics = computePortfolioAnalytics({
    mode,
    portfolioScopeId: selectedPortfolioId,
    portfolioScopeLabel: scopeLabel,
    transactions: scopedTransactions,
    companiesById,
    scoresByCompanyId,
    asOfDate,
  });

  return {
    mode,
    databaseConnected: catalog.databaseConnected,
    databaseNotice: catalog.databaseNotice,
    storageMode,
    selectedPortfolioId,
    portfolios,
    companies: catalog.companies,
    transactions: [...scopedTransactions].sort((a, b) =>
      b.transactionDate.localeCompare(a.transactionDate) ||
      b.createdAt.localeCompare(a.createdAt),
    ),
    analytics,
    fetchedAt: new Date().toISOString(),
  };
}

export async function createPortfolio(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawBody: unknown,
): Promise<{ portfolio: PortfolioRecord; workspace: PortfolioWorkspaceResponse }> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const validation = validatePortfolioPayload(rawBody);
  if (!validation.valid) {
    throw new PortfolioValidationError(validation.errors);
  }
  const { name, description, isDefault } = validation.payload;

  let created: PortfolioRecord;

  if (canPersistToSupabase(principal, mode)) {
    created = await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      if (isDefault) {
        await client
          .from('portfolios')
          .update({ is_default: false })
          .eq('user_id', user.id);
      }

      const res = await client
        .from('portfolios')
        .insert({
          user_id: user.id,
          name,
          description: description ?? null,
          benchmark_symbol: 'NIFTY 50',
          is_default: isDefault ?? false,
        })
        .select('*')
        .single();

      if (res.error || !res.data) {
        if (res.error?.code === '23505') {
          throw new PortfolioValidationError([`A portfolio named "${name}" already exists.`]);
        }
        throw new Error(`Failed to create portfolio: ${res.error?.message ?? 'Unknown error'}`);
      }

      return {
        id: res.data.id,
        name: res.data.name,
        description: res.data.description ?? null,
        benchmarkSymbol: res.data.benchmark_symbol ?? 'NIFTY 50',
        isDefault: Boolean(res.data.is_default),
        storageMode: 'supabase',
        createdAt: res.data.created_at,
        updatedAt: res.data.updated_at,
        isDemo: false,
      };
    });
  } else {
    if (mode === 'demo') ensureDemoInitialized(principal.id);
    const key = storeKey(principal.id, mode);
    const list = workspacePortfolios.get(key) ?? [];
    if (list.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      throw new PortfolioValidationError([`A portfolio named "${name}" already exists.`]);
    }
    const nowIso = new Date().toISOString();
    const updatedList = isDefault ? list.map((p) => ({ ...p, isDefault: false })) : [...list];
    created = {
      id: `${mode === 'demo' ? 'demo-portfolio' : 'ws-portfolio'}-${crypto.randomUUID().slice(0, 8)}`,
      name,
      description: description ?? null,
      benchmarkSymbol: 'NIFTY 50',
      isDefault: isDefault ?? updatedList.length === 0,
      storageMode: mode === 'demo' ? 'demo-session' : 'workspace-session',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemo: mode === 'demo',
    };
    workspacePortfolios.set(key, [...updatedList, created]);
  }

  const workspace = await getPortfolioWorkspace(principal, mode, created.id);
  return { portfolio: created, workspace };
}

export async function updatePortfolio(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawPortfolioId: unknown,
  rawBody: unknown,
): Promise<{ portfolio: PortfolioRecord; workspace: PortfolioWorkspaceResponse }> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const portfolioId = typeof rawPortfolioId === 'string' ? rawPortfolioId.trim() : '';
  if (!portfolioId) {
    throw new PortfolioValidationError(['Portfolio identifier is required.']);
  }
  const validation = validatePortfolioPayload(rawBody);
  if (!validation.valid) {
    throw new PortfolioValidationError(validation.errors);
  }
  const { name, description, isDefault } = validation.payload;

  let updated: PortfolioRecord;
  if (canPersistToSupabase(principal, mode)) {
    updated = await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const existingRes = await client
        .from('portfolios')
        .select('*')
        .eq('id', portfolioId)
        .eq('user_id', user.id)
        .single();
      if (existingRes.error || !existingRes.data) {
        throw new PortfolioNotFoundError('Portfolio not found.');
      }

      if (isDefault) {
        await client.from('portfolios').update({ is_default: false }).eq('user_id', user.id);
      }

      const updRes = await client
        .from('portfolios')
        .update({
          name,
          description,
          is_default: isDefault ?? existingRes.data.is_default,
        })
        .eq('id', portfolioId)
        .eq('user_id', user.id)
        .select('*')
        .single();

      if (updRes.error || !updRes.data) {
        if (updRes.error?.code === '23505') {
          throw new PortfolioValidationError([`A portfolio named "${name}" already exists.`]);
        }
        throw new Error(`Failed to update portfolio: ${updRes.error?.message ?? 'Unknown error'}`);
      }

      if (existingRes.data.name !== updRes.data.name) {
        await client
          .from('portfolio_holdings')
          .update({ account_label: updRes.data.name })
          .eq('user_id', user.id)
          .eq('account_label', existingRes.data.name);
      }

      return {
        id: updRes.data.id,
        name: updRes.data.name,
        description: updRes.data.description ?? null,
        benchmarkSymbol: updRes.data.benchmark_symbol ?? 'NIFTY 50',
        isDefault: Boolean(updRes.data.is_default),
        storageMode: 'supabase',
        createdAt: updRes.data.created_at,
        updatedAt: updRes.data.updated_at,
        isDemo: false,
      };
    });
  } else {
    if (mode === 'demo') ensureDemoInitialized(principal.id);
    const key = storeKey(principal.id, mode);
    const list = workspacePortfolios.get(key) ?? [];
    const target = list.find((p) => p.id === portfolioId);
    if (!target) {
      throw new PortfolioNotFoundError('Portfolio not found.');
    }
    if (list.some((p) => p.id !== portfolioId && p.name.toLowerCase() === name.toLowerCase())) {
      throw new PortfolioValidationError([`A portfolio named "${name}" already exists.`]);
    }
    const nowIso = new Date().toISOString();
    updated = {
      ...target,
      name,
      description: description ?? null,
      isDefault: isDefault ?? target.isDefault,
      updatedAt: nowIso,
    };
    workspacePortfolios.set(
      key,
      list.map((p) =>
        p.id === portfolioId ? updated : isDefault ? { ...p, isDefault: false } : p,
      ),
    );
    const txs = workspaceTransactions.get(key) ?? [];
    workspaceTransactions.set(
      key,
      txs.map((t) => (t.portfolioId === portfolioId ? { ...t, portfolioName: name } : t)),
    );
  }

  const workspace = await getPortfolioWorkspace(principal, mode, updated.id);
  return { portfolio: updated, workspace };
}

export async function deletePortfolio(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawPortfolioId: unknown,
): Promise<{ deletedId: string; workspace: PortfolioWorkspaceResponse }> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const portfolioId = typeof rawPortfolioId === 'string' ? rawPortfolioId.trim() : '';
  if (!portfolioId) {
    throw new PortfolioValidationError(['Portfolio identifier is required.']);
  }

  if (canPersistToSupabase(principal, mode)) {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const existing = await client
        .from('portfolios')
        .select('id, name')
        .eq('id', portfolioId)
        .eq('user_id', user.id)
        .single();
      if (existing.error || !existing.data) {
        throw new PortfolioNotFoundError('Portfolio not found.');
      }
      const del = await client
        .from('portfolios')
        .delete()
        .eq('id', portfolioId)
        .eq('user_id', user.id);
      if (del.error) {
        throw new Error(`Failed to delete portfolio: ${del.error.message}`);
      }
      await client
        .from('portfolio_holdings')
        .delete()
        .eq('user_id', user.id)
        .eq('account_label', existing.data.name);
    });
  } else {
    if (mode === 'demo') ensureDemoInitialized(principal.id);
    const key = storeKey(principal.id, mode);
    const list = workspacePortfolios.get(key) ?? [];
    if (!list.some((p) => p.id === portfolioId)) {
      throw new PortfolioNotFoundError('Portfolio not found.');
    }
    workspacePortfolios.set(
      key,
      list.filter((p) => p.id !== portfolioId),
    );
    workspaceTransactions.set(
      key,
      (workspaceTransactions.get(key) ?? []).filter((t) => t.portfolioId !== portfolioId),
    );
  }

  const workspace = await getPortfolioWorkspace(principal, mode, 'ALL');
  return { deletedId: portfolioId, workspace };
}

export async function addPortfolioTransaction(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawPortfolioId: unknown,
  rawBody: unknown,
): Promise<{ transaction: PortfolioTransactionRecord; workspace: PortfolioWorkspaceResponse }> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const portfolioId = typeof rawPortfolioId === 'string' ? rawPortfolioId.trim() : '';
  if (!portfolioId) {
    throw new PortfolioValidationError(['Target portfolio is required.']);
  }

  const validation = validateTransactionPayload(rawBody);
  if (!validation.valid) {
    throw new PortfolioValidationError(validation.errors);
  }
  const payload = validation.payload;

  const catalog = await loadCompaniesCatalog(principal, mode);
  const companiesById = new Map(catalog.companies.map((c) => [c.id, c]));
  const company = companiesById.get(payload.companyId);
  if (!company) {
    throw new PortfolioValidationError(['Selected company was not found in the NSE/BSE universe.']);
  }

  const { portfolios, transactions } = await loadPortfoliosAndTransactions(
    principal,
    mode,
    companiesById,
  );
  const portfolio = portfolios.find((p) => p.id === portfolioId);
  if (!portfolio) {
    throw new PortfolioNotFoundError('Target portfolio not found.');
  }

  const nowIso = new Date().toISOString();
  const netCashFlowInr = computeNetCashFlowInr({
    transactionType: payload.transactionType,
    quantity: payload.quantity ?? null,
    priceInr: payload.priceInr ?? null,
    brokerageInr: payload.brokerageInr ?? 0,
    taxesAndChargesInr: payload.taxesAndChargesInr ?? 0,
    grossAmountInr: payload.grossAmountInr ?? null,
  });

  const candidateTx: PortfolioTransactionRecord = {
    id: crypto.randomUUID(),
    portfolioId: portfolio.id,
    portfolioName: portfolio.name,
    companyId: company.id,
    companyName: company.companyName,
    tickerLabel: company.nseSymbol ?? company.bseScripCode ?? company.id,
    exchange: payload.exchange,
    transactionType: payload.transactionType,
    transactionDate: payload.transactionDate,
    quantity: payload.quantity ?? null,
    priceInr: payload.priceInr ?? null,
    brokerageInr: payload.brokerageInr ?? 0,
    taxesAndChargesInr: payload.taxesAndChargesInr ?? 0,
    grossAmountInr: payload.grossAmountInr ?? null,
    netCashFlowInr,
    splitRatioNumerator: payload.splitRatioNumerator ?? null,
    splitRatioDenominator: payload.splitRatioDenominator ?? null,
    notes: payload.notes ?? null,
    createdAt: nowIso,
    isDemo: mode === 'demo',
  };

  const companyTxs = transactions.filter(
    (t) => t.portfolioId === portfolio.id && t.companyId === company.id,
  );
  const seqError = validateChronologicalLedgerSequence([...companyTxs, candidateTx]);
  if (seqError) {
    throw new PortfolioValidationError([seqError]);
  }

  let savedTx: PortfolioTransactionRecord = candidateTx;
  if (canPersistToSupabase(principal, mode)) {
    savedTx = await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const insertRes = await client
        .from('portfolio_transactions')
        .insert({
          user_id: user.id,
          portfolio_id: portfolio.id,
          company_id: company.id,
          exchange: payload.exchange,
          transaction_type: payload.transactionType,
          transaction_date: payload.transactionDate,
          quantity: payload.quantity ?? null,
          price_inr: payload.priceInr ?? null,
          brokerage_inr: payload.brokerageInr ?? 0,
          taxes_and_charges_inr: payload.taxesAndChargesInr ?? 0,
          gross_amount_inr: payload.grossAmountInr ?? null,
          split_ratio_numerator: payload.splitRatioNumerator ?? null,
          split_ratio_denominator: payload.splitRatioDenominator ?? null,
          notes: payload.notes ?? null,
        })
        .select('*')
        .single();

      if (insertRes.error || !insertRes.data) {
        throw new Error(
          `Failed to record transaction: ${insertRes.error?.message ?? 'Unknown DB error'}`,
        );
      }

      return {
        ...candidateTx,
        id: insertRes.data.id,
        createdAt: insertRes.data.created_at,
      };
    });
    await syncSupabasePortfolioHoldings(principal, portfolio, companiesById);
  } else {
    const key = storeKey(principal.id, mode);
    const existing = workspaceTransactions.get(key) ?? [];
    workspaceTransactions.set(key, [...existing, candidateTx]);
  }

  const workspace = await getPortfolioWorkspace(principal, mode, portfolio.id);
  return { transaction: savedTx, workspace };
}

export async function deletePortfolioTransaction(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawTransactionId: unknown,
  activePortfolioScopeId?: unknown,
): Promise<{ deletedId: string; workspace: PortfolioWorkspaceResponse }> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const transactionId = typeof rawTransactionId === 'string' ? rawTransactionId.trim() : '';
  if (!transactionId) {
    throw new PortfolioValidationError(['Transaction identifier is required.']);
  }

  const catalog = await loadCompaniesCatalog(principal, mode);
  const companiesById = new Map(catalog.companies.map((c) => [c.id, c]));
  const { portfolios, transactions } = await loadPortfoliosAndTransactions(
    principal,
    mode,
    companiesById,
  );
  const targetTx = transactions.find((t) => t.id === transactionId);
  if (!targetTx) {
    throw new PortfolioNotFoundError('Transaction not found.');
  }

  const remainingSameCompany = transactions.filter(
    (t) =>
      t.id !== transactionId &&
      t.portfolioId === targetTx.portfolioId &&
      t.companyId === targetTx.companyId,
  );
  const seqError = validateChronologicalLedgerSequence(remainingSameCompany);
  if (seqError) {
    throw new PortfolioValidationError([
      `Cannot delete this transaction because remaining history becomes invalid: ${seqError}`,
    ]);
  }

  if (canPersistToSupabase(principal, mode)) {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const delRes = await client
        .from('portfolio_transactions')
        .delete()
        .eq('id', transactionId)
        .eq('user_id', user.id)
        .select('id');
      if (delRes.error) {
        throw new Error(`Failed to delete transaction: ${delRes.error.message}`);
      }
      if (!delRes.data || delRes.data.length === 0) {
        throw new PortfolioNotFoundError('Transaction not found.');
      }
    });
    const p = portfolios.find((item) => item.id === targetTx.portfolioId);
    if (p) {
      await syncSupabasePortfolioHoldings(principal, p, companiesById);
    }
  } else {
    const key = storeKey(principal.id, mode);
    workspaceTransactions.set(
      key,
      (workspaceTransactions.get(key) ?? []).filter((t) => t.id !== transactionId),
    );
  }

  const scope =
    typeof activePortfolioScopeId === 'string' && activePortfolioScopeId.trim()
      ? activePortfolioScopeId.trim()
      : targetTx.portfolioId;
  const workspace = await getPortfolioWorkspace(principal, mode, scope);
  return { deletedId: transactionId, workspace };
}

export async function previewPortfolioCsvImport(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawPortfolioId: unknown,
  rawCsvText: unknown,
): Promise<PortfolioCsvImportPreviewResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const portfolioId = typeof rawPortfolioId === 'string' ? rawPortfolioId.trim() : '';
  if (!portfolioId) {
    throw new PortfolioValidationError(['Select a target portfolio before importing CSV rows.']);
  }
  if (typeof rawCsvText !== 'string' || !rawCsvText.trim()) {
    throw new PortfolioValidationError(['CSV content is required.']);
  }
  if (rawCsvText.length > 250_000) {
    throw new PortfolioValidationError(['CSV payload exceeds 250 KB limit.']);
  }

  const catalog = await loadCompaniesCatalog(principal, mode);
  const companiesById = new Map(catalog.companies.map((c) => [c.id, c]));
  const { portfolios, transactions } = await loadPortfoliosAndTransactions(
    principal,
    mode,
    companiesById,
  );
  if (!portfolios.some((p) => p.id === portfolioId)) {
    throw new PortfolioNotFoundError('Target portfolio not found.');
  }

  const parsed = parsePortfolioCsvImport(rawCsvText, catalog.companies);
  if (parsed.totalRows === 0) {
    throw new PortfolioValidationError([
      'CSV must contain a header row and at least one transaction row.',
    ]);
  }

  // Also check chronological ledger consistency per company as rows would be applied
  const simulatedByCompany = new Map<string, PortfolioTransactionRecord[]>();
  for (const existing of transactions) {
    if (existing.portfolioId === portfolioId) {
      const list = simulatedByCompany.get(existing.companyId) ?? [];
      list.push(existing);
      simulatedByCompany.set(existing.companyId, list);
    }
  }

  for (const row of parsed.rows) {
    if (!row.valid || !row.matchedCompanyId || !row.transactionType || !row.transactionDate) {
      continue;
    }
    const list = simulatedByCompany.get(row.matchedCompanyId) ?? [];
    const simEntry: PortfolioTransactionRecord = {
      id: `sim-${row.rowNumber}`,
      portfolioId,
      portfolioName: '',
      companyId: row.matchedCompanyId,
      companyName: row.matchedCompanyName ?? '',
      tickerLabel: row.matchedTicker ?? '',
      exchange: row.exchange ?? 'NSE',
      transactionType: row.transactionType,
      transactionDate: row.transactionDate,
      quantity: row.quantity,
      priceInr: row.priceInr,
      brokerageInr: row.brokerageInr,
      taxesAndChargesInr: row.taxesAndChargesInr,
      grossAmountInr: row.grossAmountInr,
      netCashFlowInr: 0,
      splitRatioNumerator: row.splitRatioNumerator,
      splitRatioDenominator: row.splitRatioDenominator,
      notes: row.notes,
      createdAt: `${row.transactionDate}T12:00:${String(row.rowNumber % 60).padStart(2, '0')}Z`,
      isDemo: mode === 'demo',
    };
    const err = validateChronologicalLedgerSequence([...list, simEntry]);
    if (err) {
      row.valid = false;
      row.errors.push(err);
    } else {
      list.push(simEntry);
      simulatedByCompany.set(row.matchedCompanyId, list);
    }
  }

  const validRowsCount = parsed.rows.filter((r) => r.valid).length;
  return {
    totalRows: parsed.rows.length,
    validRowsCount,
    invalidRowsCount: parsed.rows.length - validRowsCount,
    rows: parsed.rows,
  };
}

export async function commitPortfolioCsvImport(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawPortfolioId: unknown,
  rawCsvText: unknown,
): Promise<{
  insertedCount: number;
  skippedInvalidCount: number;
  workspace: PortfolioWorkspaceResponse;
}> {
  const preview = await previewPortfolioCsvImport(principal, mode, rawPortfolioId, rawCsvText);
  const validRows = preview.rows.filter((r) => r.valid && r.matchedCompanyId && r.transactionType && r.transactionDate);
  if (validRows.length === 0) {
    throw new PortfolioValidationError(['No valid rows found in CSV import.']);
  }

  // Sort chronologically so BUYs execute before SELLs/SPLITs during insertion
  const ordered = [...validRows].sort((a, b) =>
    (a.transactionDate ?? '').localeCompare(b.transactionDate ?? ''),
  );

  for (const row of ordered) {
    await addPortfolioTransaction(principal, mode, rawPortfolioId, {
      companyId: row.matchedCompanyId,
      exchange: row.exchange ?? 'NSE',
      transactionType: row.transactionType,
      transactionDate: row.transactionDate,
      quantity: row.quantity,
      priceInr: row.priceInr,
      brokerageInr: row.brokerageInr,
      taxesAndChargesInr: row.taxesAndChargesInr,
      grossAmountInr: row.grossAmountInr,
      splitRatioNumerator: row.splitRatioNumerator,
      splitRatioDenominator: row.splitRatioDenominator,
      notes: row.notes,
    });
  }

  const workspace = await getPortfolioWorkspace(principal, mode, rawPortfolioId);
  return {
    insertedCount: ordered.length,
    skippedInvalidCount: preview.invalidRowsCount,
    workspace,
  };
}

export async function exportPortfolioCsv(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawPortfolioId: unknown,
  rawExportType: unknown,
): Promise<{ csv: string; filename: string }> {
  const exportType = rawExportType === 'transactions' ? 'transactions' : 'holdings';
  const ws = await getPortfolioWorkspace(principal, mode, rawPortfolioId);

  const csv =
    exportType === 'transactions'
      ? formatPortfolioTransactionsCsv(ws.transactions, mode)
      : formatPortfolioHoldingsCsv(ws.analytics, mode);

  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `investor360-portfolio-${exportType}-${mode}-${dateTag}.csv`;
  return { csv, filename };
}
