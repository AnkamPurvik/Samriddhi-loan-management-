import express from 'express';
const { Router } = express;
import { z } from 'zod';
import { eq, desc, asc, and, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  businesses,
  transactions,
  receivables,
  supplierPayables,
  dailyCloses,
  cashPlans,
  cashPlanLines,
  loans,
  repaymentSchedules,
  auditLogs,
  outboxEvents,
  vendors,
} from '../../db/schema.ts';
import {
  requireAuth,
  assertBusinessAccess,
  type AuthedRequest,
} from '../services/sessionAuth.ts';
import { rupeesToPaise, paiseToRupees, formatPaiseINR } from '../engine/financialEngine.ts';
import { recomputeBusinessIntelligence, triggerOutboxProcessing } from '../worker/outboxWorker.ts';
import { savePrivateObject, generateSignedDownloadUrl } from '../services/privateVault.ts';

export const cashbookAndPlansRouter = Router();

// 1. GET /api/v1/businesses/:businessId/dashboard (V0 Home Aggregate)
cashbookAndPlansRouter.get(
  '/businesses/:businessId/dashboard',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      const hasAccess = await assertBusinessAccess(req.authUser!.id, businessId);
      if (!hasAccess) {
        return res.status(403).json({ error: 'Forbidden: Business access denied.' });
      }

      const [biz] = await db
        .select()
        .from(businesses)
        .where(eq(businesses.id, businessId))
        .limit(1);
      if (!biz) return res.status(404).json({ error: 'Business not found.' });

      const { summary, intelligence } = await recomputeBusinessIntelligence(businessId, {
        emitAlerts: false,
      });

      // Next contractual repayment due across active DISBURSED loans
      const activeLoans = await db
        .select()
        .from(loans)
        .where(and(eq(loans.businessId, businessId), eq(loans.status, 'DISBURSED')));

      let nextRepayment: {
        loanId: string;
        loanCode: string;
        lenderName: string;
        scheduleId: string;
        installmentNumber: number;
        dueDate: string;
        amountDuePaise: number;
        status: string;
      } | null = null;

      let totalOutstandingPrincipalPaise = 0;

      if (activeLoans.length > 0) {
        totalOutstandingPrincipalPaise = activeLoans.reduce(
          (sum, l) => sum + Math.max(0, l.outstandingPrincipalPaise),
          0
        );
        const scheds = await db
          .select()
          .from(repaymentSchedules)
          .where(inArray(repaymentSchedules.loanId, activeLoans.map((l) => l.id)))
          .orderBy(asc(repaymentSchedules.dueDate));

        const nextSched = scheds.find((s) => s.status !== 'CONFIRMED');
        if (nextSched) {
          const parentLoan = activeLoans.find((l) => l.id === nextSched.loanId)!;
          nextRepayment = {
            loanId: parentLoan.id,
            loanCode: parentLoan.loanCode,
            lenderName: parentLoan.lenderName,
            scheduleId: nextSched.id,
            installmentNumber: nextSched.installmentNumber,
            dueDate: nextSched.dueDate,
            amountDuePaise: Math.max(0, nextSched.totalDuePaise - nextSched.paidTotalPaise),
            status: nextSched.status,
          };
        }
      }

      const recentDailyCloses = await db
        .select()
        .from(dailyCloses)
        .where(eq(dailyCloses.businessId, businessId))
        .orderBy(desc(dailyCloses.closeDate))
        .limit(3);

      const pendingReceivables = await db
        .select()
        .from(receivables)
        .where(and(eq(receivables.businessId, businessId), eq(receivables.status, 'PENDING')));

      const openPayables = await db
        .select()
        .from(supplierPayables)
        .where(and(eq(supplierPayables.businessId, businessId), eq(supplierPayables.status, 'OPEN')));

      return res.json({
        business: biz,
        summary,
        intelligence,
        nextRepayment,
        totalOutstandingPrincipalPaise,
        activeLoansCount: activeLoans.length,
        pendingReceivablesTotalPaise: pendingReceivables.reduce((s, r) => s + r.amountPaise, 0),
        openPayablesTotalPaise: openPayables.reduce((s, p) => s + p.amountPaise, 0),
        recentDailyCloses,
      });
    } catch (err) {
      console.error('GET /dashboard error:', err);
      return res.status(500).json({ error: 'Failed to load dashboard.' });
    }
  }
);

// 2. GET /api/v1/businesses/:businessId/transactions
cashbookAndPlansRouter.get(
  '/businesses/:businessId/transactions',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      const hasAccess = await assertBusinessAccess(req.authUser!.id, businessId);
      if (!hasAccess) {
        return res.status(403).json({ error: 'Forbidden: Business access denied.' });
      }

      const rows = await db
        .select()
        .from(transactions)
        .where(eq(transactions.businessId, businessId))
        .orderBy(desc(transactions.entryDate), desc(transactions.createdAt))
        .limit(200);

      return res.json({ transactions: rows });
    } catch (err) {
      console.error('GET /transactions error:', err);
      return res.status(500).json({ error: 'Failed to load transactions.' });
    }
  }
);

// 3. POST /api/v1/transactions (ATOMIC WRITE: transaction + audit_log + outbox_event + idempotency check)
const createTxSchema = z.object({
  businessId: z.string().uuid(),
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(['INCOME', 'BUSINESS_EXPENSE', 'HOUSEHOLD_DRAW', 'COMMITMENT', 'TRANSFER']),
  paymentMode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CREDIT']),
  categoryName: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(200),
  amountRupees: z.number().positive().max(10000000),
  anomalyNote: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  // Optional credit sale creates a tracked receivable automatically
  creditCustomerName: z.string().trim().max(100).optional(),
  creditExpectedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const batchTxEntrySchema = createTxSchema.omit({ businessId: true });
const createBatchTxSchema = z.object({
  businessId: z.string().uuid(),
  entries: z.array(batchTxEntrySchema).min(1).max(10),
});

type SingleTxInput = z.infer<typeof createTxSchema>;

/**
 * Inserts one ledger transaction plus audit_log, outbox_event, and optional credit
 * receivable inside an active database transaction, deduplicating cleanly on idempotencyKey.
 */
async function insertSingleTransactionInTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  bizVendorId: string,
  authUser: NonNullable<AuthedRequest['authUser']>,
  input: SingleTxInput
): Promise<{ transaction: typeof transactions.$inferSelect; deduplicated: boolean }> {
  const amountPaise = rupeesToPaise(input.amountRupees);
  const isHouseholdDraw = input.type === 'HOUSEHOLD_DRAW';

  const values = {
    businessId: input.businessId,
    vendorId: bizVendorId,
    entryDate: input.entryDate,
    type: input.type,
    paymentMode: input.paymentMode,
    categoryName: input.categoryName,
    description: input.description,
    amountPaise,
    isHouseholdDraw,
    provenance: input.paymentMode === 'UPI' ? 'CONFIRMED' : 'MANUAL',
    anomalyNote: input.anomalyNote || null,
    idempotencyKey: input.idempotencyKey || null,
    status: 'POSTED',
  };

  const insertedRows = input.idempotencyKey
    ? await tx
        .insert(transactions)
        .values(values)
        .onConflictDoNothing({
          target: [transactions.businessId, transactions.idempotencyKey],
        })
        .returning()
    : await tx.insert(transactions).values(values).returning();

  if (insertedRows.length === 0) {
    if (input.idempotencyKey) {
      const existing = await tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.businessId, input.businessId),
            eq(transactions.idempotencyKey, input.idempotencyKey)
          )
        )
        .limit(1);
      if (existing.length > 0) {
        return { transaction: existing[0], deduplicated: true };
      }
    }
    throw new Error('Failed to insert transaction.');
  }

  const inserted = insertedRows[0];

  if (input.type === 'INCOME' && input.paymentMode === 'CREDIT' && input.creditCustomerName) {
    await tx.insert(receivables).values({
      businessId: input.businessId,
      customerName: input.creditCustomerName,
      invoiceRef: `CR-${inserted.id.slice(0, 6).toUpperCase()}`,
      amountPaise,
      expectedDate: input.creditExpectedDate || input.entryDate,
      status: 'PENDING',
    });
  }

  await tx.insert(auditLogs).values({
    actorUserId: authUser.id,
    actorName: authUser.fullName,
    actorRole: authUser.role,
    action: 'TRANSACTION_POSTED',
    entityType: 'TRANSACTION',
    entityId: inserted.id,
    metadata: {
      businessId: input.businessId,
      type: input.type,
      amountPaise,
      paymentMode: input.paymentMode,
    },
  });

  await tx.insert(outboxEvents).values({
    eventType: 'TRANSACTION_RECORDED',
    aggregateType: 'TRANSACTION',
    aggregateId: inserted.id,
    payload: {
      businessId: input.businessId,
      transactionId: inserted.id,
      type: input.type,
      amountPaise,
    },
    state: 'PENDING',
  });

  return { transaction: inserted, deduplicated: false };
}

cashbookAndPlansRouter.post('/transactions', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = createTxSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed: Please enter a valid positive amount, date, category, and description.',
        issues: parsed.error.issues,
      });
    }

    const input = parsed.data;
    const hasAccess = await assertBusinessAccess(req.authUser!.id, input.businessId);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Forbidden: Business ownership check failed.' });
    }

    const [biz] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.id, input.businessId))
      .limit(1);
    if (!biz) return res.status(404).json({ error: 'Business not found.' });

    // Check idempotency key before write
    if (input.idempotencyKey) {
      const existing = await db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.businessId, input.businessId),
            eq(transactions.idempotencyKey, input.idempotencyKey)
          )
        )
        .limit(1);
      if (existing.length > 0) {
        return res.status(200).json({ transaction: existing[0], deduplicated: true });
      }
    }

    // ATOMIC DB TRANSACTION: transaction + audit_log + outbox_event (+ optional credit receivable)
    let result: { transaction: typeof transactions.$inferSelect; deduplicated: boolean };
    try {
      result = await db.transaction((tx) =>
        insertSingleTransactionInTx(tx, biz.vendorId, req.authUser!, input)
      );
    } catch (txErr: unknown) {
      const errObj = txErr as { code?: string; cause?: { code?: string } } | null;
      const pgCode = errObj?.code ?? errObj?.cause?.code;
      if (pgCode === '23505' && input.idempotencyKey) {
        const existing = await db
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.businessId, input.businessId),
              eq(transactions.idempotencyKey, input.idempotencyKey)
            )
          )
          .limit(1);
        if (existing.length > 0) {
          return res.status(200).json({ transaction: existing[0], deduplicated: true });
        }
      }
      throw txErr;
    }

    if (result.deduplicated) {
      return res.status(200).json({ transaction: result.transaction, deduplicated: true });
    }

    // Trigger outbox refresh (awaited in serverless, backgrounded on stateful Node)
    await triggerOutboxProcessing();

    return res.status(201).json({ transaction: result.transaction });
  } catch (err) {
    console.error('POST /transactions error:', err);
    return res.status(500).json({ error: 'Failed to save transaction.' });
  }
});

// 3b. POST /api/v1/transactions/batch (Atomic single-request batch post for Fast Daily Sheet)
cashbookAndPlansRouter.post('/transactions/batch', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = createBatchTxSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed: Provide a valid businessId and 1 to 10 valid counter entries.',
        issues: parsed.error.issues,
      });
    }

    const { businessId, entries } = parsed.data;
    const hasAccess = await assertBusinessAccess(req.authUser!.id, businessId);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Forbidden: Business ownership check failed.' });
    }

    const [biz] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.id, businessId))
      .limit(1);
    if (!biz) return res.status(404).json({ error: 'Business not found.' });

    const results = await db.transaction(async (tx) => {
      const items: Array<{ transaction: typeof transactions.$inferSelect; deduplicated: boolean }> =
        [];
      for (const entry of entries) {
        items.push(
          await insertSingleTransactionInTx(tx, biz.vendorId, req.authUser!, {
            ...entry,
            businessId,
          })
        );
      }
      return items;
    });

    const createdAny = results.some((r) => !r.deduplicated);
    if (createdAny) {
      await triggerOutboxProcessing();
    }

    return res.status(createdAny ? 201 : 200).json({
      transactions: results.map((r) => r.transaction),
      count: results.length,
      deduplicated: !createdAny,
    });
  } catch (err) {
    console.error('POST /transactions/batch error:', err);
    return res.status(500).json({ error: 'Failed to save batch transactions.' });
  }
});

// 4. POST /api/v1/transactions/:id/reverse (Reversal Semantics — NEVER silent deletion!)
const reverseTxSchema = z.object({
  reason: z.string().trim().min(3).max(200).default('Vendor entry correction'),
});

cashbookAndPlansRouter.post(
  '/transactions/:id/reverse',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const parsed = reverseTxSchema.safeParse(req.body || {});
      const reason = parsed.success ? parsed.data.reason : 'Vendor entry correction';

      const [orig] = await db
        .select()
        .from(transactions)
        .where(eq(transactions.id, req.params.id))
        .limit(1);

      if (!orig) return res.status(404).json({ error: 'Transaction not found.' });
      if (orig.isReversal || orig.status === 'REVERSED') {
        return res.status(400).json({ error: 'Transaction has already been reversed.' });
      }

      const hasAccess = await assertBusinessAccess(req.authUser!.id, orig.businessId);
      if (!hasAccess) {
        return res.status(403).json({ error: 'Forbidden: Business access denied.' });
      }

      const reversalTx = await db.transaction(async (tx) => {
        await tx
          .update(transactions)
          .set({ status: 'REVERSED', updatedAt: new Date() })
          .where(eq(transactions.id, orig.id));

        const [rev] = await tx
          .insert(transactions)
          .values({
            businessId: orig.businessId,
            vendorId: orig.vendorId,
            entryDate: new Date().toISOString().slice(0, 10),
            type: orig.type,
            paymentMode: orig.paymentMode,
            categoryName: orig.categoryName,
            description: `REVERSAL of "${orig.description}" — ${reason}`,
            amountPaise: orig.amountPaise,
            isHouseholdDraw: orig.isHouseholdDraw,
            provenance: 'SYSTEM',
            reversedTransactionId: orig.id,
            isReversal: true,
            status: 'POSTED',
          })
          .returning();

        await tx.insert(auditLogs).values({
          actorUserId: req.authUser!.id,
          actorName: req.authUser!.fullName,
          actorRole: req.authUser!.role,
          action: 'TRANSACTION_REVERSED',
          entityType: 'TRANSACTION',
          entityId: orig.id,
          metadata: { reversalId: rev.id, reason },
        });

        await tx.insert(outboxEvents).values({
          eventType: 'TRANSACTION_RECORDED',
          aggregateType: 'TRANSACTION',
          aggregateId: rev.id,
          payload: { businessId: orig.businessId, reversalOf: orig.id },
          state: 'PENDING',
        });

        return rev;
      });

      await triggerOutboxProcessing();

      return res.status(201).json({ reversal: reversalTx });
    } catch (err) {
      console.error('POST /transactions/:id/reverse error:', err);
      return res.status(500).json({ error: 'Failed to reverse transaction.' });
    }
  }
);

// 5. Receivables (Credit Sales Tracker in V1 Business)
cashbookAndPlansRouter.get(
  '/businesses/:businessId/receivables',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      if (!(await assertBusinessAccess(req.authUser!.id, businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      const rows = await db
        .select()
        .from(receivables)
        .where(eq(receivables.businessId, businessId))
        .orderBy(asc(receivables.expectedDate));
      return res.json({ receivables: rows });
    } catch (err) {
      console.error('GET /receivables error:', err);
      return res.status(500).json({ error: 'Failed to load receivables.' });
    }
  }
);

const createReceivableSchema = z.object({
  customerName: z.string().trim().min(2).max(120),
  invoiceRef: z.string().trim().max(60).optional(),
  amountRupees: z.number().positive().max(10000000),
  expectedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

cashbookAndPlansRouter.post(
  '/businesses/:businessId/receivables',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      if (!(await assertBusinessAccess(req.authUser!.id, businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      const parsed = createReceivableSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid receivable details.' });

      const [created] = await db
        .insert(receivables)
        .values({
          businessId,
          customerName: parsed.data.customerName,
          invoiceRef: parsed.data.invoiceRef || `INV-${Date.now().toString().slice(-5)}`,
          amountPaise: rupeesToPaise(parsed.data.amountRupees),
          expectedDate: parsed.data.expectedDate,
          status: 'PENDING',
        })
        .returning();

      return res.status(201).json({ receivable: created });
    } catch (err) {
      console.error('POST /receivables error:', err);
      return res.status(500).json({ error: 'Failed to create receivable.' });
    }
  }
);

cashbookAndPlansRouter.patch(
  '/receivables/:id/mark-received',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const [rec] = await db
        .select()
        .from(receivables)
        .where(eq(receivables.id, req.params.id))
        .limit(1);
      if (!rec) return res.status(404).json({ error: 'Receivable not found.' });
      if (!(await assertBusinessAccess(req.authUser!.id, rec.businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      if (rec.status === 'RECEIVED') {
        return res.json({ receivable: rec });
      }

      const [biz] = await db
        .select()
        .from(businesses)
        .where(eq(businesses.id, rec.businessId))
        .limit(1);

      const paymentMode = req.body?.paymentMode === 'CASH' ? 'CASH' : 'UPI';

      const result = await db.transaction(async (tx) => {
        const [incomeTx] = await tx
          .insert(transactions)
          .values({
            businessId: rec.businessId,
            vendorId: biz!.vendorId,
            entryDate: new Date().toISOString().slice(0, 10),
            type: 'INCOME',
            paymentMode,
            categoryName: 'Credit Receivable Collection',
            description: `Received from ${rec.customerName} (${rec.invoiceRef || 'Credit'})`,
            amountPaise: rec.amountPaise,
            isHouseholdDraw: false,
            provenance: paymentMode === 'UPI' ? 'CONFIRMED' : 'MANUAL',
            status: 'POSTED',
          })
          .returning();

        const [updated] = await tx
          .update(receivables)
          .set({ status: 'RECEIVED', receivedTransactionId: incomeTx.id, updatedAt: new Date() })
          .where(eq(receivables.id, rec.id))
          .returning();

        await tx.insert(outboxEvents).values({
          eventType: 'TRANSACTION_RECORDED',
          aggregateType: 'TRANSACTION',
          aggregateId: incomeTx.id,
          payload: { businessId: rec.businessId },
          state: 'PENDING',
        });

        return updated;
      });

      await triggerOutboxProcessing();
      return res.json({ receivable: result });
    } catch (err) {
      console.error('PATCH /receivables/:id/mark-received error:', err);
      return res.status(500).json({ error: 'Failed to collect receivable.' });
    }
  }
);

// 6. Supplier Payables & Commitments (V1 Business -> Commitments)
cashbookAndPlansRouter.get(
  '/businesses/:businessId/payables',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      if (!(await assertBusinessAccess(req.authUser!.id, businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      const rows = await db
        .select()
        .from(supplierPayables)
        .where(eq(supplierPayables.businessId, businessId))
        .orderBy(asc(supplierPayables.dueDate));
      return res.json({ payables: rows });
    } catch (err) {
      console.error('GET /payables error:', err);
      return res.status(500).json({ error: 'Failed to load supplier payables.' });
    }
  }
);

const createPayableSchema = z.object({
  supplierName: z.string().trim().min(2).max(120),
  categoryName: z.string().trim().min(2).max(80).default('Stock/Raw Materials'),
  amountRupees: z.number().positive().max(10000000),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isEssential: z.boolean().default(true),
});

cashbookAndPlansRouter.post(
  '/businesses/:businessId/payables',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      if (!(await assertBusinessAccess(req.authUser!.id, businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      const parsed = createPayableSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid payable fields.' });

      const [created] = await db
        .insert(supplierPayables)
        .values({
          businessId,
          supplierName: parsed.data.supplierName,
          categoryName: parsed.data.categoryName,
          amountPaise: rupeesToPaise(parsed.data.amountRupees),
          dueDate: parsed.data.dueDate,
          isEssential: parsed.data.isEssential,
          status: 'OPEN',
        })
        .returning();

      return res.status(201).json({ payable: created });
    } catch (err) {
      console.error('POST /payables error:', err);
      return res.status(500).json({ error: 'Failed to create payable.' });
    }
  }
);

cashbookAndPlansRouter.patch(
  '/payables/:id/mark-paid',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const [pay] = await db
        .select()
        .from(supplierPayables)
        .where(eq(supplierPayables.id, req.params.id))
        .limit(1);
      if (!pay) return res.status(404).json({ error: 'Payable not found.' });
      if (!(await assertBusinessAccess(req.authUser!.id, pay.businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      if (pay.status === 'PAID') return res.json({ payable: pay });

      const [biz] = await db
        .select()
        .from(businesses)
        .where(eq(businesses.id, pay.businessId))
        .limit(1);
      const paymentMode = req.body?.paymentMode === 'UPI' ? 'UPI' : 'CASH';

      const result = await db.transaction(async (tx) => {
        const [expTx] = await tx
          .insert(transactions)
          .values({
            businessId: pay.businessId,
            vendorId: biz!.vendorId,
            entryDate: new Date().toISOString().slice(0, 10),
            type: 'COMMITMENT',
            paymentMode,
            categoryName: pay.categoryName,
            description: `Settled payable: ${pay.supplierName}`,
            amountPaise: pay.amountPaise,
            isHouseholdDraw: false,
            provenance: paymentMode === 'UPI' ? 'CONFIRMED' : 'MANUAL',
            status: 'POSTED',
          })
          .returning();

        const [updated] = await tx
          .update(supplierPayables)
          .set({ status: 'PAID', paidTransactionId: expTx.id, updatedAt: new Date() })
          .where(eq(supplierPayables.id, pay.id))
          .returning();

        await tx.insert(outboxEvents).values({
          eventType: 'TRANSACTION_RECORDED',
          aggregateType: 'TRANSACTION',
          aggregateId: expTx.id,
          payload: { businessId: pay.businessId },
          state: 'PENDING',
        });

        return updated;
      });

      await triggerOutboxProcessing();
      return res.json({ payable: result });
    } catch (err) {
      console.error('PATCH /payables/:id/mark-paid error:', err);
      return res.status(500).json({ error: 'Failed to settle payable.' });
    }
  }
);

// 7. Daily Close (Physical Cash Count vs Expected Cash Reconciliation in V1 Business)
const dailyCloseSchema = z.object({
  closeDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  countedCashRupees: z.number().min(0).max(50000000),
  notes: z.string().trim().max(240).optional(),
});

cashbookAndPlansRouter.get(
  '/businesses/:businessId/daily-close',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      if (!(await assertBusinessAccess(req.authUser!.id, businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      const rows = await db
        .select()
        .from(dailyCloses)
        .where(eq(dailyCloses.businessId, businessId))
        .orderBy(desc(dailyCloses.closeDate))
        .limit(30);
      return res.json({ dailyCloses: rows });
    } catch (err) {
      console.error('GET /daily-close error:', err);
      return res.status(500).json({ error: 'Failed to load daily closes.' });
    }
  }
);

cashbookAndPlansRouter.post(
  '/businesses/:businessId/daily-close',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      if (!(await assertBusinessAccess(req.authUser!.id, businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      const parsed = dailyCloseSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Counted physical cash cannot be negative.' });
      }

      const [biz] = await db
        .select()
        .from(businesses)
        .where(eq(businesses.id, businessId))
        .limit(1);
      if (!biz) return res.status(404).json({ error: 'Business not found.' });

      // Calculate expected physical cash strictly from physical CASH entries + openingCashPaise
      // (Never mixes UPI bank transfers into physical cash box!)
      const txRows = await db
        .select()
        .from(transactions)
        .where(eq(transactions.businessId, businessId));

      let expectedCashPaise = biz.openingCashPaise;
      for (const tx of txRows) {
        if (tx.status !== 'POSTED' || tx.paymentMode !== 'CASH') continue;
        const sign = tx.isReversal ? -1 : 1;
        if (tx.type === 'INCOME') {
          expectedCashPaise += sign * tx.amountPaise;
        } else if (
          tx.type === 'BUSINESS_EXPENSE' ||
          tx.type === 'COMMITMENT' ||
          tx.type === 'HOUSEHOLD_DRAW' ||
          tx.type === 'LOAN_REPAYMENT'
        ) {
          expectedCashPaise -= sign * tx.amountPaise;
        }
      }

      const countedCashPaise = rupeesToPaise(parsed.data.countedCashRupees);
      const variancePaise = countedCashPaise - expectedCashPaise;

      const created = await db.transaction(async (tx) => {
        const [dc] = await tx
          .insert(dailyCloses)
          .values({
            businessId,
            closeDate: parsed.data.closeDate,
            expectedCashPaise,
            countedCashPaise,
            variancePaise,
            notes: parsed.data.notes || null,
          })
          .returning();

        await tx.insert(auditLogs).values({
          actorUserId: req.authUser!.id,
          actorName: req.authUser!.fullName,
          actorRole: req.authUser!.role,
          action: 'DAILY_CLOSE_RECORDED',
          entityType: 'DAILY_CLOSE',
          entityId: dc.id,
          metadata: { expectedCashPaise, countedCashPaise, variancePaise },
        });

        await tx.insert(outboxEvents).values({
          eventType: 'TRANSACTION_RECORDED',
          aggregateType: 'DAILY_CLOSE',
          aggregateId: dc.id,
          payload: { businessId },
          state: 'PENDING',
        });

        return dc;
      });

      await triggerOutboxProcessing();
      return res.status(201).json({ dailyClose: created });
    } catch (err) {
      console.error('POST /daily-close error:', err);
      return res.status(500).json({ error: 'Failed to save daily close.' });
    }
  }
);

// 8. V3 Cash Plans & 3-Scenario Forecast Engine
cashbookAndPlansRouter.get(
  '/businesses/:businessId/cash-plans',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      if (!(await assertBusinessAccess(req.authUser!.id, businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      const [activePlan] = await db
        .select()
        .from(cashPlans)
        .where(and(eq(cashPlans.businessId, businessId), eq(cashPlans.status, 'ACTIVE')))
        .orderBy(desc(cashPlans.updatedAt))
        .limit(1);

      const lines = activePlan
        ? await db
            .select()
            .from(cashPlanLines)
            .where(eq(cashPlanLines.planId, activePlan.id))
            .orderBy(asc(cashPlanLines.lineDate))
        : [];

      const { summary, intelligence } = await recomputeBusinessIntelligence(businessId, {
        emitAlerts: false,
      });

      return res.json({ plan: activePlan || null, lines, summary, intelligence });
    } catch (err) {
      console.error('GET /cash-plans error:', err);
      return res.status(500).json({ error: 'Failed to load cash plan.' });
    }
  }
);

const saveCashPlanSchema = z.object({
  businessId: z.string().uuid(),
  title: z.string().trim().min(2).max(120).default('30-Day Cash Plan'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reserveFloorRupees: z.number().min(0).max(50000000),
  conservativeHaircutPct: z.number().min(5).max(60).default(25),
  optimisticLiftPct: z.number().min(5).max(50).default(15),
  notes: z.string().trim().max(240).optional(),
  lines: z.array(
    z.object({
      lineDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      lineType: z.enum([
        'EXPECTED_RECEIPT',
        'ESSENTIAL_OUTFLOW',
        'COMMITTED_OUTFLOW',
        'PLANNED_HOUSEHOLD',
      ]),
      label: z.string().trim().min(2).max(120),
      estimateAmountRupees: z.number().positive().max(50000000),
      confidenceLabel: z
        .enum(['CONFIRMED_EVENT', 'HISTORICAL_BENCHMARK', 'ESTIMATE'])
        .default('ESTIMATE'),
      sourceNote: z.string().trim().max(180).optional(),
    })
  ),
});

cashbookAndPlansRouter.post('/cash-plans', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = saveCashPlanSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid cash plan payload.', issues: parsed.error.issues });
    }
    const input = parsed.data;
    if (!(await assertBusinessAccess(req.authUser!.id, input.businessId))) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const savedPlan = await db.transaction(async (tx) => {
      // Archive previous active plans
      await tx
        .update(cashPlans)
        .set({ status: 'ARCHIVED', updatedAt: new Date() })
        .where(and(eq(cashPlans.businessId, input.businessId), eq(cashPlans.status, 'ACTIVE')));

      const [newPlan] = await tx
        .insert(cashPlans)
        .values({
          businessId: input.businessId,
          title: input.title,
          startDate: input.startDate,
          endDate: input.endDate,
          reserveFloorPaise: rupeesToPaise(input.reserveFloorRupees),
          assumptions: {
            conservativeHaircutPct: input.conservativeHaircutPct,
            optimisticLiftPct: input.optimisticLiftPct,
            notes: input.notes,
          },
          status: 'ACTIVE',
        })
        .returning();

      if (input.lines.length > 0) {
        await tx.insert(cashPlanLines).values(
          input.lines.map((l) => ({
            planId: newPlan.id,
            lineDate: l.lineDate,
            lineType: l.lineType,
            label: l.label,
            estimateAmountPaise: rupeesToPaise(l.estimateAmountRupees),
            confidenceLabel: l.confidenceLabel,
            sourceNote: l.sourceNote || null,
          }))
        );
      }

      await tx.insert(outboxEvents).values({
        eventType: 'CASH_PLAN_UPDATED',
        aggregateType: 'CASH_PLAN',
        aggregateId: newPlan.id,
        payload: { businessId: input.businessId, planId: newPlan.id },
        state: 'PENDING',
      });

      return newPlan;
    });

    const { summary, intelligence } = await recomputeBusinessIntelligence(input.businessId, {
      emitAlerts: false,
    });
    const savedLines = await db
      .select()
      .from(cashPlanLines)
      .where(eq(cashPlanLines.planId, savedPlan.id))
      .orderBy(asc(cashPlanLines.lineDate));

    await triggerOutboxProcessing();
    return res.status(201).json({ plan: savedPlan, lines: savedLines, summary, intelligence });
  } catch (err) {
    console.error('POST /cash-plans error:', err);
    return res.status(500).json({ error: 'Failed to save cash plan.' });
  }
});

// 9. V4 Reports Export -> Saves CSV to Private Vault & returns short-lived HMAC signed URL
cashbookAndPlansRouter.get(
  '/businesses/:businessId/reports/export',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      if (!(await assertBusinessAccess(req.authUser!.id, businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      const [biz] = await db
        .select()
        .from(businesses)
        .where(eq(businesses.id, businessId))
        .limit(1);
      if (!biz) return res.status(404).json({ error: 'Business not found.' });

      const txRows = await db
        .select()
        .from(transactions)
        .where(eq(transactions.businessId, businessId))
        .orderBy(desc(transactions.entryDate));

      const csvLines = [
        'Date,Type,Category,PaymentMode,AmountINR,Status,Provenance,Description',
        ...txRows.map((t) => {
          const safeDesc = `"${t.description.replace(/"/g, '""')}"`;
          const amt = paiseToRupees(t.isReversal ? -t.amountPaise : t.amountPaise).toFixed(2);
          return `${t.entryDate},${t.type},${t.categoryName},${t.paymentMode},${amt},${t.status},${t.provenance},${safeDesc}`;
        }),
      ];

      const fileName = `samriddhi-cashflow-${biz.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.csv`;
      const saved = await savePrivateObject({
        folder: 'exports',
        fileName,
        contentBuffer: Buffer.from(csvLines.join('\n'), 'utf8'),
        contentType: 'text/csv',
      });

      const signed = await generateSignedDownloadUrl({
        privateObjectKey: saved.privateObjectKey,
        actorUserId: req.authUser!.id,
        mimeType: 'text/csv',
        downloadName: fileName,
        ttlSeconds: 300,
      });

      await db.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'REPORT_EXPORTED',
        entityType: 'BUSINESS',
        entityId: businessId,
        metadata: { fileName, rowsCount: txRows.length, summaryNote: formatPaiseINR(biz.openingCashPaise) },
      });

      return res.json({
        fileName,
        signedUrl: signed.signedUrl,
        expiresAt: signed.expiresAt,
        rowsCount: txRows.length,
      });
    } catch (err) {
      console.error('GET /reports/export error:', err);
      return res.status(500).json({ error: 'Failed to generate export.' });
    }
  }
);
