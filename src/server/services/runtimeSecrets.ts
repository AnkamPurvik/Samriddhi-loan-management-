import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, ensureDatabaseReady, getDatabaseDiagnostics } from '../../db/index.ts';
import { systemSettings } from '../../db/schema.ts';

const cachedSecrets: Record<string, string> = {};

function getEnvSecret(kind: 'session' | 'vault'): string | null {
  const envValue =
    kind === 'session' ? process.env.SESSION_SIGNING_SECRET : process.env.VAULT_SIGNING_SECRET;
  const trimmed = (envValue || '').trim();
  if (trimmed.length >= 16 && !trimmed.startsWith('replace-with-')) {
    return trimmed;
  }
  return null;
}

export async function getSigningSecret(kind: 'session' | 'vault'): Promise<string> {
  const envSecret = getEnvSecret(kind);
  if (envSecret) {
    return envSecret;
  }

  const settingKey = `${kind}_signing_secret`;
  if (cachedSecrets[settingKey]) {
    return cachedSecrets[settingKey];
  }

  const diagnostics = getDatabaseDiagnostics();
  const isStrictProduction =
    process.env.NODE_ENV === 'production' &&
    (diagnostics.hostConfigured || process.env.VERCEL_ENV === 'production');

  if (isStrictProduction) {
    const varName = kind === 'session' ? 'SESSION_SIGNING_SECRET' : 'VAULT_SIGNING_SECRET';
    throw new Error(
      `FATAL: ${varName} (minimum 16 characters, non-placeholder) is required in production.`
    );
  }

  // Non-production ephemeral container without shared Postgres: derive from Vercel deployment
  // secret or generate cryptographically random process secret (never a static constant literal).
  if (diagnostics.isEphemeralFallback) {
    const runtimeSalt = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA;
    const ephemeralSecret = runtimeSalt
      ? crypto.createHmac('sha256', runtimeSalt).update(`samriddhi:${kind}`).digest('hex')
      : crypto.randomBytes(32).toString('hex');
    cachedSecrets[settingKey] = ephemeralSecret;
    return ephemeralSecret;
  }

  await ensureDatabaseReady();
  const existing = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, settingKey))
    .limit(1);

  if (existing[0]?.value) {
    cachedSecrets[settingKey] = existing[0].value;
    return existing[0].value;
  }

  const generated = crypto.randomBytes(32).toString('hex');
  await db
    .insert(systemSettings)
    .values({ key: settingKey, value: generated })
    .onConflictDoNothing();

  const confirmed = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, settingKey))
    .limit(1);

  const resolved = confirmed[0]?.value || generated;
  cachedSecrets[settingKey] = resolved;
  return resolved;
}
