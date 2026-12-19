import type { Pool, PoolConfig } from 'pg';
import type { Collection, Db, MongoClient } from 'mongodb';
import firebaseConfig from '../firebase-applet-config.json';

type FirestoreInstance = import('firebase-admin/firestore').Firestore;
export type PersistenceBackend = 'none' | 'mongodb' | 'postgres' | 'firestore';

interface MongoKvDocument {
  _id: string;
  key: string;
  value: unknown;
  updatedAt: Date;
}

const KV_COLLECTION = 'birrgate_kv';
const DEFAULT_MONGODB_DB_NAME = 'birrgate';
const RESERVED_MONGO_DB_NAMES = new Set(['admin', 'local', 'config']);
const VALID_KV_KEY_PATTERN = /^[a-zA-Z0-9_\-]{1,128}$/;
const INVALID_MONGO_DB_NAME_PATTERN = /[/\\.\s"$*<>:|?]/;
const MAX_FIRESTORE_VALUE_BYTES = 950_000;
const MAX_MONGODB_VALUE_BYTES = 15_000_000;
const PERMISSION_COOLDOWN_MS = 15_000;
const IDLE_CONNECTION_TIMEOUT_MS = 15 * 60 * 1000;

export class DatabaseUnavailableError extends Error {
  readonly code = 'DATABASE_UNAVAILABLE';
  readonly backend: PersistenceBackend;

  constructor(backend: PersistenceBackend, message: string) {
    super(message);
    this.name = 'DatabaseUnavailableError';
    this.backend = backend;
  }
}

export function isDatabaseUnavailableError(err: unknown): err is DatabaseUnavailableError {
  return (
    err instanceof DatabaseUnavailableError ||
    (Boolean(err) &&
      typeof err === 'object' &&
      (err as { code?: unknown }).code === 'DATABASE_UNAVAILABLE')
  );
}

declare global {
  var __birrgatePgPool: Pool | undefined;
  var __birrgatePgSchemaPromise: Promise<void> | undefined;
  var __birrgateMongoClient: MongoClient | undefined;
  var __birrgateMongoDb: Db | undefined;
  var __birrgateMongoUri: string | undefined;
  var __birrgateMongoDbName: string | undefined;
  var __birrgateMongoInitPromise: Promise<Db> | undefined;
  var __birrgateFirestoreDb: FirestoreInstance | undefined;
  var __birrgateFirestoreInitPromise: Promise<FirestoreInstance | null> | undefined;
  var __birrgateFirestoreBlockedUntil: number | undefined;
  var __birrgateFirestoreLastWarnAt: number | undefined;
  var __birrgateKvWriteQueues: Map<string, Promise<void>> | undefined;
  var __birrgateKvWriteErrors: Map<string, Error> | undefined;
}

export function sanitizeDbError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  return raw.replace(
    /([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^:@/\s]+):([^@/\s]+)@/g,
    '$1$2:***@'
  );
}

export function stripOuterQuotes(value: string): string {
  return value.trim().replace(/^["']+|["']+$/g, '').trim();
}

function getConfiguredMongoUri(): string {
  const mongoUri = stripOuterQuotes(process.env.MONGODB_URI || '');
  if (mongoUri.length > 0) return mongoUri;
  const databaseUrl = stripOuterQuotes(process.env.DATABASE_URL || '');
  if (/^mongodb(\+srv)?:\/\//i.test(databaseUrl)) {
    return databaseUrl;
  }
  return '';
}

export function classifyMongoConnectionError(detail: string): string {
  if (/ssl alert number 80|tlsv1 alert internal error|ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR/i.test(detail)) {
    return 'MongoDB Atlas blocked the connection (SSL alert 80). Open MongoDB Atlas → Network Access → Add IP Address → Allow Access from Anywhere (0.0.0.0/0), wait until the status is Active, and make sure the cluster is not paused.';
  }
  if (/bad auth|authentication failed|auth failed|SCRAM/i.test(detail)) {
    return 'MongoDB authentication failed. Verify the username and password in MONGODB_URI (and URL-encode special characters like @, #, :, or %).';
  }
  if (/querySrv|ENOTFOUND|EAI_AGAIN/i.test(detail)) {
    return 'Could not resolve the MongoDB cluster hostname. Double-check MONGODB_URI.';
  }
  return 'Database connection is unavailable. Check MONGODB_URI and MongoDB Atlas Network Access settings.';
}

export function isValidMongoUri(uri: string): boolean {
  const trimmed = uri.trim();
  return /^mongodb(\+srv)?:\/\/.+/i.test(trimmed) && !/\s/.test(trimmed);
}

export function resolveMongoDbName(uri: string, explicitDbName?: string): string {
  const explicit = stripOuterQuotes(explicitDbName ?? process.env.MONGODB_DB_NAME ?? '');
  if (explicit) {
    if (explicit.length > 63 || INVALID_MONGO_DB_NAME_PATTERN.test(explicit)) {
      throw new DatabaseUnavailableError(
        'mongodb',
        'Invalid MONGODB_DB_NAME. Use 1-63 letters, numbers, hyphens, or underscores.'
      );
    }
    if (RESERVED_MONGO_DB_NAMES.has(explicit.toLowerCase())) {
      throw new DatabaseUnavailableError(
        'mongodb',
        'MONGODB_DB_NAME cannot be a reserved system database (admin, local, or config). Use "birrgate" instead.'
      );
    }
    return explicit;
  }
  try {
    const parsed = new URL(stripOuterQuotes(uri));
    const rawSegment = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
    const decoded = decodeURIComponent(rawSegment).trim();
    if (
      decoded &&
      decoded.length <= 63 &&
      !INVALID_MONGO_DB_NAME_PATTERN.test(decoded) &&
      !RESERVED_MONGO_DB_NAMES.has(decoded.toLowerCase())
    ) {
      return decoded;
    }
  } catch {
    // Fall back to default database name when URI does not contain a parseable path
  }
  return DEFAULT_MONGODB_DB_NAME;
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
  return typeof key === 'string' && VALID_KV_KEY_PATTERN.test(key);
}

export function getPersistenceBackend(): PersistenceBackend {
  if (process.env.BIRRGATE_DATA_DIR) {
    return 'none';
  }
  if (stripOuterQuotes(process.env.MONGODB_URI || '').length > 0) {
    return 'mongodb';
  }
  const databaseUrl = stripOuterQuotes(process.env.DATABASE_URL || '');
  if (databaseUrl.length > 0) {
    if (/^mongodb(\+srv)?:\/\//i.test(databaseUrl)) {
      return 'mongodb';
    }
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

export function isStrictExternalDatabase(): boolean {
  const backend = getPersistenceBackend();
  return backend === 'mongodb' || backend === 'postgres';
}

function assertValidKvKey(key: string): void {
  if (!isValidKvKey(key)) {
    throw new Error('Invalid persistence key format.');
  }
}

function parseSerializedKvValue<T>(raw: unknown): T | null {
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

function getMongoErrorCode(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'number' ? code : undefined;
}

function getMongoErrorCodeName(err: unknown): string {
  if (!err || typeof err !== 'object') return '';
  const codeName = (err as { codeName?: unknown }).codeName;
  return typeof codeName === 'string' ? codeName : '';
}

export function classifyMongoOperationError(
  operation: 'read' | 'initialization' | 'write',
  err: unknown
): string {
  const code = getMongoErrorCode(err);
  const codeName = getMongoErrorCodeName(err);
  const detail = sanitizeDbError(err);

  if (
    code === 13 ||
    codeName === 'Unauthorized' ||
    (code === 8000 && /not allowed|unauthorized|not authorized/i.test(detail)) ||
    /not authorized|not allowed to do action|unauthorized/i.test(detail)
  ) {
    return 'MongoDB user lacks permission to access the configured database. In MongoDB Atlas → Database Access, grant the user "Read and write to any database" and ensure MONGODB_DB_NAME is "birrgate" (not "admin").';
  }
  if (
    code === 79 ||
    codeName === 'UnknownReplWriteConcern' ||
    /write concern/i.test(detail)
  ) {
    return 'Invalid write concern (w=...) in MONGODB_URI. Use "w=majority" with no trailing quotes or extra characters.';
  }
  if (
    code === 13297 ||
    codeName === 'DatabaseDifferCase' ||
    /already exists with different case/i.test(detail)
  ) {
    return 'A MongoDB database already exists with different capitalization (for example, "birrgate" vs "BirrGate"). Match the exact capitalization in MONGODB_DB_NAME and MONGODB_URI to the database shown in MongoDB Atlas.';
  }
  if (
    code === 73 ||
    codeName === 'InvalidNamespace' ||
    /invalid namespace|invalid database name/i.test(detail)
  ) {
    return 'Invalid MongoDB database name. Check the path in MONGODB_URI and remove special characters from MONGODB_DB_NAME.';
  }
  if (
    code === 18 ||
    codeName === 'AuthenticationFailed' ||
    /bad auth|authentication failed|auth failed|SCRAM/i.test(detail)
  ) {
    return 'MongoDB authentication failed. Verify the username and password in MONGODB_URI (and URL-encode special characters like @, #, :, or %).';
  }
  if (
    code === 12520 ||
    (codeName === 'AtlasError' && /space quota|over quota|storage size|disk space/i.test(detail)) ||
    /space quota|exceeded.*quota|over your space quota/i.test(detail)
  ) {
    return 'MongoDB Atlas storage quota exceeded. Free up space or upgrade the cluster tier in MongoDB Atlas.';
  }
  if (
    /ssl alert number 80|tlsv1 alert internal error|ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR|querySrv|ENOTFOUND|EAI_AGAIN/i.test(
      detail
    )
  ) {
    return classifyMongoConnectionError(detail);
  }
  return `Database ${operation} failed${typeof code === 'number' ? ` (MongoDB code ${code})` : ''}. Check Render/server logs and MONGODB_URI settings.`;
}

function isMongoDuplicateKeyError(err: unknown, depth = 0): boolean {
  if (!err || typeof err !== 'object' || depth > 3) return false;
  const record = err as {
    code?: unknown;
    codeName?: unknown;
    message?: unknown;
    writeErrors?: unknown;
    cause?: unknown;
  };
  if (record.code === 11000 || record.codeName === 'DuplicateKey') {
    return true;
  }
  if (typeof record.message === 'string' && /\bE11000\b/i.test(record.message)) {
    return true;
  }
  if (
    Array.isArray(record.writeErrors) &&
    record.writeErrors.some((entry) => isMongoDuplicateKeyError(entry, depth + 1))
  ) {
    return true;
  }
  if (record.cause) {
    return isMongoDuplicateKeyError(record.cause, depth + 1);
  }
  return false;
}

function isMongoConnectionLostError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = String((err as { name?: unknown }).name || '');
  const message = String((err as { message?: unknown }).message || '');
  return (
    /Mongo(NetworkError|NetworkTimeoutError|ServerSelectionError|TopologyClosedError|NotConnectedError|PoolClearedOnNetworkError|PoolClosedError)/i.test(
      name
    ) ||
    /topology is closed|client must be connected|connection.*closed|pool.*closed|socket.*destroyed|ECONNRESET|ETIMEDOUT/i.test(
      message
    )
  );
}

function resetMongoClientIfDisconnected(err: unknown): void {
  if (!isMongoConnectionLostError(err)) return;
  const previous = globalThis.__birrgateMongoClient;
  globalThis.__birrgateMongoClient = undefined;
  globalThis.__birrgateMongoDb = undefined;
  globalThis.__birrgateMongoUri = undefined;
  globalThis.__birrgateMongoDbName = undefined;
  globalThis.__birrgateMongoInitPromise = undefined;
  if (previous) {
    void previous.close().catch(() => undefined);
  }
}

async function getMongoDb(): Promise<Db> {
  if (getPersistenceBackend() !== 'mongodb') {
    throw new DatabaseUnavailableError('none', 'MongoDB persistence is not configured.');
  }
  const uri = getConfiguredMongoUri();
  if (!isValidMongoUri(uri)) {
    throw new DatabaseUnavailableError(
      'mongodb',
      'Invalid MONGODB_URI format. Expected a mongodb:// or mongodb+srv:// connection string with no spaces or quotes.'
    );
  }
  if (uri.includes('<db_password>') || uri.includes('<password>')) {
    throw new DatabaseUnavailableError(
      'mongodb',
      'MONGODB_URI still contains a placeholder password. Replace <db_password> with your actual database user password.'
    );
  }

  const dbName = resolveMongoDbName(uri);

  if (
    globalThis.__birrgateMongoDb &&
    globalThis.__birrgateMongoUri === uri &&
    globalThis.__birrgateMongoDbName === dbName
  ) {
    return globalThis.__birrgateMongoDb;
  }

  if (
    globalThis.__birrgateMongoClient &&
    (globalThis.__birrgateMongoUri !== uri || globalThis.__birrgateMongoDbName !== dbName)
  ) {
    const previous = globalThis.__birrgateMongoClient;
    globalThis.__birrgateMongoClient = undefined;
    globalThis.__birrgateMongoDb = undefined;
    globalThis.__birrgateMongoInitPromise = undefined;
    void previous.close().catch(() => undefined);
  }

  if (!globalThis.__birrgateMongoInitPromise) {
    globalThis.__birrgateMongoInitPromise = (async () => {
      const { MongoClient } = await import('mongodb');
      const client = new MongoClient(uri, {
        maxPoolSize: 5,
        minPoolSize: 0,
        maxIdleTimeMS: IDLE_CONNECTION_TIMEOUT_MS,
        heartbeatFrequencyMS: 10_000,
        serverSelectionTimeoutMS: 10_000,
        connectTimeoutMS: 10_000,
        socketTimeoutMS: 30_000,
        retryWrites: true,
      });
      client.on('error', (err) => {
        console.warn('[BirrGate DB] MongoDB client error:', sanitizeDbError(err));
      });
      try {
        await client.connect();
        const db = client.db(dbName);
        await db.command({ ping: 1 });
        globalThis.__birrgateMongoClient = client;
        globalThis.__birrgateMongoDb = db;
        globalThis.__birrgateMongoUri = uri;
        globalThis.__birrgateMongoDbName = dbName;
        console.info(
          `[BirrGate DB] Connected to MongoDB (database: "${dbName}", collection: "${KV_COLLECTION}").`
        );
        return db;
      } catch (err) {
        await client.close().catch(() => undefined);
        globalThis.__birrgateMongoClient = undefined;
        globalThis.__birrgateMongoDb = undefined;
        globalThis.__birrgateMongoInitPromise = undefined;
        const detail = sanitizeDbError(err);
        const friendly = classifyMongoConnectionError(detail);
        console.error(`[BirrGate DB] MongoDB connection failed (${detail}). ${friendly}`);
        throw new DatabaseUnavailableError('mongodb', friendly);
      }
    })();
  }

  return globalThis.__birrgateMongoInitPromise;
}

async function getMongoCollection(): Promise<Collection<MongoKvDocument>> {
  const db = await getMongoDb();
  return db.collection<MongoKvDocument>(KV_COLLECTION);
}

async function readMongoKv<T>(key: string): Promise<T | null> {
  const collection = await getMongoCollection();
  try {
    const doc = await collection.findOne({ _id: key });
    if (!doc) return null;
    return parseSerializedKvValue<T>(doc.value);
  } catch (err) {
    resetMongoClientIfDisconnected(err);
    if (isDatabaseUnavailableError(err)) throw err;
    const code = getMongoErrorCode(err);
    const detail = sanitizeDbError(err);
    console.error(
      `[BirrGate DB] MongoDB read failed for "${key}" (db: "${collection.dbName}", code: ${code ?? 'none'}):`,
      detail
    );
    throw new DatabaseUnavailableError('mongodb', classifyMongoOperationError('read', err));
  }
}

async function seedMongoKvIfAbsent<T>(key: string, initialValue: T): Promise<T> {
  const existing = await readMongoKv<T>(key);
  if (existing !== null) {
    return existing;
  }
  const collection = await getMongoCollection();
  const serialized = JSON.stringify(initialValue);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_MONGODB_VALUE_BYTES) {
    throw new Error(`Persistence payload for "${key}" exceeds MongoDB size limit.`);
  }
  try {
    await collection.insertOne({
      _id: key,
      key,
      value: serialized,
      updatedAt: new Date(),
    });
    return initialValue;
  } catch (err) {
    resetMongoClientIfDisconnected(err);
    if (isMongoDuplicateKeyError(err)) {
      const concurrent = await readMongoKv<T>(key);
      return concurrent ?? initialValue;
    }
    if (isDatabaseUnavailableError(err)) throw err;
    const code = getMongoErrorCode(err);
    const detail = sanitizeDbError(err);
    console.error(
      `[BirrGate DB] MongoDB seed failed for "${key}" (db: "${collection.dbName}", code: ${code ?? 'none'}):`,
      detail
    );
    throw new DatabaseUnavailableError(
      'mongodb',
      classifyMongoOperationError('initialization', err)
    );
  }
}

async function writeMongoKv<T>(key: string, value: T): Promise<void> {
  const collection = await getMongoCollection();
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_MONGODB_VALUE_BYTES) {
    throw new Error(`Persistence payload for "${key}" exceeds MongoDB size limit.`);
  }
  try {
    await collection.replaceOne(
      { _id: key },
      {
        key,
        value: serialized,
        updatedAt: new Date(),
      },
      { upsert: true }
    );
  } catch (err) {
    resetMongoClientIfDisconnected(err);
    if (isDatabaseUnavailableError(err)) throw err;
    const code = getMongoErrorCode(err);
    const detail = sanitizeDbError(err);
    console.error(
      `[BirrGate DB] MongoDB write failed for "${key}" (db: "${collection.dbName}", code: ${code ?? 'none'}):`,
      detail
    );
    throw new DatabaseUnavailableError('mongodb', classifyMongoOperationError('write', err));
  }
}

export async function closeMongoClientForTests(): Promise<void> {
  const client = globalThis.__birrgateMongoClient;
  globalThis.__birrgateMongoClient = undefined;
  globalThis.__birrgateMongoDb = undefined;
  globalThis.__birrgateMongoUri = undefined;
  globalThis.__birrgateMongoDbName = undefined;
  globalThis.__birrgateMongoInitPromise = undefined;
  if (client) {
    await client.close().catch(() => undefined);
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
    console.warn(
      `[BirrGate DB] Firestore access unavailable (${sanitizeDbError(err)}). Ensure the server service account has roles/datastore.user on the Firebase project, or configure MONGODB_URI for external hosting. Using local file fallback temporarily.`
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
  return parseSerializedKvValue<T>(data.value);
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

async function getPool(): Promise<Pool | null> {
  if (getPersistenceBackend() !== 'postgres') return null;
  if (!globalThis.__birrgatePgPool) {
    const { Pool: PgPool } = await import('pg');
    const connectionString = (process.env.DATABASE_URL || '').trim();
    const config: PoolConfig = {
      connectionString,
      max: 5,
      idleTimeoutMillis: IDLE_CONNECTION_TIMEOUT_MS,
      connectionTimeoutMillis: 10_000,
    };
    if (shouldUseSsl(connectionString)) {
      config.ssl = {
        rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false',
      };
    }
    const pool = new PgPool(config);
    pool.on('error', (err) => {
      console.warn('[BirrGate DB] PostgreSQL idle pool error:', sanitizeDbError(err));
    });
    globalThis.__birrgatePgPool = pool;
  }
  return globalThis.__birrgatePgPool;
}

async function ensureSchema(): Promise<Pool | null> {
  const pool = await getPool();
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
        console.error('[BirrGate DB] PostgreSQL init failed:', sanitizeDbError(err));
        throw new DatabaseUnavailableError(
          'postgres',
          'Database connection is unavailable. Check DATABASE_URL settings.'
        );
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

function getWriteErrors(): Map<string, Error> {
  if (!globalThis.__birrgateKvWriteErrors) {
    globalThis.__birrgateKvWriteErrors = new Map<string, Error>();
  }
  return globalThis.__birrgateKvWriteErrors;
}

export async function readKvJson<T>(key: string): Promise<T | null> {
  assertValidKvKey(key);
  const backend = getPersistenceBackend();
  if (backend === 'mongodb') {
    return readMongoKv<T>(key);
  }
  if (backend === 'firestore') {
    return readFirestoreKv<T>(key);
  }
  if (backend === 'postgres') {
    const pool = await ensureSchema();
    if (!pool) return null;
    try {
      const res = await pool.query<{ value: T }>(
        'SELECT value FROM birrgate_kv WHERE key = $1 LIMIT 1',
        [key]
      );
      if (res.rows.length === 0) return null;
      return res.rows[0].value ?? null;
    } catch (err) {
      if (isDatabaseUnavailableError(err)) throw err;
      console.error(`[BirrGate DB] PostgreSQL read failed for "${key}":`, sanitizeDbError(err));
      throw new DatabaseUnavailableError('postgres', 'Database read failed.');
    }
  }
  return null;
}

export async function seedKvJsonIfAbsent<T>(key: string, initialValue: T): Promise<T> {
  assertValidKvKey(key);
  const backend = getPersistenceBackend();
  if (backend === 'mongodb') {
    return seedMongoKvIfAbsent<T>(key, initialValue);
  }
  if (backend === 'firestore') {
    return seedFirestoreKvIfAbsent<T>(key, initialValue);
  }
  if (backend === 'postgres') {
    const pool = await ensureSchema();
    if (!pool) return initialValue;
    try {
      await pool.query(
        `INSERT INTO birrgate_kv (key, value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO NOTHING`,
        [key, JSON.stringify(initialValue)]
      );
      const existing = await readKvJson<T>(key);
      return existing ?? initialValue;
    } catch (err) {
      if (isDatabaseUnavailableError(err)) throw err;
      console.error(`[BirrGate DB] PostgreSQL seed failed for "${key}":`, sanitizeDbError(err));
      throw new DatabaseUnavailableError('postgres', 'Database initialization failed.');
    }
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
  const errors = getWriteErrors();
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev
    .catch(() => undefined)
    .then(async () => {
      if (backend === 'mongodb') {
        await writeMongoKv(key, value);
        errors.delete(key);
        return;
      }
      if (backend === 'firestore') {
        await writeFirestoreKv(key, value);
        errors.delete(key);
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
      errors.delete(key);
    })
    .catch((err) => {
      console.error(
        `[BirrGate DB] Failed writing key "${key}":`,
        sanitizeDbError(err)
      );
      if (backend === 'mongodb' || backend === 'postgres') {
        errors.set(
          key,
          isDatabaseUnavailableError(err)
            ? err
            : new DatabaseUnavailableError(
                backend,
                'Database write failed. Please verify database connectivity and retry.'
              )
        );
      }
    });
  queues.set(key, next);
  void next.finally(() => {
    if (queues.get(key) === next) {
      queues.delete(key);
    }
  });
  return next;
}

export function hasPendingKvWrite(key: string): boolean {
  return getWriteQueues().has(key);
}

export async function flushKvKey(key: string): Promise<void> {
  const queues = getWriteQueues();
  const pending = queues.get(key);
  if (pending) {
    await pending;
  }
  const errors = getWriteErrors();
  const writeErr = errors.get(key);
  if (writeErr) {
    errors.delete(key);
    throw writeErr;
  }
}

export async function checkDatabaseHealth(): Promise<{
  backend: PersistenceBackend;
  connected: boolean;
  database?: string;
}> {
  const backend = getPersistenceBackend();
  if (backend === 'none') {
    return { backend, connected: true, database: 'local-file' };
  }
  if (backend === 'mongodb') {
    try {
      const db = await getMongoDb();
      await db.command({ ping: 1 });
      return { backend, connected: true, database: db.databaseName };
    } catch {
      return { backend, connected: false };
    }
  }
  if (backend === 'postgres') {
    try {
      const pool = await ensureSchema();
      if (!pool) return { backend, connected: false };
      await pool.query('SELECT 1');
      return { backend, connected: true };
    } catch {
      return { backend, connected: false };
    }
  }
  try {
    const db = await getFirestoreDb();
    if (!db) return { backend, connected: false };
    return { backend, connected: true, database: getFirebaseProjectConfig()?.firestoreDatabaseId || '(default)' };
  } catch {
    return { backend, connected: false };
  }
}
