import crypto from 'node:crypto';
import type { ExchangeCode } from '../types/market.ts';
import type {
  InvestmentHorizon,
  OpportunityRecord,
  OpportunityStatus,
} from '../types/opportunityDesk.ts';
import type {
  AssistantDigestCadence,
  DailyMarketBriefing,
  DigestEntryLine,
  InvestorRiskTolerance,
  PersonalizedOpportunityCard,
  PortfolioDevelopmentItem,
  ResearchDigest,
  RiskRadarAlert,
  RiskRadarSeverity,
  RiskRadarSignalType,
  RiskRadarSummary,
  SaveSmartAssistantProfilePayload,
  SmartAssistantProfile,
  SmartWatchlistItem,
  SmartWatchlistTrigger,
  ValuationCandidateItem,
  WhatsAppDigestDispatchLog,
  WhatsAppDigestMode,
} from '../types/smartAssistant.ts';

export const AVAILABLE_INDIAN_SECTORS: ReadonlyArray<string> = [
  'Information Technology',
  'Financial Services',
  'Fast Moving Consumer Goods',
  'Healthcare',
  'Automobile and Auto Components',
  'Capital Goods',
  'Chemicals',
  'Power',
  'Metals & Mining',
  'Telecommunication',
  'Oil Gas & Consumable Fuels',
  'Consumer Durables',
];

export const RISK_SIGNAL_LABELS: Record<RiskRadarSignalType, string> = {
  DECLINING_PROFITABILITY: 'Declining Profitability',
  RISING_DEBT: 'Rising Debt',
  PROMOTER_PLEDGING: 'Promoter Pledging',
  GOVERNANCE_CONCERN: 'Governance Concern',
  DETERIORATING_CASH_FLOW: 'Deteriorating Cash Flow',
};

export const ASSISTANT_COMPLIANCE_BANNER =
  'Analytical research workspace only — not SEBI-regulated personalised investment advice. Stock-specific ideas remain unpublished until explicitly approved by the workspace owner.';

export const FACT_VS_INTERPRETATION_NOTE =
  'Verified Facts come directly from stored exchange/financial records. Estimates reflect model outputs (e.g., DCF intrinsic value). AI Interpretations are plain-language summaries generated strictly from verified context. Missing fields are never fabricated or converted to zero.';

export const VALID_HORIZONS: ReadonlyArray<InvestmentHorizon> = [
  '0_3_MONTHS',
  '3_12_MONTHS',
  '1_3_YEARS',
  '3_5_YEARS',
  '5_PLUS_YEARS',
];

export const VALID_RISK_TOLERANCES: ReadonlyArray<InvestorRiskTolerance> = [
  'CONSERVATIVE',
  'MODERATE',
  'AGGRESSIVE',
];

export const VALID_DIGEST_CADENCES: ReadonlyArray<AssistantDigestCadence> = [
  'OFF',
  'DAILY',
  'WEEKLY',
  'CRITICAL_ONLY',
];

export function createDefaultAssistantProfile(userId: string): SmartAssistantProfile {
  return {
    userId,
    onboardingCompleted: false,
    investmentHorizon: '3_5_YEARS',
    riskTolerance: 'MODERATE',
    preferredSectors: ['Information Technology', 'Financial Services', 'Healthcare'],
    digestCadence: 'DAILY',
    whatsappModes: {
      daily: false,
      weekly: false,
      criticalAlerts: true,
    },
    maxAlertsPerDay: 3,
    quietHoursStart: '21:00',
    quietHoursEnd: '07:30',
    complianceAcknowledged: false,
    complianceAcknowledgedAt: null,
    updatedAt: new Date().toISOString(),
  };
}

function isValidClockTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function validateAssistantProfile(
  payload: SaveSmartAssistantProfilePayload,
): { valid: true; normalized: SaveSmartAssistantProfilePayload } | { valid: false; errors: string[] } {
  const errors: string[] = [];

  if (!VALID_HORIZONS.includes(payload.investmentHorizon)) {
    errors.push('Select a valid investment horizon.');
  }
  if (!VALID_RISK_TOLERANCES.includes(payload.riskTolerance)) {
    errors.push('Select a valid risk tolerance level.');
  }
  if (!VALID_DIGEST_CADENCES.includes(payload.digestCadence)) {
    errors.push('Select a valid digest cadence.');
  }
  if (!Array.isArray(payload.preferredSectors)) {
    errors.push('Preferred sectors must be a list.');
  }
  if (
    typeof payload.maxAlertsPerDay !== 'number' ||
    !Number.isFinite(payload.maxAlertsPerDay) ||
    payload.maxAlertsPerDay < 1 ||
    payload.maxAlertsPerDay > 20
  ) {
    errors.push('Daily alert cap must be between 1 and 20.');
  }
  if (!isValidClockTime(payload.quietHoursStart) || !isValidClockTime(payload.quietHoursEnd)) {
    errors.push('Quiet hours must use 24-hour HH:MM format.');
  }
  if (payload.onboardingCompleted && !payload.complianceAcknowledged) {
    errors.push('Acknowledge the research-only compliance notice to complete onboarding.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const dedupedSectors = Array.from(
    new Set(payload.preferredSectors.map((s) => s.trim()).filter(Boolean)),
  ).slice(0, 12);

  return {
    valid: true,
    normalized: {
      onboardingCompleted: Boolean(payload.onboardingCompleted),
      investmentHorizon: payload.investmentHorizon,
      riskTolerance: payload.riskTolerance,
      preferredSectors: dedupedSectors,
      digestCadence: payload.digestCadence,
      whatsappModes: {
        daily: Boolean(payload.whatsappModes?.daily),
        weekly: Boolean(payload.whatsappModes?.weekly),
        criticalAlerts: Boolean(payload.whatsappModes?.criticalAlerts),
      },
      maxAlertsPerDay: Math.round(payload.maxAlertsPerDay),
      quietHoursStart: payload.quietHoursStart,
      quietHoursEnd: payload.quietHoursEnd,
      complianceAcknowledged: Boolean(payload.complianceAcknowledged),
    },
  };
}

export interface RiskRadarCompanyInput {
  companyId: string;
  companyName: string;
  tickerLabel: string;
  exchange: ExchangeCode;
  sector: string;
  dataSource: string;
  observedAt: string | null;
  isDemo: boolean;
  // Financial comparison fields (null means unavailable — never coerced to 0)
  currentPatCr: number | null;
  priorPatCr: number | null;
  currentOperatingMarginPct: number | null;
  priorOperatingMarginPct: number | null;
  currentDebtToEquity: number | null;
  priorDebtToEquity: number | null;
  currentTotalDebtCr: number | null;
  priorTotalDebtCr: number | null;
  currentPromoterPledgePct: number | null;
  priorPromoterPledgePct: number | null;
  currentCfoCr: number | null;
  priorCfoCr: number | null;
  currentFcfCr: number | null;
  priorFcfCr: number | null;
  governanceRedFlags: Array<{
    title: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    observedAt: string | null;
    source: string;
  }>;
}

const SEVERITY_RANK: Record<RiskRadarSeverity, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

function fmtNumber(val: number | null, suffix = ''): string {
  if (val === null || !Number.isFinite(val)) return 'Unavailable';
  return `${val.toFixed(1)}${suffix}`;
}

export function detectRiskRadarAlerts(inputs: ReadonlyArray<RiskRadarCompanyInput>): {
  alerts: RiskRadarAlert[];
  summary: RiskRadarSummary;
} {
  const alerts: RiskRadarAlert[] = [];
  let missingDataChecks = 0;

  for (const company of inputs) {
    // 1. Declining Profitability (PAT YoY drop >= 10% OR operating margin compression >= 250 bps)
    const hasPatPair = company.currentPatCr !== null && company.priorPatCr !== null && company.priorPatCr > 0;
    const hasMarginPair =
      company.currentOperatingMarginPct !== null && company.priorOperatingMarginPct !== null;

    if (!hasPatPair && !hasMarginPair) {
      missingDataChecks += 1;
    } else {
      const patChangePct = hasPatPair
        ? ((company.currentPatCr! - company.priorPatCr!) / Math.abs(company.priorPatCr!)) * 100
        : null;
      const marginDeltaPts = hasMarginPair
        ? company.currentOperatingMarginPct! - company.priorOperatingMarginPct!
        : null;

      if (patChangePct !== null && patChangePct <= -10) {
        const severity: RiskRadarSeverity = patChangePct <= -25 ? 'CRITICAL' : 'HIGH';
        alerts.push({
          id: `${company.companyId}:profit:pat`,
          companyId: company.companyId,
          companyName: company.companyName,
          tickerLabel: company.tickerLabel,
          exchange: company.exchange,
          sector: company.sector,
          signalType: 'DECLINING_PROFITABILITY',
          signalLabel: RISK_SIGNAL_LABELS.DECLINING_PROFITABILITY,
          severity,
          currentValueLabel: `₹${fmtNumber(company.currentPatCr)} Cr`,
          priorValueLabel: `₹${fmtNumber(company.priorPatCr)} Cr`,
          changeLabel: `${patChangePct.toFixed(1)}% YoY`,
          dataSource: company.dataSource,
          observedAt: company.observedAt,
          explanation: `Net profit declined ${Math.abs(patChangePct).toFixed(1)}% compared to the prior fiscal period.`,
          factLabel: 'VERIFIED_FACT',
          isDemo: company.isDemo,
        });
      } else if (marginDeltaPts !== null && marginDeltaPts <= -2.5) {
        const severity: RiskRadarSeverity = marginDeltaPts <= -5 ? 'HIGH' : 'MEDIUM';
        alerts.push({
          id: `${company.companyId}:profit:margin`,
          companyId: company.companyId,
          companyName: company.companyName,
          tickerLabel: company.tickerLabel,
          exchange: company.exchange,
          sector: company.sector,
          signalType: 'DECLINING_PROFITABILITY',
          signalLabel: RISK_SIGNAL_LABELS.DECLINING_PROFITABILITY,
          severity,
          currentValueLabel: fmtNumber(company.currentOperatingMarginPct, '%'),
          priorValueLabel: fmtNumber(company.priorOperatingMarginPct, '%'),
          changeLabel: `${marginDeltaPts.toFixed(1)} pp`,
          dataSource: company.dataSource,
          observedAt: company.observedAt,
          explanation: `Operating margin compressed by ${Math.abs(marginDeltaPts).toFixed(1)} percentage points YoY.`,
          factLabel: 'VERIFIED_FACT',
          isDemo: company.isDemo,
        });
      }
    }

    // 2. Rising Debt (D/E increase >= 0.25 OR total debt jump >= 20% with D/E > 0.3)
    const hasDePair = company.currentDebtToEquity !== null && company.priorDebtToEquity !== null;
    const hasDebtPair =
      company.currentTotalDebtCr !== null && company.priorTotalDebtCr !== null && company.priorTotalDebtCr > 0;

    if (!hasDePair && !hasDebtPair) {
      missingDataChecks += 1;
    } else {
      const deDelta = hasDePair
        ? company.currentDebtToEquity! - company.priorDebtToEquity!
        : null;
      const debtJumpPct = hasDebtPair
        ? ((company.currentTotalDebtCr! - company.priorTotalDebtCr!) / company.priorTotalDebtCr!) * 100
        : null;

      if (deDelta !== null && deDelta >= 0.25) {
        const severity: RiskRadarSeverity = company.currentDebtToEquity! >= 1.5 ? 'CRITICAL' : deDelta >= 0.5 ? 'HIGH' : 'MEDIUM';
        alerts.push({
          id: `${company.companyId}:debt:de`,
          companyId: company.companyId,
          companyName: company.companyName,
          tickerLabel: company.tickerLabel,
          exchange: company.exchange,
          sector: company.sector,
          signalType: 'RISING_DEBT',
          signalLabel: RISK_SIGNAL_LABELS.RISING_DEBT,
          severity,
          currentValueLabel: `${fmtNumber(company.currentDebtToEquity)}x`,
          priorValueLabel: `${fmtNumber(company.priorDebtToEquity)}x`,
          changeLabel: `+${deDelta.toFixed(2)}x`,
          dataSource: company.dataSource,
          observedAt: company.observedAt,
          explanation: `Debt-to-Equity ratio expanded by ${deDelta.toFixed(2)}x compared with the prior period.`,
          factLabel: 'VERIFIED_FACT',
          isDemo: company.isDemo,
        });
      } else if (debtJumpPct !== null && debtJumpPct >= 20) {
        const severity: RiskRadarSeverity = debtJumpPct >= 50 ? 'HIGH' : 'MEDIUM';
        alerts.push({
          id: `${company.companyId}:debt:total`,
          companyId: company.companyId,
          companyName: company.companyName,
          tickerLabel: company.tickerLabel,
          exchange: company.exchange,
          sector: company.sector,
          signalType: 'RISING_DEBT',
          signalLabel: RISK_SIGNAL_LABELS.RISING_DEBT,
          severity,
          currentValueLabel: `₹${fmtNumber(company.currentTotalDebtCr)} Cr`,
          priorValueLabel: `₹${fmtNumber(company.priorTotalDebtCr)} Cr`,
          changeLabel: `+${debtJumpPct.toFixed(1)}% YoY`,
          dataSource: company.dataSource,
          observedAt: company.observedAt,
          explanation: `Total borrowings rose ${debtJumpPct.toFixed(1)}% year-over-year.`,
          factLabel: 'VERIFIED_FACT',
          isDemo: company.isDemo,
        });
      }
    }

    // 3. Promoter Pledging (>= 10% absolute OR jump >= 3 pp)
    if (company.currentPromoterPledgePct === null) {
      missingDataChecks += 1;
    } else {
      const pledgeJump =
        company.priorPromoterPledgePct !== null
          ? company.currentPromoterPledgePct - company.priorPromoterPledgePct
          : null;

      if (company.currentPromoterPledgePct >= 10 || (pledgeJump !== null && pledgeJump >= 3)) {
        const severity: RiskRadarSeverity =
          company.currentPromoterPledgePct >= 25
            ? 'CRITICAL'
            : company.currentPromoterPledgePct >= 15 || (pledgeJump !== null && pledgeJump >= 5)
              ? 'HIGH'
              : 'MEDIUM';
        alerts.push({
          id: `${company.companyId}:pledge`,
          companyId: company.companyId,
          companyName: company.companyName,
          tickerLabel: company.tickerLabel,
          exchange: company.exchange,
          sector: company.sector,
          signalType: 'PROMOTER_PLEDGING',
          signalLabel: RISK_SIGNAL_LABELS.PROMOTER_PLEDGING,
          severity,
          currentValueLabel: fmtNumber(company.currentPromoterPledgePct, '%'),
          priorValueLabel: fmtNumber(company.priorPromoterPledgePct, '%'),
          changeLabel:
            pledgeJump !== null
              ? `${pledgeJump >= 0 ? '+' : ''}${pledgeJump.toFixed(1)} pp`
              : 'Level threshold',
          dataSource: company.dataSource,
          observedAt: company.observedAt,
          explanation:
            pledgeJump !== null && pledgeJump >= 3
              ? `Promoter pledged shareholding increased by ${pledgeJump.toFixed(1)} percentage points.`
              : `Promoter pledged shareholding stands at ${company.currentPromoterPledgePct.toFixed(1)}%, above the 10% monitoring threshold.`,
          factLabel: 'VERIFIED_FACT',
          isDemo: company.isDemo,
        });
      }
    }

    // 4. Governance Concerns (verified red flags stored in company research dossier)
    for (let idx = 0; idx < company.governanceRedFlags.length; idx++) {
      const flag = company.governanceRedFlags[idx];
      alerts.push({
        id: `${company.companyId}:gov:${idx}`,
        companyId: company.companyId,
        companyName: company.companyName,
        tickerLabel: company.tickerLabel,
        exchange: company.exchange,
        sector: company.sector,
        signalType: 'GOVERNANCE_CONCERN',
        signalLabel: RISK_SIGNAL_LABELS.GOVERNANCE_CONCERN,
        severity: flag.severity,
        currentValueLabel: 'Flagged',
        priorValueLabel: 'Open',
        changeLabel: flag.severity,
        dataSource: flag.source || company.dataSource,
        observedAt: flag.observedAt ?? company.observedAt,
        explanation: flag.title,
        factLabel: 'VERIFIED_FACT',
        isDemo: company.isDemo,
      });
    }

    // 5. Deteriorating Cash Flow (negative FCF/CFO or >= 25% drop YoY)
    const hasCfoPair = company.currentCfoCr !== null && company.priorCfoCr !== null && company.priorCfoCr > 0;
    const hasFcf = company.currentFcfCr !== null;

    if (company.currentCfoCr === null && !hasFcf) {
      missingDataChecks += 1;
    } else if (company.currentCfoCr !== null && company.currentCfoCr < 0) {
      alerts.push({
        id: `${company.companyId}:cf:neg-cfo`,
        companyId: company.companyId,
        companyName: company.companyName,
        tickerLabel: company.tickerLabel,
        exchange: company.exchange,
        sector: company.sector,
        signalType: 'DETERIORATING_CASH_FLOW',
        signalLabel: RISK_SIGNAL_LABELS.DETERIORATING_CASH_FLOW,
        severity: 'CRITICAL',
        currentValueLabel: `₹${fmtNumber(company.currentCfoCr)} Cr`,
        priorValueLabel: `₹${fmtNumber(company.priorCfoCr)} Cr`,
        changeLabel: 'Negative CFO',
        dataSource: company.dataSource,
        observedAt: company.observedAt,
        explanation: 'Operating cash flow turned negative in the latest reported fiscal period.',
        factLabel: 'VERIFIED_FACT',
        isDemo: company.isDemo,
      });
    } else if (hasCfoPair) {
      const cfoChangePct = ((company.currentCfoCr! - company.priorCfoCr!) / company.priorCfoCr!) * 100;
      if (cfoChangePct <= -25) {
        alerts.push({
          id: `${company.companyId}:cf:cfo-drop`,
          companyId: company.companyId,
          companyName: company.companyName,
          tickerLabel: company.tickerLabel,
          exchange: company.exchange,
          sector: company.sector,
          signalType: 'DETERIORATING_CASH_FLOW',
          signalLabel: RISK_SIGNAL_LABELS.DETERIORATING_CASH_FLOW,
          severity: cfoChangePct <= -45 ? 'HIGH' : 'MEDIUM',
          currentValueLabel: `₹${fmtNumber(company.currentCfoCr)} Cr`,
          priorValueLabel: `₹${fmtNumber(company.priorCfoCr)} Cr`,
          changeLabel: `${cfoChangePct.toFixed(1)}% YoY`,
          dataSource: company.dataSource,
          observedAt: company.observedAt,
          explanation: `Operating cash flow declined ${Math.abs(cfoChangePct).toFixed(1)}% compared with the prior fiscal period.`,
          factLabel: 'VERIFIED_FACT',
          isDemo: company.isDemo,
        });
      }
    } else if (company.currentFcfCr !== null && company.currentFcfCr < 0) {
      alerts.push({
        id: `${company.companyId}:cf:neg-fcf`,
        companyId: company.companyId,
        companyName: company.companyName,
        tickerLabel: company.tickerLabel,
        exchange: company.exchange,
        sector: company.sector,
        signalType: 'DETERIORATING_CASH_FLOW',
        signalLabel: RISK_SIGNAL_LABELS.DETERIORATING_CASH_FLOW,
        severity: 'MEDIUM',
        currentValueLabel: `₹${fmtNumber(company.currentFcfCr)} Cr`,
        priorValueLabel: `₹${fmtNumber(company.priorFcfCr)} Cr`,
        changeLabel: 'Negative FCF',
        dataSource: company.dataSource,
        observedAt: company.observedAt,
        explanation: 'Free cash flow is negative; verify whether driven by growth capex or working capital stress.',
        factLabel: 'VERIFIED_FACT',
        isDemo: company.isDemo,
      });
    }
  }

  alerts.sort((a, b) => {
    const rankDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (rankDiff !== 0) return rankDiff;
    return a.companyName.localeCompare(b.companyName);
  });

  const bySignal: Record<RiskRadarSignalType, number> = {
    DECLINING_PROFITABILITY: 0,
    RISING_DEBT: 0,
    PROMOTER_PLEDGING: 0,
    GOVERNANCE_CONCERN: 0,
    DETERIORATING_CASH_FLOW: 0,
  };
  let criticalCount = 0;
  let highCount = 0;
  let mediumCount = 0;
  let lowCount = 0;

  for (const alert of alerts) {
    bySignal[alert.signalType] += 1;
    if (alert.severity === 'CRITICAL') criticalCount += 1;
    else if (alert.severity === 'HIGH') highCount += 1;
    else if (alert.severity === 'MEDIUM') mediumCount += 1;
    else lowCount += 1;
  }

  return {
    alerts,
    summary: {
      totalAlerts: alerts.length,
      criticalCount,
      highCount,
      mediumCount,
      lowCount,
      missingDataChecks,
      bySignal,
    },
  };
}

export interface WatchlistEvaluationContext {
  marginOfSafetyPct: number | null;
  valuationVerdict: 'UNDERVALUED' | 'FAIRLY_VALUED' | 'OVERVALUED' | 'UNAVAILABLE';
  hasRecentQuarterlyResult: boolean;
  latestResultHeadline: string | null;
  latestResultDate: string | null;
  latestAnnouncementHeadline: string | null;
  latestAnnouncementDate: string | null;
  latestAnnouncementImportance: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | null;
  thesisStatus: OpportunityStatus | 'UNTRACKED';
  riskAlerts: ReadonlyArray<RiskRadarAlert>;
}

export function evaluateSmartWatchlistTriggers(
  rule: Pick<
    SmartWatchlistItem,
    | 'targetMarginOfSafetyPct'
    | 'alertOnValuation'
    | 'alertOnResults'
    | 'alertOnAnnouncements'
    | 'alertOnThesisDeterioration'
  >,
  ctx: WatchlistEvaluationContext,
): { triggers: SmartWatchlistTrigger[]; missingDataNotes: string[] } {
  const triggers: SmartWatchlistTrigger[] = [];
  const missingDataNotes: string[] = [];

  if (rule.alertOnValuation) {
    if (ctx.marginOfSafetyPct === null) {
      missingDataNotes.push('Margin of safety unavailable — valuation model or price missing.');
    } else if (ctx.marginOfSafetyPct >= rule.targetMarginOfSafetyPct) {
      triggers.push({
        type: 'VALUATION',
        label: 'Valuation Target Reached',
        severity: ctx.marginOfSafetyPct >= rule.targetMarginOfSafetyPct + 10 ? 'HIGH' : 'MEDIUM',
        detail: `Estimated margin of safety (${ctx.marginOfSafetyPct.toFixed(1)}%) meets or exceeds your ${rule.targetMarginOfSafetyPct.toFixed(1)}% threshold.`,
        observedAt: null,
        factLabel: 'ESTIMATE',
      });
    }
  }

  if (rule.alertOnResults && ctx.hasRecentQuarterlyResult && ctx.latestResultHeadline) {
    triggers.push({
      type: 'QUARTERLY_RESULTS',
      label: 'Quarterly Result Filing',
      severity: 'MEDIUM',
      detail: ctx.latestResultHeadline,
      observedAt: ctx.latestResultDate,
      factLabel: 'VERIFIED_FACT',
    });
  }

  if (rule.alertOnAnnouncements && ctx.latestAnnouncementHeadline) {
    const isMaterial =
      ctx.latestAnnouncementImportance === 'CRITICAL' ||
      ctx.latestAnnouncementImportance === 'HIGH';
    if (isMaterial) {
      triggers.push({
        type: 'CORPORATE_ANNOUNCEMENT',
        label: 'Material Corporate Announcement',
        severity: ctx.latestAnnouncementImportance === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
        detail: ctx.latestAnnouncementHeadline,
        observedAt: ctx.latestAnnouncementDate,
        factLabel: 'VERIFIED_FACT',
      });
    }
  }

  if (rule.alertOnThesisDeterioration) {
    if (ctx.thesisStatus === 'THESIS_BROKEN' || ctx.thesisStatus === 'DOWNGRADED') {
      triggers.push({
        type: 'THESIS_DETERIORATION',
        label: ctx.thesisStatus === 'THESIS_BROKEN' ? 'Thesis Broken' : 'Idea Downgraded',
        severity: ctx.thesisStatus === 'THESIS_BROKEN' ? 'CRITICAL' : 'HIGH',
        detail: `Opportunity Desk status moved to ${ctx.thesisStatus.replace(/_/g, ' ')}.`,
        observedAt: null,
        factLabel: 'VERIFIED_FACT',
      });
    }
    const seriousRisk = ctx.riskAlerts.find(
      (a) => a.severity === 'CRITICAL' || a.severity === 'HIGH',
    );
    if (seriousRisk) {
      triggers.push({
        type: 'THESIS_DETERIORATION',
        label: seriousRisk.signalLabel,
        severity: seriousRisk.severity,
        detail: seriousRisk.explanation,
        observedAt: seriousRisk.observedAt,
        factLabel: seriousRisk.factLabel,
      });
    }
  }

  return { triggers, missingDataNotes };
}

const HORIZON_ORDER: Record<InvestmentHorizon, number> = {
  '0_3_MONTHS': 0,
  '3_12_MONTHS': 1,
  '1_3_YEARS': 2,
  '3_5_YEARS': 3,
  '5_PLUS_YEARS': 4,
};

export function rankPersonalizedOpportunities(
  opportunities: ReadonlyArray<OpportunityRecord>,
  profile: SmartAssistantProfile,
  limit = 5,
): PersonalizedOpportunityCard[] {
  const preferredLower = new Set(profile.preferredSectors.map((s) => s.toLowerCase()));
  const targetIdx = HORIZON_ORDER[profile.investmentHorizon];

  const scored = opportunities
    .filter((o) => o.status !== 'EXITED' && o.status !== 'THESIS_BROKEN')
    .map((opp) => {
      let fitScore = opp.rankScore;
      const fitReasons: string[] = [];

      if (preferredLower.has(opp.sector.toLowerCase())) {
        fitScore += 12;
        fitReasons.push(`Matches preferred sector (${opp.sector})`);
      }

      const dist = Math.abs(HORIZON_ORDER[opp.horizon] - targetIdx);
      if (dist === 0) {
        fitScore += 10;
        fitReasons.push('Exact investment horizon match');
      } else if (dist === 1) {
        fitScore += 4;
        fitReasons.push('Adjacent investment horizon');
      }

      if (profile.riskTolerance === 'CONSERVATIVE') {
        if (opp.riskLevel === 'LOW') {
          fitScore += 10;
          fitReasons.push('Low risk fits conservative preference');
        } else if (opp.riskLevel === 'HIGH' || opp.riskLevel === 'VERY_HIGH') {
          fitScore -= 18;
          fitReasons.push('Higher risk penalized for conservative profile');
        }
      } else if (profile.riskTolerance === 'MODERATE') {
        if (opp.riskLevel === 'LOW' || opp.riskLevel === 'MEDIUM') {
          fitScore += 6;
          fitReasons.push('Balanced risk profile');
        } else if (opp.riskLevel === 'VERY_HIGH') {
          fitScore -= 10;
        }
      } else if (opp.riskLevel === 'HIGH' || opp.riskLevel === 'MEDIUM') {
        fitScore += 4;
      }

      if (opp.valuation.marginOfSafetyPct !== null && opp.valuation.marginOfSafetyPct >= 15) {
        fitScore += 5;
        fitReasons.push(`Margin of safety ${opp.valuation.marginOfSafetyPct.toFixed(1)}%`);
      }

      if (fitReasons.length === 0) {
        fitReasons.push('Ranked on deterministic quality, financial & valuation criteria');
      }

      const card: PersonalizedOpportunityCard = {
        opportunityId: opp.id,
        companyId: opp.companyId,
        companyName: opp.companyName,
        tickerLabel: opp.nseSymbol ?? opp.bseScripCode ?? opp.isin,
        exchange: opp.primaryExchange,
        sector: opp.sector,
        category: opp.category,
        horizon: opp.horizon,
        status: opp.status,
        // Never auto-publish; always preserve owner approval guardrail
        isPublished: opp.isPublished,
        approvalRequired: !opp.isPublished,
        lastPriceInr: opp.lastPriceInr,
        priceDataTier: opp.priceDataTier,
        marketDataUpdatedAt: opp.marketDataUpdatedAt,
        compositeScore: opp.scores.compositeScore,
        businessQualityScore: opp.scores.businessQualityScore,
        financialStrengthScore: opp.scores.financialStrengthScore,
        valuationAttractivenessScore: opp.scores.valuationAttractivenessScore,
        marginOfSafetyPct: opp.valuation.marginOfSafetyPct,
        intrinsicValueBaseInr: opp.valuation.intrinsicValueBaseInr,
        personalFitScore: Math.round(Math.max(0, Math.min(100, fitScore)) * 10) / 10,
        fitReasons,
        dataGapCount: opp.missingFields.length,
        factLabel: opp.lastPriceInr === null ? 'MISSING_DATA' : 'VERIFIED_FACT',
      };
      return card;
    });

  return scored
    .sort((a, b) => {
      if (b.personalFitScore !== a.personalFitScore) {
        return b.personalFitScore - a.personalFitScore;
      }
      return (b.compositeScore ?? -1) - (a.compositeScore ?? -1);
    })
    .slice(0, limit);
}

export function buildPersonalizedDigest(params: {
  id?: string;
  cadence: 'DAILY' | 'WEEKLY';
  dataAsOf: string;
  topOpportunities: ReadonlyArray<PersonalizedOpportunityCard>;
  valuationCandidates: ReadonlyArray<ValuationCandidateItem>;
  portfolioDevelopments: ReadonlyArray<PortfolioDevelopmentItem>;
  riskAlerts: ReadonlyArray<RiskRadarAlert>;
  briefing: DailyMarketBriefing;
  sourceLabel: string;
}): ResearchDigest {
  const generatedAt = new Date().toISOString();
  const dateLabel = params.dataAsOf.slice(0, 10);

  const topOpportunities: DigestEntryLine[] = params.topOpportunities.slice(0, 5).map((item) => ({
    label: `${item.tickerLabel} (${item.companyName})`,
    detail: `${item.approvalRequired ? '[Pending Owner Approval] ' : ''}Score ${item.compositeScore !== null ? `${item.compositeScore.toFixed(1)}/100` : 'Unavailable'} · Fit ${item.personalFitScore.toFixed(0)} · ${item.fitReasons[0]}`,
    factLabel: item.factLabel,
    timestamp: item.marketDataUpdatedAt,
  }));

  const valuationCandidates: DigestEntryLine[] = params.valuationCandidates
    .slice(0, 5)
    .map((item) => ({
      label: `${item.tickerLabel} (${item.companyName})`,
      detail:
        item.marginOfSafetyPct !== null && item.intrinsicValueBaseInr !== null
          ? `MoS ${item.marginOfSafetyPct.toFixed(1)}% vs base estimate ₹${item.intrinsicValueBaseInr.toFixed(0)} (${item.methodology ?? 'Model'})`
          : 'Valuation estimate or market price unavailable.',
      factLabel: item.factLabel,
      timestamp: item.marketDataUpdatedAt,
    }));

  const portfolioDevelopments: DigestEntryLine[] = params.portfolioDevelopments
    .slice(0, 5)
    .map((item) => ({
      label: `${item.tickerLabel} · ${item.headline}`,
      detail: item.detail,
      factLabel: item.factLabel,
      timestamp: item.observedAt,
    }));

  const riskWarnings: DigestEntryLine[] = params.riskAlerts.slice(0, 6).map((alert) => ({
    label: `[${alert.severity}] ${alert.tickerLabel} · ${alert.signalLabel}`,
    detail: `${alert.explanation} (${alert.priorValueLabel} → ${alert.currentValueLabel})`,
    factLabel: alert.factLabel,
    timestamp: alert.observedAt,
  }));

  const summaryBullets: DigestEntryLine[] = [
    {
      label: 'Coverage & Data Freshness',
      detail: `${params.briefing.verifiedPriceCount} of ${params.briefing.trackedCompaniesCount} tracked companies have non-unavailable prices; ${params.briefing.staleOrUnavailablePriceCount} missing or delayed.`,
      factLabel: 'VERIFIED_FACT',
      timestamp: params.dataAsOf,
    },
    {
      label: 'Risk Radar Status',
      detail: `${params.riskAlerts.length} active warning(s) across profitability, debt, pledging, governance, and cash flow.`,
      factLabel: 'VERIFIED_FACT',
      timestamp: params.dataAsOf,
    },
    {
      label: 'Approval Queue',
      detail: `${params.briefing.pendingApprovalCount} discovery candidate(s) remain unpublished awaiting explicit owner review.`,
      factLabel: 'VERIFIED_FACT',
      timestamp: params.dataAsOf,
    },
  ];

  const allEntries = [
    ...summaryBullets,
    ...topOpportunities,
    ...valuationCandidates,
    ...portfolioDevelopments,
    ...riskWarnings,
  ];
  const verifiedFactsCount = allEntries.filter((e) => e.factLabel === 'VERIFIED_FACT').length;
  const estimatesCount = allEntries.filter((e) => e.factLabel === 'ESTIMATE').length;

  return {
    id: params.id ?? crypto.randomUUID(),
    cadence: params.cadence,
    title:
      params.cadence === 'DAILY'
        ? `Daily Research Digest · ${dateLabel}`
        : `Weekly Research Digest · ${dateLabel}`,
    generatedAt,
    dataAsOf: params.dataAsOf,
    summaryBullets,
    topOpportunities,
    valuationCandidates,
    portfolioDevelopments,
    riskWarnings,
    marketBriefing: params.briefing.headline,
    verifiedFactsCount,
    estimatesCount,
    missingDataNotes: [...params.briefing.missingDataCaveats],
    sourceLabel: params.sourceLabel,
    factVsInterpretationNote: FACT_VS_INTERPRETATION_NOTE,
    complianceNote: ASSISTANT_COMPLIANCE_BANNER,
  };
}

export function computeNotificationDedupKey(
  userId: string,
  mode: WhatsAppDigestMode,
  dateBucket: string,
  entityKey: string,
): string {
  const raw = `${userId}|${mode}|${dateBucket}|${entityKey.trim().toLowerCase()}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

export function isWithinQuietHours(
  nowHhMm: string,
  startHhMm: string,
  endHhMm: string,
): boolean {
  if (!isValidClockTime(nowHhMm) || !isValidClockTime(startHhMm) || !isValidClockTime(endHhMm)) {
    return false;
  }
  if (startHhMm === endHhMm) return false;
  if (startHhMm < endHhMm) {
    return nowHhMm >= startHhMm && nowHhMm < endHhMm;
  }
  // Overnight quiet window, e.g. 21:00 -> 07:30
  return nowHhMm >= startHhMm || nowHhMm < endHhMm;
}

export function shouldAllowNotificationDispatch(params: {
  profile: SmartAssistantProfile;
  mode: WhatsAppDigestMode;
  dedupKey: string;
  recentLogs: ReadonlyArray<WhatsAppDigestDispatchLog>;
  nowIso?: string;
}): { allowed: true } | { allowed: false; status: 'DEDUPLICATED' | 'THROTTLED' | 'BLOCKED_NO_CONSENT'; reason: string } {
  const now = params.nowIso ? new Date(params.nowIso) : new Date();
  const todayUtc = now.toISOString().slice(0, 10);

  // Check mode toggle in assistant profile
  if (params.mode === 'DAILY' && !params.profile.whatsappModes.daily) {
    return {
      allowed: false,
      status: 'BLOCKED_NO_CONSENT',
      reason: 'Daily WhatsApp digest mode is disabled in Smart Assistant preferences.',
    };
  }
  if (params.mode === 'WEEKLY' && !params.profile.whatsappModes.weekly) {
    return {
      allowed: false,
      status: 'BLOCKED_NO_CONSENT',
      reason: 'Weekly WhatsApp digest mode is disabled in Smart Assistant preferences.',
    };
  }
  if (params.mode === 'CRITICAL_ALERT' && !params.profile.whatsappModes.criticalAlerts) {
    return {
      allowed: false,
      status: 'BLOCKED_NO_CONSENT',
      reason: 'Critical-alert WhatsApp mode is disabled in Smart Assistant preferences.',
    };
  }

  // Deduplication check (never send identical dedup key twice)
  const duplicate = params.recentLogs.find(
    (log) =>
      log.dedupKey === params.dedupKey &&
      (log.status === 'SENT' || log.status === 'UNCONFIGURED'),
  );
  if (duplicate) {
    return {
      allowed: false,
      status: 'DEDUPLICATED',
      reason: `Duplicate message suppressed (matching key already logged at ${duplicate.attemptedAt.slice(0, 16)} UTC).`,
    };
  }

  // Overload throttle cap (count SENT + UNCONFIGURED previews from today toward cap)
  const countToday = params.recentLogs.filter(
    (log) =>
      log.attemptedAt.slice(0, 10) === todayUtc &&
      (log.status === 'SENT' || log.status === 'UNCONFIGURED'),
  ).length;

  // Allow critical alerts one extra slot above normal cap only if strictly under 2x cap
  const effectiveCap =
    params.mode === 'CRITICAL_ALERT'
      ? Math.max(params.profile.maxAlertsPerDay + 1, params.profile.maxAlertsPerDay)
      : params.profile.maxAlertsPerDay;

  if (countToday >= effectiveCap) {
    return {
      allowed: false,
      status: 'THROTTLED',
      reason: `Daily alert cap reached (${countToday}/${params.profile.maxAlertsPerDay}) to prevent notification overload.`,
    };
  }

  // Quiet hours throttle for non-critical digests
  const hhMm = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`;
  if (
    params.mode !== 'CRITICAL_ALERT' &&
    isWithinQuietHours(hhMm, params.profile.quietHoursStart, params.profile.quietHoursEnd)
  ) {
    return {
      allowed: false,
      status: 'THROTTLED',
      reason: `Current time (${hhMm} UTC) is inside configured quiet hours (${params.profile.quietHoursStart}–${params.profile.quietHoursEnd}).`,
    };
  }

  return { allowed: true };
}
