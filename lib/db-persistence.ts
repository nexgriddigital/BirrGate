import { Pool, type PoolConfig } from 'pg';

declare global {
  var __birrgatePgPool: Pool | undefined;
  var __birrgatePgSchemaPromise: Promise<void> | undefined;
  var __birrgateKvWriteQueues: Map<string, Promise<void>> | undefined;
}

export function isDatabasePersistenceEnabled(): boolean {
  if (process.env.BIRRGATE_DATA_DIR) {
    return false;
  }
  const url = (process.env.DATABASE_URL || '').trim();
  return url.length > 0;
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
  if (!isDatabasePersistenceEnabled()) return null;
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
  const pool = await ensureSchema();
  if (!pool) return null;
  const res = await pool.query<{ value: T }>(
    'SELECT value FROM birrgate_kv WHERE key = $1 LIMIT 1',
    [key]
  );
  if (res.rows.length === 0) return null;
  return res.rows[0].value ?? null;
}

export async function seedKvJsonIfAbsent<T>(key: string, initialValue: T): Promise<T> {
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

export function enqueueKvWrite<T>(key: string, value: T): Promise<void> {
  if (!isDatabasePersistenceEnabled()) {
    return Promise.resolve();
  }
  const queues = getWriteQueues();
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev
    .catch(() => undefined)
    .then(async () => {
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
      console.error(`[BirrGate DB] Failed writing key "${key}":`, err instanceof Error ? err.message : err);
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
