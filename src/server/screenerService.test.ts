import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultScreenerFilters } from '../utils/screener';
import {
  createSavedScreen,
  deleteSavedScreen,
  listSavedScreens,
  resetWorkspaceScreensForTesting,
  runScreener,
  ScreenerNotFoundError,
  ScreenerValidationError,
} from './screenerService';
import type { AuthenticatedPrincipal } from './supabaseAdmin';

const userA: AuthenticatedPrincipal = {
  id: '11111111-1111-4111-8111-111111111111',
  email: null,
  provider: 'supabase',
};

const userB: AuthenticatedPrincipal = {
  id: '22222222-2222-4222-8222-222222222222',
  email: null,
  provider: 'supabase',
};

test('runScreener rejects unauthenticated callers and malformed filter queries', async () => {
  await assert.rejects(
    () => runScreener(null, 'demo', {}),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );

  await assert.rejects(
    () => runScreener(userA, 'demo', { roceMinPct: 40, roceMaxPct: 10 }),
    ScreenerValidationError,
  );
});

test('runScreener returns explicit DEMO universe only in demo mode and never fabricates live data', async () => {
  const demoResult = await runScreener(userA, 'demo', createDefaultScreenerFilters('NSE'));
  assert.equal(demoResult.mode, 'demo');
  assert.ok(demoResult.rows.length > 0);
  assert.ok(demoResult.rows.every((r) => r.isDemo === true));

  // Verify live mode never fabricates demo rows when Supabase is unconfigured
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    const liveResult = await runScreener(userA, 'live', createDefaultScreenerFilters('ALL'));
    assert.equal(liveResult.mode, 'live');
    assert.equal(liveResult.rows.length, 0);
    assert.equal(liveResult.databaseConnected, false);
  } finally {
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

test('saved personal screens are strictly isolated per authenticated principal', async () => {
  resetWorkspaceScreensForTesting();

  const saved = await createSavedScreen(userA, {
    name: 'Quality Compounders',
    description: 'ROCE >= 25 and low leverage',
    filterCriteria: {
      ...createDefaultScreenerFilters('NSE'),
      roceMinPct: 25,
      debtToEquityMax: 0.3,
    },
  });

  const userAScreens = await listSavedScreens(userA);
  const userBScreens = await listSavedScreens(userB);
  assert.equal(userAScreens.length, 1);
  assert.equal(userBScreens.length, 0);

  // User B cannot delete User A's screen
  await assert.rejects(
    () => deleteSavedScreen(userB, saved.id),
    ScreenerNotFoundError,
  );

  // User A can delete their own screen
  const deleted = await deleteSavedScreen(userA, saved.id);
  assert.equal(deleted.deleted, true);
  assert.equal((await listSavedScreens(userA)).length, 0);
});
