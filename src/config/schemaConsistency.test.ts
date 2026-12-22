import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PLATFORM_MODULES } from './modules';
import { SUPABASE_SCHEMA_SPEC } from './schemaSpec';

test('all modules map to defined Supabase tables and valid dataContract fields', () => {
  assert.equal(PLATFORM_MODULES.length, 16);
  assert.equal(SUPABASE_SCHEMA_SPEC.length, 9);

  const schemaByTable = new Map(
    SUPABASE_SCHEMA_SPEC.map((table) => [
      table.tableName,
      new Set(table.columns.map((c) => c.name)),
    ]),
  );

  for (const mod of PLATFORM_MODULES) {
    assert.ok(mod.supabaseTables.length > 0, `${mod.id} must declare supabaseTables`);
    const moduleColumns = new Set<string>();
    for (const tableName of mod.supabaseTables) {
      const cols = schemaByTable.get(tableName);
      assert.ok(cols, `Missing schemaSpec entry for table ${tableName}`);
      for (const col of cols) {
        moduleColumns.add(col);
      }
    }

    for (const contractField of mod.dataContract) {
      assert.ok(
        moduleColumns.has(contractField.column),
        `Module ${mod.id} dataContract column ${contractField.column} missing from mapped tables`,
      );
    }
  }
});

test('SQL migration enforces user_id isolation and contains zero unrestricted true RLS policies', () => {
  const sqlPath = path.resolve(
    process.cwd(),
    'supabase/migrations/0001_investor360_foundation.sql',
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.equal(/using\s*\(\s*true\s*\)/i.test(sql), false);
  assert.equal(/with\s+check\s*\(\s*true\s*\)/i.test(sql), false);

  const userOwnedTables = [
    'screener_queries',
    'research_notes',
    'valuation_models',
    'investment_scores',
    'portfolio_holdings',
    'ai_research_reports',
  ];

  for (const table of userOwnedTables) {
    assert.ok(
      sql.includes(`create table if not exists public.${table}`),
      `Missing table ${table} in SQL migration`,
    );
    assert.ok(
      sql.includes(`on public.${table} for select to authenticated`) &&
        sql.includes(`on public.${table} for delete to authenticated`),
      `Missing strict per-operation RLS policies on ${table}`,
    );
  }
});

test('Phase 3 migration creates equity_market_snapshots with authenticated RLS and zero unrestricted policies', () => {
  const sqlPath = path.resolve(
    process.cwd(),
    'supabase/migrations/0002_screener_market_metrics.sql',
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.equal(/using\s*\(\s*true\s*\)/i.test(sql), false);
  assert.equal(/with\s+check\s*\(\s*true\s*\)/i.test(sql), false);
  assert.ok(sql.includes('create table if not exists public.equity_market_snapshots'));
  assert.ok(sql.includes('alter table public.equity_market_snapshots enable row level security'));
  assert.ok(sql.includes('using (auth.uid() is not null)'));
});

test('Phase 4 migration adds shareholding_patterns with authenticated RLS and zero unrestricted policies', () => {
  const sqlPath = path.resolve(
    process.cwd(),
    'supabase/migrations/0003_financial_analysis_extensions.sql',
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.equal(/using\s*\(\s*true\s*\)/i.test(sql), false);
  assert.equal(/with\s+check\s*\(\s*true\s*\)/i.test(sql), false);
  assert.ok(sql.includes('alter table public.financial_statements'));
  assert.ok(sql.includes('create table if not exists public.shareholding_patterns'));
  assert.ok(sql.includes('alter table public.shareholding_patterns enable row level security'));
  assert.ok(sql.includes('using (auth.uid() is not null)'));
});

test('Phase 5 migration creates company_research_evidence and user-isolated business_quality_assessments with strict RLS', () => {
  const sqlPath = path.resolve(
    process.cwd(),
    'supabase/migrations/0004_business_quality_assessments.sql',
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.equal(/using\s*\(\s*true\s*\)/i.test(sql), false);
  assert.equal(/with\s+check\s*\(\s*true\s*\)/i.test(sql), false);
  assert.ok(sql.includes('create table if not exists public.company_research_evidence'));
  assert.ok(sql.includes('alter table public.company_research_evidence enable row level security'));
  assert.ok(sql.includes('using (auth.uid() is not null)'));

  assert.ok(sql.includes('create table if not exists public.business_quality_assessments'));
  assert.ok(sql.includes('alter table public.business_quality_assessments enable row level security'));
  assert.ok(sql.includes('on public.business_quality_assessments for select to authenticated'));
  assert.ok(sql.includes('on public.business_quality_assessments for delete to authenticated'));
  assert.ok(sql.includes('auth.uid() = user_id'));
});

test('Phase 8 migration creates user-isolated portfolios and portfolio_transactions with strict RLS', () => {
  const sqlPath = path.resolve(
    process.cwd(),
    'supabase/migrations/0005_portfolio_management.sql',
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.equal(/using\s*\(\s*true\s*\)/i.test(sql), false);
  assert.equal(/with\s+check\s*\(\s*true\s*\)/i.test(sql), false);

  for (const table of ['portfolios', 'portfolio_transactions']) {
    assert.ok(sql.includes(`create table if not exists public.${table}`));
    assert.ok(sql.includes(`alter table public.${table} enable row level security`));
    assert.ok(sql.includes(`on public.${table} for select to authenticated`));
    assert.ok(sql.includes(`on public.${table} for insert to authenticated`));
    assert.ok(sql.includes(`on public.${table} for update to authenticated`));
    assert.ok(sql.includes(`on public.${table} for delete to authenticated`));
    assert.ok(sql.includes('auth.uid() = user_id'));
  }
  assert.ok(sql.includes('create or replace function public.set_updated_at()'));
});

test('Phase 9 & 10 migration creates user-isolated monitoring tables with strict RLS and zero unrestricted policies', () => {
  const sqlPath = path.resolve(
    process.cwd(),
    'supabase/migrations/0006_corporate_monitoring_and_reports.sql',
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.equal(/using\s*\(\s*true\s*\)/i.test(sql), false);
  assert.equal(/with\s+check\s*\(\s*true\s*\)/i.test(sql), false);

  for (const table of [
    'watchlist_items',
    'corporate_alert_preferences',
    'corporate_alert_reads',
  ]) {
    assert.ok(sql.includes(`create table if not exists public.${table}`));
    assert.ok(sql.includes(`alter table public.${table} enable row level security`));
    assert.ok(sql.includes(`on public.${table} for select to authenticated`));
    assert.ok(sql.includes(`on public.${table} for insert to authenticated`));
    assert.ok(sql.includes(`on public.${table} for update to authenticated`));
    assert.ok(sql.includes(`on public.${table} for delete to authenticated`));
    assert.ok(sql.includes('auth.uid() = user_id'));
  }

  assert.ok(sql.includes('create table if not exists public.monitoring_feed_runs'));
  assert.ok(sql.includes('alter table public.monitoring_feed_runs enable row level security'));
  assert.ok(sql.includes('using (auth.uid() is not null)'));
});

test('Production security & ingestion migration enforces single-owner lock, strict RLS, anon revoke, and unique constraint', () => {
  const sqlPath = path.resolve(
    process.cwd(),
    'supabase/migrations/0007_production_security_and_ingestion.sql',
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.equal(/using\s*\(\s*true\s*\)/i.test(sql), false);
  assert.equal(/with\s+check\s*\(\s*true\s*\)/i.test(sql), false);

  assert.ok(sql.includes('create or replace function public.set_updated_at()'));
  assert.ok(sql.includes('uq_portfolio_holdings_user_company_account'));
  assert.ok(sql.includes('create table if not exists public.workspace_owner_lock'));
  assert.ok(sql.includes('id boolean primary key default true check (id = true)'));
  assert.ok(sql.includes('alter table public.workspace_owner_lock enable row level security'));
  assert.ok(sql.includes('using (auth.uid() = owner_user_id)'));

  for (const table of ['data_ingestion_runs', 'data_source_freshness', 'scheduled_jobs']) {
    assert.ok(sql.includes(`create table if not exists public.${table}`));
    assert.ok(sql.includes(`alter table public.${table} enable row level security`));
    assert.ok(sql.includes(`on public.${table} for select to authenticated`));
    assert.ok(sql.includes('using (auth.uid() is not null)'));
  }

  assert.ok(sql.includes('revoke all on all tables in schema public from anon'));
});

test('migrations 0001-0014 enforce strict read-only canonical tables, owner-scoped user tables, RBAC governance, and private beta RLS', () => {
  const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  assert.equal(files.length, 14);
  const combinedSql = files
    .map((f) => fs.readFileSync(path.join(migrationsDir, f), 'utf8'))
    .join('\n');

  assert.equal(/using\s*\(\s*true\s*\)/i.test(combinedSql), false);
  assert.equal(/with\s+check\s*\(\s*true\s*\)/i.test(combinedSql), false);

  const canonicalReadOnlyTables = [
    'companies',
    'financial_statements',
    'corporate_events',
    'equity_market_snapshots',
    'shareholding_patterns',
    'company_research_evidence',
    'monitoring_feed_runs',
    'data_ingestion_runs',
    'data_source_freshness',
    'scheduled_jobs',
    'equity_historical_prices',
    'benchmark_index_history',
    'dividend_history',
    'corporate_actions_ledger',
    'provider_api_usage_logs',
    'data_validation_issues',
    'historical_universe_members',
  ];

  for (const table of canonicalReadOnlyTables) {
    assert.ok(
      new RegExp(`alter\\s+table\\s+public\\.${table}\\s+enable\\s+row\\s+level\\s+security`, 'i').test(
        combinedSql,
      ),
      `Canonical table ${table} must enable RLS`,
    );
    assert.ok(
      new RegExp(`on\\s+public\\.${table}\\s+for\\s+select\\s+to\\s+authenticated`, 'i').test(
        combinedSql,
      ),
      `Canonical table ${table} must define authenticated SELECT policy`,
    );
    assert.equal(
      new RegExp(`on\\s+public\\.${table}\\s+for\\s+(insert|update|delete|all)\\b`, 'i').test(
        combinedSql,
      ),
      false,
      `Canonical table ${table} must remain read-only for authenticated users`,
    );
  }

  const userOwnedTables = [
    'screener_queries',
    'research_notes',
    'valuation_models',
    'investment_scores',
    'portfolio_holdings',
    'ai_research_reports',
    'business_quality_assessments',
    'portfolios',
    'portfolio_transactions',
    'watchlist_items',
    'corporate_alert_preferences',
    'corporate_alert_reads',
    'opportunity_desk_settings',
    'opportunity_records',
    'opportunity_status_history',
    'whatsapp_notification_preferences',
    'whatsapp_delivery_logs',
    'smart_assistant_profiles',
    'smart_watchlist_items',
    'research_digests',
    'assistant_notification_dedup',
    'backtest_runs',
    'strategy_validation_approvals',
    'paper_portfolio_positions',
    'published_idea_immutable_ledger',
    'published_idea_thesis_revisions',
    'whatsapp_automation_settings',
    'whatsapp_automation_preferences',
    'whatsapp_notification_queue',
    'whatsapp_campaigns',
    'whatsapp_webhook_events',
    'whatsapp_usage_cost_logs',
    'user_consent_records',
    'user_sessions_audit',
  ];

  for (const table of userOwnedTables) {
    assert.ok(
      new RegExp(`alter\\s+table\\s+public\\.${table}\\s+enable\\s+row\\s+level\\s+security`, 'i').test(
        combinedSql,
      ),
      `User-owned table ${table} must enable RLS`,
    );
    for (const op of ['select', 'insert', 'update', 'delete']) {
      assert.ok(
        new RegExp(`on\\s+public\\.${table}\\s+for\\s+${op}\\s+to\\s+authenticated`, 'i').test(
          combinedSql,
        ),
        `User-owned table ${table} must define authenticated ${op.toUpperCase()} policy`,
      );
    }
  }

  // System owner lock table must allow SELECT only for the locked owner and zero write policies
  assert.ok(
    /alter\s+table\s+public\.workspace_owner_lock\s+enable\s+row\s+level\s+security/i.test(
      combinedSql,
    ),
  );
  assert.ok(
    /on\s+public\.workspace_owner_lock\s+for\s+select\s+to\s+authenticated/i.test(combinedSql),
  );
  assert.equal(
    /on\s+public\.workspace_owner_lock\s+for\s+(insert|update|delete|all)\b/i.test(combinedSql),
    false,
  );
  assert.ok(/revoke\s+all\s+on\s+all\s+tables\s+in\s+schema\s+public\s+from\s+anon/i.test(combinedSql));
  assert.ok(combinedSql.includes('trg_prevent_delete_published_opportunity'));
  assert.ok(combinedSql.includes('is_published = false'));

  // Migration 0013 multi-user RBAC, safe owner migration, disabled public defaults, immutable audit triggers
  assert.ok(combinedSql.includes('create table if not exists public.user_profiles'));
  assert.ok(combinedSql.includes('create table if not exists public.platform_governance_settings'));
  assert.ok(combinedSql.includes('public_registration_enabled boolean not null default false'));
  assert.ok(combinedSql.includes('personalised_advice_enabled boolean not null default false'));
  assert.ok(combinedSql.includes('trg_immutable_platform_audit_logs'));
  assert.ok(combinedSql.includes('trg_immutable_research_revisions'));
  assert.ok(combinedSql.includes('from public.workspace_owner_lock wol'));
});
