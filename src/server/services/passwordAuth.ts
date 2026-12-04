import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { getSigningSecret } from './runtimeSecrets.ts';
import { parseCookieHeader } from './sessionAuth.ts';

export const OTP_COOKIE_NAME = 'samriddhi_otp';
export const USERNAME_REGEX = /^[a-z0-9_.-]{3,32}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Normalizes Indian / international phone inputs canonically so spacing or country prefix
 * differences between /auth/register and /auth/verify-otp never fail lookup.
 */
export function normalizeMobileNumber(raw: string): string {
  const cleaned = raw.replace(/[\s()-]+/g, '');
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^0[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned.slice(1)}`;
  }
  return cleaned;
}

/**
 * Generates candidate representations to locate legacy records stored with spaced "+91 XXXXX" formats.
 */
export function buildMobileLookupCandidates(raw: string): string[] {
  const canonical = normalizeMobileNumber(raw);
  const candidates = new Set<string>([raw.trim(), canonical]);
  if (canonical.startsWith('+91') && canonical.length === 13) {
    const ten = canonical.slice(3);
    candidates.add(ten);
    candidates.add(`+91 ${ten}`);
    candidates.add(`+91 ${ten.slice(0, 5)} ${ten.slice(5)}`);
  }
  return Array.from(candidates).filter(Boolean);
}

export async function hashPassword(password: string): Promise<string> {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, saltHex, 64, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$${saltHex}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;

  try {
    const derived = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(password, saltHex, 64, { N: 16384, r: 8, p: 1 }, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    const expectedBuf = Buffer.from(hashHex, 'hex');
    if (derived.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export async function issueOtpChallengeToken(mobile: string, codeHash: string): Promise<string> {
  const signingKey = await getSigningSecret('session');
  const exp = Math.floor(Date.now() / 1000) + 10 * 60;
  const payloadB64 = Buffer.from(JSON.stringify({ mobile, codeHash, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', signingKey).update(payloadB64).digest('base64url');
  return `samriddhi_otp.${payloadB64}.${sig}`;
}

export async function verifyOtpChallengeToken(
  token: string,
  expectedMobile: string,
  expectedCodeHash: string
): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'samriddhi_otp') return false;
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
      return false;
    }
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      mobile: string;
      codeHash: string;
      exp: number;
    };
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return false;
    }
    return (
      normalizeMobileNumber(decoded.mobile) === normalizeMobileNumber(expectedMobile) &&
      decoded.codeHash === expectedCodeHash
    );
  } catch {
    return false;
  }
}

export function setOtpChallengeCookie(req: Request, res: Response, token: string): void {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const isSecure = proto === 'https' || req.secure || process.env.VERCEL === '1';
  const cookieStr = [
    `${OTP_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=600',
    ...(isSecure ? ['Secure'] : []),
  ].join('; ');
  res.setHeader('Set-Cookie', cookieStr);
}

export function extractOtpChallengeToken(req: Request, bodyToken?: string): string | null {
  if (bodyToken && bodyToken.startsWith('samriddhi_otp.')) {
    return bodyToken;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[OTP_COOKIE_NAME] || null;
}
