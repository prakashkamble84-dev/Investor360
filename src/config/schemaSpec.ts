export interface SchemaColumnSpec {
  name: string;
  sqlType: string;
  constraints: string;
  purpose: string;
}

export interface SupabaseTableSpec {
  tableName: string;
  moduleRef: string;
  rlsPolicy: string;
  description: string;
  columns: SchemaColumnSpec[];
}

export const SUPABASE_SCHEMA_SPEC: SupabaseTableSpec[] = [
  {
    tableName: 'companies',
    moduleRef: '01. Dashboard · 02. Stock Screener · 03. Company Research',
    rlsPolicy: 'Authenticated read-only (auth.uid() IS NOT NULL); service-role write',
    description: 'Canonical NSE & BSE security master keyed by 12-character ISIN.',
    columns: [
      { name: 'id', sqlType: 'uuid', constraints: 'PRIMARY KEY DEFAULT gen_random_uuid()', purpose: 'Internal surrogate identifier' },
      { name: 'isin', sqlType: 'text', constraints: 'NOT NULL UNIQUE', purpose: 'Cross-exchange ISO 6166 security ID' },
      { name: 'nse_symbol', sqlType: 'text', constraints: 'UNIQUE', purpose: 'NSE equity ticker symbol' },
      { name: 'bse_scrip_code', sqlType: 'text', constraints: 'UNIQUE', purpose: 'BSE 6-digit scrip code' },
      { name: 'company_name', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Legal corporate name' },
      { name: 'sector', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Broad economic sector' },
      { name: 'industry', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Detailed industry classification' },
      { name: 'primary_exchange', sqlType: 'text', constraints: "CHECK ('NSE' | 'BSE')", purpose: 'Primary liquidity exchange' },
      { name: 'market_cap_category', sqlType: 'text', constraints: "CHECK ('Large Cap'..'Micro Cap')", purpose: 'SEBI market cap bucket' },
      { name: 'fiscal_year_end_month', sqlType: 'smallint', constraints: 'NOT NULL DEFAULT 3', purpose: 'Fiscal year end month (3 = March)' },
      { name: 'is_tracked', sqlType: 'boolean', constraints: 'NOT NULL DEFAULT false', purpose: 'Active research coverage flag' },
    ],
  },
  {
    tableName: 'financial_statements',
    moduleRef: '04. Financial Analysis · 02. Stock Screener',
    rlsPolicy: 'Authenticated read-only (auth.uid() IS NOT NULL); service-role write',
    description: 'Ind AS Consolidated & Standalone financial statements stored in INR Crores.',
    columns: [
      { name: 'id', sqlType: 'uuid', constraints: 'PRIMARY KEY', purpose: 'Statement row identifier' },
      { name: 'company_id', sqlType: 'uuid', constraints: 'REFERENCES companies(id) ON DELETE CASCADE', purpose: 'Parent equity link' },
      { name: 'fiscal_year', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Indian FY label (Apr-Mar, e.g. FY2025)' },
      { name: 'period_type', sqlType: 'text', constraints: "CHECK ('ANNUAL' | 'Q1'..'Q4' | 'TTM')", purpose: 'Reporting interval' },
      { name: 'accounting_basis', sqlType: 'text', constraints: "CHECK ('CONSOLIDATED' | 'STANDALONE')", purpose: 'Ind AS reporting scope' },
      { name: 'revenue_cr', sqlType: 'numeric(18,2)', constraints: 'NULLABLE', purpose: 'Operating revenue in INR Cr' },
      { name: 'ebitda_cr', sqlType: 'numeric(18,2)', constraints: 'NULLABLE', purpose: 'Operating profit before D&A in INR Cr' },
      { name: 'ebit_cr', sqlType: 'numeric(18,2)', constraints: 'NULLABLE', purpose: 'Operating profit (EBIT) in INR Cr' },
      { name: 'pat_cr', sqlType: 'numeric(18,2)', constraints: 'NULLABLE', purpose: 'Profit after tax in INR Cr' },
      { name: 'cfo_cr', sqlType: 'numeric(18,2)', constraints: 'NULLABLE', purpose: 'Operating cash flow in INR Cr' },
      { name: 'capex_cr', sqlType: 'numeric(18,2)', constraints: 'NULLABLE', purpose: 'Capital expenditure in INR Cr' },
      { name: 'free_cash_flow_cr', sqlType: 'numeric(18,2)', constraints: 'NULLABLE', purpose: 'Free cash flow in INR Cr' },
      { name: 'total_debt_cr', sqlType: 'numeric(18,2)', constraints: 'NULLABLE', purpose: 'Total borrowings in INR Cr' },
      { name: 'cash_and_equivalents_cr', sqlType: 'numeric(18,2)', constraints: 'NULLABLE', purpose: 'Cash & liquid investments in INR Cr' },
      { name: 'shareholders_equity_cr', sqlType: 'numeric(18,2)', constraints: 'NULLABLE', purpose: 'Total equity in INR Cr' },
      { name: 'roce_pct', sqlType: 'numeric(8,2)', constraints: 'NULLABLE', purpose: 'Return on capital employed (%)' },
      { name: 'roe_pct', sqlType: 'numeric(8,2)', constraints: 'NULLABLE', purpose: 'Return on equity (%)' },
      { name: 'source_filing_ref', sqlType: 'text', constraints: 'NULLABLE', purpose: 'Exchange filing source reference' },
    ],
  },
  {
    tableName: 'screener_queries',
    moduleRef: '02. Stock Screener',
    rlsPolicy: 'User-isolated RLS (auth.uid() = user_id)',
    description: 'Saved fundamental screening definitions scoped to NSE, BSE, or dual coverage.',
    columns: [
      { name: 'id', sqlType: 'uuid', constraints: 'PRIMARY KEY', purpose: 'Saved screen identifier' },
      { name: 'user_id', sqlType: 'uuid', constraints: 'NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id)', purpose: 'Owner isolation key' },
      { name: 'name', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Screen title' },
      { name: 'description', sqlType: 'text', constraints: 'NULLABLE', purpose: 'Screen intent & notes' },
      { name: 'exchange_scope', sqlType: 'text', constraints: "CHECK ('ALL' | 'NSE' | 'BSE')", purpose: 'Exchange universe filter' },
      { name: 'filter_criteria', sqlType: 'jsonb', constraints: 'NOT NULL DEFAULT {}', purpose: 'Structured ratio and growth predicates' },
    ],
  },
  {
    tableName: 'research_notes',
    moduleRef: '03. Company Research',
    rlsPolicy: 'User-isolated RLS (auth.uid() = user_id)',
    description: 'Long-term thesis memos, moat durability notes, and governance logs.',
    columns: [
      { name: 'id', sqlType: 'uuid', constraints: 'PRIMARY KEY', purpose: 'Dossier entry ID' },
      { name: 'user_id', sqlType: 'uuid', constraints: 'NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id)', purpose: 'Owner isolation key' },
      { name: 'company_id', sqlType: 'uuid', constraints: 'REFERENCES companies(id)', purpose: 'Subject company' },
      { name: 'title', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Research memo headline' },
      { name: 'moat_assessment', sqlType: 'text', constraints: 'NULLABLE', purpose: 'Competitive advantage analysis' },
      { name: 'governance_notes', sqlType: 'text', constraints: 'NULLABLE', purpose: 'Related-party & promoter quality checks' },
      { name: 'thesis_body', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Long-term investment thesis prose' },
      { name: 'conviction_horizon_years', sqlType: 'smallint', constraints: 'NOT NULL DEFAULT 5', purpose: 'Target holding horizon' },
    ],
  },
  {
    tableName: 'valuation_models',
    moduleRef: '05. Intrinsic Valuation',
    rlsPolicy: 'User-isolated RLS (auth.uid() = user_id)',
    description: 'DCF, Reverse DCF, Owner Earnings, and SOTP intrinsic valuation snapshots.',
    columns: [
      { name: 'id', sqlType: 'uuid', constraints: 'PRIMARY KEY', purpose: 'Valuation model ID' },
      { name: 'user_id', sqlType: 'uuid', constraints: 'NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id)', purpose: 'Owner isolation key' },
      { name: 'company_id', sqlType: 'uuid', constraints: 'REFERENCES companies(id)', purpose: 'Subject company' },
      { name: 'model_name', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Scenario or valuation label' },
      { name: 'methodology', sqlType: 'text', constraints: "CHECK ('DCF' | 'REVERSE_DCF' | 'OWNER_EARNINGS' | 'SOTP')", purpose: 'Valuation framework' },
      { name: 'wacc_pct', sqlType: 'numeric(6,2)', constraints: 'NOT NULL', purpose: 'Discount rate (%)' },
      { name: 'terminal_growth_pct', sqlType: 'numeric(6,2)', constraints: 'NOT NULL', purpose: 'Terminal growth assumption (%)' },
      { name: 'margin_of_safety_pct', sqlType: 'numeric(6,2)', constraints: 'NOT NULL DEFAULT 25.00', purpose: 'Required discount to fair value (%)' },
      { name: 'assumptions', sqlType: 'jsonb', constraints: 'NOT NULL DEFAULT {}', purpose: 'Cash flow & terminal driver inputs' },
      { name: 'intrinsic_value_per_share_inr', sqlType: 'numeric(14,2)', constraints: 'NULLABLE', purpose: 'Estimated fair value per share (INR)' },
    ],
  },
  {
    tableName: 'investment_scores',
    moduleRef: '06. Investment Scoring',
    rlsPolicy: 'User-isolated RLS (auth.uid() = user_id)',
    description: 'Multi-pillar quality, balance sheet, governance, and valuation comfort scores.',
    columns: [
      { name: 'id', sqlType: 'uuid', constraints: 'PRIMARY KEY', purpose: 'Scorecard revision ID' },
      { name: 'user_id', sqlType: 'uuid', constraints: 'NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id)', purpose: 'Owner isolation key' },
      { name: 'company_id', sqlType: 'uuid', constraints: 'REFERENCES companies(id)', purpose: 'Subject company' },
      { name: 'business_quality_score', sqlType: 'numeric(5,2)', constraints: 'CHECK (0..100)', purpose: 'Unit economics & moat score' },
      { name: 'capital_allocation_score', sqlType: 'numeric(5,2)', constraints: 'CHECK (0..100)', purpose: 'ROIC & reinvestment discipline' },
      { name: 'balance_sheet_score', sqlType: 'numeric(5,2)', constraints: 'CHECK (0..100)', purpose: 'Leverage & liquidity resilience' },
      { name: 'governance_score', sqlType: 'numeric(5,2)', constraints: 'CHECK (0..100)', purpose: 'Promoter & accounting integrity' },
      { name: 'valuation_comfort_score', sqlType: 'numeric(5,2)', constraints: 'CHECK (0..100)', purpose: 'Margin-of-safety comfort score' },
      { name: 'composite_score', sqlType: 'numeric(5,2)', constraints: 'CHECK (0..100)', purpose: 'Weighted institutional composite' },
      { name: 'rubric_notes', sqlType: 'jsonb', constraints: 'NOT NULL DEFAULT {}', purpose: 'Pillar scoring rationale' },
    ],
  },
  {
    tableName: 'portfolio_holdings',
    moduleRef: '07. Portfolio Tracking',
    rlsPolicy: 'User-isolated RLS (auth.uid() = user_id)',
    description: 'Private investor position ledger tracking cost basis and target allocations.',
    columns: [
      { name: 'id', sqlType: 'uuid', constraints: 'PRIMARY KEY', purpose: 'Position ID' },
      { name: 'user_id', sqlType: 'uuid', constraints: 'NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id)', purpose: 'Owner isolation key' },
      { name: 'company_id', sqlType: 'uuid', constraints: 'REFERENCES companies(id) ON DELETE RESTRICT', purpose: 'Held instrument' },
      { name: 'account_label', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Portfolio sleeve label' },
      { name: 'quantity', sqlType: 'numeric(16,4)', constraints: 'CHECK (quantity >= 0)', purpose: 'Held share count' },
      { name: 'average_cost_inr', sqlType: 'numeric(14,2)', constraints: 'CHECK (average_cost_inr >= 0)', purpose: 'Weighted average cost basis (INR)' },
      { name: 'target_allocation_pct', sqlType: 'numeric(5,2)', constraints: 'NULLABLE', purpose: 'Target portfolio weight (%)' },
      { name: 'first_acquired_on', sqlType: 'date', constraints: 'NULLABLE', purpose: 'Initial acquisition date' },
      { name: 'notes', sqlType: 'text', constraints: 'NULLABLE', purpose: 'Position sizing notes' },
    ],
  },
  {
    tableName: 'corporate_events',
    moduleRef: '08. Corporate Monitoring',
    rlsPolicy: 'Authenticated read-only (auth.uid() IS NOT NULL); service-role write',
    description: 'NSE/BSE corporate filings, earnings dates, insider trades, and pledge updates.',
    columns: [
      { name: 'id', sqlType: 'uuid', constraints: 'PRIMARY KEY', purpose: 'Event ID' },
      { name: 'company_id', sqlType: 'uuid', constraints: 'REFERENCES companies(id)', purpose: 'Subject company' },
      { name: 'exchange', sqlType: 'text', constraints: "CHECK ('NSE' | 'BSE')", purpose: 'Filing exchange' },
      { name: 'event_type', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Event classification' },
      { name: 'headline', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Filing summary' },
      { name: 'event_date', sqlType: 'date', constraints: 'NOT NULL', purpose: 'Official announcement date' },
      { name: 'filing_url', sqlType: 'text', constraints: 'NULLABLE', purpose: 'Exchange circular link' },
      { name: 'materiality', sqlType: 'text', constraints: "CHECK ('HIGH' | 'NORMAL' | 'LOW')", purpose: 'Triage severity' },
      { name: 'reviewed', sqlType: 'boolean', constraints: 'NOT NULL DEFAULT false', purpose: 'Review triage flag' },
    ],
  },
  {
    tableName: 'ai_research_reports',
    moduleRef: '09. AI Research Reports',
    rlsPolicy: 'User-isolated RLS (auth.uid() = user_id)',
    description: 'Auditable Gemini API research memos linked to stored company records.',
    columns: [
      { name: 'id', sqlType: 'uuid', constraints: 'PRIMARY KEY', purpose: 'Report ID' },
      { name: 'user_id', sqlType: 'uuid', constraints: 'NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id)', purpose: 'Owner isolation key' },
      { name: 'company_id', sqlType: 'uuid', constraints: 'REFERENCES companies(id)', purpose: 'Subject company' },
      { name: 'model_used', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Server Gemini model identifier' },
      { name: 'prompt_context', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Input context & query log' },
      { name: 'report_markdown', sqlType: 'text', constraints: 'NOT NULL', purpose: 'Structured institutional memo' },
      { name: 'structured_summary', sqlType: 'jsonb', constraints: 'NOT NULL DEFAULT {}', purpose: 'Machine-readable key highlights' },
    ],
  },
];
