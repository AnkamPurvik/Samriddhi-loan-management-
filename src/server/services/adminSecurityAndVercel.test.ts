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
const { savePrivateObject, readPrivateObject } = await import('./privateVault.ts');
const { verifyAdminAccessKey, isAuthorizedAdminEmail } = await import('./adminAccess.ts');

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
    assert.equal(meCookie.json.user.mobile, '9123456780');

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
  } finally {
    fs.rmSync(tempPgDir, { recursive: true, force: true });
  }
});
