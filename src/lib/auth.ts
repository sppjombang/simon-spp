import 'server-only';
import { createHmac, randomUUID } from 'node:crypto';
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { AKUN_PERAN } from '@/data/constants';
import { getDb } from '@/db';
import { adminSessions, rateLimits } from '@/db/schema';
import { verifyPasswordScrypt } from '@/lib/crypto-secret';
import { getAdminCredentials, getSessionSecret, isProductionRuntime } from '@/lib/env';
import { logWarn } from '@/lib/logger';
import type { Peran } from '@/types/simon';

export const SESSION_COOKIE_NAME = 'simon_spp_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 jam

export interface SessionPayload {
  jti?: string;
  u: string;
  role: 'ADMIN';
  exp: number;
}

export interface ServerSession {
  authenticated: boolean;
  role: Peran;
  user: {
    username: string;
    nama: string;
    inisial: string;
    label: string;
    warnaDot: string;
    deskripsi: string;
  } | null;
}

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; cause?: { code?: string }; message?: string };
  const code = e.code || e.cause?.code || '';
  return code === '42P01' || /relation ".*" does not exist/i.test(e.message || '');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    return new Uint8Array(Buffer.from(input, 'base64url'));
  } catch {
    return null;
  }
}

// Hash keduanya ke SHA-256 sebelum XOR agar panjang string tidak bocor dan constant-time
export async function safeEqualStr(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const ba = new Uint8Array(ha);
  const bb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

function signPayloadSync(encodedPayload: string): string {
  const secret = getSessionSecret();
  return createHmac('sha256', secret).update(encodedPayload).digest('base64url');
}

export async function verifyAdminCredentials(
  usernameRaw: string,
  passwordRaw: string
): Promise<boolean> {
  const { username, password, passwordHash } = getAdminCredentials();
  const u = String(usernameRaw || '').trim().toLowerCase();
  const p = String(passwordRaw || '').trim();
  if (!u || !p) return false;

  const uOk = await safeEqualStr(u, username);
  if (!uOk) return false;

  if (passwordHash) {
    return verifyPasswordScrypt(p, passwordHash);
  }
  if (!password) return false;
  return safeEqualStr(p, password);
}

export async function createSessionToken(
  username: string,
  meta?: { ipAddress?: string; userAgent?: string }
): Promise<string> {
  const jti = randomUUID();
  const expSec = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload: SessionPayload = {
    jti,
    u: username,
    role: 'ADMIN',
    exp: expSec,
  };

  const db = getDb();
  if (db) {
    try {
      await db.insert(adminSessions).values({
        id: jti,
        username: username.slice(0, 64),
        ipAddress: (meta?.ipAddress || '').slice(0, 64),
        userAgent: (meta?.userAgent || '').slice(0, 256),
        expiresAt: new Date(expSec * 1000),
      });
      // Bersihkan sesi kedaluwarsa secara best-effort
      await db
        .delete(adminSessions)
        .where(lt(adminSessions.expiresAt, new Date(Date.now() - 24 * 60 * 60 * 1000)))
        .catch(() => undefined);
    } catch (err) {
      if (isMissingRelationError(err)) {
        logWarn('auth.admin_sessions_table_missing', {
          hint: 'Jalankan pnpm run db:migrate untuk mengaktifkan session revocation.',
        });
      } else {
        throw err;
      }
    }
  }

  const encoded = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = signPayloadSync(encoded);
  return `${encoded}.${sig}`;
}

export async function verifySessionTokenCryptoOnly(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const expectedSig = signPayloadSync(encoded);
    if (!(await safeEqualStr(sig, expectedSig))) return null;
    const bytes = base64UrlToBytes(encoded);
    if (!bytes) return null;
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as SessionPayload;
    if (
      !parsed ||
      parsed.role !== 'ADMIN' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  const parsed = await verifySessionTokenCryptoOnly(token);
  if (!parsed) return null;

  const db = getDb();
  if (db && parsed.jti) {
    try {
      const rows = await db
        .select({ id: adminSessions.id })
        .from(adminSessions)
        .where(
          and(
            eq(adminSessions.id, parsed.jti),
            isNull(adminSessions.revokedAt),
            gt(adminSessions.expiresAt, new Date())
          )
        )
        .limit(1);
      if (rows.length === 0) {
        return null;
      }
    } catch (err) {
      if (isMissingRelationError(err)) {
        logWarn('auth.admin_sessions_table_missing_on_verify', {
          hint: 'Jalankan pnpm run db:migrate',
        });
        return parsed;
      }
      logWarn('auth.session_db_verify_failed', {
        message: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  return parsed;
}

export async function revokeSessionToken(token: string | undefined | null): Promise<void> {
  const parsed = await verifySessionTokenCryptoOnly(token);
  if (!parsed?.jti) return;

  const db = getDb();
  if (!db) return;
  try {
    await db
      .update(adminSessions)
      .set({ revokedAt: new Date() })
      .where(eq(adminSessions.id, parsed.jti));
  } catch (err) {
    if (!isMissingRelationError(err)) {
      logWarn('auth.session_revoke_failed', {
        jti: parsed.jti,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

export async function getServerSession(): Promise<ServerSession> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const payload = await verifySessionToken(token);
    if (!payload) {
      return { authenticated: false, role: 'USER', user: null };
    }
    const adminInfo = AKUN_PERAN.ADMIN;
    return {
      authenticated: true,
      role: 'ADMIN',
      user: {
        username: payload.u,
        nama: adminInfo.nama,
        inisial: adminInfo.inisial,
        label: adminInfo.label,
        warnaDot: adminInfo.warnaDot,
        deskripsi: adminInfo.deskripsi,
      },
    };
  } catch {
    return { authenticated: false, role: 'USER', user: null };
  }
}

export function extractClientIp(request: Request): string {
  const vercelFwd = request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if (vercelFwd) return vercelFwd.slice(0, 64);
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  const xff = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (xff) return xff.slice(0, 64);
  return 'local';
}

export function isSameOriginRequest(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false;
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const origin = request.headers.get('origin');
  if (origin) {
    if (!host) return false;
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const referer = request.headers.get('referer');
  if (referer && host) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }
  return true;
}

export async function requireAdmin(
  request?: Request
): Promise<
  | { ok: true; session: ServerSession }
  | { ok: false; response: NextResponse }
> {
  if (request && !isSameOriginRequest(request)) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, message: 'Origin permintaan tidak diizinkan.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  const session = await getServerSession();
  if (!session.authenticated || session.role !== 'ADMIN') {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, message: 'Akses ditolak. Silakan login sebagai Admin.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  return { ok: true, session };
}

export function buildSessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isProductionRuntime(),
    path: '/',
    maxAge,
  };
}

// Fallback bounded in-memory Map khusus dev lokal tanpa PostgreSQL
const memoryRateLimits = new Map<string, { count: number; resetAt: number }>();
const MAX_MEMORY_RATE_KEYS = 5_000;

function pruneMemoryRateLimits(now: number): void {
  if (memoryRateLimits.size <= MAX_MEMORY_RATE_KEYS / 2) return;
  for (const [k, v] of memoryRateLimits.entries()) {
    if (v.resetAt <= now) memoryRateLimits.delete(k);
  }
  if (memoryRateLimits.size >= MAX_MEMORY_RATE_KEYS) {
    const oldestKey = memoryRateLimits.keys().next().value;
    if (oldestKey) memoryRateLimits.delete(oldestKey);
  }
}

function checkRateLimitMemory(
  key: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  pruneMemoryRateLimits(now);
  const entry = memoryRateLimits.get(key);
  if (!entry || entry.resetAt <= now) {
    memoryRateLimits.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

/**
 * Rate limiter terdistribusi berbasis tabel PostgreSQL `rate_limits` (atomic upsert lintas-instance).
 * Fallback ke bounded in-memory Map hanya saat dev lokal tanpa DATABASE_URL.
 */
export async function checkRateLimit(
  bucket: string,
  identifier: string,
  maxAttempts: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const key = `${bucket}:${identifier}`.slice(0, 160);
  const db = getDb();
  if (db) {
    try {
      const now = new Date();
      const nextReset = new Date(now.getTime() + windowMs);
      const rows = await db
        .insert(rateLimits)
        .values({
          key,
          count: 1,
          resetAt: nextReset,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: rateLimits.key,
          set: {
            count: sql`CASE WHEN ${rateLimits.resetAt} <= ${now} THEN 1 ELSE ${rateLimits.count} + 1 END`,
            resetAt: sql`CASE WHEN ${rateLimits.resetAt} <= ${now} THEN ${nextReset} ELSE ${rateLimits.resetAt} END`,
            updatedAt: now,
          },
        })
        .returning({ count: rateLimits.count, resetAt: rateLimits.resetAt });

      const current = rows[0];
      if (!current) return { allowed: true, retryAfterSec: 0 };
      if (current.count > maxAttempts) {
        const retryMs = current.resetAt.getTime() - now.getTime();
        return {
          allowed: false,
          retryAfterSec: Math.max(1, Math.ceil(retryMs / 1000)),
        };
      }
      return { allowed: true, retryAfterSec: 0 };
    } catch (err) {
      if (isMissingRelationError(err)) {
        logWarn('auth.rate_limits_table_missing', {
          hint: 'Jalankan pnpm run db:migrate untuk rate limiter terdistribusi.',
        });
      } else {
        logWarn('auth.rate_limit_db_error', {
          bucket,
          message: err instanceof Error ? err.message : String(err),
        });
      }
      return checkRateLimitMemory(key, maxAttempts, windowMs);
    }
  }
  return checkRateLimitMemory(key, maxAttempts, windowMs);
}

export async function resetRateLimit(bucket: string, identifier: string): Promise<void> {
  const key = `${bucket}:${identifier}`.slice(0, 160);
  memoryRateLimits.delete(key);
  const db = getDb();
  if (!db) return;
  try {
    await db.delete(rateLimits).where(eq(rateLimits.key, key));
  } catch {
    // non-fatal
  }
}

const MAX_LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;

export async function checkLoginRateLimit(
  ip: string
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  return checkRateLimit('login', ip, MAX_LOGIN_ATTEMPTS, LOGIN_WINDOW_MS);
}

export async function resetLoginRateLimit(ip: string): Promise<void> {
  await resetRateLimit('login', ip);
}
