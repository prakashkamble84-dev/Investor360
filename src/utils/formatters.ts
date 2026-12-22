import type { ExchangeCode } from '../types/market';

const indianNumberFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats an amount in INR Crores using the Indian numbering system (en-IN).
 * Returns an em-dash for null/undefined/non-finite inputs rather than fabricating zero.
 */
export function formatInrCrores(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `₹${indianNumberFormatter.format(value)} Cr`;
}

/**
 * Formats a per-share price or intrinsic value in INR.
 */
export function formatInrPerShare(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `₹${indianNumberFormatter.format(value)}`;
}

/**
 * Formats a percentage metric with explicit sign option and 2 decimal places.
 */
export function formatPercentage(
  value: number | null | undefined,
  options: { signed?: boolean } = {},
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const formatted = `${Math.abs(value).toFixed(2)}%`;
  if (value < 0) {
    return `-${formatted}`;
  }
  if (options.signed && value > 0) {
    return `+${formatted}`;
  }
  return formatted;
}

/**
 * Formats a canonical NSE or BSE exchange ticker display string.
 */
export function formatExchangeIdentifier(
  exchange: ExchangeCode,
  nseSymbol: string | null,
  bseScripCode: string | null,
): string {
  const cleanNse = nseSymbol?.trim().toUpperCase() || null;
  const cleanBse = bseScripCode?.trim() || null;

  if (exchange === 'NSE' && cleanNse) {
    return `NSE:${cleanNse}`;
  }
  if (exchange === 'BSE' && cleanBse) {
    return `BSE:${cleanBse}`;
  }
  if (cleanNse) {
    return `NSE:${cleanNse}`;
  }
  if (cleanBse) {
    return `BSE:${cleanBse}`;
  }
  return 'UNASSIGNED';
}

/**
 * Normalizes an Indian fiscal year label (e.g., 2025 -> FY25).
 */
export function formatFiscalYearShort(yearEnding: number): string {
  if (!Number.isInteger(yearEnding) || yearEnding < 1950 || yearEnding > 2100) {
    return '—';
  }
  const suffix = String(yearEnding).slice(-2);
  return `FY${suffix}`;
}
