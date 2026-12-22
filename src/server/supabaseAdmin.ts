import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database.ts';

export interface AuthenticatedPrincipal {
  id: string;
  email: string | null;
  provider: 'supabase';
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): boolean {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function isSupabaseAdminConfigured(): boolean {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    return false;
  }
  if (serviceRoleKey.startsWith('sb_publishable_')) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Creates a non-persisting server-only Supabase admin client.
 * Never exported to browser bundles; never holds shared user session state.
 */
export function createServiceRoleClient(): SupabaseClient<Database> | null {
  if (!isSupabaseAdminConfigured()) {
    return null;
  }
  const url = process.env.SUPABASE_URL!.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function assertSupabaseUserPrincipal(
  principal: AuthenticatedPrincipal | null | undefined,
): AuthenticatedPrincipal {
  if (!principal || !principal.id?.trim()) {
    throw new Error('UNAUTHORIZED_SERVICE_ROLE_ACCESS');
  }
  if (principal.provider !== 'supabase' || !isUuid(principal.id)) {
    throw new Error('SUPABASE_USER_PRINCIPAL_REQUIRED');
  }
  return principal;
}

/**
 * Mandatory authorization boundary for every user-triggered service-role database operation.
 * Rejects unauthenticated, non-Supabase, or non-UUID callers before acquiring a service-role
 * client and passes the verified principal for explicit user_id scoping on every query.
 */
export async function executeAuthorizedServiceRoleOp<T>(
  principal: AuthenticatedPrincipal | null | undefined,
  operation: (
    client: SupabaseClient<Database>,
    user: AuthenticatedPrincipal,
  ) => Promise<T>,
): Promise<T> {
  const verified = assertSupabaseUserPrincipal(principal);

  const client = createServiceRoleClient();
  if (!client) {
    throw new Error('SUPABASE_SERVER_NOT_CONFIGURED');
  }

  return operation(client, verified);
}

/**
 * Dedicated boundary for scheduled backend market-data and exchange disclosure ingestion.
 * Must NEVER be used to access or mutate user-owned portfolio/research tables.
 */
export async function executeSystemIngestionOp<T>(
  jobKey: string,
  operation: (client: SupabaseClient<Database>) => Promise<T>,
): Promise<T> {
  if (!jobKey || !jobKey.trim()) {
    throw new Error('INVALID_SYSTEM_INGESTION_JOB');
  }

  const client = createServiceRoleClient();
  if (!client) {
    throw new Error('SUPABASE_SERVER_NOT_CONFIGURED');
  }

  return operation(client);
}
