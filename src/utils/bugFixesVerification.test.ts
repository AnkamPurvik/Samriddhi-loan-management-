import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { IncomingMessage, ServerResponse } from 'node:http';
import type net from 'node:net';
import { Duplex } from 'node:stream';
import type { Express } from 'express';

// Isolate test PGlite database in a temporary directory before importing server/DB modules
const tempPgDir = path.join(os.tmpdir(), `samriddhi-bugfix-verify-pg-${Date.now()}`);
process.env.PGLITE_DATA_DIR = tempPgDir;
process.env.SESSION_SIGNING_SECRET =
  process.env.SESSION_SIGNING_SECRET || 'test-session-signing-secret-32-chars-minimum';
process.env.VAULT_SIGNING_SECRET =
  process.env.VAULT_SIGNING_SECRET || 'test-vault-signing-secret-32-chars-minimum';

const { createApiApp } = await import('../server/app.ts');
const {
  PUBLIC_ROUTES,
  VENDOR_ROUTES,
  LENDER_ROUTES,
  ADMIN_ROUTES,
  normalizeRoutePath,
  isAdminRoute,
  isValidAdminRoute,
  isValidPlatformRoute,
  getDefaultHomeRoute,
} = await import('../lib/routes.ts');
const { ApiError, apiRequest } = await import('../lib/apiClient.ts');

/**
 * In-process Express request dispatcher using Node IncomingMessage + ServerResponse
 * (requires zero TCP socket binding).
 */
async function injectExpress(
  app: Express,
  opts: { method: string; url: string; headers?: Record<string, string>; body?: unknown }
): Promise<{ status: number; headers: Record<string, string | string[]>; json: any }> {
  const payload = opts.body !== undefined ? JSON.stringify(opts.body) : null;
  const socket = Object.assign(
    new Duplex({
      read() {},
      write(_chunk, _enc, cb) {
        cb();
      },
    }),
    { remoteAddress: '127.0.0.1' }
  ) as unknown as net.Socket;

  const req = new IncomingMessage(socket);
  req.method = opts.method.toUpperCase();
  req.url = opts.url;
  req.headers = {
    host: 'localhost',
    'accept-encoding': 'identity',
    ...(payload
      ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) }
      : {}),
    ...Object.fromEntries(
      Object.entries(opts.headers || {}).map(([k, v]) => [k.toLowerCase(), v])
    ),
  };

  const chunks: Buffer[] = [];
  const res = new ServerResponse(req);
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  res.write = ((chunk: unknown, ...rest: unknown[]) => {
    if (chunk !== undefined && chunk !== null) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    return (origWrite as (...a: unknown[]) => boolean)(chunk, ...rest);
  }) as typeof res.write;

  return new Promise((resolve, reject) => {
    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const ret = (origEnd as (...a: unknown[]) => ServerResponse)(chunk, ...rest);
      const rawText = Buffer.concat(chunks).toString('utf8');
      let parsed: unknown = rawText;
      try {
        parsed = rawText ? JSON.parse(rawText) : {};
      } catch {
        // preserve raw string if non-JSON
      }
      const headersOut: Record<string, string | string[]> = {};
      for (const [k, v] of Object.entries(res.getHeaders())) {
        if (v !== undefined) headersOut[k.toLowerCase()] = v as string | string[];
      }
      resolve({ status: res.statusCode, headers: headersOut, json: parsed });
      return ret;
    }) as typeof res.end;

    (app as unknown as (r: IncomingMessage, s: ServerResponse, next: (e?: unknown) => void) => void)(
      req,
      res,
      (err?: unknown) => {
        if (err) reject(err);
      }
    );

    process.nextTick(() => {
      if (payload) req.push(Buffer.from(payload, 'utf8'));
      req.push(null);
    });
  });
}

test('BUG-01: POST /api/v1/transactions records all 3 Fast Daily Sheet legs with idempotency deduplication and rejects legacy 404 path', async () => {
  const app = createApiApp();
  try {
    const health = await injectExpress(app, { method: 'GET', url: '/api/v1/health?deep=1' });
    assert.equal(health.status, 200);
    assert.equal(health.json.status, 'ok');

    // Authenticate as Demo Vendor (or create business)
    const demoSession = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/demo-session',
      body: { role: 'VENDOR' },
    });
    assert.equal(demoSession.status, 200);
    const token: string = demoSession.json.token;
    const businessId: string = demoSession.json.businesses[0].id;
    assert.ok(token);
    assert.ok(businessId);

    const today = new Date().toISOString().slice(0, 10);
    const stamp = Date.now();

    // Confirm legacy mismatched path returns HTTP 404
    const legacyPost = await injectExpress(app, {
      method: 'POST',
      url: `/api/v1/businesses/${businessId}/transactions`,
      headers: { Authorization: `Bearer ${token}` },
      body: {
        entryDate: today,
        type: 'INCOME',
        paymentMode: 'UPI',
        categoryName: 'Retail Counter Sales',
        description: 'Legacy endpoint check',
        amountRupees: 5000,
      },
    });
    assert.equal(legacyPost.status, 404);
    assert.equal(legacyPost.json.error, 'API endpoint not found.');

    // Post the 3 Fast Daily Sheet legs to POST /api/v1/transactions
    const legs = [
      {
        businessId,
        entryDate: today,
        type: 'INCOME',
        paymentMode: 'UPI',
        categoryName: 'Retail Counter Sales',
        description: 'Daily Batch — UPI Counter Sales',
        amountRupees: 5000,
        idempotencyKey: `batch-${businessId.slice(0, 6)}-${stamp}-upi`,
        expectedPaise: 500000,
      },
      {
        businessId,
        entryDate: today,
        type: 'INCOME',
        paymentMode: 'CASH',
        categoryName: 'Retail Counter Sales',
        description: 'Daily Batch — Cash Counter Sales',
        amountRupees: 670,
        idempotencyKey: `batch-${businessId.slice(0, 6)}-${stamp}-cash`,
        expectedPaise: 67000,
      },
      {
        businessId,
        entryDate: today,
        type: 'BUSINESS_EXPENSE',
        paymentMode: 'CASH',
        categoryName: 'Stock / Raw Materials',
        description: 'Daily Batch — Stock & Wholesale Spend',
        amountRupees: 2000,
        idempotencyKey: `batch-${businessId.slice(0, 6)}-${stamp}-stock`,
        expectedPaise: 200000,
      },
    ];

    const createdIds: string[] = [];
    for (const leg of legs) {
      const { expectedPaise, ...body } = leg;
      const res = await injectExpress(app, {
        method: 'POST',
        url: '/api/v1/transactions',
        headers: { Authorization: `Bearer ${token}` },
        body,
      });
      assert.equal(res.status, 201);
      assert.ok(res.json.transaction?.id);
      assert.equal(res.json.transaction.businessId, businessId);
      assert.equal(res.json.transaction.amountPaise, expectedPaise);
      assert.equal(res.json.transaction.idempotencyKey, leg.idempotencyKey);
      createdIds.push(res.json.transaction.id);
    }

    // Re-sending the exact same idempotencyKey returns HTTP 200 with deduplicated: true
    for (let i = 0; i < legs.length; i += 1) {
      const { expectedPaise: _omit, ...body } = legs[i];
      const dupRes = await injectExpress(app, {
        method: 'POST',
        url: '/api/v1/transactions',
        headers: { Authorization: `Bearer ${token}` },
        body,
      });
      assert.equal(dupRes.status, 200);
      assert.equal(dupRes.json.deduplicated, true);
      assert.equal(dupRes.json.transaction?.id, createdIds[i]);
    }

    // Verify all 3 created transaction IDs appear once in GET /api/v1/businesses/:businessId/transactions
    const listRes = await injectExpress(app, {
      method: 'GET',
      url: `/api/v1/businesses/${businessId}/transactions`,
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(listRes.status, 200);
    const matchingRows = (listRes.json.transactions as Array<{ id: string }>).filter((tx) =>
      createdIds.includes(tx.id)
    );
    assert.equal(matchingRows.length, 3);

    // Regression check: VendorBusinessV1.tsx no longer posts to /businesses/${activeBusinessId}/transactions
    const vendorBusinessPath = path.resolve(
      process.cwd(),
      'src/components/vendor/VendorBusinessV1.tsx'
    );
    const vendorBusinessSource = fs.readFileSync(vendorBusinessPath, 'utf8');
    assert.equal(
      vendorBusinessSource.includes('/businesses/${activeBusinessId}/transactions'),
      false,
      'VendorBusinessV1.tsx must not call the non-existent /businesses/:id/transactions POST endpoint'
    );

    // Boundary: Partial Fast Daily Sheet (UPI-only non-zero) with decimal rupees (125.50 -> 12550 paise)
    const partialRes = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/transactions',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        businessId,
        entryDate: today,
        type: 'INCOME',
        paymentMode: 'UPI',
        categoryName: 'Retail Counter Sales',
        description: 'Daily Batch — UPI Counter Sales',
        amountRupees: 125.5,
        idempotencyKey: `batch-${businessId.slice(0, 6)}-${stamp}-partial-upi`,
      },
    });
    assert.equal(partialRes.status, 201);
    assert.equal(partialRes.json.transaction?.amountPaise, 12550);

    // Concurrency: Parallel identical POST /api/v1/transactions with same idempotencyKey must not 500 or duplicate
    const concurrentKey = `concurrent-${businessId.slice(0, 6)}-${stamp}`;
    const concurrentBody = {
      businessId,
      entryDate: today,
      type: 'INCOME',
      paymentMode: 'UPI',
      categoryName: 'Retail Counter Sales',
      description: 'Concurrent idempotency check',
      amountRupees: 125.5,
      idempotencyKey: concurrentKey,
    };
    const concurrentResults = await Promise.all([
      injectExpress(app, {
        method: 'POST',
        url: '/api/v1/transactions',
        headers: { Authorization: `Bearer ${token}` },
        body: concurrentBody,
      }),
      injectExpress(app, {
        method: 'POST',
        url: '/api/v1/transactions',
        headers: { Authorization: `Bearer ${token}` },
        body: concurrentBody,
      }),
      injectExpress(app, {
        method: 'POST',
        url: '/api/v1/transactions',
        headers: { Authorization: `Bearer ${token}` },
        body: concurrentBody,
      }),
    ]);

    for (const r of concurrentResults) {
      assert.ok(
        r.status === 201 || r.status === 200,
        `Expected 200 or 201 under concurrent idempotency retry, got ${r.status}: ${JSON.stringify(r.json)}`
      );
    }
    const createdCount = concurrentResults.filter((r) => r.status === 201).length;
    const dedupCount = concurrentResults.filter(
      (r) => r.status === 200 && r.json?.deduplicated === true
    ).length;
    assert.equal(createdCount, 1);
    assert.equal(dedupCount, 2);

    const postConcurrentList = await injectExpress(app, {
      method: 'GET',
      url: `/api/v1/businesses/${businessId}/transactions`,
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(postConcurrentList.status, 200);
    const concurrentRows = (
      postConcurrentList.json.transactions as Array<{ idempotencyKey?: string | null }>
    ).filter((tx) => tx.idempotencyKey === concurrentKey);
    assert.equal(concurrentRows.length, 1);

    // Atomic single-request Fast Daily Sheet batch post (/transactions/batch)
    const atomicBatchRes = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/transactions/batch',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        businessId,
        entries: [
          {
            entryDate: today,
            type: 'INCOME',
            paymentMode: 'UPI',
            categoryName: 'Retail Counter Sales',
            description: 'Atomic Batch — UPI',
            amountRupees: 5000,
            idempotencyKey: `atomic-${businessId.slice(0, 6)}-${stamp}-upi`,
          },
          {
            entryDate: today,
            type: 'INCOME',
            paymentMode: 'CASH',
            categoryName: 'Retail Counter Sales',
            description: 'Atomic Batch — Cash',
            amountRupees: 670,
            idempotencyKey: `atomic-${businessId.slice(0, 6)}-${stamp}-cash`,
          },
          {
            entryDate: today,
            type: 'BUSINESS_EXPENSE',
            paymentMode: 'CASH',
            categoryName: 'Stock / Raw Materials',
            description: 'Atomic Batch — Stock',
            amountRupees: 2000,
            idempotencyKey: `atomic-${businessId.slice(0, 6)}-${stamp}-stock`,
          },
        ],
      },
    });
    assert.equal(atomicBatchRes.status, 201);
    assert.equal(atomicBatchRes.json.count, 3);
    assert.equal(atomicBatchRes.json.transactions.length, 3);

    const atomicBatchDup = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/transactions/batch',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        businessId,
        entries: [
          {
            entryDate: today,
            type: 'INCOME',
            paymentMode: 'UPI',
            categoryName: 'Retail Counter Sales',
            description: 'Atomic Batch — UPI',
            amountRupees: 5000,
            idempotencyKey: `atomic-${businessId.slice(0, 6)}-${stamp}-upi`,
          },
        ],
      },
    });
    assert.equal(atomicBatchDup.status, 200);
    assert.equal(atomicBatchDup.json.deduplicated, true);
  } finally {
    // Allow any setImmediate background outbox tick from POST /transactions to settle before removing PGlite dir
    const { processOutboxBatchOnce } = await import('../server/worker/outboxWorker.ts');
    await new Promise((resolve) => setTimeout(resolve, 150));
    await processOutboxBatchOnce().catch(() => {});
  }
});

test.after(() => {
  fs.rmSync(tempPgDir, { recursive: true, force: true });
});

test('BUG-02 & BUG-03: Route allowlists, normalization, admin guards, 404 detection, and default home routes', () => {
  // Normalization preserves '/' and strips trailing slashes, query strings, and hash fragments
  assert.equal(normalizeRoutePath('/'), '/');
  assert.equal(normalizeRoutePath('///'), '/');
  assert.equal(normalizeRoutePath(''), '/');
  assert.equal(normalizeRoutePath('/app/business/'), '/app/business');
  assert.equal(normalizeRoutePath('/app/business///'), '/app/business');
  assert.equal(normalizeRoutePath('/app/business?action=add'), '/app/business');
  assert.equal(normalizeRoutePath('/login/?demo=vendor&autostart=1'), '/login');
  assert.equal(normalizeRoutePath('/admin/overview/#audit'), '/admin/overview');

  // Every valid public, vendor, lender, and admin route is accepted
  for (const route of PUBLIC_ROUTES) {
    assert.equal(isValidPlatformRoute(route), true, `Expected public route valid: ${route}`);
    assert.equal(isValidPlatformRoute(`${route}/`), true, `Expected trailing slash valid: ${route}/`);
  }
  for (const route of VENDOR_ROUTES) {
    assert.equal(isValidPlatformRoute(route), true, `Expected vendor route valid: ${route}`);
    assert.equal(isValidPlatformRoute(`${route}?action=add`), true);
    assert.equal(isAdminRoute(route), false);
  }
  for (const route of LENDER_ROUTES) {
    assert.equal(isValidPlatformRoute(route), true, `Expected lender route valid: ${route}`);
    assert.equal(isValidPlatformRoute(`${route}/`), true);
    assert.equal(isAdminRoute(route), false);
  }
  for (const route of ADMIN_ROUTES) {
    assert.equal(isValidPlatformRoute(route), true, `Expected admin route valid: ${route}`);
    assert.equal(isAdminRoute(route), true, `Expected isAdminRoute true for ${route}`);
    assert.equal(isValidAdminRoute(route), true, `Expected isValidAdminRoute true for ${route}`);
    assert.equal(isValidAdminRoute(`${route}/`), true);
  }

  // /admin/login is an admin-namespace path for routing guard purposes, valid as a platform route,
  // and distinct from authenticated ADMIN_ROUTES
  assert.equal(isAdminRoute('/admin/login'), true);
  assert.equal(isValidPlatformRoute('/admin/login'), true);
  assert.equal(isValidAdminRoute('/admin/login'), false);

  // Unknown and bogus routes are rejected cleanly
  for (const invalidPath of [
    '/nonexistent-page',
    '/nonexistent-page/',
    '/nonexistent-page?foo=bar',
    '/app/nonexistent',
    '/lender/unknown',
    '/admin/bogus',
    '/admin/bogus?tab=1',
  ]) {
    assert.equal(isValidPlatformRoute(invalidPath), false, `Expected invalid route: ${invalidPath}`);
  }

  // /admin/bogus is caught by isAdminRoute (for BUG-02 guard) but invalid in isValidAdminRoute
  assert.equal(isAdminRoute('/admin/bogus'), true);
  assert.equal(isValidAdminRoute('/admin/bogus'), false);
  assert.equal(isAdminRoute('/administrator'), false);

  // Role-based default home routes
  assert.equal(getDefaultHomeRoute('PLATFORM_ADMIN'), '/admin/overview');
  assert.equal(getDefaultHomeRoute('LENDER_OFFICER'), '/lender/overview');
  assert.equal(getDefaultHomeRoute('LENDER_ADMIN'), '/lender/overview');
  assert.equal(getDefaultHomeRoute('VENDOR'), '/app/home');
  assert.equal(getDefaultHomeRoute(null), '/');
  assert.equal(getDefaultHomeRoute(undefined), '/');

  // Trailing slashes & case-sensitivity edge cases
  assert.equal(normalizeRoutePath('/admin/'), '/admin');
  assert.equal(isAdminRoute('/admin/'), true);
  assert.equal(isValidAdminRoute('/admin/'), true);
  assert.equal(isAdminRoute('/admin/login/'), true);
  assert.equal(isValidPlatformRoute('/admin/login/'), true);
  assert.equal(isValidPlatformRoute('/app/business/?action=add'), true);
  assert.equal(isAdminRoute('/Admin'), false);
  assert.equal(isValidPlatformRoute('/Admin'), false);
  assert.equal(isValidPlatformRoute('/NONEXISTENT'), false);
});

test('BUG-04: apiRequest normalizes network TypeError rejections into ApiError(NETWORK_OFFLINE, status 0) and preserves HTTP ApiErrors', async () => {
  const originalFetch = globalThis.fetch;

  try {
    for (const status of [400, 401, 404]) {
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: `HTTP ${status} error`, code: `ERR_${status}` }), {
          status,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      await assert.rejects(
        () => apiRequest('/businesses/test-biz/transactions'),
        (err: unknown) => {
          assert.ok(err instanceof ApiError);
          assert.equal(err.status, status);
          assert.equal(err.code, `ERR_${status}`);
          assert.equal(err.message, `HTTP ${status} error`);
          return true;
        }
      );
    }

    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await assert.rejects(
      () => apiRequest('/businesses/test-biz/transactions'),
      (err: unknown) => {
        assert.ok(err instanceof ApiError, 'Expected error to be instance of ApiError');
        assert.equal(err.code, 'NETWORK_OFFLINE');
        assert.equal(err.status, 0);
        assert.equal(err.message.includes('Failed to fetch'), false);
        assert.match(err.message, /offline/i);
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('BUG-04, BUG-07 & BUG-12: Source regression guards for cache isolation, modal lock, and noValidate on all 8 auth forms', () => {
  const vendorBusinessSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/vendor/VendorBusinessV1.tsx'),
    'utf8'
  );
  assert.match(vendorBusinessSource, /samriddhi:v1:business-cache:\$\{userId \|\| 'anon'\}:\$\{businessId\}/);
  assert.match(vendorBusinessSource, /e\.key === 'Escape' && !submittingEntry/);
  assert.match(vendorBusinessSource, /if \(!submittingEntry\) closeAddModal\(\)/);

  const authSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PlatformAuthOnboarding.tsx'),
    'utf8'
  );
  const formTags = authSource.match(/<form\b[\s\S]*?>/g) || [];
  assert.equal(formTags.length, 8, `Expected 8 <form> elements, found ${formTags.length}`);
  for (const tag of formTags) {
    assert.ok(/\bnoValidate\b/.test(tag), `Expected noValidate on form tag: ${tag}`);
  }
});

test('T3: Reconciliation resolve enforces 422 without bank credit, 409 idempotency on double-submit, partial allocation, and full reversal restoration', async () => {
  const app = createApiApp();

  const [vendorRes, lenderRes] = await Promise.all([
    injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/demo-session',
      body: { role: 'VENDOR' },
    }),
    injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/demo-session',
      body: { role: 'LENDER_OFFICER' },
    }),
  ]);
  assert.equal(vendorRes.status, 200);
  assert.equal(lenderRes.status, 200);

  const vendorToken = vendorRes.json.token as string;
  const lenderToken = lenderRes.json.token as string;
  const bizId = vendorRes.json.businesses[0].id as string;

  // Fetch seeded loan
  const loansRes = await injectExpress(app, {
    method: 'GET',
    url: `/api/v1/businesses/${bizId}/loans`,
    headers: { Authorization: `Bearer ${vendorToken}` },
  });
  assert.equal(loansRes.status, 200);
  const loan = loansRes.json.loans[0];
  const openSched = loan.schedule.find((s: { status: string }) => s.status !== 'CONFIRMED');
  assert.ok(openSched, 'Expected an open non-confirmed installment');
  const initialOutstanding = loan.outstandingPrincipalPaise as number;

  // 1. Vendor reports a payment (no bank credit verified yet)
  const repRes = await injectExpress(app, {
    method: 'POST',
    url: '/api/v1/payments',
    headers: { Authorization: `Bearer ${vendorToken}` },
    body: {
      loanId: loan.id,
      scheduleId: openSched.id,
      amountRupees: Math.round(openSched.totalDuePaise) / 100,
      paymentDate: new Date().toISOString().slice(0, 10),
      paymentMode: 'UPI',
      referenceNumber: `UTR-T3-${Date.now()}`,
      idempotencyKey: `pmt-t3-${Date.now()}`,
    },
  });
  assert.equal(repRes.status, 201);
  const pmtId = repRes.json.payment.id as string;
  const reportedAmountPaise = repRes.json.payment.amountPaise as number;

  // 2. CONFIRM_EXACT without bank credit returns 422
  const noBankRes = await injectExpress(app, {
    method: 'POST',
    url: `/api/v1/lender/reconciliation/${pmtId}/resolve`,
    headers: { Authorization: `Bearer ${lenderToken}` },
    body: {
      action: 'CONFIRM_EXACT',
      officerNote: 'Attempt confirm without bank credit',
    },
  });
  assert.equal(noBankRes.status, 422);

  // 3. ALLOCATE_PARTIAL allocates integer paise < claimed, keeps remaining due on schedule
  const partialPaise = Math.floor(reportedAmountPaise / 2);
  const partialRes = await injectExpress(app, {
    method: 'POST',
    url: `/api/v1/lender/reconciliation/${pmtId}/resolve`,
    headers: { Authorization: `Bearer ${lenderToken}` },
    body: {
      action: 'ALLOCATE_PARTIAL',
      verifiedAmountPaise: partialPaise,
      providerReference: repRes.json.payment.referenceNumber,
      officerNote: 'Verified half bank credit settlement',
    },
  });
  assert.equal(partialRes.status, 200);
  assert.equal(partialRes.json.payment.status, 'PARTIAL');
  assert.equal(partialRes.json.payment.confirmedAmountPaise, partialPaise);

  const afterPartialLoans = await injectExpress(app, {
    method: 'GET',
    url: `/api/v1/businesses/${bizId}/loans`,
    headers: { Authorization: `Bearer ${vendorToken}` },
  });
  const afterPartialSched = afterPartialLoans.json.loans[0].schedule.find(
    (s: { id: string }) => s.id === openSched.id
  );
  assert.equal(afterPartialSched.status, 'PARTIAL');
  assert.equal(afterPartialSched.paidTotalPaise, partialPaise);
  assert.ok(
    afterPartialLoans.json.loans[0].outstandingPrincipalPaise <= initialOutstanding,
    'Outstanding principal should reflect partial principal allocation'
  );

  // 4. REVERSE_EXCEPTION restores schedule paid*Paise, deletes allocations, restores loan principal
  const reverseRes = await injectExpress(app, {
    method: 'POST',
    url: `/api/v1/lender/reconciliation/${pmtId}/resolve`,
    headers: { Authorization: `Bearer ${lenderToken}` },
    body: {
      action: 'REVERSE_EXCEPTION',
      officerNote: 'Reversing partial settlement after bank recall',
    },
  });
  assert.equal(reverseRes.status, 200);
  assert.equal(reverseRes.json.payment.status, 'REVERSED');

  const afterReverseLoans = await injectExpress(app, {
    method: 'GET',
    url: `/api/v1/businesses/${bizId}/loans`,
    headers: { Authorization: `Bearer ${vendorToken}` },
  });
  const afterReverseSched = afterReverseLoans.json.loans[0].schedule.find(
    (s: { id: string }) => s.id === openSched.id
  );
  assert.equal(afterReverseSched.status, 'SCHEDULED');
  assert.equal(afterReverseSched.paidTotalPaise, 0);
  assert.equal(afterReverseLoans.json.loans[0].outstandingPrincipalPaise, initialOutstanding);

  // 5. Re-resolving REVERSED or concurrent double-submit on CONFIRMED returns 409
  const retryReversed = await injectExpress(app, {
    method: 'POST',
    url: `/api/v1/lender/reconciliation/${pmtId}/resolve`,
    headers: { Authorization: `Bearer ${lenderToken}` },
    body: {
      action: 'REVERSE_EXCEPTION',
      officerNote: 'Duplicate reverse check',
    },
  });
  assert.equal(retryReversed.status, 409);

  // Create second payment and test concurrent double CONFIRM_EXACT -> one 200, one 409
  const rep2 = await injectExpress(app, {
    method: 'POST',
    url: '/api/v1/payments',
    headers: { Authorization: `Bearer ${vendorToken}` },
    body: {
      loanId: loan.id,
      scheduleId: openSched.id,
      amountRupees: Math.round(openSched.totalDuePaise) / 100,
      paymentDate: new Date().toISOString().slice(0, 10),
      paymentMode: 'UPI',
      referenceNumber: `UTR-T3-CONC-${Date.now()}`,
      idempotencyKey: `pmt-t3-conc-${Date.now()}`,
    },
  });
  assert.equal(rep2.status, 201);
  const pmt2Id = rep2.json.payment.id as string;

  const [r1, r2] = await Promise.all([
    injectExpress(app, {
      method: 'POST',
      url: `/api/v1/lender/reconciliation/${pmt2Id}/resolve`,
      headers: { Authorization: `Bearer ${lenderToken}` },
      body: {
        action: 'CONFIRM_EXACT',
        verifiedAmountPaise: rep2.json.payment.amountPaise,
        providerReference: rep2.json.payment.referenceNumber,
        officerNote: 'Concurrent confirm #1',
      },
    }),
    injectExpress(app, {
      method: 'POST',
      url: `/api/v1/lender/reconciliation/${pmt2Id}/resolve`,
      headers: { Authorization: `Bearer ${lenderToken}` },
      body: {
        action: 'CONFIRM_EXACT',
        verifiedAmountPaise: rep2.json.payment.amountPaise,
        providerReference: rep2.json.payment.referenceNumber,
        officerNote: 'Concurrent confirm #2',
      },
    }),
  ]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [200, 409]);

  // Verify REVERSE_EXCEPTION inserted compensating isReversal LOAN_REPAYMENT row in cashbook
  const cashbookAfterRev = await injectExpress(app, {
    method: 'GET',
    url: `/api/v1/businesses/${bizId}/transactions`,
    headers: { Authorization: `Bearer ${vendorToken}` },
  });
  assert.equal(cashbookAfterRev.status, 200);
  const paymentTxs = (
    cashbookAfterRev.json.transactions as Array<{
      referenceId?: string | null;
      type: string;
      isReversal: boolean;
      amountPaise: number;
    }>
  ).filter((t) => t.referenceId === pmtId && t.type === 'LOAN_REPAYMENT');
  const netPaymentCashPaise = paymentTxs.reduce(
    (sum, t) => sum + (t.isReversal ? -1 : 1) * t.amountPaise,
    0
  );
  assert.equal(paymentTxs.length, 2, 'Original + compensating reversal row must both exist');
  assert.equal(netPaymentCashPaise, 0, 'Net cashbook repayment must restore to 0 after reversal');

  // Drain any background outbox tick scheduled during resolution before PGlite cleanup
  const { processOutboxBatchOnce } = await import('../server/worker/outboxWorker.ts');
  await new Promise((resolve) => setTimeout(resolve, 150));
  await processOutboxBatchOnce().catch(() => {});
});

test('T6 & T7: Provider callback tenant/status guards and POST /payments scoping & balance guards', async () => {
  const app = createApiApp();

  const [vendorRes, lenderRes] = await Promise.all([
    injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/demo-session',
      body: { role: 'VENDOR' },
    }),
    injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/demo-session',
      body: { role: 'LENDER_OFFICER' },
    }),
  ]);
  assert.equal(vendorRes.status, 200);
  assert.equal(lenderRes.status, 200);

  const vendorToken = vendorRes.json.token as string;
  const lenderToken = lenderRes.json.token as string;
  const bizId = vendorRes.json.businesses[0].id as string;

  const loansRes = await injectExpress(app, {
    method: 'GET',
    url: `/api/v1/businesses/${bizId}/loans`,
    headers: { Authorization: `Bearer ${vendorToken}` },
  });
  const loan = loansRes.json.loans[0];
  const openSched = loan.schedule.find((s: { status: string }) => s.status === 'SCHEDULED');
  assert.ok(openSched);

  // T7: invalid scheduleId (not belonging to loan) -> 400
  const badSchedRes = await injectExpress(app, {
    method: 'POST',
    url: '/api/v1/payments',
    headers: { Authorization: `Bearer ${vendorToken}` },
    body: {
      loanId: loan.id,
      scheduleId: '99999999-9999-4999-8999-999999999999',
      amountRupees: 1000,
      paymentDate: new Date().toISOString().slice(0, 10),
      paymentMode: 'UPI',
      referenceNumber: `UTR-BADSCHED-${Date.now()}`,
    },
  });
  assert.equal(badSchedRes.status, 400);

  // T7: amount exceeding remaining balance -> 400
  const overpayRes = await injectExpress(app, {
    method: 'POST',
    url: '/api/v1/payments',
    headers: { Authorization: `Bearer ${vendorToken}` },
    body: {
      loanId: loan.id,
      amountRupees: 999999,
      paymentDate: new Date().toISOString().slice(0, 10),
      paymentMode: 'UPI',
      referenceNumber: `UTR-OVERPAY-${Date.now()}`,
    },
  });
  assert.equal(overpayRes.status, 400);

  // Valid payment report -> 201
  const uniqueRef = `UTR-T6T7-${Date.now()}`;
  const validPayRes = await injectExpress(app, {
    method: 'POST',
    url: '/api/v1/payments',
    headers: { Authorization: `Bearer ${vendorToken}` },
    body: {
      loanId: loan.id,
      scheduleId: openSched.id,
      amountRupees: Math.round(openSched.totalDuePaise) / 100,
      paymentDate: new Date().toISOString().slice(0, 10),
      paymentMode: 'UPI',
      referenceNumber: uniqueRef,
      idempotencyKey: `idem-t6-${Date.now()}`,
    },
  });
  assert.equal(validPayRes.status, 201);
  const pmtId = validPayRes.json.payment.id as string;

  // T7: duplicate referenceNumber on same loan -> 409
  const dupRefRes = await injectExpress(app, {
    method: 'POST',
    url: '/api/v1/payments',
    headers: { Authorization: `Bearer ${vendorToken}` },
    body: {
      loanId: loan.id,
      scheduleId: openSched.id,
      amountRupees: Math.round(openSched.totalDuePaise) / 100,
      paymentDate: new Date().toISOString().slice(0, 10),
      paymentMode: 'UPI',
      referenceNumber: uniqueRef,
      idempotencyKey: `idem-t6-dup-${Date.now()}`,
    },
  });
  assert.equal(dupRefRes.status, 409);

  // T6: Cross-tenant lender officer cannot dispatch callback on another institution's loan -> 403
  const otherLenderSignup = await injectExpress(app, {
    method: 'POST',
    url: '/api/v1/auth/signup',
    body: {
      fullName: 'Other Institution Officer',
      username: `other_lender_${Date.now()}`,
      email: `other_lender_${Date.now()}@example.com`,
      password: 'Password123!',
      role: 'LENDER_OFFICER',
    },
  });
  assert.equal(otherLenderSignup.status, 201);
  const otherLenderToken = otherLenderSignup.json.token as string;

  const crossTenantCb = await injectExpress(app, {
    method: 'POST',
    url: '/api/v1/payments/provider-callback',
    headers: { Authorization: `Bearer ${otherLenderToken}` },
    body: {
      paymentId: pmtId,
      providerCallbackId: `CB-XTEN-${Date.now()}`,
      providerReference: uniqueRef,
      confirmedAmountRupees: Math.round(openSched.totalDuePaise) / 100,
    },
  });
  assert.equal(crossTenantCb.status, 403);

  // T6: Same-institution officer callback confirms once, duplicate ignores, new callbackId returns 409
  const cbId = `CB-OK-${Date.now()}`;
  const okCb = await injectExpress(app, {
    method: 'POST',
    url: '/api/v1/payments/provider-callback',
    headers: { Authorization: `Bearer ${lenderToken}` },
    body: {
      paymentId: pmtId,
      providerCallbackId: cbId,
      providerReference: uniqueRef,
      confirmedAmountRupees: Math.round(openSched.totalDuePaise) / 100,
    },
  });
  assert.equal(okCb.status, 200);
  assert.equal(okCb.json.outcome, 'CONFIRMED');

  const dupCb = await injectExpress(app, {
    method: 'POST',
    url: '/api/v1/payments/provider-callback',
    headers: { Authorization: `Bearer ${lenderToken}` },
    body: {
      paymentId: pmtId,
      providerCallbackId: cbId,
      providerReference: uniqueRef,
      confirmedAmountRupees: Math.round(openSched.totalDuePaise) / 100,
    },
  });
  assert.equal(dupCb.status, 200);
  assert.equal(dupCb.json.outcome, 'DUPLICATE_IGNORED');

  const secondNewCb = await injectExpress(app, {
    method: 'POST',
    url: '/api/v1/payments/provider-callback',
    headers: { Authorization: `Bearer ${lenderToken}` },
    body: {
      paymentId: pmtId,
      providerCallbackId: `CB-SECOND-${Date.now()}`,
      providerReference: uniqueRef,
      confirmedAmountRupees: Math.round(openSched.totalDuePaise) / 100,
    },
  });
  assert.equal(secondNewCb.status, 409);

  const { processOutboxBatchOnce } = await import('../server/worker/outboxWorker.ts');
  await new Promise((resolve) => setTimeout(resolve, 150));
  await processOutboxBatchOnce().catch(() => {});
});
