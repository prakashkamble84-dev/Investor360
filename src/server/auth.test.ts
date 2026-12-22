import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  authenticatePrivateLogin,
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  getPrivateAuthStatus,
  provisionSingleSupabaseOwner,
  resetAuthStateForTesting,
  revokeSessionToken,
  sealSessionToken,
  setAuthSupabaseClientFactoryForTesting,
  unsealSessionToken,
  verifySessionToken,
} from './auth';
import {
  getSafeEnvironmentDiagnostics,
  resolveSessionSecretConfig,
  resolveSingleAuthorizedEmailConfig,
  validateAppUrlConfig,
  validateSupabaseEnvKeys,
} from './envConfig';
import { getGeminiConfigStatus, isValidGeminiKeyFormat } from './geminiClient';
import { AuthRateLimiter, buildRateLimitKey } from './rateLimit';
import {
  assertSupabaseUserPrincipal,
  executeAuthorizedServiceRoleOp,
  executeSystemIngestionOp,
  type AuthenticatedPrincipal,
} from './supabaseAdmin';

function saveEnv() {
  return {
    SESSION_SECRET: process.env.SESSION_SECRET,
    APP_URL: process.env.APP_URL,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
    AUTHORIZED_INVESTOR_EMAIL: process.env.AUTHORIZED_INVESTOR_EMAIL,
    ALLOWED_INVESTOR_EMAILS: process.env.ALLOWED_INVESTOR_EMAILS,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };
}

function restoreEnv(saved: ReturnType<typeof saveEnv>) {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

test('persistent SESSION_SECRET is strictly required with zero random fallback', () => {
  const saved = saveEnv();
  try {
    delete process.env.SESSION_SECRET;
    assert.equal(resolveSessionSecretConfig().configured, false);
    assert.throws(
      () =>
        sealSessionToken({
          sub: '11111111-1111-4111-8111-111111111111',
          email: 'owner@investor360.in',
          sbAccessToken: 'sb-jwt-token',
        }),
      /SESSION_SECRET_REQUIRED/,
    );

    process.env.SESSION_SECRET = 'too-short-secret';
    assert.equal(resolveSessionSecretConfig().configured, false);

    process.env.SESSION_SECRET = 'changeme-placeholder-value-for-testing-only-12345';
    assert.equal(resolveSessionSecretConfig().configured, false);

    process.env.SESSION_SECRET = 'a'.repeat(40);
    assert.equal(resolveSessionSecretConfig().configured, false);

    process.env.SESSION_SECRET = '9f4a2c7e1b8d6a3f0e5c2d9a4b7e1f6c8d2a5b9e3f7c1a4d';
    assert.equal(resolveSessionSecretConfig().configured, true);
  } finally {
    restoreEnv(saved);
  }
});

test('AES-256-GCM sealed session tokens reject tampering, wrong secret, expiration, and revocation', () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  process.env.SESSION_SECRET = '9f4a2c7e1b8d6a3f0e5c2d9a4b7e1f6c8d2a5b9e3f7c1a4d';

  try {
    const sealed = sealSessionToken({
      sub: '11111111-1111-4111-8111-111111111111',
      email: 'sole.owner@investor360.in',
      sbAccessToken: 'supabase-jwt-sample',
      ttlSeconds: 600,
    });
    assert.ok(sealed.startsWith('v1.'));
    assert.equal(sealed.includes('supabase-jwt-sample'), false);

    const decoded = unsealSessionToken(sealed);
    assert.equal(decoded?.sub, '11111111-1111-4111-8111-111111111111');
    assert.equal(decoded?.sbAccessToken, 'supabase-jwt-sample');

    // Tampered token fails authentication tag verification
    assert.equal(unsealSessionToken(`${sealed}x`), null);

    // Expired token fails
    const futureSeconds = Math.floor(Date.now() / 1000) + 1000;
    assert.equal(unsealSessionToken(sealed, futureSeconds), null);

    // Different SESSION_SECRET cannot unseal
    process.env.SESSION_SECRET = '0000111122223333444455556666777788889999aaaabbbb';
    assert.equal(unsealSessionToken(sealed), null);

    // Restoring original secret allows revocation check
    process.env.SESSION_SECRET = '9f4a2c7e1b8d6a3f0e5c2d9a4b7e1f6c8d2a5b9e3f7c1a4d';
    revokeSessionToken(sealed);
    assert.equal(unsealSessionToken(sealed), null);
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('unconfigured auth fails closed and never allows in-memory passphrase setup or bypass', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  delete process.env.SESSION_SECRET;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.AUTHORIZED_INVESTOR_EMAIL;
  delete process.env.ALLOWED_INVESTOR_EMAILS;

  try {
    const status = await getPrivateAuthStatus();
    assert.equal(status.authMode, 'unconfigured');
    assert.equal(status.sessionSecretConfigured, false);
    assert.equal(status.setupRequired, false);
    assert.equal(status.publicRegistrationEnabled, false);
    assert.ok(status.misconfiguredError);

    await assert.rejects(
      () => provisionSingleSupabaseOwner({ email: 'owner@example.com', password: 'password123' }),
      /SESSION_SECRET_REQUIRED/,
    );

    await assert.rejects(
      () => authenticatePrivateLogin({ email: 'owner@example.com', password: 'any-passphrase' }),
      /SESSION_SECRET_REQUIRED/,
    );
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('login rate limiter blocks after 5 failed attempts, returns retryAfterSeconds, and resets on success', () => {
  const limiter = new AuthRateLimiter({
    maxAttempts: 5,
    windowMs: 60_000,
    blockDurationMs: 120_000,
  });
  const key = buildRateLimitKey('203.0.113.10', 'sole.owner@investor360.in');
  const start = 1_700_000_000_000;

  assert.equal(limiter.check(key, start).allowed, true);
  for (let i = 0; i < 4; i += 1) {
    const res = limiter.recordFailure(key, start + i * 1000);
    assert.equal(res.allowed, true);
  }

  // 5th failure triggers lockout
  const blocked = limiter.recordFailure(key, start + 5000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);
  assert.equal(limiter.check(key, start + 10_000).allowed, false);

  // Lockout expires after blockDurationMs
  assert.equal(limiter.check(key, start + 130_000).allowed, true);

  // Successful login resets counter
  limiter.recordFailure(key, start + 131_000);
  limiter.reset(key);
  assert.equal(limiter.check(key, start + 132_000).remaining, 5);
});

test('single authorized investor email requires strictly one valid email and rejects multi-user lists', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  delete process.env.AUTHORIZED_INVESTOR_EMAIL;
  process.env.ALLOWED_INVESTOR_EMAILS = 'user1@example.com,user2@example.com';
  process.env.SESSION_SECRET = '9f4a2c7e1b8d6a3f0e5c2d9a4b7e1f6c8d2a5b9e3f7c1a4d';

  try {
    const emailCfg = resolveSingleAuthorizedEmailConfig();
    assert.equal(emailCfg.email, null);
    assert.match(emailCfg.error ?? '', /Only one authorized user/);

    const status = await getPrivateAuthStatus();
    assert.equal(status.authMode, 'unconfigured');
    assert.match(status.misconfiguredError ?? '', /Only one authorized user/);

    delete process.env.ALLOWED_INVESTOR_EMAILS;
    assert.equal(resolveSingleAuthorizedEmailConfig().email, null);

    process.env.AUTHORIZED_INVESTOR_EMAIL = 'Investor@Domain.IN';
    assert.equal(resolveSingleAuthorizedEmailConfig().email, 'investor@domain.in');
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('environment diagnostics validate APP_URL, Gemini keys, and Supabase key separation without exposing secrets', () => {
  const saved = saveEnv();
  try {
    assert.equal(validateAppUrlConfig('https://investor360.example.com/app').valid, true);
    assert.equal(validateAppUrlConfig('http://localhost:3000').valid, true);
    assert.equal(validateAppUrlConfig('http://insecure.example.com').valid, false);

    assert.equal(isValidGeminiKeyFormat('sb_publishable_example_value_12345'), false);
    assert.equal(isValidGeminiKeyFormat('sb_secret_example_value_12345'), false);
    assert.equal(isValidGeminiKeyFormat('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def'), false);

    process.env.GEMINI_API_KEY = 'sb_publishable_wrong_placement';
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_publishable_should_not_be_service_key';
    process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
    process.env.VITE_SUPABASE_ANON_KEY = 'sb_secret_should_not_be_anon_key';
    process.env.APP_URL = 'http://not-localhost.example.com';

    const gemini = getGeminiConfigStatus();
    assert.equal(gemini.configured, false);
    assert.match(gemini.misconfiguredReason ?? '', /non-Gemini credential format/);

    const supa = validateSupabaseEnvKeys();
    assert.equal(supa.serverConfigured, false);
    assert.equal(supa.clientConfigured, false);
    assert.ok(supa.keyError);

    const diag = getSafeEnvironmentDiagnostics();
    assert.equal(diag.appUrlValid, false);
    assert.equal(diag.supabaseServer, false);
  } finally {
    restoreEnv(saved);
  }
});

test('service-role boundary rejects null, empty, non-UUID, and non-Supabase principals before DB access', async () => {
  await assert.rejects(
    () => executeAuthorizedServiceRoleOp(null, async () => 'should-not-run'),
    /UNAUTHORIZED_SERVICE_ROLE_ACCESS/,
  );

  await assert.rejects(
    () =>
      executeAuthorizedServiceRoleOp(
        { id: 'non-uuid-id', email: null, provider: 'supabase' },
        async () => 'should-not-run',
      ),
    /SUPABASE_USER_PRINCIPAL_REQUIRED/,
  );

  const legacyPrincipal = {
    id: 'workspace-owner',
    email: null,
    provider: 'workspace-passcode',
  } as unknown as AuthenticatedPrincipal;

  assert.throws(
    () => assertSupabaseUserPrincipal(legacyPrincipal),
    /SUPABASE_USER_PRINCIPAL_REQUIRED/,
  );

  await assert.rejects(
    () => executeAuthorizedServiceRoleOp(legacyPrincipal, async () => 'should-not-run'),
    /SUPABASE_USER_PRINCIPAL_REQUIRED/,
  );

  await assert.rejects(
    () => executeSystemIngestionOp('', async () => 'should-not-run'),
    /INVALID_SYSTEM_INGESTION_JOB/,
  );
});

test('session cookie headers enforce HttpOnly, SameSite=Lax, and Secure on HTTPS', () => {
  const savedAppUrl = process.env.APP_URL;
  process.env.APP_URL = 'https://investor360.example.com';
  try {
    const setCookie = buildSessionCookieHeader('v1.abc.def.ghi');
    assert.ok(setCookie.includes('HttpOnly'));
    assert.ok(setCookie.includes('SameSite=Lax'));
    assert.ok(setCookie.includes('Secure'));

    const clearCookie = buildClearSessionCookieHeader();
    assert.ok(clearCookie.includes('Max-Age=0'));
    assert.ok(clearCookie.includes('HttpOnly'));
  } finally {
    if (savedAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = savedAppUrl;
  }
});

test('.env.example contains zero hardcoded credentials and zero legacy passcode fallback', () => {
  const envExample = fs.readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf8');
  assert.equal(/sb_publishable_|sb_secret_|AIzaSy|\.supabase\.co/i.test(envExample), false);
  assert.equal(/INVESTOR360_ADMIN_PASSCODE/i.test(envExample), false);
  assert.ok(envExample.includes('SESSION_SECRET='));
  assert.ok(envExample.includes('AUTHORIZED_INVESTOR_EMAIL='));
  assert.ok(envExample.includes('APP_URL='));
});

interface FakeSupabaseUser {
  id: string;
  email: string;
}

interface FakeOwnerLockRow {
  owner_user_id: string;
  owner_email: string;
}

function configureValidAuthEnv(ownerEmail = 'owner@investor360.in') {
  process.env.SESSION_SECRET = '9f4a2c7e1b8d6a3f0e5c2d9a4b7e1f6c8d2a5b9e3f7c1a4d';
  process.env.AUTHORIZED_INVESTOR_EMAIL = ownerEmail;
  process.env.SUPABASE_URL = 'https://unit-test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_unit_test_service_key_only';
  process.env.VITE_SUPABASE_URL = 'https://unit-test.supabase.co';
  process.env.VITE_SUPABASE_ANON_KEY = 'sb_publishable_unit_test_anon_key_only';
}

function createFakeSupabaseClient(options: {
  lockRow?: FakeOwnerLockRow | null;
  lockSelectError?: { code?: string; message: string } | null;
  lockSelectThrows?: boolean;
  lockInsertError?: { code?: string; message: string } | null;
  lockInsertThrows?: boolean;
  lockDeleteError?: { code?: string; message: string } | null;
  users?: FakeSupabaseUser[];
  listUsersError?: { message: string } | null;
  createUserError?: { code?: string; status?: number; message: string } | null;
  createUserDelayMs?: number;
  createdUserId?: string;
  deleteUserError?: { message: string } | null;
  signInPassword?: string;
  signInError?: { message: string } | null;
  signInUserOverride?: FakeSupabaseUser | null;
  getUserResponse?: FakeSupabaseUser | null;
  getUserError?: { message: string } | null;
  onLockInsert?: () => void;
  onLockDelete?: (filters: Record<string, unknown>) => void;
  onDeleteUser?: (id: string) => void;
  onCreateUser?: (email: string) => void;
  onRereadLock?: () => FakeOwnerLockRow | null;
}) {
  let lockRow: FakeOwnerLockRow | null = options.lockRow ?? null;
  let lockReads = 0;
  const users: FakeSupabaseUser[] = [...(options.users ?? [])];
  const deletedUserIds: string[] = [];
  const lockDeletes: Record<string, unknown>[] = [];
  let createUserCalls = 0;

  const client = {
    from(table: string) {
      if (table !== 'workspace_owner_lock') {
        throw new Error(`Unexpected table access in auth test: ${table}`);
      }
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  lockReads += 1;
                  if (options.lockSelectThrows) {
                    throw new Error('DB connection dropped');
                  }
                  if (options.lockSelectError) {
                    return { data: null, error: options.lockSelectError };
                  }
                  if (lockReads > 1 && options.onRereadLock) {
                    return { data: options.onRereadLock(), error: null };
                  }
                  return { data: lockRow, error: null };
                },
              };
            },
          };
        },
        async insert(row: { owner_user_id: string; owner_email: string }) {
          options.onLockInsert?.();
          if (options.lockInsertThrows) {
            throw new Error('Lock insert connection failure');
          }
          if (options.lockInsertError) {
            return { data: null, error: options.lockInsertError };
          }
          lockRow = {
            owner_user_id: row.owner_user_id,
            owner_email: row.owner_email,
          };
          return { data: lockRow, error: null };
        },
        delete() {
          const filters: Record<string, unknown> = {};
          const chain = {
            eq(col: string, val: unknown) {
              filters[col] = val;
              return chain;
            },
            then(resolve: (value: unknown) => unknown, reject?: (err: unknown) => unknown) {
              const promise = (async () => {
                lockDeletes.push({ ...filters });
                options.onLockDelete?.({ ...filters });
                if (options.lockDeleteError) {
                  return { error: options.lockDeleteError };
                }
                if (lockRow && filters.owner_user_id === lockRow.owner_user_id) {
                  lockRow = null;
                }
                return { error: null };
              })();
              return promise.then(resolve, reject);
            },
          };
          return chain;
        },
      };
    },
    auth: {
      admin: {
        async listUsers() {
          if (options.listUsersError) {
            return { data: { users: [] }, error: options.listUsersError };
          }
          return { data: { users: [...users] }, error: null };
        },
        async createUser(params: { email: string }) {
          createUserCalls += 1;
          options.onCreateUser?.(params.email);
          if (options.createUserDelayMs) {
            await new Promise((r) => setTimeout(r, options.createUserDelayMs));
          }
          if (options.createUserError) {
            return { data: { user: null }, error: options.createUserError };
          }
          const newUser = {
            id: options.createdUserId ?? '11111111-1111-4111-8111-111111111111',
            email: params.email,
          };
          users.push(newUser);
          return { data: { user: newUser }, error: null };
        },
        async deleteUser(id: string) {
          deletedUserIds.push(id);
          options.onDeleteUser?.(id);
          if (options.deleteUserError) {
            return { data: { user: null }, error: options.deleteUserError };
          }
          const idx = users.findIndex((u) => u.id === id);
          if (idx >= 0) users.splice(idx, 1);
          return { data: { user: null }, error: null };
        },
        async signOut() {
          return { error: null };
        },
      },
      async signInWithPassword(params: { email: string; password: string }) {
        if (options.signInError) {
          return { data: { user: null, session: null }, error: options.signInError };
        }
        if (options.signInPassword && params.password !== options.signInPassword) {
          return {
            data: { user: null, session: null },
            error: { message: 'Invalid login credentials' },
          };
        }
        const matched =
          options.signInUserOverride ??
          users.find((u) => u.email.toLowerCase() === params.email.toLowerCase());
        if (!matched) {
          return {
            data: { user: null, session: null },
            error: { message: 'User not found' },
          };
        }
        return {
          data: {
            user: matched,
            session: { access_token: 'sb-access-token-valid' },
          },
          error: null,
        };
      },
      async getUser() {
        if (options.getUserError) {
          return { data: { user: null }, error: options.getUserError };
        }
        if (options.getUserResponse !== undefined) {
          return { data: { user: options.getUserResponse }, error: null };
        }
        return { data: { user: users[0] ?? null }, error: null };
      },
    },
  };

  return {
    client: client as unknown as import('@supabase/supabase-js').SupabaseClient<
      import('../types/database.ts').Database
    >,
    getLockRow: () => lockRow,
    getUsers: () => [...users],
    getDeletedUserIds: () => [...deletedUserIds],
    getLockDeletes: () => [...lockDeletes],
    getCreateUserCalls: () => createUserCalls,
  };
}

test('concurrent setup in same process permits strictly one provisioning attempt', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  configureValidAuthEnv('owner@investor360.in');
  const fake = createFakeSupabaseClient({ createUserDelayMs: 40 });
  setAuthSupabaseClientFactoryForTesting(() => fake.client);

  try {
    const [r1, r2] = await Promise.allSettled([
      provisionSingleSupabaseOwner({ email: 'owner@investor360.in', password: 'StrongPassword#1' }),
      provisionSingleSupabaseOwner({ email: 'owner@investor360.in', password: 'StrongPassword#1' }),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal((rejected[0].reason as Error).message, 'SETUP_IN_PROGRESS');
    assert.equal(fake.getCreateUserCalls(), 1);
    assert.equal(fake.getUsers().length, 1);
    assert.ok(fake.getLockRow());
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('multi-instance setup race on lock 23505 deletes losing Auth account without touching winner lock', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  configureValidAuthEnv('owner@investor360.in');
  const fake = createFakeSupabaseClient({
    lockInsertError: { code: '23505', message: 'duplicate key value violates unique constraint' },
    createdUserId: '22222222-2222-4222-8222-222222222222',
  });
  setAuthSupabaseClientFactoryForTesting(() => fake.client);

  try {
    await assert.rejects(
      () =>
        provisionSingleSupabaseOwner({
          email: 'owner@investor360.in',
          password: 'StrongPassword#1',
        }),
      /SETUP_ALREADY_LOCKED/,
    );
    assert.deepEqual(fake.getDeletedUserIds(), ['22222222-2222-4222-8222-222222222222']);
    assert.equal(fake.getLockDeletes().length, 0);
    assert.equal(fake.getUsers().length, 0);
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('multi-instance setup race where createUser hits duplicate email returns SETUP_ALREADY_LOCKED', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  configureValidAuthEnv('owner@investor360.in');
  const fake = createFakeSupabaseClient({
    createUserError: {
      code: 'email_exists',
      status: 422,
      message: 'A user with this email address has already been registered',
    },
  });
  setAuthSupabaseClientFactoryForTesting(() => fake.client);

  try {
    await assert.rejects(
      () =>
        provisionSingleSupabaseOwner({
          email: 'owner@investor360.in',
          password: 'StrongPassword#1',
        }),
      /SETUP_ALREADY_LOCKED/,
    );
    assert.equal(fake.getUsers().length, 0);
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('non-unique owner-lock write failure rolls back Auth account and fails closed', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  configureValidAuthEnv('owner@investor360.in');
  const fake = createFakeSupabaseClient({
    lockInsertError: { code: '42P01', message: 'relation workspace_owner_lock does not exist' },
    createdUserId: '33333333-3333-4333-8333-333333333333',
  });
  setAuthSupabaseClientFactoryForTesting(() => fake.client);

  try {
    await assert.rejects(
      () =>
        provisionSingleSupabaseOwner({
          email: 'owner@investor360.in',
          password: 'StrongPassword#1',
        }),
      /OWNER_LOCK_FAILED/,
    );
    assert.deepEqual(fake.getDeletedUserIds(), ['33333333-3333-4333-8333-333333333333']);
    assert.equal(fake.getUsers().length, 0);
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('thrown owner-lock write error rolls back Auth account and failed deleteUser surfaces OWNER_LOCK_ROLLBACK_FAILED', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  configureValidAuthEnv('owner@investor360.in');
  const fake = createFakeSupabaseClient({
    lockInsertThrows: true,
    deleteUserError: { message: 'admin delete unavailable' },
    createdUserId: '44444444-4444-4444-8444-444444444444',
  });
  setAuthSupabaseClientFactoryForTesting(() => fake.client);

  try {
    await assert.rejects(
      () =>
        provisionSingleSupabaseOwner({
          email: 'owner@investor360.in',
          password: 'StrongPassword#1',
        }),
      /OWNER_LOCK_ROLLBACK_FAILED/,
    );
    assert.deepEqual(fake.getDeletedUserIds(), ['44444444-4444-4444-8444-444444444444']);
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('failed signInWithPassword after lock creation rolls back both lock row and Auth user', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  configureValidAuthEnv('owner@investor360.in');
  const userId = '55555555-5555-4555-8555-555555555555';
  const fake = createFakeSupabaseClient({
    createdUserId: userId,
    signInError: { message: 'sign in failed' },
  });
  setAuthSupabaseClientFactoryForTesting(() => fake.client);

  try {
    await assert.rejects(
      () =>
        provisionSingleSupabaseOwner({
          email: 'owner@investor360.in',
          password: 'StrongPassword#1',
        }),
      /OWNER_CREATED_SIGNIN_FAILED/,
    );
    assert.deepEqual(fake.getDeletedUserIds(), [userId]);
    assert.equal(fake.getLockRow(), null);
    assert.equal(fake.getUsers().length, 0);
    assert.deepEqual(fake.getLockDeletes(), [{ id: true, owner_user_id: userId }]);
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('unauthorized login rejects before setup, wrong email, and wrong password', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  configureValidAuthEnv('owner@investor360.in');

  try {
    // Before setup
    const emptyFake = createFakeSupabaseClient({ users: [], lockRow: null });
    setAuthSupabaseClientFactoryForTesting(() => emptyFake.client);
    await assert.rejects(
      () => authenticatePrivateLogin({ email: 'owner@investor360.in', password: 'StrongPassword#1' }),
      /SETUP_REQUIRED/,
    );

    // After setup
    const ownerId = '66666666-6666-4666-8666-666666666666';
    const fake = createFakeSupabaseClient({
      users: [{ id: ownerId, email: 'owner@investor360.in' }],
      lockRow: { owner_user_id: ownerId, owner_email: 'owner@investor360.in' },
      signInPassword: 'CorrectPassword#9',
    });
    setAuthSupabaseClientFactoryForTesting(() => fake.client);

    await assert.rejects(
      () => authenticatePrivateLogin({ email: 'intruder@example.com', password: 'CorrectPassword#9' }),
      /ACCESS_DENIED/,
    );
    await assert.rejects(
      () => authenticatePrivateLogin({ email: 'owner@investor360.in', password: 'WrongPassword#1' }),
      /INVALID_CREDENTIALS/,
    );

    const ok = await authenticatePrivateLogin({
      email: 'owner@investor360.in',
      password: 'CorrectPassword#9',
    });
    assert.equal(ok.user.id, ownerId);
    assert.equal(ok.user.email, 'owner@investor360.in');
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('owner mismatch and multi-user states fail closed across status, login, and session verification', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  configureValidAuthEnv('owner@investor360.in');
  const ownerId = '77777777-7777-4777-8777-777777777777';
  const otherId = '88888888-8888-4888-8888-888888888888';

  try {
    // Lock row email differs from AUTHORIZED_INVESTOR_EMAIL
    const emailMismatch = createFakeSupabaseClient({
      users: [{ id: ownerId, email: 'other@investor360.in' }],
      lockRow: { owner_user_id: ownerId, owner_email: 'other@investor360.in' },
    });
    setAuthSupabaseClientFactoryForTesting(() => emailMismatch.client);
    const status1 = await getPrivateAuthStatus();
    assert.equal(status1.authMode, 'unconfigured');
    await assert.rejects(
      () => authenticatePrivateLogin({ email: 'owner@investor360.in', password: 'StrongPassword#1' }),
      /AUTH_MISCONFIGURED/,
    );

    // Lock row user_id differs from Auth user id
    const idMismatch = createFakeSupabaseClient({
      users: [{ id: otherId, email: 'owner@investor360.in' }],
      lockRow: { owner_user_id: ownerId, owner_email: 'owner@investor360.in' },
    });
    setAuthSupabaseClientFactoryForTesting(() => idMismatch.client);
    const status2 = await getPrivateAuthStatus();
    assert.equal(status2.authMode, 'unconfigured');
    const tokenMismatch = sealSessionToken({
      sub: otherId,
      email: 'owner@investor360.in',
      sbAccessToken: 'sb-jwt',
    });
    assert.equal(await verifySessionToken(tokenMismatch), null);

    // Multiple Auth users exist
    const multiUsers = createFakeSupabaseClient({
      users: [
        { id: ownerId, email: 'owner@investor360.in' },
        { id: otherId, email: 'second@investor360.in' },
      ],
      lockRow: { owner_user_id: ownerId, owner_email: 'owner@investor360.in' },
    });
    setAuthSupabaseClientFactoryForTesting(() => multiUsers.client);
    assert.equal((await getPrivateAuthStatus()).authMode, 'unconfigured');
    assert.equal(await verifySessionToken(tokenMismatch), null);

    // Valid lock + user, but sealed token sub/email differs from verified Auth user
    const valid = createFakeSupabaseClient({
      users: [{ id: ownerId, email: 'owner@investor360.in' }],
      lockRow: { owner_user_id: ownerId, owner_email: 'owner@investor360.in' },
      getUserResponse: { id: ownerId, email: 'owner@investor360.in' },
    });
    setAuthSupabaseClientFactoryForTesting(() => valid.client);
    const wrongSubToken = sealSessionToken({
      sub: otherId,
      email: 'owner@investor360.in',
      sbAccessToken: 'sb-jwt',
    });
    assert.equal(await verifySessionToken(wrongSubToken), null);

    const wrongEmailToken = sealSessionToken({
      sub: ownerId,
      email: 'other@investor360.in',
      sbAccessToken: 'sb-jwt',
    });
    assert.equal(await verifySessionToken(wrongEmailToken), null);
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('expired, revoked, and upstream-rejected sessions are denied by verifySessionToken', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  configureValidAuthEnv('owner@investor360.in');
  const ownerId = '99999999-9999-4999-8999-999999999999';

  try {
    const fake = createFakeSupabaseClient({
      users: [{ id: ownerId, email: 'owner@investor360.in' }],
      lockRow: { owner_user_id: ownerId, owner_email: 'owner@investor360.in' },
      getUserResponse: { id: ownerId, email: 'owner@investor360.in' },
    });
    setAuthSupabaseClientFactoryForTesting(() => fake.client);

    const validToken = sealSessionToken({
      sub: ownerId,
      email: 'owner@investor360.in',
      sbAccessToken: 'sb-jwt',
      ttlSeconds: 300,
    });
    const verified = await verifySessionToken(validToken);
    assert.equal(verified?.id, ownerId);

    const expiredToken = sealSessionToken({
      sub: ownerId,
      email: 'owner@investor360.in',
      sbAccessToken: 'sb-jwt',
      ttlSeconds: -10,
    });
    assert.equal(await verifySessionToken(expiredToken), null);

    revokeSessionToken(validToken);
    assert.equal(await verifySessionToken(validToken), null);

    const rejectedBySupabase = createFakeSupabaseClient({
      users: [{ id: ownerId, email: 'owner@investor360.in' }],
      lockRow: { owner_user_id: ownerId, owner_email: 'owner@investor360.in' },
      getUserError: { message: 'JWT expired' },
    });
    setAuthSupabaseClientFactoryForTesting(() => rejectedBySupabase.client);
    const freshToken = sealSessionToken({
      sub: ownerId,
      email: 'owner@investor360.in',
      sbAccessToken: 'sb-jwt-2',
    });
    assert.equal(await verifySessionToken(freshToken), null);
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('failed workspace_owner_lock read or adoption write fails closed', async () => {
  resetAuthStateForTesting();
  const saved = saveEnv();
  configureValidAuthEnv('owner@investor360.in');
  const ownerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  try {
    // Failed lock SELECT
    const readFail = createFakeSupabaseClient({
      lockSelectError: { code: '500', message: 'database unavailable' },
      users: [{ id: ownerId, email: 'owner@investor360.in' }],
    });
    setAuthSupabaseClientFactoryForTesting(() => readFail.client);
    const readStatus = await getPrivateAuthStatus();
    assert.equal(readStatus.authMode, 'unconfigured');
    assert.equal(readStatus.setupRequired, false);
    await assert.rejects(
      () =>
        provisionSingleSupabaseOwner({
          email: 'owner@investor360.in',
          password: 'StrongPassword#1',
        }),
      /OWNER_STATE_UNAVAILABLE/,
    );
    await assert.rejects(
      () => authenticatePrivateLogin({ email: 'owner@investor360.in', password: 'StrongPassword#1' }),
      /OWNER_STATE_UNAVAILABLE/,
    );

    // Failed adoption INSERT when sole Auth user exists without lock row
    const adoptFail = createFakeSupabaseClient({
      lockRow: null,
      users: [{ id: ownerId, email: 'owner@investor360.in' }],
      lockInsertError: { code: '42501', message: 'permission denied' },
    });
    setAuthSupabaseClientFactoryForTesting(() => adoptFail.client);
    const adoptStatus = await getPrivateAuthStatus();
    assert.equal(adoptStatus.authMode, 'unconfigured');
    const token = sealSessionToken({
      sub: ownerId,
      email: 'owner@investor360.in',
      sbAccessToken: 'sb-jwt',
    });
    assert.equal(await verifySessionToken(token), null);

    // Concurrent adoption INSERT returns 23505 matching sole user -> succeeds safely
    const adoptRaceWinner = createFakeSupabaseClient({
      lockRow: null,
      users: [{ id: ownerId, email: 'owner@investor360.in' }],
      lockInsertError: { code: '23505', message: 'duplicate key value' },
      onRereadLock: () => ({ owner_user_id: ownerId, owner_email: 'owner@investor360.in' }),
    });
    setAuthSupabaseClientFactoryForTesting(() => adoptRaceWinner.client);
    const raceStatus = await getPrivateAuthStatus();
    assert.equal(raceStatus.authMode, 'supabase');
    assert.equal(raceStatus.singleUserLocked, true);
  } finally {
    resetAuthStateForTesting();
    restoreEnv(saved);
  }
});

test('getPrivateAuthStatus reports all missing required env vars safely without exposing values', async () => {
  const saved = saveEnv();
  try {
    delete process.env.SESSION_SECRET;
    delete process.env.AUTHORIZED_INVESTOR_EMAIL;
    delete process.env.ALLOWED_INVESTOR_EMAILS;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const status = await getPrivateAuthStatus();
    assert.equal(status.authMode, 'unconfigured');
    assert.deepEqual(
      status.missingRequiredEnvVars.sort(),
      [
        'AUTHORIZED_INVESTOR_EMAIL',
        'SESSION_SECRET',
        'SUPABASE_SERVICE_ROLE_KEY',
        'SUPABASE_URL',
      ],
    );
    assert.ok(status.configDiagnostics.every((item) => !('value' in item)));
  } finally {
    restoreEnv(saved);
  }
});

