import { Router } from 'express';
import { z } from 'zod';
import { eq, desc, and, inArray } from 'drizzle-orm';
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
  transactions,
  dataSources,
} from '../../db/schema.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import {
  requireAuth,
  issueSessionToken,
  hashOtpCode,
  assertBusinessAccess,
  type AuthedRequest,
} from '../services/sessionAuth.ts';
import { DEMO_MOBILES, ensureDemoDataSeeded } from '../services/seedService.ts';
import { rupeesToPaise } from '../engine/financialEngine.ts';
import { recomputeBusinessIntelligence } from '../worker/outboxWorker.ts';

export const authAndBusinessRouter = Router();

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
    const mobile = parsed.data.mobile;
    const otpCode = String(crypto.randomInt(100000, 999999));
    const codeHash = hashOtpCode(mobile, otpCode);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await db.insert(otpVerifications).values({
      mobile,
      codeHash,
      demoCodePreview: otpCode,
      expiresAt,
    });

    // Ensure pending user record exists
    const existing = await db.select().from(users).where(eq(users.mobile, mobile)).limit(1);
    if (existing.length === 0) {
      await db.insert(users).values({
        mobile,
        fullName: 'New Vendor',
        role: 'VENDOR',
        status: 'PENDING_VERIFICATION',
        language: 'en',
      });
    }

    return res.status(201).json({
      status: 'OTP_SENT',
      mobile,
      // MVP simulated OTP provider adapter returns preview code so user can verify seamlessly
      simulatedOtpCode: otpCode,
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
});

authAndBusinessRouter.post('/auth/verify-otp', async (req, res) => {
  try {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Mobile number and 6-digit OTP code are required.' });
    }
    const { mobile, code } = parsed.data;
    const expectedHash = hashOtpCode(mobile, code);

    const otpRows = await db
      .select()
      .from(otpVerifications)
      .where(eq(otpVerifications.mobile, mobile))
      .orderBy(desc(otpVerifications.createdAt))
      .limit(1);

    const latestOtp = otpRows[0];
    if (!latestOtp || latestOtp.expiresAt.getTime() < Date.now()) {
      return res.status(400).json({ error: 'OTP expired or not found. Please request a new code.' });
    }
    if (latestOtp.codeHash !== expectedHash) {
      return res.status(401).json({ error: 'Invalid verification code.' });
    }

    await db
      .update(otpVerifications)
      .set({ verifiedAt: new Date() })
      .where(eq(otpVerifications.id, latestOtp.id));

    let [user] = await db.select().from(users).where(eq(users.mobile, mobile)).limit(1);
    if (!user) {
      [user] = await db
        .insert(users)
        .values({
          mobile,
          fullName: 'New Vendor',
          role: 'VENDOR',
          status: 'ACTIVE',
          language: 'en',
        })
        .returning();
    } else if (user.status === 'PENDING_VERIFICATION') {
      [user] = await db
        .update(users)
        .set({ status: 'ACTIVE', updatedAt: new Date() })
        .where(eq(users.id, user.id))
        .returning();
    }

    const token = issueSessionToken(user.id, user.role);
    const session = await buildSessionPayload(user.id);
    return res.json({ token, ...session });
  } catch (err) {
    console.error('auth/verify-otp error:', err);
    return res.status(500).json({ error: 'Failed to verify OTP.' });
  }
});

// 3. POST /api/v1/auth/firebase-session (Hybrid Google Auth sign-in -> PostgreSQL user sync)
const firebaseSessionSchema = z.object({
  idToken: z.string().min(20),
  preferredRole: z.enum(['VENDOR', 'LENDER_OFFICER', 'PLATFORM_ADMIN']).optional(),
});

authAndBusinessRouter.post('/auth/firebase-session', async (req, res) => {
  try {
    await ensureDemoDataSeeded();
    const parsed = firebaseSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid Firebase ID token is required.' });
    }

    const decoded = await adminAuth.verifyIdToken(parsed.data.idToken);
    const uid = decoded.uid;
    const email = decoded.email || `${uid}@samriddhi.local`;
    const fullName = decoded.name || email.split('@')[0] || 'Samriddhi User';
    const requestedRole = parsed.data.preferredRole || 'VENDOR';

    // Upsert user safely on firebaseUid
    const existing = await db.select().from(users).where(eq(users.firebaseUid, uid)).limit(1);
    let user = existing[0];

    if (!user) {
      const [inserted] = await db
        .insert(users)
        .values({
          firebaseUid: uid,
          email,
          mobile: '+91 90000 00000',
          fullName,
          role: requestedRole,
          status: 'ACTIVE',
          language: 'en',
        })
        .onConflictDoUpdate({
          target: users.firebaseUid,
          set: { email, updatedAt: new Date() },
        })
        .returning();
      user = inserted;

      // If signing in as Lender Officer, attach to active demo institution so workspace works out of the box
      if (requestedRole === 'LENDER_OFFICER') {
        const [inst] = await db.select().from(institutions).limit(1);
        if (inst) {
          await db
            .insert(institutionMembers)
            .values({
              institutionId: inst.id,
              userId: user.id,
              designation: 'Credit Officer',
              memberRole: 'LENDER_OFFICER',
              badgeCode: 'MFI',
            })
            .onConflictDoNothing();
        }
      }
    } else if (parsed.data.preferredRole && parsed.data.preferredRole !== user.role) {
      // Allow switching role if requested explicitly during login screen selection
      const [updated] = await db
        .update(users)
        .set({ role: parsed.data.preferredRole, updatedAt: new Date() })
        .where(eq(users.id, user.id))
        .returning();
      user = updated;

      if (parsed.data.preferredRole === 'LENDER_OFFICER') {
        const [inst] = await db.select().from(institutions).limit(1);
        if (inst) {
          await db
            .insert(institutionMembers)
            .values({
              institutionId: inst.id,
              userId: user.id,
              designation: 'Credit Officer',
              memberRole: 'LENDER_OFFICER',
              badgeCode: 'MFI',
            })
            .onConflictDoNothing();
        }
      }
    }

    const token = issueSessionToken(user.id, user.role);
    const session = await buildSessionPayload(user.id);
    return res.json({ token, ...session });
  } catch (err) {
    console.error('auth/firebase-session error:', err);
    return res.status(401).json({ error: 'Firebase authentication verification failed.' });
  }
});

// 4. POST /api/v1/auth/demo-session (Deterministic Demo Workspace Login for Vendor / Lender / Admin)
const demoSessionSchema = z.object({
  role: z.enum(['VENDOR', 'LENDER_OFFICER', 'PLATFORM_ADMIN']),
});

authAndBusinessRouter.post('/auth/demo-session', async (req, res) => {
  try {
    await ensureDemoDataSeeded();
    const parsed = demoSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid demo role is required.' });
    }

    const mobileTarget =
      parsed.data.role === 'VENDOR'
        ? DEMO_MOBILES.VENDOR
        : parsed.data.role === 'LENDER_OFFICER'
          ? DEMO_MOBILES.LENDER
          : DEMO_MOBILES.ADMIN;

    const [user] = await db.select().from(users).where(eq(users.mobile, mobileTarget)).limit(1);
    if (!user) {
      return res.status(404).json({ error: 'Demo user not initialized.' });
    }

    const token = issueSessionToken(user.id, user.role);
    const session = await buildSessionPayload(user.id);
    return res.json({ token, ...session });
  } catch (err) {
    console.error('auth/demo-session error:', err);
    return res.status(500).json({ error: 'Could not initialize demo session.' });
  }
});

// 5. GET /api/v1/auth/me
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
  mobile: z.string().trim().min(8).max(20).optional(),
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
        ...(data.mobile ? { mobile: data.mobile } : {}),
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
