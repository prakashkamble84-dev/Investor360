import type { AccountingBasis, DashboardDataMode } from '../types/market.ts';
import type {
  CompanyFinancialAnalysisResponse,
  FinancialCompaniesListResponse,
  FinancialCompanySummary,
  RawFinancialStatementInput,
  SectorPeerRow,
  ShareholdingQuarterRecord,
} from '../types/financialAnalysis.ts';
import {
  getDemoCompanyFinancialAnalysis,
  getDemoFinancialCompanies,
} from '../utils/demoFinancialAnalysis.ts';
import {
  buildStructuredStatements,
  computeCfoToPatRatio,
  computeFinancialDiagnostics,
  computeMarginPct,
  computeMultiYearSummaryMetrics,
} from '../utils/financialAnalysis.ts';
import { resolveEffectivePriceTier } from '../utils/ingestionEngine.ts';
import { computeDebtToEquity } from '../utils/screener.ts';
import {
  executeAuthorizedServiceRoleOp,
  isSupabaseAdminConfigured,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

export class FinancialAnalysisValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FinancialAnalysisValidationError';
  }
}

export class FinancialAnalysisNotFoundError extends Error {
  constructor(message = 'Company record not found.') {
    super(message);
    this.name = 'FinancialAnalysisNotFoundError';
  }
}

function parseNumeric(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : null;
}

export function validateAccountingBasis(raw: unknown): AccountingBasis {
  if (raw === undefined || raw === null || raw === '') {
    return 'CONSOLIDATED';
  }
  if (raw === 'CONSOLIDATED' || raw === 'STANDALONE') {
    return raw;
  }
  throw new FinancialAnalysisValidationError(
    'Accounting basis must be either CONSOLIDATED or STANDALONE.',
  );
}

export function validateCompanyId(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new FinancialAnalysisValidationError('Company identifier is required.');
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    throw new FinancialAnalysisValidationError('Invalid company identifier format.');
  }
  return trimmed;
}

export async function listFinancialCompanies(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<FinancialCompaniesListResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  if (mode === 'demo') {
    return getDemoFinancialCompanies();
  }

  if (!isSupabaseAdminConfigured()) {
    return {
      mode: 'live',
      databaseConnected: false,
      databaseNotice:
        'Supabase database credentials are not configured on the server. Connect credentials and run migrations 0001, 0002, and 0003 to inspect live NSE/BSE statements.',
      companies: [],
      fetchedAt: new Date().toISOString(),
    };
  }

  return executeAuthorizedServiceRoleOp(principal, async (client) => {
    const [companiesRes, statementsRes, snapshotsRes] = await Promise.all([
      client
        .from('companies')
        .select(
          'id, isin, nse_symbol, bse_scrip_code, company_name, sector, industry, primary_exchange, market_cap_category, fiscal_year_end_month',
        )
        .order('company_name', { ascending: true })
        .limit(500),
      client
        .from('financial_statements')
        .select('company_id, period_type, accounting_basis')
        .limit(5000),
      client
        .from('equity_market_snapshots')
        .select(
          'company_id, last_price_inr, market_cap_cr, pe_ratio, pb_ratio, price_data_tier, market_data_source, market_data_updated_at',
        )
        .limit(500),
    ]);

    if (companiesRes.error) {
      return {
        mode: 'live',
        databaseConnected: false,
        databaseNotice: `Companies query returned: ${companiesRes.error.message}`,
        companies: [],
        fetchedAt: new Date().toISOString(),
      };
    }

    const notices: string[] = [];
    if (statementsRes.error) {
      notices.push(`Financial statements read warning: ${statementsRes.error.message}`);
    }
    if (snapshotsRes.error) {
      notices.push(`Market snapshots warning: ${snapshotsRes.error.message}`);
    }

    const stmtMetaByCompany = new Map<
      string,
      { bases: Set<AccountingBasis>; annual: number; quarterly: number }
    >();
    for (const s of statementsRes.data ?? []) {
      const existing = stmtMetaByCompany.get(s.company_id) ?? {
        bases: new Set<AccountingBasis>(),
        annual: 0,
        quarterly: 0,
      };
      existing.bases.add(s.accounting_basis);
      if (s.period_type === 'ANNUAL') existing.annual += 1;
      if (
        s.period_type === 'Q1' ||
        s.period_type === 'Q2' ||
        s.period_type === 'Q3' ||
        s.period_type === 'Q4'
      ) {
        existing.quarterly += 1;
      }
      stmtMetaByCompany.set(s.company_id, existing);
    }

    const snapshotByCompany = new Map(
      (snapshotsRes.data ?? []).map((snap) => [snap.company_id, snap]),
    );

    const companies: FinancialCompanySummary[] = (companiesRes.data ?? []).map((c) => {
      const meta = stmtMetaByCompany.get(c.id);
      const snap = snapshotByCompany.get(c.id);
      const rawPrice = parseNumeric(snap?.last_price_inr);
      const effectiveTier = resolveEffectivePriceTier(
        snap?.price_data_tier,
        rawPrice,
        snap?.market_data_updated_at,
      );
      return {
        id: c.id,
        isin: c.isin,
        nseSymbol: c.nse_symbol,
        bseScripCode: c.bse_scrip_code,
        primaryExchange: c.primary_exchange,
        companyName: c.company_name,
        sector: c.sector,
        industry: c.industry,
        marketCapCategory: c.market_cap_category,
        fiscalYearEndMonth: c.fiscal_year_end_month,
        lastPriceInr: effectiveTier === 'UNAVAILABLE' ? null : rawPrice,
        marketCapCr: parseNumeric(snap?.market_cap_cr),
        peRatio: parseNumeric(snap?.pe_ratio),
        pbRatio: parseNumeric(snap?.pb_ratio),
        priceDataTier: effectiveTier,
        marketDataSource: snap?.market_data_source ?? null,
        marketDataUpdatedAt: snap?.market_data_updated_at ?? null,
        availableBases: meta ? Array.from(meta.bases) : [],
        annualYearsCount: meta?.annual ?? 0,
        quarterlyPeriodsCount: meta?.quarterly ?? 0,
        isDemo: false,
      };
    });

    return {
      mode: 'live',
      databaseConnected: true,
      databaseNotice: notices.length > 0 ? notices.join(' ') : null,
      companies,
      fetchedAt: new Date().toISOString(),
    };
  });
}

export async function getCompanyFinancialAnalysis(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
  rawBasis: unknown,
): Promise<CompanyFinancialAnalysisResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const companyId = validateCompanyId(rawCompanyId);
  const requestedBasis = validateAccountingBasis(rawBasis);

  if (mode === 'demo') {
    const demoResult = getDemoCompanyFinancialAnalysis(companyId, requestedBasis);
    if (!demoResult) {
      throw new FinancialAnalysisNotFoundError(
        `No DEMO financial analysis dataset found for company ${companyId}.`,
      );
    }
    return demoResult;
  }

  if (!isSupabaseAdminConfigured()) {
    throw new FinancialAnalysisNotFoundError(
      'Supabase database credentials are not configured on the server.',
    );
  }

  return executeAuthorizedServiceRoleOp(principal, async (client) => {
    const companyRes = await client
      .from('companies')
      .select(
        'id, isin, nse_symbol, bse_scrip_code, company_name, sector, industry, primary_exchange, market_cap_category, fiscal_year_end_month',
      )
      .eq('id', companyId)
      .maybeSingle();

    if (companyRes.error) {
      throw new Error(`Company lookup failed: ${companyRes.error.message}`);
    }
    if (!companyRes.data) {
      throw new FinancialAnalysisNotFoundError();
    }

    const companyRow = companyRes.data;
    const notices: string[] = [];

    const [statementsRes, shareholdingRes, snapshotRes, sectorCompaniesRes] = await Promise.all([
      client
        .from('financial_statements')
        .select('*')
        .eq('company_id', companyId)
        .limit(200),
      client
        .from('shareholding_patterns')
        .select('*')
        .eq('company_id', companyId)
        .order('quarter_end_date', { ascending: true })
        .limit(40),
      client
        .from('equity_market_snapshots')
        .select('*')
        .eq('company_id', companyId)
        .maybeSingle(),
      client
        .from('companies')
        .select('id, isin, nse_symbol, bse_scrip_code, company_name, sector, industry, primary_exchange, market_cap_category')
        .eq('sector', companyRow.sector)
        .order('company_name', { ascending: true })
        .limit(20),
    ]);

    if (statementsRes.error) {
      notices.push(`Financial statements read warning: ${statementsRes.error.message}`);
    }
    if (shareholdingRes.error) {
      notices.push(
        `Shareholding patterns unavailable (${shareholdingRes.error.message}); run migration 0003_financial_analysis_extensions.sql.`,
      );
    }
    if (snapshotRes.error) {
      notices.push(`Market snapshot read warning: ${snapshotRes.error.message}`);
    }

    const rawStatements: RawFinancialStatementInput[] = (statementsRes.data ?? []).map((row) => ({
      id: row.id,
      companyId: row.company_id,
      fiscalYear: row.fiscal_year,
      periodType: row.period_type,
      accountingBasis: row.accounting_basis,
      reportingPeriodEnd: row.reporting_period_end ?? null,
      revenueCr: parseNumeric(row.revenue_cr),
      ebitdaCr: parseNumeric(row.ebitda_cr),
      ebitCr: parseNumeric(row.ebit_cr),
      patCr: parseNumeric(row.pat_cr),
      epsInr: parseNumeric(row.eps_inr),
      cfoCr: parseNumeric(row.cfo_cr),
      capexCr: parseNumeric(row.capex_cr),
      freeCashFlowCr: parseNumeric(row.free_cash_flow_cr),
      totalDebtCr: parseNumeric(row.total_debt_cr),
      cashAndEquivalentsCr: parseNumeric(row.cash_and_equivalents_cr),
      shareholdersEquityCr: parseNumeric(row.shareholders_equity_cr),
      workingCapitalCr: parseNumeric(row.working_capital_cr),
      sharesOutstandingCr: parseNumeric(row.shares_outstanding_cr),
      roePct: parseNumeric(row.roe_pct),
      rocePct: parseNumeric(row.roce_pct),
      sourceFilingRef: row.source_filing_ref ?? null,
      updatedAt: row.updated_at ?? row.created_at,
    }));

    const shareholdingPatterns: ShareholdingQuarterRecord[] = (shareholdingRes.data ?? []).map(
      (sh) => ({
        id: sh.id,
        companyId: sh.company_id,
        quarterLabel: sh.quarter_label,
        quarterEndDate: sh.quarter_end_date,
        promoterPct: parseNumeric(sh.promoter_pct),
        promoterPledgedPct: parseNumeric(sh.promoter_pledged_pct),
        fiiPct: parseNumeric(sh.fii_pct),
        diiPct: parseNumeric(sh.dii_pct),
        publicPct: parseNumeric(sh.public_pct),
        totalSharesCr: parseNumeric(sh.total_shares_cr),
        sourceFilingRef: sh.source_filing_ref ?? null,
        updatedAt: sh.updated_at ?? sh.created_at,
      }),
    );

    const structured = buildStructuredStatements(rawStatements, requestedBasis);
    const summaryMetrics = computeMultiYearSummaryMetrics(structured.annualStatements);
    const diagnostics = computeFinancialDiagnostics(
      structured.annualStatements,
      shareholdingPatterns,
    );

    // Fetch peer statements, snapshots, and shareholding for same-sector companies
    const peerIds = (sectorCompaniesRes.data ?? []).map((p) => p.id);
    let peers: SectorPeerRow[] = [];
    if (peerIds.length > 0) {
      const [peerStmtsRes, peerSnapsRes, peerShRes] = await Promise.all([
        client
          .from('financial_statements')
          .select(
            'company_id, fiscal_year, period_type, accounting_basis, revenue_cr, ebitda_cr, pat_cr, cfo_cr, total_debt_cr, shareholders_equity_cr, roe_pct, roce_pct, source_filing_ref, created_at',
          )
          .in('company_id', peerIds)
          .in('period_type', ['TTM', 'ANNUAL'])
          .order('fiscal_year', { ascending: false })
          .limit(500),
        client
          .from('equity_market_snapshots')
          .select('company_id, last_price_inr, market_cap_cr, pe_ratio, price_data_tier, market_data_updated_at')
          .in('company_id', peerIds),
        client
          .from('shareholding_patterns')
          .select('company_id, promoter_pledged_pct, quarter_end_date')
          .in('company_id', peerIds)
          .order('quarter_end_date', { ascending: false }),
      ]);

      const peerStmtMap = new Map<string, NonNullable<typeof peerStmtsRes.data>[number]>();
      for (const s of peerStmtsRes.data ?? []) {
        const existing = peerStmtMap.get(s.company_id);
        if (!existing) {
          peerStmtMap.set(s.company_id, s);
        } else {
          // Prefer CONSOLIDATED and TTM over STANDALONE / older ANNUAL
          const existingScore =
            (existing.accounting_basis === 'CONSOLIDATED' ? 10 : 0) +
            (existing.period_type === 'TTM' ? 5 : 0);
          const candidateScore =
            (s.accounting_basis === 'CONSOLIDATED' ? 10 : 0) + (s.period_type === 'TTM' ? 5 : 0);
          if (candidateScore > existingScore) {
            peerStmtMap.set(s.company_id, s);
          }
        }
      }

      const peerSnapMap = new Map((peerSnapsRes.data ?? []).map((sn) => [sn.company_id, sn]));
      const peerShMap = new Map<string, NonNullable<typeof peerShRes.data>[number]>();
      for (const sh of peerShRes.data ?? []) {
        if (!peerShMap.has(sh.company_id)) {
          peerShMap.set(sh.company_id, sh);
        }
      }

      peers = (sectorCompaniesRes.data ?? []).map((p) => {
        const st = peerStmtMap.get(p.id);
        const sn = peerSnapMap.get(p.id);
        const sh = peerShMap.get(p.id);
        const rev = parseNumeric(st?.revenue_cr);
        const ebitda = parseNumeric(st?.ebitda_cr);
        const pat = parseNumeric(st?.pat_cr);
        const cfo = parseNumeric(st?.cfo_cr);
        const peerRawPrice = parseNumeric(sn?.last_price_inr);
        const peerEffectiveTier = resolveEffectivePriceTier(
          sn?.price_data_tier,
          peerRawPrice,
          sn?.market_data_updated_at,
        );
        return {
          companyId: p.id,
          isin: p.isin,
          nseSymbol: p.nse_symbol,
          bseScripCode: p.bse_scrip_code,
          companyName: p.company_name,
          primaryExchange: p.primary_exchange,
          industry: p.industry,
          marketCapCategory: p.market_cap_category,
          isCurrentCompany: p.id === companyId,
          lastPriceInr: peerEffectiveTier === 'UNAVAILABLE' ? null : peerRawPrice,
          priceDataTier: peerEffectiveTier,
          marketCapCr: parseNumeric(sn?.market_cap_cr),
          peRatio: parseNumeric(sn?.pe_ratio),
          latestPeriodLabel: st
            ? st.period_type === 'TTM'
              ? `TTM (${st.fiscal_year})`
              : st.fiscal_year
            : null,
          accountingBasis: st?.accounting_basis ?? null,
          revenueCr: rev,
          ebitdaMarginPct: computeMarginPct(ebitda, rev),
          netMarginPct: computeMarginPct(pat, rev),
          roePct: parseNumeric(st?.roe_pct),
          rocePct: parseNumeric(st?.roce_pct),
          debtToEquity: computeDebtToEquity(
            parseNumeric(st?.total_debt_cr),
            parseNumeric(st?.shareholders_equity_cr),
          ),
          cfoToPatRatio: computeCfoToPatRatio(cfo, pat),
          promoterPledgedPct: parseNumeric(sh?.promoter_pledged_pct),
          sourceLabel: st?.source_filing_ref ?? null,
          updatedAt: st?.created_at ?? null,
          isDemo: false,
        };
      });
    }

    const snap = snapshotRes.data;
    const snapRawPrice = parseNumeric(snap?.last_price_inr);
    const snapEffectiveTier = resolveEffectivePriceTier(
      snap?.price_data_tier,
      snapRawPrice,
      snap?.market_data_updated_at,
    );
    const companySummary: FinancialCompanySummary = {
      id: companyRow.id,
      isin: companyRow.isin,
      nseSymbol: companyRow.nse_symbol,
      bseScripCode: companyRow.bse_scrip_code,
      primaryExchange: companyRow.primary_exchange,
      companyName: companyRow.company_name,
      sector: companyRow.sector,
      industry: companyRow.industry,
      marketCapCategory: companyRow.market_cap_category,
      fiscalYearEndMonth: companyRow.fiscal_year_end_month,
      lastPriceInr: snapEffectiveTier === 'UNAVAILABLE' ? null : snapRawPrice,
      marketCapCr: parseNumeric(snap?.market_cap_cr),
      peRatio: parseNumeric(snap?.pe_ratio),
      pbRatio: parseNumeric(snap?.pb_ratio),
      priceDataTier: snapEffectiveTier,
      marketDataSource: snap?.market_data_source ?? null,
      marketDataUpdatedAt: snap?.market_data_updated_at ?? null,
      availableBases: structured.availableBases,
      annualYearsCount: structured.annualStatements.length,
      quarterlyPeriodsCount: structured.quarterlyStatements.length,
      isDemo: false,
    };

    const latestAnnual =
      structured.annualStatements[structured.annualStatements.length - 1] ?? null;
    const latestSh = shareholdingPatterns[shareholdingPatterns.length - 1] ?? null;

    return {
      mode: 'live',
      databaseConnected: true,
      databaseNotice: notices.length > 0 ? notices.join(' ') : null,
      company: companySummary,
      requestedBasis,
      activeBasis: structured.activeBasis,
      availableBases: structured.availableBases,
      basisNotice: structured.basisNotice,
      annualStatements: structured.annualStatements,
      quarterlyStatements: structured.quarterlyStatements,
      ttmStatement: structured.ttmStatement,
      shareholdingPatterns,
      summaryMetrics,
      diagnostics,
      peers,
      statementSource:
        structured.ttmStatement?.sourceFilingRef ?? latestAnnual?.sourceFilingRef ?? null,
      latestReportingPeriodEnd:
        structured.ttmStatement?.reportingPeriodEnd ?? latestAnnual?.reportingPeriodEnd ?? null,
      latestUpdatedAt:
        structured.ttmStatement?.updatedAt ?? latestAnnual?.updatedAt ?? null,
      shareholdingSource: latestSh?.sourceFilingRef ?? null,
      shareholdingUpdatedAt: latestSh?.updatedAt ?? null,
      fetchedAt: new Date().toISOString(),
    };
  });
}
