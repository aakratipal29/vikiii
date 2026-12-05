import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from './errors.js';

function getEncryptionKey(overrideHex?: string): Buffer {
  const hex = overrideHex ?? env.TOKEN_ENCRYPTION_KEY;
  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new AppError(
      'TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)',
      503,
      'ENCRYPTION_NOT_CONFIGURED'
    );
  }
  return Buffer.from(hex, 'hex');
}

export function encryptSecret(plaintext: string, overrideHex?: string): string {
  const key = getEncryptionKey(overrideHex);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload: string, overrideHex?: string): string {
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new AppError('Invalid encrypted secret format', 500, 'DECRYPTION_FAILED');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const key = getEncryptionKey(overrideHex);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export interface OAuthStatePayload {
  userId: string;
  provider: 'gmail' | 'google_calendar';
  nonce: string;
  exp: number;
}

export function signOAuthState(
  payload: Omit<OAuthStatePayload, 'nonce' | 'exp'>,
  overrideHex?: string
): string {
  const key = getEncryptionKey(overrideHex);
  const full: OAuthStatePayload = {
    ...payload,
    nonce: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + 10 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyOAuthState(stateToken: string, overrideHex?: string): OAuthStatePayload {
  const [encoded, sig] = stateToken.split('.');
  if (!encoded || !sig) {
    throw new AppError('Invalid OAuth state parameter', 400, 'INVALID_OAUTH_STATE');
  }
  const key = getEncryptionKey(overrideHex);
  const expectedSig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new AppError('OAuth state signature verification failed', 400, 'INVALID_OAUTH_STATE');
  }
  const parsed = JSON.parse(
    Buffer.from(encoded, 'base64url').toString('utf8')
  ) as OAuthStatePayload;
  if (!parsed.exp || parsed.exp < Date.now()) {
    throw new AppError('OAuth state has expired; please restart connection', 400, 'EXPIRED_OAUTH_STATE');
  }
  return parsed;
}
