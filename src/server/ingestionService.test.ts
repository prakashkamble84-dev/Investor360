import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getIngestionStatus,
  runVerifiedIngestionCycle,
  stopPersistentDataSchedulerForTesting,
  triggerManualIngestion,
} from './ingestionService';

test('getIngestionStatus and triggerManualIngestion fail closed for unauthenticated callers', async () => {
  await assert.rejects(() => getIngestionStatus(null), /UNAUTHORIZED_SERVICE_ROLE_ACCESS/);
  await assert.rejects(() => triggerManualIngestion(null), /UNAUTHORIZED_SERVICE_ROLE_ACCESS/);
});

test('runVerifiedIngestionCycle reports UNCONFIGURED honestly when feeds are unset without fabricating prices', async () => {
  const savedNse = process.env.NSE_QUOTE_FEED_URL;
  const savedBse = process.env.BSE_QUOTE_FEED_URL;
  const savedDisc = process.env.NSE_BSE_FEED_URL;
  const savedSupaUrl = process.env.SUPABASE_URL;
  const savedSupaKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  delete process.env.NSE_QUOTE_FEED_URL;
  delete process.env.BSE_QUOTE_FEED_URL;
  delete process.env.NSE_BSE_FEED_URL;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    const result = await runVerifiedIngestionCycle({ force: true });
    assert.equal(result.runs.length, 3);
    for (const run of result.runs) {
      assert.equal(run.status, 'UNCONFIGURED');
      assert.equal(run.recordsUpdated, 0);
      assert.ok(run.errorMessage);
    }
  } finally {
    stopPersistentDataSchedulerForTesting();
    if (savedNse !== undefined) process.env.NSE_QUOTE_FEED_URL = savedNse;
    if (savedBse !== undefined) process.env.BSE_QUOTE_FEED_URL = savedBse;
    if (savedDisc !== undefined) process.env.NSE_BSE_FEED_URL = savedDisc;
    if (savedSupaUrl !== undefined) process.env.SUPABASE_URL = savedSupaUrl;
    if (savedSupaKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = savedSupaKey;
  }
});
