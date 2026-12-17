import { Pool, type PoolConfig } from 'pg';
import firebaseConfig from '../firebase-applet-config.json';

type FirestoreInstance = import('firebase-admin/firestore').Firestore;
type PersistenceBackend = 'none' | 'postgres' | 'firestore';

const KV_COLLECTION = 'birrgate_kv';
const VALID_KV_KEY_PATTERN = /^[a-zA-Z0-9_\-]{1,128}$/;
const MAX_FIRESTORE_VALUE_BYTES = 950_000;
const PERMISSION_COOLDOWN_MS = 15_000;

declare global {
  var __birrgatePgPool: Pool | undefined;
  var __birrgatePgSchemaPromise: Promise<void> | undefined;
  var __birrgateFirestoreDb: FirestoreInstance | undefined;
  var __birrgateFirestoreInitPromise: Promise<FirestoreInstance | null> | undefined;
  var __birrgateFirestoreBlockedUntil: number | undefined;
  var __birrgateFirestoreLastWarnAt: number | undefined;
  var __birrgateKvWriteQueues: Map<string, Promise<void>> | undefined;
}

function getFirebaseProjectConfig(): {
  projectId: string;
  firestoreDatabaseId?: string;
} | null {
  const projectId = (firebaseConfig?.projectId || '').trim();
  const firestoreDatabaseId = (firebaseConfig?.firestoreDatabaseId || '').trim();
  if (
    !projectId ||
    projectId === 'remixed-project-id' ||
    firestoreDatabaseId === 'remixed-firestore-database-id'
  ) {
    return null;
  }
  return {
    projectId,
    firestoreDatabaseId:
      firestoreDatabaseId && firestoreDatabaseId !== '(default)'
        ? firestoreDatabaseId
        : undefined,
  };
}

export function isValidKvKey(key: string): boolean {
  return VALID_KV_KEY_PATTERN.test(key);
}

export function getPersistenceBackend(): PersistenceBackend {
  if (process.env.BIRRGATE_DATA_DIR) {
    return 'none';
  }
  if ((process.env.DATABASE_URL || '').trim().length > 0) {
    return 'postgres';
  }
  if (process.env.BIRRGATE_DISABLE_FIRESTORE === 'true') {
    return 'none';
  }
  if (getFirebaseProjectConfig()) {
    return 'firestore';
  }
  return 'none';
}

export function isDatabasePersistenceEnabled(): boolean {
  return getPersistenceBackend() !== 'none';
}

function assertValidKvKey(key: string): void {
  if (!isValidKvKey(key)) {
    throw new Error('Invalid persistence key format.');
  }
}

function isFirestorePermissionOrAuthError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  const message = String((err as { message?: unknown }).message || '');
  return (
    code === 7 ||
    code === 16 ||
    code === 'permission-denied' ||
    code === 'unauthenticated' ||
    /PERMISSION_DENIED|UNAUTHENTICATED|Could not load the default credentials/i.test(message)
  );
}

function isFirestoreAlreadyExistsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  const message = String((err as { message?: unknown }).message || '');
  return code === 6 || code === 'already-exists' || /ALREADY_EXISTS/i.test(message);
}

function markFirestoreBlocked(err: unknown): void {
  const now = Date.now();
  globalThis.__birrgateFirestoreBlockedUntil = now + PERMISSION_COOLDOWN_MS;
  if (
    !globalThis.__birrgateFirestoreLastWarnAt ||
    now - globalThis.__birrgateFirestoreLastWarnAt >= PERMISSION_COOLDOWN_MS
  ) {
    globalThis.__birrgateFirestoreLastWarnAt = now;
    const detail = err instanceof Error ? err.message : String(err);
    console.warn(
      `[BirrGate DB] Firestore access unavailable (${detail}). Ensure the server service account has roles/datastore.user on the Firebase project. Using local file fallback temporarily.`
    );
  }
}

function isFirestoreInCooldown(): boolean {
  return Boolean(
    globalThis.__birrgateFirestoreBlockedUntil &&
      Date.now() < globalThis.__birrgateFirestoreBlockedUntil
  );
}

async function getFirestoreDb(): Promise<FirestoreInstance | null> {
  if (getPersistenceBackend() !== 'firestore') return null;
  if (isFirestoreInCooldown()) return null;
  if (globalThis.__birrgateFirestoreDb) {
    return globalThis.__birrgateFirestoreDb;
  }
  const config = getFirebaseProjectConfig();
  if (!config) return null;

  if (!globalThis.__birrgateFirestoreInitPromise) {
    globalThis.__birrgateFirestoreInitPromise = (async () => {
      const [{ getApp, getApps, initializeApp }, { getFirestore }] =
        await Promise.all([
          import('firebase-admin/app'),
          import('firebase-admin/firestore'),
        ]);
      const app = getApps().length
        ? getApp()
        : initializeApp({ projectId: config.projectId });
      const db = config.firestoreDatabaseId
        ? getFirestore(app, config.firestoreDatabaseId)
        : getFirestore(app);
      globalThis.__birrgateFirestoreDb = db;
      return db;
    })().catch((err) => {
      globalThis.__birrgateFirestoreInitPromise = undefined;
      if (isFirestorePermissionOrAuthError(err)) {
        markFirestoreBlocked(err);
        return null;
      }
      throw err;
    });
  }
  return globalThis.__birrgateFirestoreInitPromise;
}

function parseFirestoreKvDoc<T>(data: Record<string, unknown> | undefined): T | null {
  if (!data) return null;
  const raw = data.value;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  if (raw !== undefined && raw !== null) {
    return raw as T;
  }
  return null;
}

async function readFirestoreKv<T>(key: string): Promise<T | null> {
  const db = await getFirestoreDb();
  if (!db) {
    throw new Error('Firestore temporarily unavailable (in cooldown).');
  }
  try {
    const snap = await db.collection(KV_COLLECTION).doc(key).get();
    globalThis.__birrgateFirestoreBlockedUntil = undefined;
    if (!snap.exists) return null;
    return parseFirestoreKvDoc<T>(snap.data());
  } catch (err) {
    if (isFirestorePermissionOrAuthError(err)) {
      markFirestoreBlocked(err);
    }
    throw err;
  }
}

async function seedFirestoreKvIfAbsent<T>(key: string, initialValue: T): Promise<T> {
  const db = await getFirestoreDb();
  if (!db) {
    throw new Error('Firestore temporarily unavailable (in cooldown).');
  }
  const serialized = JSON.stringify(initialValue);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_FIRESTORE_VALUE_BYTES) {
    throw new Error(`Persistence payload for "${key}" exceeds Firestore size limit.`);
  }
  const { FieldValue } = await import('firebase-admin/firestore');
  const docRef = db.collection(KV_COLLECTION).doc(key);
  try {
    await docRef.create({
      key,
      value: serialized,
      updatedAt: FieldValue.serverTimestamp(),
    });
    globalThis.__birrgateFirestoreBlockedUntil = undefined;
    return initialValue;
  } catch (err) {
    if (isFirestoreAlreadyExistsError(err)) {
      const existing = await readFirestoreKv<T>(key);
      return existing ?? initialValue;
    }
    if (isFirestorePermissionOrAuthError(err)) {
      markFirestoreBlocked(err);
    }
    throw err;
  }
}

async function writeFirestoreKv<T>(key: string, value: T): Promise<void> {
  const db = await getFirestoreDb();
  if (!db) return;
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_FIRESTORE_VALUE_BYTES) {
    console.error(
      `[BirrGate DB] Skipping Firestore write for "${key}": payload exceeds safe 1MB document limit.`
    );
    return;
  }
  const { FieldValue } = await import('firebase-admin/firestore');
  try {
    await db.collection(KV_COLLECTION).doc(key).set({
      key,
      value: serialized,
      updatedAt: FieldValue.serverTimestamp(),
    });
    globalThis.__birrgateFirestoreBlockedUntil = undefined;
  } catch (err) {
    if (isFirestorePermissionOrAuthError(err)) {
      markFirestoreBlocked(err);
      return;
    }
    throw err;
  }
}

function shouldUseSsl(connectionString: string): boolean {
  if (process.env.DATABASE_SSL === 'false') return false;
  if (process.env.DATABASE_SSL === 'true') return true;
  if (/[?&]sslmode=disable/i.test(connectionString)) return false;
  if (/^(postgres|postgresql):\/\/[^@]+@(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(connectionString)) {
    return false;
  }
  return (
    /[?&]sslmode=(require|verify-ca|verify-full|prefer)/i.test(connectionString) ||
    /\.(render\.com|neon\.tech|supabase\.co|supabase\.com|amazonaws\.com|azure\.com)/i.test(connectionString)
  );
}

function getPool(): Pool | null {
  if (getPersistenceBackend() !== 'postgres') return null;
  if (!globalThis.__birrgatePgPool) {
    const connectionString = (process.env.DATABASE_URL || '').trim();
    const config: PoolConfig = {
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    };
    if (shouldUseSsl(connectionString)) {
      config.ssl = { rejectUnauthorized: false };
    }
    globalThis.__birrgatePgPool = new Pool(config);
  }
  return globalThis.__birrgatePgPool;
}

async function ensureSchema(): Promise<Pool | null> {
  const pool = getPool();
  if (!pool) return null;
  if (!globalThis.__birrgatePgSchemaPromise) {
    globalThis.__birrgatePgSchemaPromise = pool
      .query(`
        CREATE TABLE IF NOT EXISTS birrgate_kv (
          key TEXT PRIMARY KEY,
          value JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `)
      .then(() => undefined)
      .catch((err) => {
        globalThis.__birrgatePgSchemaPromise = undefined;
        throw err;
      });
  }
  await globalThis.__birrgatePgSchemaPromise;
  return pool;
}

function getWriteQueues(): Map<string, Promise<void>> {
  if (!globalThis.__birrgateKvWriteQueues) {
    globalThis.__birrgateKvWriteQueues = new Map<string, Promise<void>>();
  }
  return globalThis.__birrgateKvWriteQueues;
}

export async function readKvJson<T>(key: string): Promise<T | null> {
  assertValidKvKey(key);
  const backend = getPersistenceBackend();
  if (backend === 'firestore') {
    return readFirestoreKv<T>(key);
  }
  if (backend === 'postgres') {
    const pool = await ensureSchema();
    if (!pool) return null;
    const res = await pool.query<{ value: T }>(
      'SELECT value FROM birrgate_kv WHERE key = $1 LIMIT 1',
      [key]
    );
    if (res.rows.length === 0) return null;
    return res.rows[0].value ?? null;
  }
  return null;
}

export async function seedKvJsonIfAbsent<T>(key: string, initialValue: T): Promise<T> {
  assertValidKvKey(key);
  const backend = getPersistenceBackend();
  if (backend === 'firestore') {
    return seedFirestoreKvIfAbsent<T>(key, initialValue);
  }
  if (backend === 'postgres') {
    const pool = await ensureSchema();
    if (!pool) return initialValue;
    await pool.query(
      `INSERT INTO birrgate_kv (key, value, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO NOTHING`,
      [key, JSON.stringify(initialValue)]
    );
    const existing = await readKvJson<T>(key);
    return existing ?? initialValue;
  }
  return initialValue;
}

export function enqueueKvWrite<T>(key: string, value: T): Promise<void> {
  assertValidKvKey(key);
  const backend = getPersistenceBackend();
  if (backend === 'none') {
    return Promise.resolve();
  }
  if (backend === 'firestore' && isFirestoreInCooldown()) {
    return Promise.resolve();
  }
  const queues = getWriteQueues();
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev
    .catch(() => undefined)
    .then(async () => {
      if (backend === 'firestore') {
        await writeFirestoreKv(key, value);
        return;
      }
      const pool = await ensureSchema();
      if (!pool) return;
      await pool.query(
        `INSERT INTO birrgate_kv (key, value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE
           SET value = EXCLUDED.value,
               updated_at = NOW()`,
        [key, JSON.stringify(value)]
      );
    })
    .catch((err) => {
      console.error(
        `[BirrGate DB] Failed writing key "${key}":`,
        err instanceof Error ? err.message : err
      );
    });
  queues.set(key, next);
  return next;
}

export async function flushKvKey(key: string): Promise<void> {
  const queues = getWriteQueues();
  const pending = queues.get(key);
  if (pending) {
    await pending;
  }
}
