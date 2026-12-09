import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { db, ensureDatabaseReady } from '../../db/index.ts';
import { vaultObjects } from '../../db/schema.ts';
import { getSigningSecret } from './runtimeSecrets.ts';

function isLocalDevDiskAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' && !process.env.VERCEL;
}

function resolveLegacyLocalVaultPath(objectKey: string): string | null {
  if (!isLocalDevDiskAllowed()) {
    return null;
  }
  const sanitizedKey = objectKey.replace(/^\/+/, '').replace(/\.\./g, '');
  const roots = [
    path.resolve(process.cwd(), '.private-vault'),
    path.join(os.tmpdir(), 'samriddhi-private-vault'),
  ];
  for (const root of roots) {
    const resolved = path.resolve(root, sanitizedKey);
    if (resolved.startsWith(root + path.sep) && fs.existsSync(resolved)) {
      return resolved;
    }
  }
  return null;
}

export async function savePrivateObject(params: {
  folder: 'loan-documents' | 'receipts' | 'exports';
  fileName: string;
  contentBuffer: Buffer;
  contentType?: string;
}): Promise<{ privateObjectKey: string; sizeBytes: number }> {
  await ensureDatabaseReady();
  const safeBaseName =
    params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'file.bin';
  const uniquePrefix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const privateObjectKey = `${params.folder}/${uniquePrefix}-${safeBaseName}`;
  const sizeBytes = params.contentBuffer.length;
  const contentType = params.contentType || 'application/octet-stream';

  // Store exclusively in persistent DB vault_objects (never local disk -> EROFS safe on Vercel)
  await db
    .insert(vaultObjects)
    .values({
      objectPath: privateObjectKey,
      contentType,
      fileName: safeBaseName,
      sizeBytes,
      dataBase64: params.contentBuffer.toString('base64'),
    })
    .onConflictDoNothing();

  return { privateObjectKey, sizeBytes };
}

export async function readPrivateObject(privateObjectKey: string): Promise<Buffer> {
  await ensureDatabaseReady();
  const rows = await db
    .select({ dataBase64: vaultObjects.dataBase64 })
    .from(vaultObjects)
    .where(eq(vaultObjects.objectPath, privateObjectKey))
    .limit(1);

  if (rows[0]?.dataBase64 !== undefined) {
    return Buffer.from(rows[0].dataBase64, 'base64');
  }

  // Strictly scoped local-dev-only fallback for legacy files; disabled in production/Vercel
  const legacyPath = resolveLegacyLocalVaultPath(privateObjectKey);
  if (legacyPath) {
    return fs.readFileSync(legacyPath);
  }

  throw new Error('Requested private object was not found.');
}

export async function generateSignedDownloadUrl(params: {
  privateObjectKey: string;
  actorUserId: string;
  mimeType: string;
  downloadName: string;
  ttlSeconds?: number;
}): Promise<{ signedUrl: string; expiresAt: string }> {
  const signingSecret = await getSigningSecret('vault');
  const ttl = Math.min(900, Math.max(30, params.ttlSeconds ?? 300)); // 30s to 15m max
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const payload = `${params.privateObjectKey}|${params.actorUserId}|${exp}|${params.mimeType}|${params.downloadName}`;
  const sig = crypto.createHmac('sha256', signingSecret).update(payload).digest('hex');

  const query = new URLSearchParams({
    key: params.privateObjectKey,
    uid: params.actorUserId,
    exp: String(exp),
    mime: params.mimeType,
    name: params.downloadName,
    sig,
  });

  return {
    signedUrl: `/api/v1/vault/download?${query.toString()}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export async function verifySignedDownloadParams(params: {
  key: string;
  uid: string;
  exp: string;
  mime: string;
  name: string;
  sig: string;
}): Promise<boolean> {
  const expNum = Number(params.exp);
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const signingSecret = await getSigningSecret('vault');
  const payload = `${params.key}|${params.uid}|${expNum}|${params.mime}|${params.name}`;
  const expectedSig = crypto.createHmac('sha256', signingSecret).update(payload).digest('hex');
  try {
    const expectedBuf = Buffer.from(expectedSig);
    const actualBuf = Buffer.from(params.sig);
    return (
      expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf)
    );
  } catch {
    return false;
  }
}
