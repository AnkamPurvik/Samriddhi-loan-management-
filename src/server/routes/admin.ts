import express from 'express';
import { z } from 'zod';
import { eq, desc, and } from 'drizzle-orm';
import { db, getDatabaseDiagnostics } from '../../db/index.ts';
import {
  users,
  businesses,
  institutions,
  institutionMembers,
  loanProducts,
  loans,
  loanApplications,
  consentAccessEvents,
  auditLogs,
  outboxEvents,
  supportTickets,
  financialSummaries,
  authorizedAdmins,
} from '../../db/schema.ts';
import {
  getEnvAuthorizedAdminEmails,
  isAdminAccessKeyConfigured,
  normalizeAdminEmail,
} from '../services/adminAccess.ts';
import { requireAuth, requireRole, type AuthedRequest } from '../services/sessionAuth.ts';
import { rupeesToPaise } from '../engine/financialEngine.ts';
import { processOutboxBatchOnce } from '../worker/outboxWorker.ts';
import { resetDemoData } from '../services/seedService.ts';
import { serverResponseCache } from '../services/responseCache.ts';
import { consentedSummaryCache } from '../services/consentCache.ts';

export const adminRouter = express.Router();
adminRouter.use(requireAuth, requireRole('PLATFORM_ADMIN'));

const UUID_HEX_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

adminRouter.get('/overview', async (_req, res) => {
  try {
    const [
      allUsers,
      allInsts,
      allLoans,
      allApps,
      allTickets,
      allOutbox,
      recentLogs,
      dbAllowedAdmins,
    ] = await Promise.all([
      db.select({ id: users.id, role: users.role, status: users.status, isDemo: users.isDemo }).from(users),
      db.select({ id: institutions.id, status: institutions.status }).from(institutions),
      db.select({ id: loans.id, status: loans.status, outstandingPrincipalPaise: loans.outstandingPrincipalPaise }).from(loans),
      db.select({ id: loanApplications.id, status: loanApplications.status }).from(loanApplications),
      db.select({ id: supportTickets.id, status: supportTickets.status, priority: supportTickets.priority }).from(supportTickets),
      db.select({ id: outboxEvents.id, state: outboxEvents.state }).from(outboxEvents),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(25),
      db.select().from(authorizedAdmins).where(eq(authorizedAdmins.isActive, true)),
    ]);

    return res.json({
      generatedAt: new Date().toISOString(),
      kpis: {
        usersTotal: allUsers.length,
        realUsersCount: allUsers.filter((u) => !u.isDemo).length,
        vendorsCount: allUsers.filter((u) => u.role === 'VENDOR').length,
        lendersCount: allUsers.filter((u) => u.role === 'LENDER_OFFICER' || u.role === 'LENDER_ADMIN').length,
        adminsCount: allUsers.filter((u) => u.role === 'PLATFORM_ADMIN').length,
        suspendedUsersCount: allUsers.filter((u) => u.status === 'SUSPENDED').length,
        institutionsActive: allInsts.filter((i) => i.status === 'ACTIVE').length,
        institutionsTotal: allInsts.length,
        loansDisbursed: allLoans.filter((l) => l.status === 'DISBURSED').length,
        outstandingPortfolioPaise: allLoans
          .filter((l) => l.status === 'DISBURSED')
          .reduce((acc, l) => acc + l.outstandingPrincipalPaise, 0),
        applicationsOpen: allApps.filter((a) => !['APPROVED', 'REJECTED', 'DISBURSED'].includes(a.status)).length,
        ticketsOpen: allTickets.filter((t) => t.status !== 'RESOLVED').length,
        ticketsHighPriority: allTickets.filter((t) => t.status !== 'RESOLVED' && t.priority === 'HIGH').length,
        outboxPending: allOutbox.filter((o) => o.state === 'PENDING').length,
        outboxFailed: allOutbox.filter((o) => o.state === 'FAILED').length,
        privilegedEventsCount: recentLogs.filter((l) => l.isPrivilegedAccess).length,
      },
      recentAuditLogs: recentLogs,
      databaseDiagnostics: getDatabaseDiagnostics(),
      securityConfig: {
        keyAuthEnabled: isAdminAccessKeyConfigured(),
        envAllowedEmails: getEnvAuthorizedAdminEmails(),
        dbAllowedCount: dbAllowedAdmins.length,
      },
    });
  } catch (err) {
    console.error('GET /admin/overview error:', err);
    return res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

adminRouter.get('/institutions', async (_req, res) => {
  try {
    const [instRows, prodRows, memberRows, userRows] = await Promise.all([
      db.select().from(institutions).orderBy(desc(institutions.createdAt)),
      db.select().from(loanProducts),
      db.select().from(institutionMembers),
      db.select({ id: users.id, fullName: users.fullName, email: users.email, mobile: users.mobile, role: users.role }).from(users),
    ]);
    const userMap = new Map(userRows.map((u) => [u.id, u]));
    return res.json({
      institutions: instRows.map((i) => {
        const products = prodRows.filter((p) => p.institutionId === i.id);
        const members = memberRows
          .filter((m) => m.institutionId === i.id)
          .map((m) => ({
            ...m,
            user: userMap.get(m.userId) || null,
          }));
        return {
          ...i,
          productsCount: products.length,
          staffCount: members.length,
          products,
          members,
        };
      }),
    });
  } catch (err) {
    console.error('GET /admin/institutions error:', err);
    return res.status(500).json({ error: 'Failed to load institutions.' });
  }
});

const createInstProductSchema = z.object({
  name: z.string().trim().min(3).max(120),
  loanStructure: z.enum(['MICROLOAN', 'WORKING_CAPITAL_LINE', 'EQUIPMENT']).default('MICROLOAN'),
  minAmountRupees: z.number().positive().max(10000000),
  maxAmountRupees: z.number().positive().max(50000000),
  annualInterestRatePct: z.number().min(0).max(48),
  processingFeePct: z.number().min(0).max(10).default(2),
  minTenureMonths: z.number().int().min(1).max(60).default(3),
  maxTenureMonths: z.number().int().min(1).max(60).default(24),
});

adminRouter.post('/institutions/:id/products', async (req: AuthedRequest, res) => {
  try {
    if (!UUID_HEX_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid institution ID.' });
    }
    const parsed = createInstProductSchema.safeParse(req.body);
    if (!parsed.success || parsed.data.maxAmountRupees < parsed.data.minAmountRupees) {
      return res.status(400).json({ error: 'Valid product bounds and rates are required.' });
    }
    const [inst] = await db
      .select({ id: institutions.id })
      .from(institutions)
      .where(eq(institutions.id, req.params.id))
      .limit(1);
    if (!inst) return res.status(404).json({ error: 'Institution not found.' });

    const d = parsed.data;
    const [created] = await db
      .insert(loanProducts)
      .values({
        institutionId: req.params.id,
        name: d.name,
        loanStructure: d.loanStructure,
        minAmountPaise: rupeesToPaise(d.minAmountRupees),
        maxAmountPaise: rupeesToPaise(d.maxAmountRupees),
        annualInterestRatePct: d.annualInterestRatePct.toFixed(2),
        processingFeePct: d.processingFeePct.toFixed(2),
        minTenureMonths: d.minTenureMonths,
        maxTenureMonths: Math.max(d.minTenureMonths, d.maxTenureMonths),
        isActive: true,
      })
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      actorRole: req.authUser!.role,
      action: 'LOAN_PRODUCT_CREATED',
      entityType: 'LOAN_PRODUCT',
      entityId: created.id,
      metadata: { institutionId: req.params.id, name: created.name },
    });
    serverResponseCache.invalidateTag('institutions:public');
    return res.status(201).json({ product: created });
  } catch (err) {
    console.error('POST /admin/institutions/:id/products error:', err);
    return res.status(500).json({ error: 'Failed to add loan product.' });
  }
});

adminRouter.patch('/products/:productId', async (req: AuthedRequest, res) => {
  try {
    if (!UUID_HEX_RE.test(req.params.productId)) {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }
    const isActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : undefined;
    if (isActive === undefined) {
      return res.status(400).json({ error: 'isActive boolean is required.' });
    }
    const [updated] = await db
      .update(loanProducts)
      .set({ isActive, updatedAt: new Date() })
      .where(eq(loanProducts.id, req.params.productId))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Product not found.' });
    serverResponseCache.invalidateTag('institutions:public');
    return res.json({ product: updated });
  } catch (err) {
    console.error('PATCH /admin/products/:productId error:', err);
    return res.status(500).json({ error: 'Failed to update loan product.' });
  }
});

const assignStaffSchema = z.object({
  userId: z.string().regex(UUID_HEX_RE, 'Valid userId UUID is required.'),
  designation: z.string().trim().min(2).max(80).default('Credit Officer'),
  memberRole: z.enum(['LENDER_OFFICER', 'LENDER_ADMIN']).default('LENDER_OFFICER'),
});

adminRouter.post('/institutions/:id/members', async (req: AuthedRequest, res) => {
  try {
    if (!UUID_HEX_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid institution ID.' });
    }
    const parsed = assignStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid userId and designation are required.' });
    }

    const [inst] = await db
      .select({ id: institutions.id })
      .from(institutions)
      .where(eq(institutions.id, req.params.id))
      .limit(1);
    if (!inst) return res.status(404).json({ error: 'Institution not found.' });

    const [targetUser] = await db.select().from(users).where(eq(users.id, parsed.data.userId)).limit(1);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    await db
      .insert(institutionMembers)
      .values({
        institutionId: req.params.id,
        userId: targetUser.id,
        designation: parsed.data.designation,
        memberRole: parsed.data.memberRole,
        badgeCode: 'LND',
      })
      .onConflictDoUpdate({
        target: [institutionMembers.institutionId, institutionMembers.userId],
        set: {
          designation: parsed.data.designation,
          memberRole: parsed.data.memberRole,
          updatedAt: new Date(),
        },
      });

    if (targetUser.role === 'VENDOR') {
      await db
        .update(users)
        .set({ role: parsed.data.memberRole, updatedAt: new Date() })
        .where(eq(users.id, targetUser.id));
    }

    serverResponseCache.invalidateTag(`user:${targetUser.id}`);
    await db.insert(auditLogs).values({
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      actorRole: req.authUser!.role,
      action: 'INSTITUTION_STAFF_ASSIGNED',
      entityType: 'INSTITUTION',
      entityId: req.params.id,
      metadata: { userId: targetUser.id, email: targetUser.email, memberRole: parsed.data.memberRole },
    });

    return res.status(201).json({ ok: true });
  } catch (err) {
    console.error('POST /admin/institutions/:id/members error:', err);
    return res.status(500).json({ error: 'Failed to assign institution member.' });
  }
});

adminRouter.delete('/institutions/:id/members/:memberId', async (req: AuthedRequest, res) => {
  try {
    if (!UUID_HEX_RE.test(req.params.id) || !UUID_HEX_RE.test(req.params.memberId)) {
      return res.status(400).json({ error: 'Invalid institution or member ID.' });
    }
    const [removed] = await db
      .delete(institutionMembers)
      .where(
        and(
          eq(institutionMembers.institutionId, req.params.id),
          eq(institutionMembers.id, req.params.memberId)
        )
      )
      .returning();
    if (removed) {
      serverResponseCache.invalidateTag(`user:${removed.userId}`);
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /admin/institutions/:id/members/:memberId error:', err);
    return res.status(500).json({ error: 'Failed to remove institution member.' });
  }
});

const createInstSchema = z.object({
  name: z.string().trim().min(3).max(120),
  registrationCode: z.string().trim().min(3).max(60),
  location: z.string().trim().min(2).max(120),
});

adminRouter.post('/institutions', async (req: AuthedRequest, res) => {
  try {
    const parsed = createInstSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid institution details.' });

    const created = await db.transaction(async (tx) => {
      const [inst] = await tx
        .insert(institutions)
        .values({
          name: parsed.data.name,
          registrationCode: parsed.data.registrationCode,
          location: parsed.data.location,
          status: 'ACTIVE',
        })
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'INSTITUTION_ONBOARDED',
        entityType: 'INSTITUTION',
        entityId: inst.id,
        metadata: { name: inst.name, registrationCode: inst.registrationCode },
      });
      return inst;
    });

    serverResponseCache.invalidateTag('institutions:public');
    return res.status(201).json({ institution: created });
  } catch (err) {
    console.error('POST /admin/institutions error:', err);
    return res.status(500).json({ error: 'Failed to create institution.' });
  }
});

const instStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});

adminRouter.patch('/institutions/:id/status', async (req: AuthedRequest, res) => {
  try {
    if (!UUID_HEX_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid institution ID.' });
    }
    const parsed = instStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'status must be ACTIVE or SUSPENDED.' });
    }
    const status = parsed.data.status;
    const [updated] = await db
      .update(institutions)
      .set({ status, updatedAt: new Date() })
      .where(eq(institutions.id, req.params.id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Institution not found.' });

    await db.insert(auditLogs).values({
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      actorRole: req.authUser!.role,
      action: `INSTITUTION_${status}`,
      entityType: 'INSTITUTION',
      entityId: req.params.id,
    });

    serverResponseCache.invalidateTag('institutions:public');
    return res.json({ institution: updated });
  } catch (err) {
    console.error('PATCH /admin/institutions/:id/status error:', err);
    return res.status(500).json({ error: 'Failed to update institution status.' });
  }
});

adminRouter.get('/users', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        firebaseUid: users.firebaseUid,
        username: users.username,
        email: users.email,
        mobile: users.mobile,
        fullName: users.fullName,
        role: users.role,
        status: users.status,
        language: users.language,
        isDemo: users.isDemo,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(100);
    return res.json({ users: rows });
  } catch (err) {
    console.error('GET /admin/users error:', err);
    return res.status(500).json({ error: 'Failed to load users.' });
  }
});

const patchUserSchema = z.object({
  role: z.enum(['VENDOR', 'LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
});

adminRouter.patch('/users/:id', async (req: AuthedRequest, res) => {
  try {
    if (!UUID_HEX_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const parsed = patchUserSchema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.role && !parsed.data.status)) {
      return res.status(400).json({ error: 'Provide a valid role or status update.' });
    }
    const { role, status } = parsed.data;

    if (
      req.params.id === req.authUser!.id &&
      ((role && role !== 'PLATFORM_ADMIN') || status === 'SUSPENDED')
    ) {
      return res.status(400).json({
        error: 'Safety lock: You cannot demote or suspend your own active Platform Admin session.',
      });
    }

    const [existingTarget] = await db
      .select()
      .from(users)
      .where(eq(users.id, req.params.id))
      .limit(1);
    if (!existingTarget) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (role) patch.role = role;
    if (status) patch.status = status;

    const [updated] = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, req.params.id))
      .returning();

    if (existingTarget.email) {
      const normalizedEmail = normalizeAdminEmail(existingTarget.email);
      if (role === 'PLATFORM_ADMIN' && normalizedEmail.includes('@')) {
        await db
          .insert(authorizedAdmins)
          .values({
            email: normalizedEmail,
            fullName: existingTarget.fullName,
            note: `Granted by ${req.authUser!.fullName}`,
            isActive: true,
            addedByUserId: req.authUser!.id,
          })
          .onConflictDoUpdate({
            target: authorizedAdmins.email,
            set: { isActive: true, updatedAt: new Date() },
          });
      } else if (role && role !== 'PLATFORM_ADMIN') {
        await db
          .update(authorizedAdmins)
          .set({ isActive: false, updatedAt: new Date() })
          .where(eq(authorizedAdmins.email, normalizedEmail));
      }
    }

    serverResponseCache.invalidateTag(`user:${req.params.id}`);

    await db.insert(auditLogs).values({
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      actorRole: req.authUser!.role,
      action: 'USER_ROLE_OR_STATUS_UPDATED',
      entityType: 'USER',
      entityId: req.params.id,
      isPrivilegedAccess: role === 'PLATFORM_ADMIN' || existingTarget.role === 'PLATFORM_ADMIN',
      metadata: { previousRole: existingTarget.role, role, status },
    });

    const { passwordHash: _omitPasswordHash, ...safeUser } = updated;
    return res.json({ user: safeUser });
  } catch (err) {
    console.error('PATCH /admin/users/:id error:', err);
    return res.status(500).json({ error: 'Failed to update user.' });
  }
});

adminRouter.get('/authorized-admins', async (_req, res) => {
  try {
    const dbAdmins = await db
      .select()
      .from(authorizedAdmins)
      .orderBy(desc(authorizedAdmins.createdAt));
    return res.json({
      envAllowedEmails: getEnvAuthorizedAdminEmails(),
      authorizedAdmins: dbAdmins,
      keyAuthEnabled: isAdminAccessKeyConfigured(),
    });
  } catch (err) {
    console.error('GET /admin/authorized-admins error:', err);
    return res.status(500).json({ error: 'Failed to load authorized admin allowlist.' });
  }
});

const addAuthorizedAdminSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(120).optional(),
  note: z.string().trim().max(200).optional(),
});

adminRouter.post('/authorized-admins', async (req: AuthedRequest, res) => {
  try {
    const parsed = addAuthorizedAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid administrator email is required.' });
    }
    const email = normalizeAdminEmail(parsed.data.email);
    const [row] = await db
      .insert(authorizedAdmins)
      .values({
        email,
        fullName: parsed.data.fullName || email.split('@')[0],
        note: parsed.data.note || 'Authorized via Admin Console',
        isActive: true,
        addedByUserId: req.authUser!.id,
      })
      .onConflictDoUpdate({
        target: authorizedAdmins.email,
        set: {
          fullName: parsed.data.fullName || email.split('@')[0],
          note: parsed.data.note || 'Re-authorized via Admin Console',
          isActive: true,
          updatedAt: new Date(),
        },
      })
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      actorRole: req.authUser!.role,
      action: 'AUTHORIZED_ADMIN_ADDED',
      entityType: 'SECURITY',
      entityId: email,
      isPrivilegedAccess: true,
      privilegedReason: 'Added email to Platform Admin allowlist',
    });

    return res.status(201).json({ authorizedAdmin: row });
  } catch (err) {
    console.error('POST /admin/authorized-admins error:', err);
    return res.status(500).json({ error: 'Failed to add authorized admin.' });
  }
});

adminRouter.delete('/authorized-admins/:id', async (req: AuthedRequest, res) => {
  try {
    if (!UUID_HEX_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid allowlist ID.' });
    }
    const [target] = await db
      .select()
      .from(authorizedAdmins)
      .where(eq(authorizedAdmins.id, req.params.id))
      .limit(1);
    if (!target) return res.status(404).json({ error: 'Allowlist entry not found.' });

    if (
      req.authUser!.email &&
      normalizeAdminEmail(req.authUser!.email) === normalizeAdminEmail(target.email)
    ) {
      return res.status(400).json({
        error: 'Safety lock: Cannot revoke your own currently signed-in admin email.',
      });
    }

    await db
      .update(authorizedAdmins)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(authorizedAdmins.id, target.id));

    await db.insert(auditLogs).values({
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      actorRole: req.authUser!.role,
      action: 'AUTHORIZED_ADMIN_REVOKED',
      entityType: 'SECURITY',
      entityId: target.email,
      isPrivilegedAccess: true,
      privilegedReason: 'Revoked email from Platform Admin allowlist',
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /admin/authorized-admins/:id error:', err);
    return res.status(500).json({ error: 'Failed to revoke authorized admin.' });
  }
});

adminRouter.get('/support-tickets', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(supportTickets)
      .orderBy(desc(supportTickets.createdAt))
      .limit(50);
    return res.json({ tickets: rows });
  } catch (err) {
    console.error('GET /admin/support-tickets error:', err);
    return res.status(500).json({ error: 'Failed to load support tickets.' });
  }
});

const patchTicketSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED']),
  resolutionNote: z.string().trim().max(240).default(''),
});

adminRouter.patch('/support-tickets/:id', async (req: AuthedRequest, res) => {
  try {
    if (!UUID_HEX_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid ticket ID.' });
    }
    const parsed = patchTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid status (OPEN, IN_PROGRESS, RESOLVED) is required.' });
    }

    const [updated] = await db
      .update(supportTickets)
      .set({
        status: parsed.data.status,
        resolutionNote: parsed.data.resolutionNote,
        assignedAdminId: req.authUser!.id,
        updatedAt: new Date(),
      })
      .where(eq(supportTickets.id, req.params.id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Support ticket not found.' });

    await db.insert(auditLogs).values({
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      actorRole: req.authUser!.role,
      action: 'SUPPORT_TICKET_UPDATED',
      entityType: 'SUPPORT_TICKET',
      entityId: req.params.id,
      metadata: { status: parsed.data.status, resolutionNote: parsed.data.resolutionNote },
    });

    return res.json({ ticket: updated });
  } catch (err) {
    console.error('PATCH /admin/support-tickets/:id error:', err);
    return res.status(500).json({ error: 'Failed to update ticket.' });
  }
});

adminRouter.get('/audit-logs', async (_req, res) => {
  try {
    const [logs, outboxRows, accessEvents] = await Promise.all([
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(80),
      db.select().from(outboxEvents).orderBy(desc(outboxEvents.createdAt)).limit(40),
      db.select().from(consentAccessEvents).orderBy(desc(consentAccessEvents.createdAt)).limit(40),
    ]);
    return res.json({ auditLogs: logs, outboxEvents: outboxRows, consentAccessEvents: accessEvents });
  } catch (err) {
    console.error('GET /admin/audit-logs error:', err);
    return res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

const privilegedAccessSchema = z.object({
  supportTicketId: z.string().trim().min(3).max(80),
  justificationReason: z.string().trim().min(10).max(240),
});

adminRouter.post('/privileged-access', async (req: AuthedRequest, res) => {
  try {
    const parsed = privilegedAccessSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Privileged access requires a support reference and a detailed justification (min 10 chars).',
      });
    }

    const grantExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    const [auditEntry] = await db
      .insert(auditLogs)
      .values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'CONTROLLED_PRIVILEGED_ACCESS_GRANTED',
        entityType: 'PLATFORM_SUPPORT',
        entityId: parsed.data.supportTicketId,
        isPrivilegedAccess: true,
        privilegedReason: parsed.data.justificationReason,
        metadata: { grantExpiresAt, scope: 'READ_ONLY_DIAGNOSTICS' },
      })
      .returning();

    const [recentSummaries, bizRows] = await Promise.all([
      db.select().from(financialSummaries).orderBy(desc(financialSummaries.calculatedAt)).limit(12),
      db.select({ id: businesses.id, businessName: businesses.businessName, location: businesses.location }).from(businesses),
    ]);
    const bizMap = new Map(bizRows.map((b) => [b.id, b]));

    return res.status(201).json({
      auditEntry,
      grantExpiresAt,
      diagnosticSnapshot: recentSummaries.map((s) => ({
        ...s,
        businessName: bizMap.get(s.businessId)?.businessName || 'Unmapped Business',
        businessLocation: bizMap.get(s.businessId)?.location || '',
      })),
    });
  } catch (err) {
    console.error('POST /admin/privileged-access error:', err);
    return res.status(500).json({ error: 'Failed to open privileged access session.' });
  }
});

adminRouter.post('/outbox/process', async (_req, res) => {
  try {
    const result = await processOutboxBatchOnce();
    return res.json(result);
  } catch (err) {
    console.error('POST /admin/outbox/process error:', err);
    return res.status(500).json({ error: 'Outbox processing failed.' });
  }
});

adminRouter.post('/demo-data/reset', async (req: AuthedRequest, res) => {
  try {
    await resetDemoData();
    consentedSummaryCache.clear();
    serverResponseCache.clear();
    return res.json({
      status: 'RESET_COMPLETE',
      message: 'Demo workspaces cleanly reset to baseline seed state (real user accounts preserved).',
      resetBy: req.authUser!.fullName,
    });
  } catch (err) {
    console.error('POST /admin/demo-data/reset error:', err);
    return res.status(500).json({ error: 'Failed to reset demo data.' });
  }
});
