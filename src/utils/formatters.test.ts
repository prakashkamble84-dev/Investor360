import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatExchangeIdentifier,
  formatFiscalYearShort,
  formatInrCrores,
  formatInrPerShare,
  formatPercentage,
} from './formatters';

test('formatInrCrores formats Indian numbering system accurately and avoids fabricating missing values', () => {
  assert.equal(formatInrCrores(125430.5), '₹1,25,430.50 Cr');
  assert.equal(formatInrCrores(0), '₹0.00 Cr');
  assert.equal(formatInrCrores(null), '—');
  assert.equal(formatInrCrores(undefined), '—');
  assert.equal(formatInrCrores(Number.NaN), '—');
});

test('formatInrPerShare formats per-share INR figures with tabular precision', () => {
  assert.equal(formatInrPerShare(3425.75), '₹3,425.75');
  assert.equal(formatInrPerShare(null), '—');
});

test('formatPercentage handles signed and unsigned numbers', () => {
  assert.equal(formatPercentage(18.456), '18.46%');
  assert.equal(formatPercentage(12.3, { signed: true }), '+12.30%');
  assert.equal(formatPercentage(-4.1, { signed: true }), '-4.10%');
  assert.equal(formatPercentage(null), '—');
});

test('formatExchangeIdentifier resolves primary NSE/BSE symbol with fallback', () => {
  assert.equal(formatExchangeIdentifier('NSE', 'tcs', '532540'), 'NSE:TCS');
  assert.equal(formatExchangeIdentifier('BSE', 'tcs', '532540'), 'BSE:532540');
  assert.equal(formatExchangeIdentifier('BSE', 'infy', null), 'NSE:INFY');
  assert.equal(formatExchangeIdentifier('NSE', null, null), 'UNASSIGNED');
});

test('formatFiscalYearShort produces Indian FY short notation', () => {
  assert.equal(formatFiscalYearShort(2026), 'FY26');
  assert.equal(formatFiscalYearShort(1900), '—');
});
