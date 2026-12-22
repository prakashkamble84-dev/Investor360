import test from 'node:test';
import assert from 'node:assert/strict';
import { PLATFORM_MODULES } from '../config/modules';
import {
  filterModules,
  getModuleById,
  groupModulesByCategory,
  resolveModuleIdFromHash,
} from './routing';

test('PLATFORM_MODULES registers all 16 INVESTOR360 navigation entries including whatsapp-automation and admin-control-centre', () => {
  assert.equal(PLATFORM_MODULES.length, 16);
  assert.equal(PLATFORM_MODULES[0].id, 'dashboard');
  assert.equal(PLATFORM_MODULES[PLATFORM_MODULES.length - 1].id, 'ai-research-reports');
  assert.ok(PLATFORM_MODULES.some((mod) => mod.id === 'data-health'));
  assert.ok(PLATFORM_MODULES.some((mod) => mod.id === 'whatsapp-automation'));
  assert.ok(PLATFORM_MODULES.some((mod) => mod.id === 'admin-control-centre'));
  assert.ok(PLATFORM_MODULES.some((mod) => mod.id === 'backtesting'));
  assert.ok(PLATFORM_MODULES.some((mod) => mod.id === 'smart-assistant'));
  assert.ok(PLATFORM_MODULES.some((mod) => mod.id === 'business-quality'));
  assert.ok(PLATFORM_MODULES.some((mod) => mod.id === 'opportunity-desk'));
});

test('getModuleById returns requested module or falls back to dashboard', () => {
  assert.equal(getModuleById('data-health').title, 'Data Health & Engine');
  assert.equal(getModuleById('whatsapp-automation').title, 'WhatsApp Automation');
  assert.equal(getModuleById('admin-control-centre').title, 'Admin Control Centre');
  assert.equal(getModuleById('backtesting').title, 'Backtesting & Validation');
  assert.equal(getModuleById('smart-assistant').title, 'Smart Investment Assistant');
  assert.equal(getModuleById('opportunity-desk').title, 'Opportunity Desk');
  assert.equal(getModuleById('business-quality').title, 'Business Quality & Management');
  assert.equal(getModuleById('intrinsic-valuation').title, 'Intrinsic Valuation');
  assert.equal(getModuleById('unknown-module').id, 'dashboard');
});

test('groupModulesByCategory groups all 16 modules into 4 logical sections', () => {
  const groups = groupModulesByCategory();
  assert.equal(groups.length, 4);
  const totalCount = groups.reduce((acc, g) => acc + g.items.length, 0);
  assert.equal(totalCount, 16);
});

test('filterModules filters by text query and category', () => {
  const valuationMatches = filterModules('DCF');
  assert.equal(valuationMatches.length, 1);
  assert.equal(valuationMatches[0].id, 'intrinsic-valuation');

  const monitoringMatches = filterModules('', 'Monitoring & AI');
  assert.equal(monitoringMatches.length, 3);
});

test('resolveModuleIdFromHash safely resolves valid hashes and defaults to dashboard', () => {
  assert.equal(resolveModuleIdFromHash('#/financial-analysis'), 'financial-analysis');
  assert.equal(resolveModuleIdFromHash('#/business-quality'), 'business-quality');
  assert.equal(resolveModuleIdFromHash('#screener'), 'screener');
  assert.equal(resolveModuleIdFromHash('#/invalid'), 'dashboard');
});
