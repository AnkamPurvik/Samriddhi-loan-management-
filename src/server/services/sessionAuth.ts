import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq, and } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { users, businessMemberships, institutionMembers } from '../../db/schema.ts';
import { verifyFirebaseIdToken } from '../../lib/firebase-admin.ts';
import { serverResponseCache } from './responseCache.ts';
import { getSigningSecret } from './runtimeSecrets.ts';

export const SESSION_COOKIE_NAME = 'samriddhi_session';

export interface AuthenticatedUser {
  id: string;
  firebaseUid?: string | null;
  email?: string | null;
  mobile: string;
  fullName: string;
  role: 'VENDOR' | 'LENDER_OFFICER' | 'LENDER_ADMIN' | 'PLATFORM_ADMIN';
  status: string;
  language: string;
  accessibilityPrefs: { highContrast: boolean; largeText: boolean; simplifiedMode: boolean };
  isDemo: boolean;
}

export interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
  institutionId?: string;
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function extractRequestToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  return null;
}

const shouldUseSecureCookie = (req: Request): boolean => {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (proto === 'https' || req.secure) return true;
  if (process.env.VERCEL === '1') return true;
  return false;
};

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 12}`,
  ];
  if (shouldUseSecureCookie(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (shouldUseSecureCookie(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export async function issueSessionToken(userId: string, role: string): Promise<string> {
  const signingKey = await getSigningSecret('session');
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 12; // 12h session
  const payloadB64 = Buffer.from(JSON.stringify({ sub: userId, role, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', signingKey).update(payloadB64).digest('base64url');
  return `samriddhi.${payloadB64}.${sig}`;
}

export async function verifySessionToken(
  token: string,
): Promise<{ sub: string; role: string } | null> {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'samriddhi') return null;
  const [, payloadB64, sig] = parts;
  const signingKey = await getSigningSecret('session');
  const expectedSig = crypto
    .createHmac('sha256', signingKey)
    .update(payloadB64)
    .digest('base64url');
  try {
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub: string;
      role: string;
      exp: number;
    };
    if (!decoded.sub || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { sub: decoded.sub, role: decoded.role };
  } catch {
    return null;
  }
}

export async function hashOtpCode(mobile: string, code: string): Promise<string> {
  const signingKey = await getSigningSecret('session');
  return crypto.createHmac('sha256', signingKey).update(`${mobile}:${code}`).digest('hex');
}

export const requireAuth = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const token = extractRequestToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Unauthorized: Missing Bearer token or session cookie.' });
    }

    let userId: string | null = null;
    let firebaseUid: string | null = null;

    if (token.startsWith('samriddhi.')) {
      const verified = await verifySessionToken(token);
      if (!verified) {
        return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
      }
      userId = verified.sub;
    } else {
      // Firebase ID Token verification
      const decoded = await verifyFirebaseIdToken(token);
      firebaseUid = decoded.uid;
    }

    const cacheKey = userId ? `auth:uid:${userId}` : `auth:fb:${firebaseUid}`;
    let authUser = serverResponseCache.get<AuthenticatedUser>(cacheKey);

    if (!authUser) {
      const rows = userId
        ? await db.select().from(users).where(eq(users.id, userId)).limit(1)
        : await db.select().from(users).where(eq(users.firebaseUid, firebaseUid!)).limit(1);

      if (!rows.length) {
        return res.status(401).json({ error: 'Unauthorized: User account not registered.' });
      }

      const row = rows[0];
      authUser = {
        id: row.id,
        firebaseUid: row.firebaseUid,
        email: row.email,
        mobile: row.mobile,
        fullName: row.fullName,
        role: row.role as AuthenticatedUser['role'],
        status: row.status,
        language: row.language,
        accessibilityPrefs: row.accessibilityPrefs || {
          highContrast: false,
          largeText: false,
          simplifiedMode: false,
        },
        isDemo: row.isDemo,
      };
      serverResponseCache.set(cacheKey, authUser, 30_000, [`user:${row.id}`]);
    }

    if (authUser.status === 'SUSPENDED') {
      return res.status(403).json({ error: 'Forbidden: Account is suspended.' });
    }

    req.authUser = authUser;
    return next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    return res.status(401).json({ error: 'Unauthorized: Token verification failed.' });
  }
};

export const requireRole = (...allowedRoles: AuthenticatedUser['role'][]) => {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      return res.status(403).json({
        error: `Forbidden: Role ${req.authUser.role} is not permitted for this endpoint.`,
      });
    }
    return next();
  };
};

export async function assertBusinessAccess(userId: string, businessId: string): Promise<boolean> {
  const cacheKey = `biz-access:${userId}:${businessId}`;
  const cached = serverResponseCache.get<boolean>(cacheKey);
  if (cached !== undefined) return cached;

  const membership = await db
    .select({ id: businessMemberships.id })
    .from(businessMemberships)
    .where(and(eq(businessMemberships.businessId, businessId), eq(businessMemberships.userId, userId)))
    .limit(1);
  const allowed = membership.length > 0;
  if (allowed) {
    serverResponseCache.set(cacheKey, true, 60_000, [`user:${userId}`, `biz:${businessId}`]);
  }
  return allowed;
}

export async function resolveInstitutionForUser(userId: string): Promise<string | null> {
  const cacheKey = `inst-member:${userId}`;
  const cached = serverResponseCache.get<string | null>(cacheKey);
  if (cached !== undefined) return cached;

  const rows = await db
    .select({ institutionId: institutionMembers.institutionId })
    .from(institutionMembers)
    .where(eq(institutionMembers.userId, userId))
    .limit(1);
  const instId = rows[0]?.institutionId ?? null;
  serverResponseCache.set(cacheKey, instId, 60_000, [`user:${userId}`]);
  return instId;
}
