import os from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { drizzle as drizzleNodePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { runSchemaBootstrap } from './bootstrap.ts';
import * as schema from './schema.ts';

const { Pool } = pg;

export type AppDatabase = NodePgDatabase<typeof schema>;
export type DatabaseMode = 'external_url' | 'cloud_sql' | 'pglite_local' | 'pglite_vercel_ephemeral';

declare global {
  var _postgresPool: pg.Pool | undefined;
  var _pgliteClient: unknown | undefined;
  var _samriddhiDbInstance: AppDatabase | undefined;
  var _samriddhiDbMode: DatabaseMode | undefined;
  var _samriddhiDbReadyPromise: Promise<void> | undefined;
  var _samriddhiSchemaReady: boolean | undefined;
  var _samriddhiDbError: string | undefined;
}

const getExternalConnectionString = (): string | undefined => {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.POSTGRES_URL_NON_POOLING,
  ];
  for (const candidate of candidates) {
    if (candidate && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return undefined;
};

const isServerlessEnvironment = (): boolean =>
  Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL_ENV);

const detectMode = (): DatabaseMode => {
  if (getExternalConnectionString()) return 'external_url';
  if (process.env.SQL_HOST && process.env.SQL_HOST.trim().length > 0) return 'cloud_sql';
  return isServerlessEnvironment() ? 'pglite_vercel_ephemeral' : 'pglite_local';
};

const resolvePgliteDir = (): string => {
  if (process.env.PGLITE_DATA_DIR && process.env.PGLITE_DATA_DIR.trim().length > 0) {
    return process.env.PGLITE_DATA_DIR.trim();
  }
  if (isServerlessEnvironment()) {
    return path.join(os.tmpdir(), 'samriddhi-pgdata');
  }
  return path.join(process.cwd(), '.local-pgdata');
};

export const createPool = (): pg.Pool | null => {
  const mode = detectMode();
  global._samriddhiDbMode = mode;

  if (mode === 'pglite_local' || mode === 'pglite_vercel_ephemeral') {
    return null;
  }

  if (!global._postgresPool) {
    const connectionString = getExternalConnectionString();
    const isVercel = isServerlessEnvironment();

    if (connectionString) {
      const disableSsl =
        connectionString.includes('sslmode=disable') ||
        connectionString.includes('localhost') ||
        connectionString.includes('127.0.0.1');

      global._postgresPool = new Pool({
        connectionString,
        ssl: disableSsl ? false : { rejectUnauthorized: false },
        max: isVercel ? 5 : 10,
        idleTimeoutMillis: isVercel ? 10000 : 15000,
        connectionTimeoutMillis: 15000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10000,
        allowExitOnIdle: true,
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env.SQL_HOST,
        port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        ssl: process.env.SQL_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
        max: isVercel ? 5 : 10,
        idleTimeoutMillis: isVercel ? 10000 : 15000,
        connectionTimeoutMillis: 15000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10000,
        allowExitOnIdle: true,
      });
    }
  }

  return global._postgresPool;
};

export const getPool = (): pg.Pool => {
  const pool = createPool();
  if (!pool) {
    throw new Error('No external pg.Pool is active; using embedded PGlite mode.');
  }
  return pool;
};

async function initDbInstanceAsync(): Promise<AppDatabase> {
  if (global._samriddhiDbInstance) {
    return global._samriddhiDbInstance;
  }

  const mode = detectMode();
  global._samriddhiDbMode = mode;

  if (mode === 'pglite_vercel_ephemeral') {
    console.error(
      '[SAMRIDDHI CONFIG ERROR] DATABASE_URL is required on Vercel! Running in pglite_vercel_ephemeral fallback: each serverless container uses isolated ephemeral storage and cold starts wipe data.'
    );
  }

  if (mode === 'external_url' || mode === 'cloud_sql') {
    const pool = getPool();
    global._samriddhiDbInstance = drizzleNodePg(pool, { schema });
    return global._samriddhiDbInstance;
  }

  // Lazy-load PGlite only when no external Postgres URL/host is configured
  const [{ PGlite }, { drizzle: drizzlePglite }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
  ]);

  let client: InstanceType<typeof PGlite> | undefined = global._pgliteClient as
    | InstanceType<typeof PGlite>
    | undefined;

  if (!client) {
    const dataDir = resolvePgliteDir();
    try {
      client = new PGlite(dataDir);
      await client.waitReady;
    } catch (dirErr) {
      console.warn('PGlite filesystem init failed, falling back to in-memory Postgres:', dirErr);
      client = new PGlite();
      await client.waitReady;
    }
    global._pgliteClient = client;
  } else {
    await client.waitReady;
  }

  global._samriddhiDbInstance = drizzlePglite(client, { schema }) as unknown as AppDatabase;
  return global._samriddhiDbInstance;
}

function getSyncDbInstance(): AppDatabase {
  if (global._samriddhiDbInstance) {
    return global._samriddhiDbInstance;
  }
  const mode = detectMode();
  if (mode === 'external_url' || mode === 'cloud_sql') {
    const pool = getPool();
    global._samriddhiDbInstance = drizzleNodePg(pool, { schema });
    return global._samriddhiDbInstance;
  }
  throw new Error('Database not yet initialized. Ensure ensureDatabaseReady() is awaited.');
}

export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop, receiver) {
    const instance = getSyncDbInstance();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

export const ensureDatabaseReady = async (): Promise<void> => {
  if (global._samriddhiSchemaReady && global._samriddhiDbInstance) {
    return;
  }

  if (!global._samriddhiDbReadyPromise) {
    global._samriddhiDbReadyPromise = (async () => {
      try {
        const instance = await initDbInstanceAsync();
        await runSchemaBootstrap(instance);
        global._samriddhiSchemaReady = true;
        global._samriddhiDbError = undefined;
      } catch (err: unknown) {
        global._samriddhiSchemaReady = false;
        global._samriddhiDbReadyPromise = undefined;
        global._samriddhiDbError = err instanceof Error ? err.message : String(err);
        throw err;
      }
    })();
  }

  return global._samriddhiDbReadyPromise;
};

export const getDatabaseDiagnostics = () => {
  const mode = global._samriddhiDbMode || detectMode();
  return {
    mode,
    dialect: 'postgresql',
    hostConfigured: mode === 'external_url' || mode === 'cloud_sql',
    isEphemeralFallback: mode === 'pglite_vercel_ephemeral',
    schemaReady: Boolean(global._samriddhiSchemaReady),
    lastError: global._samriddhiDbError || null,
  };
};

/**
 * Executes a callback inside a database transaction bound to transaction-local PostgreSQL RLS
 * settings (`set_config(..., true)` / `SET LOCAL`). Never sets session-level GUCs on pooled
 * pg clients, preventing cross-request tenant leakage.
 */
export async function withRlsTransaction<T>(
  context: { userId: string; role: string },
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>
): Promise<T> {
  await ensureDatabaseReady();
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.current_user_id', ${context.userId}, true), set_config('app.current_user_role', ${context.role}, true)`
    );
    return fn(tx);
  });
}

export const checkDbHealth = async (): Promise<{
  ok: boolean;
  diagnostics: ReturnType<typeof getDatabaseDiagnostics>;
}> => {
  try {
    await ensureDatabaseReady();
    await db.execute(sql`SELECT 1`);
    return {
      ok: true,
      diagnostics: getDatabaseDiagnostics(),
    };
  } catch (err) {
    global._samriddhiDbError = err instanceof Error ? err.message : String(err);
    console.error('Database healthcheck failed:', err);
    return {
      ok: false,
      diagnostics: getDatabaseDiagnostics(),
    };
  }
};
