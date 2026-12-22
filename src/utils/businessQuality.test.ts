import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CRITERION_DEFINITIONS,
  computeBusinessAndManagementScores,
  sanitizeEvidenceUrl,
  validateSaveAssessmentPayload,
} from './businessQuality.ts';
import { buildDemoCompanyResearchDossier } from './demoCompanyResearch.ts';

test('CRITERION_DEFINITIONS covers all 12 required dimensions with 100% weights per pillar', () => {
  assert.equal(CRITERION_DEFINITIONS.length, 12);
  const businessWeight = CRITERION_DEFINITIONS.filter((c) => c.pillar === 'BUSINESS_QUALITY').reduce(
    (sum, c) => sum + c.weightPct,
    0,
  );
  const mgmtWeight = CRITERION_DEFINITIONS.filter(
    (c) => c.pillar === 'MANAGEMENT_GOVERNANCE',
  ).reduce((sum, c) => sum + c.weightPct, 0);

  assert.equal(businessWeight, 100);
  assert.equal(mgmtWeight, 100);
});

test('insufficient evidence returns null Unavailable scores and never coerces to zero', () => {
  const emptyInputs = new Map();
  const res = computeBusinessAndManagementScores(emptyInputs, [], []);
  assert.equal(res.businessQuality.score, null);
  assert.equal(res.businessQuality.status, 'INSUFFICIENT_EVIDENCE');
  assert.equal(res.managementQuality.score, null);
  assert.equal(res.managementQuality.status, 'INSUFFICIENT_EVIDENCE');

  // Sparse DEMO company (Bharat Precision) also yields null scores
  const sparse = buildDemoCompanyResearchDossier('demo-missing-metrics');
  assert.ok(sparse);
  assert.equal(sparse.businessQuality.score, null);
  assert.equal(sparse.managementQuality.score, null);
  assert.equal(sparse.businessQuality.status, 'INSUFFICIENT_EVIDENCE');
  assert.equal(sparse.managementQuality.status, 'INSUFFICIENT_EVIDENCE');
});

test('governance concerns apply transparent weighted penalty deductions', () => {
  const tcs = buildDemoCompanyResearchDossier('demo-tcs');
  const kpil = buildDemoCompanyResearchDossier('demo-kpil');
  assert.ok(tcs);
  assert.ok(kpil);

  assert.ok(tcs.businessQuality.score !== null && tcs.businessQuality.score >= 80);
  assert.ok(tcs.managementQuality.score !== null && tcs.managementQuality.score >= 85);
  assert.equal(tcs.penaltiesApplied.length, 0);

  // KPIL has 24.8% promoter pledge (-10 pts), WEAK RPTs (-7 pts), MIXED credibility
  assert.ok(kpil.penaltiesApplied.some((p) => p.code === 'ELEVATED_PROMOTER_PLEDGE'));
  assert.ok(kpil.penaltiesApplied.some((p) => p.code === 'ELEVATED_RPT_EXPOSURE'));
  assert.ok(kpil.managementQuality.penaltyDeducted >= 17);
  assert.ok(
    kpil.managementQuality.score !== null &&
      kpil.managementQuality.rawWeightedScore !== null &&
      kpil.managementQuality.score < kpil.managementQuality.rawWeightedScore,
  );
  assert.ok(kpil.governanceRedFlags.length >= 2);
});

test('sanitizeEvidenceUrl allows only http/https URLs and payload validator rejects bad inputs', () => {
  assert.equal(sanitizeEvidenceUrl('https://www.bseindia.com/filing.pdf'), 'https://www.bseindia.com/filing.pdf');
  assert.equal(sanitizeEvidenceUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeEvidenceUrl('data:text/html,<script>'), null);

  assert.throws(
    () =>
      validateSaveAssessmentPayload({
        criteria: [
          {
            key: 'competitive_moat',
            rating: 'STRONG',
            analystNote: null,
            customEvidence: [
              {
                factSummary: 'Verified SEBI filing confirms patent exclusivity through 2030.',
                sourceName: 'Annual Report FY2026',
                sourceDate: '2026-05-15',
                sourceUrl: 'javascript:alert(1)',
                confidenceLevel: 'HIGH',
                isGovernanceRedFlag: false,
              },
            ],
          },
        ],
      }),
    /http:\/\/ or https:\/\//,
  );
});
