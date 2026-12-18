import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextRequest } from 'next/server';
import { generateWebhookSecret } from './api-keys';
import {
  DatabaseUnavailableError,
  enqueueKvWrite,
  flushKvKey,
  getPersistenceBackend,
  hasPendingKvWrite,
  isDatabasePersistenceEnabled,
  isDatabaseUnavailableError,
  isStrictExternalDatabase,
  readKvJson,
  sanitizeDbError,
  seedKvJsonIfAbsent,
  type PersistenceBackend,
} from './db-persistence';
import { extractBearerToken, isSafePublicHttpUrl } from './server-gateway';
import type {
  AuthUser,
  GatewayOrganizationSettings,
  UserRole,
  UserStatus,
} from './types';

export const MASTER_USER_ID = 'usr_master_amanueal';
export const MASTER_USERNAME = 'Amanueal_G';
export const MASTER_NAME = 'Amanueal Getahun';
export const MASTER_ORGANIZATION = 'Nexgrid Digital Systems';

// scrypt salt:derivedKey for initial master credential (no plaintext stored)
const INITIAL_MASTER_PASSWORD_HASH =
  '8a40cafe6af7950a9eb7f014b3bca028:c4f50d828255d1196360511ad66922cb4226bf0ee6317123f537e6e261860875b5148f66dc456931ef492e9e4db10c62f4eaf4a4af9169b76cb68c2906d1692c';

const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]{3,40}$/;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface StoredUserRecord extends AuthUser {
  passwordHash: string;
  tokenVersion: number;
}

interface AuthStoreState {
  users: StoredUserRecord[];
  settings: GatewayOrganizationSettings;
}

const AUTH_STATE_KV_KEY = 'auth_state';
const SESSION_SECRET_KV_KEY = 'session_secret';
const AUTH_SYNC_TTL_MS = 5_000;

declare global {
  var __birrgateAuthStore: AuthStoreState | undefined;
  var __birrgateAuthSecret: string | undefined;
  var __birrgateAuthHydratedPromise: Promise<void> | undefined;
  var __birrgateAuthHydratedBackend: PersistenceBackend | undefined;
  var __birrgateAuthLastSyncAt: number | undefined;
  var __birrgateLoginRateLimits: Map<string, number[]> | undefined;
}

const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILURES_PER_ACCOUNT = 10;
const MAX_LOGIN_FAILURES_PER_IP = 30;
const MAX_RATE_LIMIT_ENTRIES = 5_000;

function getLoginRateLimitMap(): Map<string, number[]> {
  if (!globalThis.__birrgateLoginRateLimits) {
    globalThis.__birrgateLoginRateLimits = new Map<string, number[]>();
  }
  return globalThis.__birrgateLoginRateLimits;
}

function normalizeRateKey(ip: string, username: string): {
  ipKey: string;
  accountKey: string;
} {
  const cleanIp = (ip || 'unknown').trim().slice(0, 100) || 'unknown';
  const cleanUser = (username || '').trim().toLowerCase().slice(0, 80);
  return {
    ipKey: `ip:${cleanIp}`,
    accountKey: `acct:${cleanIp}:${cleanUser}`,
  };
}

function pruneTimestamps(
  map: Map<string, number[]>,
  key: string,
  now: number
): number[] {
  const cutoff = now - LOGIN_RATE_WINDOW_MS;
  const existing = map.get(key);
  if (!existing || existing.length === 0) return [];
  const kept = existing.filter((ts) => ts > cutoff);
  if (kept.length === 0) {
    map.delete(key);
  } else if (kept.length !== existing.length) {
    map.set(key, kept);
  }
  return kept;
}

function evictOldestRateLimitEntries(map: Map<string, number[]>, now: number): void {
  if (map.size <= MAX_RATE_LIMIT_ENTRIES) return;
  const cutoff = now - LOGIN_RATE_WINDOW_MS;
  for (const [key, timestamps] of map.entries()) {
    const kept = timestamps.filter((ts) => ts > cutoff);
    if (kept.length === 0) {
      map.delete(key);
    } else if (kept.length !== timestamps.length) {
      map.set(key, kept);
    }
    if (map.size <= MAX_RATE_LIMIT_ENTRIES) return;
  }
  while (map.size > MAX_RATE_LIMIT_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export function checkLoginRateLimit(
  ip: string,
  username: string
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const map = getLoginRateLimitMap();
  const { ipKey, accountKey } = normalizeRateKey(ip, username);
  const ipHits = pruneTimestamps(map, ipKey, now);
  const accountHits = pruneTimestamps(map, accountKey, now);

  let retryUntil = 0;
  if (accountHits.length >= MAX_LOGIN_FAILURES_PER_ACCOUNT) {
    retryUntil = Math.max(retryUntil, accountHits[0] + LOGIN_RATE_WINDOW_MS);
  }
  if (ipHits.length >= MAX_LOGIN_FAILURES_PER_IP) {
    retryUntil = Math.max(retryUntil, ipHits[0] + LOGIN_RATE_WINDOW_MS);
  }

  if (retryUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((retryUntil - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(ip: string, username: string): void {
  const now = Date.now();
  const map = getLoginRateLimitMap();
  const { ipKey, accountKey } = normalizeRateKey(ip, username);
  const ipHits = pruneTimestamps(map, ipKey, now);
  ipHits.push(now);
  map.set(ipKey, ipHits);

  if (username.trim().length > 0) {
    const accountHits = pruneTimestamps(map, accountKey, now);
    accountHits.push(now);
    map.set(accountKey, accountHits);
  }

  evictOldestRateLimitEntries(map, now);
}

export function clearLoginRateLimit(ip: string, username: string): void {
  const map = getLoginRateLimitMap();
  const { accountKey } = normalizeRateKey(ip, username);
  map.delete(accountKey);
}

export function resetLoginRateLimitsForTests(): void {
  globalThis.__birrgateLoginRateLimits = new Map<string, number[]>();
}

function getAuthStorePath(): string {
  const baseDir = process.env.BIRRGATE_DATA_DIR
    ? path.resolve(process.env.BIRRGATE_DATA_DIR)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, 'birrgate-auth.json');
}

function getSessionSecretPath(): string {
  const baseDir = process.env.BIRRGATE_DATA_DIR
    ? path.resolve(process.env.BIRRGATE_DATA_DIR)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, '.session-secret');
}

function getSessionSecret(): string {
  const envSecret =
    process.env.AUTH_SESSION_SECRET || process.env.GATEWAY_SIGNING_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (!globalThis.__birrgateAuthSecret) {
    const secretPath = getSessionSecretPath();
    try {
      if (fs.existsSync(secretPath)) {
        const stored = fs.readFileSync(secretPath, 'utf8').trim();
        if (stored.length >= 32) {
          globalThis.__birrgateAuthSecret = stored;
          return stored;
        }
      }
    } catch {
      // ignore secret read error
    }
    const generated = crypto.randomBytes(32).toString('hex');
    globalThis.__birrgateAuthSecret = generated;
    try {
      fs.mkdirSync(path.dirname(secretPath), { recursive: true });
      fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
    } catch {
      // keep memory secret if filesystem is read-only
    }
  }
  return globalThis.__birrgateAuthSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function createInitialAuthState(): AuthStoreState {
  const nowIso = new Date().toISOString();
  return {
    users: [
      {
        id: MASTER_USER_ID,
        username: MASTER_USERNAME,
        name: MASTER_NAME,
        organization: MASTER_ORGANIZATION,
        role: 'master',
        status: 'active',
        passwordHash: INITIAL_MASTER_PASSWORD_HASH,
        tokenVersion: 1,
        createdAt: nowIso,
        createdBy: 'system',
      },
    ],
    settings: {
      organizationName: MASTER_ORGANIZATION,
      defaultSettlementCurrency: 'ETB',
      defaultWebhookSecret: generateWebhookSecret(),
      autoIssueReceiptOnSmsMatch: true,
      strictAmountMatch: true,
      allowPublicSignup: false,
      updatedAt: nowIso,
      updatedBy: MASTER_USERNAME,
    },
  };
}

function ensureMasterIntegrity(state: AuthStoreState): AuthStoreState {
  const existingMaster = state.users.find((u) => u.id === MASTER_USER_ID);
  if (!existingMaster) {
    const seed = createInitialAuthState();
    state.users.unshift(seed.users[0]);
  } else {
    existingMaster.username = MASTER_USERNAME;
    existingMaster.name = existingMaster.name || MASTER_NAME;
    existingMaster.organization = existingMaster.organization || MASTER_ORGANIZATION;
    existingMaster.role = 'master';
    existingMaster.status = 'active';
  }
  state.settings = {
    ...state.settings,
    organizationName: state.settings?.organizationName || MASTER_ORGANIZATION,
    defaultSettlementCurrency: 'ETB',
    defaultWebhookSecret:
      state.settings?.defaultWebhookSecret || generateWebhookSecret(),
    allowPublicSignup: false,
  };
  return state;
}

function persistAuthStateToFile(state: AuthStoreState): void {
  const filePath = getAuthStorePath();
  const dir = path.dirname(filePath);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const bakPath = `${filePath}.bak`;
  const payload = JSON.stringify(state, null, 2);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
    fs.writeFileSync(bakPath, payload, { encoding: 'utf8', mode: 0o600 });
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
  }
}

function persistAuthState(state: AuthStoreState): void {
  persistAuthStateToFile(state);
  if (!isDatabasePersistenceEnabled()) return;
  const backend = getPersistenceBackend();
  if (
    isStrictExternalDatabase() &&
    globalThis.__birrgateAuthHydratedBackend !== backend
  ) {
    console.warn(
      '[BirrGate DB] Skipped auth write because the configured database has not been hydrated yet.'
    );
    return;
  }
  void enqueueKvWrite(AUTH_STATE_KV_KEY, state);
}

function tryReadAuthFile(filePath: string): AuthStoreState | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return null;
    const parsed = JSON.parse(raw) as Partial<AuthStoreState>;
    if (parsed && Array.isArray(parsed.users) && parsed.settings) {
      return ensureMasterIntegrity({
        users: parsed.users,
        settings: parsed.settings,
      });
    }
  } catch {
    // try fallback
  }
  return null;
}

function loadAuthState(): AuthStoreState {
  if (globalThis.__birrgateAuthStore) {
    return ensureMasterIntegrity(globalThis.__birrgateAuthStore);
  }

  const filePath = getAuthStorePath();
  const fromPrimary = tryReadAuthFile(filePath);
  if (fromPrimary) {
    globalThis.__birrgateAuthStore = fromPrimary;
    return fromPrimary;
  }

  const fromBackup = tryReadAuthFile(`${filePath}.bak`);
  if (fromBackup) {
    globalThis.__birrgateAuthStore = fromBackup;
    persistAuthStateToFile(fromBackup);
    return fromBackup;
  }

  const initial = createInitialAuthState();
  globalThis.__birrgateAuthStore = initial;
  persistAuthStateToFile(initial);
  return initial;
}

export async function ensureAuthStoreReady(): Promise<void> {
  if (!isDatabasePersistenceEnabled()) {
    loadAuthState();
    getSessionSecret();
    return;
  }

  if (!globalThis.__birrgateAuthHydratedPromise) {
    globalThis.__birrgateAuthHydratedPromise = (async () => {
      const envSecret =
        process.env.AUTH_SESSION_SECRET || process.env.GATEWAY_SIGNING_SECRET;
      if (!envSecret || envSecret.length < 16) {
        const localSecret = getSessionSecret();
        const persistedSecret = await seedKvJsonIfAbsent<{ secret: string }>(
          SESSION_SECRET_KV_KEY,
          { secret: localSecret }
        );
        if (persistedSecret?.secret && persistedSecret.secret.length >= 32) {
          globalThis.__birrgateAuthSecret = persistedSecret.secret;
        }
      }

      const existingDbState = await readKvJson<Partial<AuthStoreState>>(AUTH_STATE_KV_KEY);
      if (
        existingDbState &&
        Array.isArray(existingDbState.users) &&
        existingDbState.settings
      ) {
        const normalized = ensureMasterIntegrity({
          users: existingDbState.users,
          settings: existingDbState.settings,
        });
        globalThis.__birrgateAuthStore = normalized;
        globalThis.__birrgateAuthHydratedBackend = getPersistenceBackend();
        globalThis.__birrgateAuthLastSyncAt = Date.now();
        persistAuthStateToFile(normalized);
        return;
      }

      const filePath = getAuthStorePath();
      const seedCandidate =
        tryReadAuthFile(filePath) ||
        tryReadAuthFile(`${filePath}.bak`) ||
        createInitialAuthState();
      const seeded = await seedKvJsonIfAbsent<AuthStoreState>(
        AUTH_STATE_KV_KEY,
        seedCandidate
      );
      const normalized = ensureMasterIntegrity({
        users: Array.isArray(seeded?.users) ? seeded.users : seedCandidate.users,
        settings: seeded?.settings || seedCandidate.settings,
      });
      globalThis.__birrgateAuthStore = normalized;
      globalThis.__birrgateAuthHydratedBackend = getPersistenceBackend();
      globalThis.__birrgateAuthLastSyncAt = Date.now();
      persistAuthStateToFile(normalized);
    })().catch((err) => {
      globalThis.__birrgateAuthHydratedPromise = undefined;
      console.error(
        '[BirrGate DB] Failed hydrating auth store:',
        sanitizeDbError(err)
      );
      if (isStrictExternalDatabase()) {
        throw isDatabaseUnavailableError(err)
          ? err
          : new DatabaseUnavailableError(
              getPersistenceBackend(),
              'Database connection is unavailable. Please check your database settings and retry.'
            );
      }
      loadAuthState();
      getSessionSecret();
    });
  }

  await globalThis.__birrgateAuthHydratedPromise;

  const backend = getPersistenceBackend();
  const lastSync = globalThis.__birrgateAuthLastSyncAt ?? 0;
  if (
    globalThis.__birrgateAuthHydratedBackend === backend &&
    Date.now() - lastSync >= AUTH_SYNC_TTL_MS &&
    !hasPendingKvWrite(AUTH_STATE_KV_KEY)
  ) {
    globalThis.__birrgateAuthLastSyncAt = Date.now();
    try {
      const latestDbState = await readKvJson<Partial<AuthStoreState>>(AUTH_STATE_KV_KEY);
      if (
        latestDbState &&
        Array.isArray(latestDbState.users) &&
        latestDbState.settings &&
        !hasPendingKvWrite(AUTH_STATE_KV_KEY)
      ) {
        const normalized = ensureMasterIntegrity({
          users: latestDbState.users,
          settings: latestDbState.settings,
        });
        globalThis.__birrgateAuthStore = normalized;
        persistAuthStateToFile(normalized);
      }
    } catch (err) {
      console.warn(
        '[BirrGate DB] Auth background sync refresh failed:',
        sanitizeDbError(err)
      );
    }
  }
}

export async function flushAuthPersistence(): Promise<void> {
  await flushKvKey(AUTH_STATE_KV_KEY);
}

export function resetAuthStoreCacheForTests(): void {
  globalThis.__birrgateAuthStore = undefined;
  globalThis.__birrgateAuthSecret = undefined;
  globalThis.__birrgateAuthHydratedPromise = undefined;
  globalThis.__birrgateAuthHydratedBackend = undefined;
  globalThis.__birrgateAuthLastSyncAt = undefined;
}

export function toPublicUser(user: StoredUserRecord): AuthUser {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    organization: user.organization,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    createdBy: user.createdBy,
  };
}

export function isMasterUser(
  user: Pick<AuthUser, 'id' | 'username' | 'role' | 'status'>
): boolean {
  return (
    user.id === MASTER_USER_ID &&
    user.username === MASTER_USERNAME &&
    user.role === 'master' &&
    user.status === 'active'
  );
}

interface SessionTokenPayload {
  sub: string;
  username: string;
  role: UserRole;
  tv: number;
  exp: number;
}

export function signSessionToken(user: StoredUserRecord): string {
  const payloadObj: SessionTokenPayload = {
    sub: user.id,
    username: user.username,
    role: user.role,
    tv: user.tokenVersion,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): StoredUserRecord | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as Partial<SessionTokenPayload>;
    if (
      !parsed ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.tv !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;

    const state = loadAuthState();
    const user = state.users.find((u) => u.id === parsed.sub);
    if (!user || user.status !== 'active') return null;
    if (user.tokenVersion !== parsed.tv) return null;
    return user;
  } catch {
    return null;
  }
}

export function requireAuthenticatedRequest(req: NextRequest): StoredUserRecord | null {
  const token = extractBearerToken(req.headers.get('authorization'));
  if (!token) return null;
  return verifySessionToken(token);
}

export function authenticateWithCredentials(
  usernameInput: string,
  passwordInput: string
): { ok: true; user: AuthUser; token: string } | { ok: false; error: string } {
  const username = usernameInput.trim();
  if (!username || !passwordInput) {
    return { ok: false, error: 'Username and password are required.' };
  }

  const state = loadAuthState();
  const user = state.users.find((u) => u.username === username);
  if (!user) {
    verifyPasswordHash(passwordInput, INITIAL_MASTER_PASSWORD_HASH);
    return { ok: false, error: 'Invalid username or password.' };
  }

  if (user.status !== 'active') {
    return {
      ok: false,
      error: 'This account has been disabled by the Master Administrator.',
    };
  }

  let valid = false;
  const envMasterPass = process.env.MASTER_ADMIN_PASSWORD;
  if (user.id === MASTER_USER_ID && envMasterPass && envMasterPass.length >= 8) {
    const a = Buffer.from(passwordInput, 'utf8');
    const b = Buffer.from(envMasterPass, 'utf8');
    valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  } else {
    valid = verifyPasswordHash(passwordInput, user.passwordHash);
  }

  if (!valid) {
    return { ok: false, error: 'Invalid username or password.' };
  }

  const token = signSessionToken(user);
  return { ok: true, user: toPublicUser(user), token };
}

export function revokeUserTokens(userId: string): void {
  const state = loadAuthState();
  const user = state.users.find((u) => u.id === userId);
  if (!user) return;
  user.tokenVersion += 1;
  persistAuthState(state);
}

export function listAllUsersForMaster(actor: StoredUserRecord): AuthUser[] {
  if (!isMasterUser(actor)) {
    throw new Error('FORBIDDEN_MASTER_ONLY');
  }
  const state = loadAuthState();
  return state.users.map(toPublicUser);
}

export function createUserByMaster(
  actor: StoredUserRecord,
  input: {
    name: string;
    username: string;
    password: string;
    organization?: string;
    role?: UserRole;
  }
): { ok: true; user: AuthUser } | { ok: false; status: number; error: string } {
  if (!isMasterUser(actor)) {
    return {
      ok: false,
      status: 403,
      error: 'Only the Master User (Amanueal_G) can create new user accounts.',
    };
  }

  const name = input.name.trim().slice(0, 80);
  const username = input.username.trim();
  const organization =
    (input.organization || MASTER_ORGANIZATION).trim().slice(0, 100) ||
    MASTER_ORGANIZATION;
  const password = input.password;

  if (name.length < 2) {
    return { ok: false, status: 400, error: 'Full name must be at least 2 characters.' };
  }
  if (!USERNAME_PATTERN.test(username)) {
    return {
      ok: false,
      status: 400,
      error: 'Username must be 3-40 characters (letters, numbers, _, ., -).',
    };
  }
  if (password.length < 8 || password.length > 128) {
    return {
      ok: false,
      status: 400,
      error: 'Password must be 8-128 characters.',
    };
  }

  const role: UserRole = input.role === 'admin' ? 'admin' : 'operator';

  const state = loadAuthState();
  const duplicate = state.users.some(
    (u) => u.username.toLowerCase() === username.toLowerCase()
  );
  if (duplicate) {
    return {
      ok: false,
      status: 409,
      error: `Username "${username}" is already assigned.`,
    };
  }

  const created: StoredUserRecord = {
    id: `usr_${crypto.randomBytes(6).toString('hex')}`,
    username,
    name,
    organization,
    role,
    status: 'active',
    passwordHash: hashPassword(password),
    tokenVersion: 1,
    createdAt: new Date().toISOString(),
    createdBy: actor.username,
  };

  state.users.push(created);
  persistAuthState(state);
  return { ok: true, user: toPublicUser(created) };
}

export function updateUserByMaster(
  actor: StoredUserRecord,
  targetUserId: string,
  updates: {
    status?: UserStatus;
    role?: UserRole;
    name?: string;
    organization?: string;
    newPassword?: string;
  }
): { ok: true; user: AuthUser } | { ok: false; status: number; error: string } {
  if (!isMasterUser(actor)) {
    return {
      ok: false,
      status: 403,
      error: 'Only the Master User (Amanueal_G) can manage user accounts.',
    };
  }

  if (targetUserId === MASTER_USER_ID) {
    return {
      ok: false,
      status: 400,
      error: 'The Master User account cannot be disabled or demoted here.',
    };
  }

  const state = loadAuthState();
  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) {
    return { ok: false, status: 404, error: 'User not found.' };
  }

  if (updates.status === 'active' || updates.status === 'disabled') {
    target.status = updates.status;
    if (updates.status === 'disabled') {
      target.tokenVersion += 1;
    }
  }
  if (updates.role === 'admin' || updates.role === 'operator') {
    target.role = updates.role;
  }
  if (typeof updates.name === 'string' && updates.name.trim().length >= 2) {
    target.name = updates.name.trim().slice(0, 80);
  }
  if (
    typeof updates.organization === 'string' &&
    updates.organization.trim().length >= 2
  ) {
    target.organization = updates.organization.trim().slice(0, 100);
  }
  if (typeof updates.newPassword === 'string' && updates.newPassword.length > 0) {
    if (updates.newPassword.length < 8 || updates.newPassword.length > 128) {
      return {
        ok: false,
        status: 400,
        error: 'New password must be 8-128 characters.',
      };
    }
    target.passwordHash = hashPassword(updates.newPassword);
    target.tokenVersion += 1;
  }

  persistAuthState(state);
  return { ok: true, user: toPublicUser(target) };
}

export function deleteUserByMaster(
  actor: StoredUserRecord,
  targetUserId: string
): { ok: true } | { ok: false; status: number; error: string } {
  if (!isMasterUser(actor)) {
    return {
      ok: false,
      status: 403,
      error: 'Only the Master User (Amanueal_G) can remove user accounts.',
    };
  }
  if (targetUserId === MASTER_USER_ID) {
    return {
      ok: false,
      status: 400,
      error: 'The Master User account cannot be deleted.',
    };
  }

  const state = loadAuthState();
  const idx = state.users.findIndex((u) => u.id === targetUserId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'User not found.' };
  }
  state.users.splice(idx, 1);
  persistAuthState(state);
  return { ok: true };
}

export function changeOwnPassword(
  actor: StoredUserRecord,
  currentPassword: string,
  newPassword: string
): { ok: true; token: string } | { ok: false; status: number; error: string } {
  const state = loadAuthState();
  const user = state.users.find((u) => u.id === actor.id);
  if (!user) {
    return { ok: false, status: 404, error: 'User not found.' };
  }

  const envMasterPass = process.env.MASTER_ADMIN_PASSWORD;
  if (user.id === MASTER_USER_ID && envMasterPass && envMasterPass.length >= 8) {
    return {
      ok: false,
      status: 400,
      error:
        'Master password is managed via environment configuration (MASTER_ADMIN_PASSWORD).',
    };
  }

  if (!verifyPasswordHash(currentPassword, user.passwordHash)) {
    return {
      ok: false,
      status: 401,
      error: 'Current password is incorrect.',
    };
  }

  if (newPassword.length < 8 || newPassword.length > 128) {
    return {
      ok: false,
      status: 400,
      error: 'New password must be 8-128 characters.',
    };
  }

  user.passwordHash = hashPassword(newPassword);
  user.tokenVersion += 1;
  persistAuthState(state);
  return { ok: true, token: signSessionToken(user) };
}

export function getGatewaySettings(): GatewayOrganizationSettings {
  return loadAuthState().settings;
}

export function getGatewaySettingsForActor(
  actor: Pick<AuthUser, 'id' | 'username' | 'role' | 'status'>
): GatewayOrganizationSettings {
  const settings = loadAuthState().settings;
  if (isMasterUser(actor)) {
    return { ...settings };
  }
  return {
    ...settings,
    defaultWebhookSecret: undefined,
  };
}

export function updateGatewaySettingsByMaster(
  actor: StoredUserRecord,
  updates: {
    organizationName?: string;
    defaultReturnUrl?: string;
    defaultWebhookUrl?: string;
    regenerateWebhookSecret?: boolean;
    autoIssueReceiptOnSmsMatch?: boolean;
    strictAmountMatch?: boolean;
  }
):
  | { ok: true; settings: GatewayOrganizationSettings }
  | { ok: false; status: number; error: string } {
  if (!isMasterUser(actor)) {
    return {
      ok: false,
      status: 403,
      error: 'Only the Master User (Amanueal_G) can update organization settings.',
    };
  }

  const state = loadAuthState();
  const next = { ...state.settings };

  if (typeof updates.organizationName === 'string') {
    const cleanOrg = updates.organizationName.trim().slice(0, 100);
    if (cleanOrg.length < 2) {
      return {
        ok: false,
        status: 400,
        error: 'Organization name must be at least 2 characters.',
      };
    }
    next.organizationName = cleanOrg;
  }

  if (typeof updates.defaultReturnUrl === 'string') {
    const raw = updates.defaultReturnUrl.trim().slice(0, 300);
    if (raw && !isSafePublicHttpUrl(raw)) {
      return {
        ok: false,
        status: 400,
        error: 'Default Return URL must be a valid public http/https URL.',
      };
    }
    next.defaultReturnUrl = raw || undefined;
  }

  if (typeof updates.defaultWebhookUrl === 'string') {
    const raw = updates.defaultWebhookUrl.trim().slice(0, 300);
    if (raw && !isSafePublicHttpUrl(raw)) {
      return {
        ok: false,
        status: 400,
        error: 'Default Webhook URL must be a valid public http/https URL.',
      };
    }
    next.defaultWebhookUrl = raw || undefined;
  }

  if (updates.regenerateWebhookSecret === true || !next.defaultWebhookSecret) {
    next.defaultWebhookSecret = generateWebhookSecret();
  }

  if (typeof updates.autoIssueReceiptOnSmsMatch === 'boolean') {
    next.autoIssueReceiptOnSmsMatch = updates.autoIssueReceiptOnSmsMatch;
  }
  if (typeof updates.strictAmountMatch === 'boolean') {
    next.strictAmountMatch = updates.strictAmountMatch;
  }

  next.allowPublicSignup = false;
  next.defaultSettlementCurrency = 'ETB';
  next.updatedAt = new Date().toISOString();
  next.updatedBy = actor.username;

  state.settings = next;
  persistAuthState(state);
  return { ok: true, settings: next };
}

export function resetGatewaySettingsByMaster(
  actor: StoredUserRecord
):
  | { ok: true; settings: GatewayOrganizationSettings }
  | { ok: false; status: number; error: string } {
  if (!isMasterUser(actor)) {
    return {
      ok: false,
      status: 403,
      error: 'Only the Master User (Amanueal_G) can reset organization settings.',
    };
  }

  const state = loadAuthState();
  const nowIso = new Date().toISOString();
  const defaults: GatewayOrganizationSettings = {
    organizationName: MASTER_ORGANIZATION,
    defaultSettlementCurrency: 'ETB',
    defaultWebhookSecret: generateWebhookSecret(),
    autoIssueReceiptOnSmsMatch: true,
    strictAmountMatch: true,
    allowPublicSignup: false,
    updatedAt: nowIso,
    updatedBy: actor.username,
  };

  state.settings = defaults;
  persistAuthState(state);
  return { ok: true, settings: defaults };
}

export function resetNonMasterUsersByMaster(
  actor: StoredUserRecord
):
  | { ok: true; users: AuthUser[]; removedCount: number }
  | { ok: false; status: number; error: string } {
  if (!isMasterUser(actor)) {
    return {
      ok: false,
      status: 403,
      error: 'Only the Master User (Amanueal_G) can reset provisioned user accounts.',
    };
  }

  const state = loadAuthState();
  const beforeCount = state.users.length;
  state.users = state.users.filter((u) => u.id === MASTER_USER_ID);
  const removedCount = Math.max(0, beforeCount - state.users.length);
  persistAuthState(state);
  return {
    ok: true,
    users: state.users.map(toPublicUser),
    removedCount,
  };
}

