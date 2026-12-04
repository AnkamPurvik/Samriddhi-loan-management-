import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, ensureDatabaseReady, getDatabaseDiagnostics } from '../../db/index.ts';
import { systemSettings } from '../../db/schema.ts';
import firebaseConfig from '../../../firebase-applet-config.json' with { type: 'json' };

const cachedSecrets: Record<string, string> = {};

const deriveFallbackSeed = (kind: 'session' | 'vault'): string => {
  const material =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SQL_PASSWORD ||
    process.env.FIREBASE_PROJECT_ID ||
    firebaseConfig.projectId ||
    process.env.VERCEL_PROJECT_ID ||
    'samriddhi-default-ephemeral-seed-v1';
  return crypto.createHash('sha256').update(`${kind}:${material}`).digest('hex');
};

export async function getSigningSecret(kind: 'session' | 'vault'): Promise<string> {
  const envValue =
    kind === 'session' ? process.env.SESSION_SIGNING_SECRET : process.env.VAULT_SIGNING_SECRET;
  if (envValue && envValue.trim().length >= 16) {
    return envValue.trim();
  }

  const settingKey = `${kind}_signing_secret`;
  if (cachedSecrets[settingKey]) {
    return cachedSecrets[settingKey];
  }

  // On ephemeral Vercel containers (no shared Postgres DATABASE_URL), deriving a
  // consistent project secret prevents sibling containers from rejecting each other's
  // session cookies / OTP challenge tokens with 401.
  if (getDatabaseDiagnostics().isEphemeralFallback) {
    const ephemeralSecret = deriveFallbackSeed(kind);
    cachedSecrets[settingKey] = ephemeralSecret;
    return ephemeralSecret;
  }

  try {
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
  } catch {
    return deriveFallbackSeed(kind);
  }
}
