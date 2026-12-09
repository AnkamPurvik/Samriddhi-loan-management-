import express from 'express';
const { Router } = express;
import { z } from 'zod';
import { eq, desc, and, inArray, or } from 'drizzle-orm';
import crypto from 'crypto';
import { db } from '../../db/index.ts';
import {
  users,
  otpVerifications,
  vendors,
  businesses,
  businessMemberships,
  institutionMembers,
  institutions,
  notifications,
  auditLogs,
  dataSources,
  authorizedAdmins,
  supportTickets,
} from '../../db/schema.ts';
import { verifyFirebaseIdToken } from '../../lib/firebase-admin.ts';
import {
  requireAuth,
  issueSessionToken,
  verifySessionToken,
  extractRequestToken,
  hashOtpCode,
  assertBusinessAccess,
  setSessionCookie,
  clearSessionCookie,
  resolveUserWithEphemeralFallback,
  type AuthedRequest,
} from '../services/sessionAuth.ts';
import {
  isAuthorizedAdminEmail,
  hasAnyAuthorizedAdminAllowlist,
  isAdminAccessKeyConfigured,
  verifyAdminAccessKey,
  normalizeAdminEmail,
} from '../services/adminAccess.ts';
import {
  USERNAME_REGEX,
  buildMobileLookupCandidates,
  extractOtpChallengeToken,
  hashPassword,
  issueOtpChallengeToken,
  normalizeEmail,
  normalizeMobileNumber,
  normalizeUsername,
  setOtpChallengeCookie,
  verifyOtpChallengeToken,
  verifyPassword,
} from '../services/passwordAuth.ts';
import { serverResponseCache } from '../services/responseCache.ts';
import {
  rehydrateEphemeralAccountFromCookie,
  syncEphemeralAccountCookie,
} from '../services/ephemeralBridge.ts';
import { DEMO_MOBILES, ensureDemoDataSeeded } from '../services/seedService.ts';
import { rupeesToPaise } from '../engine/financialEngine.ts';
import { recomputeBusinessIntelligence } from '../worker/outboxWorker.ts';

export const authAndBusinessRouter = Router();

async function issueAuthenticatedSessionResponse(
  req: Parameters<typeof setSessionCookie>[0],
  res: Parameters<typeof setSessionCookie>[1],
  userId: string,
  role: string,
  statusCode = 200
) {
  const token = await issueSessionToken(userId, role);
  setSessionCookie(req, res, token);
  await syncEphemeralAccountCookie(req, res, userId);
  const session = await buildSessionPayload(userId);
  return res.status(statusCode).json({ token, ...session });
}

// Helper to load complete authenticated session payload
async function buildSessionPayload(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return null;

  const [vendor] = await db.select().from(vendors).where(eq(vendors.userId, userId)).limit(1);

  const memberships = await db
    .select()
    .from(businessMemberships)
    .where(eq(businessMemberships.userId, userId));

  const businessIds = memberships.map((m) => m.businessId);
  const userBusinesses =
    businessIds.length > 0
      ? await db
          .select()
          .from(businesses)
          .where(inArray(businesses.id, businessIds))
          .orderBy(businesses.createdAt)
      : [];

  const [instMember] = await db
    .select()
    .from(institutionMembers)
    .where(eq(institutionMembers.userId, userId))
    .limit(1);

  let institution = null;
  if (instMember) {
    const [instRow] = await db
      .select()
      .from(institutions)
      .where(eq(institutions.id, instMember.institutionId))
      .limit(1);
    institution = instRow || null;
  }

  return {
    user: {
      id: user.id,
      username: user.username || null,
      email: user.email,
      mobile: user.mobile,
      fullName: user.fullName,
      role: user.role,
      status: user.status,
      language: user.language,
      accessibilityPrefs: user.accessibilityPrefs || {
        highContrast: false,
        largeText: false,
        simplifiedMode: false,
      },
      isDemo: user.isDemo,
    },
    vendor: vendor || null,
    businesses: userBusinesses,
    institutionMember: instMember || null,
    institution,
  };
}

// 1. POST /api/v1/auth/register (Onboarding Step 1: Mobile -> Pending Verification + OTP)
const registerSchema = z.object({
  mobile: z.string().trim().min(8).max(20),
});

authAndBusinessRouter.post('/auth/register', async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid mobile number is required.' });
    }
    const digitsOnly = parsed.data.mobile.replace(/\D/g, '');
    if (digitsOnly.length < 10) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }
    const canonicalMobile = normalizeMobileNumber(parsed.data.mobile);
    const lookupList = buildMobileLookupCandidates(parsed.data.mobile);

    const otpCode = String(crypto.randomInt(100000, 999999));
    const codeHash = await hashOtpCode(canonicalMobile, otpCode);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await db.insert(otpVerifications).values({
      mobile: canonicalMobile,
      codeHash,
      demoCodePreview: otpCode,
      expiresAt,
    });

    // Ensure pending user record exists
    const existing = await db
      .select()
      .from(users)
      .where(inArray(users.mobile, lookupList))
      .limit(1);
    if (existing.length === 0) {
      await db.insert(users).values({
        mobile: canonicalMobile,
        fullName: 'New Vendor',
        role: 'VENDOR',
        status: 'PENDING_VERIFICATION',
        language: 'en',
      });
    }

    // Issue stateless HMAC OTP challenge token so multi-container serverless deploys verify reliably
    const otpChallengeToken = await issueOtpChallengeToken(canonicalMobile, codeHash);
    setOtpChallengeCookie(req, res, otpChallengeToken);

    return res.status(201).json({
      status: 'OTP_SENT',
      mobile: canonicalMobile,
      // MVP simulated OTP provider adapter returns preview code so user can verify seamlessly
      simulatedOtpCode: otpCode,
      otpChallengeToken,
      expiresInSeconds: 600,
    });
  } catch (err) {
    console.error('auth/register error:', err);
    return res.status(500).json({ error: 'Could not start mobile registration.' });
  }
});

// 2. POST /api/v1/auth/verify-otp (Onboarding Step 2: Verify code -> Create session)
const verifyOtpSchema = z.object({
  mobile: z.string().trim().min(8).max(20),
  code: z.string().trim().length(6),
  otpChallengeToken: z.string().optional(),
});

authAndBusinessRouter.post('/auth/verify-otp', async (req, res) => {
  try {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Mobile number and 6-digit OTP code are required.' });
    }
    const { mobile, code, otpChallengeToken } = parsed.data;
    const canonicalMobile = normalizeMobileNumber(mobile);
    const lookupList = buildMobileLookupCandidates(mobile);
    const expectedHash = await hashOtpCode(canonicalMobile, code);

    const otpRows = await db
      .select()
      .from(otpVerifications)
      .where(inArray(otpVerifications.mobile, lookupList))
      .orderBy(desc(otpVerifications.createdAt))
      .limit(1);

    const latestOtp = otpRows[0];
    let verifiedViaDb = false;

    if (latestOtp && latestOtp.expiresAt.getTime() >= Date.now()) {
      const legacyHash =
        latestOtp.mobile !== canonicalMobile ? await hashOtpCode(latestOtp.mobile, code) : null;
      if (latestOtp.codeHash === expectedHash || (legacyHash && latestOtp.codeHash === legacyHash)) {
        verifiedViaDb = true;
      } else {
        return res.status(401).json({ error: 'Invalid verification code.' });
      }
    } else {
      // Serverless multi-container fallback via HMAC-signed challenge cookie/token
      const challengeToken = extractOtpChallengeToken(req, otpChallengeToken);
      const challengeOk =
        challengeToken &&
        (await verifyOtpChallengeToken(challengeToken, canonicalMobile, expectedHash));
      if (!challengeOk) {
        return res.status(latestOtp ? 400 : 401).json({
          error: latestOtp
            ? 'OTP expired. Please request a new code.'
            : 'Invalid or expired OTP session. Please request a new code.',
        });
      }
    }

    if (verifiedViaDb && latestOtp) {
      await db
        .update(otpVerifications)
        .set({ verifiedAt: new Date() })
        .where(eq(otpVerifications.id, latestOtp.id));
    }

    let [user] = await db
      .select()
      .from(users)
      .where(inArray(users.mobile, lookupList))
      .limit(1);
    if (!user) {
      user =
        (await rehydrateEphemeralAccountFromCookie(req, { mobileCandidates: lookupList })) ??
        undefined!;
    }
    if (!user) {
      [user] = await db
        .insert(users)
        .values({
          mobile: canonicalMobile,
          fullName: 'New Vendor',
          role: 'VENDOR',
          status: 'ACTIVE',
          language: 'en',
        })
        .returning();
    } else if (user.status === 'PENDING_VERIFICATION') {
      [user] = await db
        .update(users)
        .set({ status: 'ACTIVE', mobile: canonicalMobile, updatedAt: new Date() })
        .where(eq(users.id, user.id))
        .returning();
    }

    return await issueAuthenticatedSessionResponse(req, res, user.id, user.role, 200);
  } catch (err) {
    console.error('auth/verify-otp error:', err);
    return res.status(500).json({ error: 'Failed to verify OTP.' });
  }
});

// 2b. POST /api/v1/auth/signup (Create fresh account with Full Name, Username, Email & Password)
const credentialSignupSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required (min 2 chars).').max(120),
  username: z
    .string()
    .trim()
    .transform((v) => v.toLowerCase())
    .refine(
      (v) => USERNAME_REGEX.test(v),
      'Username must be 3–32 characters using lowercase letters, numbers, "_", ".", or "-".'
    ),
  email: z.string().trim().email('Valid email address is required.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128)
    .refine(
      (p) => /[A-Za-z]/.test(p) && /\d/.test(p),
      'Password must include at least one letter and one number.'
    ),
  mobile: z.string().trim().max(20).optional().or(z.literal('')),
  role: z.enum(['VENDOR', 'LENDER_OFFICER']).default('VENDOR'),
});

authAndBusinessRouter.post('/auth/signup', async (req, res) => {
  try {
    const parsed = credentialSignupSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstMsg = parsed.error.issues[0]?.message || 'Invalid signup fields.';
      return res.status(400).json({ error: firstMsg });
    }

    const username = normalizeUsername(parsed.data.username);
    const email = normalizeEmail(parsed.data.email);
    const fullName = parsed.data.fullName.trim();
    const mobileRaw = (parsed.data.mobile || '').trim();
    const mobile = mobileRaw.length >= 8 ? normalizeMobileNumber(mobileRaw) : '';

    const existing = await db
      .select({ id: users.id, username: users.username, email: users.email })
      .from(users)
      .where(or(eq(users.username, username), eq(users.email, email)));

    if (existing.some((u) => (u.username || '').toLowerCase() === username)) {
      return res.status(409).json({ error: `Username "${username}" is already taken.` });
    }
    if (existing.some((u) => (u.email || '').toLowerCase() === email)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await hashPassword(parsed.data.password);

    const [createdUser] = await db
      .insert(users)
      .values({
        username,
        email,
        passwordHash,
        mobile,
        fullName,
        role: parsed.data.role,
        status: 'ACTIVE',
        language: 'en',
        isDemo: false,
      })
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: createdUser.id,
      actorName: createdUser.fullName,
      actorRole: createdUser.role,
      action: 'USER_CREDENTIAL_SIGNUP',
      entityType: 'USER',
      entityId: createdUser.id,
      metadata: { username, email, role: createdUser.role },
    });

    return await issueAuthenticatedSessionResponse(req, res, createdUser.id, createdUser.role, 201);
  } catch (err) {
    console.error('auth/signup error:', err);
    return res.status(500).json({ error: 'Failed to create account.' });
  }
});

// 2c. POST /api/v1/auth/login (Sign in with Username OR Email + Password)
const credentialLoginSchema = z.object({
  identifier: z.string().trim().min(2, 'Email or username is required.').max(120),
  password: z.string().min(1, 'Password is required.').max(128),
});

authAndBusinessRouter.post('/auth/login', async (req, res) => {
  try {
    const parsed = credentialLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Email or username and password are required.' });
    }

    const identifier = parsed.data.identifier.trim().toLowerCase();
    let matches = await db
      .select()
      .from(users)
      .where(or(eq(users.email, identifier), eq(users.username, identifier)))
      .limit(2);

    if (matches.length === 0) {
      const hydrated = await rehydrateEphemeralAccountFromCookie(req, { identifier });
      if (hydrated) {
        matches = [hydrated];
      }
    }

    const user = matches.find((u) => Boolean(u.passwordHash)) || matches[0];
    if (!user) {
      return res.status(401).json({ error: 'Invalid username/email or password.' });
    }
    if (user.status === 'SUSPENDED') {
      return res.status(403).json({ error: 'This account is suspended. Contact platform support.' });
    }
    if (!user.passwordHash) {
      return res.status(401).json({
        error:
          'This account has no password set yet. Sign in using Google Sign-In or Mobile OTP instead.',
      });
    }

    const passwordOk = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!passwordOk) {
      return res.status(401).json({ error: 'Invalid username/email or password.' });
    }

    if (user.role === 'PLATFORM_ADMIN') {
      return res.status(403).json({
        error: 'Administrator accounts must sign in through the Authorized Admin Portal (/admin/login).',
      });
    }

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'USER_CREDENTIAL_LOGIN',
      entityType: 'USER',
      entityId: user.id,
    });

    return await issueAuthenticatedSessionResponse(req, res, user.id, user.role, 200);
  } catch (err) {
    console.error('auth/login error:', err);
    return res.status(500).json({ error: 'Login failed.' });
  }
});

// 3. POST /api/v1/auth/firebase-session (Hybrid Google Auth sign-in -> PostgreSQL user sync)
const firebaseSessionSchema = z.object({
  idToken: z.string().min(20),
  preferredRole: z.enum(['VENDOR', 'LENDER_OFFICER', 'PLATFORM_ADMIN']).optional(),
});

authAndBusinessRouter.post('/auth/firebase-session', async (req, res) => {
  try {
    const parsed = firebaseSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid Firebase ID token is required.' });
    }

    const decoded = await verifyFirebaseIdToken(parsed.data.idToken);
    const uid = decoded.uid;
    const rawEmail = decoded.email || '';
    const email = rawEmail ? normalizeAdminEmail(rawEmail) : `${uid}@samriddhi.local`;
    const fullName = decoded.name || email.split('@')[0] || 'Samriddhi User';
    const requestedRole = parsed.data.preferredRole || 'VENDOR';

    // Strict admin gate: public users NEVER self-enroll or elevate into PLATFORM_ADMIN
    if (requestedRole === 'PLATFORM_ADMIN') {
      const emailVerified = Boolean(decoded.email_verified);
      const isAllowed = emailVerified && (await isAuthorizedAdminEmail(rawEmail));
      if (!isAllowed) {
        await db.insert(auditLogs).values({
          actorUserId: null,
          actorName: fullName,
          actorRole: 'ANONYMOUS',
          action: 'ADMIN_LOGIN_DENIED',
          entityType: 'SECURITY',
          entityId: rawEmail || uid,
          isPrivilegedAccess: true,
          privilegedReason: 'Unauthorized Google Admin sign-in attempt',
          metadata: { email: rawEmail || null, emailVerified, uid },
        });
        return res.status(403).json({
          error:
            'Access denied: Your Google account is not on the authorized Platform Admin allowlist.',
        });
      }
    }

    // Upsert user safely on firebaseUid — fresh accounts start clean with zero dummy mobile/institution data
    const existing = await db.select().from(users).where(eq(users.firebaseUid, uid)).limit(1);
    let user = existing[0];

    if (!user) {
      const [inserted] = await db
        .insert(users)
        .values({
          firebaseUid: uid,
          email,
          mobile: '',
          fullName,
          role: requestedRole,
          status: 'ACTIVE',
          language: 'en',
          isDemo: false,
        })
        .onConflictDoUpdate({
          target: users.firebaseUid,
          set: { email, updatedAt: new Date() },
        })
        .returning();
      user = inserted;

      if (requestedRole === 'PLATFORM_ADMIN') {
        await db.insert(auditLogs).values({
          actorUserId: user.id,
          actorName: user.fullName,
          actorRole: 'PLATFORM_ADMIN',
          action: 'ADMIN_LOGIN_GRANTED',
          entityType: 'SECURITY',
          entityId: email,
          isPrivilegedAccess: true,
          privilegedReason: 'Authorized Google Admin sign-in',
        });
      }
    } else if (parsed.data.preferredRole && parsed.data.preferredRole !== user.role) {
      // Allow switching between VENDOR and LENDER_OFFICER (and PLATFORM_ADMIN only if already authorized)
      if (parsed.data.preferredRole === 'PLATFORM_ADMIN') {
        // Already validated above
        const [updated] = await db
          .update(users)
          .set({ role: 'PLATFORM_ADMIN', email, updatedAt: new Date() })
          .where(eq(users.id, user.id))
          .returning();
        user = updated;
      } else {
        const [updated] = await db
          .update(users)
          .set({ role: parsed.data.preferredRole, updatedAt: new Date() })
          .where(eq(users.id, user.id))
          .returning();
        user = updated;
      }
      serverResponseCache.invalidateTag(`user:${user.id}`);
    } else if (user.role === 'PLATFORM_ADMIN') {
      // Existing admin signing back in: re-verify authorization so revoked admins cannot re-enter
      const stillAllowed = Boolean(decoded.email_verified) && (await isAuthorizedAdminEmail(rawEmail || user.email));
      if (!stillAllowed) {
        return res.status(403).json({
          error: 'Access denied: Platform Admin privileges for this email have been revoked or are not allowlisted.',
        });
      }
    }

    return await issueAuthenticatedSessionResponse(req, res, user.id, user.role, 200);
  } catch (err) {
    console.error('auth/firebase-session error:', err);
    return res.status(401).json({ error: 'Firebase authentication verification failed.' });
  }
});

// 3b. GET /api/v1/auth/admin-status & POST /api/v1/auth/admin-login (Authorized Platform Admin Portal)
authAndBusinessRouter.get('/auth/admin-status', async (_req, res) => {
  try {
    const allowlistConfigured = await hasAnyAuthorizedAdminAllowlist();
    return res.json({
      keyAuthEnabled: isAdminAccessKeyConfigured(),
      allowlistConfigured,
    });
  } catch {
    return res.json({ keyAuthEnabled: false, allowlistConfigured: false });
  }
});

const adminLoginSchema = z.object({
  email: z.string().trim().email(),
  accessKey: z.string().min(6).max(200),
});

authAndBusinessRouter.post('/auth/admin-login', async (req, res) => {
  try {
    const parsed = adminLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid administrator email and access key are required.' });
    }

    const email = normalizeAdminEmail(parsed.data.email);
    const accessKey = parsed.data.accessKey;

    if (!isAdminAccessKeyConfigured()) {
      await db.insert(auditLogs).values({
        actorUserId: null,
        actorName: email,
        actorRole: 'ANONYMOUS',
        action: 'ADMIN_LOGIN_DENIED',
        entityType: 'SECURITY',
        entityId: email,
        isPrivilegedAccess: true,
        privilegedReason: 'Admin key login attempted while ADMIN_ACCESS_KEY is unset',
      });
      return res.status(403).json({
        error:
          'Server admin passkey login is not configured. Sign in with an allowlisted Google account or configure ADMIN_ACCESS_KEY and ADMIN_ALLOWED_EMAILS.',
      });
    }

    if (!verifyAdminAccessKey(accessKey)) {
      await db.insert(auditLogs).values({
        actorUserId: null,
        actorName: email,
        actorRole: 'ANONYMOUS',
        action: 'ADMIN_LOGIN_DENIED',
        entityType: 'SECURITY',
        entityId: email,
        isPrivilegedAccess: true,
        privilegedReason: 'Invalid administrator access key provided',
      });
      return res.status(403).json({ error: 'Invalid administrator access key.' });
    }

    const hasAllowlist = await hasAnyAuthorizedAdminAllowlist();
    if (hasAllowlist && !(await isAuthorizedAdminEmail(email))) {
      await db.insert(auditLogs).values({
        actorUserId: null,
        actorName: email,
        actorRole: 'ANONYMOUS',
        action: 'ADMIN_LOGIN_DENIED',
        entityType: 'SECURITY',
        entityId: email,
        isPrivilegedAccess: true,
        privilegedReason: 'Admin passkey valid but email missing from allowlist',
      });
      return res.status(403).json({
        error: 'Access denied: Email is not listed in authorized administrators.',
      });
    }

    // Bootstrap email into authorized_admins if no allowlist existed yet
    if (!hasAllowlist) {
      await db
        .insert(authorizedAdmins)
        .values({
          email,
          fullName: email.split('@')[0],
          note: 'Bootstrapped via server ADMIN_ACCESS_KEY',
          isActive: true,
        })
        .onConflictDoNothing();
    }

    let [adminUser] = await db
      .select()
      .from(users)
      .where(and(eq(users.email, email), eq(users.isDemo, false)))
      .limit(1);

    if (!adminUser) {
      [adminUser] = await db
        .insert(users)
        .values({
          email,
          mobile: '',
          fullName: email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          role: 'PLATFORM_ADMIN',
          status: 'ACTIVE',
          language: 'en',
          isDemo: false,
        })
        .returning();
    } else if (adminUser.role !== 'PLATFORM_ADMIN') {
      [adminUser] = await db
        .update(users)
        .set({ role: 'PLATFORM_ADMIN', status: 'ACTIVE', updatedAt: new Date() })
        .where(eq(users.id, adminUser.id))
        .returning();
      serverResponseCache.invalidateTag(`user:${adminUser.id}`);
    }

    await db.insert(auditLogs).values({
      actorUserId: adminUser.id,
      actorName: adminUser.fullName,
      actorRole: 'PLATFORM_ADMIN',
      action: 'ADMIN_LOGIN_GRANTED',
      entityType: 'SECURITY',
      entityId: email,
      isPrivilegedAccess: true,
      privilegedReason: 'Authenticated via verified administrator passkey',
    });

    const token = await issueSessionToken(adminUser.id, adminUser.role);
    setSessionCookie(req, res, token);
    const session = await buildSessionPayload(adminUser.id);
    return res.json({ token, ...session });
  } catch (err) {
    console.error('auth/admin-login error:', err);
    return res.status(500).json({ error: 'Administrator verification failed.' });
  }
});

// 4. POST /api/v1/auth/demo-session (Interactive Showcase Workspace Login for Vendor / Lender ONLY)
const demoSessionSchema = z.object({
  role: z.enum(['VENDOR', 'LENDER_OFFICER']),
});

authAndBusinessRouter.post('/auth/demo-session', async (req, res) => {
  try {
    await ensureDemoDataSeeded();
    const parsed = demoSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Demo mode supports only Vendor and Lender showcases.' });
    }

    const mobileTarget =
      parsed.data.role === 'VENDOR' ? DEMO_MOBILES.VENDOR : DEMO_MOBILES.LENDER;

    const [user] = await db.select().from(users).where(eq(users.mobile, mobileTarget)).limit(1);
    if (!user) {
      return res.status(404).json({ error: 'Demo user not initialized.' });
    }

    const token = await issueSessionToken(user.id, user.role);
    setSessionCookie(req, res, token);
    const session = await buildSessionPayload(user.id);
    return res.json({ token, ...session });
  } catch (err) {
    console.error('auth/demo-session error:', err);
    return res.status(500).json({ error: 'Could not initialize demo session.' });
  }
});

// 4b. POST /api/v1/auth/logout
authAndBusinessRouter.post('/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});

// 5. GET /api/v1/auth/session (Non-throwing cookie/token bootstrap probe) & GET /api/v1/auth/me
authAndBusinessRouter.get('/auth/session', async (req, res) => {
  try {
    const token = extractRequestToken(req);
    if (!token) {
      return res.json({ authenticated: false, user: null });
    }
    let resolvedUserId: string | null = null;
    if (token.startsWith('samriddhi.')) {
      const verified = await verifySessionToken(token);
      if (verified?.sub) {
        const userRow = await resolveUserWithEphemeralFallback(req, { userId: verified.sub });
        resolvedUserId = userRow?.id || null;
      }
    } else {
      const decoded = await verifyFirebaseIdToken(token);
      const userRow = await resolveUserWithEphemeralFallback(req, { firebaseUid: decoded.uid });
      resolvedUserId = userRow?.id || null;
    }
    if (!resolvedUserId) {
      return res.json({ authenticated: false, user: null });
    }
    const session = await buildSessionPayload(resolvedUserId);
    if (!session || session.user.status === 'SUSPENDED') {
      return res.json({ authenticated: false, user: null });
    }
    return res.json({ authenticated: true, ...session });
  } catch {
    return res.json({ authenticated: false, user: null });
  }
});

authAndBusinessRouter.get('/auth/me', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const session = await buildSessionPayload(req.authUser!.id);
    return res.json(session);
  } catch (err) {
    console.error('auth/me error:', err);
    return res.status(500).json({ error: 'Failed to load profile.' });
  }
});

// 6. PATCH /api/v1/profile (V5 Profile + Onboarding Profile Step)
const profilePatchSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().optional().or(z.literal('')),
  mobile: z.string().trim().min(8).max(20).optional().or(z.literal('')),
  language: z.enum(['en', 'hi', 'mr', 'ta', 'te']).optional(),
  accessibilityPrefs: z
    .object({
      highContrast: z.boolean(),
      largeText: z.boolean(),
      simplifiedMode: z.boolean(),
    })
    .optional(),
  householdTrackingOptIn: z.boolean().optional(),
  onboardingStatus: z.enum(['PENDING', 'COMPLETED']).optional(),
});

authAndBusinessRouter.patch('/profile', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = profilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile fields.' });
    }

    const uid = req.authUser!.id;
    const data = parsed.data;

    await db
      .update(users)
      .set({
        ...(data.fullName ? { fullName: data.fullName } : {}),
        ...(data.email !== undefined ? { email: data.email || null } : {}),
        ...(data.mobile !== undefined ? { mobile: data.mobile } : {}),
        ...(data.language ? { language: data.language } : {}),
        ...(data.accessibilityPrefs ? { accessibilityPrefs: data.accessibilityPrefs } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, uid));

    if (data.householdTrackingOptIn !== undefined || data.onboardingStatus !== undefined) {
      const [existingVendor] = await db
        .select()
        .from(vendors)
        .where(eq(vendors.userId, uid))
        .limit(1);

      if (existingVendor) {
        await db
          .update(vendors)
          .set({
            ...(data.householdTrackingOptIn !== undefined
              ? { householdTrackingOptIn: data.householdTrackingOptIn }
              : {}),
            ...(data.onboardingStatus ? { onboardingStatus: data.onboardingStatus } : {}),
            updatedAt: new Date(),
          })
          .where(eq(vendors.id, existingVendor.id));
      } else {
        await db.insert(vendors).values({
          userId: uid,
          householdTrackingOptIn: data.householdTrackingOptIn ?? false,
          onboardingStatus: data.onboardingStatus ?? 'PENDING',
          badgeCode: 'VND',
        });
      }
    }

    serverResponseCache.invalidateTag(`user:${uid}`);
    await syncEphemeralAccountCookie(req, res, uid);
    const session = await buildSessionPayload(uid);
    return res.json(session);
  } catch (err) {
    console.error('PATCH /profile error:', err);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// 7. POST /api/v1/vendor & POST /api/v1/businesses (Onboarding Business Creation + Multi-Business Support)
const createBusinessSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  businessType: z.string().trim().min(2).max(80),
  location: z.string().trim().min(2).max(120).default('India'),
  operatingDays: z.array(z.string()).min(1).max(7).default(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']),
  operatingYears: z.number().int().min(0).max(60).default(1),
});

authAndBusinessRouter.post('/vendor', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.authUser!.id;
    const [existing] = await db.select().from(vendors).where(eq(vendors.userId, uid)).limit(1);
    if (existing) {
      return res.json({ vendor: existing });
    }
    const [created] = await db
      .insert(vendors)
      .values({
        userId: uid,
        onboardingStatus: 'PENDING',
        householdTrackingOptIn: false,
        badgeCode: `VND-${crypto.randomInt(100, 999)}`,
      })
      .returning();
    await syncEphemeralAccountCookie(req, res, uid);
    return res.status(201).json({ vendor: created });
  } catch (err) {
    console.error('POST /vendor error:', err);
    return res.status(500).json({ error: 'Failed to create vendor profile.' });
  }
});

authAndBusinessRouter.post('/businesses', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = createBusinessSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide valid business details.' });
    }
    const uid = req.authUser!.id;

    let [vendor] = await db.select().from(vendors).where(eq(vendors.userId, uid)).limit(1);
    if (!vendor) {
      [vendor] = await db
        .insert(vendors)
        .values({
          userId: uid,
          onboardingStatus: 'PENDING',
          householdTrackingOptIn: false,
          badgeCode: `VND-${crypto.randomInt(100, 999)}`,
        })
        .returning();
    }

    const createdBiz = await db.transaction(async (tx) => {
      const [biz] = await tx
        .insert(businesses)
        .values({
          vendorId: vendor.id,
          businessName: parsed.data.businessName,
          businessType: parsed.data.businessType,
          location: parsed.data.location,
          operatingDays: parsed.data.operatingDays,
          operatingDaysPerWeek: parsed.data.operatingDays.length,
          operatingYears: parsed.data.operatingYears,
          openingDate: new Date().toISOString().slice(0, 10),
        })
        .returning();

      await tx.insert(businessMemberships).values({
        businessId: biz.id,
        userId: uid,
        memberRole: 'OWNER',
      });

      await tx.insert(auditLogs).values({
        actorUserId: uid,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'BUSINESS_CREATED',
        entityType: 'BUSINESS',
        entityId: biz.id,
        metadata: { businessName: biz.businessName, businessType: biz.businessType },
      });

      return biz;
    });

    await recomputeBusinessIntelligence(createdBiz.id, { emitAlerts: false });
    await syncEphemeralAccountCookie(req, res, uid);
    const session = await buildSessionPayload(uid);
    return res.status(201).json({ business: createdBiz, ...session });
  } catch (err) {
    console.error('POST /businesses error:', err);
    return res.status(500).json({ error: 'Failed to create business.' });
  }
});

authAndBusinessRouter.get('/businesses', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const memberships = await db
      .select()
      .from(businessMemberships)
      .where(eq(businessMemberships.userId, req.authUser!.id));
    if (memberships.length === 0) return res.json({ businesses: [] });

    const rows = await db
      .select()
      .from(businesses)
      .where(inArray(businesses.id, memberships.map((m) => m.businessId)))
      .orderBy(businesses.createdAt);

    return res.json({ businesses: rows });
  } catch (err) {
    console.error('GET /businesses error:', err);
    return res.status(500).json({ error: 'Failed to load businesses.' });
  }
});

const patchBusinessSchema = z.object({
  businessName: z.string().trim().min(2).max(120).optional(),
  businessType: z.string().trim().min(2).max(80).optional(),
  location: z.string().trim().min(2).max(120).optional(),
  operatingDays: z.array(z.string()).min(1).max(7).optional(),
  operatingYears: z.number().int().min(0).max(60).optional(),
});

authAndBusinessRouter.patch('/businesses/:businessId', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { businessId } = req.params;
    const hasAccess = await assertBusinessAccess(req.authUser!.id, businessId);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Forbidden: No membership on this business.' });
    }
    const parsed = patchBusinessSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid business profile fields.' });
    }
    const data = parsed.data;
    const [updated] = await db
      .update(businesses)
      .set({
        ...(data.businessName ? { businessName: data.businessName } : {}),
        ...(data.businessType ? { businessType: data.businessType } : {}),
        ...(data.location ? { location: data.location } : {}),
        ...(data.operatingDays
          ? { operatingDays: data.operatingDays, operatingDaysPerWeek: data.operatingDays.length }
          : {}),
        ...(data.operatingYears !== undefined ? { operatingYears: data.operatingYears } : {}),
        updatedAt: new Date(),
      })
      .where(eq(businesses.id, businessId))
      .returning();

    const session = await buildSessionPayload(req.authUser!.id);
    return res.json({ business: updated, ...session });
  } catch (err) {
    console.error('PATCH /businesses/:businessId error:', err);
    return res.status(500).json({ error: 'Failed to update business profile.' });
  }
});

// Self-service clean institution setup for newly registered LENDER_OFFICER accounts
const createLenderInstitutionSchema = z.object({
  name: z.string().trim().min(2).max(120),
  registrationCode: z.string().trim().min(3).max(60),
  location: z.string().trim().min(2).max(120),
  designation: z.string().trim().min(2).max(80).default('Credit Officer'),
});

authAndBusinessRouter.post('/lender/institution', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.authUser!.role !== 'LENDER_OFFICER' && req.authUser!.role !== 'LENDER_ADMIN') {
      return res.status(403).json({ error: 'Forbidden: Lender role required.' });
    }
    const parsed = createLenderInstitutionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid institution name, registration code, and location are required.' });
    }

    const existingMember = await db
      .select()
      .from(institutionMembers)
      .where(eq(institutionMembers.userId, req.authUser!.id))
      .limit(1);
    if (existingMember.length > 0) {
      return res.status(409).json({ error: 'Account is already assigned to an institution.' });
    }

    const [createdInst] = await db
      .insert(institutions)
      .values({
        name: parsed.data.name,
        registrationCode: parsed.data.registrationCode.toUpperCase(),
        location: parsed.data.location,
        status: 'ACTIVE',
        isDemo: false,
      })
      .returning();

    await db.insert(institutionMembers).values({
      institutionId: createdInst.id,
      userId: req.authUser!.id,
      designation: parsed.data.designation,
      memberRole: 'LENDER_ADMIN',
      badgeCode: 'LND',
    });

    serverResponseCache.invalidateTag(`user:${req.authUser!.id}`);
    serverResponseCache.invalidateTag('institutions:public');
    const session = await buildSessionPayload(req.authUser!.id);
    return res.status(201).json({ institution: createdInst, ...session });
  } catch (err: unknown) {
    console.error('POST /lender/institution error:', err);
    return res.status(500).json({ error: 'Could not register lending institution (check registration code uniqueness).' });
  }
});

// Self-service support ticket submission for Vendors and Lenders
const UUID_HEX_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const createSupportTicketSchema = z.object({
  businessId: z.string().regex(UUID_HEX_RE, 'Valid businessId UUID required.').optional(),
  subject: z.string().trim().min(4).max(160),
  description: z.string().trim().min(6).max(2000),
  category: z.enum(['RECONCILIATION', 'CONSENT', 'ACCOUNT', 'TECHNICAL']).default('ACCOUNT'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
});

authAndBusinessRouter.post('/support-tickets', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = createSupportTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Subject (4+ chars) and details (6+ chars) are required.' });
    }
    if (
      parsed.data.businessId &&
      req.authUser!.role !== 'PLATFORM_ADMIN' &&
      !(await assertBusinessAccess(req.authUser!.id, parsed.data.businessId))
    ) {
      return res.status(403).json({ error: 'Forbidden: No membership on this business.' });
    }
    const [ticket] = await db
      .insert(supportTickets)
      .values({
        reporterUserId: req.authUser!.id,
        businessId: parsed.data.businessId || null,
        reporterName: req.authUser!.fullName,
        subject: parsed.data.subject,
        description: parsed.data.description,
        category: parsed.data.category,
        priority: parsed.data.priority,
        status: 'OPEN',
      })
      .returning();

    return res.status(201).json({ ticket });
  } catch (err) {
    console.error('POST /support-tickets error:', err);
    return res.status(500).json({ error: 'Failed to submit support ticket.' });
  }
});

// 8. POST /api/v1/cashbook/opening (Onboarding Step 5: Store opening balance and source)
const openingCashSchema = z.object({
  businessId: z.string().uuid(),
  openingCashRupees: z.number().min(0).max(50000000),
  openingBankRupees: z.number().min(0).max(50000000).default(0),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sourceLabel: z.string().trim().min(2).max(80).default('Physical Cash Count + Bank Check'),
});

authAndBusinessRouter.post('/cashbook/opening', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = openingCashSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid opening cash, bank balance, and start date are required.' });
    }
    const { businessId, openingCashRupees, openingBankRupees, startDate, sourceLabel } = parsed.data;

    const hasAccess = await assertBusinessAccess(req.authUser!.id, businessId);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Forbidden: No membership on this business.' });
    }

    const updatedBiz = await db.transaction(async (tx) => {
      const [biz] = await tx
        .update(businesses)
        .set({
          openingCashPaise: rupeesToPaise(openingCashRupees),
          openingBankPaise: rupeesToPaise(openingBankRupees),
          openingDate: startDate,
          updatedAt: new Date(),
        })
        .where(eq(businesses.id, businessId))
        .returning();

      await tx.insert(dataSources).values({
        businessId,
        sourceType: 'OPENING_BALANCE',
        label: sourceLabel,
        verifiedStatus: 'SELF_DECLARED',
      });

      await tx.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'OPENING_CASH_SET',
        entityType: 'BUSINESS',
        entityId: businessId,
        metadata: { openingCashRupees, openingBankRupees, startDate },
      });

      return biz;
    });

    await recomputeBusinessIntelligence(businessId, { emitAlerts: false });
    await syncEphemeralAccountCookie(req, res, req.authUser!.id);
    return res.json({ business: updatedBiz });
  } catch (err) {
    console.error('POST /cashbook/opening error:', err);
    return res.status(500).json({ error: 'Failed to save opening balance.' });
  }
});

// 9. POST /api/v1/businesses/:businessId/reserve (Reserve cash for upcoming repayment)
const reserveSchema = z.object({
  amountRupees: z.number().min(0).max(50000000),
});

authAndBusinessRouter.post(
  '/businesses/:businessId/reserve',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      const parsed = reserveSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Valid reserve amount is required.' });
      }
      const hasAccess = await assertBusinessAccess(req.authUser!.id, businessId);
      if (!hasAccess) {
        return res.status(403).json({ error: 'Forbidden: No access to this business.' });
      }

      const [updated] = await db
        .update(businesses)
        .set({
          cashReservedPaise: rupeesToPaise(parsed.data.amountRupees),
          updatedAt: new Date(),
        })
        .where(eq(businesses.id, businessId))
        .returning();

      return res.json({ business: updated });
    } catch (err) {
      console.error('POST /reserve error:', err);
      return res.status(500).json({ error: 'Failed to update reserved cash.' });
    }
  }
);

// 10. Notifications
authAndBusinessRouter.get('/notifications', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.authUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(30);
    return res.json({ notifications: rows });
  } catch (err) {
    console.error('GET /notifications error:', err);
    return res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

authAndBusinessRouter.patch(
  '/notifications/:id/read',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const [updated] = await db
        .update(notifications)
        .set({ readAt: new Date(), updatedAt: new Date() })
        .where(and(eq(notifications.id, req.params.id), eq(notifications.userId, req.authUser!.id)))
        .returning();
      return res.json({ notification: updated || null });
    } catch (err) {
      console.error('PATCH /notifications/:id/read error:', err);
      return res.status(500).json({ error: 'Failed to mark notification read.' });
    }
  }
);
