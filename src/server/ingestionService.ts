import type { ExchangeScope } from '../types/market.ts';
import {
  computeFeedFreshnessStatus,
  isScheduledJobDue,
  parseVerifiedQuoteFeedPayload,
  resolveEffectivePriceTier,
  validateVerifiedFeedUrl,
  type DataFreshnessStatus,
  type IngestionFeedType,
} from '../utils/ingestionEngine.ts';
import { runSystemCorporateDisclosureIngestion } from './monitoringService.ts';
import {
  executeAuthorizedServiceRoleOp,
  executeSystemIngestionOp,
  isSupabaseAdminConfigured,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

export interface IngestionRunReport {
  jobKey: string;
  feedType: IngestionFeedType;
  sourceName: string;
  exchange: ExchangeScope;
  status: 'OK' | 'PARTIAL' | 'FAILED' | 'UNCONFIGURED';
  recordsAttempted: number;
  recordsUpdated: number;
  recordsSkipped: number;
  recordsFailed: number;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string;
}

export interface IngestionStatusResponse {
  databaseConnected: boolean;
  scheduler: {
    running: boolean;
    intervalMinutes: number;
    lastTickAt: string | null;
  };
  sources: Array<{
    sourceKey: string;
    sourceName: string;
    exchange: ExchangeScope;
    dataDomain: IngestionFeedType;
    freshnessStatus: DataFreshnessStatus;
    staleAfterMinutes: number;
    lastSuccessAt: string | null;
    lastAttemptAt: string | null;
    lastError: string | null;
    recordsFresh: number;
    recordsUnavailable: number;
  }>;
  scheduledJobs: Array<{
    jobKey: string;
    description: string;
    intervalMinutes: number;
    enabled: boolean;
    lastRunAt: string | null;
    nextRunAt: string;
    lastStatus: 'PENDING' | 'RUNNING' | 'OK' | 'PARTIAL' | 'FAILED' | 'UNCONFIGURED';
    lastError: string | null;
  }>;
  recentRuns: IngestionRunReport[];
  snapshotCoverage: {
    totalSnapshots: number;
    live: number;
    delayed: number;
    historical: number;
    unavailable: number;
  };
  fetchedAt: string;
}

const DEFAULT_INTERVAL_MINUTES = 60;
const SCHEDULER_POLL_MS = 5 * 60 * 1000;

let schedulerTimer: NodeJS.Timeout | null = null;
let startupTimer: NodeJS.Timeout | null = null;
let schedulerRunning = false;
let schedulerLastTickAt: string | null = null;

export function getConfiguredIngestionIntervalMinutes(): number {
  const raw = Number(process.env.INGESTION_INTERVAL_MINUTES);
  if (!Number.isFinite(raw)) {
    return DEFAULT_INTERVAL_MINUTES;
  }
  return Math.max(15, Math.min(1440, Math.round(raw)));
}

export function getSchedulerHealthSnapshot(): {
  running: boolean;
  intervalMinutes: number;
  lastTickAt: string | null;
} {
  return {
    running: schedulerRunning,
    intervalMinutes: getConfiguredIngestionIntervalMinutes(),
    lastTickAt: schedulerLastTickAt,
  };
}

async function recordIngestionOutcome(run: IngestionRunReport, sourceKey: string, staleAfterMinutes: number, configured: boolean): Promise<void> {
  if (!isSupabaseAdminConfigured()) {
    return;
  }

  await executeSystemIngestionOp(run.jobKey, async (client) => {
    await client
      .from('data_ingestion_runs')
      .insert({
        job_key: run.jobKey,
        feed_type: run.feedType,
        source_name: run.sourceName,
        exchange: run.exchange,
        status: run.status,
        records_attempted: run.recordsAttempted,
        records_updated: run.recordsUpdated,
        records_skipped: run.recordsSkipped,
        records_failed: run.recordsFailed,
        error_message: run.errorMessage,
        started_at: run.startedAt,
        completed_at: run.completedAt,
      })
      .then(() => undefined, () => undefined);

    const existingFreshness = await client
      .from('data_source_freshness')
      .select('last_success_at')
      .eq('source_key', sourceKey)
      .maybeSingle()
      .then((res) => res.data, () => null);

    const lastSuccessAt =
      run.status === 'OK' || run.status === 'PARTIAL'
        ? run.completedAt
        : existingFreshness?.last_success_at ?? null;

    const freshnessStatus = computeFeedFreshnessStatus({
      configured,
      lastSuccessAtIso: lastSuccessAt,
      lastAttemptAtIso: run.completedAt,
      lastError: run.errorMessage,
      staleAfterMinutes,
    });

    await client
      .from('data_source_freshness')
      .upsert(
        {
          source_key: sourceKey,
          source_name: run.sourceName,
          exchange: run.exchange,
          data_domain: run.feedType,
          freshness_status: freshnessStatus,
          stale_after_minutes: staleAfterMinutes,
          last_success_at: lastSuccessAt,
          last_attempt_at: run.completedAt,
          last_error: run.errorMessage,
          records_fresh: run.recordsUpdated,
          records_unavailable: run.recordsFailed,
          updated_at: run.completedAt,
        },
        { onConflict: 'source_key' },
      )
      .then(() => undefined, () => undefined);
  }).catch(() => undefined);
}

async function ingestSingleQuoteFeed(params: {
  sourceKey: string;
  sourceName: string;
  exchange: 'NSE' | 'BSE';
  rawUrl: string | undefined;
}): Promise<IngestionRunReport> {
  const startedAt = new Date().toISOString();
  const urlCheck = validateVerifiedFeedUrl(params.rawUrl);
  const isUnset = !params.rawUrl?.trim();

  if (urlCheck.valid === false) {
    const completedAt = new Date().toISOString();
    const run: IngestionRunReport = {
      jobKey: 'market_quotes_hourly',
      feedType: 'MARKET_QUOTES',
      sourceName: params.sourceName,
      exchange: params.exchange,
      status: isUnset ? 'UNCONFIGURED' : 'FAILED',
      recordsAttempted: 0,
      recordsUpdated: 0,
      recordsSkipped: 0,
      recordsFailed: 0,
      errorMessage: urlCheck.reason,
      startedAt,
      completedAt,
    };
    await recordIngestionOutcome(run, params.sourceKey, 1440, !isUnset);
    return run;
  }

  let rawJson: unknown;
  try {
    const response = await fetch(urlCheck.url, {
      method: 'GET',
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(`Quote feed HTTP ${response.status}`);
    }
    rawJson = await response.json();
  } catch (err) {
    const completedAt = new Date().toISOString();
    const errMsg = err instanceof Error ? err.message : 'Quote feed request failed';
    const run: IngestionRunReport = {
      jobKey: 'market_quotes_hourly',
      feedType: 'MARKET_QUOTES',
      sourceName: params.sourceName,
      exchange: params.exchange,
      status: 'FAILED',
      recordsAttempted: 0,
      recordsUpdated: 0,
      recordsSkipped: 0,
      recordsFailed: 0,
      errorMessage: errMsg,
      startedAt,
      completedAt,
    };

    await recordIngestionOutcome(run, params.sourceKey, 1440, true);
    return run;
  }

  const parsed = parseVerifiedQuoteFeedPayload(rawJson, params.exchange);
  const attempted = parsed.validQuotes.length + parsed.skippedInvalid;
  let updated = 0;
  let skipped = parsed.skippedInvalid;
  let failed = 0;

  if (isSupabaseAdminConfigured() && parsed.validQuotes.length > 0) {
    await executeSystemIngestionOp('market_quotes_hourly', async (client) => {
      const companiesRes = await client
        .from('companies')
        .select('id, isin, nse_symbol, bse_scrip_code')
        .limit(1000);

      const byIsin = new Map<string, string>();
      const byNse = new Map<string, string>();
      const byBse = new Map<string, string>();
      for (const c of companiesRes.data ?? []) {
        if (c.isin) byIsin.set(c.isin.toUpperCase(), c.id);
        if (c.nse_symbol) byNse.set(c.nse_symbol.toUpperCase(), c.id);
        if (c.bse_scrip_code) byBse.set(c.bse_scrip_code.trim(), c.id);
      }

      const nowIso = new Date().toISOString();
      for (const quote of parsed.validQuotes) {
        const companyId =
          (quote.isin ? byIsin.get(quote.isin) : undefined) ??
          (quote.nseSymbol ? byNse.get(quote.nseSymbol) : undefined) ??
          (quote.bseScripCode ? byBse.get(quote.bseScripCode) : undefined);

        if (!companyId) {
          skipped += 1;
          continue;
        }

        const { error: upErr } = await client.from('equity_market_snapshots').upsert(
          {
            company_id: companyId,
            last_price_inr: quote.lastPriceInr,
            market_cap_cr: quote.marketCapCr,
            pe_ratio: quote.peRatio,
            pb_ratio: quote.pbRatio,
            revenue_growth_yoy_pct: quote.revenueGrowthYoYpct,
            profit_growth_yoy_pct: quote.profitGrowthYoYpct,
            price_data_tier: quote.priceDataTier,
            market_data_source: quote.sourceName,
            market_data_updated_at: quote.updatedAt,
            last_ingestion_attempt_at: nowIso,
            last_ingestion_error: null,
          },
          { onConflict: 'company_id' },
        );

        if (upErr) {
          failed += 1;
        } else {
          updated += 1;
        }
      }
    });
  } else {
    skipped += parsed.validQuotes.length;
  }

  const completedAt = new Date().toISOString();
  const status: IngestionRunReport['status'] =
    failed > 0 && updated === 0 ? 'FAILED' : failed > 0 || skipped > 0 ? 'PARTIAL' : 'OK';

  const run: IngestionRunReport = {
    jobKey: 'market_quotes_hourly',
    feedType: 'MARKET_QUOTES',
    sourceName: params.sourceName,
    exchange: params.exchange,
    status,
    recordsAttempted: attempted,
    recordsUpdated: updated,
    recordsSkipped: skipped,
    recordsFailed: failed,
    errorMessage:
      failed > 0 ? `${failed} quote row(s) failed snapshot persistence.` : null,
    startedAt,
    completedAt,
  };

  await recordIngestionOutcome(run, params.sourceKey, 1440, true);
  return run;
}

export async function runMarketQuotesIngestion(): Promise<IngestionRunReport[]> {
  const [nseRun, bseRun] = await Promise.all([
    ingestSingleQuoteFeed({
      sourceKey: 'nse_market_quotes',
      sourceName: 'NSE Verified Market Quotes Feed',
      exchange: 'NSE',
      rawUrl: process.env.NSE_QUOTE_FEED_URL,
    }),
    ingestSingleQuoteFeed({
      sourceKey: 'bse_market_quotes',
      sourceName: 'BSE Verified Market Quotes Feed',
      exchange: 'BSE',
      rawUrl: process.env.BSE_QUOTE_FEED_URL,
    }),
  ]);
  return [nseRun, bseRun];
}

export async function runCorporateDisclosuresIngestionJob(): Promise<IngestionRunReport> {
  const startedAt = new Date().toISOString();
  const configured = Boolean(process.env.NSE_BSE_FEED_URL?.trim());
  const result = await runSystemCorporateDisclosureIngestion();
  const completedAt = new Date().toISOString();

  const run: IngestionRunReport = {
    jobKey: 'corporate_disclosures_hourly',
    feedType: 'CORPORATE_DISCLOSURES',
    sourceName: 'NSE/BSE Verified Corporate Disclosures Feed',
    exchange: 'ALL',
    status: result.status,
    recordsAttempted: result.newEventsCount + result.duplicatesSkipped,
    recordsUpdated: result.newEventsCount,
    recordsSkipped: result.duplicatesSkipped,
    recordsFailed: result.status === 'FAILED' ? 1 : 0,
    errorMessage: result.errorMessage,
    startedAt,
    completedAt,
  };

  await recordIngestionOutcome(run, 'corporate_disclosures', 1440, configured);
  return run;
}

async function ensurePersistentJobRows(intervalMinutes: number): Promise<void> {
  if (!isSupabaseAdminConfigured()) return;
  const nowIso = new Date().toISOString();

  await executeSystemIngestionOp('scheduler_bootstrap', async (client) => {
    const jobs = [
      {
        job_key: 'market_quotes_hourly',
        description: 'Verified NSE & BSE equity quote ingestion with freshness classification',
        interval_minutes: intervalMinutes,
        enabled: true,
        next_run_at: nowIso,
      },
      {
        job_key: 'corporate_disclosures_hourly',
        description: 'Scheduled NSE & BSE corporate announcement ingestion and deduplication',
        interval_minutes: intervalMinutes,
        enabled: true,
        next_run_at: nowIso,
      },
    ];

    for (const job of jobs) {
      await client
        .from('scheduled_jobs')
        .upsert(job, { onConflict: 'job_key', ignoreDuplicates: true })
        .then(() => undefined, () => undefined);
    }
  }).catch(() => undefined);
}

export async function runVerifiedIngestionCycle(options?: {
  force?: boolean;
  jobKey?: string;
}): Promise<{ runs: IngestionRunReport[]; executedJobs: string[] }> {
  const intervalMinutes = getConfiguredIngestionIntervalMinutes();
  const force = Boolean(options?.force);
  const filterKey = options?.jobKey?.trim() || null;

  if (!isSupabaseAdminConfigured()) {
    const runs: IngestionRunReport[] = [];
    if (!filterKey || filterKey === 'market_quotes_hourly') {
      runs.push(...(await runMarketQuotesIngestion()));
    }
    if (!filterKey || filterKey === 'corporate_disclosures_hourly') {
      runs.push(await runCorporateDisclosuresIngestionJob());
    }
    return { runs, executedJobs: runs.map((r) => r.jobKey) };
  }

  await ensurePersistentJobRows(intervalMinutes);

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const leaseUntilIso = new Date(nowMs + 5 * 60_000).toISOString();
  const nextRunIso = new Date(nowMs + intervalMinutes * 60_000).toISOString();

  const dueKeys = await executeSystemIngestionOp('scheduler_poll', async (client) => {
    const res = await client.from('scheduled_jobs').select('*');
    if (res.error || !res.data) {
      return force
        ? ['market_quotes_hourly', 'corporate_disclosures_hourly']
        : [];
    }
    return res.data
      .filter((row) => !filterKey || row.job_key === filterKey)
      .filter((row) =>
        force
          ? row.enabled
          : isScheduledJobDue(row.next_run_at, row.lock_until, row.enabled, nowMs),
      )
      .map((row) => row.job_key);
  }).catch(() => (force ? ['market_quotes_hourly', 'corporate_disclosures_hourly'] : []));

  const runs: IngestionRunReport[] = [];
  const executedJobs: string[] = [];

  for (const jobKey of dueKeys) {
    let leased = !isSupabaseAdminConfigured();
    if (isSupabaseAdminConfigured()) {
      leased = await executeSystemIngestionOp(jobKey, async (client) => {
        const nowIso = new Date(nowMs).toISOString();
        const claim = await client
          .from('scheduled_jobs')
          .update({ last_status: 'RUNNING', lock_until: leaseUntilIso })
          .eq('job_key', jobKey)
          .or(`lock_until.is.null,lock_until.lt.${nowIso}`)
          .select('job_key');
        return Boolean(!claim.error && claim.data && claim.data.length > 0);
      }).catch(() => false);
    }
    if (!leased) continue;

    let jobRuns: IngestionRunReport[] = [];
    if (jobKey === 'market_quotes_hourly') {
      jobRuns = await runMarketQuotesIngestion();
    } else if (jobKey === 'corporate_disclosures_hourly') {
      jobRuns = [await runCorporateDisclosuresIngestionJob()];
    }

    runs.push(...jobRuns);
    executedJobs.push(jobKey);

    const hasFailed = jobRuns.some((r) => r.status === 'FAILED');
    const allUnconfigured =
      jobRuns.length > 0 && jobRuns.every((r) => r.status === 'UNCONFIGURED');
    const hasPartial = jobRuns.some((r) => r.status === 'PARTIAL');
    const jobStatus = allUnconfigured
      ? 'UNCONFIGURED'
      : hasFailed
        ? 'FAILED'
        : hasPartial
          ? 'PARTIAL'
          : 'OK';
    const jobError =
      jobRuns
        .map((r) => r.errorMessage)
        .filter((e): e is string => Boolean(e))
        .join(' | ') || null;

    await executeSystemIngestionOp(jobKey, async (client) => {
      await client
        .from('scheduled_jobs')
        .update({
          last_run_at: nowIso,
          next_run_at: nextRunIso,
          last_status: jobStatus,
          last_error: jobError,
          lock_until: null,
        })
        .eq('job_key', jobKey);
    }).catch(() => undefined);
  }

  schedulerLastTickAt = nowIso;
  return { runs, executedJobs };
}

export async function getIngestionStatus(
  principal: AuthenticatedPrincipal | null | undefined,
): Promise<IngestionStatusResponse> {
  if (!principal || !principal.id?.trim()) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  const scheduler = getSchedulerHealthSnapshot();
  const baseEmpty: IngestionStatusResponse = {
    databaseConnected: false,
    scheduler,
    sources: [],
    scheduledJobs: [],
    recentRuns: [],
    snapshotCoverage: {
      totalSnapshots: 0,
      live: 0,
      delayed: 0,
      historical: 0,
      unavailable: 0,
    },
    fetchedAt: new Date().toISOString(),
  };

  if (!isSupabaseAdminConfigured()) {
    return baseEmpty;
  }

  return executeAuthorizedServiceRoleOp(principal, async (client) => {
    const [sourcesRes, jobsRes, runsRes, snapshotsRes] = await Promise.all([
      client.from('data_source_freshness').select('*').order('source_key', { ascending: true }),
      client.from('scheduled_jobs').select('*').order('job_key', { ascending: true }),
      client
        .from('data_ingestion_runs')
        .select('*')
        .order('started_at', { ascending: false })
        .limit(20),
      client
        .from('equity_market_snapshots')
        .select('last_price_inr, price_data_tier, market_data_updated_at')
        .limit(1000),
    ]);

    const nowMs = Date.now();
    const coverage = {
      totalSnapshots: (snapshotsRes.data ?? []).length,
      live: 0,
      delayed: 0,
      historical: 0,
      unavailable: 0,
    };

    for (const snap of snapshotsRes.data ?? []) {
      const price = snap.last_price_inr === null ? null : Number(snap.last_price_inr);
      const effective = resolveEffectivePriceTier(
        snap.price_data_tier,
        price,
        snap.market_data_updated_at,
        nowMs,
      );
      if (effective === 'LIVE') coverage.live += 1;
      else if (effective === 'DELAYED') coverage.delayed += 1;
      else if (effective === 'HISTORICAL') coverage.historical += 1;
      else coverage.unavailable += 1;
    }

    return {
      databaseConnected: !jobsRes.error && !runsRes.error,
      scheduler,
      sources: (sourcesRes.data ?? []).map((s) => ({
        sourceKey: s.source_key,
        sourceName: s.source_name,
        exchange: s.exchange,
        dataDomain: s.data_domain,
        freshnessStatus: s.freshness_status,
        staleAfterMinutes: s.stale_after_minutes,
        lastSuccessAt: s.last_success_at,
        lastAttemptAt: s.last_attempt_at,
        lastError: s.last_error,
        recordsFresh: s.records_fresh,
        recordsUnavailable: s.records_unavailable,
      })),
      scheduledJobs: (jobsRes.data ?? []).map((j) => ({
        jobKey: j.job_key,
        description: j.description,
        intervalMinutes: j.interval_minutes,
        enabled: j.enabled,
        lastRunAt: j.last_run_at,
        nextRunAt: j.next_run_at,
        lastStatus: j.last_status,
        lastError: j.last_error,
      })),
      recentRuns: (runsRes.data ?? []).map((r) => ({
        jobKey: r.job_key,
        feedType: r.feed_type,
        sourceName: r.source_name,
        exchange: r.exchange,
        status: r.status,
        recordsAttempted: r.records_attempted,
        recordsUpdated: r.records_updated,
        recordsSkipped: r.records_skipped,
        recordsFailed: r.records_failed,
        errorMessage: r.error_message,
        startedAt: r.started_at,
        completedAt: r.completed_at,
      })),
      snapshotCoverage: coverage,
      fetchedAt: new Date().toISOString(),
    };
  });
}

export async function triggerManualIngestion(
  principal: AuthenticatedPrincipal | null | undefined,
  jobKey?: string,
): Promise<{ runs: IngestionRunReport[]; status: IngestionStatusResponse }> {
  if (!principal || !principal.id?.trim()) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  const result = await runVerifiedIngestionCycle({ force: true, jobKey });
  const status = await getIngestionStatus(principal);
  return { runs: result.runs, status };
}

export function startPersistentDataScheduler(): void {
  if (schedulerTimer) {
    return;
  }
  schedulerRunning = true;

  const runTick = () => {
    if (!isSupabaseAdminConfigured()) {
      schedulerLastTickAt = new Date().toISOString();
      return;
    }
    void runVerifiedIngestionCycle({ force: false }).catch((err) => {
      console.error('Persistent financial-data scheduler tick failed:', err);
    });
  };

  startupTimer = setTimeout(runTick, 1500);
  if (typeof startupTimer.unref === 'function') {
    startupTimer.unref();
  }

  schedulerTimer = setInterval(runTick, SCHEDULER_POLL_MS);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
}

export function stopPersistentDataSchedulerForTesting(): void {
  if (startupTimer) {
    clearTimeout(startupTimer);
    startupTimer = null;
  }
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  schedulerRunning = false;
  schedulerLastTickAt = null;
}
