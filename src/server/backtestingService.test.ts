import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendPublishedIdeaThesisRevision,
  BacktestGeminiNotConfiguredError,
  BacktestValidationError,
  closePaperPortfolioPosition,
  createPaperPortfolioPosition,
  executeStrategyBacktest,
  explainBacktestWithGemini,
  getBacktestingWorkspace,
  resetBacktestingStoreForTesting,
  transitionStrategyApproval,
} from './backtestingService.ts';
import type { AuthenticatedPrincipal } from './supabaseAdmin.ts';

const OWNER: AuthenticatedPrincipal = {
  id: '00000000-0000-0000-0000-000000000099',
  email: 'owner@investor360.test',
  provider: 'supabase',
};

test('backtestingService rejects unauthenticated access across all endpoints', async () => {
  await assert.rejects(() => getBacktestingWorkspace(null, 'demo'), /UNAUTHORIZED_SERVICE_ROLE_ACCESS/);
  await assert.rejects(() => executeStrategyBacktest(undefined, 'live', {}), /UNAUTHORIZED_SERVICE_ROLE_ACCESS/);
  await assert.rejects(
    () =>
      transitionStrategyApproval(null, 'demo', 'LONG_TERM_COMPOUNDERS', {
        status: 'APPROVED_ACTIVE',
        rationale: 'Attempting unauthorized activation',
      }),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
  assert.throws(
    () =>
      createPaperPortfolioPosition(null, 'demo', {
        strategyCategory: 'LONG_TERM_COMPOUNDERS',
        symbol: 'TCS',
        companyName: 'TCS',
        entryPriceInr: 3900,
        quantity: 10,
      }),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
});

test('live mode refuses to fabricate backtests when historical DB is unconfigured and blocks activation', async () => {
  resetBacktestingStoreForTesting();
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    const liveRun = await executeStrategyBacktest(OWNER, 'live', {
      strategyCategory: 'UNDERVALUED',
    });
    assert.equal(liveRun.dataStatus, 'INSUFFICIENT_DATA');
    assert.equal(liveRun.equityCurve.length, 0);
    assert.ok(liveRun.validationFlags.some((f) => f.code === 'INSUFFICIENT_DATA'));

    await assert.rejects(
      () =>
        transitionStrategyApproval(OWNER, 'live', 'UNDERVALUED', {
          status: 'APPROVED_ACTIVE',
          rationale: 'Trying to activate an unvalidated live strategy with zero history.',
          overrideAccepted: true,
        }),
      BacktestValidationError,
    );
  } finally {
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

test('demo workspace separates backtests, paper portfolio, and thesis revisions and handles unset GEMINI_API_KEY honestly', async () => {
  resetBacktestingStoreForTesting();
  const prevGemini = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  try {
    const ws = await getBacktestingWorkspace(OWNER, 'demo');
    assert.equal(ws.backtestRuns.length, 1);
    assert.equal(ws.backtestRuns[0]!.dataStatus, 'DEMO_SAMPLE');
    assert.equal(ws.paperPortfolio.length, 0);

    // Paper portfolio position lifecycle
    const pos = createPaperPortfolioPosition(OWNER, 'demo', {
      strategyCategory: 'DIVIDEND',
      symbol: 'ITC',
      companyName: 'ITC Limited',
      entryPriceInr: 420,
      quantity: 100,
    });
    assert.equal(pos.trackType, 'PAPER_PORTFOLIO');
    const closed = closePaperPortfolioPosition(OWNER, 'demo', pos.id, 462);
    assert.equal(closed.status, 'CLOSED');
    assert.equal(closed.realizedReturnPct, 10);

    // Append-only thesis revision
    const rev = appendPublishedIdeaThesisRevision(OWNER, 'demo', 'idea_1', {
      revisionNote: 'Quarterly margin expansion intact; holding thesis unchanged.',
    });
    assert.ok(rev.id.startsWith('rev_'));

    // Gemini explainer fails honestly when GEMINI_API_KEY is unset
    await assert.rejects(
      () => explainBacktestWithGemini(OWNER, 'demo', ws.backtestRuns[0]!.id),
      BacktestGeminiNotConfiguredError,
    );
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
  }
});
