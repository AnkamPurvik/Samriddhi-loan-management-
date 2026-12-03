import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db, ensureDatabaseReady } from '../../db/index.ts';
import { authorizedAdmins } from '../../db/schema.ts';

export function normalizeAdminEmail(email: string | null | undefined): string {
  return String(email || '').trim().toLowerCase();
}

export function getEnvAuthorizedAdminEmails(): string[] {
  const raw = process.env.ADMIN_ALLOWED_EMAILS || '';
  return raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.includes('@'));
}

export async function isAuthorizedAdminEmail(email: string | null | undefined): Promise<boolean> {
  const normalized = normalizeAdminEmail(email);
  if (!normalized || !normalized.includes('@')) {
    return false;
  }

  if (getEnvAuthorizedAdminEmails().includes(normalized)) {
    return true;
  }

  await ensureDatabaseReady();
  const rows = await db
    .select({ id: authorizedAdmins.id })
    .from(authorizedAdmins)
    .where(and(eq(authorizedAdmins.email, normalized), eq(authorizedAdmins.isActive, true)))
    .limit(1);

  return rows.length > 0;
}

export async function hasAnyAuthorizedAdminAllowlist(): Promise<boolean> {
  if (getEnvAuthorizedAdminEmails().length > 0) {
    return true;
  }
  await ensureDatabaseReady();
  const rows = await db
    .select({ id: authorizedAdmins.id })
    .from(authorizedAdmins)
    .where(eq(authorizedAdmins.isActive, true))
    .limit(1);
  return rows.length > 0;
}

export function isAdminAccessKeyConfigured(): boolean {
  return Boolean(process.env.ADMIN_ACCESS_KEY && process.env.ADMIN_ACCESS_KEY.trim().length >= 8);
}

export function verifyAdminAccessKey(providedKey: string): boolean {
  const configured = process.env.ADMIN_ACCESS_KEY;
  if (!configured || configured.trim().length < 8) {
    return false;
  }
  const providedBuf = Buffer.from(providedKey.trim(), 'utf8');
  const configuredBuf = Buffer.from(configured.trim(), 'utf8');
  if (providedBuf.length !== configuredBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, configuredBuf);
}
