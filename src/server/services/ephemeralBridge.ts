import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { eq, inArray } from 'drizzle-orm';
import { db, getDatabaseDiagnostics } from '../../db/index.ts';
import { businessMemberships, businesses, users, vendors } from '../../db/schema.ts';
import {
  appendSetCookie,
  buildMobileLookupCandidates,
  normalizeEmail,
  normalizeMobileNumber,
  normalizeUsername,
  parseCookieHeader,
  shouldUseSecureCookie,
} from './passwordAuth.ts';
import { getSigningSecret } from './runtimeSecrets.ts';
import { ensureDefaultExpenseCategoriesSeeded } from './seedService.ts';

export const EPHEMERAL_ACCOUNT_COOKIE = 'samriddhi_ephemeral_acct';
const MAX_EPHEMERAL_ACCOUNTS = 3;

export interface EphemeralBusinessSnapshot {
  id: string;
  vendorId: string;
  businessName: string;
  businessType: string;
  location: string;
  operatingDaysPerWeek: number;
  operatingDays: string[];
  operatingYears: number;
  openingCashPaise: number;
  openingBankPaise: number;
  openingDate: string;
  cashReservedPaise: number;
}

export interface EphemeralVendorSnapshot {
  id: string;
  onboardingStatus: string;
  householdTrackingOptIn: boolean;
  badgeCode: string | null;
}

export interface EphemeralAccountSnapshot {
  id: string;
  username: string | null;
  email: string | null;
  mobile: string;
  fullName: string;
  passwordHash: string | null;
  role: 'VENDOR' | 'LENDER_OFFICER' | 'LENDER_ADMIN';
  language: string;
  vendor: EphemeralVendorSnapshot | null;
  businesses: EphemeralBusinessSnapshot[];
  updatedAt: number;
}

async function signPayload(payloadB64: string): Promise<string> {
  const secret = await getSigningSecret('session');
  return crypto.createHmac('sha256', secret).update(`ephemeral:${payloadB64}`).digest('base64url');
}

async function readSnapshotsFromCookie(req: Request): Promise<EphemeralAccountSnapshot[]> {
  if (!getDatabaseDiagnostics().isEphemeralFallback) {
    return [];
  }
  const rawCookie = parseCookieHeader(req.headers.cookie)[EPHEMERAL_ACCOUNT_COOKIE];
  if (!rawCookie) return [];

  const parts = rawCookie.split('.');
  if (parts.length !== 3 || parts[0] !== 'ephem') return [];

  const [, payloadB64, sig] = parts;
  const expectedSig = await signPayload(payloadB64);

  try {
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return [];
    }
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      accounts?: EphemeralAccountSnapshot[];
    };
    if (!Array.isArray(decoded.accounts)) return [];
    // Never allow PLATFORM_ADMIN escalation via client cookie bridge
    return decoded.accounts.filter(
      (acct) =>
        acct &&
        typeof acct.id === 'string' &&
        (acct.role === 'VENDOR' || acct.role === 'LENDER_OFFICER' || acct.role === 'LENDER_ADMIN')
    );
  } catch {
    return [];
  }
}

export async function syncEphemeralAccountCookie(
  req: Request,
  res: Response,
  userId: string
): Promise<void> {
  if (!getDatabaseDiagnostics().isEphemeralFallback) {
    return;
  }

  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRow || userRow.isDemo || userRow.role === 'PLATFORM_ADMIN') {
    return;
  }

  const role =
    userRow.role === 'LENDER_OFFICER' || userRow.role === 'LENDER_ADMIN'
      ? userRow.role
      : ('VENDOR' as const);

  const [vendorRow] = await db.select().from(vendors).where(eq(vendors.userId, userId)).limit(1);
  const memberships = await db
    .select({ businessId: businessMemberships.businessId })
    .from(businessMemberships)
    .where(eq(businessMemberships.userId, userId));

  const businessRows =
    memberships.length > 0
      ? await db
          .select()
          .from(businesses)
          .where(inArray(businesses.id, memberships.map((m) => m.businessId)))
      : [];

  const snapshot: EphemeralAccountSnapshot = {
    id: userRow.id,
    username: userRow.username ?? null,
    email: userRow.email ?? null,
    mobile: userRow.mobile,
    fullName: userRow.fullName,
    passwordHash: userRow.passwordHash ?? null,
    role,
    language: userRow.language || 'en',
    vendor: vendorRow
      ? {
          id: vendorRow.id,
          onboardingStatus: vendorRow.onboardingStatus,
          householdTrackingOptIn: vendorRow.householdTrackingOptIn,
          badgeCode: vendorRow.badgeCode ?? null,
        }
      : null,
    businesses: businessRows.map((b) => ({
      id: b.id,
      vendorId: b.vendorId,
      businessName: b.businessName,
      businessType: b.businessType,
      location: b.location,
      operatingDaysPerWeek: b.operatingDaysPerWeek,
      operatingDays: b.operatingDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      operatingYears: b.operatingYears,
      openingCashPaise: b.openingCashPaise,
      openingBankPaise: b.openingBankPaise,
      openingDate: b.openingDate || new Date().toISOString().slice(0, 10),
      cashReservedPaise: b.cashReservedPaise,
    })),
    updatedAt: Date.now(),
  };

  const existing = await readSnapshotsFromCookie(req);
  const nextList = [snapshot, ...existing.filter((a) => a.id !== snapshot.id)].slice(
    0,
    MAX_EPHEMERAL_ACCOUNTS
  );

  const payloadB64 = Buffer.from(JSON.stringify({ accounts: nextList })).toString('base64url');
  const sig = await signPayload(payloadB64);
  const token = `ephem.${payloadB64}.${sig}`;

  const cookieParts = [
    `${EPHEMERAL_ACCOUNT_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 7}`,
    ...(shouldUseSecureCookie(req) ? ['Secure'] : []),
  ];
  appendSetCookie(res, cookieParts.join('; '));
}

export async function rehydrateEphemeralAccountFromCookie(
  req: Request,
  criteria: { userId?: string; identifier?: string; mobileCandidates?: string[] }
): Promise<typeof users.$inferSelect | null> {
  if (!getDatabaseDiagnostics().isEphemeralFallback) {
    return null;
  }

  const snapshots = await readSnapshotsFromCookie(req);
  if (snapshots.length === 0) return null;

  const normIdentifier = criteria.identifier ? normalizeEmail(criteria.identifier) : null;
  const normUsername = criteria.identifier ? normalizeUsername(criteria.identifier) : null;
  const mobileSet = new Set(
    (criteria.mobileCandidates || []).map((m) => normalizeMobileNumber(m))
  );

  const matched = snapshots.find((snap) => {
    if (criteria.userId && snap.id === criteria.userId) return true;
    if (normIdentifier && snap.email && normalizeEmail(snap.email) === normIdentifier) return true;
    if (normUsername && snap.username && normalizeUsername(snap.username) === normUsername) {
      return true;
    }
    if (mobileSet.size > 0 && snap.mobile) {
      const candidates = buildMobileLookupCandidates(snap.mobile);
      if (candidates.some((c) => mobileSet.has(normalizeMobileNumber(c)))) return true;
    }
    return false;
  });

  if (!matched) return null;

  await ensureDefaultExpenseCategoriesSeeded();

  await db
    .insert(users)
    .values({
      id: matched.id,
      username: matched.username,
      email: matched.email,
      passwordHash: matched.passwordHash,
      mobile: matched.mobile || '',
      fullName: matched.fullName,
      role: matched.role,
      status: 'ACTIVE',
      language: matched.language || 'en',
      isDemo: false,
    })
    .onConflictDoNothing();

  if (matched.vendor) {
    await db
      .insert(vendors)
      .values({
        id: matched.vendor.id,
        userId: matched.id,
        onboardingStatus: matched.vendor.onboardingStatus || 'PENDING',
        householdTrackingOptIn: Boolean(matched.vendor.householdTrackingOptIn),
        badgeCode: matched.vendor.badgeCode || 'VND',
        isDemo: false,
      })
      .onConflictDoNothing();
  }

  for (const biz of matched.businesses || []) {
    await db
      .insert(businesses)
      .values({
        id: biz.id,
        vendorId: biz.vendorId,
        businessName: biz.businessName,
        businessType: biz.businessType,
        location: biz.location,
        operatingDaysPerWeek: biz.operatingDaysPerWeek,
        operatingDays: biz.operatingDays,
        operatingYears: biz.operatingYears,
        openingCashPaise: biz.openingCashPaise,
        openingBankPaise: biz.openingBankPaise,
        openingDate: biz.openingDate || new Date().toISOString().slice(0, 10),
        cashReservedPaise: biz.cashReservedPaise,
        isDemo: false,
      })
      .onConflictDoNothing();

    await db
      .insert(businessMemberships)
      .values({
        businessId: biz.id,
        userId: matched.id,
        memberRole: 'OWNER',
      })
      .onConflictDoNothing();
  }

  const [row] = await db.select().from(users).where(eq(users.id, matched.id)).limit(1);
  return row ?? null;
}
