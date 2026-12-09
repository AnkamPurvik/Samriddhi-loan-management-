import express from 'express';
import { z } from 'zod';
import { eq, desc, and, isNull } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  vendors,
  businesses,
  institutions,
  consents,
  consentAccessEvents,
  auditLogs,
  outboxEvents,
} from '../../db/schema.ts';
import { requireAuth, assertBusinessAccess, type AuthedRequest } from '../services/sessionAuth.ts';
import { invalidateConsentCache } from '../services/consentCache.ts';
import { triggerOutboxProcessing } from '../worker/outboxWorker.ts';

export const consentRouter = express.Router();
consentRouter.use(requireAuth);

const UUID_HEX_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

consentRouter.get('/', async (req: AuthedRequest, res) => {
  try {
    const [vendor] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.userId, req.authUser!.id))
      .limit(1);
    if (!vendor) return res.json({ consents: [], accessEvents: [] });

    const [consentRows, eventRows, instRows, bizRows] = await Promise.all([
      db
        .select()
        .from(consents)
        .where(eq(consents.vendorId, vendor.id))
        .orderBy(desc(consents.createdAt)),
      db
        .select()
        .from(consentAccessEvents)
        .where(eq(consentAccessEvents.vendorId, vendor.id))
        .orderBy(desc(consentAccessEvents.createdAt))
        .limit(50),
      db.select().from(institutions),
      db.select().from(businesses).where(eq(businesses.vendorId, vendor.id)),
    ]);

    return res.json({
      consents: consentRows.map((c) => ({
        ...c,
        institutionName: instRows.find((i) => i.id === c.institutionId)?.name || 'Institution',
        businessName: bizRows.find((b) => b.id === c.businessId)?.businessName || 'Business',
      })),
      accessEvents: eventRows.map((e) => ({
        ...e,
        institutionName: instRows.find((i) => i.id === e.institutionId)?.name || 'Institution',
      })),
    });
  } catch (err) {
    console.error('GET /consents error:', err);
    return res.status(500).json({ error: 'Failed to load consents.' });
  }
});

const createConsentSchema = z.object({
  businessId: z.string().regex(UUID_HEX_RE, 'Valid businessId UUID is required.'),
  institutionId: z.string().regex(UUID_HEX_RE, 'Valid institutionId UUID is required.'),
  purpose: z.enum(['LOAN_UNDERWRITING', 'REPAYMENT_MONITORING', 'RENEWAL_REVIEW']),
  allowedScopes: z
    .array(
      z.enum([
        'AGGREGATED_REVENUE',
        'OPERATING_EXPENSES',
        'REPAYMENT_HISTORY',
        'READINESS_STATUS',
        'HOUSEHOLD_DRAWS',
      ])
    )
    .min(1),
  includeHouseholdWithdrawals: z.boolean().default(false),
  periodDays: z.number().int().min(7).max(365).default(90),
});

consentRouter.post('/', async (req: AuthedRequest, res) => {
  try {
    const parsed = createConsentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid consent configuration.' });
    }
    const input = parsed.data;
    if (!(await assertBusinessAccess(req.authUser!.id, input.businessId))) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const [biz] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.id, input.businessId))
      .limit(1);
    if (!biz) return res.status(404).json({ error: 'Business not found.' });

    const [inst] = await db
      .select({ id: institutions.id })
      .from(institutions)
      .where(eq(institutions.id, input.institutionId))
      .limit(1);
    if (!inst) return res.status(404).json({ error: 'Institution not found.' });

    // Exclude HOUSEHOLD_DRAWS unless explicitly opted in
    const finalScopes = input.includeHouseholdWithdrawals
      ? Array.from(new Set([...input.allowedScopes, 'HOUSEHOLD_DRAWS']))
      : input.allowedScopes.filter((s) => s !== 'HOUSEHOLD_DRAWS');

    const expiresAt = new Date(Date.now() + input.periodDays * 24 * 60 * 60 * 1000);

    const created = await db.transaction(async (tx) => {
      await tx
        .update(consents)
        .set({ revokedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(consents.businessId, input.businessId),
            eq(consents.institutionId, input.institutionId),
            isNull(consents.revokedAt)
          )
        );

      const [row] = await tx
        .insert(consents)
        .values({
          vendorId: biz.vendorId,
          businessId: input.businessId,
          institutionId: input.institutionId,
          purpose: input.purpose,
          allowedScopes: finalScopes,
          includeHouseholdWithdrawals: input.includeHouseholdWithdrawals,
          periodDays: input.periodDays,
          expiresAt,
        })
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'CONSENT_GRANTED',
        entityType: 'CONSENT',
        entityId: row.id,
        metadata: {
          institutionId: input.institutionId,
          purpose: input.purpose,
          allowedScopes: finalScopes,
          includeHouseholdWithdrawals: input.includeHouseholdWithdrawals,
        },
      });

      return row;
    });

    invalidateConsentCache(input.businessId, input.institutionId);
    return res.status(201).json({ consent: created });
  } catch (err) {
    console.error('POST /consents error:', err);
    return res.status(500).json({ error: 'Failed to grant consent.' });
  }
});

// DELETE /api/v1/consents/:id -> Immediate revocation + cache invalidation + block future reads
consentRouter.delete('/:id', async (req: AuthedRequest, res) => {
  try {
    if (!UUID_HEX_RE.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid consent ID.' });
    }
    const [consent] = await db
      .select()
      .from(consents)
      .where(eq(consents.id, req.params.id))
      .limit(1);
    if (!consent) return res.status(404).json({ error: 'Consent not found.' });

    if (!(await assertBusinessAccess(req.authUser!.id, consent.businessId))) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const revokedAt = new Date();
    const [updated] = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(consents)
        .set({ revokedAt, updatedAt: revokedAt })
        .where(eq(consents.id, consent.id))
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'CONSENT_REVOKED',
        entityType: 'CONSENT',
        entityId: consent.id,
        metadata: { institutionId: consent.institutionId, revokedAt: revokedAt.toISOString() },
      });

      await tx.insert(outboxEvents).values({
        eventType: 'CONSENT_REVOKED',
        aggregateType: 'CONSENT',
        aggregateId: consent.id,
        payload: { businessId: consent.businessId, institutionId: consent.institutionId },
        state: 'PENDING',
      });

      return [row];
    });

    invalidateConsentCache(consent.businessId, consent.institutionId);
    await triggerOutboxProcessing();

    return res.json({
      consent: updated,
      message: 'Consent revoked immediately. Cached lender summaries invalidated.',
    });
  } catch (err) {
    console.error('DELETE /consents/:id error:', err);
    return res.status(500).json({ error: 'Failed to revoke consent.' });
  }
});
