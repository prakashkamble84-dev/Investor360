export type ModuleId =
  | 'dashboard'
  | 'smart-assistant'
  | 'data-health'
  | 'whatsapp-automation'
  | 'admin-control-centre'
  | 'opportunity-desk'
  | 'backtesting'
  | 'screener'
  | 'company-research'
  | 'business-quality'
  | 'financial-analysis'
  | 'intrinsic-valuation'
  | 'investment-scoring'
  | 'portfolio-tracking'
  | 'corporate-monitoring'
  | 'ai-research-reports';

export type ModuleCategory =
  | 'Core Workspace'
  | 'Discovery & Research'
  | 'Financial & Valuation'
  | 'Monitoring & AI';

export type ModuleLifecycleStatus = 'foundation-active' | 'blueprint-ready';

export interface DataContractField {
  column: string;
  type: string;
  unitOrFormat: string;
  notes: string;
}

export interface PlatformModuleDefinition {
  id: ModuleId;
  index: string;
  title: string;
  shortTitle: string;
  category: ModuleCategory;
  status: ModuleLifecycleStatus;
  summary: string;
  supabaseTables: string[];
  plannedCapabilities: string[];
  dataContract: DataContractField[];
  aiIntegration: string | null;
}
