import { PLATFORM_MODULES } from '../config/modules';
import type { ModuleCategory, ModuleId, PlatformModuleDefinition } from '../types/navigation';

export function getModuleById(id: string | null | undefined): PlatformModuleDefinition {
  const matched = PLATFORM_MODULES.find((mod) => mod.id === id);
  return matched ?? PLATFORM_MODULES[0];
}

export function groupModulesByCategory(
  modules: PlatformModuleDefinition[] = PLATFORM_MODULES,
): Array<{ category: ModuleCategory; items: PlatformModuleDefinition[] }> {
  const order: ModuleCategory[] = [
    'Core Workspace',
    'Discovery & Research',
    'Financial & Valuation',
    'Monitoring & AI',
  ];

  return order
    .map((category) => ({
      category,
      items: modules.filter((mod) => mod.category === category),
    }))
    .filter((group) => group.items.length > 0);
}

export function filterModules(
  query: string,
  categoryFilter: ModuleCategory | 'ALL' = 'ALL',
  modules: PlatformModuleDefinition[] = PLATFORM_MODULES,
): PlatformModuleDefinition[] {
  const normalizedQuery = query.trim().toLowerCase();

  return modules.filter((mod) => {
    const matchesCategory = categoryFilter === 'ALL' || mod.category === categoryFilter;
    if (!matchesCategory) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    const searchable = [
      mod.index,
      mod.title,
      mod.summary,
      mod.category,
      ...mod.supabaseTables,
      ...mod.plannedCapabilities,
    ]
      .join(' ')
      .toLowerCase();

    return searchable.includes(normalizedQuery);
  });
}

export function resolveModuleIdFromHash(hash: string): ModuleId {
  const cleaned = hash.replace(/^#\/?/, '').trim();
  const matched = PLATFORM_MODULES.find((mod) => mod.id === cleaned);
  return matched ? matched.id : 'dashboard';
}
