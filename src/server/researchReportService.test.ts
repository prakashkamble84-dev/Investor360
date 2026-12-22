import assert from 'node:assert/strict';
import test from 'node:test';
import {
  askResearchAssistant,
  deleteSavedResearchReport,
  generateAndSaveResearchReport,
  getResearchReportsWorkspace,
  getSavedReportPdf,
  ReportGeminiNotConfiguredError,
  resetResearchReportsStoreForTesting,
} from './researchReportService.ts';
import type { AuthenticatedPrincipal } from './supabaseAdmin.ts';

const alice: AuthenticatedPrincipal = {
  id: '11111111-1111-4111-8111-111111111111',
  email: null,
  provider: 'supabase',
};

const bob: AuthenticatedPrincipal = {
  id: '22222222-2222-4222-8222-222222222222',
  email: null,
  provider: 'supabase',
};

test('getResearchReportsWorkspace requires authenticated principal', async () => {
  await assert.rejects(
    () => getResearchReportsWorkspace(null, 'demo'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );
});

test('generateAndSaveResearchReport saves, renders PDF, isolates per principal, and deletes cleanly', async () => {
  resetResearchReportsStoreForTesting();

  const generated = await generateAndSaveResearchReport(alice, 'demo', {
    companyId: 'demo-tcs',
    accountingBasis: 'CONSOLIDATED',
    includeAiSynthesis: false,
  });

  assert.equal(generated.report.companyId, 'demo-tcs');
  assert.equal(generated.report.document.sections.length, 14);
  assert.equal(generated.savedReports.length, 1);

  const pdfRes = await getSavedReportPdf(alice, 'demo', generated.report.id);
  assert.equal(pdfRes.pdfBuffer.subarray(0, 5).toString('utf8'), '%PDF-');
  assert.ok(pdfRes.filename.endsWith('.pdf'));

  // Principal isolation: Bob cannot see or download Alice's saved report
  const bobWs = await getResearchReportsWorkspace(bob, 'demo', 'demo-tcs');
  assert.equal(bobWs.savedReports.length, 0);
  await assert.rejects(
    () => getSavedReportPdf(bob, 'demo', generated.report.id),
    /not found/i,
  );

  const deleted = await deleteSavedResearchReport(alice, 'demo', generated.report.id);
  assert.equal(deleted.savedReports.length, 0);
});

test('askResearchAssistant fails honestly with ReportGeminiNotConfiguredError when GEMINI_API_KEY is unset', async () => {
  const prev = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    await assert.rejects(
      () =>
        askResearchAssistant(alice, 'demo', {
          companyId: 'demo-tcs',
          accountingBasis: 'CONSOLIDATED',
          question: 'Summarize competitive moat and valuation margin of safety.',
        }),
      ReportGeminiNotConfiguredError,
    );
  } finally {
    if (prev !== undefined) process.env.GEMINI_API_KEY = prev;
  }
});
