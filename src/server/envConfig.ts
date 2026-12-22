import { getGeminiConfigStatus } from './geminiClient.ts';
import { isSupabaseAdminConfigured } from './supabaseAdmin.ts';
import { getWhatsAppPlatformConfigStatus } from '../utils/whatsappEngine.ts';

export interface SafeEnvironmentDiagnostics {
  geminiServerProxy: boolean;
  geminiMisconfiguredReason: string | null;
  supabaseServer: boolean;
  supabaseClient: boolean;
  supabaseUrlValid: boolean;
  supabaseKeyError: string | null;
  appUrlConfigured: boolean;
  appUrlValid: boolean;
  appUrlError: string | null;
  sessionSecretConfigured: boolean;
  sessionSecretError: string | null;
  authorizedInvestorConfigured: boolean;
  authorizedInvestorEmailError: string | null;
  nseBseFeedConfigured: boolean;
  whatsappConfigured: boolean;
  whatsappMissingVars: string[];
}

const MIN_SESSION_SECRET_LENGTH = 32;

export function isValidHttpsUrl(raw: string | undefined): boolean {
  const trimmed = raw?.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateAppUrlConfig(raw: string | undefined): {
  configured: boolean;
  valid: boolean;
  normalizedUrl: string | null;
  error: string | null;
} {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return {
      configured: false,
      valid: false,
      normalizedUrl: null,
      error: 'APP_URL is not configured.',
    };
  }
  try {
    const parsed = new URL(trimmed);
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalHttp) {
      return {
        configured: true,
        valid: false,
        normalizedUrl: null,
        error: 'APP_URL must use HTTPS (except localhost/127.0.0.1 in development).',
      };
    }
    return {
      configured: true,
      valid: true,
      normalizedUrl: parsed.origin,
      error: null,
    };
  } catch {
    return {
      configured: true,
      valid: false,
      normalizedUrl: null,
      error: 'APP_URL is not a valid URL.',
    };
  }
}

export function resolveSessionSecretConfig(): {
  secret: string | null;
  configured: boolean;
  error: string | null;
} {
  const raw = process.env.SESSION_SECRET?.trim() ?? '';
  if (!raw) {
    return {
      secret: null,
      configured: false,
      error: 'SESSION_SECRET is required (minimum 32 characters). Ephemeral fallback secrets are disabled.',
    };
  }
  if (raw.length < MIN_SESSION_SECRET_LENGTH) {
    return {
      secret: null,
      configured: false,
      error: `SESSION_SECRET must be at least ${MIN_SESSION_SECRET_LENGTH} characters.`,
    };
  }
  const lower = raw.toLowerCase();
  if (
    lower.includes('changeme') ||
    lower.includes('placeholder') ||
    lower.includes('your-session-secret') ||
    /^(.)\1+$/.test(raw)
  ) {
    return {
      secret: null,
      configured: false,
      error: 'SESSION_SECRET contains an insecure placeholder or repeated pattern.',
    };
  }
  return { secret: raw, configured: true, error: null };
}

/**
 * Resolves the single authorized investor email from AUTHORIZED_INVESTOR_EMAIL
 * (or a single entry in legacy ALLOWED_INVESTOR_EMAILS). Rejects missing or multi-user lists.
 */
export function resolveSingleAuthorizedEmailConfig(): {
  email: string | null;
  error: string | null;
} {
  const primary = process.env.AUTHORIZED_INVESTOR_EMAIL?.trim() ?? '';
  const legacy = process.env.ALLOWED_INVESTOR_EMAILS?.trim() ?? '';

  if (primary) {
    if (primary.includes(',')) {
      return {
        email: null,
        error: 'AUTHORIZED_INVESTOR_EMAIL must specify strictly one authorized investor email.',
      };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(primary)) {
      return {
        email: null,
        error: 'AUTHORIZED_INVESTOR_EMAIL is not a valid email address.',
      };
    }
    return { email: primary.toLowerCase(), error: null };
  }

  if (legacy) {
    const parts = legacy
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length > 1) {
      return {
        email: null,
        error:
          'Multiple emails detected in ALLOWED_INVESTOR_EMAILS. Only one authorized user is permitted.',
      };
    }
    if (parts.length === 1) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parts[0])) {
        return {
          email: null,
          error: 'ALLOWED_INVESTOR_EMAILS entry is not a valid email address.',
        };
      }
      return { email: parts[0], error: null };
    }
  }

  return {
    email: null,
    error: 'AUTHORIZED_INVESTOR_EMAIL is not configured. Specify one authorized investor email.',
  };
}

function readJwtClaims(token: string): { role: string | null; ref: string | null } {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return { role: null, ref: null };
  try {
    const decoded = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      role?: unknown;
      ref?: unknown;
    };
    return {
      role: typeof decoded.role === 'string' ? decoded.role : null,
      ref: typeof decoded.ref === 'string' ? decoded.ref : null,
    };
  } catch {
    return { role: null, ref: null };
  }
}

function readSupabaseUrlRef(rawUrl: string): string | null {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host.endsWith('.supabase.co') ? host.split('.')[0] || null : null;
  } catch {
    return null;
  }
}

export function validateSupabaseEnvKeys(): {
  serverConfigured: boolean;
  clientConfigured: boolean;
  urlValid: boolean;
  keyError: string | null;
} {
  const serverUrl = process.env.SUPABASE_URL?.trim() ?? '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
  const clientUrl = process.env.VITE_SUPABASE_URL?.trim() ?? '';
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

  const urlValid = isValidHttpsUrl(serverUrl);
  const urlRef = urlValid ? readSupabaseUrlRef(serverUrl) : null;
  const serviceClaims = serviceRoleKey ? readJwtClaims(serviceRoleKey) : { role: null, ref: null };
  const anonClaims = anonKey ? readJwtClaims(anonKey) : { role: null, ref: null };
  let keyError: string | null = null;

  if (serviceRoleKey.startsWith('sb_publishable_') || serviceClaims.role === 'anon') {
    keyError =
      'SUPABASE_SERVICE_ROLE_KEY must be a server-side service_role/secret key, not an anon or publishable key.';
  } else if (anonKey.startsWith('sb_secret_') || anonClaims.role === 'service_role') {
    keyError = 'VITE_SUPABASE_ANON_KEY must not contain a secret/service_role key.';
  } else if (serviceRoleKey && anonKey && serviceRoleKey === anonKey) {
    keyError = 'SUPABASE_SERVICE_ROLE_KEY and VITE_SUPABASE_ANON_KEY must be distinct keys.';
  } else if (urlRef && serviceClaims.ref && urlRef !== serviceClaims.ref) {
    keyError =
      'SUPABASE_SERVICE_ROLE_KEY belongs to a different Supabase project than SUPABASE_URL. Update SUPABASE_URL, VITE_SUPABASE_URL, and VITE_SUPABASE_ANON_KEY to match the same project.';
  }

  const serverConfigured = isSupabaseAdminConfigured() && !keyError;
  const clientConfigured = Boolean(
    isValidHttpsUrl(clientUrl) && anonKey && !anonKey.startsWith('sb_secret_'),
  );

  return {
    serverConfigured,
    clientConfigured,
    urlValid,
    keyError,
  };
}

export function getSafeEnvironmentDiagnostics(): SafeEnvironmentDiagnostics {
  const geminiStatus = getGeminiConfigStatus();
  const supabaseCheck = validateSupabaseEnvKeys();
  const appUrlCheck = validateAppUrlConfig(process.env.APP_URL);
  const sessionSecretCheck = resolveSessionSecretConfig();
  const emailCheck = resolveSingleAuthorizedEmailConfig();
  const nseBseFeedConfigured = Boolean(
    process.env.NSE_BSE_FEED_URL?.trim() ||
      process.env.NSE_QUOTE_FEED_URL?.trim() ||
      process.env.BSE_QUOTE_FEED_URL?.trim(),
  );

  const whatsappStatus = getWhatsAppPlatformConfigStatus();

  return {
    geminiServerProxy: geminiStatus.configured,
    geminiMisconfiguredReason: geminiStatus.misconfiguredReason,
    supabaseServer: supabaseCheck.serverConfigured,
    supabaseClient: supabaseCheck.clientConfigured,
    supabaseUrlValid: supabaseCheck.urlValid,
    supabaseKeyError: supabaseCheck.keyError,
    appUrlConfigured: appUrlCheck.configured,
    appUrlValid: appUrlCheck.valid,
    appUrlError: appUrlCheck.error,
    sessionSecretConfigured: sessionSecretCheck.configured,
    sessionSecretError: sessionSecretCheck.error,
    authorizedInvestorConfigured: Boolean(emailCheck.email),
    authorizedInvestorEmailError: emailCheck.error,
    nseBseFeedConfigured,
    whatsappConfigured: whatsappStatus.configured,
    whatsappMissingVars: whatsappStatus.missingEnvVars,
  };
}
