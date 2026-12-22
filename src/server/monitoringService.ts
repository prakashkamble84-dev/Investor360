import crypto from 'node:crypto';
import { Type } from '@google/genai';
import type { DashboardDataMode, ExchangeCode } from '../types/market.ts';
import type {
  AlertImportance,
  CorporateAlertPreferences,
  CorporateAnnouncementRecord,
  MonitoringCompanyOption,
  MonitoringEventCategory,
  MonitoringFeedRunSummary,
  MonitoringFeedStatus,
  MonitoringScanResult,
  MonitoringWorkspaceResponse,
} from '../types/monitoring.ts';
import { validateVerifiedFeedUrl } from '../utils/ingestionEngine.ts';
import {
  ALL_MONITORING_CATEGORY_KEYS,
  buildDemoMonitoringSeed,
  classifyAnnouncementImportance,
  computeAnnouncementDedupHash,
  deduplicateAnnouncements,
  DEFAULT_ALERT_PREFERENCES,
  importanceRank,
  sanitizeExternalFilingUrl,
  validateAlertPreferencesPayload,
} from '../utils/monitoringEngine.ts';
import { DEFAULT_GEMINI_MODEL, getGeminiClient } from './geminiClient.ts';
import { getPortfolioWorkspace } from './portfolioService.ts';
import {
  executeAuthorizedServiceRoleOp,
  executeSystemIngestionOp,
  isSupabaseAdminConfigured,
  isUuid,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

export class MonitoringValidationError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(errors[0] ?? 'Invalid corporate monitoring request.');
    this.name = 'MonitoringValidationError';
    this.errors = errors;
  }
}

export class MonitoringNotFoundError extends Error {
  constructor(message = 'Announcement or company record not found.') {
    super(message);
    this.name = 'MonitoringNotFoundError';
  }
}

export class MonitoringGeminiNotConfiguredError extends Error {
  constructor(message = 'Gemini server integration is not configured yet.') {
    super(message);
    this.name = 'MonitoringGeminiNotConfiguredError';
  }
}

export class MonitoringGeminiUpstreamError extends Error {
  constructor(message = 'Upstream Gemini announcement summary failed.') {
    super(message);
    this.name = 'MonitoringGeminiUpstreamError';
  }
}

interface WorkspaceMonitoringState {
  announcements: CorporateAnnouncementRecord[];
  watchlistCompanyIds: Set<string>;
  readEventIds: Set<string>;
  preferences: CorporateAlertPreferences;
  feedRuns: MonitoringFeedRunSummary[];
  duplicatesPreventedTotal: number;
}

// Strictly isolated per `${principalId}:${mode}` for DEMO and passphrase sessions
const workspaceMonitoringStore = new Map<string, WorkspaceMonitoringState>();

export function resetMonitoringStoreForTesting(): void {
  workspaceMonitoringStore.clear();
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

function ensureDemoState(principalId: string): WorkspaceMonitoringState {
  const key = storeKey(principalId, 'demo');
  let existing = workspaceMonitoringStore.get(key);
  if (!existing) {
    const seed = buildDemoMonitoringSeed();
    const watchlistCompanyIds = new Set(
      seed.companies.filter((c) => c.isWatchlist).map((c) => c.id),
    );
    const readEventIds = new Set(
      seed.announcements.filter((a) => a.isRead).map((a) => a.id),
    );
    existing = {
      announcements: seed.announcements.map((a) => ({ ...a })),
      watchlistCompanyIds,
      readEventIds,
      preferences: { ...DEFAULT_ALERT_PREFERENCES },
      feedRuns: seed.feedRuns.map((r) => ({ ...r })),
      duplicatesPreventedTotal: 3,
    };
    workspaceMonitoringStore.set(key, existing);
  }
  return existing;
}

function ensureLiveMemoryState(principalId: string): WorkspaceMonitoringState {
  const key = storeKey(principalId, 'live');
  let existing = workspaceMonitoringStore.get(key);
  if (!existing) {
    existing = {
      announcements: [],
      watchlistCompanyIds: new Set<string>(),
      readEventIds: new Set<string>(),
      preferences: { ...DEFAULT_ALERT_PREFERENCES },
      feedRuns: [],
      duplicatesPreventedTotal: 0,
    };
    workspaceMonitoringStore.set(key, existing);
  }
  return existing;
}

function mapLegacyEventTypeToCategory(eventType: string): MonitoringEventCategory {
  switch (eventType) {
    case 'EARNINGS':
    case 'CONCALL':
      return 'QUARTERLY_ANNUAL_RESULTS';
    case 'DIVIDEND':
      return 'DIVIDEND';
    case 'INSIDER_TRADE':
      return 'INSIDER_TRANSACTION';
    case 'PLEDGE_CHANGE':
      return 'PROMOTER_PLEDGING';
    case 'AGM_EGM':
      return 'MANAGEMENT_CHANGE';
    default:
      return 'REGULATORY_FILING';
  }
}

function normalizeImportance(
  rawImportance: unknown,
  rawMateriality: unknown,
  category: MonitoringEventCategory,
  headline: string,
  summary: string,
): AlertImportance {
  if (
    rawImportance === 'CRITICAL' ||
    rawImportance === 'HIGH' ||
    rawImportance === 'MEDIUM' ||
    rawImportance === 'LOW'
  ) {
    return rawImportance;
  }
  if (rawMateriality === 'HIGH') return 'HIGH';
  if (rawMateriality === 'LOW') return 'LOW';
  return classifyAnnouncementImportance(category, headline, summary);
}

function normalizeCategory(rawCategory: unknown, legacyEventType: string): MonitoringEventCategory {
  const validSet = new Set<string>([...ALL_MONITORING_CATEGORY_KEYS, 'REGULATORY_FILING']);
  if (typeof rawCategory === 'string' && validSet.has(rawCategory)) {
    return rawCategory as MonitoringEventCategory;
  }
  return mapLegacyEventTypeToCategory(legacyEventType);
}

function buildSummaryMetrics(
  announcements: CorporateAnnouncementRecord[],
  feedRuns: MonitoringFeedRunSummary[],
  duplicatesPreventedTotal: number,
) {
  const unread = announcements.filter((a) => !a.isRead);
  return {
    totalAnnouncements: announcements.length,
    unreadCount: unread.length,
    criticalOrHighUnreadCount: unread.filter(
      (a) => a.importance === 'CRITICAL' || a.importance === 'HIGH',
    ).length,
    portfolioAlertsCount: announcements.filter((a) => a.isPortfolioHolding && !a.isRead).length,
    watchlistAlertsCount: announcements.filter((a) => a.isWatchlist && !a.isRead).length,
    duplicatesPreventedTotal,
    lastScanAt: feedRuns[0]?.checkedAt ?? null,
  };
}

export async function getMonitoringWorkspace(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<MonitoringWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  if (mode === 'demo') {
    const state = ensureDemoState(principal.id);
    const seed = buildDemoMonitoringSeed();
    let portfolioCompanyIds = new Set(
      seed.companies.filter((c) => c.isPortfolioHolding).map((c) => c.id),
    );
    try {
      const portfolioWs = await getPortfolioWorkspace(principal, 'demo', 'ALL');
      portfolioCompanyIds = new Set(portfolioWs.analytics.holdings.map((h) => h.companyId));
    } catch {
      // Fall back to default DEMO holding flags if portfolio workspace hasn't initialized
    }

    const companies: MonitoringCompanyOption[] = seed.companies.map((c) => ({
      ...c,
      isPortfolioHolding: portfolioCompanyIds.has(c.id),
      isWatchlist: state.watchlistCompanyIds.has(c.id),
    }));

    const announcements: CorporateAnnouncementRecord[] = state.announcements
      .map((a) => ({
        ...a,
        isPortfolioHolding: portfolioCompanyIds.has(a.companyId),
        isWatchlist: state.watchlistCompanyIds.has(a.companyId),
        isRead: state.readEventIds.has(a.id),
      }))
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

    const latestRun = state.feedRuns[0];
    const feedStatus: MonitoringFeedStatus = latestRun?.status ?? 'OK';

    return {
      mode: 'demo',
      databaseConnected: false,
      databaseNotice:
        'DEMO mode active — showing illustrative NSE/BSE corporate filings across all 12 regulatory categories.',
      feedStatus,
      feedStatusNotice:
        'DEMO Exchange Feed Poller Active · Scheduled deduplication verified against canonical filing hashes.',
      companies,
      announcements,
      preferences: state.preferences,
      feedRuns: state.feedRuns,
      summary: buildSummaryMetrics(
        announcements,
        state.feedRuns,
        state.duplicatesPreventedTotal,
      ),
      fetchedAt: new Date().toISOString(),
    };
  }

  // LIVE MODE: Never invent announcements; report feed health honestly
  const memState = ensureLiveMemoryState(principal.id);
  const externalFeedConfigured = Boolean(process.env.NSE_BSE_FEED_URL?.trim());

  if (!isSupabaseAdminConfigured()) {
    return {
      mode: 'live',
      databaseConnected: false,
      databaseNotice:
        'Supabase database credentials are not active on the server yet. Apply migrations 0001–0006 and connect live NSE/BSE exchange feeds.',
      feedStatus: 'UNCONFIGURED',
      feedStatusNotice:
        'Live exchange disclosure feed is unconfigured. Zero announcements are fabricated; switch to DEMO Sample to inspect monitoring workflows.',
      companies: [],
      announcements: [],
      preferences: memState.preferences,
      feedRuns: memState.feedRuns,
      summary: buildSummaryMetrics([], memState.feedRuns, memState.duplicatesPreventedTotal),
      fetchedAt: new Date().toISOString(),
    };
  }

  return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
    const canQueryUserTables = user.provider === 'supabase' && isUuid(user.id);

    const [companiesRes, eventsRes, feedRunsRes] = await Promise.all([
      client
        .from('companies')
        .select(
          'id, isin, nse_symbol, bse_scrip_code, primary_exchange, company_name, sector, is_tracked',
        )
        .order('company_name', { ascending: true })
        .limit(500),
      client
        .from('corporate_events')
        .select('*')
        .order('event_date', { ascending: false })
        .limit(300),
      client
        .from('monitoring_feed_runs')
        .select('*')
        .order('checked_at', { ascending: false })
        .limit(20),
    ]);

    if (companiesRes.error) {
      return {
        mode: 'live',
        databaseConnected: false,
        databaseNotice: `Database query error: ${companiesRes.error.message}`,
        feedStatus: 'FAILED',
        feedStatusNotice: `Failed to query live corporate monitoring tables: ${companiesRes.error.message}`,
        companies: [],
        announcements: [],
        preferences: memState.preferences,
        feedRuns: memState.feedRuns,
        summary: buildSummaryMetrics([], memState.feedRuns, 0),
        fetchedAt: new Date().toISOString(),
      };
    }

    let portfolioCompanyIds = new Set<string>();
    try {
      const portfolioWs = await getPortfolioWorkspace(principal, 'live', 'ALL');
      portfolioCompanyIds = new Set(portfolioWs.analytics.holdings.map((h) => h.companyId));
    } catch {
      portfolioCompanyIds = new Set<string>();
    }

    let watchlistIds = new Set(memState.watchlistCompanyIds);
    let readIds = new Set(memState.readEventIds);
    let preferences = memState.preferences;

    if (canQueryUserTables) {
      const [watchRes, readsRes, prefsRes] = await Promise.all([
        client.from('watchlist_items').select('company_id').eq('user_id', user.id),
        client
          .from('corporate_alert_reads')
          .select('event_id, is_read')
          .eq('user_id', user.id),
        client
          .from('corporate_alert_preferences')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

      if (!watchRes.error && watchRes.data) {
        watchlistIds = new Set(watchRes.data.map((w) => w.company_id));
      }
      if (!readsRes.error && readsRes.data) {
        readIds = new Set(readsRes.data.filter((r) => r.is_read).map((r) => r.event_id));
      }
      if (!prefsRes.error && prefsRes.data) {
        preferences = {
          monitorPortfolioHoldings: prefsRes.data.monitor_portfolio_holdings,
          monitorWatchlist: prefsRes.data.monitor_watchlist,
          minImportance: prefsRes.data.min_importance,
          enabledCategories: prefsRes.data.enabled_categories.filter((c): c is MonitoringEventCategory =>
            ALL_MONITORING_CATEGORY_KEYS.includes(c as MonitoringEventCategory),
          ),
          notifyOnlyMaterialChanges: prefsRes.data.notify_only_material_changes,
          scanIntervalMinutes: prefsRes.data.scan_interval_minutes,
          updatedAt: prefsRes.data.updated_at,
        };
      }
    }

    const companyRows = companiesRes.data ?? [];
    for (const c of companyRows) {
      if (c.is_tracked && !canQueryUserTables && !memState.watchlistCompanyIds.has(c.id)) {
        watchlistIds.add(c.id);
      }
    }
    const companyMap = new Map(companyRows.map((c) => [c.id, c]));

    const companies: MonitoringCompanyOption[] = companyRows.map((c) => ({
      id: c.id,
      isin: c.isin,
      nseSymbol: c.nse_symbol,
      bseScripCode: c.bse_scrip_code,
      primaryExchange: c.primary_exchange,
      companyName: c.company_name,
      sector: c.sector,
      isPortfolioHolding: portfolioCompanyIds.has(c.id),
      isWatchlist: watchlistIds.has(c.id),
      isDemo: false,
    }));

    const eventRows = eventsRes.data ?? [];
    const announcements: CorporateAnnouncementRecord[] = eventRows.map((evt) => {
      const comp = companyMap.get(evt.company_id);
      const category = normalizeCategory(
        (evt as { event_category?: unknown }).event_category,
        evt.event_type,
      );
      const summary =
        (evt as { official_summary?: string | null }).official_summary ?? evt.headline;
      const publishedDate = evt.event_date;
      const publishedAt =
        (evt as { published_at?: string | null }).published_at ??
        `${evt.event_date}T00:00:00.000Z`;
      const dedupHash =
        (evt as { dedup_hash?: string | null }).dedup_hash ??
        computeAnnouncementDedupHash({
          companyId: evt.company_id,
          exchange: evt.exchange,
          category,
          headline: evt.headline,
          publishedDate,
        });
      const importance = normalizeImportance(
        (evt as { importance?: unknown }).importance,
        evt.materiality,
        category,
        evt.headline,
        summary,
      );

      return {
        id: evt.id,
        companyId: evt.company_id,
        companyName: comp?.company_name ?? 'Unknown Listed Company',
        tickerLabel:
          comp?.nse_symbol ?? comp?.bse_scrip_code ?? evt.company_id.slice(0, 8).toUpperCase(),
        exchange: evt.exchange,
        category,
        importance,
        headline: evt.headline,
        officialSummary: summary,
        sourceName:
          (evt as { source_name?: string | null }).source_name ?? `${evt.exchange} Filing`,
        publishedDate,
        publishedAt,
        filingUrl: sanitizeExternalFilingUrl(evt.filing_url),
        dedupHash,
        isPortfolioHolding: portfolioCompanyIds.has(evt.company_id),
        isWatchlist: watchlistIds.has(evt.company_id),
        isRead: readIds.has(evt.id) || Boolean(evt.reviewed),
        aiSummary: (evt as { ai_summary?: string | null }).ai_summary ?? null,
        aiModel: (evt as { ai_model?: string | null }).ai_model ?? null,
        aiGeneratedAt: (evt as { ai_generated_at?: string | null }).ai_generated_at ?? null,
        isDemo: false,
      };
    });

    const dbFeedRuns: MonitoringFeedRunSummary[] = !feedRunsRes.error && feedRunsRes.data
      ? feedRunsRes.data.map((r) => ({
          id: r.id,
          feedName: r.feed_name,
          exchange: r.exchange,
          status: r.status,
          checkedAt: r.checked_at,
          newEventsCount: r.new_events_count,
          duplicatesSkipped: r.duplicates_skipped,
          errorMessage: r.error_message,
        }))
      : memState.feedRuns;

    const latestRun = dbFeedRuns[0];
    let feedStatus: MonitoringFeedStatus = externalFeedConfigured ? 'OK' : 'UNCONFIGURED';
    let feedStatusNotice = externalFeedConfigured
      ? 'Connected to configured NSE/BSE disclosure ingestion endpoint.'
      : 'External NSE/BSE exchange announcement webhook/feed (NSE_BSE_FEED_URL) is not configured yet. Displaying stored verified database filings only.';

    if (latestRun) {
      feedStatus = latestRun.status;
      if (latestRun.status === 'FAILED' && latestRun.errorMessage) {
        feedStatusNotice = `Exchange feed check failed: ${latestRun.errorMessage}`;
      } else if (latestRun.status === 'DELAYED') {
        feedStatusNotice =
          latestRun.errorMessage || 'Exchange disclosure feed is currently delayed.';
      }
    }

    const duplicatesPreventedTotal = dbFeedRuns.reduce(
      (sum, r) => sum + r.duplicatesSkipped,
      0,
    );

    return {
      mode: 'live',
      databaseConnected: true,
      databaseNotice: canQueryUserTables
        ? null
        : 'Connected in private passphrase session; watchlist & read status stay isolated to your active session.',
      feedStatus,
      feedStatusNotice,
      companies,
      announcements,
      preferences,
      feedRuns: dbFeedRuns,
      summary: buildSummaryMetrics(announcements, dbFeedRuns, duplicatesPreventedTotal),
      fetchedAt: new Date().toISOString(),
    };
  });
}

export async function runCorporateMonitoringScan(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<MonitoringScanResult> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const nowIso = new Date().toISOString();

  if (mode === 'demo') {
    const state = ensureDemoState(principal.id);
    const seed = buildDemoMonitoringSeed();
    const { merged, added, duplicatesSkipped } = deduplicateAnnouncements(
      state.announcements,
      seed.scanCandidateIncoming,
    );

    state.announcements = merged;
    state.duplicatesPreventedTotal += duplicatesSkipped;

    const materialAdded = state.preferences.notifyOnlyMaterialChanges
      ? added.filter(
          (a) =>
            importanceRank(a.importance) >= importanceRank(state.preferences.minImportance) &&
            a.importance !== 'LOW',
        )
      : added;

    const runEntry: MonitoringFeedRunSummary = {
      id: `demo-run-${crypto.randomUUID().slice(0, 8)}`,
      feedName: 'DEMO NSE + BSE Disclosure Poller',
      exchange: 'ALL',
      status: 'OK',
      checkedAt: nowIso,
      newEventsCount: added.length,
      duplicatesSkipped,
      errorMessage: null,
    };
    state.feedRuns = [runEntry, ...state.feedRuns].slice(0, 15);

    const workspace = await getMonitoringWorkspace(principal, 'demo');
    const message =
      added.length > 0
        ? `Scan completed: ingested ${added.length} new disclosure(s) (${materialAdded.length} matching alert rules) and blocked ${duplicatesSkipped} duplicate(s).`
        : `Scan completed: zero new disclosures found; blocked ${duplicatesSkipped} duplicate filing(s).`;

    return {
      checkedAt: nowIso,
      status: 'OK',
      newEventsCount: added.length,
      duplicatesSkipped,
      message,
      workspace,
    };
  }

  // LIVE MODE: Check NSE_BSE_FEED_URL cleanly; never fabricate events if unconfigured or unreachable
  const memState = ensureLiveMemoryState(principal.id);
  const feedUrl = sanitizeExternalFilingUrl(process.env.NSE_BSE_FEED_URL);

  if (!feedUrl) {
    const runEntry: MonitoringFeedRunSummary = {
      id: `live-run-${crypto.randomUUID().slice(0, 8)}`,
      feedName: 'Live NSE/BSE Disclosure Poller',
      exchange: 'ALL',
      status: 'UNCONFIGURED',
      checkedAt: nowIso,
      newEventsCount: 0,
      duplicatesSkipped: 0,
      errorMessage: 'NSE_BSE_FEED_URL environment variable is not configured.',
    };
    memState.feedRuns = [runEntry, ...memState.feedRuns].slice(0, 15);

    if (canPersistToSupabase(principal, 'live')) {
      await executeAuthorizedServiceRoleOp(principal, async (client) => {
        await client.from('monitoring_feed_runs').insert({
          feed_name: runEntry.feedName,
          exchange: 'ALL',
          status: 'UNCONFIGURED',
          checked_at: nowIso,
          new_events_count: 0,
          duplicates_skipped: 0,
          error_message: runEntry.errorMessage,
        });
      }).catch(() => undefined);
    }

    const workspace = await getMonitoringWorkspace(principal, 'live');
    return {
      checkedAt: nowIso,
      status: 'UNCONFIGURED',
      newEventsCount: 0,
      duplicatesSkipped: 0,
      message:
        'Live exchange feed URL is not configured; no synthetic announcements were created.',
      workspace,
    };
  }

  const urlValidation = validateVerifiedFeedUrl(feedUrl);
  if (urlValidation.valid === false) {
    const runEntry: MonitoringFeedRunSummary = {
      id: `live-run-${crypto.randomUUID().slice(0, 8)}`,
      feedName: 'Live NSE/BSE Disclosure Poller',
      exchange: 'ALL',
      status: 'FAILED',
      checkedAt: nowIso,
      newEventsCount: 0,
      duplicatesSkipped: 0,
      errorMessage: urlValidation.reason,
    };
    memState.feedRuns = [runEntry, ...memState.feedRuns].slice(0, 15);
    const workspace = await getMonitoringWorkspace(principal, 'live');
    return {
      checkedAt: nowIso,
      status: 'FAILED',
      newEventsCount: 0,
      duplicatesSkipped: 0,
      message: urlValidation.reason,
      workspace,
    };
  }

  let fetchedEvents: Array<{
    companyId?: string;
    isin?: string;
    exchange?: ExchangeCode;
    category?: MonitoringEventCategory;
    headline?: string;
    officialSummary?: string;
    publishedDate?: string;
    sourceName?: string;
    filingUrl?: string;
  }> = [];

  try {
    const resp = await fetch(feedUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      throw new Error(`Feed HTTP ${resp.status}`);
    }
    const json = (await resp.json()) as { events?: unknown[] };
    if (Array.isArray(json.events)) {
      fetchedEvents = json.events as typeof fetchedEvents;
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Feed fetch failed';
    const runEntry: MonitoringFeedRunSummary = {
      id: `live-run-${crypto.randomUUID().slice(0, 8)}`,
      feedName: 'Live NSE/BSE Disclosure Poller',
      exchange: 'ALL',
      status: 'FAILED',
      checkedAt: nowIso,
      newEventsCount: 0,
      duplicatesSkipped: 0,
      errorMessage: errMsg,
    };
    memState.feedRuns = [runEntry, ...memState.feedRuns].slice(0, 15);
    if (canPersistToSupabase(principal, 'live')) {
      await executeAuthorizedServiceRoleOp(principal, async (client) => {
        await client.from('monitoring_feed_runs').insert({
          feed_name: runEntry.feedName,
          exchange: 'ALL',
          status: 'FAILED',
          checked_at: nowIso,
          new_events_count: 0,
          duplicates_skipped: 0,
          error_message: errMsg,
        });
      }).catch(() => undefined);
    }
    const workspace = await getMonitoringWorkspace(principal, 'live');
    return {
      checkedAt: nowIso,
      status: 'FAILED',
      newEventsCount: 0,
      duplicatesSkipped: 0,
      message: `Live feed request failed (${errMsg}).`,
      workspace,
    };
  }

  let newEventsCount = 0;
  let duplicatesSkipped = 0;

  if (isSupabaseAdminConfigured() && fetchedEvents.length > 0) {
    await executeAuthorizedServiceRoleOp(principal, async (client) => {
      const companiesRes = await client.from('companies').select('id, isin');
      const byIsin = new Map((companiesRes.data ?? []).map((c) => [c.isin, c.id]));
      const existingEventsRes = await client
        .from('corporate_events')
        .select('company_id, dedup_hash');
      const existingHashes = new Set(
        (existingEventsRes.data ?? [])
          .filter((e) => e.dedup_hash)
          .map((e) => `${e.company_id}:${e.dedup_hash}`),
      );

      for (const raw of fetchedEvents) {
        const companyId =
          raw.companyId ?? (raw.isin ? byIsin.get(raw.isin) : undefined);
        const headline = typeof raw.headline === 'string' ? raw.headline.trim() : '';
        const publishedDate =
          typeof raw.publishedDate === 'string' ? raw.publishedDate.slice(0, 10) : '';
        const exchange: ExchangeCode = raw.exchange === 'BSE' ? 'BSE' : 'NSE';
        if (!companyId || !headline || !/^\d{4}-\d{2}-\d{2}$/.test(publishedDate)) {
          continue;
        }
        const category = normalizeCategory(raw.category, 'REGULATORY_FILING');
        const dedupHash = computeAnnouncementDedupHash({
          companyId,
          exchange,
          category,
          headline,
          publishedDate,
        });
        if (existingHashes.has(`${companyId}:${dedupHash}`)) {
          duplicatesSkipped += 1;
          continue;
        }
        existingHashes.add(`${companyId}:${dedupHash}`);
        const summary =
          typeof raw.officialSummary === 'string' && raw.officialSummary.trim()
            ? raw.officialSummary.trim()
            : headline;
        const importance = classifyAnnouncementImportance(category, headline, summary);
        const { error: insErr } = await client.from('corporate_events').insert({
          company_id: companyId,
          exchange,
          event_type:
            category === 'DIVIDEND'
              ? 'DIVIDEND'
              : category === 'QUARTERLY_ANNUAL_RESULTS'
                ? 'EARNINGS'
                : category === 'INSIDER_TRANSACTION'
                  ? 'INSIDER_TRADE'
                  : category === 'PROMOTER_PLEDGING'
                    ? 'PLEDGE_CHANGE'
                    : 'REGULATORY_FILING',
          event_category: category,
          importance,
          source_name: raw.sourceName?.trim() || `${exchange} Corporate Filing`,
          published_at: `${publishedDate}T09:00:00.000Z`,
          dedup_hash: dedupHash,
          official_summary: summary,
          headline,
          event_date: publishedDate,
          filing_url: sanitizeExternalFilingUrl(raw.filingUrl),
          materiality:
            importance === 'CRITICAL' || importance === 'HIGH'
              ? 'HIGH'
              : importance === 'LOW'
                ? 'LOW'
                : 'NORMAL',
          reviewed: false,
        });
        if (!insErr) {
          newEventsCount += 1;
        } else if (insErr.code === '23505') {
          duplicatesSkipped += 1;
        }
      }

      await client.from('monitoring_feed_runs').insert({
        feed_name: 'Live NSE/BSE Disclosure Poller',
        exchange: 'ALL',
        status: 'OK',
        checked_at: nowIso,
        new_events_count: newEventsCount,
        duplicates_skipped: duplicatesSkipped,
        error_message: null,
      });
    });
  }

  const workspace = await getMonitoringWorkspace(principal, 'live');
  return {
    checkedAt: nowIso,
    status: 'OK',
    newEventsCount,
    duplicatesSkipped,
    message: `Scan completed: ${newEventsCount} new disclosure(s), ${duplicatesSkipped} duplicate(s) skipped.`,
    workspace,
  };
}

export async function setAnnouncementReadStatus(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawEventId: unknown,
  rawIsRead: unknown,
): Promise<MonitoringWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (typeof rawEventId !== 'string' || !rawEventId.trim()) {
    throw new MonitoringValidationError(['Announcement ID is required.']);
  }
  const eventId = rawEventId.trim();
  const isRead = typeof rawIsRead === 'boolean' ? rawIsRead : true;

  if (mode === 'demo') {
    const state = ensureDemoState(principal.id);
    const exists = state.announcements.some((a) => a.id === eventId);
    if (!exists) {
      throw new MonitoringNotFoundError('Announcement not found in DEMO workspace.');
    }
    if (isRead) {
      state.readEventIds.add(eventId);
    } else {
      state.readEventIds.delete(eventId);
    }
    return getMonitoringWorkspace(principal, 'demo');
  }

  if (canPersistToSupabase(principal, 'live')) {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { error } = await client.from('corporate_alert_reads').upsert(
        {
          user_id: user.id,
          event_id: eventId,
          is_read: isRead,
          read_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,event_id' },
      );
      if (error) {
        throw new Error(`Unable to update read status: ${error.message}`);
      }
    });
  } else {
    const state = ensureLiveMemoryState(principal.id);
    if (isRead) state.readEventIds.add(eventId);
    else state.readEventIds.delete(eventId);
  }

  return getMonitoringWorkspace(principal, 'live');
}

export async function markAllAnnouncementsRead(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<MonitoringWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  if (mode === 'demo') {
    const state = ensureDemoState(principal.id);
    for (const a of state.announcements) {
      state.readEventIds.add(a.id);
    }
    return getMonitoringWorkspace(principal, 'demo');
  }

  const current = await getMonitoringWorkspace(principal, 'live');
  if (canPersistToSupabase(principal, 'live')) {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const rows = current.announcements.map((a) => ({
        user_id: user.id,
        event_id: a.id,
        is_read: true,
        read_at: new Date().toISOString(),
      }));
      if (rows.length > 0) {
        await client
          .from('corporate_alert_reads')
          .upsert(rows, { onConflict: 'user_id,event_id' });
      }
    });
  } else {
    const state = ensureLiveMemoryState(principal.id);
    for (const a of current.announcements) {
      state.readEventIds.add(a.id);
    }
  }

  return getMonitoringWorkspace(principal, 'live');
}

export async function toggleWatchlistCompany(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
  rawEnabled: unknown,
): Promise<MonitoringWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (typeof rawCompanyId !== 'string' || !rawCompanyId.trim()) {
    throw new MonitoringValidationError(['Company identifier is required.']);
  }
  const companyId = rawCompanyId.trim();
  const enabled = Boolean(rawEnabled);

  if (mode === 'demo') {
    const state = ensureDemoState(principal.id);
    if (enabled) state.watchlistCompanyIds.add(companyId);
    else state.watchlistCompanyIds.delete(companyId);
    return getMonitoringWorkspace(principal, 'demo');
  }

  if (canPersistToSupabase(principal, 'live')) {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      if (enabled) {
        await client
          .from('watchlist_items')
          .upsert(
            { user_id: user.id, company_id: companyId, notes: null },
            { onConflict: 'user_id,company_id' },
          );
      } else {
        await client
          .from('watchlist_items')
          .delete()
          .eq('user_id', user.id)
          .eq('company_id', companyId);
      }
    });
  } else {
    const state = ensureLiveMemoryState(principal.id);
    if (enabled) state.watchlistCompanyIds.add(companyId);
    else state.watchlistCompanyIds.delete(companyId);
  }

  return getMonitoringWorkspace(principal, 'live');
}

export async function updateAlertPreferences(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawPayload: unknown,
): Promise<MonitoringWorkspaceResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const validated = validateAlertPreferencesPayload(rawPayload);
  if (validated.valid === false) {
    throw new MonitoringValidationError(validated.errors);
  }

  const nextPrefs: CorporateAlertPreferences = {
    ...validated.value,
    updatedAt: new Date().toISOString(),
  };

  if (mode === 'demo') {
    const state = ensureDemoState(principal.id);
    state.preferences = nextPrefs;
    return getMonitoringWorkspace(principal, 'demo');
  }

  if (canPersistToSupabase(principal, 'live')) {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      const { error } = await client.from('corporate_alert_preferences').upsert(
        {
          user_id: user.id,
          monitor_portfolio_holdings: nextPrefs.monitorPortfolioHoldings,
          monitor_watchlist: nextPrefs.monitorWatchlist,
          min_importance: nextPrefs.minImportance,
          enabled_categories: nextPrefs.enabledCategories,
          notify_only_material_changes: nextPrefs.notifyOnlyMaterialChanges,
          scan_interval_minutes: nextPrefs.scanIntervalMinutes,
          updated_at: nextPrefs.updatedAt,
        },
        { onConflict: 'user_id' },
      );
      if (error) {
        throw new Error(`Failed to save alert preferences: ${error.message}`);
      }
    });
  } else {
    const state = ensureLiveMemoryState(principal.id);
    state.preferences = nextPrefs;
  }

  return getMonitoringWorkspace(principal, 'live');
}

export async function summarizeAnnouncementWithAi(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawEventId: unknown,
): Promise<{
  announcement: CorporateAnnouncementRecord;
  workspace: MonitoringWorkspaceResponse;
}> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (typeof rawEventId !== 'string' || !rawEventId.trim()) {
    throw new MonitoringValidationError(['Announcement ID is required.']);
  }
  const eventId = rawEventId.trim();

  const workspaceBefore = await getMonitoringWorkspace(principal, mode);
  const target = workspaceBefore.announcements.find((a) => a.id === eventId);
  if (!target) {
    throw new MonitoringNotFoundError('Announcement not found.');
  }

  const ai = getGeminiClient();
  if (!ai) {
    throw new MonitoringGeminiNotConfiguredError(
      'Gemini server integration is not configured yet. Configure GEMINI_API_KEY in Settings > Secrets to synthesize official filing summaries.',
    );
  }

  let parsedSummary = '';
  try {
    const response = await ai.models.generateContent({
      model: DEFAULT_GEMINI_MODEL,
      contents: [
        `Company: ${target.companyName} (${target.exchange}:${target.tickerLabel})`,
        `Category: ${target.category} | Deterministic Importance: ${target.importance}`,
        `Source & Publication Date: ${target.sourceName} on ${target.publishedDate}`,
        `Official Filing Headline: ${target.headline}`,
        `Official Filing Summary: ${target.officialSummary}`,
        'Produce a concise 2-3 sentence investor materiality interpretation strictly grounded in the official text above. Do not invent numbers, future price targets, or facts not present in the disclosure.',
      ].join('\n'),
      config: {
        systemInstruction:
          'You are an institutional Indian equity corporate disclosure analyst. Summarize the investor materiality of NSE/BSE regulatory filings strictly from the provided filing text without fabricating numbers or guaranteeing returns.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            materialitySummary: {
              type: Type.STRING,
              description: '2-3 sentence factual interpretation of investor impact and what to monitor next.',
            },
          },
          required: ['materialitySummary'],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      materialitySummary?: string;
    };
    parsedSummary = (parsed.materialitySummary ?? '').trim();
  } catch (err) {
    throw new MonitoringGeminiUpstreamError(
      err instanceof Error ? err.message : 'Upstream Gemini announcement summary failed.',
    );
  }

  if (!parsedSummary) {
    throw new MonitoringGeminiUpstreamError('Gemini returned an empty announcement summary.');
  }

  const generatedAt = new Date().toISOString();
  const formattedAiSummary = `AI Interpretation: ${parsedSummary}`;

  if (mode === 'demo') {
    const state = ensureDemoState(principal.id);
    state.announcements = state.announcements.map((a) =>
      a.id === eventId
        ? {
            ...a,
            aiSummary: formattedAiSummary,
            aiModel: DEFAULT_GEMINI_MODEL,
            aiGeneratedAt: generatedAt,
          }
        : a,
    );
  } else if (canPersistToSupabase(principal, 'live')) {
    await executeAuthorizedServiceRoleOp(principal, async (client) => {
      await client
        .from('corporate_events')
        .update({
          ai_summary: formattedAiSummary,
          ai_model: DEFAULT_GEMINI_MODEL,
          ai_generated_at: generatedAt,
        })
        .eq('id', eventId);
    });
  }

  const workspace = await getMonitoringWorkspace(principal, mode);
  const updated = workspace.announcements.find((a) => a.id === eventId) ?? {
    ...target,
    aiSummary: formattedAiSummary,
    aiModel: DEFAULT_GEMINI_MODEL,
    aiGeneratedAt: generatedAt,
  };

  return { announcement: updated, workspace };
}

/**
 * Scheduled/system-level disclosure ingestion isolated via executeSystemIngestionOp.
 * Never uses synthetic user principals or accesses user-owned tables.
 */
export async function runSystemCorporateDisclosureIngestion(): Promise<{
  checkedAt: string;
  status: 'OK' | 'FAILED' | 'UNCONFIGURED';
  newEventsCount: number;
  duplicatesSkipped: number;
  errorMessage: string | null;
}> {
  const checkedAt = new Date().toISOString();
  const feedCheck = validateVerifiedFeedUrl(process.env.NSE_BSE_FEED_URL);

  if (feedCheck.valid === false) {
    const isUnset = !process.env.NSE_BSE_FEED_URL?.trim();
    const status = isUnset ? ('UNCONFIGURED' as const) : ('FAILED' as const);
    if (isSupabaseAdminConfigured()) {
      await executeSystemIngestionOp('corporate_disclosures_hourly', async (client) => {
        await client.from('monitoring_feed_runs').insert({
          feed_name: 'Scheduled NSE/BSE Disclosure Poller',
          exchange: 'ALL',
          status,
          checked_at: checkedAt,
          new_events_count: 0,
          duplicates_skipped: 0,
          error_message: feedCheck.reason,
        });
      }).catch(() => undefined);
    }
    return {
      checkedAt,
      status,
      newEventsCount: 0,
      duplicatesSkipped: 0,
      errorMessage: feedCheck.reason,
    };
  }

  let fetchedEvents: Array<{
    companyId?: string;
    isin?: string;
    exchange?: ExchangeCode;
    category?: MonitoringEventCategory;
    headline?: string;
    officialSummary?: string;
    publishedDate?: string;
    sourceName?: string;
    filingUrl?: string;
  }> = [];

  try {
    const resp = await fetch(feedCheck.url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      throw new Error(`Feed HTTP ${resp.status}`);
    }
    const json = (await resp.json()) as { events?: unknown[] };
    if (Array.isArray(json.events)) {
      fetchedEvents = json.events as typeof fetchedEvents;
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Feed fetch failed';
    if (isSupabaseAdminConfigured()) {
      await executeSystemIngestionOp('corporate_disclosures_hourly', async (client) => {
        await client.from('monitoring_feed_runs').insert({
          feed_name: 'Scheduled NSE/BSE Disclosure Poller',
          exchange: 'ALL',
          status: 'FAILED',
          checked_at: checkedAt,
          new_events_count: 0,
          duplicates_skipped: 0,
          error_message: errMsg,
        });
      }).catch(() => undefined);
    }
    return {
      checkedAt,
      status: 'FAILED',
      newEventsCount: 0,
      duplicatesSkipped: 0,
      errorMessage: errMsg,
    };
  }

  let newEventsCount = 0;
  let duplicatesSkipped = 0;

  if (isSupabaseAdminConfigured()) {
    await executeSystemIngestionOp('corporate_disclosures_hourly', async (client) => {
      if (fetchedEvents.length > 0) {
        const companiesRes = await client.from('companies').select('id, isin');
        const byIsin = new Map((companiesRes.data ?? []).map((c) => [c.isin, c.id]));
        const existingEventsRes = await client
          .from('corporate_events')
          .select('company_id, dedup_hash');
        const existingHashes = new Set(
          (existingEventsRes.data ?? [])
            .filter((e) => e.dedup_hash)
            .map((e) => `${e.company_id}:${e.dedup_hash}`),
        );

        for (const raw of fetchedEvents) {
          const companyId =
            raw.companyId ?? (raw.isin ? byIsin.get(raw.isin) : undefined);
          const headline = typeof raw.headline === 'string' ? raw.headline.trim() : '';
          const publishedDate =
            typeof raw.publishedDate === 'string' ? raw.publishedDate.slice(0, 10) : '';
          const exchange: ExchangeCode = raw.exchange === 'BSE' ? 'BSE' : 'NSE';
          if (!companyId || !headline || !/^\d{4}-\d{2}-\d{2}$/.test(publishedDate)) {
            continue;
          }
          const category = normalizeCategory(raw.category, 'REGULATORY_FILING');
          const dedupHash = computeAnnouncementDedupHash({
            companyId,
            exchange,
            category,
            headline,
            publishedDate,
          });
          if (existingHashes.has(`${companyId}:${dedupHash}`)) {
            duplicatesSkipped += 1;
            continue;
          }
          existingHashes.add(`${companyId}:${dedupHash}`);
          const summary =
            typeof raw.officialSummary === 'string' && raw.officialSummary.trim()
              ? raw.officialSummary.trim()
              : headline;
          const importance = classifyAnnouncementImportance(category, headline, summary);
          const { error: insErr } = await client.from('corporate_events').insert({
            company_id: companyId,
            exchange,
            event_type:
              category === 'DIVIDEND'
                ? 'DIVIDEND'
                : category === 'QUARTERLY_ANNUAL_RESULTS'
                  ? 'EARNINGS'
                  : category === 'INSIDER_TRANSACTION'
                    ? 'INSIDER_TRADE'
                    : category === 'PROMOTER_PLEDGING'
                      ? 'PLEDGE_CHANGE'
                      : 'REGULATORY_FILING',
            event_category: category,
            importance,
            source_name: raw.sourceName?.trim() || `${exchange} Corporate Filing`,
            published_at: `${publishedDate}T09:00:00.000Z`,
            dedup_hash: dedupHash,
            official_summary: summary,
            headline,
            event_date: publishedDate,
            filing_url: sanitizeExternalFilingUrl(raw.filingUrl),
            materiality:
              importance === 'CRITICAL' || importance === 'HIGH'
                ? 'HIGH'
                : importance === 'LOW'
                  ? 'LOW'
                  : 'NORMAL',
            reviewed: false,
          });
          if (!insErr) {
            newEventsCount += 1;
          } else if (insErr.code === '23505') {
            duplicatesSkipped += 1;
          }
        }
      }

      await client.from('monitoring_feed_runs').insert({
        feed_name: 'Scheduled NSE/BSE Disclosure Poller',
        exchange: 'ALL',
        status: 'OK',
        checked_at: checkedAt,
        new_events_count: newEventsCount,
        duplicates_skipped: duplicatesSkipped,
        error_message: null,
      });
    });
  }

  return {
    checkedAt,
    status: 'OK',
    newEventsCount,
    duplicatesSkipped,
    errorMessage: null,
  };
}
