import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getMonitoringWorkspace,
  markAllAnnouncementsRead,
  resetMonitoringStoreForTesting,
  runCorporateMonitoringScan,
  setAnnouncementReadStatus,
  toggleWatchlistCompany,
  updateAlertPreferences,
} from './monitoringService';

const userA = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.com', provider: 'supabase' as const };
const userB = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.com', provider: 'supabase' as const };

test('monitoringService enforces principal auth', async () => {
  await assert.rejects(
    () => getMonitoringWorkspace(null, 'demo'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
});

test('monitoringService isolates watchlists, read state, and preferences per user', async () => {
  resetMonitoringStoreForTesting();

  await updateAlertPreferences(userA, 'demo', {
    monitorPortfolioHoldings: true,
    monitorWatchlist: false,
    minImportance: 'HIGH',
    enabledCategories: ['PROMOTER_PLEDGING', 'AUDITOR_GOVERNANCE'],
    notifyOnlyMaterialChanges: true,
    scanIntervalMinutes: 30,
  });
  await toggleWatchlistCompany(userA, 'demo', 'demo-kpil', true);
  await setAnnouncementReadStatus(userA, 'demo', 'demo-mon-1', true);

  const wsA = await getMonitoringWorkspace(userA, 'demo');
  const wsB = await getMonitoringWorkspace(userB, 'demo');

  assert.equal(wsA.preferences.minImportance, 'HIGH');
  assert.equal(wsB.preferences.minImportance, 'LOW');
  assert.equal(wsA.companies.find((c) => c.id === 'demo-kpil')?.isWatchlist, true);
  assert.equal(wsB.companies.find((c) => c.id === 'demo-kpil')?.isWatchlist, false);
  assert.equal(wsA.announcements.find((a) => a.id === 'demo-mon-1')?.isRead, true);
  assert.equal(wsB.announcements.find((a) => a.id === 'demo-mon-1')?.isRead, false);
});

test('runCorporateMonitoringScan deduplicates DEMO batch and live mode never fabricates filings', async () => {
  resetMonitoringStoreForTesting();

  const scan1 = await runCorporateMonitoringScan(userA, 'demo');
  assert.equal(scan1.status, 'OK');
  assert.equal(scan1.newEventsCount, 1);
  assert.equal(scan1.duplicatesSkipped, 1);

  const scan2 = await runCorporateMonitoringScan(userA, 'demo');
  assert.equal(scan2.newEventsCount, 0);
  assert.equal(scan2.duplicatesSkipped, 2);

  await markAllAnnouncementsRead(userA, 'demo');
  const wsAfterReadAll = await getMonitoringWorkspace(userA, 'demo');
  assert.equal(wsAfterReadAll.summary.unreadCount, 0);

  const liveWs = await getMonitoringWorkspace(userA, 'live');
  assert.equal(liveWs.announcements.length, 0);
  assert.equal(liveWs.feedStatus, 'UNCONFIGURED');
});
