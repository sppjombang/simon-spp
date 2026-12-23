import 'server-only';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { getBridgeEncryptionKeySource } from '@/lib/env';

const ENC_PREFIX = 'enc:v1:';
const SCRYPT_PREFIX = 'scrypt$';

function deriveAesKey(source: string): Buffer {
  return createHash('sha256').update(`simon-spp-bridge:${source}`).digest();
}

/**
 * Mengenkripsi nilai rahasia (seperti bridgeToken) untuk penyimpanan at-rest di database
 * menggunakan AES-256-GCM.
 */
export function encryptSecretAtRest(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith(ENC_PREFIX)) return trimmed;

  const key = deriveAesKey(getBridgeEncryptionKeySource());
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString(
    'base64url'
  )}`;
}

/**
 * Mendekripsi nilai rahasia dari database. Kompatibel mundur: jika nilai tersimpan masih
 * plaintext (sebelum enkripsi aktif), dikembalikan apa adanya.
 */
export function decryptSecretAtRest(stored: string | undefined | null): string {
  if (!stored || typeof stored !== 'string') return '';
  const trimmed = stored.trim();
  if (!trimmed) return '';
  if (!trimmed.startsWith(ENC_PREFIX)) return trimmed;

  const rest = trimmed.slice(ENC_PREFIX.length);
  const parts = rest.split('.');
  if (parts.length !== 3) return '';

  try {
    const [ivB64, tagB64, ctB64] = parts;
    const key = deriveAesKey(getBridgeEncryptionKeySource());
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ct = Buffer.from(ctB64, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

/**
 * Menghasilkan hash password scrypt (format: scrypt$<saltHex>$<derivedHex>)
 * untuk dipakai di ADMIN_PASSWORD_HASH.
 */
export function hashPasswordScrypt(password: string, saltHex?: string): string {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : randomBytes(16);
  const derived = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `${SCRYPT_PREFIX}${salt.toString('hex')}$${derived.toString('hex')}`;
}

/**
 * Memverifikasi password terhadap hash scrypt secara constant-time.
 */
export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  if (!storedHash.startsWith(SCRYPT_PREFIX)) return false;
  const parts = storedHash.slice(SCRYPT_PREFIX.length).split('$');
  if (parts.length !== 2) return false;
  const [saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) return false;

  try {
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(expectedHex, 'hex');
    const derived = scryptSync(password, salt, expected.length, { N: 16384, r: 8, p: 1 });
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
