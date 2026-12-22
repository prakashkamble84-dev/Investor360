import type { ExchangeCode, ExchangeScope } from '../types/market.ts';
import type { PriceDataTier } from '../types/screener.ts';

export type IngestionFeedType =
  | 'MARKET_QUOTES'
  | 'FINANCIAL_STATEMENTS'
  | 'SHAREHOLDING'
  | 'CORPORATE_DISCLOSURES';

export type DataFreshnessStatus =
  | 'FRESH'
  | 'DELAYED'
  | 'STALE'
  | 'FAILED'
  | 'UNAVAILABLE'
  | 'UNCONFIGURED';

export interface VerifiedQuoteRecord {
  isin: string | null;
  nseSymbol: string | null;
  bseScripCode: string | null;
  exchange: ExchangeCode;
  lastPriceInr: number;
  marketCapCr: number | null;
  peRatio: number | null;
  pbRatio: number | null;
  revenueGrowthYoYpct: number | null;
  profitGrowthYoYpct: number | null;
  priceDataTier: PriceDataTier;
  sourceName: string;
  updatedAt: string;
}

export interface VerifiedQuoteParseResult {
  validQuotes: VerifiedQuoteRecord[];
  skippedInvalid: number;
}

const LIVE_MAX_AGE_MINUTES = 15;
const DELAYED_MAX_AGE_MINUTES = 24 * 60;
const FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;

export function isBlockedInternalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host === '0:0:0:0:0:0:0:1' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  // Block IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or URL-normalized ::ffff:7f00:1) and IPv4-compatible IPv6
  if (
    host.startsWith('::ffff:') ||
    host.includes(':ffff:') ||
    /^0:0:0:0:0:ffff:/i.test(host) ||
    /^::\d+\.\d+\.\d+\.\d+$/.test(host)
  ) {
    return true;
  }
  // Block integer-only or hex-only numeric IP literals (e.g. 2130706433, 0x7f000001)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/.test(host)) {
    return true;
  }
  if (
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    host.startsWith('0.') ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80:')
  ) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
    return true;
  }
  return false;
}

export function validateVerifiedFeedUrl(
  rawUrl: string | undefined | null,
): { valid: true; url: string } | { valid: false; reason: string } {
  const trimmed = rawUrl?.trim() ?? '';
  if (!trimmed) {
    return { valid: false, reason: 'Feed URL is not configured.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Feed URL is not a valid URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Feed URL must use HTTPS.' };
  }
  if (isBlockedInternalHostname(parsed.hostname)) {
    return { valid: false, reason: 'Blocked private, loopback, or metadata feed endpoint.' };
  }
  return { valid: true, url: parsed.toString() };
}

/**
 * Ensures missing, invalid, undated, or stale prices NEVER masquerade as 'LIVE'.
 */
export function resolveEffectivePriceTier(
  rawTier: unknown,
  price: number | null,
  updatedAtIso: string | null | undefined,
  nowMs = Date.now(),
): PriceDataTier {
  if (price === null || !Number.isFinite(price) || price <= 0) {
    return 'UNAVAILABLE';
  }

  const normalizedRaw =
    rawTier === 'LIVE' || rawTier === 'DELAYED' || rawTier === 'HISTORICAL' || rawTier === 'UNAVAILABLE'
      ? rawTier
      : 'HISTORICAL';

  if (normalizedRaw === 'UNAVAILABLE') {
    return 'UNAVAILABLE';
  }

  if (!updatedAtIso) {
    return 'HISTORICAL';
  }

  const updatedMs = Date.parse(updatedAtIso);
  if (Number.isNaN(updatedMs) || updatedMs > nowMs + FUTURE_CLOCK_SKEW_MS) {
    return 'HISTORICAL';
  }

  const ageMinutes = (nowMs - updatedMs) / 60_000;

  if (normalizedRaw === 'LIVE') {
    if (ageMinutes <= LIVE_MAX_AGE_MINUTES) return 'LIVE';
    if (ageMinutes <= DELAYED_MAX_AGE_MINUTES) return 'DELAYED';
    return 'HISTORICAL';
  }

  if (normalizedRaw === 'DELAYED') {
    if (ageMinutes <= DELAYED_MAX_AGE_MINUTES) return 'DELAYED';
    return 'HISTORICAL';
  }

  return 'HISTORICAL';
}

export function toDashboardPriceStatus(
  tier: PriceDataTier,
): 'live' | 'delayed' | 'historical' | 'unavailable' {
  switch (tier) {
    case 'LIVE':
      return 'live';
    case 'DELAYED':
      return 'delayed';
    case 'HISTORICAL':
      return 'historical';
    default:
      return 'unavailable';
  }
}

export function computeFeedFreshnessStatus(params: {
  configured: boolean;
  lastSuccessAtIso: string | null;
  lastAttemptAtIso: string | null;
  lastError: string | null;
  staleAfterMinutes: number;
  nowMs?: number;
}): DataFreshnessStatus {
  const nowMs = params.nowMs ?? Date.now();
  if (!params.configured) {
    return 'UNCONFIGURED';
  }

  const successMs = params.lastSuccessAtIso ? Date.parse(params.lastSuccessAtIso) : Number.NaN;
  const attemptMs = params.lastAttemptAtIso ? Date.parse(params.lastAttemptAtIso) : Number.NaN;

  if (
    params.lastError &&
    (Number.isNaN(successMs) || (!Number.isNaN(attemptMs) && attemptMs >= successMs))
  ) {
    return 'FAILED';
  }

  if (Number.isNaN(successMs)) {
    return 'UNAVAILABLE';
  }

  const ageMinutes = (nowMs - successMs) / 60_000;
  if (ageMinutes > params.staleAfterMinutes) {
    return 'STALE';
  }
  if (ageMinutes > Math.min(30, params.staleAfterMinutes / 4)) {
    return 'DELAYED';
  }
  return 'FRESH';
}

export function isScheduledJobDue(
  nextRunAtIso: string | null | undefined,
  lockUntilIso: string | null | undefined,
  enabled: boolean,
  nowMs = Date.now(),
): boolean {
  if (!enabled) {
    return false;
  }
  if (lockUntilIso) {
    const lockMs = Date.parse(lockUntilIso);
    if (!Number.isNaN(lockMs) && lockMs > nowMs) {
      return false;
    }
  }
  if (!nextRunAtIso) {
    return true;
  }
  const nextMs = Date.parse(nextRunAtIso);
  if (Number.isNaN(nextMs)) {
    return true;
  }
  return nextMs <= nowMs;
}

function finiteOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function parseVerifiedQuoteFeedPayload(
  rawJson: unknown,
  defaultExchange: ExchangeScope = 'ALL',
  nowMs = Date.now(),
): VerifiedQuoteParseResult {
  const rawList = Array.isArray(rawJson)
    ? rawJson
    : rawJson && typeof rawJson === 'object' && Array.isArray((rawJson as { quotes?: unknown[] }).quotes)
      ? (rawJson as { quotes: unknown[] }).quotes
      : [];

  const validQuotes: VerifiedQuoteRecord[] = [];
  let skippedInvalid = 0;

  for (const item of rawList) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      skippedInvalid += 1;
      continue;
    }
    const row = item as Record<string, unknown>;
    const isin = typeof row.isin === 'string' && row.isin.trim() ? row.isin.trim().toUpperCase() : null;
    const nseSymbol =
      typeof row.nseSymbol === 'string' && row.nseSymbol.trim()
        ? row.nseSymbol.trim().toUpperCase()
        : typeof row.symbol === 'string' && row.symbol.trim()
          ? row.symbol.trim().toUpperCase()
          : null;
    const bseScripCode =
      typeof row.bseScripCode === 'string' && row.bseScripCode.trim()
        ? row.bseScripCode.trim()
        : null;

    if (!isin && !nseSymbol && !bseScripCode) {
      skippedInvalid += 1;
      continue;
    }

    const price = finiteOrNull(row.lastPriceInr ?? row.price);
    const updatedAtRaw =
      typeof row.updatedAt === 'string' && row.updatedAt.trim()
        ? row.updatedAt.trim()
        : typeof row.timestamp === 'string' && row.timestamp.trim()
          ? row.timestamp.trim()
          : '';
    const updatedAtMs = updatedAtRaw ? Date.parse(updatedAtRaw) : Number.NaN;

    if (price === null || price <= 0 || Number.isNaN(updatedAtMs)) {
      skippedInvalid += 1;
      continue;
    }

    const exchange: ExchangeCode =
      row.exchange === 'BSE'
        ? 'BSE'
        : row.exchange === 'NSE'
          ? 'NSE'
          : defaultExchange === 'BSE'
            ? 'BSE'
            : 'NSE';

    const updatedAtIso = new Date(updatedAtMs).toISOString();
    const effectiveTier = resolveEffectivePriceTier(
      row.priceDataTier ?? row.tier ?? 'LIVE',
      price,
      updatedAtIso,
      nowMs,
    );

    const sourceName =
      typeof row.sourceName === 'string' && row.sourceName.trim()
        ? row.sourceName.trim().slice(0, 120)
        : `${exchange} Verified Quote Feed`;

    validQuotes.push({
      isin,
      nseSymbol,
      bseScripCode,
      exchange,
      lastPriceInr: Number(price.toFixed(2)),
      marketCapCr: finiteOrNull(row.marketCapCr),
      peRatio: finiteOrNull(row.peRatio),
      pbRatio: finiteOrNull(row.pbRatio),
      revenueGrowthYoYpct: finiteOrNull(row.revenueGrowthYoYpct),
      profitGrowthYoYpct: finiteOrNull(row.profitGrowthYoYpct),
      priceDataTier: effectiveTier,
      sourceName,
      updatedAt: updatedAtIso,
    });
  }

  return { validQuotes, skippedInvalid };
}
