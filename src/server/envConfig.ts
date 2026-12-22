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

export type DiagnosticCheckStatus = 'PASS' | 'FAIL' | 'MISSING';

export interface SafeConfigDiagnosticItem {
  name: string;
  group: 'Core' | 'Auth' | 'Supabase' | 'AI' | 'Market Data' | 'WhatsApp';
  required: boolean;
  status: DiagnosticCheckStatus;
  note: string;
}

export interface SafeConfigDiagnosticsResponse {
  overallStatus: 'PASS' | 'FAIL';
  summary: {
    passCount: number;
    failCount: number;
    missingCount: number;
    requiredBlockingCount: number;
  };
  envSourcesNote: string;
  items: SafeConfigDiagnosticItem[];
  checkedAt: string;
}

function checkOptionalHttpsUrl(
  name: string,
  group: SafeConfigDiagnosticItem['group'],
  raw: string | undefined,
  missingNote: string,
): SafeConfigDiagnosticItem {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return { name, group, required: false, status: 'MISSING', note: missingNote };
  }
  if (!isValidHttpsUrl(trimmed)) {
    return {
      name,
      group,
      required: false,
      status: 'FAIL',
      note: 'Must be a valid HTTPS URL.',
    };
  }
  return { name, group, required: false, status: 'PASS', note: 'Valid HTTPS URL configured.' };
}

function checkOptionalSecretPresence(
  name: string,
  group: SafeConfigDiagnosticItem['group'],
  raw: string | undefined,
  missingNote: string,
  passNote = 'Configured (value hidden).',
): SafeConfigDiagnosticItem {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return { name, group, required: false, status: 'MISSING', note: missingNote };
  }
  return { name, group, required: false, status: 'PASS', note: passNote };
}

function getSafeUrlOrigin(raw: string): string | null {
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

export function buildSafeConfigDiagnosticsResponse(): SafeConfigDiagnosticsResponse {
  const geminiStatus = getGeminiConfigStatus();
  const appUrlCheck = validateAppUrlConfig(process.env.APP_URL);
  const sessionSecretCheck = resolveSessionSecretConfig();
  const emailCheck = resolveSingleAuthorizedEmailConfig();

  const items: SafeConfigDiagnosticItem[] = [];

  // Core
  const nodeEnv = process.env.NODE_ENV?.trim() ?? '';
  items.push({
    name: 'NODE_ENV',
    group: 'Core',
    required: false,
    status: nodeEnv ? 'PASS' : 'MISSING',
    note: nodeEnv ? 'Runtime mode configured.' : 'Unset; defaults to development.',
  });

  const rawPort = process.env.PORT?.trim() ?? '';
  const portNum = rawPort ? Number(rawPort) : NaN;
  items.push({
    name: 'PORT',
    group: 'Core',
    required: false,
    status: !rawPort
      ? 'MISSING'
      : Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535
        ? 'PASS'
        : 'FAIL',
    note: !rawPort
      ? 'Unset; defaults to port 3000.'
      : Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535
        ? 'Valid server port configured.'
        : 'Must be an integer between 1 and 65535.',
  });

  items.push({
    name: 'APP_URL',
    group: 'Core',
    required: false,
    status: !appUrlCheck.configured ? 'MISSING' : appUrlCheck.valid ? 'PASS' : 'FAIL',
    note: !appUrlCheck.configured
      ? 'Not configured (recommended for production origin validation).'
      : appUrlCheck.valid
        ? 'Valid application origin URL configured.'
        : appUrlCheck.error || 'Invalid APP_URL.',
  });

  const investorEnv = process.env.INVESTOR360_ENV?.trim().toLowerCase() ?? '';
  const validInvestorEnvs = ['private', 'beta', 'production'];
  items.push({
    name: 'INVESTOR360_ENV',
    group: 'Core',
    required: false,
    status: !investorEnv
      ? 'MISSING'
      : validInvestorEnvs.includes(investorEnv)
        ? 'PASS'
        : 'FAIL',
    note: !investorEnv
      ? 'Unset; defaults to private environment.'
      : validInvestorEnvs.includes(investorEnv)
        ? 'Valid deployment environment flag configured.'
        : 'Must be private, beta, or production.',
  });

  // Auth
  const rawSessionSecret = process.env.SESSION_SECRET?.trim() ?? '';
  items.push({
    name: 'SESSION_SECRET',
    group: 'Auth',
    required: true,
    status: sessionSecretCheck.configured ? 'PASS' : !rawSessionSecret ? 'MISSING' : 'FAIL',
    note: sessionSecretCheck.configured
      ? 'Configured and meets minimum length requirement (value hidden).'
      : sessionSecretCheck.error || 'SESSION_SECRET is required.',
  });

  const rawAuthEmail = process.env.AUTHORIZED_INVESTOR_EMAIL?.trim() ?? '';
  const rawLegacyEmails = process.env.ALLOWED_INVESTOR_EMAILS?.trim() ?? '';
  items.push({
    name: 'AUTHORIZED_INVESTOR_EMAIL',
    group: 'Auth',
    required: true,
    status:
      rawAuthEmail && emailCheck.email
        ? 'PASS'
        : !rawAuthEmail && !rawLegacyEmails
          ? 'MISSING'
          : !rawAuthEmail && emailCheck.email
            ? 'MISSING'
            : 'FAIL',
    note:
      rawAuthEmail && emailCheck.email
        ? 'Single authorized investor email configured (value hidden).'
        : !rawAuthEmail && emailCheck.email
          ? 'Unset; falling back to legacy ALLOWED_INVESTOR_EMAILS.'
          : emailCheck.error || 'Set one authorized investor email address.',
  });

  if (rawLegacyEmails) {
    const legacyParts = rawLegacyEmails
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const legacyValid =
      legacyParts.length === 1 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(legacyParts[0]);
    items.push({
      name: 'ALLOWED_INVESTOR_EMAILS',
      group: 'Auth',
      required: false,
      status: legacyValid ? 'PASS' : 'FAIL',
      note: legacyValid
        ? 'Legacy single-email fallback is valid; prefer AUTHORIZED_INVESTOR_EMAIL.'
        : 'Legacy fallback must contain strictly one valid email address.',
    });
  } else {
    items.push({
      name: 'ALLOWED_INVESTOR_EMAILS',
      group: 'Auth',
      required: false,
      status: 'MISSING',
      note: 'Optional legacy fallback; prefer AUTHORIZED_INVESTOR_EMAIL.',
    });
  }

  // Supabase
  const serverUrl = process.env.SUPABASE_URL?.trim() ?? '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
  const clientUrl = process.env.VITE_SUPABASE_URL?.trim() ?? '';
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

  const serverUrlValid = isValidHttpsUrl(serverUrl);
  const serverUrlRef = serverUrlValid ? readSupabaseUrlRef(serverUrl) : null;
  const clientUrlValid = isValidHttpsUrl(clientUrl);
  const serviceClaims = serviceRoleKey ? readJwtClaims(serviceRoleKey) : { role: null, ref: null };
  const anonClaims = anonKey ? readJwtClaims(anonKey) : { role: null, ref: null };

  const projectRefMismatchService = Boolean(
    serverUrlRef && serviceClaims.ref && serverUrlRef !== serviceClaims.ref,
  );
  const projectRefMismatchAnon = Boolean(
    serverUrlRef && anonClaims.ref && serverUrlRef !== anonClaims.ref,
  );

  items.push({
    name: 'SUPABASE_URL',
    group: 'Supabase',
    required: true,
    status: !serverUrl
      ? 'MISSING'
      : !serverUrlValid || projectRefMismatchService
        ? 'FAIL'
        : 'PASS',
    note: !serverUrl
      ? 'Required HTTPS Supabase project URL is not set.'
      : !serverUrlValid
        ? 'Must be a valid HTTPS URL.'
        : projectRefMismatchService
          ? 'Project ref does not match SUPABASE_SERVICE_ROLE_KEY.'
          : 'Valid HTTPS URL configured (value hidden).',
  });

  const serviceKeyInvalidRole =
    serviceRoleKey.startsWith('sb_publishable_') || serviceClaims.role === 'anon';
  const serviceKeyMatchesAnon = Boolean(serviceRoleKey && anonKey && serviceRoleKey === anonKey);
  items.push({
    name: 'SUPABASE_SERVICE_ROLE_KEY',
    group: 'Supabase',
    required: true,
    status: !serviceRoleKey
      ? 'MISSING'
      : serviceKeyInvalidRole || serviceKeyMatchesAnon || projectRefMismatchService
        ? 'FAIL'
        : 'PASS',
    note: !serviceRoleKey
      ? 'Required server-side Supabase service role key is not set.'
      : serviceKeyInvalidRole
        ? 'Must be a service_role/secret key, not an anon or publishable key.'
        : serviceKeyMatchesAnon
          ? 'Must be distinct from VITE_SUPABASE_ANON_KEY.'
          : projectRefMismatchService
            ? 'JWT project ref does not match SUPABASE_URL.'
            : 'Service role key configured (value hidden).',
  });

  const clientOriginMismatch = Boolean(
    serverUrlValid &&
      clientUrlValid &&
      getSafeUrlOrigin(serverUrl) !== getSafeUrlOrigin(clientUrl),
  );
  items.push({
    name: 'VITE_SUPABASE_URL',
    group: 'Supabase',
    required: true,
    status: !clientUrl
      ? 'MISSING'
      : !clientUrlValid || clientOriginMismatch
        ? 'FAIL'
        : 'PASS',
    note: !clientUrl
      ? 'Required client-side HTTPS Supabase URL is not set.'
      : !clientUrlValid
        ? 'Must be a valid HTTPS URL.'
        : clientOriginMismatch
          ? 'Origin does not match SUPABASE_URL.'
          : 'Valid HTTPS URL matches SUPABASE_URL (value hidden).',
  });

  const anonKeyInvalidRole =
    anonKey.startsWith('sb_secret_') || anonClaims.role === 'service_role';
  items.push({
    name: 'VITE_SUPABASE_ANON_KEY',
    group: 'Supabase',
    required: true,
    status: !anonKey
      ? 'MISSING'
      : anonKeyInvalidRole || serviceKeyMatchesAnon || projectRefMismatchAnon
        ? 'FAIL'
        : 'PASS',
    note: !anonKey
      ? 'Required client-side Supabase anon/publishable key is not set.'
      : anonKeyInvalidRole
        ? 'Must not contain a secret/service_role key.'
        : serviceKeyMatchesAnon
          ? 'Must be distinct from SUPABASE_SERVICE_ROLE_KEY.'
          : projectRefMismatchAnon
            ? 'JWT project ref does not match SUPABASE_URL.'
            : 'Anon key configured (value hidden).',
  });

  // AI
  const rawGemini = process.env.GEMINI_API_KEY?.trim() ?? '';
  items.push({
    name: 'GEMINI_API_KEY',
    group: 'AI',
    required: false,
    status: geminiStatus.configured ? 'PASS' : !rawGemini ? 'MISSING' : 'FAIL',
    note: geminiStatus.configured
      ? 'Server-side AI proxy key configured (value hidden).'
      : !rawGemini
        ? 'Optional; AI research explanation features remain disabled until set.'
        : geminiStatus.misconfiguredReason || 'GEMINI_API_KEY failed validation.',
  });

  // Market Data
  items.push(
    checkOptionalHttpsUrl(
      'NSE_BSE_FEED_URL',
      'Market Data',
      process.env.NSE_BSE_FEED_URL,
      'Optional unified NSE/BSE market feed endpoint.',
    ),
    checkOptionalHttpsUrl(
      'NSE_QUOTE_FEED_URL',
      'Market Data',
      process.env.NSE_QUOTE_FEED_URL,
      'Optional NSE quote feed endpoint.',
    ),
    checkOptionalHttpsUrl(
      'BSE_QUOTE_FEED_URL',
      'Market Data',
      process.env.BSE_QUOTE_FEED_URL,
      'Optional BSE quote feed endpoint.',
    ),
    checkOptionalSecretPresence(
      'NSE_DATA_API_KEY',
      'Market Data',
      process.env.NSE_DATA_API_KEY,
      'Optional licensed NSE data provider API key.',
    ),
    checkOptionalSecretPresence(
      'BSE_DATA_API_KEY',
      'Market Data',
      process.env.BSE_DATA_API_KEY,
      'Optional licensed BSE data provider API key.',
    ),
    checkOptionalHttpsUrl(
      'FUNDAMENTALS_PROVIDER_URL',
      'Market Data',
      process.env.FUNDAMENTALS_PROVIDER_URL,
      'Optional corporate fundamentals provider endpoint.',
    ),
    checkOptionalSecretPresence(
      'FUNDAMENTALS_PROVIDER_API_KEY',
      'Market Data',
      process.env.FUNDAMENTALS_PROVIDER_API_KEY,
      'Optional fundamentals provider API key.',
    ),
    checkOptionalSecretPresence(
      'TRUEDATA_API_KEY',
      'Market Data',
      process.env.TRUEDATA_API_KEY,
      'Optional TrueData market feed API key.',
    ),
  );

  const rawInterval = process.env.INGESTION_INTERVAL_MINUTES?.trim() ?? '';
  const intervalNum = rawInterval ? Number(rawInterval) : NaN;
  items.push({
    name: 'INGESTION_INTERVAL_MINUTES',
    group: 'Market Data',
    required: false,
    status: !rawInterval
      ? 'MISSING'
      : Number.isInteger(intervalNum) && intervalNum > 0
        ? 'PASS'
        : 'FAIL',
    note: !rawInterval
      ? 'Unset; uses default scheduler interval.'
      : Number.isInteger(intervalNum) && intervalNum > 0
        ? 'Valid scheduler interval configured.'
        : 'Must be a positive integer (minutes).',
  });

  // WhatsApp
  items.push(
    checkOptionalSecretPresence(
      'WHATSAPP_ACCESS_TOKEN',
      'WhatsApp',
      process.env.WHATSAPP_ACCESS_TOKEN,
      'Optional; required for live Meta WhatsApp Business Cloud API delivery.',
    ),
    checkOptionalSecretPresence(
      'WHATSAPP_PHONE_NUMBER_ID',
      'WhatsApp',
      process.env.WHATSAPP_PHONE_NUMBER_ID,
      'Optional; required for live Meta WhatsApp Business Cloud API delivery.',
    ),
    checkOptionalSecretPresence(
      'WHATSAPP_APP_SECRET',
      'WhatsApp',
      process.env.WHATSAPP_APP_SECRET,
      'Optional; required for Meta webhook HMAC signature verification.',
    ),
    checkOptionalSecretPresence(
      'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
      'WhatsApp',
      process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
      'Optional; required for Meta webhook verification challenge.',
    ),
  );

  const passCount = items.filter((item) => item.status === 'PASS').length;
  const failCount = items.filter((item) => item.status === 'FAIL').length;
  const missingCount = items.filter((item) => item.status === 'MISSING').length;
  const requiredBlockingCount = items.filter(
    (item) => item.required && item.status !== 'PASS',
  ).length;

  return {
    overallStatus: requiredBlockingCount === 0 ? 'PASS' : 'FAIL',
    summary: {
      passCount,
      failCount,
      missingCount,
      requiredBlockingCount,
    },
    envSourcesNote:
      'Existing process.env runtime secrets take precedence over local .env (loaded via dotenv). .env.example is never loaded automatically.',
    items,
    checkedAt: new Date().toISOString(),
  };
}

