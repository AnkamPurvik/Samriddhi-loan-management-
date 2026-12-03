import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle as drizzleNodePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import pg from 'pg';
import { runSchemaBootstrap } from './bootstrap.ts';
import * as schema from './schema.ts';

const { Pool } = pg;

export type AppDatabase = NodePgDatabase<typeof schema>;
export type DatabaseMode = 'external_url' | 'cloud_sql' | 'pglite_local' | 'pglite_vercel_ephemeral';

declare global {
  // eslint-disable-next-line no-var
  var _postgresPool: pg.Pool | undefined;
  // eslint-disable-next-line no-var
  var _pgliteClient: PGlite | undefined;
  // eslint-disable-next-line no-var
  var _samriddhiDbInstance: AppDatabase | undefined;
  // eslint-disable-next-line no-var
  var _samriddhiDbMode: DatabaseMode | undefined;
  // eslint-disable-next-line no-var
  var _samriddhiDbReadyPromise: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var _samriddhiSchemaReady: boolean | undefined;
  // eslint-disable-next-line no-var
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
    return '/tmp/samriddhi-pgdata';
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

const getOrCreatePglite = (): PGlite => {
  if (!global._pgliteClient) {
    const dataDir = resolvePgliteDir();
    global._pgliteClient = new PGlite(dataDir);
  }
  return global._pgliteClient;
};

const getOrCreateDb = (): AppDatabase => {
  if (global._samriddhiDbInstance) {
    return global._samriddhiDbInstance;
  }

  const mode = detectMode();
  global._samriddhiDbMode = mode;

  if (mode === 'pglite_local' || mode === 'pglite_vercel_ephemeral') {
    const pglite = getOrCreatePglite();
    // PGlite implements the full PostgreSQL wire semantics and Drizzle query interface.
    global._samriddhiDbInstance = drizzlePglite(pglite, { schema }) as unknown as AppDatabase;
  } else {
    const pool = getPool();
    global._samriddhiDbInstance = drizzleNodePg(pool, { schema });
  }

  return global._samriddhiDbInstance;
};

export const db: AppDatabase = getOrCreateDb();

export const ensureDatabaseReady = async (): Promise<void> => {
  if (global._samriddhiSchemaReady) {
    return;
  }

  if (!global._samriddhiDbReadyPromise) {
    global._samriddhiDbReadyPromise = (async () => {
      try {
        const mode = global._samriddhiDbMode || detectMode();
        if ((mode === 'pglite_local' || mode === 'pglite_vercel_ephemeral') && global._pgliteClient) {
          await global._pgliteClient.waitReady;
        }
        await runSchemaBootstrap(db);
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

export const checkDbHealth = async (): Promise<{ ok: boolean; diagnostics: ReturnType<typeof getDatabaseDiagnostics> }> => {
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
