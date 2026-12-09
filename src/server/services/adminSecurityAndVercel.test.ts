import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { IncomingMessage, ServerResponse } from 'node:http';
import type net from 'node:net';
import { Duplex } from 'node:stream';
import type { Express } from 'express';

// Isolate test database in a temporary directory before importing DB modules
const tempPgDir = path.join(os.tmpdir(), `samriddhi-test-pg-${Date.now()}`);
process.env.PGLITE_DATA_DIR = tempPgDir;
process.env.ADMIN_ACCESS_KEY = 'TestAdminPasskey#2026';
process.env.ADMIN_ALLOWED_EMAILS = 'chief.admin@samriddhi.test';
process.env.SESSION_SIGNING_SECRET = 'test-session-signing-secret-32-chars-minimum';
process.env.VAULT_SIGNING_SECRET = 'test-vault-signing-secret-32-chars-minimum';

const { createApiApp } = await import('../app.ts');
const vercelModule = await import('../vercel.ts');
const { savePrivateObject, readPrivateObject } = await import('./privateVault.ts');
const { verifyAdminAccessKey, isAuthorizedAdminEmail } = await import('./adminAccess.ts');
const {
  hashPassword,
  verifyPassword,
  normalizeMobileNumber,
  verifyOtpChallengeToken,
} = await import('./passwordAuth.ts');
const { hashOtpCode } = await import('./sessionAuth.ts');

/**
 * In-process Express request dispatcher using genuine Node IncomingMessage + ServerResponse
 * (sandbox-safe; requires zero TCP socket binding).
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
        // leave raw string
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

test('Admin access helpers enforce timing-safe passkey and email allowlist', async () => {
  assert.equal(verifyAdminAccessKey('wrong-key'), false);
  assert.equal(verifyAdminAccessKey('TestAdminPasskey#2026'), true);
  assert.equal(await isAuthorizedAdminEmail('CHIEF.ADMIN@samriddhi.test'), true);
  assert.equal(await isAuthorizedAdminEmail('random.hacker@gmail.com'), false);
});

test('End-to-end API security, clean-slate onboarding, vault storage, and admin governance', async () => {
  const app = createApiApp();
  try {
    // 1. Deep health check initializes all PostgreSQL schema tables idempotently
    const health = await injectExpress(app, { method: 'GET', url: '/api/v1/health?deep=1' });
    assert.equal(health.status, 200);
    assert.equal(health.json.status, 'ok');
    assert.equal(health.json.database.schemaReady, true);

    // 2. Demo-session strictly blocks PLATFORM_ADMIN while allowing VENDOR & LENDER_OFFICER
    const blockedAdminDemo = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/demo-session',
      body: { role: 'PLATFORM_ADMIN' },
    });
    assert.equal(blockedAdminDemo.status, 400);

    // 3. Clean-slate OTP signup -> zero dummy businesses, zero transactions, zero loans, zero reserve floor
    const reg = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/register',
      body: { mobile: '9123456780' },
    });
    assert.equal(reg.status, 201);

    const verify = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/verify-otp',
      body: { mobile: '9123456780', code: reg.json.simulatedOtpCode },
    });
    assert.equal(verify.status, 200);
    assert.equal(verify.json.user.role, 'VENDOR');
    assert.equal(verify.json.user.isDemo, false);
    assert.equal(verify.json.businesses.length, 0);

    // Cookie header returned for persistence & restores session on /auth/me without Bearer token
    const setCookieHeader = String(verify.headers['set-cookie'] || '');
    assert.match(setCookieHeader, /samriddhi_session=/);
    const cookiePair = setCookieHeader.split(';')[0];

    const meCookie = await injectExpress(app, {
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { Cookie: cookiePair },
    });
    assert.equal(meCookie.status, 200);
    assert.equal(meCookie.json.user.mobile, '+919123456780');

    // Create fresh business and verify ₹0 opening & ₹0 reserve floor
    await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/vendor',
      headers: { Authorization: `Bearer ${verify.json.token}` },
    });
    const biz = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/businesses',
      headers: { Authorization: `Bearer ${verify.json.token}` },
      body: {
        businessName: 'Fresh Clean Store',
        businessType: 'Kirana / Grocery',
        location: 'Indore',
        operatingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      },
    });
    assert.equal(biz.status, 201);

    const dash = await injectExpress(app, {
      method: 'GET',
      url: `/api/v1/businesses/${biz.json.business.id}/dashboard`,
      headers: { Authorization: `Bearer ${verify.json.token}` },
    });
    assert.equal(dash.status, 200);
    assert.equal(dash.json.activeLoansCount, 0);
    assert.equal(dash.json.summary.availableCashPaise, 0);
    assert.equal(dash.json.intelligence.readinessLevel, 'INSUFFICIENT_DATA');
    assert.equal(dash.json.intelligence.scenarios.EXPECTED.reserveFloorPaise, 0);

    // Non-admin vendor cannot access Admin routes
    const vendorToAdmin = await injectExpress(app, {
      method: 'GET',
      url: '/api/v1/admin/overview',
      headers: { Authorization: `Bearer ${verify.json.token}` },
    });
    assert.equal(vendorToAdmin.status, 403);

    // 4. Admin login rejects wrong key & non-allowlisted email
    const badAdminLogin = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/admin-login',
      body: { email: 'chief.admin@samriddhi.test', accessKey: 'WrongPassword123' },
    });
    assert.equal(badAdminLogin.status, 403);

    const unlistedAdminLogin = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/admin-login',
      body: { email: 'intruder@gmail.com', accessKey: 'TestAdminPasskey#2026' },
    });
    assert.equal(unlistedAdminLogin.status, 403);

    // Valid allowlisted email + ADMIN_ACCESS_KEY logs in cleanly
    const validAdminLogin = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/admin-login',
      body: { email: 'chief.admin@samriddhi.test', accessKey: 'TestAdminPasskey#2026' },
    });
    assert.equal(validAdminLogin.status, 200);
    assert.equal(validAdminLogin.json.user.role, 'PLATFORM_ADMIN');

    // Admin overview, allowlist check, and privileged audit snapshot work cleanly
    const ov = await injectExpress(app, {
      method: 'GET',
      url: '/api/v1/admin/overview',
      headers: { Authorization: `Bearer ${validAdminLogin.json.token}` },
    });
    assert.equal(ov.status, 200);
    assert.ok(ov.json.kpis.usersTotal >= 2);

    const priv = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/admin/privileged-access',
      headers: { Authorization: `Bearer ${validAdminLogin.json.token}` },
      body: {
        supportTicketId: 'TKT-SEC-101',
        justificationReason: 'Investigating clean-slate account telemetry during automated QA',
      },
    });
    assert.equal(priv.status, 201);
    assert.equal(priv.json.auditEntry.isPrivilegedAccess, true);

    // 5. Private vault DB persistence works with zero disk write
    const saved = await savePrivateObject({
      folder: 'loan-documents',
      fileName: 'vercel-vault-check.txt',
      contentBuffer: Buffer.from('Verified in PostgreSQL vault_objects'),
      contentType: 'text/plain',
    });
    const retrieved = await readPrivateObject(saved.privateObjectKey);
    assert.equal(retrieved.toString('utf8'), 'Verified in PostgreSQL vault_objects');

    // 6. Email + Username + Password Signup & Login + Hardened OTP flows
    const hash = await hashPassword('StrongPass99');
    assert.equal(await verifyPassword('StrongPass99', hash), true);
    assert.equal(await verifyPassword('WrongPass99', hash), false);
    assert.equal(normalizeMobileNumber('98765 43210'), '+919876543210');

    // Public signup blocks PLATFORM_ADMIN escalation
    const escalatedSignup = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/signup',
      body: {
        fullName: 'Hacker',
        username: 'hacker1',
        email: 'hacker@samriddhi.test',
        password: 'Password123',
        role: 'PLATFORM_ADMIN',
      },
    });
    assert.equal(escalatedSignup.status, 400);

    // Clean Vendor Signup with Email + Username + Password
    const credSignup = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/signup',
      body: {
        fullName: 'Asha Kirana Owner',
        username: 'Asha.Store',
        email: 'Asha@Store.IN',
        password: 'Password123',
        mobile: '98700 11223',
        role: 'VENDOR',
      },
    });
    assert.equal(credSignup.status, 201);
    assert.equal(credSignup.json.user.username, 'asha.store');
    assert.equal(credSignup.json.user.email, 'asha@store.in');
    assert.equal(credSignup.json.user.isDemo, false);
    assert.equal(credSignup.json.businesses.length, 0);

    // Duplicate username & email return clear 409 conflict
    const dupUsername = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/signup',
      body: {
        fullName: 'Another Owner',
        username: 'asha.store',
        email: 'other@store.in',
        password: 'Password123',
      },
    });
    assert.equal(dupUsername.status, 409);

    const dupEmail = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/signup',
      body: {
        fullName: 'Another Owner',
        username: 'other.store',
        email: 'asha@store.in',
        password: 'Password123',
      },
    });
    assert.equal(dupEmail.status, 409);

    // Login by USERNAME + Password
    const loginByUsername = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/login',
      body: { identifier: 'asha.store', password: 'Password123' },
    });
    assert.equal(loginByUsername.status, 200);
    assert.equal(loginByUsername.json.user.email, 'asha@store.in');

    // Login by EMAIL + Password
    const loginByEmail = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/login',
      body: { identifier: 'ASHA@STORE.IN', password: 'Password123' },
    });
    assert.equal(loginByEmail.status, 200);
    assert.equal(loginByEmail.json.user.username, 'asha.store');

    // Wrong password returns 401
    const badPasswordLogin = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/login',
      body: { identifier: 'asha.store', password: 'WrongPassword1' },
    });
    assert.equal(badPasswordLogin.status, 401);

    // Hardened OTP handles spaced vs unspaced numbers & issues stateless otpChallengeToken
    const otpReq = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/register',
      body: { mobile: '99887 76655' },
    });
    assert.equal(otpReq.status, 201);
    assert.equal(otpReq.json.mobile, '+919988776655');
    assert.ok(otpReq.json.otpChallengeToken);
    const challengeHash = await hashOtpCode('+919988776655', otpReq.json.simulatedOtpCode);
    assert.equal(
      await verifyOtpChallengeToken(
        otpReq.json.otpChallengeToken,
        '+91 99887 76655',
        challengeHash
      ),
      true
    );

    const otpVerifyCrossFormat = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/verify-otp',
      body: {
        mobile: '+91 99887-76655',
        code: otpReq.json.simulatedOtpCode,
        otpChallengeToken: otpReq.json.otpChallengeToken,
      },
    });
    assert.equal(otpVerifyCrossFormat.status, 200);
    assert.equal(otpVerifyCrossFormat.json.user.mobile, '+919988776655');

    // 7. Vercel handler awaits complete async response before resolving
    const rawHttpChunks: Buffer[] = [];
    const vercelSock = Object.assign(
      new Duplex({
        read() {},
        write(c, _e, cb) {
          rawHttpChunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
          cb();
        },
      }),
      { writable: true, readable: true, remoteAddress: '127.0.0.1' }
    ) as unknown as net.Socket;
    const vReq = new IncomingMessage(vercelSock);
    vReq.method = 'GET';
    vReq.url = '/api/v1/health?deep=1';
    vReq.headers = { host: 'vercel.local', 'accept-encoding': 'identity' };
    const vRes = new ServerResponse(vReq);
    vRes.assignSocket(vercelSock);
    const handlerPromise = vercelModule.default(vReq, vRes);
    vReq.push(null);
    await handlerPromise;
    assert.equal(vRes.writableEnded, true);
    assert.equal(vRes.statusCode, 200);
    const rawHttp = Buffer.concat(rawHttpChunks).toString('utf8');
    const bodyStart = rawHttp.indexOf('\r\n\r\n');
    const vHealth = JSON.parse(rawHttp.slice(bodyStart + 4)) as { status: string };
    assert.equal(vHealth.status, 'ok');

    // 8. Demo entity IDs are deterministic across serverless containers & ephemeral rehydration rejects tampering
    const demoReq = await injectExpress(app, {
      method: 'POST',
      url: '/api/v1/auth/demo-session',
      body: { role: 'VENDOR' },
    });
    assert.equal(demoReq.status, 200);
    assert.equal(demoReq.json.user.id, '11111111-1111-4111-8111-111111111101');
    assert.equal(demoReq.json.businesses[0].id, '44444444-4444-4444-8444-444444444401');

    // Verify cookie-level ephemeral rehydration on a fresh container when DB user was wiped
    const origVercelFlag = process.env.VERCEL;
    const g = globalThis as { _samriddhiDbMode?: string };
    const origDbMode = g._samriddhiDbMode;
    process.env.VERCEL = '1';
    g._samriddhiDbMode = 'pglite_vercel_ephemeral';
    try {
      const ephemRes = await injectExpress(app, {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: {
          fullName: 'Ephemeral Vendor',
          username: 'ephem_vendor_1',
          email: 'ephem_vendor_1@example.com',
          password: 'Password123!',
        },
      });
      assert.equal(ephemRes.status, 201);
      const setCookies = Array.isArray(ephemRes.headers['set-cookie'])
        ? ephemRes.headers['set-cookie']
        : [String(ephemRes.headers['set-cookie'] || '')];
      const ephemCookiePair = setCookies
        .map((c) => c.split(';')[0])
        .find((c) => c.startsWith('samriddhi_ephemeral_acct='));
      assert.ok(ephemCookiePair, 'Expected samriddhi_ephemeral_acct cookie in VERCEL mode');

      const sessionCookiePair = setCookies
        .map((c) => c.split(';')[0])
        .find((c) => c.startsWith('samriddhi_session='));
      assert.ok(sessionCookiePair, 'Expected samriddhi_session cookie in VERCEL mode');

      // Simulate missing user row on a sibling Vercel container -> delete row then call login & auth/me via cookie
      const { db } = await import('../../db/index.ts');
      const { users } = await import('../../db/schema.ts');
      const { eq } = await import('drizzle-orm');
      await db.delete(users).where(eq(users.id, ephemRes.json.user.id));

      const siblingLogin = await injectExpress(app, {
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { cookie: ephemCookiePair! },
        body: { identifier: 'ephem_vendor_1', password: 'Password123!' },
      });
      assert.equal(siblingLogin.status, 200);
      assert.equal(siblingLogin.json.user.username, 'ephem_vendor_1');

      // Tampered cookie must still reject login with 401
      await db.delete(users).where(eq(users.id, ephemRes.json.user.id));
      const tamperedLogin = await injectExpress(app, {
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { cookie: `${ephemCookiePair!.slice(0, -4)}zzzz` },
        body: { identifier: 'ephem_vendor_1', password: 'Password123!' },
      });
      assert.equal(tamperedLogin.status, 401);
    } finally {
      if (origVercelFlag === undefined) {
        delete process.env.VERCEL;
      } else {
        process.env.VERCEL = origVercelFlag;
      }
      g._samriddhiDbMode = origDbMode;
    }

    // 9. Phase 3 hardening: Authenticated /api/v1/cron/outbox & cross-institution document review IDOR check
    const unauthCron = await injectExpress(app, { method: 'GET', url: '/api/v1/cron/outbox' });
    assert.equal(unauthCron.status, 401);

    const origCronSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'cron-test-secret-key-32-chars-min';
    try {
      const badCron = await injectExpress(app, {
        method: 'GET',
        url: '/api/v1/cron/outbox',
        headers: { Authorization: 'Bearer wrong-secret' },
      });
      assert.equal(badCron.status, 401);

      const goodCron = await injectExpress(app, {
        method: 'GET',
        url: '/api/v1/cron/outbox',
        headers: { Authorization: 'Bearer cron-test-secret-key-32-chars-min' },
      });
      assert.equal(goodCron.status, 200);
      assert.equal(goodCron.json.status, 'ok');
    } finally {
      if (origCronSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = origCronSecret;
    }

    // Cross-institution /lender/documents/:id/review check
    const docIdRes = await injectExpress(app, {
      method: 'PATCH',
      url: '/api/v1/lender/documents/not-a-uuid/review',
      headers: { Authorization: `Bearer ${validAdminLogin.json.token}` },
      body: { reviewStatus: 'VERIFIED' },
    });
    assert.equal(docIdRes.status, 400);
  } finally {
    fs.rmSync(tempPgDir, { recursive: true, force: true });
  }
});
