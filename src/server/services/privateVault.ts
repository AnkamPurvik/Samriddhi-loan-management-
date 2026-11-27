import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

let activeVaultRoot = path.resolve(process.cwd(), '.private-vault');
const SIGNING_SECRET =
  process.env.VAULT_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

function ensureVaultDir(): string {
  try {
    if (!fs.existsSync(activeVaultRoot)) {
      fs.mkdirSync(activeVaultRoot, { recursive: true, mode: 0o700 });
    }
    return activeVaultRoot;
  } catch {
    activeVaultRoot = path.join(os.tmpdir(), 'samriddhi-private-vault');
    if (!fs.existsSync(activeVaultRoot)) {
      fs.mkdirSync(activeVaultRoot, { recursive: true, mode: 0o700 });
    }
    return activeVaultRoot;
  }
}

function resolveSafePath(objectKey: string): string {
  const root = ensureVaultDir();
  // Strip any leading slashes and normalize key
  const sanitizedKey = objectKey.replace(/^\/+/, '').replace(/\.\./g, '');
  const resolved = path.resolve(root, sanitizedKey);
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error('Invalid object key path traversal blocked.');
  }
  return resolved;
}

export function savePrivateObject(params: {
  folder: 'loan-documents' | 'receipts' | 'exports';
  fileName: string;
  contentBuffer: Buffer;
}): { privateObjectKey: string; sizeBytes: number } {
  ensureVaultDir();
  const safeBaseName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'file.bin';
  const uniquePrefix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const privateObjectKey = `${params.folder}/${uniquePrefix}-${safeBaseName}`;
  const fullPath = resolveSafePath(privateObjectKey);

  const dir = path.dirname(fullPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  fs.writeFileSync(fullPath, params.contentBuffer, { mode: 0o600 });
  return { privateObjectKey, sizeBytes: params.contentBuffer.length };
}

export function readPrivateObject(privateObjectKey: string): Buffer {
  const fullPath = resolveSafePath(privateObjectKey);
  if (!fs.existsSync(fullPath)) {
    throw new Error('Requested private object was not found.');
  }
  return fs.readFileSync(fullPath);
}

export function generateSignedDownloadUrl(params: {
  privateObjectKey: string;
  actorUserId: string;
  mimeType: string;
  downloadName: string;
  ttlSeconds?: number;
}): { signedUrl: string; expiresAt: string } {
  const ttl = Math.min(900, Math.max(30, params.ttlSeconds ?? 300)); // 30s to 15m max
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const payload = `${params.privateObjectKey}|${params.actorUserId}|${exp}|${params.mimeType}|${params.downloadName}`;
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('hex');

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

export function verifySignedDownloadParams(params: {
  key: string;
  uid: string;
  exp: string;
  mime: string;
  name: string;
  sig: string;
}): boolean {
  const expNum = Number(params.exp);
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const payload = `${params.key}|${params.uid}|${expNum}|${params.mime}|${params.name}`;
  const expectedSig = crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(params.sig));
  } catch {
    return false;
  }
}
