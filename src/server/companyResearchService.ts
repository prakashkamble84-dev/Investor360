import crypto from 'node:crypto';
import { Type } from '@google/genai';
import type { DashboardDataMode } from '../types/market.ts';
import type {
  AiResearchInterpretation,
  CompanyResearchDossierResponse,
  CriterionRating,
  EvidenceConfidenceLevel,
  EvidenceRecord,
  ResearchCompaniesListResponse,
  ResearchCompanySummary,
  ResearchCriterionKey,
  SaveCriterionInput,
} from '../types/companyResearch.ts';
import type {
  RawFinancialStatementInput,
  ShareholdingQuarterRecord,
} from '../types/financialAnalysis.ts';
import {
  computeBusinessAndManagementScores,
  type CriterionEvaluationInput,
  isValidCriterionKey,
  isValidCriterionRating,
  synthesizeFindingsFromCriteria,
  validateSaveAssessmentPayload,
} from '../utils/businessQuality.ts';
import {
  buildDemoCompanyResearchDossier,
  getDemoResearchCompanies,
  getDemoResearchSeed,
} from '../utils/demoCompanyResearch.ts';
import { buildStructuredStatements } from '../utils/financialAnalysis.ts';
import { validateCompanyId } from './financialAnalysisService.ts';
import { DEFAULT_GEMINI_MODEL, getGeminiClient } from './geminiClient.ts';
import {
  executeAuthorizedServiceRoleOp,
  isSupabaseAdminConfigured,
  isUuid,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

export class CompanyResearchValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CompanyResearchValidationError';
  }
}

export class CompanyResearchNotFoundError extends Error {
  constructor(message = 'Company record not found.') {
    super(message);
    this.name = 'CompanyResearchNotFoundError';
  }
}

export class GeminiNotConfiguredError extends Error {
  constructor(message = 'Gemini server integration is not configured yet.') {
    super(message);
    this.name = 'GeminiNotConfiguredError';
  }
}

export class GeminiUpstreamError extends Error {
  constructor(message = 'Upstream Gemini research interpretation failed.') {
    super(message);
    this.name = 'GeminiUpstreamError';
  }
}

interface StoredWorkspaceAssessment {
  criteriaByKey: Map<ResearchCriterionKey, CriterionEvaluationInput>;
  assessedAt: string;
}

// Strictly scoped by `${principalId}:${mode}:${companyId}` for workspace-passcode or DEMO sessions
const workspaceAssessments = new Map<string, StoredWorkspaceAssessment>();
const workspaceAiInterpretations = new Map<string, AiResearchInterpretation>();

export function resetCompanyResearchStoreForTesting(): void {
  workspaceAssessments.clear();
  workspaceAiInterpretations.clear();
}

function storeKey(principalId: string, mode: DashboardDataMode, companyId: string): string {
  return `${principalId}:${mode}:${companyId}`;
}

function canPersistToSupabase(
  principal: AuthenticatedPrincipal,
  mode: DashboardDataMode,
): boolean {
  return (
    mode === 'live' &&
    isSupabaseAdminConfigured() &&
    principal.provider === 'supabase' &&
    isUuid(principal.id)
  );
}

function parseNumeric(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : null;
}

function toCriterionInputMap(
  savedCriteria: SaveCriterionInput[],
): Map<ResearchCriterionKey, CriterionEvaluationInput> {
  const map = new Map<ResearchCriterionKey, CriterionEvaluationInput>();
  for (const item of savedCriteria) {
    const mappedEvidence: EvidenceRecord[] = item.customEvidence.map((ev) => ({
      id: ev.id ?? crypto.randomUUID(),
      criterionKey: item.key,
      factSummary: ev.factSummary,
      sourceName: ev.sourceName,
      sourceDate: ev.sourceDate,
      sourceUrl: ev.sourceUrl,
      confidenceLevel: ev.confidenceLevel,
      isGovernanceRedFlag: ev.isGovernanceRedFlag,
      isVerifiedFact: true,
      origin: 'ANALYST_LOGGED',
    }));
    map.set(item.key, {
      key: item.key,
      rating: item.rating,
      analystNote: item.analystNote,
      evidence: mappedEvidence,
    });
  }
  return map;
}

function parseStoredCriterionJson(
  rawJson: unknown,
): Map<ResearchCriterionKey, CriterionEvaluationInput> {
  const map = new Map<ResearchCriterionKey, CriterionEvaluationInput>();
  if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
    return map;
  }
  const obj = rawJson as Record<string, unknown>;
  for (const [key, val] of Object.entries(obj)) {
    if (!isValidCriterionKey(key) || !val || typeof val !== 'object' || Array.isArray(val)) {
      continue;
    }
    const entry = val as Record<string, unknown>;
    const rating: CriterionRating = isValidCriterionRating(entry.rating)
      ? entry.rating
      : 'UNAVAILABLE';
    const analystNote =
      typeof entry.analystNote === 'string' && entry.analystNote.trim()
        ? entry.analystNote.trim()
        : null;
    const rawEv = Array.isArray(entry.evidence) ? entry.evidence : [];
    const evidence: EvidenceRecord[] = rawEv
      .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object')
      .map((e) => {
        const conf: EvidenceConfidenceLevel =
          e.confidenceLevel === 'HIGH' ||
          e.confidenceLevel === 'MEDIUM' ||
          e.confidenceLevel === 'LOW'
            ? e.confidenceLevel
            : 'MEDIUM';
        return {
          id: typeof e.id === 'string' ? e.id : crypto.randomUUID(),
          criterionKey: key,
          factSummary: typeof e.factSummary === 'string' ? e.factSummary : '',
          sourceName: typeof e.sourceName === 'string' ? e.sourceName : 'Analyst Disclosure',
          sourceDate:
            typeof e.sourceDate === 'string'
              ? e.sourceDate
              : new Date().toISOString().slice(0, 10),
          sourceUrl: typeof e.sourceUrl === 'string' ? e.sourceUrl : null,
          confidenceLevel: conf,
          isGovernanceRedFlag: Boolean(e.isGovernanceRedFlag),
          isVerifiedFact: true,
          origin: 'ANALYST_LOGGED' as const,
        };
      })
      .filter((e) => e.factSummary.length >= 10);

    map.set(key, { key, rating, analystNote, evidence });
  }
  return map;
}

export async function listResearchCompanies(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
): Promise<ResearchCompaniesListResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  if (mode === 'demo') {
    const demo = getDemoResearchCompanies();
    return {
      ...demo,
      companies: demo.companies.map((c) => {
        const key = storeKey(principal.id, 'demo', c.id);
        const saved = workspaceAssessments.get(key);
        if (!saved) return c;
        let extraCount = 0;
        for (const item of saved.criteriaByKey.values()) {
          extraCount += item.evidence.length;
        }
        return {
          ...c,
          evidenceCount: c.evidenceCount + extraCount,
          hasSavedAssessment: true,
        };
      }),
    };
  }

  if (!isSupabaseAdminConfigured()) {
    return {
      mode: 'live',
      databaseConnected: false,
      databaseNotice:
        'Supabase database credentials are not configured on the server. Connect credentials and run migrations 0001–0004 to assess live NSE/BSE company disclosures.',
      companies: [],
      fetchedAt: new Date().toISOString(),
    };
  }

  return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
    const [companiesRes, evidenceRes, assessmentsRes] = await Promise.all([
      client
        .from('companies')
        .select(
          'id, isin, nse_symbol, bse_scrip_code, company_name, sector, industry, primary_exchange, market_cap_category',
        )
        .order('company_name', { ascending: true })
        .limit(500),
      client
        .from('company_research_evidence')
        .select('company_id')
        .limit(5000),
      isUuid(user.id)
        ? client
            .from('business_quality_assessments')
            .select('company_id')
            .eq('user_id', user.id)
            .limit(500)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (companiesRes.error) {
      return {
        mode: 'live',
        databaseConnected: false,
        databaseNotice: `Companies query returned: ${companiesRes.error.message}`,
        companies: [],
        fetchedAt: new Date().toISOString(),
      };
    }

    const notices: string[] = [];
    if (evidenceRes.error) {
      notices.push(
        `Research evidence table unavailable (${evidenceRes.error.message}); run migration 0004_business_quality_assessments.sql.`,
      );
    }
    if (assessmentsRes.error) {
      notices.push(
        `Assessments table unavailable (${assessmentsRes.error.message}); run migration 0004_business_quality_assessments.sql.`,
      );
    }

    const evidenceCountByCompany = new Map<string, number>();
    for (const row of evidenceRes.data ?? []) {
      evidenceCountByCompany.set(
        row.company_id,
        (evidenceCountByCompany.get(row.company_id) ?? 0) + 1,
      );
    }

    const savedSet = new Set((assessmentsRes.data ?? []).map((a) => a.company_id));

    const companies: ResearchCompanySummary[] = (companiesRes.data ?? []).map((c) => {
      const wsSaved = workspaceAssessments.get(storeKey(principal.id, 'live', c.id));
      return {
        id: c.id,
        isin: c.isin,
        nseSymbol: c.nse_symbol,
        bseScripCode: c.bse_scrip_code,
        primaryExchange: c.primary_exchange,
        companyName: c.company_name,
        sector: c.sector,
        industry: c.industry,
        marketCapCategory: c.market_cap_category,
        evidenceCount: evidenceCountByCompany.get(c.id) ?? 0,
        hasSavedAssessment: savedSet.has(c.id) || Boolean(wsSaved),
        isDemo: false,
      };
    });

    return {
      mode: 'live',
      databaseConnected: true,
      databaseNotice: notices.length > 0 ? notices.join(' ') : null,
      companies,
      fetchedAt: new Date().toISOString(),
    };
  });
}

export async function getCompanyResearchDossier(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
): Promise<CompanyResearchDossierResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  let companyId: string;
  try {
    companyId = validateCompanyId(rawCompanyId);
  } catch (err) {
    throw new CompanyResearchValidationError(
      err instanceof Error ? err.message : 'Invalid company identifier.',
    );
  }

  if (mode === 'demo') {
    const key = storeKey(principal.id, 'demo', companyId);
    const saved = workspaceAssessments.get(key);
    const dossier = buildDemoCompanyResearchDossier(companyId, saved?.criteriaByKey);
    if (!dossier) {
      throw new CompanyResearchNotFoundError(`No DEMO company dossier found for ${companyId}.`);
    }
    const aiCached = workspaceAiInterpretations.get(key) ?? null;
    return {
      ...dossier,
      aiInterpretation: aiCached,
      lastAssessedAt: saved?.assessedAt ?? dossier.lastAssessedAt,
    };
  }

  if (!isSupabaseAdminConfigured()) {
    throw new CompanyResearchNotFoundError(
      'Supabase database credentials are not configured on the server.',
    );
  }

  return executeAuthorizedServiceRoleOp(principal, async (client, user) => {
    const companyRes = await client
      .from('companies')
      .select(
        'id, isin, nse_symbol, bse_scrip_code, company_name, sector, industry, primary_exchange, market_cap_category',
      )
      .eq('id', companyId)
      .maybeSingle();

    if (companyRes.error) {
      throw new Error(`Company lookup failed: ${companyRes.error.message}`);
    }
    if (!companyRes.data) {
      throw new CompanyResearchNotFoundError();
    }

    const notices: string[] = [];
    const [evidenceRes, assessmentRes, statementsRes, shareholdingRes] = await Promise.all([
      client
        .from('company_research_evidence')
        .select('*')
        .eq('company_id', companyId)
        .order('source_date', { ascending: false })
        .limit(200),
      canPersistToSupabase(principal, 'live')
        ? client
            .from('business_quality_assessments')
            .select('*')
            .eq('user_id', user.id)
            .eq('company_id', companyId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      client
        .from('financial_statements')
        .select('*')
        .eq('company_id', companyId)
        .limit(200),
      client
        .from('shareholding_patterns')
        .select('*')
        .eq('company_id', companyId)
        .order('quarter_end_date', { ascending: true })
        .limit(40),
    ]);

    if (evidenceRes.error) {
      notices.push(
        `Evidence table warning (${evidenceRes.error.message}); run migration 0004_business_quality_assessments.sql.`,
      );
    }
    if (assessmentRes.error) {
      notices.push(
        `Assessments table warning (${assessmentRes.error.message}); run migration 0004_business_quality_assessments.sql.`,
      );
    }

    const rawStatements: RawFinancialStatementInput[] = (statementsRes.data ?? []).map((row) => ({
      id: row.id,
      companyId: row.company_id,
      fiscalYear: row.fiscal_year,
      periodType: row.period_type,
      accountingBasis: row.accounting_basis,
      reportingPeriodEnd: row.reporting_period_end ?? null,
      revenueCr: parseNumeric(row.revenue_cr),
      ebitdaCr: parseNumeric(row.ebitda_cr),
      ebitCr: parseNumeric(row.ebit_cr),
      patCr: parseNumeric(row.pat_cr),
      epsInr: parseNumeric(row.eps_inr),
      cfoCr: parseNumeric(row.cfo_cr),
      capexCr: parseNumeric(row.capex_cr),
      freeCashFlowCr: parseNumeric(row.free_cash_flow_cr),
      totalDebtCr: parseNumeric(row.total_debt_cr),
      cashAndEquivalentsCr: parseNumeric(row.cash_and_equivalents_cr),
      shareholdersEquityCr: parseNumeric(row.shareholders_equity_cr),
      workingCapitalCr: parseNumeric(row.working_capital_cr),
      sharesOutstandingCr: parseNumeric(row.shares_outstanding_cr),
      roePct: parseNumeric(row.roe_pct),
      rocePct: parseNumeric(row.roce_pct),
      sourceFilingRef: row.source_filing_ref ?? null,
      updatedAt: row.updated_at ?? row.created_at,
    }));

    const structured = buildStructuredStatements(rawStatements, 'CONSOLIDATED');
    const shareholdingPatterns: ShareholdingQuarterRecord[] = (shareholdingRes.data ?? []).map(
      (sh) => ({
        id: sh.id,
        companyId: sh.company_id,
        quarterLabel: sh.quarter_label,
        quarterEndDate: sh.quarter_end_date,
        promoterPct: parseNumeric(sh.promoter_pct),
        promoterPledgedPct: parseNumeric(sh.promoter_pledged_pct),
        fiiPct: parseNumeric(sh.fii_pct),
        diiPct: parseNumeric(sh.dii_pct),
        publicPct: parseNumeric(sh.public_pct),
        totalSharesCr: parseNumeric(sh.total_shares_cr),
        sourceFilingRef: sh.source_filing_ref ?? null,
        updatedAt: sh.updated_at ?? sh.created_at,
      }),
    );

    const canonicalEvidenceByKey = new Map<ResearchCriterionKey, EvidenceRecord[]>();
    for (const row of evidenceRes.data ?? []) {
      if (!isValidCriterionKey(row.criterion_key)) continue;
      const list = canonicalEvidenceByKey.get(row.criterion_key) ?? [];
      list.push({
        id: row.id,
        criterionKey: row.criterion_key,
        factSummary: row.fact_summary,
        sourceName: row.source_name,
        sourceDate: row.source_date,
        sourceUrl: row.source_url,
        confidenceLevel: row.confidence_level,
        isGovernanceRedFlag: row.is_governance_red_flag,
        isVerifiedFact: true,
        origin: 'CANONICAL_FILING',
      });
      canonicalEvidenceByKey.set(row.criterion_key, list);
    }

    const wsKey = storeKey(principal.id, 'live', companyId);
    const savedMap = assessmentRes.data
      ? parseStoredCriterionJson(assessmentRes.data.criterion_assessments)
      : workspaceAssessments.get(wsKey)?.criteriaByKey ?? new Map();

    const inputsByKey = new Map<ResearchCriterionKey, CriterionEvaluationInput>();
    for (const [k, evList] of canonicalEvidenceByKey.entries()) {
      inputsByKey.set(k, {
        key: k,
        rating: 'UNAVAILABLE',
        analystNote: null,
        evidence: evList,
      });
    }
    for (const [k, savedEntry] of savedMap.entries()) {
      const existing = inputsByKey.get(k);
      inputsByKey.set(k, {
        key: k,
        rating: savedEntry.rating,
        analystNote: savedEntry.analystNote,
        evidence: [...(existing?.evidence ?? []), ...savedEntry.evidence],
      });
    }

    const computed = computeBusinessAndManagementScores(
      inputsByKey,
      structured.annualStatements,
      shareholdingPatterns,
    );
    const findings = synthesizeFindingsFromCriteria(
      computed.criteria,
      computed.penaltiesApplied,
    );

    const latestFilingDate =
      computed.criteria
        .flatMap((c) => c.evidence.map((e) => e.sourceDate))
        .sort()
        .at(-1) ?? null;

    const aiInterp =
      (assessmentRes.data?.ai_interpretation as AiResearchInterpretation | null) ??
      workspaceAiInterpretations.get(wsKey) ??
      null;

    const c = companyRes.data;
    return {
      mode: 'live',
      databaseConnected: true,
      databaseNotice: notices.length > 0 ? notices.join(' ') : null,
      storageMode: canPersistToSupabase(principal, 'live') ? 'supabase' : 'workspace-session',
      company: {
        id: c.id,
        isin: c.isin,
        nseSymbol: c.nse_symbol,
        bseScripCode: c.bse_scrip_code,
        primaryExchange: c.primary_exchange,
        companyName: c.company_name,
        sector: c.sector,
        industry: c.industry,
        marketCapCategory: c.market_cap_category,
        evidenceCount: (evidenceRes.data ?? []).length,
        hasSavedAssessment: Boolean(assessmentRes.data) || workspaceAssessments.has(wsKey),
        isDemo: false,
      },
      businessQuality: computed.businessQuality,
      managementQuality: computed.managementQuality,
      penaltiesApplied: computed.penaltiesApplied,
      criteria: computed.criteria,
      strengths: findings.strengths,
      weaknesses: findings.weaknesses,
      growthDrivers: findings.growthDrivers,
      keyRisks: findings.keyRisks,
      governanceRedFlags: findings.governanceRedFlags,
      aiInterpretation: aiInterp,
      latestFilingDate,
      lastAssessedAt:
        assessmentRes.data?.updated_at ?? workspaceAssessments.get(wsKey)?.assessedAt ?? null,
      fetchedAt: new Date().toISOString(),
    };
  });
}

export async function saveCompanyResearchAssessment(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
  rawPayload: unknown,
): Promise<CompanyResearchDossierResponse> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  let companyId: string;
  try {
    companyId = validateCompanyId(rawCompanyId);
  } catch (err) {
    throw new CompanyResearchValidationError(
      err instanceof Error ? err.message : 'Invalid company identifier.',
    );
  }

  let validatedPayload: ReturnType<typeof validateSaveAssessmentPayload>;
  try {
    validatedPayload = validateSaveAssessmentPayload(rawPayload);
  } catch (err) {
    throw new CompanyResearchValidationError(
      err instanceof Error ? err.message : 'Invalid research assessment payload.',
    );
  }

  if (mode === 'demo') {
    const seed = getDemoResearchSeed(companyId);
    const demoCheck = getDemoResearchCompanies().companies.find((c) => c.id === companyId);
    if (!demoCheck) {
      throw new CompanyResearchNotFoundError(`No DEMO company dossier found for ${companyId}.`);
    }

    const key = storeKey(principal.id, 'demo', companyId);
    const inputMap = toCriterionInputMap(validatedPayload.criteria);
    workspaceAssessments.set(key, {
      criteriaByKey: inputMap,
      assessedAt: new Date().toISOString(),
    });
    // Preserve seed defaults if payload only updated a subset of criteria
    if (seed) {
      const existing = workspaceAssessments.get(key)!;
      for (const [k, defaultRating] of Object.entries(seed.ratings) as Array<
        [ResearchCriterionKey, CriterionRating]
      >) {
        if (!existing.criteriaByKey.has(k)) {
          existing.criteriaByKey.set(k, {
            key: k,
            rating: defaultRating,
            analystNote: seed.notes?.[k] ?? null,
            evidence: [],
          });
        }
      }
    }

    return getCompanyResearchDossier(principal, 'demo', companyId);
  }

  // Live mode: verify company exists first
  const currentDossier = await getCompanyResearchDossier(principal, 'live', companyId);
  const inputMap = toCriterionInputMap(validatedPayload.criteria);

  const wsKey = storeKey(principal.id, 'live', companyId);
  workspaceAssessments.set(wsKey, {
    criteriaByKey: inputMap,
    assessedAt: new Date().toISOString(),
  });

  if (canPersistToSupabase(principal, 'live')) {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      // Recompute server-side deterministic scores for DB persistence
      const mergedMap = new Map<ResearchCriterionKey, CriterionEvaluationInput>();
      for (const c of currentDossier.criteria) {
        const canonicalOnly = c.evidence.filter((e) => e.origin === 'CANONICAL_FILING');
        const incoming = inputMap.get(c.key);
        mergedMap.set(c.key, {
          key: c.key,
          rating: incoming?.rating ?? c.rating,
          analystNote: incoming ? incoming.analystNote : c.analystNote,
          evidence: [...canonicalOnly, ...(incoming?.evidence ?? [])],
        });
      }

      const [statementsRes, shareholdingRes] = await Promise.all([
        client.from('financial_statements').select('*').eq('company_id', companyId).limit(200),
        client
          .from('shareholding_patterns')
          .select('*')
          .eq('company_id', companyId)
          .order('quarter_end_date', { ascending: true })
          .limit(40),
      ]);

      const rawStatements: RawFinancialStatementInput[] = (statementsRes.data ?? []).map(
        (row) => ({
          id: row.id,
          companyId: row.company_id,
          fiscalYear: row.fiscal_year,
          periodType: row.period_type,
          accountingBasis: row.accounting_basis,
          reportingPeriodEnd: row.reporting_period_end ?? null,
          revenueCr: parseNumeric(row.revenue_cr),
          ebitdaCr: parseNumeric(row.ebitda_cr),
          ebitCr: parseNumeric(row.ebit_cr),
          patCr: parseNumeric(row.pat_cr),
          epsInr: parseNumeric(row.eps_inr),
          cfoCr: parseNumeric(row.cfo_cr),
          capexCr: parseNumeric(row.capex_cr),
          freeCashFlowCr: parseNumeric(row.free_cash_flow_cr),
          totalDebtCr: parseNumeric(row.total_debt_cr),
          cashAndEquivalentsCr: parseNumeric(row.cash_and_equivalents_cr),
          shareholdersEquityCr: parseNumeric(row.shareholders_equity_cr),
          workingCapitalCr: parseNumeric(row.working_capital_cr),
          sharesOutstandingCr: parseNumeric(row.shares_outstanding_cr),
          roePct: parseNumeric(row.roe_pct),
          rocePct: parseNumeric(row.roce_pct),
          sourceFilingRef: row.source_filing_ref ?? null,
          updatedAt: row.updated_at ?? row.created_at,
        }),
      );
      const structured = buildStructuredStatements(rawStatements, 'CONSOLIDATED');
      const shareholding: ShareholdingQuarterRecord[] = (shareholdingRes.data ?? []).map((sh) => ({
        id: sh.id,
        companyId: sh.company_id,
        quarterLabel: sh.quarter_label,
        quarterEndDate: sh.quarter_end_date,
        promoterPct: parseNumeric(sh.promoter_pct),
        promoterPledgedPct: parseNumeric(sh.promoter_pledged_pct),
        fiiPct: parseNumeric(sh.fii_pct),
        diiPct: parseNumeric(sh.dii_pct),
        publicPct: parseNumeric(sh.public_pct),
        totalSharesCr: parseNumeric(sh.total_shares_cr),
        sourceFilingRef: sh.source_filing_ref ?? null,
        updatedAt: sh.updated_at ?? sh.created_at,
      }));

      const recomputed = computeBusinessAndManagementScores(
        mergedMap,
        structured.annualStatements,
        shareholding,
      );
      const findings = synthesizeFindingsFromCriteria(
        recomputed.criteria,
        recomputed.penaltiesApplied,
      );

      const serializedCriteria: Record<string, unknown> = {};
      for (const [k, v] of inputMap.entries()) {
        serializedCriteria[k] = {
          rating: v.rating,
          analystNote: v.analystNote,
          evidence: v.evidence,
        };
      }

      const penaltySum = recomputed.penaltiesApplied.reduce(
        (sum, p) => sum + p.pointsDeducted,
        0,
      );

      const { error } = await client.from('business_quality_assessments').upsert(
        {
          user_id: user.id,
          company_id: companyId,
          criterion_assessments: serializedCriteria,
          business_quality_score: recomputed.businessQuality.score,
          management_quality_score: recomputed.managementQuality.score,
          governance_penalty_points: penaltySum,
          strengths: findings.strengths,
          weaknesses: findings.weaknesses,
          growth_drivers: findings.growthDrivers,
          key_risks: findings.keyRisks,
          governance_red_flags: findings.governanceRedFlags,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,company_id' },
      );

      if (error) {
        throw new Error(`Unable to persist assessment: ${error.message}`);
      }
    });
  }

  return getCompanyResearchDossier(principal, 'live', companyId);
}

export async function interpretCompanyResearchWithGemini(
  principal: AuthenticatedPrincipal | null | undefined,
  mode: DashboardDataMode,
  rawCompanyId: unknown,
  rawFocusQuestion?: unknown,
): Promise<AiResearchInterpretation> {
  if (!principal || !principal.id) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }

  let focusQuestion: string | null = null;
  if (rawFocusQuestion !== undefined && rawFocusQuestion !== null && rawFocusQuestion !== '') {
    if (typeof rawFocusQuestion !== 'string') {
      throw new CompanyResearchValidationError('Focus question must be a string.');
    }
    const trimmed = rawFocusQuestion.trim();
    if (trimmed.length > 600) {
      throw new CompanyResearchValidationError('Focus question cannot exceed 600 characters.');
    }
    focusQuestion = trimmed.length > 0 ? trimmed : null;
  }

  // Verify company & gather verified facts first
  const dossier = await getCompanyResearchDossier(principal, mode, rawCompanyId);

  const ai = getGeminiClient();
  if (!ai) {
    throw new GeminiNotConfiguredError(
      'GEMINI_API_KEY is not configured on the Express server. Verified fact scoring remains active, while Gemini interpretation requires a server API key.',
    );
  }

  const evidenceDigest = dossier.criteria.map((c) => ({
    order: c.order,
    criterion: c.title,
    pillar: c.pillar,
    weightPct: c.weightPct,
    rating: c.rating,
    quantitativeSignals: c.quantitativeSignals.map((s) => `${s.label}: ${s.value}`),
    analystNote: c.analystNote,
    verifiedEvidence: c.evidence.map((e) => ({
      fact: e.factSummary,
      source: e.sourceName,
      date: e.sourceDate,
      confidence: e.confidenceLevel,
      redFlag: e.isGovernanceRedFlag,
    })),
  }));

  const promptPayload = [
    `Company: ${dossier.company.companyName} (${dossier.company.nseSymbol ?? dossier.company.bseScripCode ?? dossier.company.isin}, ${dossier.company.sector} / ${dossier.company.industry})`,
    `Data Mode: ${dossier.mode === 'demo' ? 'DEMO Sample Dossier' : 'Live Stored Filings'}`,
    `Deterministic Business Quality Score: ${dossier.businessQuality.score ?? 'UNAVAILABLE (Insufficient Evidence)'}/100`,
    `Deterministic Management Quality Score: ${dossier.managementQuality.score ?? 'UNAVAILABLE (Insufficient Evidence)'}/100 (Penalties deducted: ${dossier.managementQuality.penaltyDeducted})`,
    `Governance Penalties Applied: ${JSON.stringify(dossier.penaltiesApplied)}`,
    `Verified 12-Criterion Evidence Payload: ${JSON.stringify(evidenceDigest)}`,
    focusQuestion ? `Analyst Focus Question: ${focusQuestion}` : null,
  ]
    .filter(Boolean)
    .join('\n\n');

function formatGeminiUpstreamError(err: unknown): { message: string; isTransient503: boolean } {
  const raw = err instanceof Error ? err.message : String(err ?? 'Upstream Gemini error');
  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: number; message?: string; status?: string };
    };
    const code = parsed?.error?.code;
    const msg = parsed?.error?.message?.trim();
    if (msg) {
      return {
        message: code
          ? `Gemini service unavailable (${code}): ${msg}`
          : `Gemini service error: ${msg}`,
        isTransient503: code === 503 || code === 429,
      };
    }
  } catch {
    // Non-JSON error message
  }
  return {
    message: raw,
    isTransient503: raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('429'),
  };
}

  let parsedOutput: Record<string, unknown>;
  try {
    const invokeGemini = () =>
      ai.models.generateContent({
        model: DEFAULT_GEMINI_MODEL,
        contents: promptPayload,
        config: {
          systemInstruction:
            'You are a senior institutional Indian equity research analyst. Your ONLY task is to interpret the verified evidence JSON provided by the user. STRICT RULES: (1) Never invent management quotes, concall transcripts, revenue figures, share prices, or undisclosed filings not present in the provided JSON. (2) If evidence for criteria is UNAVAILABLE or sparse, explicitly list those gaps in insufficientDataWarnings. (3) Keep interpretation analytical, conservative, and focused on moat durability, capital allocation, and governance risk.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveInterpretation: { type: Type.STRING },
              moatDurabilityView: { type: Type.STRING },
              governanceInterpretation: { type: Type.STRING },
              bullCaseDrivers: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              bearCaseRisks: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              questionsForManagement: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              insufficientDataWarnings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'executiveInterpretation',
              'moatDurabilityView',
              'governanceInterpretation',
              'bullCaseDrivers',
              'bearCaseRisks',
              'questionsForManagement',
              'insufficientDataWarnings',
            ],
          },
        },
      });

    let response;
    try {
      response = await invokeGemini();
    } catch (firstErr) {
      const info = formatGeminiUpstreamError(firstErr);
      if (info.isTransient503) {
        await new Promise((resolve) => setTimeout(resolve, 650));
        response = await invokeGemini();
      } else {
        throw firstErr;
      }
    }

    const rawText = response.text ?? '';
    parsedOutput = JSON.parse(rawText) as Record<string, unknown>;
  } catch (err) {
    const info = formatGeminiUpstreamError(err);
    throw new GeminiUpstreamError(info.message);
  }

  const toStringList = (val: unknown): string[] =>
    Array.isArray(val)
      ? val.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 6)
      : [];

  const interpretation: AiResearchInterpretation = {
    modelUsed: DEFAULT_GEMINI_MODEL,
    interpretedAt: new Date().toISOString(),
    focusQuestion,
    executiveInterpretation:
      typeof parsedOutput.executiveInterpretation === 'string'
        ? parsedOutput.executiveInterpretation.trim()
        : 'Interpretation unavailable.',
    moatDurabilityView:
      typeof parsedOutput.moatDurabilityView === 'string'
        ? parsedOutput.moatDurabilityView.trim()
        : 'Unavailable.',
    governanceInterpretation:
      typeof parsedOutput.governanceInterpretation === 'string'
        ? parsedOutput.governanceInterpretation.trim()
        : 'Unavailable.',
    bullCaseDrivers: toStringList(parsedOutput.bullCaseDrivers),
    bearCaseRisks: toStringList(parsedOutput.bearCaseRisks),
    questionsForManagement: toStringList(parsedOutput.questionsForManagement),
    insufficientDataWarnings: toStringList(parsedOutput.insufficientDataWarnings),
    disclaimer:
      'AI Interpretation generated from the verified filings and analyst evidence above. Clearly separated from reported facts; never investment advice or intrinsic valuation.',
  };

  const wsKey = storeKey(principal.id, mode, dossier.company.id);
  workspaceAiInterpretations.set(wsKey, interpretation);

  if (canPersistToSupabase(principal, mode)) {
    await executeAuthorizedServiceRoleOp(principal, async (client, user) => {
      await client.from('business_quality_assessments').upsert(
        {
          user_id: user.id,
          company_id: dossier.company.id,
          business_quality_score: dossier.businessQuality.score,
          management_quality_score: dossier.managementQuality.score,
          governance_penalty_points: dossier.managementQuality.penaltyDeducted,
          ai_interpretation: interpretation as unknown as Record<string, unknown>,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,company_id' },
      );
    }).catch(() => undefined);
  }

  return interpretation;
}
