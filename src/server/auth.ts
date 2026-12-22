import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database.ts';
import {
  resolveSessionSecretConfig,
  resolveSingleAuthorizedEmailConfig,
  validateAppUrlConfig,
  validateSupabaseEnvKeys,
} from './envConfig.ts';
import {
  createServiceRoleClient,
  isSupabaseAdminConfigured,
  type AuthenticatedPrincipal,
} from './supabaseAdmin.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedPrincipal;
}

export interface AuthEnvCheckItem {
  name: string;
  configured: boolean;
  required: boolean;
  note: string | null;
}

export interface PrivateAuthStatus {
  authMode: 'supabase' | 'unconfigured';
  supabaseAuthEnabled: boolean;
  sessionSecretConfigured: boolean;
  setupRequired: boolean;
  singleUserLocked: boolean;
  authorizedEmailHint: string | null;
  misconfiguredError: string | null;
  publicRegistrationEnabled: false;
  missingRequiredEnvVars: string[];
  configDiagnostics: AuthEnvCheckItem[];
}

export interface SealedSessionPayload {
  sub: string;
  email: string;
  jti: string;
  sbAccessToken: string;
  provider: 'supabase';
  iat: number;
  exp: number;
}

interface SupabaseOwnerState {
  ownerUserId: string | null;
  ownerEmail: string | null;
  ownerCount: number;
  singleUserLocked: boolean;
  misconfiguredError: string | null;
  errorCode?: 'OWNER_STATE_UNAVAILABLE' | 'AUTH_MISCONFIGURED';
}

export const SESSION_COOKIE_NAME = 'investor360_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

// In-memory fast blocklist backed by persistent Supabase admin.signOut revocation
const revokedTokenIds = new Set<string>();
const revokedTokenDigests = new Set<string>();
let ownerSetupInFlight = false;

type AuthSupabaseClientFactory = () => SupabaseClient<Database> | null;
let authSupabaseClientFactory: AuthSupabaseClientFactory = createServiceRoleClient;

export function setAuthSupabaseClientFactoryForTesting(
  factory: AuthSupabaseClientFactory | null,
): void {
  authSupabaseClientFactory = factory ?? createServiceRoleClient;
}

function getAuthSupabaseClient(): SupabaseClient<Database> | null {
  if (authSupabaseClientFactory !== createServiceRoleClient) {
    return authSupabaseClientFactory();
  }
  if (!isSupabaseAdminConfigured()) {
    return null;
  }
  return createServiceRoleClient();
}

function isSupabaseClientReady(client: SupabaseClient<Database> | null): client is SupabaseClient<Database> {
  if (!client) return false;
  if (authSupabaseClientFactory !== createServiceRoleClient) {
    return true;
  }
  return isSupabaseAdminConfigured();
}

function deriveEncryptionKey(secret: string): Buffer {
  return crypto
    .createHash('sha256')
    .update(`investor360-session-v1:${secret}`, 'utf8')
    .digest();
}

function getRequiredSessionSecret(): string {
  const cfg = resolveSessionSecretConfig();
  if (!cfg.configured || !cfg.secret) {
    throw new Error('SESSION_SECRET_REQUIRED');
  }
  return cfg.secret;
}

export function maskEmailAddress(email: string | null | undefined): string | null {
  const trimmed = email?.trim().toLowerCase();
  if (!trimmed || !trimmed.includes('@')) {
    return null;
  }
  const [local, domain] = trimmed.split('@');
  if (!local || !domain) return null;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function sealSessionToken(input: {
  sub: string;
  email: string;
  sbAccessToken: string;
  ttlSeconds?: number;
}): string {
  const secret = getRequiredSessionSecret();
  const key = deriveEncryptionKey(secret);
  const nowSeconds = Math.floor(Date.now() / 1000);
  const ttl = input.ttlSeconds ?? SESSION_TTL_SECONDS;
  const payload: SealedSessionPayload = {
    sub: input.sub,
    email: input.email,
    jti: crypto.randomUUID(),
    sbAccessToken: input.sbAccessToken,
    provider: 'supabase',
    iat: nowSeconds,
    exp: nowSeconds + ttl,
  };

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function unsealSessionToken(
  token: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): SealedSessionPayload | null {
  const cfg = resolveSessionSecretConfig();
  if (!cfg.configured || !cfg.secret) {
    return null;
  }

  if (revokedTokenDigests.has(hashToken(token))) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    return null;
  }

  const [, ivB64, tagB64, dataB64] = parts;
  if (!ivB64 || !tagB64 || !dataB64) {
    return null;
  }

  try {
    const key = deriveEncryptionKey(cfg.secret);
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ciphertext = Buffer.from(dataB64, 'base64url');
    if (iv.length !== 12 || tag.length !== 16) {
      return null;
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      'utf8',
    );
    const parsed = JSON.parse(plaintext) as SealedSessionPayload;

    if (
      !parsed ||
      parsed.provider !== 'supabase' ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.sbAccessToken !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= nowSeconds ||
      revokedTokenIds.has(parsed.jti)
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function shouldUseSecureCookie(req?: Request): boolean {
  if (process.env.NODE_ENV === 'production') {
    return true;
  }
  if (req?.secure || req?.headers['x-forwarded-proto'] === 'https') {
    return true;
  }
  const appUrl = validateAppUrlConfig(process.env.APP_URL);
  return Boolean(appUrl.valid && appUrl.normalizedUrl?.startsWith('https://'));
}

export function buildSessionCookieHeader(token: string, req?: Request): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (shouldUseSecureCookie(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(req?: Request): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (shouldUseSecureCookie(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function extractSessionTokenFromRequest(req: Request): {
  token: string | null;
  viaCookie: boolean;
} {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) {
      return { token: bearer, viaCookie: false };
    }
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME]?.trim();
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }

  return { token: null, viaCookie: false };
}

function isSameOriginMutationAllowed(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;
  const candidate = originHeader || refererHeader;
  if (!candidate) {
    return false;
  }

  try {
    const candidateOrigin = new URL(candidate).origin;
    const hostHeader = req.headers.host;
    const proto =
      req.secure || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    const hostOrigin = hostHeader ? `${proto}://${hostHeader}` : null;
    const appUrlCfg = validateAppUrlConfig(process.env.APP_URL);
    return (
      (hostOrigin !== null && candidateOrigin === hostOrigin) ||
      (appUrlCfg.valid && candidateOrigin === appUrlCfg.normalizedUrl)
    );
  } catch {
    return false;
  }
}

async function resolveSupabaseOwnerState(
  supabaseClient: SupabaseClient<Database>,
  configuredEmail: string,
): Promise<SupabaseOwnerState> {
  let lockRow: { owner_user_id: string; owner_email: string } | null = null;

  try {
    const lockRes = await supabaseClient
      .from('workspace_owner_lock')
      .select('owner_user_id, owner_email')
      .eq('id', true)
      .maybeSingle();

    if (lockRes.error) {
      return {
        ownerUserId: null,
        ownerEmail: null,
        ownerCount: 0,
        singleUserLocked: false,
        errorCode: 'OWNER_STATE_UNAVAILABLE',
        misconfiguredError:
          'Unable to verify workspace owner lock in Supabase. Ensure migration 0007 is applied and database connectivity is healthy.',
      };
    }
    if (lockRes.data) {
      lockRow = lockRes.data;
    }
  } catch {
    return {
      ownerUserId: null,
      ownerEmail: null,
      ownerCount: 0,
      singleUserLocked: false,
      errorCode: 'OWNER_STATE_UNAVAILABLE',
      misconfiguredError:
        'Unable to verify workspace owner lock in Supabase. Database query failed.',
    };
  }

  let usersRes: Awaited<ReturnType<typeof supabaseClient.auth.admin.listUsers>>;
  try {
    usersRes = await supabaseClient.auth.admin.listUsers({ page: 1, perPage: 3 });
  } catch {
    return {
      ownerUserId: lockRow?.owner_user_id ?? null,
      ownerEmail: lockRow?.owner_email?.toLowerCase() ?? configuredEmail,
      ownerCount: lockRow ? 1 : 0,
      singleUserLocked: Boolean(lockRow),
      errorCode: 'OWNER_STATE_UNAVAILABLE',
      misconfiguredError: 'Supabase Auth admin verification failed.',
    };
  }

  if (usersRes.error) {
    return {
      ownerUserId: lockRow?.owner_user_id ?? null,
      ownerEmail: lockRow?.owner_email?.toLowerCase() ?? configuredEmail,
      ownerCount: lockRow ? 1 : 0,
      singleUserLocked: Boolean(lockRow),
      errorCode: 'OWNER_STATE_UNAVAILABLE',
      misconfiguredError: `Supabase Auth admin verification failed: ${usersRes.error.message}`,
    };
  }

  const users = usersRes.data?.users ?? [];

  if (users.length > 1) {
    return {
      ownerUserId: null,
      ownerEmail: null,
      ownerCount: users.length,
      singleUserLocked: false,
      errorCode: 'AUTH_MISCONFIGURED',
      misconfiguredError:
        'Multiple Supabase Auth users exist in this project. INVESTOR360 permits strictly one authorized investor account.',
    };
  }

  if (lockRow) {
    const lockedEmail = lockRow.owner_email.trim().toLowerCase();
    if (configuredEmail !== lockedEmail) {
      return {
        ownerUserId: lockRow.owner_user_id,
        ownerEmail: lockedEmail,
        ownerCount: 1,
        singleUserLocked: true,
        errorCode: 'AUTH_MISCONFIGURED',
        misconfiguredError:
          'AUTHORIZED_INVESTOR_EMAIL does not match the locked workspace owner in Supabase.',
      };
    }

    if (users.length === 0) {
      return {
        ownerUserId: lockRow.owner_user_id,
        ownerEmail: lockedEmail,
        ownerCount: 0,
        singleUserLocked: true,
        errorCode: 'AUTH_MISCONFIGURED',
        misconfiguredError:
          'Workspace owner lock exists in Supabase, but the locked Auth user record was not found.',
      };
    }

    const soleUser = users[0];
    const soleEmail = soleUser.email?.trim().toLowerCase() ?? null;
    if (soleUser.id !== lockRow.owner_user_id || soleEmail !== lockedEmail) {
      return {
        ownerUserId: lockRow.owner_user_id,
        ownerEmail: lockedEmail,
        ownerCount: 1,
        singleUserLocked: true,
        errorCode: 'AUTH_MISCONFIGURED',
        misconfiguredError:
          'Existing Supabase Auth user does not match the locked workspace owner record.',
      };
    }

    return {
      ownerUserId: lockRow.owner_user_id,
      ownerEmail: lockedEmail,
      ownerCount: 1,
      singleUserLocked: true,
      misconfiguredError: null,
    };
  }

  if (users.length === 1) {
    const soleUser = users[0];
    const soleEmail = soleUser.email?.trim().toLowerCase() ?? null;
    if (soleEmail !== configuredEmail) {
      return {
        ownerUserId: soleUser.id,
        ownerEmail: soleEmail,
        ownerCount: 1,
        singleUserLocked: true,
        errorCode: 'AUTH_MISCONFIGURED',
        misconfiguredError:
          'Existing Supabase Auth user does not match AUTHORIZED_INVESTOR_EMAIL.',
      };
    }

    try {
      const adoptRes = await supabaseClient.from('workspace_owner_lock').insert({
        id: true,
        owner_user_id: soleUser.id,
        owner_email: soleEmail,
      });

      if (adoptRes.error) {
        if (adoptRes.error.code === '23505') {
          const reread = await supabaseClient
            .from('workspace_owner_lock')
            .select('owner_user_id, owner_email')
            .eq('id', true)
            .maybeSingle();

          if (reread.error || !reread.data) {
            return {
              ownerUserId: null,
              ownerEmail: null,
              ownerCount: 1,
              singleUserLocked: true,
              errorCode: 'OWNER_STATE_UNAVAILABLE',
              misconfiguredError:
                'Unable to confirm concurrent workspace owner lock in Supabase.',
            };
          }

          const rereadEmail = reread.data.owner_email.trim().toLowerCase();
          if (reread.data.owner_user_id !== soleUser.id || rereadEmail !== soleEmail) {
            return {
              ownerUserId: reread.data.owner_user_id,
              ownerEmail: rereadEmail,
              ownerCount: 1,
              singleUserLocked: true,
              errorCode: 'AUTH_MISCONFIGURED',
              misconfiguredError:
                'Existing Supabase Auth user does not match the concurrent workspace owner lock.',
            };
          }
        } else {
          return {
            ownerUserId: soleUser.id,
            ownerEmail: soleEmail,
            ownerCount: 1,
            singleUserLocked: false,
            errorCode: 'OWNER_STATE_UNAVAILABLE',
            misconfiguredError:
              'Unable to persist workspace owner lock for the existing Auth user.',
          };
        }
      }
    } catch {
      return {
        ownerUserId: soleUser.id,
        ownerEmail: soleEmail,
        ownerCount: 1,
        singleUserLocked: false,
        errorCode: 'OWNER_STATE_UNAVAILABLE',
        misconfiguredError:
          'Unable to persist workspace owner lock for the existing Auth user.',
      };
    }

    return {
      ownerUserId: soleUser.id,
      ownerEmail: soleEmail,
      ownerCount: 1,
      singleUserLocked: true,
      misconfiguredError: null,
    };
  }

  return {
    ownerUserId: null,
    ownerEmail: configuredEmail,
    ownerCount: 0,
    singleUserLocked: false,
    misconfiguredError: null,
  };
}

function buildAuthConfigDiagnostics(): {
  missingRequiredEnvVars: string[];
  configDiagnostics: AuthEnvCheckItem[];
} {
  const sessionSecretCheck = resolveSessionSecretConfig();
  const emailConfig = resolveSingleAuthorizedEmailConfig();
  const supabaseCheck = validateSupabaseEnvKeys();

  const supabaseUrlConfigured = Boolean(process.env.SUPABASE_URL?.trim()) && supabaseCheck.urlValid;
  const serviceKeyConfigured =
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) && !supabaseCheck.keyError;
  const viteSupabaseUrlConfigured = Boolean(process.env.VITE_SUPABASE_URL?.trim());
  const viteAnonKeyConfigured =
    Boolean(process.env.VITE_SUPABASE_ANON_KEY?.trim()) &&
    !process.env.VITE_SUPABASE_ANON_KEY?.trim().startsWith('sb_secret_');

  const configDiagnostics: AuthEnvCheckItem[] = [
    {
      name: 'SESSION_SECRET',
      configured: sessionSecretCheck.configured,
      required: true,
      note: sessionSecretCheck.configured
        ? 'Valid (>= 32 characters).'
        : sessionSecretCheck.error,
    },
    {
      name: 'AUTHORIZED_INVESTOR_EMAIL',
      configured: Boolean(emailConfig.email),
      required: true,
      note: emailConfig.email ? 'Valid single owner email configured.' : emailConfig.error,
    },
    {
      name: 'SUPABASE_URL',
      configured: supabaseUrlConfigured,
      required: true,
      note: supabaseUrlConfigured
        ? 'Valid HTTPS Supabase project URL.'
        : 'Set to your HTTPS Supabase project URL.',
    },
    {
      name: 'SUPABASE_SERVICE_ROLE_KEY',
      configured: serviceKeyConfigured,
      required: true,
      note: serviceKeyConfigured
        ? 'Server-side service-role key present.'
        : supabaseCheck.keyError || 'Set server-side Supabase service-role key (never a publishable key).',
    },
    {
      name: 'VITE_SUPABASE_URL',
      configured: viteSupabaseUrlConfigured,
      required: false,
      note: viteSupabaseUrlConfigured ? 'Client URL configured.' : 'Optional: used for client-side Supabase reference.',
    },
    {
      name: 'VITE_SUPABASE_ANON_KEY',
      configured: viteAnonKeyConfigured,
      required: false,
      note: viteAnonKeyConfigured
        ? 'Client anon/publishable key configured.'
        : 'Optional: set distinct publishable/anon key (never service-role).',
    },
  ];

  const missingRequiredEnvVars = configDiagnostics
    .filter((item) => item.required && !item.configured)
    .map((item) => item.name);

  return { missingRequiredEnvVars, configDiagnostics };
}

function getAuthPrerequisitesError(): string | null {
  const sessionSecretCheck = resolveSessionSecretConfig();
  if (!sessionSecretCheck.configured) {
    return sessionSecretCheck.error;
  }

  const emailConfig = resolveSingleAuthorizedEmailConfig();
  if (emailConfig.error || !emailConfig.email) {
    return emailConfig.error ?? 'AUTHORIZED_INVESTOR_EMAIL is required.';
  }

  const supabaseCheck = validateSupabaseEnvKeys();
  if (supabaseCheck.keyError) {
    return supabaseCheck.keyError;
  }
  if (!supabaseCheck.serverConfigured) {
    return 'Persistent private authentication requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SESSION_SECRET, and AUTHORIZED_INVESTOR_EMAIL.';
  }

  return null;
}

export async function getPrivateAuthStatus(): Promise<PrivateAuthStatus> {
  const sessionSecretCheck = resolveSessionSecretConfig();
  const emailConfig = resolveSingleAuthorizedEmailConfig();
  const { missingRequiredEnvVars, configDiagnostics } = buildAuthConfigDiagnostics();
  const prereqError = getAuthPrerequisitesError();

  if (prereqError) {
    return {
      authMode: 'unconfigured',
      supabaseAuthEnabled: false,
      sessionSecretConfigured: sessionSecretCheck.configured,
      setupRequired: false,
      singleUserLocked: false,
      authorizedEmailHint: maskEmailAddress(emailConfig.email),
      misconfiguredError: prereqError,
      publicRegistrationEnabled: false,
      missingRequiredEnvVars,
      configDiagnostics,
    };
  }

  const supabaseClient = getAuthSupabaseClient();
  if (!isSupabaseClientReady(supabaseClient) || !emailConfig.email) {
    return {
      authMode: 'unconfigured',
      supabaseAuthEnabled: false,
      sessionSecretConfigured: sessionSecretCheck.configured,
      setupRequired: false,
      singleUserLocked: false,
      authorizedEmailHint: maskEmailAddress(emailConfig.email),
      misconfiguredError:
        'Persistent Supabase authentication is not configured on the server.',
      publicRegistrationEnabled: false,
      missingRequiredEnvVars,
      configDiagnostics,
    };
  }

  const ownerState = await resolveSupabaseOwnerState(supabaseClient, emailConfig.email);
  return {
    authMode: ownerState.misconfiguredError ? 'unconfigured' : 'supabase',
    supabaseAuthEnabled: !ownerState.misconfiguredError,
    sessionSecretConfigured: true,
    setupRequired: ownerState.ownerCount === 0 && !ownerState.misconfiguredError,
    singleUserLocked: ownerState.singleUserLocked,
    authorizedEmailHint: maskEmailAddress(ownerState.ownerEmail ?? emailConfig.email),
    misconfiguredError: ownerState.misconfiguredError,
    publicRegistrationEnabled: false,
    missingRequiredEnvVars,
    configDiagnostics,
  };
}

function isDuplicateEmailCreateUserError(error: {
  message?: string;
  code?: string;
  status?: number;
}): boolean {
  if (error.code === 'email_exists' || error.status === 422) {
    return true;
  }
  return /already been registered|already exists|duplicate/i.test(error.message ?? '');
}

async function rollbackProvisionedOwner(
  supabaseClient: SupabaseClient<Database>,
  userId: string,
  removeLockRow: boolean,
): Promise<{ userRolledBack: boolean; lockRolledBack: boolean }> {
  let lockRolledBack = !removeLockRow;
  if (removeLockRow) {
    try {
      const delLock = await supabaseClient
        .from('workspace_owner_lock')
        .delete()
        .eq('id', true)
        .eq('owner_user_id', userId);
      lockRolledBack = !delLock.error;
    } catch {
      lockRolledBack = false;
    }
  }

  let userRolledBack = false;
  try {
    const delUser = await supabaseClient.auth.admin.deleteUser(userId);
    userRolledBack = !delUser.error;
  } catch {
    userRolledBack = false;
  }

  return { userRolledBack, lockRolledBack };
}

export async function provisionSingleSupabaseOwner(input: {
  email: string;
  password: string;
}): Promise<{ token: string; user: AuthenticatedPrincipal }> {
  const sessionSecretCheck = resolveSessionSecretConfig();
  if (!sessionSecretCheck.configured) {
    throw new Error('SESSION_SECRET_REQUIRED');
  }

  const emailConfig = resolveSingleAuthorizedEmailConfig();
  if (emailConfig.error || !emailConfig.email) {
    throw new Error('AUTH_MISCONFIGURED');
  }

  const supabaseCheck = validateSupabaseEnvKeys();
  const supabaseClient = getAuthSupabaseClient();
  if (supabaseCheck.keyError) {
    throw new Error('AUTH_MISCONFIGURED');
  }
  if (!isSupabaseClientReady(supabaseClient)) {
    throw new Error('AUTH_NOT_CONFIGURED');
  }

  const normalizedEmail = input.email?.trim().toLowerCase() ?? '';
  const password = input.password?.trim() ?? '';

  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('INVALID_EMAIL');
  }
  if (password.length < 8 || password.length > 128) {
    throw new Error('INVALID_PASSWORD_LENGTH');
  }
  if (normalizedEmail !== emailConfig.email) {
    throw new Error('ACCESS_DENIED');
  }

  if (ownerSetupInFlight) {
    throw new Error('SETUP_IN_PROGRESS');
  }
  ownerSetupInFlight = true;

  try {
    const ownerState = await resolveSupabaseOwnerState(supabaseClient, emailConfig.email);
    if (ownerState.errorCode === 'OWNER_STATE_UNAVAILABLE') {
      throw new Error('OWNER_STATE_UNAVAILABLE');
    }
    if (ownerState.misconfiguredError) {
      throw new Error('AUTH_MISCONFIGURED');
    }
    if (ownerState.ownerCount > 0 || ownerState.singleUserLocked) {
      throw new Error('SETUP_ALREADY_LOCKED');
    }

    const created = await supabaseClient.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      app_metadata: { role: 'workspace_owner' },
    });

    if (created.error || !created.data.user) {
      if (created.error && isDuplicateEmailCreateUserError(created.error)) {
        throw new Error('SETUP_ALREADY_LOCKED');
      }
      throw new Error(created.error?.message || 'UNABLE_TO_CREATE_OWNER');
    }

    const userId = created.data.user.id;
    let lockInsertError: { code?: string; message?: string } | null = null;
    try {
      const lockInsert = await supabaseClient.from('workspace_owner_lock').insert({
        id: true,
        owner_user_id: userId,
        owner_email: normalizedEmail,
      });
      if (lockInsert.error) {
        lockInsertError = lockInsert.error;
      }
    } catch (err) {
      lockInsertError = {
        message: err instanceof Error ? err.message : 'OWNER_LOCK_WRITE_THREW',
      };
    }

    if (lockInsertError) {
      const rollback = await rollbackProvisionedOwner(supabaseClient, userId, false);
      if (!rollback.userRolledBack) {
        throw new Error('OWNER_LOCK_ROLLBACK_FAILED');
      }
      if (lockInsertError.code === '23505') {
        throw new Error('SETUP_ALREADY_LOCKED');
      }
      throw new Error('OWNER_LOCK_FAILED');
    }

    try {
      const signIn = await supabaseClient.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (signIn.error || !signIn.data.session || !signIn.data.user) {
        const rollback = await rollbackProvisionedOwner(supabaseClient, userId, true);
        throw new Error(
          rollback.userRolledBack && rollback.lockRolledBack
            ? 'OWNER_CREATED_SIGNIN_FAILED'
            : 'OWNER_LOCK_ROLLBACK_FAILED',
        );
      }

      const signedEmail = signIn.data.user.email?.trim().toLowerCase() ?? null;
      if (signIn.data.user.id !== userId || signedEmail !== normalizedEmail) {
        const rollback = await rollbackProvisionedOwner(supabaseClient, userId, true);
        throw new Error(
          rollback.userRolledBack && rollback.lockRolledBack
            ? 'OWNER_CREATED_SIGNIN_FAILED'
            : 'OWNER_LOCK_ROLLBACK_FAILED',
        );
      }

      const sealedToken = sealSessionToken({
        sub: signIn.data.user.id,
        email: signIn.data.user.email ?? normalizedEmail,
        sbAccessToken: signIn.data.session.access_token,
      });

      return {
        token: sealedToken,
        user: {
          id: signIn.data.user.id,
          email: signIn.data.user.email ?? normalizedEmail,
          provider: 'supabase',
        },
      };
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message === 'OWNER_CREATED_SIGNIN_FAILED' ||
          err.message === 'OWNER_LOCK_ROLLBACK_FAILED')
      ) {
        throw err;
      }
      const rollback = await rollbackProvisionedOwner(supabaseClient, userId, true);
      throw new Error(
        rollback.userRolledBack && rollback.lockRolledBack
          ? 'OWNER_CREATED_SIGNIN_FAILED'
          : 'OWNER_LOCK_ROLLBACK_FAILED',
      );
    }
  } finally {
    ownerSetupInFlight = false;
  }
}

export async function authenticatePrivateLogin(credentials: {
  email?: string;
  password: string;
}): Promise<{ token: string; user: AuthenticatedPrincipal }> {
  const sessionSecretCheck = resolveSessionSecretConfig();
  if (!sessionSecretCheck.configured) {
    throw new Error('SESSION_SECRET_REQUIRED');
  }

  const emailConfig = resolveSingleAuthorizedEmailConfig();
  if (emailConfig.error || !emailConfig.email) {
    throw new Error('AUTH_MISCONFIGURED');
  }

  const supabaseCheck = validateSupabaseEnvKeys();
  if (supabaseCheck.keyError) {
    throw new Error('AUTH_MISCONFIGURED');
  }

  const supabaseClient = getAuthSupabaseClient();
  if (!isSupabaseClientReady(supabaseClient)) {
    throw new Error('AUTH_NOT_CONFIGURED');
  }

  const email = credentials.email?.trim().toLowerCase() ?? '';
  const password = credentials.password?.trim() ?? '';
  if (!email || !password) {
    throw new Error('MISSING_CREDENTIALS');
  }

  const ownerState = await resolveSupabaseOwnerState(supabaseClient, emailConfig.email);
  if (ownerState.errorCode === 'OWNER_STATE_UNAVAILABLE') {
    throw new Error('OWNER_STATE_UNAVAILABLE');
  }
  if (ownerState.misconfiguredError) {
    throw new Error('AUTH_MISCONFIGURED');
  }
  if (ownerState.ownerCount === 0) {
    throw new Error('SETUP_REQUIRED');
  }
  if (email !== emailConfig.email || (ownerState.ownerEmail && email !== ownerState.ownerEmail)) {
    throw new Error('ACCESS_DENIED');
  }

  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.session || !data.user) {
    throw new Error('INVALID_CREDENTIALS');
  }

  const signedEmail = data.user.email?.trim().toLowerCase() ?? null;
  if (
    (ownerState.ownerUserId && data.user.id !== ownerState.ownerUserId) ||
    (ownerState.ownerEmail && signedEmail !== ownerState.ownerEmail) ||
    signedEmail !== emailConfig.email
  ) {
    throw new Error('ACCESS_DENIED');
  }

  const sealedToken = sealSessionToken({
    sub: data.user.id,
    email: data.user.email ?? email,
    sbAccessToken: data.session.access_token,
  });

  return {
    token: sealedToken,
    user: {
      id: data.user.id,
      email: data.user.email ?? null,
      provider: 'supabase',
    },
  };
}

export async function verifySessionToken(
  token: string | null | undefined,
): Promise<AuthenticatedPrincipal | null> {
  if (!token || !token.trim()) {
    return null;
  }

  const sessionSecretCheck = resolveSessionSecretConfig();
  const emailConfig = resolveSingleAuthorizedEmailConfig();
  const supabaseCheck = validateSupabaseEnvKeys();
  if (
    !sessionSecretCheck.configured ||
    emailConfig.error ||
    !emailConfig.email ||
    supabaseCheck.keyError
  ) {
    return null;
  }

  const unsealed = unsealSessionToken(token.trim());
  if (!unsealed) {
    return null;
  }

  const supabaseClient = getAuthSupabaseClient();
  if (!isSupabaseClientReady(supabaseClient)) {
    return null;
  }

  try {
    const [{ data, error }, ownerState] = await Promise.all([
      supabaseClient.auth.getUser(unsealed.sbAccessToken),
      resolveSupabaseOwnerState(supabaseClient, emailConfig.email),
    ]);

    if (error || !data.user || ownerState.misconfiguredError || ownerState.ownerCount !== 1) {
      return null;
    }

    const tokenEmail = data.user.email?.trim().toLowerCase() ?? null;
    const unsealedEmail = unsealed.email.trim().toLowerCase();
    if (
      data.user.id !== unsealed.sub ||
      tokenEmail !== unsealedEmail ||
      (ownerState.ownerUserId && data.user.id !== ownerState.ownerUserId) ||
      (ownerState.ownerEmail && tokenEmail !== ownerState.ownerEmail) ||
      tokenEmail !== emailConfig.email
    ) {
      return null;
    }

    return {
      id: data.user.id,
      email: data.user.email ?? null,
      provider: 'supabase',
    };
  } catch {
    return null;
  }
}

export async function verifyBearerHeader(
  authorizationHeader: string | undefined,
): Promise<AuthenticatedPrincipal | null> {
  if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authorizationHeader.slice('Bearer '.length).trim();
  return verifySessionToken(token);
}

export function revokeSessionToken(token: string | null | undefined): void {
  if (!token || !token.trim()) {
    return;
  }
  const trimmed = token.trim();
  revokedTokenDigests.add(hashToken(trimmed));
  if (revokedTokenDigests.size > 500) {
    const oldest = revokedTokenDigests.values().next().value;
    if (oldest) revokedTokenDigests.delete(oldest);
  }

  const unsealed = unsealSessionToken(trimmed);
  if (unsealed) {
    revokedTokenIds.add(unsealed.jti);
    if (revokedTokenIds.size > 500) {
      const oldest = revokedTokenIds.values().next().value;
      if (oldest) revokedTokenIds.delete(oldest);
    }

    const supabaseClient = getAuthSupabaseClient();
    if (isSupabaseClientReady(supabaseClient)) {
      void supabaseClient.auth.admin.signOut(unsealed.sbAccessToken).catch(() => undefined);
    }
  }
}

export function revokeBearerHeader(authorizationHeader: string | undefined): void {
  if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
    return;
  }
  revokeSessionToken(authorizationHeader.slice('Bearer '.length).trim());
}

export function revokeSessionRequest(req: Request): void {
  const { token } = extractSessionTokenFromRequest(req);
  if (token) {
    revokeSessionToken(token);
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME]?.trim();
  if (cookieToken && cookieToken !== token) {
    revokeSessionToken(cookieToken);
  }
}

export async function requirePrivateAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const { token, viaCookie } = extractSessionTokenFromRequest(req);
  if (!token) {
    res.status(401).json({
      error: 'Authentication required for private workspace access.',
      code: 'UNAUTHORIZED',
    });
    return;
  }

  if (viaCookie && !isSameOriginMutationAllowed(req)) {
    res.status(403).json({
      error: 'Cross-origin cookie mutation rejected.',
      code: 'CSRF_ORIGIN_MISMATCH',
    });
    return;
  }

  const principal = await verifySessionToken(token);
  if (!principal) {
    res.status(401).json({
      error: 'Authentication required for private workspace access.',
      code: 'UNAUTHORIZED',
    });
    return;
  }
  req.authUser = principal;
  next();
}

export function resetAuthStateForTesting(): void {
  revokedTokenIds.clear();
  revokedTokenDigests.clear();
  ownerSetupInFlight = false;
  authSupabaseClientFactory = createServiceRoleClient;
}
