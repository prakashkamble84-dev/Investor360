import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import heroCityscapeImg from '../../assets/images/hero_financial_cityscape_1796035265911.jpg';

interface LandingPageProps {
  onEnterWorkspace: () => void;
}

type PreviewLensId = 'ind-as' | 'valuation' | 'scoring';

interface PreviewLensSpec {
  id: PreviewLensId;
  tabLabel: string;
  panelTitle: string;
  subtitle: string;
  primarySeriesLabel: string;
  goldReferenceLabel: string;
  xLabels: ReadonlyArray<string>;
  yLabels: ReadonlyArray<string>;
  areaPath: string;
  linePath: string;
  goldReferenceY: number;
  metrics: ReadonlyArray<{ label: string; value: string; note: string }>;
}

const PREVIEW_LENSES: ReadonlyArray<PreviewLensSpec> = [
  {
    id: 'ind-as',
    tabLabel: '10Y Ind AS',
    panelTitle: 'NSE / BSE Compounding Trajectory',
    subtitle: 'Illustrative 10-year Ind AS capital efficiency & cash conversion benchmark',
    primarySeriesLabel: 'ROCE Trend (%)',
    goldReferenceLabel: 'Cost of Capital Hurdle (12%)',
    xLabels: ['FY18', 'FY20', 'FY22', 'FY24', 'FY26'],
    yLabels: ['36%', '24%', '12%'],
    linePath: 'M 18 118 C 68 110, 108 92, 152 84 C 196 76, 234 58, 282 52 C 322 47, 356 36, 392 26',
    areaPath:
      'M 18 118 C 68 110, 108 92, 152 84 C 196 76, 234 58, 282 52 C 322 47, 356 36, 392 26 L 392 146 L 18 146 Z',
    goldReferenceY: 102,
    metrics: [
      { label: 'Median ROCE (10Y)', value: '28.4%', note: 'Consolidated Ind AS' },
      { label: 'CFO / PAT Ratio', value: '1.08x', note: 'Cash conversion quality' },
      { label: 'Net Debt / Equity', value: '0.09x', note: 'Balance sheet strength' },
    ],
  },
  {
    id: 'valuation',
    tabLabel: 'DCF Model',
    panelTitle: 'Intrinsic Value & Margin of Safety Band',
    subtitle: 'Deterministic 2-stage FCFF & Owner Earnings scenario calibration',
    primarySeriesLabel: 'Base Intrinsic Path',
    goldReferenceLabel: '25% Margin of Safety Threshold',
    xLabels: ['Bear', 'Consv', 'Base', 'Growth', 'Optm'],
    yLabels: ['₹4,800', '₹3,600', '₹2,400'],
    linePath: 'M 18 124 C 82 114, 128 96, 186 78 C 244 60, 304 42, 392 22',
    areaPath:
      'M 18 124 C 82 114, 128 96, 186 78 C 244 60, 304 42, 392 22 L 392 146 L 18 146 Z',
    goldReferenceY: 88,
    metrics: [
      { label: 'WACC / Terminal g', value: '11.5% / 5.0%', note: 'Bounded nominal GDP' },
      { label: 'DCF + Owner Earnings', value: 'Multi-Model', note: 'Zero AI arithmetic' },
      { label: 'Safety Band Target', value: '25.0% MoS', note: 'Discipline gate' },
    ],
  },
  {
    id: 'scoring',
    tabLabel: '3-Pillar Score',
    panelTitle: 'Weighted Institutional Rubric Profile',
    subtitle: 'Independent Quality, Financial Strength & Valuation pillars with penalty caps',
    primarySeriesLabel: 'Composite Score Curve',
    goldReferenceLabel: 'Institutional Conviction Floor (75)',
    xLabels: ['Moat', 'Mgmt', 'FinStr', 'Valtn', 'Comp'],
    yLabels: ['100', '75', '50'],
    linePath: 'M 18 68 C 76 54, 122 44, 184 52 C 242 60, 306 46, 392 34',
    areaPath:
      'M 18 68 C 76 54, 122 44, 184 52 C 242 60, 306 46, 392 34 L 392 146 L 18 146 Z',
    goldReferenceY: 74,
    metrics: [
      { label: 'Business Quality', value: '0–100', note: '12 moat & governance checks' },
      { label: 'Financial Strength', value: '0–100', note: 'Leverage & cash stability' },
      { label: 'Governance Caps', value: 'Enforced', note: 'Pledge & auditor penalties' },
    ],
  },
];

const BENCHMARK_UNIVERSE = [
  { ticker: 'TCS', exchange: 'NSE / BSE', sector: 'IT Services', lens: '10Y Ind AS & DCF' },
  { ticker: 'HDFCBANK', exchange: 'NSE / BSE', sector: 'Private Banking', lens: 'Excess Return & RoA' },
  { ticker: 'PIDILITIND', exchange: 'NSE / BSE', sector: 'Specialty Chem', lens: 'Moat & Margin Band' },
] as const;

const CAPABILITY_CARDS = [
  {
    index: '01',
    title: 'NSE & BSE Equity Screening',
    spanClass: 'lg:col-span-7',
    summary:
      'Filter dual-exchange Indian companies across Consolidated and Standalone filings by ROCE, ROE, leverage, cash conversion, and promoter pledging with saved institutional templates.',
    footnote: 'ISIN cross-exchange mapping · Saved JSONB queries · CSV export',
  },
  {
    index: '02',
    title: '10-Year Ind AS Financial Analysis',
    spanClass: 'lg:col-span-5',
    summary:
      'Audit multi-year Income Statements, Balance Sheets, and Cash Flows in INR Crores with DuPont ROE decomposition, working-capital days, and shareholding trends.',
    footnote: 'FY (Apr–Mar) alignment · Consolidated & Standalone toggle',
  },
  {
    index: '03',
    title: 'Intrinsic Valuation Engine',
    spanClass: 'lg:col-span-4',
    summary:
      'Run deterministic DCF, Owner Earnings, and Earnings-Based models across Conservative, Base, and Optimistic cases with WACC sensitivity matrices.',
    footnote: 'Explicit Margin of Safety · Negative FCF guards',
  },
  {
    index: '04',
    title: 'Independent 3-Pillar Scoring',
    spanClass: 'lg:col-span-4',
    summary:
      'Score Business Quality, Financial Strength, and Valuation Attractiveness independently with transparent governance penalties and evidence logs.',
    footnote: '0–100 rubric · Inspectable evidence ledger',
  },
  {
    index: '05',
    title: 'Private Portfolio & XIRR Ledger',
    spanClass: 'lg:col-span-4',
    summary:
      'Track multiple private portfolios with split/bonus/dividend accounting, annualized XIRR, NIFTY 50 benchmarking, and CSV import/export.',
    footnote: 'User-isolated ledger · Realized & unrealized P&L',
  },
] as const;

export function LandingPage({ onEnterWorkspace }: LandingPageProps) {
  const [activeLensId, setActiveLensId] = useState<PreviewLensId>('ind-as');
  const [backdropLoaded, setBackdropLoaded] = useState(true);

  const activeLens =
    PREVIEW_LENSES.find((lens) => lens.id === activeLensId) ?? PREVIEW_LENSES[0];

  return (
    <div className="min-h-screen bg-[#040814] text-slate-100 flex flex-col">
      {/* Minimal 3-Zone Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-blue-500/15 bg-[#040814]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <a
            href="/"
            className="inline-flex items-center gap-2.5 font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E5B85B]"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="2"
                y="2"
                width="20"
                height="20"
                rx="5"
                stroke="#3B82F6"
                strokeOpacity="0.65"
                strokeWidth="1.5"
              />
              <circle cx="12" cy="12" r="5" stroke="#E5B85B" strokeWidth="1.5" />
              <path
                d="M12 4.5V7M12 17V19.5M4.5 12H7M17 12H19.5"
                stroke="#60A5FA"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
            <span>INVESTOR360</span>
          </a>

          <nav
            aria-label="Primary landing navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
          >
            <a
              href="#overview"
              className="hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <a
              href="#capabilities"
              className="hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
            >
              Research
            </a>
            <a
              href="#valuation"
              className="hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
            >
              Valuation
            </a>
            <a
              href="#security"
              className="hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onEnterWorkspace}
              className="inline-flex items-center gap-2 rounded-md bg-gradient-to-r from-[#E5B85B] to-[#C8932F] px-4 py-2 text-xs font-semibold text-[#050A14] hover:from-[#ECC672] hover:to-[#D6A03C] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5B85B]"
            >
              <span>Enter Investor360</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Cinematic Midnight Navy Full-Screen Hero */}
        <section
          id="overview"
          className="relative overflow-hidden border-b border-blue-500/15 bg-[#040814]"
        >
          {/* Cityscape & Network Backdrop Layer */}
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {backdropLoaded ? (
              <img
                src={heroCityscapeImg}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setBackdropLoaded(false)}
                className="h-full w-full object-cover object-center opacity-70"
              />
            ) : (
              <div className="h-full w-full bg-[radial-gradient(ellipse_at_top_right,_rgba(37,99,235,0.28),_transparent_55%),radial-gradient(circle_at_bottom_left,_rgba(212,175,55,0.12),_transparent_50%)]" />
            )}

            {/* Subtle Electric-Blue Data Network Grid Overlay */}
            <svg
              className="absolute inset-0 h-full w-full opacity-30"
              viewBox="0 0 1440 800"
              preserveAspectRatio="xMidYMid slice"
              fill="none"
            >
              <path
                d="M120 140 L420 210 L760 120 L1080 230 L1340 130 M260 440 L580 350 L920 420 L1240 310"
                stroke="#3B82F6"
                strokeOpacity="0.45"
                strokeWidth="1"
              />
              <path
                d="M420 210 L580 350 L760 120 L920 420 L1080 230"
                stroke="#60A5FA"
                strokeOpacity="0.3"
                strokeWidth="0.9"
                strokeDasharray="4 6"
              />
              <circle cx="420" cy="210" r="2.5" fill="#60A5FA" />
              <circle cx="760" cy="120" r="2.5" fill="#E5B85B" />
              <circle cx="1080" cy="230" r="2.5" fill="#60A5FA" />
              <circle cx="580" cy="350" r="2" fill="#93C5FD" />
              <circle cx="920" cy="420" r="2.5" fill="#E5B85B" />
            </svg>

            {/* Measured contrast scrim ensuring >10:1 legibility on left copy */}
            <div className="absolute inset-0 bg-gradient-to-r from-[#040814]/96 via-[#050D20]/82 to-[#061028]/38" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#040814] via-transparent to-[#040814]/55" />
          </div>

          <div className="relative z-10 mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl items-center px-4 py-14 sm:px-6 lg:py-16">
            <div className="grid w-full grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
              {/* Left Hero Copy & CTAs */}
              <div className="lg:col-span-6 space-y-6">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#E5B85B]">
                  <span>INVESTOR360</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="text-blue-200/80">
                    NSE &amp; BSE Equity Research Intelligence
                  </span>
                </div>

                <h1
                  className="font-display font-bold tracking-tight text-white text-balance leading-[1.09]"
                  style={{ fontSize: 'clamp(2.35rem, 4.2vw, 3.65rem)' }}
                >
                  Institutional clarity for long-term Indian equity investing.
                </h1>

                <p className="max-w-xl text-base leading-relaxed text-slate-300">
                  Built for serious NSE and BSE investors. Unify 10-year Ind AS fundamental
                  analysis, governance auditing, deterministic intrinsic valuation, and private
                  portfolio intelligence inside one locked research terminal.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={onEnterWorkspace}
                    className="inline-flex items-center gap-2.5 rounded-md bg-gradient-to-r from-[#E5B85B] to-[#C8932F] px-6 py-3.5 text-sm font-semibold text-[#050A14] shadow-[0_12px_34px_-10px_rgba(229,184,91,0.55)] hover:from-[#ECC672] hover:to-[#D6A03C] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5B85B]"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    <span>Enter Investor360</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <a
                    href="#capabilities"
                    className="inline-flex items-center gap-2 rounded-md border border-blue-400/35 bg-[#081226]/75 px-5 py-3.5 text-sm font-medium text-slate-100 backdrop-blur-sm hover:border-blue-400/70 hover:bg-[#0C1936]/85 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                  >
                    <span>Explore Research Stack</span>
                  </a>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                  <span>Private passphrase access</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>No public registration or subscriptions</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>Deterministic valuation formulas</span>
                </div>
              </div>

              {/* Right Floating Glassmorphism Financial Analytics Panel */}
              <div className="lg:col-span-6">
                <div className="relative rounded-xl border border-blue-400/25 bg-[#081124]/78 p-5 sm:p-6 backdrop-blur-xl shadow-[0_28px_80px_-20px_rgba(37,99,235,0.34)] transition-transform duration-300 lg:hover:-translate-y-0.5">
                  <div
                    className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-blue-400/70 to-transparent"
                    aria-hidden="true"
                  />

                  {/* Panel Header & Interactive Analytical Lens Tabs */}
                  <div className="space-y-3 border-b border-blue-500/15 pb-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] font-medium">
                        <span className="text-[#E5B85B] whitespace-nowrap">
                          Indian Market Analytics
                        </span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-400 whitespace-nowrap">
                          Illustrative Model
                        </span>
                      </div>

                      <div
                        role="tablist"
                        aria-label="Preview analytical dimensions"
                        className="inline-flex items-center rounded-md border border-blue-500/20 bg-[#050B18]/85 p-1 shrink-0"
                      >
                        {PREVIEW_LENSES.map((lens) => {
                          const isSelected = lens.id === activeLens.id;
                          return (
                            <button
                              key={lens.id}
                              type="button"
                              role="tab"
                              aria-selected={isSelected}
                              onClick={() => setActiveLensId(lens.id)}
                              className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                                isSelected
                                  ? 'bg-blue-600 text-white'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {lens.tabLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <h2 className="font-display text-base sm:text-lg font-semibold text-white">
                      {activeLens.panelTitle}
                    </h2>
                  </div>

                  {/* Custom SVG Financial Trajectory Visualization */}
                  <div className="mt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 mb-2">
                      <span>{activeLens.subtitle}</span>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="inline-flex items-center gap-1.5 text-blue-300">
                          <span className="h-0.5 w-3 bg-blue-400 inline-block" aria-hidden="true" />
                          {activeLens.primarySeriesLabel}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[#E5B85B]">
                          <span
                            className="h-0.5 w-3 border-t border-dashed border-[#E5B85B] inline-block"
                            aria-hidden="true"
                          />
                          {activeLens.goldReferenceLabel}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-lg border border-blue-500/15 bg-[#050B18]/85 p-3">
                      <svg
                        viewBox="0 0 430 165"
                        className="w-full h-40 overflow-visible"
                        role="img"
                        aria-label={`${activeLens.panelTitle} visualization`}
                      >
                        <defs>
                          <linearGradient id="investor360AreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.38" />
                            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.02" />
                          </linearGradient>
                        </defs>

                        {/* Horizontal grid lines & Y labels */}
                        {[32, 82, 132].map((y, idx) => (
                          <g key={y}>
                            <line
                              x1="18"
                              y1={y}
                              x2="392"
                              y2={y}
                              stroke="#1E293B"
                              strokeOpacity="0.8"
                              strokeWidth="1"
                            />
                            <text
                              x="426"
                              y={y + 4}
                              textAnchor="end"
                              fill="#94A3B8"
                              fontSize="10"
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {activeLens.yLabels[idx]}
                            </text>
                          </g>
                        ))}

                        {/* Gold benchmark / hurdle reference line */}
                        <line
                          x1="18"
                          y1={activeLens.goldReferenceY}
                          x2="392"
                          y2={activeLens.goldReferenceY}
                          stroke="#E5B85B"
                          strokeOpacity="0.85"
                          strokeWidth="1.25"
                          strokeDasharray="5 4"
                        />

                        {/* Electric-blue area & curve */}
                        <path d={activeLens.areaPath} fill="url(#investor360AreaGrad)" />
                        <path
                          d={activeLens.linePath}
                          fill="none"
                          stroke="#60A5FA"
                          strokeWidth="2.25"
                          strokeLinecap="round"
                        />

                        {/* X-axis period labels */}
                        {activeLens.xLabels.map((label, idx) => {
                          const xPos = 18 + idx * 93;
                          return (
                            <text
                              key={label}
                              x={xPos}
                              y="160"
                              textAnchor={idx === 0 ? 'start' : idx === 4 ? 'end' : 'middle'}
                              fill="#94A3B8"
                              fontSize="10"
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {label}
                            </text>
                          );
                        })}
                      </svg>
                    </div>
                  </div>

                  {/* 3-Column Tabular Metrics Strip */}
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-blue-500/15 rounded-lg border border-blue-500/15 bg-[#050B18]/70">
                    {activeLens.metrics.map((metric) => (
                      <div key={metric.label} className="px-3.5 py-2.5">
                        <div className="text-[11px] text-slate-400">{metric.label}</div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
                          {metric.value}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">{metric.note}</div>
                      </div>
                    ))}
                  </div>

                  {/* Compact NSE / BSE Benchmark Coverage Ledger */}
                  <div className="mt-4 rounded-lg border border-blue-500/15 bg-[#050B18]/65 overflow-hidden">
                    <div className="flex items-center justify-between border-b border-blue-500/15 px-3.5 py-2 text-[11px] font-medium text-slate-400">
                      <span>Sample NSE / BSE Research Coverage</span>
                      <span className="font-mono text-slate-400">ISIN Mapped</span>
                    </div>
                    <div className="divide-y divide-blue-500/10">
                      {BENCHMARK_UNIVERSE.map((row) => (
                        <div
                          key={row.ticker}
                          className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono font-semibold text-blue-300 w-24 shrink-0">
                              {row.ticker}
                            </span>
                            <span className="text-slate-300 truncate">{row.sector}</span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0 text-[11px]">
                            <span className="hidden sm:inline font-mono text-slate-400">
                              {row.exchange}
                            </span>
                            <span className="text-[#E5B85B] whitespace-nowrap">{row.lens}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities Bento Grid */}
        <section id="capabilities" className="border-b border-blue-500/15 bg-[#050A18]">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 space-y-8">
            <div className="max-w-2xl space-y-2.5">
              <div className="text-xs font-medium text-[#E5B85B]">Research Stack</div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
                Five core analytical engines built for fundamental conviction.
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Structured around Indian Ind AS accounting, NSE and BSE regulatory filings, and
                strict separation between verified disclosures, deterministic calculations, and AI
                interpretation.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {CAPABILITY_CARDS.map((card) => (
                <article
                  key={card.index}
                  className={`${card.spanClass} flex flex-col justify-between rounded-lg border border-blue-500/15 bg-[#081124]/80 p-6`}
                >
                  <div className="space-y-2.5">
                    <div className="font-mono text-xs font-medium tabular-nums text-[#E5B85B]">
                      {card.index}.
                    </div>
                    <h3 className="font-display text-lg font-semibold text-white">{card.title}</h3>
                    <p className="text-sm text-slate-300 leading-relaxed">{card.summary}</p>
                  </div>
                  <div className="mt-5 border-t border-blue-500/15 pt-3 text-xs text-slate-400">
                    {card.footnote}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Valuation & Governance Discipline */}
        <section id="valuation" className="border-b border-blue-500/15 bg-[#040814]">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-5 space-y-3">
                <div className="text-xs font-medium text-[#E5B85B]">
                  Valuation &amp; Governance Rigor
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-white text-balance">
                  Deterministic financial math paired with source-dated governance audits.
                </h2>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Missing disclosures are flagged honestly as unavailable rather than coerced to
                  zero. Corporate exchange announcements are deduplicated via cryptographic hashing,
                  and downloadable 14-section PDF memos stay strictly grounded in stored records.
                </p>
              </div>

              <div className="lg:col-span-7 divide-y divide-blue-500/15 rounded-lg border border-blue-500/15 bg-[#081124]/75">
                <div className="p-5 space-y-1">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Business Quality &amp; Governance Ledger
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Evaluates competitive moat, pricing power, promoter pledging, related-party
                    transactions, and auditor integrity across 12 weighted criteria.
                  </p>
                </div>

                <div className="p-5 space-y-1">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Corporate Monitoring &amp; Exchange Filings
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Tracks quarterly results, shareholding pattern shifts, insider deals, and
                    regulatory actions across holdings and watchlists with severity classification.
                  </p>
                </div>

                <div className="p-5 space-y-1">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Grounded AI Research Assistant &amp; PDF Reports
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Synthesizes qualitative investment theses and institutional PDF dossiers via
                    server-side Gemini without altering deterministic valuation or scoring formulas.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Private Access Control CTA */}
        <section id="security" className="bg-[#050A18]">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <div className="rounded-xl border border-blue-500/20 bg-[#081124]/85 p-6 sm:p-8 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2.5 max-w-2xl">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#E5B85B]">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Single-Tenant Passphrase Security</span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white text-balance">
                  Your equity research notes, valuation models, and portfolio data remain locked behind private authentication.
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  First-time workspace setup initializes your private passphrase directly in the
                  access screen. Returning investors unlock with their existing passphrase to open
                  the dashboard. Zero public sign-ups or subscriptions exist.
                </p>
              </div>

              <div className="shrink-0">
                <button
                  type="button"
                  onClick={onEnterWorkspace}
                  className="inline-flex items-center gap-2 rounded-md bg-gradient-to-r from-[#E5B85B] to-[#C8932F] px-6 py-3.5 text-sm font-semibold text-[#050A14] hover:from-[#ECC672] hover:to-[#D6A03C] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5B85B]"
                >
                  <span>Enter Investor360</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-blue-500/15 bg-[#040814]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display font-semibold text-white">INVESTOR360</span>
            <span aria-hidden="true">·</span>
            <span>Private Indian Equity Research · NSE &amp; BSE</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span>Analytical research workstation · Not investment advice</span>
            <button
              type="button"
              onClick={onEnterWorkspace}
              className="text-[#E5B85B] hover:text-[#ECC672] underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Enter Investor360
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
