import type { AccountingBasis, ExchangeCode, ExchangeScope, MarketCapCategory, StatementPeriod } from './market';

export interface Database {
  public: {
    Tables: {
      companies: {
        Row: {
          id: string;
          isin: string;
          nse_symbol: string | null;
          bse_scrip_code: string | null;
          company_name: string;
          sector: string;
          industry: string;
          primary_exchange: ExchangeCode;
          market_cap_category: MarketCapCategory | null;
          fiscal_year_end_month: number;
          is_tracked: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          isin: string;
          nse_symbol?: string | null;
          bse_scrip_code?: string | null;
          company_name: string;
          sector: string;
          industry: string;
          primary_exchange: ExchangeCode;
          market_cap_category?: MarketCapCategory | null;
          fiscal_year_end_month?: number;
          is_tracked?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['companies']['Insert']>;
        Relationships: [];
      };
      financial_statements: {
        Row: {
          id: string;
          company_id: string;
          fiscal_year: string;
          period_type: StatementPeriod;
          accounting_basis: AccountingBasis;
          revenue_cr: number | null;
          ebitda_cr: number | null;
          ebit_cr: number | null;
          pat_cr: number | null;
          cfo_cr: number | null;
          capex_cr: number | null;
          free_cash_flow_cr: number | null;
          total_debt_cr: number | null;
          cash_and_equivalents_cr: number | null;
          shareholders_equity_cr: number | null;
          roce_pct: number | null;
          roe_pct: number | null;
          eps_inr: number | null;
          working_capital_cr: number | null;
          shares_outstanding_cr: number | null;
          reporting_period_end: string | null;
          source_filing_ref: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['financial_statements']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['financial_statements']['Insert']>;
        Relationships: [];
      };
      screener_queries: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          description: string | null;
          exchange_scope: ExchangeScope;
          filter_criteria: Record<string, unknown>;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['screener_queries']['Row'], 'id' | 'user_id' | 'created_at' | 'updated_at'> & {
          id?: string;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['screener_queries']['Insert']>;
        Relationships: [];
      };
      research_notes: {
        Row: {
          id: string;
          user_id: string;
          company_id: string;
          title: string;
          moat_assessment: string | null;
          governance_notes: string | null;
          thesis_body: string;
          conviction_horizon_years: number;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['research_notes']['Row'], 'id' | 'user_id' | 'created_at' | 'updated_at'> & {
          id?: string;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['research_notes']['Insert']>;
        Relationships: [];
      };
      valuation_models: {
        Row: {
          id: string;
          user_id: string;
          company_id: string;
          model_name: string;
          methodology: 'DCF' | 'REVERSE_DCF' | 'OWNER_EARNINGS' | 'SOTP';
          wacc_pct: number;
          terminal_growth_pct: number;
          margin_of_safety_pct: number;
          assumptions: Record<string, unknown>;
          intrinsic_value_per_share_inr: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['valuation_models']['Row'], 'id' | 'user_id' | 'created_at' | 'updated_at'> & {
          id?: string;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['valuation_models']['Insert']>;
        Relationships: [];
      };
      investment_scores: {
        Row: {
          id: string;
          user_id: string;
          company_id: string;
          business_quality_score: number | null;
          capital_allocation_score: number | null;
          balance_sheet_score: number | null;
          governance_score: number | null;
          valuation_comfort_score: number | null;
          composite_score: number | null;
          rubric_notes: Record<string, unknown>;
          scored_at: string;
        };
        Insert: Omit<Database['public']['Tables']['investment_scores']['Row'], 'id' | 'user_id' | 'scored_at'> & {
          id?: string;
          user_id?: string;
          scored_at?: string;
        };
        Update: Partial<Database['public']['Tables']['investment_scores']['Insert']>;
        Relationships: [];
      };
      portfolio_holdings: {
        Row: {
          id: string;
          user_id: string;
          company_id: string;
          account_label: string;
          quantity: number;
          average_cost_inr: number;
          target_allocation_pct: number | null;
          first_acquired_on: string | null;
          notes: string | null;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['portfolio_holdings']['Row'], 'id' | 'user_id' | 'updated_at'> & {
          id?: string;
          user_id?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['portfolio_holdings']['Insert']>;
        Relationships: [];
      };
      corporate_events: {
        Row: {
          id: string;
          company_id: string;
          exchange: ExchangeCode;
          event_type:
            | 'EARNINGS'
            | 'DIVIDEND'
            | 'AGM_EGM'
            | 'INSIDER_TRADE'
            | 'PLEDGE_CHANGE'
            | 'REGULATORY_FILING'
            | 'CONCALL';
          event_category:
            | 'QUARTERLY_ANNUAL_RESULTS'
            | 'SHAREHOLDING_PATTERN'
            | 'PROMOTER_PLEDGING'
            | 'INSIDER_TRANSACTION'
            | 'BULK_BLOCK_DEAL'
            | 'DIVIDEND'
            | 'SPLIT_BONUS'
            | 'MERGER_ACQUISITION'
            | 'FUNDRAISING_DEBT'
            | 'AUDITOR_GOVERNANCE'
            | 'LITIGATION_REGULATORY'
            | 'MANAGEMENT_CHANGE'
            | 'REGULATORY_FILING';
          importance: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
          source_name: string;
          published_at: string;
          dedup_hash: string | null;
          official_summary: string | null;
          ai_summary: string | null;
          ai_model: string | null;
          ai_generated_at: string | null;
          headline: string;
          event_date: string;
          filing_url: string | null;
          materiality: 'HIGH' | 'NORMAL' | 'LOW';
          reviewed: boolean;
          created_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['corporate_events']['Row'],
          'id' | 'created_at' | 'event_category' | 'importance' | 'source_name' | 'published_at' | 'dedup_hash' | 'official_summary' | 'ai_summary' | 'ai_model' | 'ai_generated_at'
        > & {
          id?: string;
          created_at?: string;
          event_category?: Database['public']['Tables']['corporate_events']['Row']['event_category'];
          importance?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
          source_name?: string;
          published_at?: string;
          dedup_hash?: string | null;
          official_summary?: string | null;
          ai_summary?: string | null;
          ai_model?: string | null;
          ai_generated_at?: string | null;
        };
        Update: Partial<Database['public']['Tables']['corporate_events']['Insert']>;
        Relationships: [];
      };
      ai_research_reports: {
        Row: {
          id: string;
          user_id: string;
          company_id: string;
          model_used: string;
          prompt_context: string;
          report_markdown: string;
          structured_summary: Record<string, unknown>;
          report_title: string | null;
          accounting_basis: AccountingBasis;
          data_as_of: string | null;
          completeness_status: 'COMPLETE' | 'PARTIAL' | 'LIMITED';
          created_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['ai_research_reports']['Row'],
          'id' | 'user_id' | 'created_at' | 'report_title' | 'accounting_basis' | 'data_as_of' | 'completeness_status'
        > & {
          id?: string;
          user_id?: string;
          created_at?: string;
          report_title?: string | null;
          accounting_basis?: AccountingBasis;
          data_as_of?: string | null;
          completeness_status?: 'COMPLETE' | 'PARTIAL' | 'LIMITED';
        };
        Update: Partial<Database['public']['Tables']['ai_research_reports']['Insert']>;
        Relationships: [];
      };
      equity_market_snapshots: {
        Row: {
          id: string;
          company_id: string;
          last_price_inr: number | null;
          market_cap_cr: number | null;
          pe_ratio: number | null;
          pb_ratio: number | null;
          revenue_growth_yoy_pct: number | null;
          profit_growth_yoy_pct: number | null;
          price_data_tier: 'LIVE' | 'DELAYED' | 'HISTORICAL' | 'UNAVAILABLE';
          market_data_source: string | null;
          market_data_updated_at: string | null;
          fundamental_data_source: string | null;
          fundamental_updated_at: string | null;
          last_ingestion_attempt_at: string | null;
          last_ingestion_error: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['equity_market_snapshots']['Row'],
          | 'id'
          | 'created_at'
          | 'updated_at'
          | 'fundamental_data_source'
          | 'fundamental_updated_at'
          | 'last_ingestion_attempt_at'
          | 'last_ingestion_error'
        > & {
          id?: string;
          fundamental_data_source?: string | null;
          fundamental_updated_at?: string | null;
          last_ingestion_attempt_at?: string | null;
          last_ingestion_error?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['equity_market_snapshots']['Insert']>;
        Relationships: [];
      };
      shareholding_patterns: {
        Row: {
          id: string;
          company_id: string;
          quarter_label: string;
          quarter_end_date: string;
          promoter_pct: number | null;
          promoter_pledged_pct: number | null;
          fii_pct: number | null;
          dii_pct: number | null;
          public_pct: number | null;
          total_shares_cr: number | null;
          source_filing_ref: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['shareholding_patterns']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['shareholding_patterns']['Insert']>;
        Relationships: [];
      };
      company_research_evidence: {
        Row: {
          id: string;
          company_id: string;
          criterion_key: string;
          fact_summary: string;
          source_name: string;
          source_date: string;
          source_url: string | null;
          confidence_level: 'HIGH' | 'MEDIUM' | 'LOW';
          is_governance_red_flag: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['company_research_evidence']['Row'],
          'id' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['company_research_evidence']['Insert']>;
        Relationships: [];
      };
      business_quality_assessments: {
        Row: {
          id: string;
          user_id: string;
          company_id: string;
          criterion_assessments: Record<string, unknown>;
          business_quality_score: number | null;
          management_quality_score: number | null;
          governance_penalty_points: number;
          strengths: unknown[];
          weaknesses: unknown[];
          growth_drivers: unknown[];
          key_risks: unknown[];
          governance_red_flags: unknown[];
          ai_interpretation: Record<string, unknown> | null;
          assessed_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['business_quality_assessments']['Row'],
          | 'id'
          | 'user_id'
          | 'criterion_assessments'
          | 'governance_penalty_points'
          | 'strengths'
          | 'weaknesses'
          | 'growth_drivers'
          | 'key_risks'
          | 'governance_red_flags'
          | 'ai_interpretation'
          | 'assessed_at'
          | 'updated_at'
        > & {
          id?: string;
          user_id?: string;
          criterion_assessments?: Record<string, unknown>;
          governance_penalty_points?: number;
          strengths?: unknown[];
          weaknesses?: unknown[];
          growth_drivers?: unknown[];
          key_risks?: unknown[];
          governance_red_flags?: unknown[];
          ai_interpretation?: Record<string, unknown> | null;
          assessed_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['business_quality_assessments']['Insert']>;
        Relationships: [];
      };
      portfolios: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          description: string | null;
          benchmark_symbol: string;
          is_default: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['portfolios']['Row'],
          'id' | 'user_id' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['portfolios']['Insert']>;
        Relationships: [];
      };
      portfolio_transactions: {
        Row: {
          id: string;
          user_id: string;
          portfolio_id: string;
          company_id: string;
          exchange: ExchangeCode;
          transaction_type: 'BUY' | 'SELL' | 'DIVIDEND' | 'SPLIT' | 'BONUS' | 'RIGHTS';
          transaction_date: string;
          quantity: number | null;
          price_inr: number | null;
          brokerage_inr: number;
          taxes_and_charges_inr: number;
          gross_amount_inr: number | null;
          split_ratio_numerator: number | null;
          split_ratio_denominator: number | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['portfolio_transactions']['Row'],
          'id' | 'user_id' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['portfolio_transactions']['Insert']>;
        Relationships: [];
      };
      watchlist_items: {
        Row: {
          id: string;
          user_id: string;
          company_id: string;
          notes: string | null;
          created_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['watchlist_items']['Row'],
          'id' | 'user_id' | 'created_at'
        > & {
          id?: string;
          user_id?: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['watchlist_items']['Insert']>;
        Relationships: [];
      };
      corporate_alert_preferences: {
        Row: {
          id: string;
          user_id: string;
          monitor_portfolio_holdings: boolean;
          monitor_watchlist: boolean;
          min_importance: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
          enabled_categories: string[];
          notify_only_material_changes: boolean;
          scan_interval_minutes: number;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['corporate_alert_preferences']['Row'],
          'id' | 'user_id' | 'updated_at'
        > & {
          id?: string;
          user_id?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['corporate_alert_preferences']['Insert']>;
        Relationships: [];
      };
      corporate_alert_reads: {
        Row: {
          id: string;
          user_id: string;
          event_id: string;
          is_read: boolean;
          read_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['corporate_alert_reads']['Row'],
          'id' | 'user_id' | 'read_at'
        > & {
          id?: string;
          user_id?: string;
          read_at?: string;
        };
        Update: Partial<Database['public']['Tables']['corporate_alert_reads']['Insert']>;
        Relationships: [];
      };
      monitoring_feed_runs: {
        Row: {
          id: string;
          feed_name: string;
          exchange: ExchangeScope;
          status: 'OK' | 'DELAYED' | 'FAILED' | 'UNCONFIGURED';
          checked_at: string;
          new_events_count: number;
          duplicates_skipped: number;
          error_message: string | null;
        };
        Insert: Omit<
          Database['public']['Tables']['monitoring_feed_runs']['Row'],
          'id' | 'checked_at'
        > & {
          id?: string;
          checked_at?: string;
        };
        Update: Partial<Database['public']['Tables']['monitoring_feed_runs']['Insert']>;
        Relationships: [];
      };
      workspace_owner_lock: {
        Row: {
          id: boolean;
          owner_user_id: string;
          owner_email: string;
          locked_at: string;
          updated_at: string;
        };
        Insert: {
          id?: boolean;
          owner_user_id: string;
          owner_email: string;
          locked_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['workspace_owner_lock']['Insert']>;
        Relationships: [];
      };
      data_ingestion_runs: {
        Row: {
          id: string;
          job_key: string;
          feed_type:
            | 'MARKET_QUOTES'
            | 'FINANCIAL_STATEMENTS'
            | 'SHAREHOLDING'
            | 'CORPORATE_DISCLOSURES';
          source_name: string;
          exchange: ExchangeScope;
          status: 'OK' | 'PARTIAL' | 'FAILED' | 'UNCONFIGURED';
          records_attempted: number;
          records_updated: number;
          records_skipped: number;
          records_failed: number;
          error_message: string | null;
          started_at: string;
          completed_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['data_ingestion_runs']['Row'],
          'id' | 'started_at' | 'completed_at'
        > & {
          id?: string;
          started_at?: string;
          completed_at?: string;
        };
        Update: Partial<Database['public']['Tables']['data_ingestion_runs']['Insert']>;
        Relationships: [];
      };
      data_source_freshness: {
        Row: {
          source_key: string;
          source_name: string;
          exchange: ExchangeScope;
          data_domain:
            | 'MARKET_QUOTES'
            | 'FINANCIAL_STATEMENTS'
            | 'SHAREHOLDING'
            | 'CORPORATE_DISCLOSURES';
          freshness_status: 'FRESH' | 'DELAYED' | 'STALE' | 'FAILED' | 'UNAVAILABLE' | 'UNCONFIGURED';
          stale_after_minutes: number;
          last_success_at: string | null;
          last_attempt_at: string | null;
          last_error: string | null;
          records_fresh: number;
          records_unavailable: number;
          metadata: Record<string, unknown>;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['data_source_freshness']['Row'],
          'updated_at' | 'metadata'
        > & {
          metadata?: Record<string, unknown>;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['data_source_freshness']['Insert']>;
        Relationships: [];
      };
      scheduled_jobs: {
        Row: {
          job_key: string;
          description: string;
          interval_minutes: number;
          enabled: boolean;
          last_run_at: string | null;
          next_run_at: string;
          last_status: 'PENDING' | 'RUNNING' | 'OK' | 'PARTIAL' | 'FAILED' | 'UNCONFIGURED';
          last_error: string | null;
          lock_until: string | null;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['scheduled_jobs']['Row'],
          'last_run_at' | 'last_status' | 'last_error' | 'lock_until' | 'updated_at'
        > & {
          last_run_at?: string | null;
          last_status?: 'PENDING' | 'RUNNING' | 'OK' | 'PARTIAL' | 'FAILED' | 'UNCONFIGURED';
          last_error?: string | null;
          lock_until?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['scheduled_jobs']['Insert']>;
        Relationships: [];
      };
      opportunity_desk_settings: {
        Row: {
          id: string;
          user_id: string;
          exchange_scope: ExchangeScope;
          min_market_cap_cr: number;
          max_debt_to_equity: number;
          min_data_coverage_pct: number;
          stale_price_after_days: number;
          min_margin_of_safety_pct: number;
          benchmark_symbol: string;
          default_horizons: Record<string, string>;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['opportunity_desk_settings']['Row'],
          'id' | 'user_id' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['opportunity_desk_settings']['Insert']>;
        Relationships: [];
      };
      opportunity_records: {
        Row: {
          id: string;
          user_id: string;
          company_id: string;
          category:
            | 'SHORT_TERM'
            | 'SWING'
            | 'LONG_TERM_COMPOUNDERS'
            | 'MULTIBAGGER_WATCHLIST'
            | 'UNDERVALUED'
            | 'DIVIDEND'
            | 'TURNAROUND';
          horizon:
            | '0_3_MONTHS'
            | '3_12_MONTHS'
            | '1_3_YEARS'
            | '3_5_YEARS'
            | '5_PLUS_YEARS';
          status:
            | 'NEW'
            | 'ACTIVE'
            | 'UNDER_REVIEW'
            | 'DOWNGRADED'
            | 'EXITED'
            | 'THESIS_BROKEN';
          is_published: boolean;
          risk_level: 'LOW' | 'MEDIUM' | 'HIGH' | 'VERY_HIGH';
          risk_reasons: unknown[];
          rank_score: number;
          rank_position: number | null;
          market_price_at_scan_inr: number | null;
          price_data_tier: 'LIVE' | 'DELAYED' | 'HISTORICAL' | 'UNAVAILABLE';
          market_data_source: string | null;
          market_data_updated_at: string | null;
          fundamental_source: string | null;
          fundamental_updated_at: string | null;
          fiscal_year: string | null;
          accounting_basis: AccountingBasis | null;
          scores_snapshot: Record<string, unknown>;
          valuation_snapshot: Record<string, unknown>;
          thesis_summary: string;
          supporting_evidence: unknown[];
          growth_triggers: unknown[];
          key_risks: unknown[];
          invalidation_conditions: unknown[];
          criterion_checks: unknown[];
          data_warnings: unknown[];
          missing_fields: unknown[];
          original_entry_price_inr: number | null;
          original_published_at: string | null;
          original_benchmark_price: number | null;
          original_research_rationale: string | null;
          exit_price_inr: number | null;
          exited_at: string | null;
          exit_benchmark_price: number | null;
          corporate_actions: unknown[];
          ai_brief: Record<string, unknown> | null;
          last_research_updated_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['opportunity_records']['Row'],
          'id' | 'user_id' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['opportunity_records']['Insert']>;
        Relationships: [];
      };
      opportunity_status_history: {
        Row: {
          id: string;
          user_id: string;
          opportunity_id: string;
          from_status: string | null;
          to_status:
            | 'NEW'
            | 'ACTIVE'
            | 'UNDER_REVIEW'
            | 'DOWNGRADED'
            | 'EXITED'
            | 'THESIS_BROKEN';
          rationale: string;
          price_at_transition_inr: number | null;
          benchmark_price_at_transition: number | null;
          changed_by_email: string | null;
          changed_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['opportunity_status_history']['Row'],
          'id' | 'user_id' | 'changed_at'
        > & {
          id?: string;
          user_id?: string;
          changed_at?: string;
        };
        Update: Partial<Database['public']['Tables']['opportunity_status_history']['Insert']>;
        Relationships: [];
      };
      whatsapp_notification_preferences: {
        Row: {
          id: string;
          user_id: string;
          opted_in: boolean;
          recipient_phone_e164: string | null;
          enabled_categories: unknown[];
          consent_text: string | null;
          consent_recorded_at: string | null;
          unsubscribed_at: string | null;
          template_overrides: Record<string, string>;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['whatsapp_notification_preferences']['Row'],
          'id' | 'user_id' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['whatsapp_notification_preferences']['Insert']>;
        Relationships: [];
      };
      whatsapp_delivery_logs: {
        Row: {
          id: string;
          user_id: string;
          opportunity_id: string | null;
          category:
            | 'NEW_OPPORTUNITY'
            | 'VALUATION_ALERT'
            | 'QUARTERLY_RESULT_CHANGE'
            | 'CORPORATE_RISK'
            | 'THESIS_CHANGE';
          template_name: string;
          recipient_masked: string | null;
          status: 'UNCONFIGURED' | 'BLOCKED_NO_CONSENT' | 'FAILED' | 'SENT';
          provider_message_id: string | null;
          error_message: string | null;
          attempted_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['whatsapp_delivery_logs']['Row'],
          'id' | 'user_id' | 'attempted_at'
        > & {
          id?: string;
          user_id?: string;
          attempted_at?: string;
        };
        Update: Partial<Database['public']['Tables']['whatsapp_delivery_logs']['Insert']>;
        Relationships: [];
      };
      smart_assistant_profiles: {
        Row: {
          id: string;
          user_id: string;
          onboarding_completed: boolean;
          investment_horizon:
            | '0_3_MONTHS'
            | '3_12_MONTHS'
            | '1_3_YEARS'
            | '3_5_YEARS'
            | '5_PLUS_YEARS';
          risk_tolerance: 'CONSERVATIVE' | 'MODERATE' | 'AGGRESSIVE';
          preferred_sectors: unknown[];
          digest_cadence: 'OFF' | 'DAILY' | 'WEEKLY' | 'CRITICAL_ONLY';
          whatsapp_modes: Record<string, boolean>;
          max_alerts_per_day: number;
          quiet_hours_start: string;
          quiet_hours_end: string;
          compliance_acknowledged: boolean;
          compliance_acknowledged_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['smart_assistant_profiles']['Row'],
          'id' | 'user_id' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['smart_assistant_profiles']['Insert']>;
        Relationships: [];
      };
      smart_watchlist_items: {
        Row: {
          id: string;
          user_id: string;
          company_id: string;
          target_margin_of_safety_pct: number;
          alert_on_valuation: boolean;
          alert_on_results: boolean;
          alert_on_announcements: boolean;
          alert_on_thesis_deterioration: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['smart_watchlist_items']['Row'],
          'id' | 'user_id' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['smart_watchlist_items']['Insert']>;
        Relationships: [];
      };
      research_digests: {
        Row: {
          id: string;
          user_id: string;
          cadence: 'DAILY' | 'WEEKLY';
          title: string;
          data_as_of: string;
          payload: Record<string, unknown>;
          source_label: string;
          generated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['research_digests']['Row'],
          'id' | 'user_id' | 'generated_at'
        > & {
          id?: string;
          user_id?: string;
          generated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['research_digests']['Insert']>;
        Relationships: [];
      };
      assistant_notification_dedup: {
        Row: {
          id: string;
          user_id: string;
          dedup_key: string;
          mode: 'DAILY' | 'WEEKLY' | 'CRITICAL_ALERT';
          status:
            | 'SENT'
            | 'UNCONFIGURED'
            | 'BLOCKED_NO_CONSENT'
            | 'DEDUPLICATED'
            | 'THROTTLED'
            | 'FAILED';
          reason: string;
          summary_preview: string;
          recipient_masked: string | null;
          provider_message_id: string | null;
          attempted_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['assistant_notification_dedup']['Row'],
          'id' | 'user_id' | 'attempted_at'
        > & {
          id?: string;
          user_id?: string;
          attempted_at?: string;
        };
        Update: Partial<Database['public']['Tables']['assistant_notification_dedup']['Insert']>;
        Relationships: [];
      };
      equity_historical_prices: {
        Row: {
          id: string;
          company_id: string;
          exchange: 'NSE' | 'BSE';
          trade_date: string;
          open_inr: number | null;
          high_inr: number | null;
          low_inr: number | null;
          close_inr: number;
          adjusted_close_inr: number | null;
          volume: number | null;
          source_name: string;
          published_at: string;
          ingested_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['equity_historical_prices']['Row'],
          'id' | 'ingested_at'
        > & { id?: string; ingested_at?: string };
        Update: Partial<Database['public']['Tables']['equity_historical_prices']['Insert']>;
        Relationships: [];
      };
      benchmark_index_history: {
        Row: {
          id: string;
          index_symbol: string;
          exchange: 'NSE' | 'BSE';
          trade_date: string;
          open_level: number | null;
          high_level: number | null;
          low_level: number | null;
          close_level: number;
          pe_ratio: number | null;
          pb_ratio: number | null;
          dividend_yield_pct: number | null;
          source_name: string;
          published_at: string;
          ingested_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['benchmark_index_history']['Row'],
          'id' | 'ingested_at'
        > & { id?: string; ingested_at?: string };
        Update: Partial<Database['public']['Tables']['benchmark_index_history']['Insert']>;
        Relationships: [];
      };
      dividend_history: {
        Row: {
          id: string;
          company_id: string;
          exchange: 'NSE' | 'BSE';
          ex_date: string;
          record_date: string | null;
          dividend_type: 'INTERIM' | 'FINAL' | 'SPECIAL';
          dividend_per_share_inr: number;
          face_value_inr: number | null;
          source_name: string;
          published_at: string;
          ingested_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['dividend_history']['Row'],
          'id' | 'ingested_at'
        > & { id?: string; ingested_at?: string };
        Update: Partial<Database['public']['Tables']['dividend_history']['Insert']>;
        Relationships: [];
      };
      corporate_actions_ledger: {
        Row: {
          id: string;
          company_id: string;
          exchange: 'NSE' | 'BSE';
          action_type: 'SPLIT' | 'BONUS' | 'RIGHTS' | 'MERGER' | 'DEMERGER' | 'BUYBACK';
          ex_date: string;
          ratio_numerator: number | null;
          ratio_denominator: number | null;
          description: string;
          dedup_hash: string;
          source_name: string;
          published_at: string;
          ingested_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['corporate_actions_ledger']['Row'],
          'id' | 'ingested_at'
        > & { id?: string; ingested_at?: string };
        Update: Partial<Database['public']['Tables']['corporate_actions_ledger']['Insert']>;
        Relationships: [];
      };
      provider_api_usage_logs: {
        Row: {
          id: string;
          provider_id: string;
          data_domain: string;
          request_count: number;
          error_count: number;
          latency_ms: number | null;
          estimated_cost_usd: number | null;
          recorded_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['provider_api_usage_logs']['Row'],
          'id' | 'recorded_at'
        > & { id?: string; recorded_at?: string };
        Update: Partial<Database['public']['Tables']['provider_api_usage_logs']['Insert']>;
        Relationships: [];
      };
      data_validation_issues: {
        Row: {
          id: string;
          domain: string;
          entity_key: string;
          severity: 'WARNING' | 'CRITICAL';
          rule_code: string;
          message: string;
          source_name: string;
          resolved: boolean;
          detected_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['data_validation_issues']['Row'],
          'id' | 'detected_at'
        > & { id?: string; detected_at?: string };
        Update: Partial<Database['public']['Tables']['data_validation_issues']['Insert']>;
        Relationships: [];
      };
      historical_universe_members: {
        Row: {
          id: string;
          company_id: string;
          index_code: string;
          listing_date: string;
          delisted_date: string | null;
          delisting_recovery_price_inr: number | null;
          source_name: string;
          verified_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['historical_universe_members']['Row'],
          'id' | 'verified_at'
        > & { id?: string; verified_at?: string };
        Update: Partial<Database['public']['Tables']['historical_universe_members']['Insert']>;
        Relationships: [];
      };
      backtest_runs: {
        Row: {
          id: string;
          user_id: string;
          strategy_category: string;
          data_mode: 'live' | 'demo';
          data_status: 'VERIFIED_HISTORY' | 'DEMO_SAMPLE' | 'INSUFFICIENT_DATA';
          config_json: Record<string, unknown>;
          metrics_json: Record<string, unknown>;
          validation_flags_json: unknown[];
          result_payload: Record<string, unknown>;
          created_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['backtest_runs']['Row'],
          'id' | 'user_id' | 'created_at'
        > & { id?: string; user_id?: string; created_at?: string };
        Update: Partial<Database['public']['Tables']['backtest_runs']['Insert']>;
        Relationships: [];
      };
      strategy_validation_approvals: {
        Row: {
          id: string;
          user_id: string;
          strategy_category: string;
          status:
            | 'DRAFT'
            | 'UNDER_VALIDATION'
            | 'FLAGGED'
            | 'PENDING_OWNER_APPROVAL'
            | 'APPROVED_ACTIVE'
            | 'REJECTED';
          last_backtest_run_id: string | null;
          has_critical_flags: boolean;
          override_accepted: boolean;
          rationale: string;
          approved_by_email: string | null;
          approved_at: string | null;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['strategy_validation_approvals']['Row'],
          'id' | 'user_id' | 'updated_at'
        > & { id?: string; user_id?: string; updated_at?: string };
        Update: Partial<Database['public']['Tables']['strategy_validation_approvals']['Insert']>;
        Relationships: [];
      };
      paper_portfolio_positions: {
        Row: {
          id: string;
          user_id: string;
          strategy_category: string;
          symbol: string;
          company_name: string;
          entry_date: string;
          entry_price_inr: number;
          quantity: number;
          stop_loss_inr: number | null;
          target_price_inr: number | null;
          status: 'OPEN' | 'CLOSED';
          exit_date: string | null;
          exit_price_inr: number | null;
          notes: string;
          created_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['paper_portfolio_positions']['Row'],
          'id' | 'user_id' | 'created_at'
        > & { id?: string; user_id?: string; created_at?: string };
        Update: Partial<Database['public']['Tables']['paper_portfolio_positions']['Insert']>;
        Relationships: [];
      };
      published_idea_immutable_ledger: {
        Row: {
          id: string;
          user_id: string;
          opportunity_id: string;
          symbol: string;
          company_name: string;
          strategy_category: string;
          original_published_at: string;
          original_entry_price_inr: number;
          original_research_rationale: string;
          benchmark_symbol: string;
          immutable_hash: string;
          created_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['published_idea_immutable_ledger']['Row'],
          'id' | 'user_id' | 'created_at'
        > & { id?: string; user_id?: string; created_at?: string };
        Update: Partial<Database['public']['Tables']['published_idea_immutable_ledger']['Insert']>;
        Relationships: [];
      };
      published_idea_thesis_revisions: {
        Row: {
          id: string;
          user_id: string;
          opportunity_id: string;
          previous_status: string | null;
          new_status: string;
          revision_note: string;
          recorded_by_email: string | null;
          recorded_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['published_idea_thesis_revisions']['Row'],
          'id' | 'user_id' | 'recorded_at'
        > & { id?: string; user_id?: string; recorded_at?: string };
        Update: Partial<Database['public']['Tables']['published_idea_thesis_revisions']['Insert']>;
        Relationships: [];
      };
      whatsapp_automation_settings: {
        Row: {
          id: string;
          user_id: string;
          master_kill_switch: boolean;
          sandbox_mode: boolean;
          max_messages_per_day: number;
          max_retries: number;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['whatsapp_automation_settings']['Row'],
          'id' | 'user_id' | 'updated_at'
        > & { id?: string; user_id?: string; updated_at?: string };
        Update: Partial<Database['public']['Tables']['whatsapp_automation_settings']['Insert']>;
        Relationships: [];
      };
      whatsapp_automation_preferences: {
        Row: {
          id: string;
          user_id: string;
          opted_in: boolean;
          recipient_phone_e164: string | null;
          recipient_phone_masked: string | null;
          preferred_language: 'en' | 'hi' | 'mr';
          frequency: 'REALTIME' | 'DAILY' | 'WEEKLY' | 'CRITICAL_ONLY';
          enabled_event_types: unknown[];
          enabled_opportunity_categories: unknown[];
          quiet_hours_start_ist: string;
          quiet_hours_end_ist: string;
          allow_critical_during_quiet_hours: boolean;
          consent_text: string | null;
          consent_recorded_at: string | null;
          unsubscribed_at: string | null;
          stop_command_received_at: string | null;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['whatsapp_automation_preferences']['Row'],
          'id' | 'user_id' | 'updated_at'
        > & { id?: string; user_id?: string; updated_at?: string };
        Update: Partial<Database['public']['Tables']['whatsapp_automation_preferences']['Insert']>;
        Relationships: [];
      };
      whatsapp_notification_queue: {
        Row: {
          id: string;
          user_id: string;
          dedup_key: string;
          event_type: string;
          priority: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
          language: 'en' | 'hi' | 'mr';
          template_name: string;
          recipient_masked: string | null;
          status: string;
          summary_text: string;
          research_url: string | null;
          scheduled_for: string;
          retry_count: number;
          max_retries: number;
          next_retry_at: string | null;
          meta_message_id: string | null;
          failure_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['whatsapp_notification_queue']['Row'],
          'id' | 'user_id' | 'created_at' | 'updated_at'
        > & { id?: string; user_id?: string; created_at?: string; updated_at?: string };
        Update: Partial<Database['public']['Tables']['whatsapp_notification_queue']['Insert']>;
        Relationships: [];
      };
      whatsapp_campaigns: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          event_type: string;
          language: 'en' | 'hi' | 'mr';
          scheduled_for: string;
          status: 'SCHEDULED' | 'PAUSED_KILL_SWITCH' | 'SANDBOX_HELD' | 'COMPLETED' | 'CANCELLED';
          recipient_count: number;
          created_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['whatsapp_campaigns']['Row'],
          'id' | 'user_id' | 'created_at'
        > & { id?: string; user_id?: string; created_at?: string };
        Update: Partial<Database['public']['Tables']['whatsapp_campaigns']['Insert']>;
        Relationships: [];
      };
      whatsapp_webhook_events: {
        Row: {
          id: string;
          user_id: string;
          event_kind: 'DELIVERY_STATUS' | 'INBOUND_STOP' | 'INBOUND_MESSAGE' | 'VERIFICATION_FAILED';
          meta_message_id: string | null;
          sender_masked: string | null;
          status_or_command: string;
          signature_verified: boolean;
          summary: string;
          received_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['whatsapp_webhook_events']['Row'],
          'id' | 'user_id' | 'received_at'
        > & { id?: string; user_id?: string; received_at?: string };
        Update: Partial<Database['public']['Tables']['whatsapp_webhook_events']['Insert']>;
        Relationships: [];
      };
      whatsapp_usage_cost_logs: {
        Row: {
          id: string;
          user_id: string;
          meta_category: 'UTILITY' | 'MARKETING';
          status: string;
          estimated_cost_usd: number | null;
          recorded_at: string;
        };
        Insert: Omit<
          Database['public']['Tables']['whatsapp_usage_cost_logs']['Row'],
          'id' | 'user_id' | 'recorded_at'
        > & { id?: string; user_id?: string; recorded_at?: string };
        Update: Partial<Database['public']['Tables']['whatsapp_usage_cost_logs']['Insert']>;
        Relationships: [];
      };
      user_profiles: {
        Row: {
          id: string;
          email: string;
          display_name: string;
          role: 'SUPER_ADMIN' | 'RESEARCH_ANALYST' | 'COMPLIANCE_REVIEWER' | 'INVESTOR';
          account_status: 'ACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION' | 'DELETION_REQUESTED';
          email_verified: boolean;
          mfa_enabled: boolean;
          mfa_enforced: boolean;
          migrated_from_owner_lock: boolean;
          data_retention_days: number;
          last_login_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['user_profiles']['Row'], 'created_at' | 'updated_at'> & {
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['user_profiles']['Insert']>;
        Relationships: [];
      };
      platform_governance_settings: {
        Row: {
          id: boolean;
          public_registration_enabled: boolean;
          personalised_advice_enabled: boolean;
          paid_services_enabled: boolean;
          live_automated_alerts_enabled: boolean;
          enforce_admin_mfa: boolean;
          emergency_lockdown: boolean;
          publication_freeze: boolean;
          retention_policy_days: number;
          sebi_ra_registration_number: string | null;
          sebi_ia_registration_number: string | null;
          sebi_compliance_status: 'PENDING_LEGAL_AND_REGULATORY_APPROVAL' | 'LEGAL_COUNSEL_REVIEW' | 'APPROVED_BY_COUNSEL';
          legal_approval_reference: string | null;
          updated_by_user_id: string | null;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['platform_governance_settings']['Row']>;
        Update: Partial<Database['public']['Tables']['platform_governance_settings']['Row']>;
        Relationships: [];
      };
      research_publications: {
        Row: {
          id: string;
          symbol: string;
          company_name: string;
          title: string;
          summary: string;
          classification: 'GENERAL_RESEARCH' | 'PERSONALISED_ADVICE';
          status: 'DRAFT' | 'RESEARCH_REVIEW' | 'COMPLIANCE_REVIEW' | 'APPROVED' | 'PUBLISHED' | 'UPDATED' | 'WITHDRAWN';
          author_user_id: string;
          research_reviewer_user_id: string | null;
          compliance_reviewer_user_id: string | null;
          methodology_disclosure: string;
          conflict_of_interest_disclosure: string;
          risk_disclosure: string;
          registration_disclosure: string;
          historical_performance_ref: string | null;
          published_at: string | null;
          withdrawn_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['research_publications']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['research_publications']['Insert']>;
        Relationships: [];
      };
      research_publication_revisions: {
        Row: {
          id: string;
          publication_id: string;
          from_status: string | null;
          to_status: string;
          actor_user_id: string;
          actor_role: string;
          note: string;
          recorded_at: string;
        };
        Insert: Omit<Database['public']['Tables']['research_publication_revisions']['Row'], 'id' | 'recorded_at'> & {
          id?: string;
          recorded_at?: string;
        };
        Update: Partial<Database['public']['Tables']['research_publication_revisions']['Insert']>;
        Relationships: [];
      };
      compliance_disclosures: {
        Row: {
          id: string;
          disclosure_type: 'RESEARCH_METHODOLOGY' | 'CONFLICT_OF_INTEREST' | 'RISK_DISCLOSURE' | 'GENERAL_VS_ADVICE' | 'REGISTRATION_STATUS';
          version: string;
          title: string;
          content: string;
          is_active: boolean;
          effective_from: string;
        };
        Insert: Omit<Database['public']['Tables']['compliance_disclosures']['Row'], 'id'> & { id?: string };
        Update: Partial<Database['public']['Tables']['compliance_disclosures']['Insert']>;
        Relationships: [];
      };
      investor_grievances: {
        Row: {
          id: string;
          user_id: string;
          subject: string;
          description: string;
          category: 'RESEARCH_ACCURACY' | 'DISCLOSURE' | 'PRIVACY' | 'NOTIFICATION_CONSENT' | 'ACCESS' | 'OTHER';
          status: 'OPEN' | 'UNDER_REVIEW' | 'ESCALATED' | 'RESOLVED' | 'CLOSED';
          sla_due_at: string;
          assigned_to_user_id: string | null;
          resolution_note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['investor_grievances']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['investor_grievances']['Insert']>;
        Relationships: [];
      };
      user_consent_records: {
        Row: {
          id: string;
          user_id: string;
          consent_type: 'GENERAL_RESEARCH_DISCLAIMER' | 'PRIVACY_POLICY' | 'DATA_RETENTION' | 'WHATSAPP_ALERTS';
          policy_version: string;
          granted: boolean;
          consent_text: string;
          recorded_at: string;
        };
        Insert: Omit<Database['public']['Tables']['user_consent_records']['Row'], 'id' | 'recorded_at'> & {
          id?: string;
          recorded_at?: string;
        };
        Update: Partial<Database['public']['Tables']['user_consent_records']['Insert']>;
        Relationships: [];
      };
      privacy_data_requests: {
        Row: {
          id: string;
          user_id: string;
          request_type: 'DATA_EXPORT' | 'ACCOUNT_DELETION';
          status: 'COMPLETED' | 'PENDING_REVIEW' | 'REJECTED';
          confirmation_text: string | null;
          created_at: string;
          processed_at: string | null;
        };
        Insert: Omit<Database['public']['Tables']['privacy_data_requests']['Row'], 'id' | 'created_at'> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['privacy_data_requests']['Insert']>;
        Relationships: [];
      };
      user_sessions_audit: {
        Row: {
          id: string;
          user_id: string;
          device_label: string;
          ip_masked: string;
          created_at: string;
          last_active_at: string;
          expires_at: string;
          revoked_at: string | null;
        };
        Insert: Omit<Database['public']['Tables']['user_sessions_audit']['Row'], 'id' | 'created_at'> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['user_sessions_audit']['Insert']>;
        Relationships: [];
      };
      platform_audit_logs: {
        Row: {
          id: string;
          seq: number;
          actor_user_id: string | null;
          actor_role: string;
          action: string;
          resource_type: string;
          resource_id: string | null;
          outcome: 'ALLOWED' | 'DENIED' | 'ERROR';
          summary: string;
          prev_hash: string;
          entry_hash: string;
          recorded_at: string;
        };
        Insert: Omit<Database['public']['Tables']['platform_audit_logs']['Row'], 'id' | 'seq' | 'recorded_at'> & {
          id?: string;
          recorded_at?: string;
        };
        Update: Partial<Database['public']['Tables']['platform_audit_logs']['Insert']>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
