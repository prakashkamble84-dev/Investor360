import crypto from 'node:crypto';
import type { DashboardDataMode } from '../types/market.ts';
import type {
  FundamentalDataTier,
  SavedScreenRecord,
  ScreenerFilterState,
  ScreenerRunResponse,
  ScreenerStockRow,
} from '../types/screener.ts';
import { resolveEffectivePriceTier } from '../utils/ingestionEngine.ts';
import {
  computeDebtToEquity,
  computeTierBreakdown,
  computeYoYGrowthPct,
  filterScreenerStocks,
  formatScreenerCsv,
  runDemoScreenerQuery,
  sortScreenerStocks,
  validateScreenerQuery,
} from '../utils/screener.ts';
import {
  executeAuthorizedServiceRoleOp,
  isSupabaseAdminConfigured,
  isUuid,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

export class ScreenerValidationError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(errors[0] ?? 'Invalid screener query parameters.');
    this.name = 'ScreenerValidationError';
    this.errors = errors;
  }
}

export class ScreenerNotFoundError extends Error {
  constructor(message = 'Saved screen not found.') {
    super(message);
    this.name = 'ScreenerNotFoundError';
  }
}

// Server-side workspace-scoped fallback store for single-tenant passphrase sessions
const workspaceScreensByPrincipal = new Map<string, SavedScreenRecord[]>();

export function resetWorkspaceScreensForTesting(): void {
  workspaceScreensByPrincipal.clear();
}

function validateSavedScreenPayload(raw: unknown): {
  name: string;
  description: string | null;
  filterCriteria: ScreenerFilterState;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ScreenerValidationError(['Saved screen payload must be a JSON object.']);
  }
  const body = raw as Record<string, unknown>;
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name.length < 2 || name.length > 80) {
    throw new ScreenerValidationError(['Screen name must be between 2 and 80 characters.']);
  }

  let description: string | null = null;
  if (body.description !== undefined && body.description !== null) {
    if (typeof body.description !== 'string') {
      throw new ScreenerValidationError(['Screen description must be text.']);
    }
    const trimmedDesc = body.description.trim();
    if (trimmedDesc.length > 240) {
      throw new ScreenerValidationError(['Screen description cannot exceed 240 characters.']);
    }
    description = trimmedDesc.length > 0 ? trimmedDesc : null;
  }

  const validation = validateScreenerQuery(body.filterCriteria);
  if (!validation.valid) {
    throw new ScreenerValidationError(validation.errors);
  }

  return {
    name,
    description,
    filterCriteria: validation.query,
  };
}

function parseNumeric(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : null;
}

/**
 * Executes a server-validated stock screener query for an authenticated principal.
 * Never fabricates live financial data; returns illustrative DEMO rows only when mode === 'demo'.
 */
export async function runScreener(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawQuery: unknown,
): Promise<ScreenerRunResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const validation = validateScreenerQuery(rawQuery);
  if (!validation.valid) {
    throw new ScreenerValidationError(validation.errors);
  }
  const filters = validation.query;

  if (mode === 'demo') {
    return runDemoScreenerQuery(filters);
  }

  const emptyLiveResponse: ScreenerRunResponse = {
    mode: 'live',
    databaseConnected: false,
    databaseNotice: null,
    totalUniverseCount: 0,
    matchedCount: 0,
    availableSectors: [],
    tierBreakdown: { live: 0, delayed: 0, historical: 0, unavailable: 0 },
    rows: [],
    appliedFilters: filters,
    lastUpdatedAt: null,
    executedAt: new Date().toISOString(),
  };

  if (!isSupabaseAdminConfigured()) {
    return {
      ...emptyLiveResponse,
      databaseNotice:
        'Supabase database credentials are not configured on the server. Connect credentials and run migrations 0001 and 0002 to screen live NSE/BSE records.',
    };
  }

  return executeAuthorizedServiceRoleOp(principal, async (client) => {
    const [companiesRes, statementsRes, snapshotsRes] = await Promise.all([
      client
        .from('companies')
        .select(
          'id, isin, nse_symbol, bse_scrip_code, company_name, sector, industry, primary_exchange, market_cap_category',
        )
        .order('company_name', { ascending: true })
        .limit(500),
      client
        .from('financial_statements')
        .select(
          'company_id, fiscal_year, period_type, accounting_basis, revenue_cr, pat_cr, total_debt_cr, shareholders_equity_cr, roce_pct, roe_pct, source_filing_ref, created_at',
        )
        .in('period_type', ['TTM', 'ANNUAL'])
        .order('fiscal_year', { ascending: false })
        .limit(2000),
      client
        .from('equity_market_snapshots')
        .select(
          'company_id, last_price_inr, market_cap_cr, pe_ratio, pb_ratio, revenue_growth_yoy_pct, profit_growth_yoy_pct, price_data_tier, market_data_source, market_data_updated_at, fundamental_data_source, fundamental_updated_at',
        )
        .limit(500),
    ]);

    if (companiesRes.error) {
      return {
        ...emptyLiveResponse,
        databaseNotice: `Database query returned: ${companiesRes.error.message}`,
      };
    }

    const notices: string[] = [];
    if (statementsRes.error) {
      notices.push(`Financial statements read warning: ${statementsRes.error.message}`);
    }
    if (snapshotsRes.error) {
      notices.push(
        `Market snapshots table unavailable (${snapshotsRes.error.message}); run migration 0002_screener_market_metrics.sql for price/multiple feeds.`,
      );
    }

    const companies = companiesRes.data ?? [];
    const statementsByCompany = new Map<string, NonNullable<typeof statementsRes.data>>();
    for (const stmt of statementsRes.data ?? []) {
      const list = statementsByCompany.get(stmt.company_id) ?? [];
      list.push(stmt);
      statementsByCompany.set(stmt.company_id, list);
    }

    const snapshotByCompany = new Map(
      (snapshotsRes.data ?? []).map((snap) => [snap.company_id, snap]),
    );

    const universe: ScreenerStockRow[] = companies.map((company) => {
      const stmts = statementsByCompany.get(company.id) ?? [];
      const consolidated = stmts.filter((s) => s.accounting_basis === 'CONSOLIDATED');
      const basisSet = consolidated.length > 0 ? consolidated : stmts;
      const ttmStmt = basisSet.find((s) => s.period_type === 'TTM') ?? null;
      const annualStmts = basisSet
        .filter((s) => s.period_type === 'ANNUAL')
        .sort((a, b) => b.fiscal_year.localeCompare(a.fiscal_year));
      const latestStmt = ttmStmt ?? annualStmts[0] ?? null;
      const priorAnnual =
        annualStmts.length >= 2
          ? ttmStmt
            ? annualStmts[0]
            : annualStmts[1]
          : null;
      const currentForGrowth = ttmStmt ?? annualStmts[0] ?? null;

      const snapshot = snapshotByCompany.get(company.id) ?? null;

      const roePct = parseNumeric(latestStmt?.roe_pct);
      const rocePct = parseNumeric(latestStmt?.roce_pct);
      const debtToEquity = computeDebtToEquity(
        parseNumeric(latestStmt?.total_debt_cr),
        parseNumeric(latestStmt?.shareholders_equity_cr),
      );

      const snapshotRevGrowth = parseNumeric(snapshot?.revenue_growth_yoy_pct);
      const snapshotPatGrowth = parseNumeric(snapshot?.profit_growth_yoy_pct);

      const revenueGrowthPct =
        snapshotRevGrowth ??
        computeYoYGrowthPct(
          parseNumeric(currentForGrowth?.revenue_cr),
          parseNumeric(priorAnnual?.revenue_cr),
        );

      const profitGrowthPct =
        snapshotPatGrowth ??
        computeYoYGrowthPct(
          parseNumeric(currentForGrowth?.pat_cr),
          parseNumeric(priorAnnual?.pat_cr),
        );

      let fundamentalDataTier: FundamentalDataTier = 'UNAVAILABLE';
      if (latestStmt) {
        fundamentalDataTier = latestStmt.period_type === 'TTM' ? 'TTM' : 'HISTORICAL';
      }

      const rawPrice = parseNumeric(snapshot?.last_price_inr);
      const effectivePriceTier = resolveEffectivePriceTier(
        snapshot?.price_data_tier,
        rawPrice,
        snapshot?.market_data_updated_at,
      );

      return {
        id: company.id,
        isin: company.isin,
        nseSymbol: company.nse_symbol,
        bseScripCode: company.bse_scrip_code,
        primaryExchange: company.primary_exchange,
        companyName: company.company_name,
        sector: company.sector,
        industry: company.industry,
        marketCapCategory: company.market_cap_category,
        lastPriceInr: effectivePriceTier === 'UNAVAILABLE' ? null : rawPrice,
        marketCapCr: parseNumeric(snapshot?.market_cap_cr),
        peRatio: parseNumeric(snapshot?.pe_ratio),
        pbRatio: parseNumeric(snapshot?.pb_ratio),
        roePct,
        rocePct,
        debtToEquity,
        revenueGrowthPct,
        profitGrowthPct,
        priceDataTier: effectivePriceTier,
        marketDataSource: snapshot?.market_data_source ?? null,
        marketDataUpdatedAt: snapshot?.market_data_updated_at ?? null,
        fundamentalDataTier,
        fiscalYear: latestStmt?.fiscal_year ?? null,
        accountingBasis: latestStmt?.accounting_basis ?? null,
        fundamentalSource:
          snapshot?.fundamental_data_source ?? latestStmt?.source_filing_ref ?? null,
        fundamentalUpdatedAt:
          snapshot?.fundamental_updated_at ?? latestStmt?.created_at ?? null,
        isDemo: false,
      };
    });

    const availableSectors = Array.from(new Set(universe.map((r) => r.sector))).sort();
    const filtered = filterScreenerStocks(universe, filters);
    const sorted = sortScreenerStocks(filtered, filters.sortBy, filters.sortDir);
    const tierBreakdown = computeTierBreakdown(sorted);

    const lastUpdatedAt =
      sorted
        .map((r) => r.marketDataUpdatedAt ?? r.fundamentalUpdatedAt)
        .filter((v): v is string => Boolean(v))
        .sort()
        .at(-1) ?? null;

    return {
      mode: 'live',
      databaseConnected: true,
      databaseNotice: notices.length > 0 ? notices.join(' ') : null,
      totalUniverseCount: universe.length,
      matchedCount: sorted.length,
      availableSectors,
      tierBreakdown,
      rows: sorted,
      appliedFilters: filters,
      lastUpdatedAt,
      executedAt: new Date().toISOString(),
    };
  });
}

export async function exportScreenerCsv(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawQuery: unknown,
): Promise<{ csv: string; filename: string; count: number }> {
  const result = await runScreener(principal, mode, rawQuery);
  const csv = formatScreenerCsv(result.rows);
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = `investor360-screener-${result.mode}-${datePart}.csv`;
  return { csv, filename, count: result.matchedCount };
}

function canPersistScreensToSupabase(principal: AuthenticatedPrincipal): boolean {
  return isSupabaseAdminConfigured() && principal.provider === 'supabase' && isUuid(principal.id);
}

export async function listSavedScreens(
  principal: AuthenticatedPrincipal | null | undefined,
): Promise<SavedScreenRecord[]> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  if (canPersistScreensToSupabase(principal)) {
    return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { data, error } = await client
        .from('screener_queries')
        .select('id, name, description, exchange_scope, filter_criteria, created_at, updated_at')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });

      if (error) {
        throw new Error(`Unable to fetch saved screens: ${error.message}`);
      }

      return (data ?? []).map((row) => {
        const parsed = validateScreenerQuery(row.filter_criteria);
        return {
          id: row.id,
          name: row.name,
          description: row.description,
          exchangeScope: row.exchange_scope,
          filterCriteria: parsed.valid
            ? parsed.query
            : validateScreenerQuery({ exchangeScope: row.exchange_scope }).valid
              ? (validateScreenerQuery({ exchangeScope: row.exchange_scope }) as {
                  valid: true;
                  query: ScreenerFilterState;
                }).query
              : ({} as ScreenerFilterState),
          storageMode: 'supabase' as const,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        };
      });
    });
  }

  return [...(workspaceScreensByPrincipal.get(principal.id) ?? [])].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
}

export async function createSavedScreen(
  principal: AuthenticatedPrincipal | null | undefined,
  rawPayload: unknown,
): Promise<SavedScreenRecord> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const parsed = validateSavedScreenPayload(rawPayload);

  if (canPersistScreensToSupabase(principal)) {
    return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { data, error } = await client
        .from('screener_queries')
        .insert({
          user_id: user.id,
          name: parsed.name,
          description: parsed.description,
          exchange_scope: parsed.filterCriteria.exchangeScope,
          filter_criteria: parsed.filterCriteria as unknown as Record<string, unknown>,
        })
        .select('id, name, description, exchange_scope, filter_criteria, created_at, updated_at')
        .single();

      if (error || !data) {
        throw new Error(error?.message ?? 'Unable to save screener query.');
      }

      return {
        id: data.id,
        name: data.name,
        description: data.description,
        exchangeScope: data.exchange_scope,
        filterCriteria: parsed.filterCriteria,
        storageMode: 'supabase',
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    });
  }

  const now = new Date().toISOString();
  const record: SavedScreenRecord = {
    id: crypto.randomUUID(),
    name: parsed.name,
    description: parsed.description,
    exchangeScope: parsed.filterCriteria.exchangeScope,
    filterCriteria: parsed.filterCriteria,
    storageMode: 'workspace-session',
    createdAt: now,
    updatedAt: now,
  };

  const existing = workspaceScreensByPrincipal.get(principal.id) ?? [];
  workspaceScreensByPrincipal.set(principal.id, [record, ...existing]);
  return record;
}

export async function updateSavedScreen(
  principal: AuthenticatedPrincipal | null | undefined,
  screenId: string,
  rawPayload: unknown,
): Promise<SavedScreenRecord> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (!isUuid(screenId)) {
    throw new ScreenerValidationError(['Invalid screen identifier.']);
  }

  const parsed = validateSavedScreenPayload(rawPayload);

  if (canPersistScreensToSupabase(principal)) {
    return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { data, error } = await client
        .from('screener_queries')
        .update({
          name: parsed.name,
          description: parsed.description,
          exchange_scope: parsed.filterCriteria.exchangeScope,
          filter_criteria: parsed.filterCriteria as unknown as Record<string, unknown>,
          updated_at: new Date().toISOString(),
        })
        .eq('id', screenId)
        .eq('user_id', user.id)
        .select('id, name, description, exchange_scope, filter_criteria, created_at, updated_at')
        .maybeSingle();

      if (error) {
        throw new Error(error.message);
      }
      if (!data) {
        throw new ScreenerNotFoundError();
      }

      return {
        id: data.id,
        name: data.name,
        description: data.description,
        exchangeScope: data.exchange_scope,
        filterCriteria: parsed.filterCriteria,
        storageMode: 'supabase',
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    });
  }

  const existing = workspaceScreensByPrincipal.get(principal.id) ?? [];
  const index = existing.findIndex((s) => s.id === screenId);
  if (index === -1) {
    throw new ScreenerNotFoundError();
  }

  const updated: SavedScreenRecord = {
    ...existing[index],
    name: parsed.name,
    description: parsed.description,
    exchangeScope: parsed.filterCriteria.exchangeScope,
    filterCriteria: parsed.filterCriteria,
    updatedAt: new Date().toISOString(),
  };

  const next = [...existing];
  next[index] = updated;
  workspaceScreensByPrincipal.set(principal.id, next);
  return updated;
}

export async function deleteSavedScreen(
  principal: AuthenticatedPrincipal | null | undefined,
  screenId: string,
): Promise<{ deleted: true; id: string }> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (!isUuid(screenId)) {
    throw new ScreenerValidationError(['Invalid screen identifier.']);
  }

  if (canPersistScreensToSupabase(principal)) {
    return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { data, error } = await client
        .from('screener_queries')
        .delete()
        .eq('id', screenId)
        .eq('user_id', user.id)
        .select('id')
        .maybeSingle();

      if (error) {
        throw new Error(error.message);
      }
      if (!data) {
        throw new ScreenerNotFoundError();
      }
      return { deleted: true, id: data.id };
    });
  }

  const existing = workspaceScreensByPrincipal.get(principal.id) ?? [];
  const filtered = existing.filter((s) => s.id !== screenId);
  if (filtered.length === existing.length) {
    throw new ScreenerNotFoundError();
  }
  workspaceScreensByPrincipal.set(principal.id, filtered);
  return { deleted: true, id: screenId };
}
