import type {
  CorporateAnnouncementItem,
  DashboardOverviewResponse,
  RecentResearchItem,
  WatchlistEntry,
} from '../types/market.ts';
import {
  buildDemoDashboardOverview,
  MAJOR_INDEX_PLACEHOLDERS,
} from '../utils/dashboard.ts';
import {
  resolveEffectivePriceTier,
  toDashboardPriceStatus,
} from '../utils/ingestionEngine.ts';
import {
  executeAuthorizedServiceRoleOp,
  isSupabaseAdminConfigured,
  isUuid,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

/**
 * Loads the real Dashboard overview for an authenticated private principal.
 * Never fabricates live market index levels or stock prices.
 * Returns explicit DEMO records ONLY when mode === 'demo'.
 */
export async function getDashboardOverview(
  principal: AuthenticatedPrincipal,
  mode: 'live' | 'demo',
): Promise<DashboardOverviewResponse> {
  if (mode === 'demo') {
    return buildDemoDashboardOverview();
  }

  const baseLiveResponse: DashboardOverviewResponse = {
    mode: 'live',
    databaseConnected: false,
    databaseNotice: null,
    indices: [...MAJOR_INDEX_PLACEHOLDERS],
    watchlist: [],
    portfolioSummary: {
      holdingsCount: 0,
      sleevesCount: 0,
      totalInvestedCostInr: null,
      lastUpdatedAt: null,
      mode: 'live',
    },
    corporateAnnouncements: [],
    recentlyResearched: [],
    fetchedAt: new Date().toISOString(),
  };

  if (!isSupabaseAdminConfigured()) {
    return {
      ...baseLiveResponse,
      databaseNotice:
        'Supabase database credentials are not active on the server yet. Run the migration and connect credentials to load tracked NSE/BSE records.',
    };
  }

  return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
    const canQueryUserScopedTables = user.provider === 'supabase' && isUuid(user.id);

    const [companiesRes, eventsRes, snapshotsRes] = await Promise.all([
      client
        .from('companies')
        .select('id, company_name, nse_symbol, bse_scrip_code, primary_exchange, sector, is_tracked')
        .eq('is_tracked', true)
        .order('company_name', { ascending: true })
        .limit(12),
      client
        .from('corporate_events')
        .select('id, company_id, exchange, event_type, headline, event_date, materiality')
        .order('event_date', { ascending: false })
        .limit(8),
      client
        .from('equity_market_snapshots')
        .select('company_id, last_price_inr, price_data_tier, market_data_source, market_data_updated_at')
        .limit(200),
    ]);

    if (companiesRes.error || eventsRes.error) {
      const errorMsg =
        companiesRes.error?.message ?? eventsRes.error?.message ?? 'Database query error';
      return {
        ...baseLiveResponse,
        databaseConnected: false,
        databaseNotice: `Database schema check returned: ${errorMsg}`,
      };
    }

    const trackedCompanies = companiesRes.data ?? [];
    const companyLookup = new Map(trackedCompanies.map((c) => [c.id, c]));
    const snapByCompany = new Map(
      (snapshotsRes.data ?? []).map((snap) => [snap.company_id, snap]),
    );
    const nowMs = Date.now();

    const watchlist: WatchlistEntry[] = trackedCompanies.map((c) => {
      const snap = snapByCompany.get(c.id);
      const rawPrice =
        snap?.last_price_inr !== null && snap?.last_price_inr !== undefined
          ? Number(snap.last_price_inr)
          : null;
      const validPrice = rawPrice !== null && Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : null;
      const effectiveTier = resolveEffectivePriceTier(
        snap?.price_data_tier,
        validPrice,
        snap?.market_data_updated_at,
        nowMs,
      );
      return {
        id: c.id,
        symbol: c.nse_symbol ?? c.bse_scrip_code ?? c.id.slice(0, 8).toUpperCase(),
        companyName: c.company_name,
        exchange: c.primary_exchange,
        sector: c.sector,
        lastPriceInr: effectiveTier === 'UNAVAILABLE' ? null : validPrice,
        dailyChangePct: null,
        priceStatus: toDashboardPriceStatus(effectiveTier),
        marketDataSource: snap?.market_data_source ?? null,
        marketDataUpdatedAt: snap?.market_data_updated_at ?? null,
      };
    });

    let holdingsCount = 0;
    let sleevesCount = 0;
    let lastUpdatedAt: string | null = null;
    let notesRows: Array<{
      id: string;
      company_id: string;
      title: string;
      conviction_horizon_years: number;
      updated_at: string;
    }> = [];

    if (canQueryUserScopedTables) {
      const [holdingsRes, notesRes] = await Promise.all([
        client
          .from('portfolio_holdings')
          .select('id, account_label, updated_at')
          .eq('user_id', user.id),
        client
          .from('research_notes')
          .select('id, company_id, title, conviction_horizon_years, updated_at')
          .eq('user_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(6),
      ]);

      if (!holdingsRes.error && holdingsRes.data) {
        holdingsCount = holdingsRes.data.length;
        sleevesCount = new Set(holdingsRes.data.map((h) => h.account_label)).size;
        lastUpdatedAt =
          holdingsRes.data
            .map((h) => h.updated_at)
            .sort()
            .at(-1) ?? null;
      }

      if (!notesRes.error && notesRes.data) {
        notesRows = notesRes.data;
      }
    }

    const missingCompanyIds = Array.from(
      new Set([
        ...(eventsRes.data ?? []).map((e) => e.company_id),
        ...notesRows.map((n) => n.company_id),
      ]),
    ).filter((id) => !companyLookup.has(id));

    if (missingCompanyIds.length > 0) {
      const extraCompaniesRes = await client
        .from('companies')
        .select('id, company_name, nse_symbol, bse_scrip_code, primary_exchange, sector, is_tracked')
        .in('id', missingCompanyIds);
      for (const c of extraCompaniesRes.data ?? []) {
        companyLookup.set(c.id, c);
      }
    }

    const corporateAnnouncements: CorporateAnnouncementItem[] = (eventsRes.data ?? []).map(
      (evt) => {
        const linked = companyLookup.get(evt.company_id);
        return {
          id: evt.id,
          companyName: linked?.company_name ?? 'Listed Company',
          symbol: linked?.nse_symbol ?? linked?.bse_scrip_code ?? '—',
          exchange: evt.exchange,
          eventType: evt.event_type,
          headline: evt.headline,
          eventDate: evt.event_date,
          materiality: evt.materiality,
        };
      },
    );

    const recentlyResearched: RecentResearchItem[] = notesRows.map((note) => {
      const linked = companyLookup.get(note.company_id);
      return {
        id: note.id,
        companyId: note.company_id,
        symbol: linked?.nse_symbol ?? linked?.bse_scrip_code ?? '—',
        companyName: linked?.company_name ?? 'Listed Security',
        exchange: linked?.primary_exchange ?? 'NSE',
        noteTitle: note.title,
        convictionHorizonYears: note.conviction_horizon_years,
        updatedAt: note.updated_at.slice(0, 10),
      };
    });

    return {
      mode: 'live',
      databaseConnected: true,
      databaseNotice: !canQueryUserScopedTables
        ? 'Connected in private passphrase session; user-isolated portfolio and research tables require a Supabase Auth user session.'
        : null,
      indices: [...MAJOR_INDEX_PLACEHOLDERS],
      watchlist,
      portfolioSummary: {
        holdingsCount,
        sleevesCount,
        totalInvestedCostInr: null, // Portfolio calculations intentionally deferred to Phase 7
        lastUpdatedAt,
        mode: 'live',
      },
      corporateAnnouncements,
      recentlyResearched,
      fetchedAt: new Date().toISOString(),
    };
  });
}
