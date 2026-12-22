import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';

let cachedClient: SupabaseClient<Database> | null = null;

export function isSupabaseClientConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
  return Boolean(url && anonKey);
}

/**
 * Returns a typed Supabase browser client when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
 * are configured in the environment. Session persistence in localStorage is disabled so tokens
 * stay strictly in memory. Returns null when unconfigured—never falls back to mock data.
 */
export function getSupabaseBrowserClient(): SupabaseClient<Database> | null {
  if (!isSupabaseClientConfigured()) {
    return null;
  }

  if (!cachedClient) {
    cachedClient = createClient<Database>(
      import.meta.env.VITE_SUPABASE_URL.trim(),
      import.meta.env.VITE_SUPABASE_ANON_KEY.trim(),
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );
  }

  return cachedClient;
}
