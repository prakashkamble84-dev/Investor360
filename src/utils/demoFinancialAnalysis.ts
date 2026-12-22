import type { AccountingBasis, StatementPeriod } from '../types/market.ts';
import type {
  CompanyFinancialAnalysisResponse,
  FinancialCompaniesListResponse,
  FinancialCompanySummary,
  RawFinancialStatementInput,
  SectorPeerRow,
  ShareholdingQuarterRecord,
} from '../types/financialAnalysis.ts';
import {
  buildStructuredStatements,
  computeCfoToPatRatio,
  computeFinancialDiagnostics,
  computeMarginPct,
  computeMultiYearSummaryMetrics,
} from './financialAnalysis.ts';
import { buildDemoScreenerUniverse, computeDebtToEquity } from './screener.ts';

interface DemoSeedCompanyData {
  companyId: string;
  statements: RawFinancialStatementInput[];
  shareholding: ShareholdingQuarterRecord[];
}

function makeAnnualRow(
  companyId: string,
  accountingBasis: AccountingBasis,
  fiscalYear: string,
  reportingPeriodEnd: string,
  vals: {
    rev: number | null;
    ebitda: number | null;
    ebit: number | null;
    pat: number | null;
    eps: number | null;
    cfo: number | null;
    capex: number | null;
    debt: number | null;
    cash: number | null;
    equity: number | null;
    wc: number | null;
    shares: number | null;
    roe: number | null;
    roce: number | null;
  },
  sourceFilingRef = 'DEMO Ind AS Annual Report',
): RawFinancialStatementInput {
  return {
    id: `${companyId}-${accountingBasis.toLowerCase()}-${fiscalYear}`,
    companyId,
    fiscalYear,
    periodType: 'ANNUAL',
    accountingBasis,
    reportingPeriodEnd,
    revenueCr: vals.rev,
    ebitdaCr: vals.ebitda,
    ebitCr: vals.ebit,
    patCr: vals.pat,
    epsInr: vals.eps,
    cfoCr: vals.cfo,
    capexCr: vals.capex,
    freeCashFlowCr: null, // Computed deterministically from CFO - CapEx unless missing
    totalDebtCr: vals.debt,
    cashAndEquivalentsCr: vals.cash,
    shareholdersEquityCr: vals.equity,
    workingCapitalCr: vals.wc,
    sharesOutstandingCr: vals.shares,
    roePct: vals.roe,
    rocePct: vals.roce,
    sourceFilingRef,
    updatedAt: '2026-11-24T18:00:00+05:30',
  };
}

function makeQuarterOrTtmRow(
  companyId: string,
  accountingBasis: AccountingBasis,
  fiscalYear: string,
  periodType: StatementPeriod,
  reportingPeriodEnd: string,
  vals: {
    rev: number | null;
    ebitda: number | null;
    ebit: number | null;
    pat: number | null;
    eps: number | null;
    cfo?: number | null;
    capex?: number | null;
    debt?: number | null;
    cash?: number | null;
    equity?: number | null;
    wc?: number | null;
    shares?: number | null;
    roe?: number | null;
    roce?: number | null;
  },
  sourceFilingRef = 'DEMO SEBI Reg 33 Filing',
): RawFinancialStatementInput {
  return {
    id: `${companyId}-${accountingBasis.toLowerCase()}-${periodType}-${fiscalYear}`,
    companyId,
    fiscalYear,
    periodType,
    accountingBasis,
    reportingPeriodEnd,
    revenueCr: vals.rev,
    ebitdaCr: vals.ebitda,
    ebitCr: vals.ebit,
    patCr: vals.pat,
    epsInr: vals.eps,
    cfoCr: vals.cfo ?? null,
    capexCr: vals.capex ?? null,
    freeCashFlowCr: null,
    totalDebtCr: vals.debt ?? null,
    cashAndEquivalentsCr: vals.cash ?? null,
    shareholdersEquityCr: vals.equity ?? null,
    workingCapitalCr: vals.wc ?? null,
    sharesOutstandingCr: vals.shares ?? null,
    roePct: vals.roe ?? null,
    rocePct: vals.roce ?? null,
    sourceFilingRef,
    updatedAt: '2026-11-12T17:45:00+05:30',
  };
}

function makeShareholding(
  companyId: string,
  quarterLabel: string,
  quarterEndDate: string,
  promoterPct: number | null,
  promoterPledgedPct: number | null,
  fiiPct: number | null,
  diiPct: number | null,
  publicPct: number | null,
  totalSharesCr: number | null,
): ShareholdingQuarterRecord {
  return {
    id: `${companyId}-sh-${quarterLabel.replace(/\s+/g, '-')}`,
    companyId,
    quarterLabel,
    quarterEndDate,
    promoterPct,
    promoterPledgedPct,
    fiiPct,
    diiPct,
    publicPct,
    totalSharesCr,
    sourceFilingRef: 'DEMO SEBI Reg 31 Shareholding',
    updatedAt: '2026-10-21T18:10:00+05:30',
  };
}

const DEMO_YEARS = [
  ['FY2017', '2017-03-31'],
  ['FY2018', '2018-03-31'],
  ['FY2019', '2019-03-31'],
  ['FY2020', '2020-03-31'],
  ['FY2021', '2021-03-31'],
  ['FY2022', '2022-03-31'],
  ['FY2023', '2023-03-31'],
  ['FY2024', '2024-03-31'],
  ['FY2025', '2025-03-31'],
  ['FY2026', '2026-03-31'],
] as const;

function buildDemoCompanyDatasets(): Map<string, DemoSeedCompanyData> {
  const map = new Map<string, DemoSeedCompanyData>();

  // 1. TCS (Consistent Compounder, 10Y Consolidated + Standalone, Zero Pledge, Strong CFO/PAT)
  const tcsConsol = [
    [117966, 32311, 30324, 26289, 66.7, 25223, 1988, 289, 41230, 86214, 32140, 394.0, 32.6, 40.2],
    [123104, 32516, 30502, 25826, 67.4, 25067, 1862, 247, 36480, 85128, 30980, 382.9, 30.1, 37.8],
    [146463, 39506, 37450, 31472, 83.9, 28593, 2231, 62, 41890, 89446, 34420, 375.2, 36.1, 45.4],
    [156949, 42110, 38580, 32340, 86.2, 32369, 3249, 8174, 44310, 84126, 33690, 375.2, 37.3, 46.8],
    [164177, 46546, 42481, 32430, 87.7, 38802, 3176, 7795, 48220, 86433, 35880, 369.9, 38.0, 48.9],
    [191754, 53057, 48453, 38327, 104.7, 39949, 2995, 7818, 49810, 89139, 37410, 365.9, 43.6, 54.9],
    [225458, 59259, 54237, 42147, 115.2, 41965, 3100, 7688, 46200, 90424, 39640, 365.9, 46.9, 58.6],
    [240893, 64296, 59311, 45908, 126.9, 44338, 2674, 8021, 45980, 90489, 41120, 361.8, 50.7, 62.4],
    [255324, 68140, 62812, 48620, 134.4, 47690, 2940, 7840, 47350, 94820, 42860, 361.8, 51.3, 63.1],
    [271665, 72535, 66910, 51810, 143.2, 50840, 3180, 7620, 49120, 100780, 44720, 361.8, 51.4, 63.8],
  ].map((r, i) =>
    makeAnnualRow('demo-tcs', 'CONSOLIDATED', DEMO_YEARS[i][0], DEMO_YEARS[i][1], {
      rev: r[0],
      ebitda: r[1],
      ebit: r[2],
      pat: r[3],
      eps: r[4],
      cfo: r[5],
      capex: r[6],
      debt: r[7],
      cash: r[8],
      equity: r[9],
      wc: r[10],
      shares: r[11],
      roe: r[12],
      roce: r[13],
    }),
  );

  const tcsStandalone = tcsConsol.map((row) => ({
    ...row,
    id: `${row.id}-std`,
    accountingBasis: 'STANDALONE' as const,
    revenueCr: row.revenueCr ? Math.round(row.revenueCr * 0.84) : null,
    ebitdaCr: row.ebitdaCr ? Math.round(row.ebitdaCr * 0.87) : null,
    ebitCr: row.ebitCr ? Math.round(row.ebitCr * 0.88) : null,
    patCr: row.patCr ? Math.round(row.patCr * 0.91) : null,
    cfoCr: row.cfoCr ? Math.round(row.cfoCr * 0.89) : null,
    sourceFilingRef: 'DEMO Ind AS Standalone Annual Report',
  }));

  const tcsQuarterly = [
    makeQuarterOrTtmRow('demo-tcs', 'CONSOLIDATED', 'FY2025', 'Q1', '2024-06-30', { rev: 62613, ebitda: 16662, ebit: 15442, pat: 12040, eps: 33.28 }),
    makeQuarterOrTtmRow('demo-tcs', 'CONSOLIDATED', 'FY2025', 'Q2', '2024-09-30', { rev: 64259, ebitda: 16890, ebit: 15465, pat: 11909, eps: 32.92 }),
    makeQuarterOrTtmRow('demo-tcs', 'CONSOLIDATED', 'FY2025', 'Q3', '2024-12-31', { rev: 63973, ebitda: 17120, ebit: 15665, pat: 12380, eps: 34.22 }),
    makeQuarterOrTtmRow('demo-tcs', 'CONSOLIDATED', 'FY2025', 'Q4', '2025-03-31', { rev: 64479, ebitda: 17468, ebit: 16240, pat: 12291, eps: 33.97 }),
    makeQuarterOrTtmRow('demo-tcs', 'CONSOLIDATED', 'FY2026', 'Q1', '2025-06-30', { rev: 66840, ebitda: 17845, ebit: 16470, pat: 12780, eps: 35.32 }),
    makeQuarterOrTtmRow('demo-tcs', 'CONSOLIDATED', 'FY2026', 'Q2', '2025-09-30', { rev: 68190, ebitda: 18230, ebit: 16820, pat: 13040, eps: 36.04 }),
    makeQuarterOrTtmRow('demo-tcs', 'CONSOLIDATED', 'FY2026', 'TTM', '2026-09-30', {
      rev: 277140, ebitda: 74040, ebit: 68310, pat: 52890, eps: 146.18,
      cfo: 51680, capex: 3210, debt: 7620, cash: 50420, equity: 100780, wc: 44900, shares: 361.8, roe: 51.4, roce: 63.8,
    }, 'DEMO Ind AS TTM Filing'),
  ];

  const tcsShareholding = [
    makeShareholding('demo-tcs', 'Q3 FY2025', '2024-12-31', 71.77, 0.0, 12.68, 10.65, 4.9, 361.81),
    makeShareholding('demo-tcs', 'Q4 FY2025', '2025-03-31', 71.77, 0.0, 12.54, 10.82, 4.87, 361.81),
    makeShareholding('demo-tcs', 'Q1 FY2026', '2025-06-30', 71.77, 0.0, 12.48, 10.91, 4.84, 361.81),
    makeShareholding('demo-tcs', 'Q2 FY2026', '2025-09-30', 71.77, 0.0, 12.42, 11.01, 4.8, 361.81),
  ];

  map.set('demo-tcs', {
    companyId: 'demo-tcs',
    statements: [...tcsConsol, ...tcsStandalone, ...tcsQuarterly],
    shareholding: tcsShareholding,
  });

  // 2. Kalpataru Projects International Ltd. (Rising debt + margin pressure + CFO/PAT mismatch + promoter pledge + dilution)
  const kpilConsol = [
    [7628, 795, 650, 268, 17.46, 392, 184, 1980, 310, 2540, 1420, 15.35, 11.0, 14.2],
    [8742, 926, 758, 322, 20.98, 440, 210, 2240, 340, 2830, 1690, 15.35, 12.0, 15.1],
    [10840, 1159, 955, 465, 30.29, 412, 245, 2590, 360, 3240, 2180, 15.35, 15.3, 17.4],
    [12676, 1344, 1042, 439, 28.41, 310, 290, 3120, 395, 3610, 2740, 15.45, 12.8, 15.8],
    [12949, 1360, 1018, 662, 44.46, 780, 260, 2980, 460, 4120, 2650, 14.89, 17.1, 16.2],
    [14777, 1300, 932, 535, 35.93, 295, 340, 3280, 520, 4560, 3390, 14.89, 12.3, 14.5],
    [16361, 1423, 1030, 441, 27.14, 185, 410, 3690, 580, 4920, 4120, 16.24, 9.3, 13.1],
    [19626, 1629, 1165, 516, 31.77, 340, 495, 4310, 620, 5410, 5180, 16.24, 9.9, 14.2],
    [22140, 1749, 1220, 598, 34.77, 290, 540, 4980, 640, 6190, 6140, 17.2, 10.3, 14.8],
    [25480, 1680, 1095, 716, 40.91, -140, 615, 5580, 690, 7540, 7480, 17.5, 12.1, 15.8],
  ].map((r, i) =>
    makeAnnualRow('demo-kpil', 'CONSOLIDATED', DEMO_YEARS[i][0], DEMO_YEARS[i][1], {
      rev: r[0],
      ebitda: r[1],
      ebit: r[2],
      pat: r[3],
      eps: r[4],
      cfo: r[5],
      capex: r[6],
      debt: r[7],
      cash: r[8],
      equity: r[9],
      wc: r[10],
      shares: r[11],
      roe: r[12],
      roce: r[13],
    }),
  );

  const kpilQuarterly = [
    makeQuarterOrTtmRow('demo-kpil', 'CONSOLIDATED', 'FY2025', 'Q1', '2024-06-30', { rev: 4587, ebitda: 378, ebit: 256, pat: 84, eps: 5.17 }),
    makeQuarterOrTtmRow('demo-kpil', 'CONSOLIDATED', 'FY2025', 'Q2', '2024-09-30', { rev: 4930, ebitda: 412, ebit: 284, pat: 126, eps: 7.75 }),
    makeQuarterOrTtmRow('demo-kpil', 'CONSOLIDATED', 'FY2025', 'Q3', '2024-12-31', { rev: 5732, ebitda: 462, ebit: 325, pat: 142, eps: 8.26 }),
    makeQuarterOrTtmRow('demo-kpil', 'CONSOLIDATED', 'FY2025', 'Q4', '2025-03-31', { rev: 6891, ebitda: 497, ebit: 355, pat: 246, eps: 14.3 }),
    makeQuarterOrTtmRow('demo-kpil', 'CONSOLIDATED', 'FY2026', 'Q1', '2025-06-30', { rev: 5340, ebitda: 405, ebit: 278, pat: 112, eps: 6.4 }),
    makeQuarterOrTtmRow('demo-kpil', 'CONSOLIDATED', 'FY2026', 'Q2', '2025-09-30', { rev: 5890, ebitda: 441, ebit: 302, pat: 148, eps: 8.46 }),
    makeQuarterOrTtmRow('demo-kpil', 'CONSOLIDATED', 'FY2026', 'TTM', '2026-09-30', {
      rev: 23853, ebitda: 1805, ebit: 1260, pat: 648, eps: 37.42,
      cfo: -95, capex: 615, debt: 5580, cash: 690, equity: 7540, wc: 7480, shares: 17.5, roe: 12.1, roce: 15.8,
    }, 'DEMO Ind AS TTM Filing'),
  ];

  const kpilShareholding = [
    makeShareholding('demo-kpil', 'Q3 FY2025', '2024-12-31', 40.6, 33.4, 11.2, 34.8, 13.4, 16.24),
    makeShareholding('demo-kpil', 'Q4 FY2025', '2025-03-31', 37.9, 29.8, 12.4, 36.1, 13.6, 17.2),
    makeShareholding('demo-kpil', 'Q1 FY2026', '2025-06-30', 37.4, 27.6, 12.9, 36.4, 13.3, 17.5),
    makeShareholding('demo-kpil', 'Q2 FY2026', '2025-09-30', 37.1, 24.8, 13.2, 36.5, 13.2, 17.5),
  ];

  map.set('demo-kpil', {
    companyId: 'demo-kpil',
    statements: [...kpilConsol, ...kpilQuarterly],
    shareholding: kpilShareholding,
  });

  // 3. Cummins India Ltd. (Cyclical / Margin-Volatile Capital Goods, Standalone primary + Consolidated available)
  const cumminsStandalone = [
    [5077, 802, 717, 735, 26.52, 540, 124, 251, 890, 3742, 1180, 27.72, 21.1, 26.4],
    [5082, 732, 638, 708, 25.54, 495, 145, 252, 920, 3986, 1290, 27.72, 18.3, 24.1],
    [5659, 865, 755, 723, 26.08, 410, 230, 309, 980, 4131, 1410, 27.72, 17.8, 24.6],
    [5158, 583, 464, 629, 22.69, 610, 240, 485, 1120, 4175, 1210, 27.72, 15.1, 18.5],
    [4329, 580, 455, 618, 22.29, 745, 115, 16, 1340, 4407, 980, 27.72, 14.4, 18.9],
    [6140, 884, 750, 887, 32.0, 620, 140, 394, 1480, 4852, 1360, 27.72, 19.2, 23.4],
    [7744, 1239, 1098, 1130, 40.76, 860, 165, 349, 1640, 5372, 1590, 27.72, 22.1, 28.8],
    [8959, 1765, 1605, 1661, 59.92, 1340, 210, 99, 1890, 6161, 1710, 27.72, 28.8, 36.2],
    [10180, 2005, 1828, 1910, 68.9, 1490, 245, 115, 2040, 6780, 1850, 27.72, 29.5, 37.1],
    [12175, 2398, 2195, 2374, 85.64, 1820, 280, 142, 2290, 8075, 2090, 27.72, 29.4, 37.5],
  ].map((r, i) =>
    makeAnnualRow('demo-cummins', 'STANDALONE', DEMO_YEARS[i][0], DEMO_YEARS[i][1], {
      rev: r[0],
      ebitda: r[1],
      ebit: r[2],
      pat: r[3],
      eps: r[4],
      cfo: r[5],
      capex: r[6],
      debt: r[7],
      cash: r[8],
      equity: r[9],
      wc: r[10],
      shares: r[11],
      roe: r[12],
      roce: r[13],
    }, 'DEMO Ind AS Standalone Annual Report'),
  );

  const cumminsConsol = cumminsStandalone.slice(-5).map((row) => ({
    ...row,
    id: `${row.id}-consol`,
    accountingBasis: 'CONSOLIDATED' as const,
    revenueCr: row.revenueCr ? Math.round(row.revenueCr * 1.015) : null,
    patCr: row.patCr ? Math.round(row.patCr * 1.04) : null,
    sourceFilingRef: 'DEMO Ind AS Consolidated Annual Report',
  }));

  const cumminsQuarterly = [
    makeQuarterOrTtmRow('demo-cummins', 'STANDALONE', 'FY2025', 'Q1', '2024-06-30', { rev: 2304, ebitda: 468, ebit: 424, pat: 420, eps: 15.15 }),
    makeQuarterOrTtmRow('demo-cummins', 'STANDALONE', 'FY2025', 'Q2', '2024-09-30', { rev: 2492, ebitda: 482, ebit: 438, pat: 451, eps: 16.27 }),
    makeQuarterOrTtmRow('demo-cummins', 'STANDALONE', 'FY2025', 'Q3', '2024-12-31', { rev: 2684, ebitda: 525, ebit: 480, pat: 514, eps: 18.54 }),
    makeQuarterOrTtmRow('demo-cummins', 'STANDALONE', 'FY2025', 'Q4', '2025-03-31', { rev: 2700, ebitda: 530, ebit: 486, pat: 525, eps: 18.94 }),
    makeQuarterOrTtmRow('demo-cummins', 'STANDALONE', 'FY2026', 'Q1', '2025-06-30', { rev: 2890, ebitda: 568, ebit: 520, pat: 562, eps: 20.27 }),
    makeQuarterOrTtmRow('demo-cummins', 'STANDALONE', 'FY2026', 'Q2', '2025-09-30', { rev: 3045, ebitda: 598, ebit: 548, pat: 590, eps: 21.28 }),
    makeQuarterOrTtmRow('demo-cummins', 'STANDALONE', 'FY2026', 'TTM', '2026-09-30', {
      rev: 11319, ebitda: 2221, ebit: 2034, pat: 2191, eps: 79.04,
      cfo: 1710, capex: 275, debt: 142, cash: 2290, equity: 8075, wc: 2090, shares: 27.72, roe: 29.4, roce: 37.5,
    }, 'DEMO Ind AS Standalone TTM'),
  ];

  const cumminsShareholding = [
    makeShareholding('demo-cummins', 'Q3 FY2025', '2024-12-31', 51.0, 0.0, 18.4, 21.1, 9.5, 27.72),
    makeShareholding('demo-cummins', 'Q4 FY2025', '2025-03-31', 51.0, 0.0, 18.7, 21.0, 9.3, 27.72),
    makeShareholding('demo-cummins', 'Q1 FY2026', '2025-06-30', 51.0, 0.0, 19.1, 20.8, 9.1, 27.72),
    makeShareholding('demo-cummins', 'Q2 FY2026', '2025-09-30', 51.0, 0.0, 19.3, 20.7, 9.0, 27.72),
  ];

  map.set('demo-cummins', {
    companyId: 'demo-cummins',
    statements: [...cumminsStandalone, ...cumminsConsol, ...cumminsQuarterly],
    shareholding: cumminsShareholding,
  });

  // 4. Persistent Systems Ltd. (IT Sector Peer for TCS & Accelya, minor ESOP dilution)
  const persistentConsol = [
    [2878, 454, 305, 301, 37.63, 355, 88, 2, 410, 1899, 540, 8.0, 16.5, 21.4],
    [3034, 469, 310, 323, 40.38, 390, 95, 2, 490, 2127, 580, 8.0, 16.1, 20.8],
    [3366, 581, 424, 352, 44.39, 448, 82, 1, 610, 2345, 640, 7.93, 15.7, 20.9],
    [3566, 493, 327, 340, 44.44, 418, 112, 5, 680, 2386, 690, 7.65, 14.4, 18.6],
    [4188, 683, 507, 451, 58.95, 720, 125, 4, 980, 2796, 820, 7.65, 17.4, 22.8],
    [5711, 958, 792, 690, 90.2, 815, 194, 432, 910, 3368, 1080, 7.65, 22.4, 27.6],
    [8351, 1519, 1247, 921, 120.39, 1054, 285, 428, 940, 3965, 1460, 7.65, 25.1, 29.8],
    [9822, 1690, 1381, 1093, 141.95, 1245, 272, 218, 1180, 4958, 1690, 15.4, 24.5, 30.4],
    [11938, 2125, 1768, 1380, 88.46, 1520, 310, 290, 1410, 5840, 1980, 15.6, 25.6, 31.8],
    [14194, 2583, 2154, 1698, 107.47, 1810, 345, 415, 1620, 6820, 2240, 15.8, 26.8, 33.1],
  ].map((r, i) =>
    makeAnnualRow('demo-persistent', 'CONSOLIDATED', DEMO_YEARS[i][0], DEMO_YEARS[i][1], {
      rev: r[0],
      ebitda: r[1],
      ebit: r[2],
      pat: r[3],
      eps: r[4],
      cfo: r[5],
      capex: r[6],
      debt: r[7],
      cash: r[8],
      equity: r[9],
      wc: r[10],
      shares: r[11],
      roe: r[12],
      roce: r[13],
    }),
  );
  // Normalize FY2017-2023 share count to post-split 1:2 basis so dilution check reflects true ~4% ESOP issuance cleanly
  for (let i = 0; i < 7; i += 1) {
    persistentConsol[i] = {
      ...persistentConsol[i],
      sharesOutstandingCr: Number(((persistentConsol[i].sharesOutstandingCr ?? 7.65) * 2).toFixed(2)),
    };
  }
  const persistentShareholding = [
    makeShareholding('demo-persistent', 'Q3 FY2025', '2024-12-31', 30.68, 0.0, 24.8, 27.1, 17.42, 15.59),
    makeShareholding('demo-persistent', 'Q4 FY2025', '2025-03-31', 30.65, 0.0, 25.1, 26.9, 17.35, 15.64),
    makeShareholding('demo-persistent', 'Q1 FY2026', '2025-06-30', 30.52, 0.0, 25.4, 27.2, 16.88, 15.72),
    makeShareholding('demo-persistent', 'Q2 FY2026', '2025-09-30', 30.48, 0.0, 25.6, 27.4, 16.52, 15.8),
  ];
  map.set('demo-persistent', {
    companyId: 'demo-persistent',
    statements: [
      ...persistentConsol,
      makeQuarterOrTtmRow('demo-persistent', 'CONSOLIDATED', 'FY2026', 'Q1', '2025-06-30', { rev: 3420, ebitda: 618, ebit: 515, pat: 412, eps: 26.2 }),
      makeQuarterOrTtmRow('demo-persistent', 'CONSOLIDATED', 'FY2026', 'Q2', '2025-09-30', { rev: 3610, ebitda: 662, ebit: 554, pat: 445, eps: 28.16 }),
      makeQuarterOrTtmRow('demo-persistent', 'CONSOLIDATED', 'FY2026', 'TTM', '2026-09-30', {
        rev: 14480, ebitda: 2635, ebit: 2195, pat: 1742, eps: 110.25, cfo: 1840, capex: 345, debt: 415, cash: 1620, equity: 6820, wc: 2240, shares: 15.8, roe: 26.8, roce: 33.1,
      }),
    ],
    shareholding: persistentShareholding,
  });

  // 5. Accelya Solutions India Ltd. (BSE-only IT peer with partial null working capital in early years)
  const accelyaConsol = [
    [362, 134, 121, 86, 57.7, 94, 14, 0, 125, 198, null, 1.49, 44.1, 56.2],
    [388, 142, 126, 91, 61.1, 98, 16, 0, 140, 212, null, 1.49, 43.8, 55.4],
    [418, 154, 136, 99, 66.4, 108, 18, 12, 162, 234, 74, 1.49, 43.2, 54.8],
    [412, 148, 124, 92, 61.7, 114, 15, 22, 184, 248, 69, 1.49, 38.2, 48.6],
    [301, 82, 52, 42, 28.2, 89, 11, 18, 210, 252, 54, 1.49, 16.8, 21.4],
    [368, 128, 96, 76, 51.0, 96, 12, 14, 228, 266, 63, 1.49, 29.3, 38.2],
    [471, 174, 144, 109, 73.2, 124, 15, 11, 246, 285, 81, 1.49, 39.6, 51.2],
    [511, 191, 158, 117, 78.5, 131, 17, 9, 261, 299, 88, 1.49, 40.1, 51.8],
    [544, 202, 168, 121, 81.2, 138, 18, 7, 274, 312, 92, 1.49, 39.8, 51.5],
    [584, 216, 180, 135, 90.6, 146, 19, 6, 291, 336, 98, 1.49, 40.2, 52.1],
  ].map((r, i) =>
    makeAnnualRow('demo-bse-accelya', 'CONSOLIDATED', DEMO_YEARS[i][0], DEMO_YEARS[i][1], {
      rev: r[0],
      ebitda: r[1],
      ebit: r[2],
      pat: r[3],
      eps: r[4],
      cfo: r[5],
      capex: r[6],
      debt: r[7],
      cash: r[8],
      equity: r[9],
      wc: r[10],
      shares: r[11],
      roe: r[12],
      roce: r[13],
    }),
  );
  map.set('demo-bse-accelya', {
    companyId: 'demo-bse-accelya',
    statements: [
      ...accelyaConsol,
      makeQuarterOrTtmRow('demo-bse-accelya', 'CONSOLIDATED', 'FY2026', 'Q1', '2025-06-30', { rev: 148, ebitda: 55, ebit: 46, pat: 34, eps: 22.8 }),
      makeQuarterOrTtmRow('demo-bse-accelya', 'CONSOLIDATED', 'FY2026', 'Q2', '2025-09-30', { rev: 152, ebitda: 57, ebit: 48, pat: 36, eps: 24.2 }),
    ],
    shareholding: [
      makeShareholding('demo-bse-accelya', 'Q1 FY2026', '2025-06-30', 74.66, 0.0, 0.42, 0.85, 24.07, 1.49),
      makeShareholding('demo-bse-accelya', 'Q2 FY2026', '2025-09-30', 74.66, 0.0, 0.44, 0.88, 24.02, 1.49),
    ],
  });

  // 6. Bharat Precision Forgings Ltd. (Sparse / Unavailable Data Demonstration — only 2 annual years, missing CFO/Debt/Shareholding)
  map.set('demo-missing-metrics', {
    companyId: 'demo-missing-metrics',
    statements: [
      makeAnnualRow('demo-missing-metrics', 'STANDALONE', 'FY2024', '2024-03-31', {
        rev: 382, ebitda: 58, ebit: 44, pat: 28, eps: null, cfo: null, capex: null, debt: null, cash: null, equity: 162, wc: null, shares: null, roe: 17.3, roce: 22.1,
      }, 'DEMO BSE SME Red Herring Filing'),
      makeAnnualRow('demo-missing-metrics', 'STANDALONE', 'FY2025', '2025-03-31', {
        rev: 435, ebitda: 64, ebit: 48, pat: null, eps: null, cfo: null, capex: null, debt: null, cash: null, equity: 192, wc: null, shares: null, roe: 16.2, roce: 21.5,
      }, 'DEMO BSE Annual Filing (Partial)'),
    ],
    shareholding: [],
  });

  return map;
}

const DEMO_DATASETS = buildDemoCompanyDatasets();

export function getDemoFinancialCompanies(): FinancialCompaniesListResponse {
  const universe = buildDemoScreenerUniverse();
  const summaries: FinancialCompanySummary[] = universe
    .filter((row) => DEMO_DATASETS.has(row.id))
    .map((row) => {
      const ds = DEMO_DATASETS.get(row.id)!;
      const bases: AccountingBasis[] = [];
      if (ds.statements.some((s) => s.accountingBasis === 'CONSOLIDATED')) {
        bases.push('CONSOLIDATED');
      }
      if (ds.statements.some((s) => s.accountingBasis === 'STANDALONE')) {
        bases.push('STANDALONE');
      }
      const primaryBasis = bases[0] ?? 'CONSOLIDATED';
      const annualYearsCount = ds.statements.filter(
        (s) => s.accountingBasis === primaryBasis && s.periodType === 'ANNUAL',
      ).length;
      const quarterlyPeriodsCount = ds.statements.filter(
        (s) =>
          s.accountingBasis === primaryBasis &&
          (s.periodType === 'Q1' || s.periodType === 'Q2' || s.periodType === 'Q3' || s.periodType === 'Q4'),
      ).length;

      return {
        id: row.id,
        isin: row.isin,
        nseSymbol: row.nseSymbol,
        bseScripCode: row.bseScripCode,
        primaryExchange: row.primaryExchange,
        companyName: row.companyName,
        sector: row.sector,
        industry: row.industry,
        marketCapCategory: row.marketCapCategory,
        fiscalYearEndMonth: 3,
        lastPriceInr: row.lastPriceInr,
        marketCapCr: row.marketCapCr,
        peRatio: row.peRatio,
        pbRatio: row.pbRatio,
        priceDataTier: row.priceDataTier,
        marketDataSource: row.marketDataSource,
        marketDataUpdatedAt: row.marketDataUpdatedAt,
        availableBases: bases,
        annualYearsCount,
        quarterlyPeriodsCount,
        isDemo: true,
      };
    });

  return {
    mode: 'demo',
    databaseConnected: false,
    databaseNotice: 'DEMO mode active — displaying illustrative NSE & BSE multi-year sample statements only.',
    companies: summaries,
    fetchedAt: new Date().toISOString(),
  };
}

export function getDemoCompanyFinancialAnalysis(
  companyId: string,
  requestedBasis: AccountingBasis,
): CompanyFinancialAnalysisResponse | null {
  const list = getDemoFinancialCompanies();
  const company = list.companies.find((c) => c.id === companyId) ?? null;
  if (!company) return null;

  const ds = DEMO_DATASETS.get(company.id);
  if (!ds) return null;

  const structured = buildStructuredStatements(ds.statements, requestedBasis);
  const summaryMetrics = computeMultiYearSummaryMetrics(structured.annualStatements);
  const diagnostics = computeFinancialDiagnostics(structured.annualStatements, ds.shareholding);

  const universe = buildDemoScreenerUniverse();
  const peers: SectorPeerRow[] = universe
    .filter((u) => u.sector === company.sector)
    .map((u) => {
      const peerDs = DEMO_DATASETS.get(u.id);
      if (peerDs) {
        const peerBasis: AccountingBasis = peerDs.statements.some(
          (s) => s.accountingBasis === 'CONSOLIDATED',
        )
          ? 'CONSOLIDATED'
          : 'STANDALONE';
        const peerStructured = buildStructuredStatements(peerDs.statements, peerBasis);
        const latestStmt =
          peerStructured.ttmStatement ??
          peerStructured.annualStatements[peerStructured.annualStatements.length - 1] ??
          null;
        const latestSh =
          peerDs.shareholding[peerDs.shareholding.length - 1] ?? null;

        return {
          companyId: u.id,
          isin: u.isin,
          nseSymbol: u.nseSymbol,
          bseScripCode: u.bseScripCode,
          companyName: u.companyName,
          primaryExchange: u.primaryExchange,
          industry: u.industry,
          marketCapCategory: u.marketCapCategory,
          isCurrentCompany: u.id === company.id,
          lastPriceInr: u.lastPriceInr,
          priceDataTier: u.priceDataTier,
          marketCapCr: u.marketCapCr,
          peRatio: u.peRatio,
          latestPeriodLabel: latestStmt?.periodLabel ?? null,
          accountingBasis: latestStmt?.accountingBasis ?? null,
          revenueCr: latestStmt?.revenueCr ?? null,
          ebitdaMarginPct: computeMarginPct(latestStmt?.ebitdaCr, latestStmt?.revenueCr),
          netMarginPct: computeMarginPct(latestStmt?.patCr, latestStmt?.revenueCr),
          roePct: latestStmt?.roePct ?? u.roePct,
          rocePct: latestStmt?.rocePct ?? u.rocePct,
          debtToEquity:
            latestStmt?.debtToEquity ??
            computeDebtToEquity(latestStmt?.totalDebtCr, latestStmt?.shareholdersEquityCr) ??
            u.debtToEquity,
          cfoToPatRatio: computeCfoToPatRatio(latestStmt?.cfoCr, latestStmt?.patCr),
          promoterPledgedPct: latestSh?.promoterPledgedPct ?? null,
          sourceLabel: latestStmt?.sourceFilingRef ?? u.fundamentalSource,
          updatedAt: latestStmt?.updatedAt ?? u.fundamentalUpdatedAt,
          isDemo: true,
        };
      }

      return {
        companyId: u.id,
        isin: u.isin,
        nseSymbol: u.nseSymbol,
        bseScripCode: u.bseScripCode,
        companyName: u.companyName,
        primaryExchange: u.primaryExchange,
        industry: u.industry,
        marketCapCategory: u.marketCapCategory,
        isCurrentCompany: u.id === company.id,
        lastPriceInr: u.lastPriceInr,
        priceDataTier: u.priceDataTier,
        marketCapCr: u.marketCapCr,
        peRatio: u.peRatio,
        latestPeriodLabel: u.fiscalYear,
        accountingBasis: u.accountingBasis,
        revenueCr: null,
        ebitdaMarginPct: null,
        netMarginPct: null,
        roePct: u.roePct,
        rocePct: u.rocePct,
        debtToEquity: u.debtToEquity,
        cfoToPatRatio: null,
        promoterPledgedPct: null,
        sourceLabel: u.fundamentalSource,
        updatedAt: u.fundamentalUpdatedAt,
        isDemo: true,
      };
    });

  const latestAnnual = structured.annualStatements[structured.annualStatements.length - 1] ?? null;
  const latestSh = ds.shareholding[ds.shareholding.length - 1] ?? null;

  return {
    mode: 'demo',
    databaseConnected: false,
    databaseNotice: 'DEMO mode active — displaying illustrative NSE & BSE financial statements only.',
    company,
    requestedBasis,
    activeBasis: structured.activeBasis,
    availableBases: structured.availableBases,
    basisNotice: structured.basisNotice,
    annualStatements: structured.annualStatements,
    quarterlyStatements: structured.quarterlyStatements,
    ttmStatement: structured.ttmStatement,
    shareholdingPatterns: ds.shareholding,
    summaryMetrics,
    diagnostics,
    peers,
    statementSource: structured.ttmStatement?.sourceFilingRef ?? latestAnnual?.sourceFilingRef ?? null,
    latestReportingPeriodEnd:
      structured.ttmStatement?.reportingPeriodEnd ?? latestAnnual?.reportingPeriodEnd ?? null,
    latestUpdatedAt: structured.ttmStatement?.updatedAt ?? latestAnnual?.updatedAt ?? null,
    shareholdingSource: latestSh?.sourceFilingRef ?? null,
    shareholdingUpdatedAt: latestSh?.updatedAt ?? null,
    fetchedAt: new Date().toISOString(),
  };
}
